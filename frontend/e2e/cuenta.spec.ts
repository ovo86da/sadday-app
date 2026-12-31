/**
 * cuenta.spec.ts — La cuenta de un socio nuevo, de la invitación a la clave olvidada
 *
 * Cubre, por la interfaz:
 *   - Un admin invita → el correo llega → la persona recorre los seis pasos del
 *     asistente de registro → entra con su usuario nuevo. Los consentimientos
 *     se aceptan solo con teclado (#296)
 *   - Ese socio olvida la clave → pide el correo → pone una nueva → entra con la
 *     nueva, y la vieja ya no vale
 *
 * Los dos tests comparten socio, y no solo por ahorrar: el segundo necesita uno
 * cuya clave se pueda cambiar sin dejar fuera a los demás tests, y POST
 * /registro/complete está limitado (ver crearSocio en api.ts).
 *
 * socios.spec.ts también invita, pero completa el registro por API: allí se
 * prueba la gestión de socios y aquí el asistente.
 */

import { test, expect, type Locator, type Page } from "@playwright/test"
import { casillaDe, comprobarClicEnTexto, marcarConTeclado, tabularHasta } from "./consentimientos"
import { entrarComoAdmin, enviarCredenciales, irPorMenu } from "./login"
import {
  apiComoAdmin, buscarSocio, datosDeSocio, requisitosPendientes, retirarSocio, SELLO, tokenDelEnlace,
  ultimoCorreoPara, type Api,
} from "./api"

test.describe.configure({ mode: "serial" })

let api: Api
const SOCIO = datosDeSocio("Cuenta")
const CLAVE_NUEVA = `E2e-${SELLO}-Cambiada!7`

test.beforeAll(async ({ playwright }) => {
  api = await apiComoAdmin(await playwright.request.newContext({ baseURL: test.info().project.use.baseURL }))
})

test.afterAll(async () => {
  if (!api) return
  await retirarSocio(api, SOCIO)
  await api.raw.dispose()
})

/**
 * Acepta los dos documentos de un paso del asistente y avanza, con teclado.
 * Con uno solo, `avanzar` sigue deshabilitado.
 */
async function aceptarConTeclado(page: Page, primero: string, segundo: string, avanzar: Locator) {
  await marcarConTeclado(page, primero)
  await expect(casillaDe(page, segundo)).not.toBeChecked()
  await expect(avanzar).toBeDisabled()
  await marcarConTeclado(page, segundo)
  // El texto también conmuta, y solo su casilla.
  await comprobarClicEnTexto(page, segundo)
  await expect(casillaDe(page, primero)).toBeChecked()
  await tabularHasta(page, avanzar)
  await page.keyboard.press("Enter")
}

/** Pulsa el enlace al login con el que terminan el registro y el cambio de clave. */
async function irAlLogin(page: Page) {
  await page.getByRole("link", { name: /inicio de sesión|iniciar sesión/i }).click()
  await expect(page).toHaveURL(/\/login/)
}

test("invitación → asistente de registro completo → login del socio nuevo", async ({ browser, page }) => {
  await test.step("el admin invita desde Socios", async () => {
    const admin = await browser.newPage()
    await entrarComoAdmin(admin)
    await irPorMenu(admin, "Socios")
    await admin.getByRole("button", { name: /invitar socio/i }).click()
    const dialogo = admin.getByRole("dialog", { name: /invitar nuevo socio/i })
    await dialogo.getByLabel(/^cédula/i).fill(SOCIO.cedula)
    await dialogo.getByLabel(/^correo/i).fill(SOCIO.correo)
    await dialogo.getByLabel(/^teléfono/i).fill(SOCIO.telefono)
    const invitacion = admin.waitForResponse(
      (r) => /\/v1\/socios$/.test(new URL(r.url()).pathname) && r.request().method() === "POST")
    await dialogo.getByRole("button", { name: /enviar invitación/i }).click()
    expect((await invitacion).status(), "alta de la invitación").toBe(201)
    await admin.close()
  })

  const continuar = page.getByRole("button", { name: /^continuar$/i })
  const paso = (n: number) => expect(page.getByText(`Paso ${n} de 6`)).toBeVisible({ timeout: 8_000 })

  await test.step("el enlace del correo abre el asistente", async () => {
    const token = tokenDelEnlace(await ultimoCorreoPara(api.raw, SOCIO.correo), "/registro/completar")
    await page.goto(`/registro/completar?token=${encodeURIComponent(token)}`)
    await expect(page.getByRole("heading", { level: 1, name: /activar cuenta/i })).toBeVisible({ timeout: 8_000 })
  })

  await test.step("paso 1: sin los dos consentimientos no se avanza", async () => {
    await paso(1)
    await expect(continuar).toBeDisabled()
    await aceptarConTeclado(
      page,
      "Política de Tratamiento de Datos Personales",
      "Consentimiento para el Tratamiento de Datos de Salud",
      continuar,
    )
  })

  await test.step("paso 2: datos personales y credenciales", async () => {
    await paso(2)
    await page.getByLabel("Nombre *", { exact: true }).fill(SOCIO.nombre)
    await page.getByLabel("Apellido *", { exact: true }).fill(SOCIO.apellido)
    await page.getByLabel("Fecha de nacimiento *").fill("1990-06-15")
    await page.getByLabel("Dirección *").fill("Calle Ficticia 123")
    await page.getByLabel("Nombre de usuario *").fill(SOCIO.usuario)
    await page.getByLabel("Contraseña *", { exact: true }).fill(SOCIO.clave)
    await page.getByLabel("Confirmar contraseña *").fill(SOCIO.clave)
    await continuar.click()
  })

  await test.step("paso 3: hacen falta los dos contactos de emergencia", async () => {
    await paso(3)
    // Los dos formularios repiten etiquetas y no tienen grupo con nombre: van por orden.
    for (const [i, nombre] of ["Contacto Uno E2E", "Contacto Dos E2E"].entries()) {
      await expect(continuar).toBeDisabled()
      await page.getByLabel("Nombre completo *").nth(i).fill(nombre)
      await page.getByLabel("Relación *").nth(i).fill("Amistad")
      await page.getByLabel("Celular").nth(i).fill(`099000000${i + 1}`)
      await page.getByRole("button", { name: /guardar contacto/i }).nth(i).click()
    }
    await continuar.click()
  })

  await test.step("paso 4: información médica", async () => {
    await paso(4)
    await page.getByLabel("Tipo de sangre").selectOption("O+")
    await continuar.click()
  })

  await test.step("paso 5: aceptaciones finales", async () => {
    await paso(5)
    const revisar = page.getByRole("button", { name: /revisar y finalizar/i })
    await expect(revisar).toBeDisabled()
    await aceptarConTeclado(
      page,
      "Política de Conservación y Eliminación de Datos Personales",
      "Declaración de Conocimiento de Riesgos y Descargo de Responsabilidad",
      revisar,
    )
  })

  await test.step("paso 6: resumen y envío", async () => {
    await paso(6)
    await expect(page.getByText(`${SOCIO.nombre} ${SOCIO.apellido}`)).toBeVisible()
    await expect(page.getByText("Contacto Uno E2E, Contacto Dos E2E")).toBeVisible()
    await expect(page.getByText("4 documento(s)")).toBeVisible()
    await page.getByRole("button", { name: /finalizar registro/i }).click()
    await expect(page.getByRole("heading", { name: /¡registro completado!/i })).toBeVisible({ timeout: 10_000 })
  })

  await test.step("entra con el usuario nuevo", async () => {
    await irAlLogin(page)
    await enviarCredenciales(page, SOCIO.usuario, SOCIO.clave)
    await expect(page).toHaveURL(/\/dashboard/, { timeout: 15_000 })
    await irPorMenu(page, "Mi Perfil")
    await expect(page.getByRole("heading", { level: 1, name: `${SOCIO.nombre} ${SOCIO.apellido}` }))
      .toBeVisible({ timeout: 8_000 })
  })

  // El asistente recoge todo lo que pide el perfil, así que no debe faltar nada:
  // si perdiera un contacto, la ficha o una aceptación, saldría aquí.
  const id = await buscarSocio(api, SOCIO.cedula)
  expect(id, "el socio registrado sale en el listado").toBeTruthy()
  expect(await requisitosPendientes(api, id!)).toEqual([])
})

test("clave olvidada → enlace del correo → entra con la nueva y la vieja ya no vale", async ({ page }) => {
  await test.step("pide el enlace desde el login", async () => {
    await page.goto("/login")
    await page.getByRole("link", { name: /olvidaste tu contraseña/i }).click()
    await page.getByLabel("Correo electrónico").fill(SOCIO.correo)
    // La página dice "Revisa tu correo" aunque la petición falle (no revela si
    // el correo existe): lo que prueba algo es la respuesta y el correo.
    const peticion = page.waitForResponse((r) => r.url().endsWith("/v1/auth/forgot-password"))
    await page.getByRole("button", { name: /enviar enlace/i }).click()
    expect((await peticion).status(), "429 = más de 5 solicitudes en 5 minutos").toBe(200)
    await expect(page.getByRole("heading", { name: /revisa tu correo/i })).toBeVisible()
  })

  await test.step("pone una clave nueva con el enlace", async () => {
    const correo = await ultimoCorreoPara(api.raw, SOCIO.correo, "Recuperación de contraseña")
    await page.goto(`/reset-password?token=${encodeURIComponent(tokenDelEnlace(correo, "/reset-password"))}`)
    await page.getByLabel("Nueva contraseña", { exact: true }).fill(CLAVE_NUEVA)
    await page.getByLabel("Confirmar contraseña", { exact: true }).fill(CLAVE_NUEVA)
    await page.getByRole("button", { name: /guardar contraseña/i }).click()
    await expect(page.getByRole("heading", { name: /contraseña restablecida/i })).toBeVisible({ timeout: 8_000 })
  })

  await test.step("la clave vieja ya no vale", async () => {
    await irAlLogin(page)
    const rechazo = page.waitForResponse((r) => r.url().endsWith("/v1/auth/login"))
    await enviarCredenciales(page, SOCIO.usuario, SOCIO.clave)
    expect((await rechazo).status(), "login con la clave vieja").toBe(401)
    await expect(page).toHaveURL(/\/login/)
  })

  await test.step("la nueva sí", async () => {
    await enviarCredenciales(page, SOCIO.usuario, CLAVE_NUEVA)
    await expect(page).toHaveURL(/\/dashboard/, { timeout: 15_000 })
  })
})
