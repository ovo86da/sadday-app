/**
 * actas.spec.ts — Actas de reunión (rol Admin)
 *
 * Cubre, por la interfaz:
 *   - Crear un acta de socios
 *   - Verla: el detalle muestra lo que se escribió
 *   - Editarla, y que lo editado persista tras recargar la página
 *   - Vaciar un campo opcional al editar lo borra, y lo demás se conserva (#293),
 *     en un acta de socios y en una de directiva
 *
 * El listado no muestra el contenido de cada acta, solo fecha y número, así que
 * la fila se encuentra con el buscador (texto completo) y el sello de la pasada.
 */

import { test, expect, type Locator, type Page } from "@playwright/test"
import { entrarComoAdmin, irPorMenu } from "./login"
import { apiComoAdmin, fechaRelativa, SELLO, type Api } from "./api"

test.describe.configure({ mode: "serial" })

let page: Page
let api: Api
let actaId = ""

const ACTA = {
  realizadas: `Resumen de la reunión ${SELLO}`,
  porRealizar: "Preparar la salida de enero",
  varios: "Texto original de varios",
  variosNuevo: "Texto corregido de varios",
}

/** La crea su test por API: numeroReunion y acuerdos no están en el formulario. */
const DIRECTIVA = {
  tipoActa: "DIRECTIVA",
  numeroReunion: 7,
  fecha: fechaRelativa(-2),
  hora: "18:10",
  horaFin: "21:40",
  actividadesPorRealizar: `Orden del día ${SELLO}`,
  actividadesRealizadasDesc: `Desarrollo ${SELLO}`,
  acuerdos: `Acuerdos ${SELLO}`,
}
let directivaId = ""

test.beforeAll(async ({ browser, playwright }) => {
  api = await apiComoAdmin(await playwright.request.newContext({ baseURL: test.info().project.use.baseURL }))
  page = await browser.newPage()
  await entrarComoAdmin(page)
})

test.afterAll(async () => {
  await page?.close()
  if (actaId) await api.delete(`/api/v1/actas/${actaId}`)
  if (directivaId) await api.delete(`/api/v1/actas/${directivaId}`)
  await api?.raw.dispose()
})

test.beforeEach(async () => {
  await irPorMenu(page, "Actas")
  await expect(page.getByRole("heading", { level: 1, name: /actas de reunión/i })).toBeVisible({ timeout: 8_000 })
})

/** Busca el acta por su sello y devuelve su fila, que tiene que ser la única. */
async function filaDelActa(tipo: "socios" | "directiva" = "socios"): Promise<Locator> {
  const buscador = page.getByPlaceholder(`Buscar actas de ${tipo}...`)
  await buscador.fill(SELLO)
  await buscador.press("Enter")
  // "Ver detalle" descarta la cabecera, el esqueleto de carga y "No se encontraron".
  const filas = page.getByRole("row").filter({ has: page.getByRole("button", { name: "Ver detalle" }) })
  await expect(filas).toHaveCount(1, { timeout: 8_000 })
  return filas
}

async function abrirDetalle(): Promise<Locator> {
  await (await filaDelActa()).getByRole("button", { name: "Ver detalle" }).click()
  const detalle = page.getByRole("dialog", { name: /detalle del acta/i })
  await expect(detalle).toBeVisible()
  return detalle
}

async function abrirEdicion(tipo: "socios" | "directiva" = "socios"): Promise<Locator> {
  await (await filaDelActa(tipo)).getByRole("button", { name: "Editar" }).click()
  const form = page.getByRole("dialog", { name: /editar acta/i })
  await expect(form).toBeVisible()
  return form
}

async function guardarEdicion(form: Locator, id: string) {
  const guardado = page.waitForResponse(
    (r) => r.url().endsWith(`/v1/actas/${id}`) && r.request().method() === "PUT")
  await form.getByRole("button", { name: /guardar cambios/i }).click()
  expect((await guardado).status(), "PUT del acta").toBe(200)
  await expect(form).not.toBeVisible()
}

test("crear un acta → aparece en el listado y su detalle muestra lo escrito", async () => {
  await page.getByRole("button", { name: /nueva acta/i }).click()
  const form = page.getByRole("dialog", { name: /nueva acta/i })
  await form.getByLabel("Fecha *", { exact: true }).fill(fechaRelativa(-1))
  await form.getByLabel("Hora *", { exact: true }).fill("19:30")
  await form.getByLabel("Actividades realizadas", { exact: true }).fill(ACTA.realizadas)
  await form.getByLabel("Actividades por realizar", { exact: true }).fill(ACTA.porRealizar)
  await form.getByLabel("Varios", { exact: true }).fill(ACTA.varios)

  const alta = page.waitForResponse(
    (r) => new URL(r.url()).pathname.endsWith("/v1/actas") && r.request().method() === "POST")
  await form.getByRole("button", { name: /^crear acta$/i }).click()
  const respuesta = await alta
  expect(respuesta.status(), "alta del acta").toBe(201)
  actaId = (await respuesta.json()).data.id
  await expect(form).not.toBeVisible()

  const detalle = await abrirDetalle()
  await expect(detalle).toContainText("19:30")
  await expect(detalle).toContainText(ACTA.realizadas)
  await expect(detalle).toContainText(ACTA.porRealizar)
  await expect(detalle).toContainText(ACTA.varios)
  // Abierto taparía el menú, que es como llega el test siguiente.
  await page.keyboard.press("Escape")
  await expect(detalle).not.toBeVisible()
})

test("editar un acta → el cambio persiste tras recargar", async () => {
  const form = await abrirEdicion()
  // El formulario se rellena cuando llega el detalle: escribir antes lo pisaría.
  const varios = form.getByLabel("Varios", { exact: true })
  await expect(varios).toHaveValue(ACTA.varios, { timeout: 8_000 })
  await varios.fill(ACTA.variosNuevo)
  await form.getByLabel("Lugar", { exact: true }).click()
  await page.getByRole("option", { name: "Virtual", exact: true }).click()

  await guardarEdicion(form, actaId)

  await page.reload()
  const detalle = await abrirDetalle()
  await expect(detalle).toContainText(ACTA.variosNuevo)
  await expect(detalle).not.toContainText(ACTA.varios)
  await expect(detalle).toContainText("Virtual")
  // Lo que no se tocó sigue ahí.
  await expect(detalle).toContainText(ACTA.realizadas)
  await expect(detalle).toContainText(ACTA.porRealizar)
  await page.keyboard.press("Escape")
  await expect(detalle).not.toBeVisible()
})

test("vaciar «Varios» en un acta de socios lo borra y conserva lo demás", async () => {
  // Un campo vacío también es lo que se ve antes de que llegue el detalle: los
  // campos con valor se comprueban primero, y así «Varios» se mira ya cargado.
  const comprobarCargado = async (form: Locator, varios: string) => {
    await expect(form.getByLabel("Actividades realizadas", { exact: true })).toHaveValue(ACTA.realizadas, { timeout: 8_000 })
    await expect(form.getByLabel("Actividades por realizar", { exact: true })).toHaveValue(ACTA.porRealizar)
    await expect(form.getByLabel("Fecha *", { exact: true })).toHaveValue(fechaRelativa(-1))
    await expect(form.getByLabel("Hora *", { exact: true })).toHaveValue(/^19:30/)
    await expect(form.getByLabel("Lugar", { exact: true })).toHaveText("Virtual")
    await expect(form.getByLabel("Varios", { exact: true })).toHaveValue(varios)
  }

  let form = await abrirEdicion()
  await comprobarCargado(form, ACTA.variosNuevo)
  await form.getByLabel("Varios", { exact: true }).fill("")
  await guardarEdicion(form, actaId)

  await page.reload()
  form = await abrirEdicion()
  await comprobarCargado(form, "")
  // Abierto taparía el menú, que es como llega el test siguiente.
  await form.getByRole("button", { name: "Cancelar", exact: true }).click()
  await expect(form).not.toBeVisible()
})

test("vaciar «Hora fin» en un acta de directiva la borra y conserva lo demás", async () => {
  directivaId = (await api.post("/api/v1/actas", DIRECTIVA) as { id: string }).id
  expect(await api.get(`/api/v1/actas/${directivaId}`), "acta de partida").toMatchObject({
    numeroReunion: DIRECTIVA.numeroReunion,
    acuerdos: DIRECTIVA.acuerdos,
    horaFin: expect.stringMatching(/^21:40/),
  })

  const abrirPestana = () => page.getByRole("tab", { name: "Actas de Directiva", exact: true }).click()
  const comprobarCargado = async (form: Locator, horaFin: string | RegExp) => {
    await expect(form.getByLabel("Orden del día", { exact: true })).toHaveValue(DIRECTIVA.actividadesPorRealizar, { timeout: 8_000 })
    await expect(form.getByLabel("Desarrollo de la reunión y compromisos", { exact: true }))
      .toHaveValue(DIRECTIVA.actividadesRealizadasDesc)
    await expect(form.getByLabel("Fecha *", { exact: true })).toHaveValue(DIRECTIVA.fecha)
    await expect(form.getByLabel("Hora inicio *", { exact: true })).toHaveValue(/^18:10/)
    await expect(form.getByLabel("Hora fin", { exact: true })).toHaveValue(horaFin)
  }

  await abrirPestana()
  let form = await abrirEdicion("directiva")
  await comprobarCargado(form, /^21:40/)
  await form.getByLabel("Hora fin", { exact: true }).fill("")
  await guardarEdicion(form, directivaId)

  await page.reload()
  await abrirPestana()
  form = await abrirEdicion("directiva")
  await comprobarCargado(form, "")

  // Lo que el formulario no enseña tampoco se pierde.
  const acta = await api.get(`/api/v1/actas/${directivaId}`) as Record<string, unknown>
  expect(acta.horaFin ?? null, "horaFin guardada").toBeNull()
  expect(acta).toMatchObject({ numeroReunion: DIRECTIVA.numeroReunion, acuerdos: DIRECTIVA.acuerdos })
})
