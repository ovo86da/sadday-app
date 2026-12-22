/**
 * salidas.spec.ts — Inscripción a salidas (rol Socio)
 *
 * Proyecto socio-tests: entra como el socio de pruebas.
 *
 * La salida en la que se inscribe la crea el propio fichero por API (como
 * admin) y la da de baja al terminar. Antes el test de inscripcion hacia
 * `test.skip(true, "No hay salidas planificadas…")` si no encontraba un boton
 * "Inscribirse", y en la CI —base limpia— no lo encontraba nunca: se saltaba
 * en cada ejecucion sin que nadie lo viera.
 *
 * Cubre:
 *   - Ver listado de salidas planificadas
 *   - Inscribirse en una salida disponible
 *   - Ver la inscripción reflejada ("Ya inscrito" o botón cancelar)
 *   - Ver historial en "Mis salidas"
 */

import { test, expect, type Page } from "@playwright/test"
import { entrarComoSocio } from "./login"
import {
  apiComoAdmin, apiComoSocio, completarPerfilParaInscribirse, crearSalida, retirarSalida, SELLO, type Api,
} from "./api"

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

/**
 * Salidas planificadas propias del test, a 5 y 6 dias vista: un INSCRITO solo
 * puede cancelar si faltan mas de 48 h, y lo que el test comprueba despues de
 * inscribirse es precisamente el boton de cancelar.
 *
 * - CON_RUTA es el caso normal del formulario de salidas.
 * - SIN_RUTA existe para el test de abajo que deja constancia de un fallo de
 *   la aplicacion con las salidas sin ruta.
 */
const CON_RUTA = { nombre: `E2E salida con ruta ${SELLO}`, id: "" }
const SIN_RUTA = { nombre: `E2E salida sin ruta ${SELLO}`, id: "" }

test.beforeAll(async ({ browser, playwright }) => {
  const request = await playwright.request.newContext({
    baseURL: test.info().project.use.baseURL,
  })
  api = await apiComoAdmin(request)

  // Una ruta de trekking cualquiera de las que trae la base. Se excluyen las
  // que crean otros tests (rutas.spec.ts deja una con marcado en el nombre).
  const rutas = await api.get("/api/v1/rutas?size=200&sort=nombre") as {
    content: { id: number; nombre: string; tipoActividad: string }[]
  }
  const ruta = rutas.content.find((r) => r.tipoActividad === "TREKKING" && !/[<>]/.test(r.nombre))
  if (!ruta) throw new Error("No hay ninguna ruta de TREKKING en la base: las siembra Flyway, algo va mal")

  CON_RUTA.id = await crearSalida(api, CON_RUTA.nombre, 5, ruta.id)
  SIN_RUTA.id = await crearSalida(api, SIN_RUTA.nombre, 6)

  // El socio sembrado por DevDataInitializer no tiene el perfil completo y el
  // backend le niega la inscripcion con 403. Ver completarPerfilParaInscribirse.
  await completarPerfilParaInscribirse(await apiComoSocio(request))

  page = await browser.newPage()
  await entrarComoSocio(page)
})

test.afterAll(async () => {
  await page?.close()
  for (const { id } of [CON_RUTA, SIN_RUTA]) if (id) await retirarSalida(api, id)
  await api?.raw.dispose()
})

/** Filtra por nombre y devuelve la tarjeta de esa salida. */
async function tarjetaDe(nombre: string) {
  const buscador = page.getByPlaceholder(/buscar salidas/i)
  await buscador.fill(nombre)
  await page.getByRole("button", { name: /^buscar$/i }).click()

  // La tarjeta es el <div> con borde redondeado mas cercano al titulo. Se
  // acota a ella porque el listado puede traer otras salidas con su propio
  // boton "Inscribirse", y pulsar "el primero" inscribia en cualquiera.
  const titulo = page.getByRole("heading", { level: 3, name: nombre })
  await expect(titulo).toBeVisible({ timeout: 8_000 })
  return titulo.locator("xpath=ancestor::div[contains(@class,'rounded-xl')][1]")
}

/** Pulsa "Inscribirse" en la tarjeta y devuelve el estado que asigno el backend. */
async function inscribirseEn(salida: { nombre: string; id: string }): Promise<string> {
  const tarjeta = await tarjetaDe(salida.nombre)
  const alta = page.waitForResponse(
    (r) => r.url().includes(`/salidas/${salida.id}/inscripciones`) && r.request().method() === "POST")
  await tarjeta.getByRole("button", { name: /^inscribirse$/i }).click()
  const respuesta = await alta
  expect(respuesta.status(), `alta de inscripcion: ${await respuesta.text()}`).toBe(201)
  return (await respuesta.json()).data.estadoInscripcion
}

test.beforeEach(async () => {

  await page.goto("/salidas")
  // Esperar a que cargue la vista de socio (no la tabla admin)
  await expect(page.getByRole("heading", { level: 1, name: /salidas/i })).toBeVisible({ timeout: 8_000 })
})

// ─── Listado ───────────────────────────────────────────────────────────────────

test("socio ve listado de salidas planificadas", async () => {
  // La vista de socio muestra tarjetas (no tabla), con "Próximas salidas" por defecto
  await expect(page.getByRole("button", { name: /próximas salidas/i })).toBeVisible()

  // Antes esto contaba `.rounded-xl.border` y afirmaba `>= 0`, que no puede
  // fallar. Ahora hay una salida planificada conocida y tiene que salir, con
  // sus datos y la opcion de inscribirse.
  const tarjeta = await tarjetaDe(CON_RUTA.nombre)
  await expect(tarjeta.getByText(/encuentro: 05:00/i)).toBeVisible()
  await expect(tarjeta.getByRole("button", { name: /^inscribirse$/i })).toBeEnabled()
})

test("búsqueda de salidas filtra por nombre", async () => {
  const searchInput = page.getByPlaceholder(/buscar salidas/i)
  await searchInput.fill("zzznoresults99999")
  await page.getByRole("button", { name: /buscar/i }).click()

  await expect(
    page.getByText(/no hay salidas planificadas/i),
  ).toBeVisible({ timeout: 5_000 })

  // Limpiar
  await searchInput.clear()
  await page.getByRole("button", { name: /buscar/i }).click()
})

// ─── Inscripción ───────────────────────────────────────────────────────────────

test("inscribirse en salida disponible y verificar estado", async () => {
  // El socio de pruebas no tiene nivel tecnico, asi que en una salida con ruta
  // el backend lo deja PENDIENTE_APROBACION ("sin comprobar"); con nivel
  // suficiente seria INSCRITO. Las dos son altas validas y cada una tiene su
  // boton en la tarjeta: se comprueba el que corresponde al estado real.
  const estado = await inscribirseEn(CON_RUTA)
  expect(["INSCRITO", "PENDIENTE_APROBACION"]).toContain(estado)

  const tarjeta = await tarjetaDe(CON_RUTA.nombre)
  await expect(tarjeta.getByRole("button", { name: /cancelar inscripci[oó]n/i }))
    .toBeVisible({ timeout: 8_000 })

  // Y persiste: tras recargar, la tarjeta ya no ofrece inscribirse. Esto sale
  // del historial del socio en el backend, no del estado local de la pagina.
  await page.reload()
  const recargada = await tarjetaDe(CON_RUTA.nombre)
  const cancelar = estado === "INSCRITO" ? /cancelar inscripci[oó]n/i : /cancelar solicitud/i
  await expect(recargada.getByRole("button", { name: cancelar })).toBeVisible({ timeout: 8_000 })
  await expect(recargada.getByRole("button", { name: /^inscribirse$/i })).toHaveCount(0)
})

// FALLO DE LA APLICACION, no del test. Marcado con `test.fail`: se ejecuta en
// cada pasada y Playwright lo da por bueno mientras falle; el dia que se
// arregle el backend pasara a rojo ("expected to fail, but passed") y habra que
// quitar la marca. No es un `fixme`: un fixme no se ejecuta y no avisaria.
//
// El historial del socio (GET /estadisticas/socios/{id}) se carga con
//   SalidaParticipanteRepository.findBySocioIdAndEstadoInscripcionNotFetch
//   (backend/src/main/java/com/sadday/app/salidas/repository/SalidaParticipanteRepository.java:37)
// que hace `JOIN FETCH s.ruta r`: un join interno. Las salidas sin ruta —que el
// formulario permite crear y la columna salida.ruta_id admite NULL— quedan
// fuera del historial. La tarjeta decide el boton con ese historial, asi que
// tras recargar vuelve a ofrecer "Inscribirse" a quien ya esta inscrito (y el
// backend contesta 409 "El socio ya está inscrito en esta salida"), y el socio
// no tiene forma de cancelar. Tampoco cuentan en "Mis salidas".
// Arreglo probable: `LEFT JOIN FETCH s.ruta r`.
test("inscripcion en salida sin ruta persiste tras recargar", async () => {
  test.fail(true, "Fallo conocido de la aplicacion: el historial del socio omite las salidas sin ruta (JOIN FETCH s.ruta)")

  await inscribirseEn(SIN_RUTA)

  await page.reload()
  const recargada = await tarjetaDe(SIN_RUTA.nombre)
  await expect(recargada.getByRole("button", { name: /^inscribirse$/i })).toHaveCount(0, { timeout: 5_000 })
})

// ─── Mis salidas ───────────────────────────────────────────────────────────────

test("tab Mis salidas muestra historial y KPIs", async () => {
  await page.getByRole("button", { name: /mis salidas/i }).click()

  // Los 3 KPI cards deben aparecer
  await expect(page.getByText(/participaciones/i)).toBeVisible({ timeout: 5_000 })
  await expect(page.getByText(/cumbres logradas/i)).toBeVisible({ timeout: 5_000 })
  await expect(page.getByText(/veces jefe/i)).toBeVisible({ timeout: 5_000 })

  // O bien hay historial o bien el mensaje de vacío
  const vacio = page.getByText(/aún no tienes salidas/i)
  const historial = page.getByRole("list")

  const tieneVacio = await vacio.count()
  const tieneHistorial = await historial.count()

  expect(tieneVacio + tieneHistorial).toBeGreaterThan(0)
})
