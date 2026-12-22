/**
 * informes.spec.ts — Descarga de PDF de informes (rol Admin)
 *
 * Cubre:
 *   - Ver listado de informes (salidas realizadas)
 *   - Abrir detalle de un informe validado sin PDF → ofrece "Generar PDF"
 *   - Descargar el PDF de un informe que ya lo tiene (verifica la descarga)
 *
 * Los datos se crean aqui. Antes los dos tests de detalle hacian
 * `test.skip(true, "No hay informes…")` si la tabla estaba vacia, y en la CI
 * —base limpia, solo DevDataInitializer— lo estaba siempre: no se habian
 * ejecutado nunca alli. Tampoco bastaba con "que haya una salida realizada":
 * los botones de PDF solo aparecen si el informe esta VALIDADO, y "Descargar"
 * solo si ademas el PDF ya se genero. Por eso se preparan dos salidas, cada
 * una en el estado exacto que su test necesita, y cada test busca la suya por
 * nombre en vez de pulsar "la primera fila".
 */

import { test, expect, type Page } from "@playwright/test"
import { entrarComoAdmin } from "./login"
import { apiComoAdmin, crearSalida, retirarSalida, SELLO, type Api } from "./api"

/**
 * Un unico contexto de navegador para todo el fichero.
 *
 * El refresh token rota y es de un solo uso, asi que el `storageState` que deja
 * el proyecto `setup` sirve exactamente una vez: quien lo gasta primero deja la
 * cookie muerta para el resto. Daba igual que fuera otro test del mismo fichero
 * u otro fichero con el mismo storageState —socios e informes comparten el de
 * admin—: el segundo recibia 401 en /auth/refresh y acababa en /login, y el
 * sintoma era un "element(s) not found" del encabezado que no se parece en nada
 * a la causa.
 *
 * Por eso cada fichero abre su propia sesion una vez y la comparte entre sus
 * tests: la cookie rotada vive en ese navegador, como le pasa a un usuario.
 */
test.describe.configure({ mode: "serial" })

let page: Page
let api: Api

/** Informe validado, sin PDF generado todavia. */
const SIN_PDF = { nombre: `E2E informe sin PDF ${SELLO}`, id: "" }
/** Informe validado y con el PDF ya generado y subido al almacenamiento. */
const CON_PDF = { nombre: `E2E informe con PDF ${SELLO}`, id: "" }

/** Salida en el pasado, marcada REALIZADA, con un informe minimo y validado. */
async function salidaConInformeValidado(nombre: string, haceDias: number): Promise<string> {
  const id = await crearSalida(api, nombre, -haceDias)
  await api.patch(`/api/v1/salidas/${id}/estado`, { estado: "REALIZADA" })
  await api.post(`/api/v1/informes/${id}`, {
    seRealizo: true,
    lograronCumbre: true,
    cronica: "Informe creado por los tests E2E.",
    segmentos: [{ origen: "Club", destino: "Refugio", alquiloTransporte: false }],
    alquiloGuia: false,
    alquiloRefugio: false,
    acampo: false,
  })
  await api.patch(`/api/v1/informes/${id}/validar`)
  return id
}

test.beforeAll(async ({ browser, playwright }) => {
  const request = await playwright.request.newContext({
    baseURL: test.info().project.use.baseURL,
  })
  api = await apiComoAdmin(request)

  SIN_PDF.id = await salidaConInformeValidado(SIN_PDF.nombre, 10)
  CON_PDF.id = await salidaConInformeValidado(CON_PDF.nombre, 11)

  // El POST devuelve el PDF en binario, no JSON: va por la peticion cruda.
  const pdf = await api.raw.post(`/api/v1/informes/${CON_PDF.id}/pdf`, { headers: api.headers })
  expect(pdf.status(), `generar el PDF de la salida de prueba: ${pdf.status()}`).toBe(200)

  page = await browser.newPage()
  await entrarComoAdmin(page)
})

test.afterAll(async () => {
  await page?.close()
  // Una salida REALIZADA no se puede borrar; se devuelve a PLANIFICADA para
  // poder darla de baja y no ir acumulando informes de prueba en el listado.
  for (const { id } of [SIN_PDF, CON_PDF]) {
    if (!id) continue
    await api.patch(`/api/v1/salidas/${id}/estado`, { estado: "PLANIFICADA" })
    await retirarSalida(api, id)
  }
  await api?.raw.dispose()
})

test.beforeEach(async () => {
  await page.goto("/informes")
  await expect(page.getByRole("heading", { level: 1, name: /informes/i })).toBeVisible({ timeout: 8_000 })
})

/**
 * Filtra el listado por nombre y abre el detalle de esa salida.
 *
 * La fila entera es el disparador: `onClick` esta en el <TableRow> y el icono
 * del ojo es decorativo, no un boton.
 */
async function abrirInforme(nombre: string) {
  const buscador = page.getByPlaceholder(/buscar salidas realizadas/i)
  await buscador.fill(nombre)
  await buscador.press("Enter")

  // Se espera a la fila concreta, no a "que haya filas": la tabla pinta filas
  // de esqueleto mientras carga y una fila de "No hay salidas realizadas"
  // cuando no hay nada, y las dos cuentan como `row`.
  const fila = page.getByRole("row").filter({ hasText: nombre })
  await expect(fila).toHaveCount(1, { timeout: 10_000 })
  await fila.click()

  const dialog = page.getByRole("dialog")
  await expect(dialog).toBeVisible({ timeout: 5_000 })
  await expect(dialog.getByRole("heading", { name: nombre })).toBeVisible({ timeout: 8_000 })
  return dialog
}

// ─── Listado ───────────────────────────────────────────────────────────────────

test("listado de informes muestra las salidas realizadas", async () => {
  const table = page.getByRole("table")
  await expect(table).toBeVisible({ timeout: 5_000 })
  await expect(page.locator(".animate-pulse")).toHaveCount(0, { timeout: 15_000 })

  // Las dos salidas del test estan REALIZADAS, asi que tienen que salir. Antes
  // este test aceptaba igual una tabla vacia que una llena: no afirmaba nada.
  await expect(page.getByText(/no hay salidas realizadas/i)).toHaveCount(0)
  await expect(table.getByRole("row").filter({ hasText: SIN_PDF.nombre })).toBeVisible()
  await expect(table.getByRole("row").filter({ hasText: CON_PDF.nombre })).toBeVisible()
})

// ─── Detalle y PDF ─────────────────────────────────────────────────────────────

test("abrir detalle de informe validado sin PDF → ofrece generarlo", async () => {
  const dialog = await abrirInforme(SIN_PDF.nombre)

  await expect(dialog.getByText(/validado/i)).toBeVisible()
  await expect(dialog.getByRole("button", { name: /generar pdf/i })).toBeVisible({ timeout: 5_000 })
  // Sin PDF generado no puede ofrecer descargarlo.
  await expect(dialog.getByRole("button", { name: /descargar pdf/i })).toHaveCount(0)
})

test("descargar PDF dispara una descarga en el browser", async () => {
  const dialog = await abrirInforme(CON_PDF.nombre)

  const downloadBtn = dialog.getByRole("button", { name: /descargar pdf/i })
  await expect(downloadBtn).toBeVisible({ timeout: 5_000 })

  const [download] = await Promise.all([
    page.waitForEvent("download", { timeout: 15_000 }),
    downloadBtn.click(),
  ])

  expect(download.suggestedFilename()).toMatch(/\.pdf$/i)
  // Que el fichero empiece por la firma de PDF: un 401 o una pagina de error
  // guardados con extension .pdf tambien pasarian la comprobacion del nombre.
  const ruta = await download.path()
  const { readFileSync } = await import("fs")
  expect(readFileSync(ruta).subarray(0, 5).toString()).toBe("%PDF-")
})
