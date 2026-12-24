/**
 * actas.spec.ts — Actas de reunión (rol Admin)
 *
 * Cubre, por la interfaz:
 *   - Crear un acta de socios
 *   - Verla: el detalle muestra lo que se escribió
 *   - Editarla, y que lo editado persista tras recargar la página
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

test.beforeAll(async ({ browser, playwright }) => {
  api = await apiComoAdmin(await playwright.request.newContext({ baseURL: test.info().project.use.baseURL }))
  page = await browser.newPage()
  await entrarComoAdmin(page)
})

test.afterAll(async () => {
  await page?.close()
  if (actaId) await api.delete(`/api/v1/actas/${actaId}`)
  await api?.raw.dispose()
})

test.beforeEach(async () => {
  await irPorMenu(page, "Actas")
  await expect(page.getByRole("heading", { level: 1, name: /actas de reunión/i })).toBeVisible({ timeout: 8_000 })
})

/** Busca el acta por su sello y devuelve su fila, que tiene que ser la única. */
async function filaDelActa(): Promise<Locator> {
  const buscador = page.getByPlaceholder(/buscar actas de socios/i)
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
  await (await filaDelActa()).getByRole("button", { name: "Editar" }).click()
  const form = page.getByRole("dialog", { name: /editar acta/i })
  // El formulario se rellena cuando llega el detalle: escribir antes lo pisaría.
  const varios = form.getByLabel("Varios", { exact: true })
  await expect(varios).toHaveValue(ACTA.varios, { timeout: 8_000 })
  await varios.fill(ACTA.variosNuevo)
  await form.getByLabel("Lugar", { exact: true }).click()
  await page.getByRole("option", { name: "Virtual", exact: true }).click()

  const guardado = page.waitForResponse(
    (r) => r.url().endsWith(`/v1/actas/${actaId}`) && r.request().method() === "PUT")
  await form.getByRole("button", { name: /guardar cambios/i }).click()
  expect((await guardado).status(), "PUT del acta").toBe(200)
  await expect(form).not.toBeVisible()

  await page.reload()
  const detalle = await abrirDetalle()
  await expect(detalle).toContainText(ACTA.variosNuevo)
  await expect(detalle).not.toContainText(ACTA.varios)
  await expect(detalle).toContainText("Virtual")
  // Lo que no se tocó sigue ahí.
  await expect(detalle).toContainText(ACTA.realizadas)
  await expect(detalle).toContainText(ACTA.porRealizar)
})
