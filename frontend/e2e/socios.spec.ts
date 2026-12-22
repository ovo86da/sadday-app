/**
 * socios.spec.ts — CRUD de socios (rol Admin)
 *
 * Cubre:
 *   - Ver listado de socios
 *   - Buscar socios por nombre
 *   - Alta de un socio: invitacion desde la interfaz → correo en mailpit →
 *     registro completado con el enlace → aparece en el listado
 *   - Editar el telefono de ese socio y que el cambio persista
 *   - Eliminar ese socio
 *
 * La aplicacion no tiene alta directa de socios: "Invitar socio" envia un
 * correo con un enlace y el socio no existe en la base hasta que la persona
 * completa el registro (POST /registro/complete). Los tres tests de alta,
 * edicion y borrado estuvieron en `fixme` porque daban por hecho un boton
 * "Nuevo socio" que guardaba y listaba al momento.
 *
 * El registro se completa por API con el token del correo, no recorriendo el
 * asistente de seis pasos: lo que este fichero prueba es la gestion de socios
 * por la directiva, y el asistente merece sus propios tests.
 */

import { test, expect, type Locator, type Page } from "@playwright/test"
import { entrarComoAdmin } from "./login"
import { apiComoAdmin, SELLO, ultimoCorreoPara, type Api } from "./api"

// Datos del socio de test. Unicos por ejecucion: cedula, correo y usuario son
// unicos en la base, y con valores fijos la segunda pasada chocaba con lo que
// dejara la primera si algo fallaba antes de borrarlo.
const SOCIO_TEST = {
  nombre: "Test",
  apellido: `Playwright${SELLO}`,
  cedula: String(Date.now()).slice(-10),       // 10 digitos, ficticia
  correo: `e2e.socio.${SELLO}@sadday-e2e.test`,
  usuario: `e2e.${SELLO}`,
  clave: `E2e-${SELLO}-Clave!9`,                // usuario desechable, se borra al final
  telefono: "0991234567",
  telefonoNuevo: "0997654321",
  fechaNacimiento: "1990-06-15",
}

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

test.beforeAll(async ({ browser, playwright }) => {
  const request = await playwright.request.newContext({
    baseURL: test.info().project.use.baseURL,
  })
  api = await apiComoAdmin(request)

  page = await browser.newPage()
  await entrarComoAdmin(page)
})

/**
 * Red de seguridad: si un test fallo a medias, el socio o la invitacion de
 * esta pasada se quedarian en la base. El camino normal los borra el ultimo
 * test, por la interfaz; esto solo actua si no llego a hacerlo.
 */
test.afterAll(async () => {
  await page?.close()
  if (!api) return
  const restos = await api.get(`/api/v1/socios?q=${SOCIO_TEST.cedula}`) as { content: { id: string }[] }
  for (const { id } of restos.content) await api.delete(`/api/v1/socios/${id}`)
  const invitaciones = await api.get("/api/v1/socios/invitaciones") as { id: string; correo: string }[]
  for (const inv of invitaciones.filter((i) => i.correo === SOCIO_TEST.correo)) {
    await api.delete(`/api/v1/socios/invitaciones/${inv.id}`)
  }
  await api.raw.dispose()
})

/**
 * El campo de texto que sigue a la etiqueta `etiqueta` dentro de `contenedor`.
 *
 * No es `getByLabel` porque el formulario de socio no asocia sus <label> con
 * sus <input> (ver el test "los campos del formulario de socio tienen etiqueta
 * accesible", mas abajo): `getByLabel` no encuentra ninguno. Cuando se arregle,
 * esto deberia volver a ser `contenedor.getByLabel(etiqueta)`.
 */
function campo(contenedor: Locator, etiqueta: RegExp): Locator {
  return contenedor.locator("label").filter({ hasText: etiqueta })
    .locator("xpath=following-sibling::input[1]")
}

/** Busca por apellido y devuelve la fila del socio de test. */
async function filaDelSocio(): Promise<Locator> {
  const searchInput = page.getByPlaceholder(/buscar/i)
  await searchInput.fill(SOCIO_TEST.apellido)
  await searchInput.press("Enter")
  return page.getByRole("row").filter({ hasText: SOCIO_TEST.apellido })
}

test.beforeEach(async () => {

  await page.goto("/socios")
  await expect(page.getByRole("heading", { level: 1, name: /socios/i })).toBeVisible({ timeout: 8_000 })
})

// ─── Listado ───────────────────────────────────────────────────────────────────

test("listado de socios muestra tabla con datos", async () => {
  const table = page.getByRole("table")
  await expect(table).toBeVisible()

  // Antes esto era `getByText(/socios/i)` buscando "el contador": casaba con
  // seis elementos —el enlace del menu, la miga de pan, el <h1>, el boton de
  // importar, la pestana y el <h2> de la tarjeta de busqueda— y fallaba en modo
  // estricto. Tampoco afirmaba nada: la palabra "socios" sale en la pagina
  // pase lo que pase. Lo que importa es que el listado traiga filas, que es
  // lo que el titulo del test dice.
  const filas = table.getByRole("row").filter({ hasNot: page.getByRole("columnheader") })
  expect(await filas.count()).toBeGreaterThan(0)
})

test("búsqueda filtra resultados", async () => {
  const searchInput = page.getByPlaceholder(/buscar/i)
  await searchInput.fill("zzznoresults99999")

  // Presionar Enter o hacer click en Buscar
  await searchInput.press("Enter")

  // Esperar mensaje de sin resultados
  await expect(page.getByText(/no se encontraron/i)).toBeVisible({ timeout: 5_000 })

  // Limpiar búsqueda
  await searchInput.clear()
  await searchInput.press("Enter")
  await expect(page.getByText(/no se encontraron/i)).not.toBeVisible({ timeout: 5_000 })
})

// ─── Accesibilidad del formulario ─────────────────────────────────────────────

// FALLO DE LA APLICACION, no del test. Marcado con `test.fail`: se ejecuta en
// cada pasada y Playwright lo da por bueno mientras falle; cuando se arregle
// pasara a rojo ("expected to fail, but passed") y habra que quitar la marca y
// volver a usar `getByLabel` en el helper `campo`.
//
// En frontend/src/pages/socios/socio-form-dialog.tsx, el componente `Field`
// (al final del fichero) pinta `<Label>{label}</Label>` y debajo `<Input …/>`
// sin `htmlFor` ni `id`. Ninguna etiqueta queda asociada a su campo:
//   - Nombre, Apellido, Direccion y las fechas no tienen nombre accesible;
//   - los tres "Telefono" del modo edicion (el del socio y los de los dos
//     contactos de emergencia) se anuncian igual, con su placeholder
//     "Ej: 0991234567".
// Un lector de pantalla no puede rellenar este formulario con fiabilidad.
test("los campos del formulario de socio tienen etiqueta accesible", async () => {
  test.fail(true, "Fallo conocido de la aplicacion: Field de socio-form-dialog.tsx no asocia <label> e <input>")

  await page.getByRole("button", { name: /invitar socio/i }).click()
  const dialog = page.getByRole("dialog", { name: /invitar nuevo socio/i })
  await expect(dialog).toBeVisible({ timeout: 5_000 })

  await expect(dialog.getByLabel(/cédula/i)).toBeVisible({ timeout: 2_000 })
  await expect(dialog.getByLabel(/correo/i)).toBeVisible({ timeout: 2_000 })
  await expect(dialog.getByLabel(/teléfono/i)).toBeVisible({ timeout: 2_000 })
})

// ─── Alta: invitar → registrarse → aparece ────────────────────────────────────

test("crear socio nuevo → aparece en listado", async () => {
  // 1. La directiva invita
  await page.getByRole("button", { name: /invitar socio/i }).click()
  const dialog = page.getByRole("dialog", { name: /invitar nuevo socio/i })
  await expect(dialog).toBeVisible({ timeout: 5_000 })

  await campo(dialog, /^cédula/i).fill(SOCIO_TEST.cedula)
  await campo(dialog, /^correo/i).fill(SOCIO_TEST.correo)
  await campo(dialog, /^teléfono/i).fill(SOCIO_TEST.telefono)

  const invitacion = page.waitForResponse(
    (r) => /\/v1\/socios$/.test(new URL(r.url()).pathname) && r.request().method() === "POST")
  await dialog.getByRole("button", { name: /enviar invitación/i }).click()
  expect((await invitacion).status(), "alta de la invitacion").toBe(201)
  await expect(dialog).not.toBeVisible({ timeout: 8_000 })

  // Hasta que no se registra NO es un socio: no sale en el listado, sale en
  // "Invitaciones pendientes". Es justo lo que el test antiguo no sabia.
  await page.getByRole("tab", { name: /invitaciones pendientes/i }).click()
  await expect(page.getByRole("row").filter({ hasText: SOCIO_TEST.correo })).toBeVisible({ timeout: 8_000 })

  // 2. La persona recibe el correo y completa el registro con su enlace
  const correo = await ultimoCorreoPara(api.raw, SOCIO_TEST.correo)
  const token = /registro\/completar\?token=([^"'&\s<]+)/.exec(correo)?.[1]
  expect(token, "enlace de registro en el correo de invitacion").toBeTruthy()

  const registro = await api.raw.post("/api/v1/registro/complete", {
    data: {
      token: decodeURIComponent(token!),
      nombre: SOCIO_TEST.nombre,
      apellido: SOCIO_TEST.apellido,
      fechaNacimiento: SOCIO_TEST.fechaNacimiento,
      username: SOCIO_TEST.usuario,
      password: SOCIO_TEST.clave,
      confirmPassword: SOCIO_TEST.clave,
    },
  })
  expect(registro.status(), `completar registro: ${await registro.text()}`).toBe(200)

  // 3. Ahora si es socio y sale en el listado, con la cedula de la invitacion
  await page.reload()
  await expect(page.getByRole("heading", { level: 1, name: /socios/i })).toBeVisible({ timeout: 8_000 })
  const fila = await filaDelSocio()
  await expect(fila).toHaveCount(1, { timeout: 8_000 })
  await expect(fila).toContainText(SOCIO_TEST.cedula)
})

// ─── Editar socio ─────────────────────────────────────────────────────────────

test("editar socio → cambio de teléfono se guarda", async () => {
  const row = await filaDelSocio()
  await expect(row).toHaveCount(1, { timeout: 8_000 })
  await row.getByRole("button", { name: /^editar$/i }).click()

  const dialog = page.getByRole("dialog", { name: /editar socio/i })
  await expect(dialog).toBeVisible({ timeout: 5_000 })

  // Hay tres "Telefono" (el del socio y los de dos contactos de emergencia):
  // el del socio es el del grupo "Datos Personales".
  const personales = dialog.getByRole("group", { name: /datos personales/i })
  const telefono = campo(personales, /^teléfono$/i)
  // El formulario se rellena cuando llega el detalle: sin esperar, el clear()
  // se hace sobre un campo vacio que luego se sobreescribe con el valor viejo.
  await expect(telefono).toHaveValue(SOCIO_TEST.telefono, { timeout: 8_000 })
  await telefono.clear()
  await telefono.fill(SOCIO_TEST.telefonoNuevo)

  const guardado = page.waitForResponse(
    (r) => /\/v1\/socios\/[0-9a-f-]{36}$/.test(r.url()) && r.request().method() === "PUT")
  await dialog.getByRole("button", { name: /guardar cambios/i }).click()
  expect((await guardado).status(), "PUT del socio").toBe(200)
  await expect(dialog).not.toBeVisible({ timeout: 8_000 })

  // Que se haya guardado de verdad: recargar (sin cache de la pagina) y
  // volver a abrir el formulario. Antes el test solo esperaba a que el dialogo
  // se cerrara, que pasa igual si el PUT falla y nadie mira el toast.
  await page.reload()
  const recargada = await filaDelSocio()
  await expect(recargada).toHaveCount(1, { timeout: 8_000 })
  await recargada.getByRole("button", { name: /^editar$/i }).click()
  const otraVez = page.getByRole("dialog", { name: /editar socio/i })
  await expect(campo(otraVez.getByRole("group", { name: /datos personales/i }), /^teléfono$/i))
    .toHaveValue(SOCIO_TEST.telefonoNuevo, { timeout: 8_000 })
  await otraVez.getByRole("button", { name: /^cancelar$/i }).click()
})

// ─── Eliminar socio (cleanup) ──────────────────────────────────────────────────

test("eliminar socio de test → ya no aparece en listado", async () => {
  const row = await filaDelSocio()
  await expect(row).toHaveCount(1, { timeout: 8_000 })

  // El borrado pide confirmacion con un confirm() nativo. `once` y no `on`:
  // un manejador permanente aceptaria tambien cualquier confirm posterior.
  page.once("dialog", (d) => d.accept())
  const borrado = page.waitForResponse(
    (r) => /\/v1\/socios\/[0-9a-f-]{36}$/.test(r.url()) && r.request().method() === "DELETE")
  await row.getByRole("button", { name: /^eliminar$/i }).click()
  expect((await borrado).status(), "DELETE del socio").toBe(204)

  await expect(row).toHaveCount(0, { timeout: 8_000 })
  await expect(page.getByText(/no se encontraron socios/i)).toBeVisible({ timeout: 8_000 })
})
