/**
 * edicion.spec.ts — los formularios de salida y de acta cargan y sueltan bien
 * sus datos (#274)
 *
 * Los dos dialogos copian lo que llega del backend a su propio estado. Aqui se
 * comprueba esa copia por lo que se ve en pantalla:
 *   - Editar una salida de alpinismo: carga montaña y ruta, guarda, y al reabrir
 *     sin recargar la pagina muestra lo guardado
 *   - Editar una salida de trekking: categoria y ruta, sin campo Montaña
 *   - Editar un acta de socios, guardar y reabrir
 *   - Los dos, reabriendo cuando la cache aun tiene los datos viejos
 *   - Crear salida y acta: lo escrito y cancelado no reaparece
 *
 * Las rutas las crea el propio fichero: Flyway las siembra PENDIENTES y el
 * formulario solo ofrece las aprobadas, asi que en la CI no habria ninguna.
 */

import { test, expect, type Locator, type Page } from "@playwright/test"
import { entrarComoAdmin } from "./login"
import { apiComoAdmin, fechaRelativa, retirarSalida, SELLO, type Api } from "./api"

// Una sesion por fichero, compartida entre sus tests: ver e2e/login.ts.
test.describe.configure({ mode: "serial" })

let page: Page
let api: Api

/** Lejos en el futuro, para no solaparse con salidas de nadie. */
const DIAS_ALPINISMO = 700
const DIAS_TREKKING = 710
const DIAS_ACTA = 720

const ALPINISMO = { nombre: `E2E edicion alpinismo ${SELLO}`, ruta: `E2E ruta alpina ${SELLO}`, salidaId: "", rutaId: 0 }
const TREKKING = { nombre: `E2E edicion trekking ${SELLO}`, ruta: `E2E ruta trekking ${SELLO}`, salidaId: "", rutaId: 0 }
let montana: { id: number; nombre: string }

const ACTA = {
  id: "",
  tipoActa: "SOCIOS",
  fecha: fechaRelativa(DIAS_ACTA),
  hora: "18:37",
  // Ni la hora ni el lugar son los de un acta nueva (20:00, Presencial): si el
  // formulario se quedara con los valores por defecto, se notaria.
  lugar: "Virtual",
  actividadesRealizadasDesc: `Realizadas ${SELLO}`,
  actividadesPorRealizar: `Por realizar ${SELLO}`,
  varios: `Varios ${SELLO}`,
  observaciones: `Observaciones ${SELLO}`,
}

interface Salida {
  nombre: string; fechaInicio: string; rutaId: number | null
  tipoActividad: string | null; capacidadMaxima: number | null
}

const leerSalida = (id: string) => api.get(`/api/v1/salidas/${id}`) as Promise<Salida>

async function crearRuta(datos: Record<string, unknown>): Promise<number> {
  const { id } = await api.post("/api/v1/rutas", { requierePermisos: false, ...datos }) as { id: number }
  return id
}

const datosSalida = (s: typeof ALPINISMO, tipoActividad: string, dias: number) => ({
  nombre: s.nombre,
  fechaInicio: fechaRelativa(dias),
  fechaFin: fechaRelativa(dias),
  horaEncuentroClub: "05:15:00",
  horaEstimadaRegresoClub: "18:45:00",
  rutaId: s.rutaId as number | null,
  tipoActividad,
  capacidadMaxima: 7,
})

test.beforeAll(async ({ browser, playwright }) => {
  const request = await playwright.request.newContext({
    baseURL: test.info().project.use.baseURL,
  })
  api = await apiComoAdmin(request)

  const montanas = await api.get("/api/v1/mountains?size=500&sort=nombre,asc") as {
    content: { id: number; nombre: string }[]
  }
  const cotopaxi = montanas.content.find((m) => m.nombre === "Cotopaxi")
  if (!cotopaxi) throw new Error("No esta el Cotopaxi en la base: lo siembra Flyway, algo va mal")
  montana = cotopaxi

  // Los id se guardan en cuanto existen: si algo falla despues, `afterAll` los borra.
  ALPINISMO.rutaId = await crearRuta({
    nombre: ALPINISMO.ruta, tipoActividad: "ALPINISMO", mountainId: montana.id,
    escalaAlpinaIfasId: "IFAS001", dificultadRocaId: "UIAA-F001", dificultadHieloId: "WI001",
    compromisoId: "C001", yosemiteId: "Y001", saddayNivelTecnicoId: "SA001", saddayNivelFisicoId: "SA001",
  })
  TREKKING.rutaId = await crearRuta({
    nombre: TREKKING.ruta, tipoActividad: "TREKKING", lugarReferencia: "Zona E2E",
    dificultadSenderismoId: "DS001",
  })
  for (const { rutaId } of [ALPINISMO, TREKKING]) await api.patch(`/api/v1/rutas/${rutaId}/aprobar`)

  for (const [s, tipo, dias] of [
    [ALPINISMO, "ALPINISMO", DIAS_ALPINISMO], [TREKKING, "TREKKING", DIAS_TREKKING],
  ] as const) {
    s.salidaId = (await api.post("/api/v1/salidas", datosSalida(s, tipo, dias)) as { id: string }).id
  }

  ACTA.id = (await api.post("/api/v1/actas", { ...ACTA, id: undefined }) as { id: string }).id

  page = await browser.newPage()
  await entrarComoAdmin(page)
})

test.afterAll(async () => {
  await page?.close()
  if (!api) return
  if (ACTA.id) await api.delete(`/api/v1/actas/${ACTA.id}`)
  for (const s of [ALPINISMO, TREKKING]) {
    if (s.salidaId) {
      // La baja de una salida es logica y su fila sigue apuntando a la ruta, que
      // entonces no se puede borrar: se desvincula antes.
      await api.put(`/api/v1/salidas/${s.salidaId}`, { ...datosSalida(s, "TREKKING", DIAS_TREKKING), rutaId: null })
      await retirarSalida(api, s.salidaId)
    }
    if (s.rutaId) await api.delete(`/api/v1/rutas/${s.rutaId}`)
  }
  await api.raw.dispose()
})

const campo = (dialog: Locator, etiqueta: string) => dialog.getByLabel(etiqueta, { exact: true })

async function abrirSalidas(busqueda?: string) {
  await page.goto("/salidas")
  await expect(page.getByRole("heading", { level: 1, name: /salidas/i })).toBeVisible({ timeout: 8_000 })
  if (busqueda) {
    const buscador = page.getByPlaceholder("Buscar salidas...")
    await buscador.fill(busqueda)
    await buscador.press("Enter")
  }
}

/** Abre el dialogo de edicion desde la fila que contiene `texto`. */
async function editar(texto: string | RegExp, titulo: string): Promise<Locator> {
  const fila = page.getByRole("row").filter({ hasText: texto })
  await expect(fila).toHaveCount(1)
  await fila.getByRole("button", { name: "Editar", exact: true }).click()
  const dialog = page.getByRole("dialog", { name: titulo, exact: true })
  await expect(dialog).toBeVisible()
  return dialog
}

async function pulsarYCerrar(dialog: Locator, boton: string) {
  await dialog.getByRole("button", { name: boton, exact: true }).click()
  await expect(dialog).toBeHidden()
}

async function elegir(desplegable: Locator, opcion: string) {
  await desplegable.click()
  await page.getByRole("option", { name: opcion, exact: true }).click()
  await expect(desplegable).toHaveText(opcion)
}

/**
 * Guarda un cambio dejando la cache con los datos viejos y reabre.
 *
 * Al guardar, la aplicacion vuelve a pedir el detalle antes de cerrar el
 * dialogo, asi que al reabrir la cache ya suele estar al dia. Aqui esa peticion
 * falla (un corte de red) y la de la reapertura se retiene: el formulario se
 * rellena primero con lo viejo, y tiene que acabar con lo nuevo.
 */
async function guardarYReabrirConCacheVieja(o: {
  url: string; abrir: () => Promise<Locator>; cargado?: (dialog: Locator) => Promise<void>
  etiqueta: string; viejo: string; nuevo: string
}) {
  let dialog = await o.abrir()
  await o.cargado?.(dialog)
  await expect(campo(dialog, o.etiqueta)).toHaveValue(o.viejo)
  await campo(dialog, o.etiqueta).fill(o.nuevo)

  let cortado = true
  let cortadas = 0
  let soltar = () => {}
  const retenida = new Promise<void>((r) => { soltar = r })
  await page.route(`**${o.url}`, async (route) => {
    if (route.request().method() !== "GET") return route.fallback()
    if (cortado) { cortadas++; return route.abort() }
    await retenida
    return route.fallback()
  })
  try {
    await pulsarYCerrar(dialog, "Guardar cambios")
    expect(cortadas, "peticiones del detalle cortadas tras guardar").toBeGreaterThan(0)
    cortado = false

    dialog = await o.abrir()
    await expect(campo(dialog, o.etiqueta)).toHaveValue(o.viejo)
    soltar()
    await expect(campo(dialog, o.etiqueta)).toHaveValue(o.nuevo)
  } finally {
    soltar()
    await page.unroute(`**${o.url}`)
  }
  return dialog
}

// ─── Editar una salida ────────────────────────────────────────────────────────

test("editar una salida de alpinismo carga montaña y ruta, y al reabrir muestra lo guardado", async () => {
  await abrirSalidas(ALPINISMO.nombre)

  const comprobarCargado = async (dialog: Locator, capacidad: string) => {
    await expect(campo(dialog, "Nombre *")).toHaveValue(ALPINISMO.nombre)
    await expect(campo(dialog, "Fecha *")).toHaveValue(fechaRelativa(DIAS_ALPINISMO))
    await expect(campo(dialog, "Hora encuentro *")).toHaveValue(/^05:15/)
    await expect(campo(dialog, "Hora regreso est.")).toHaveValue(/^18:45/)
    await expect(campo(dialog, "Categoría")).toHaveText("Alpinismo")
    await expect(campo(dialog, "Montaña")).toContainText(montana.nombre)
    await expect(campo(dialog, "Ruta")).toContainText(ALPINISMO.ruta)
    await expect(campo(dialog, "Capacidad máxima")).toHaveValue(capacidad)
  }

  await test.step("carga y guarda", async () => {
    const dialog = await editar(ALPINISMO.nombre, "Editar salida")
    await comprobarCargado(dialog, "7")
    await campo(dialog, "Capacidad máxima").fill("12")
    await pulsarYCerrar(dialog, "Guardar cambios")
  })

  await test.step("persiste sin perder la ruta", async () => {
    expect(await leerSalida(ALPINISMO.salidaId)).toMatchObject({
      nombre: ALPINISMO.nombre, fechaInicio: fechaRelativa(DIAS_ALPINISMO),
      capacidadMaxima: 12, rutaId: ALPINISMO.rutaId, tipoActividad: "ALPINISMO",
    })
  })

  await test.step("reabrir sin recargar", async () => {
    const dialog = await editar(ALPINISMO.nombre, "Editar salida")
    await comprobarCargado(dialog, "12")
    await pulsarYCerrar(dialog, "Cancelar")
  })
})

test("si la caché tiene la salida vieja, al reabrir acaba mostrando la nueva", async () => {
  await abrirSalidas(ALPINISMO.nombre)
  const { capacidadMaxima } = await leerSalida(ALPINISMO.salidaId)
  const rutaCargada = async (d: Locator) => {
    await expect(campo(d, "Categoría")).toHaveText("Alpinismo")
    await expect(campo(d, "Montaña")).toContainText(montana.nombre)
    await expect(campo(d, "Ruta")).toContainText(ALPINISMO.ruta)
  }
  const dialog = await guardarYReabrirConCacheVieja({
    url: `/api/v1/salidas/${ALPINISMO.salidaId}`,
    abrir: () => editar(ALPINISMO.nombre, "Editar salida"),
    // Antes de escribir hay que esperar a la ruta: llega en otra peticion y, al
    // llegar, la aplicacion rellena el formulario entero y pisa lo escrito.
    cargado: rutaCargada,
    etiqueta: "Capacidad máxima", viejo: String(capacidadMaxima), nuevo: "15",
  })
  await rutaCargada(dialog)
  await pulsarYCerrar(dialog, "Cancelar")
})

test("editar una salida de trekking carga categoría y ruta, sin montaña", async () => {
  await abrirSalidas(TREKKING.nombre)
  const dialog = await editar(TREKKING.nombre, "Editar salida")

  await expect(campo(dialog, "Nombre *")).toHaveValue(TREKKING.nombre)
  await expect(campo(dialog, "Fecha *")).toHaveValue(fechaRelativa(DIAS_TREKKING))
  await expect(campo(dialog, "Categoría")).toHaveText("Trekking")
  await expect(campo(dialog, "Ruta")).toContainText(TREKKING.ruta)
  await expect(campo(dialog, "Montaña")).toHaveCount(0)

  await pulsarYCerrar(dialog, "Guardar cambios")
  expect(await leerSalida(TREKKING.salidaId)).toMatchObject({
    capacidadMaxima: 7, rutaId: TREKKING.rutaId, tipoActividad: "TREKKING",
  })
})

// ─── Editar un acta ───────────────────────────────────────────────────────────

/** La tabla no enseña textos del acta: se reconoce por su fecha y su hora. */
function filaDelActa(): RegExp {
  const fecha = new Date(`${ACTA.fecha}T00:00:00`)
    .toLocaleDateString("es-EC", { day: "numeric", month: "long", year: "numeric" })
  return new RegExp(`${fecha}\\s*${ACTA.hora}`)
}

test("editar un acta de socios carga sus datos, y al reabrir muestra lo guardado", async () => {
  await abrirActas()
  const fila = filaDelActa()

  const comprobarCargado = async (dialog: Locator, varios: string) => {
    await expect(campo(dialog, "Fecha *")).toHaveValue(ACTA.fecha)
    await expect(campo(dialog, "Hora *")).toHaveValue(new RegExp(`^${ACTA.hora}`))
    await expect(campo(dialog, "Lugar")).toHaveText(ACTA.lugar)
    await expect(campo(dialog, "Actividades realizadas")).toHaveValue(ACTA.actividadesRealizadasDesc)
    await expect(campo(dialog, "Actividades por realizar")).toHaveValue(ACTA.actividadesPorRealizar)
    await expect(campo(dialog, "Varios")).toHaveValue(varios)
    await expect(campo(dialog, "Observaciones")).toHaveValue(ACTA.observaciones)
  }
  const nuevo = `Varios editado ${SELLO}`

  await test.step("carga y guarda", async () => {
    const dialog = await editar(fila, "Editar acta")
    await comprobarCargado(dialog, ACTA.varios)
    await campo(dialog, "Varios").fill(nuevo)
    await pulsarYCerrar(dialog, "Guardar cambios")
  })

  await test.step("persiste sin tocar lo demás", async () => {
    expect(await api.get(`/api/v1/actas/${ACTA.id}`)).toMatchObject({
      fecha: ACTA.fecha, lugar: ACTA.lugar, varios: nuevo,
      actividadesRealizadasDesc: ACTA.actividadesRealizadasDesc,
      actividadesPorRealizar: ACTA.actividadesPorRealizar, observaciones: ACTA.observaciones,
    })
  })

  await test.step("reabrir sin recargar", async () => {
    const dialog = await editar(fila, "Editar acta")
    await comprobarCargado(dialog, nuevo)
    await pulsarYCerrar(dialog, "Cancelar")
  })
})

test("si la caché tiene el acta vieja, al reabrir acaba mostrando la nueva", async () => {
  await abrirActas()
  const { varios } = await api.get(`/api/v1/actas/${ACTA.id}`) as { varios: string }
  const dialog = await guardarYReabrirConCacheVieja({
    url: `/api/v1/actas/${ACTA.id}`,
    abrir: () => editar(filaDelActa(), "Editar acta"),
    etiqueta: "Varios", viejo: varios, nuevo: `Varios otra vez ${SELLO}`,
  })
  await pulsarYCerrar(dialog, "Cancelar")
})

// ─── Crear: lo cancelado no reaparece ─────────────────────────────────────────

async function abrirActas() {
  await page.goto("/actas")
  await expect(page.getByRole("heading", { level: 1, name: /actas/i })).toBeVisible({ timeout: 8_000 })
}

async function nuevo(boton: string): Promise<Locator> {
  await page.getByRole("button", { name: boton, exact: true }).click()
  const dialog = page.getByRole("dialog", { name: boton, exact: true })
  await expect(dialog).toBeVisible()
  return dialog
}

test("una salida nueva cancelada no deja nada al reabrir", async () => {
  await abrirSalidas()

  const comprobarVacio = async (dialog: Locator) => {
    await expect(campo(dialog, "Nombre *")).toHaveValue("")
    await expect(campo(dialog, "Fecha *")).toHaveValue("")
    await expect(campo(dialog, "Hora encuentro *")).toHaveValue("06:00")
    await expect(campo(dialog, "Categoría")).toHaveText("Seleccionar categoría...")
    await expect(campo(dialog, "Ruta")).toHaveCount(0)
    await expect(campo(dialog, "Capacidad máxima")).toHaveValue("")
  }

  let dialog = await nuevo("Nueva salida")
  await comprobarVacio(dialog)
  // La categoria primero: al elegirla se borra el nombre.
  await elegir(campo(dialog, "Categoría"), "Trekking")
  await campo(dialog, "Nombre *").fill("No se guarda")
  await campo(dialog, "Fecha *").fill(fechaRelativa(DIAS_TREKKING))
  await campo(dialog, "Hora encuentro *").fill("04:30")
  await campo(dialog, "Capacidad máxima").fill("9")
  await pulsarYCerrar(dialog, "Cancelar")

  dialog = await nuevo("Nueva salida")
  await comprobarVacio(dialog)
  await pulsarYCerrar(dialog, "Cancelar")
})

test("un acta nueva cancelada no deja nada al reabrir, y la hora depende del tipo", async () => {
  await abrirActas()

  const comprobarVacio = async (dialog: Locator) => {
    await expect(campo(dialog, "Fecha *")).toHaveValue("")
    await expect(campo(dialog, "Hora *")).toHaveValue("20:00")
    await expect(campo(dialog, "Lugar")).toHaveText("Presencial")
    for (const texto of ["Actividades realizadas", "Actividades por realizar", "Varios", "Observaciones"]) {
      await expect(campo(dialog, texto)).toHaveValue("")
    }
    // Hay socios en la lista (si no, "ninguno marcado" no diria nada).
    await expect(dialog.getByRole("checkbox").first()).toBeVisible()
    await expect(dialog.getByRole("checkbox", { checked: true })).toHaveCount(0)
  }

  let dialog = await nuevo("Nueva acta")
  await comprobarVacio(dialog)
  await campo(dialog, "Fecha *").fill(ACTA.fecha)
  await campo(dialog, "Hora *").fill("17:15")
  await elegir(campo(dialog, "Lugar"), "Virtual")
  for (const texto of ["Actividades realizadas", "Actividades por realizar", "Varios", "Observaciones"]) {
    await campo(dialog, texto).fill("No se guarda")
  }
  await dialog.getByRole("checkbox").first().click()
  await expect(dialog.getByRole("checkbox", { checked: true })).toHaveCount(1)
  await pulsarYCerrar(dialog, "Cancelar")

  dialog = await nuevo("Nueva acta")
  await comprobarVacio(dialog)
  await pulsarYCerrar(dialog, "Cancelar")

  await page.getByRole("tab", { name: "Actas de Directiva", exact: true }).click()
  dialog = await nuevo("Nueva acta")
  await expect(campo(dialog, "Hora inicio *")).toHaveValue("19:00")
  await expect(campo(dialog, "Fecha *")).toHaveValue("")
  await expect(campo(dialog, "Lugar")).toHaveCount(0)
  await pulsarYCerrar(dialog, "Cancelar")

  await page.getByRole("tab", { name: "Actas de Socios", exact: true }).click()
  dialog = await nuevo("Nueva acta")
  await comprobarVacio(dialog)
  await pulsarYCerrar(dialog, "Cancelar")
})
