/**
 * inscripciones.spec.ts — Quién puede entrar en una salida, y cómo
 *
 * Cubre, por la interfaz:
 *   - Perfil incompleto: bloqueado antes; el socio lo completa y se inscribe
 *   - FR-029: una cena y una reunión inscriben directo y se cancelan a menos de
 *     48 h; un entrenamiento sin ruta va a aprobación; en un paseo el plazo de
 *     48 h sí se aplica
 *   - #267: un Directivo no puede inscribir a quien no aceptó la política
 *   - Aprobación por nivel: hacen falta las dos firmas; y un rechazo
 *
 * Usa tres socios propios. Van en un solo fichero, y en este orden, porque cada
 * alta cuenta para un límite que no se puede subir (ver crearSocio en api.ts):
 * NUEVO completa su perfil en el primer test y es el que se inscribe en los
 * demás; JEFE empieza sin la política y, cuando la acepta, hace de Jefe de
 * Salida en las aprobaciones.
 */

import { test, expect, type Locator, type Page } from "@playwright/test"
import { casillaDe, comprobarClicEnTexto, marcarConTeclado, tabularHasta } from "./consentimientos"
import { entrar, irPorMenu } from "./login"
import {
  apiComoAdmin, crearSalida, crearSocio, datosDeSocio, documentosLegales, fechaRelativa, FORMATO,
  inscripcionDe, NIVEL, requisitosPendientes, retirarSalida, retirarSocio, SELLO, type Api,
} from "./api"
import { altaDeInscripcion, inscribirseEn, tarjetaDe, type SalidaDeTest } from "./tarjetas"

test.describe.configure({ mode: "serial" })

const NUEVO = { ...datosDeSocio("Nuevo"), id: "" }
const DIRECTIVO = { ...datosDeSocio("Directivo"), id: "" }
const JEFE = { ...datosDeSocio("Jefe"), id: "" }

const POLITICA = "DATA_PROCESSING_POLICY"

const salida = (que: string): SalidaDeTest => ({ nombre: `E2E ${que} ${SELLO}`, id: "" })
const SALIDAS = {
  perfil: salida("charla para el perfil"),
  cena: salida("cena del club"),
  reunion: salida("reunión de socios"),
  entrenamiento: salida("entrenamiento sin ruta"),
  paseo: salida("paseo de mañana"),
  politica: salida("feria en curso"),
  aprobar: salida("travesía que se aprueba"),
  negar: salida("travesía que se niega"),
}

let api: Api
let paginaNuevo: Page
let paginaDirectivo: Page
let paginaJefe: Page

test.beforeAll(async ({ browser, playwright }) => {
  api = await apiComoAdmin(await playwright.request.newContext({ baseURL: test.info().project.use.baseURL }))

  NUEVO.id = await crearSocio(api, NUEVO, { perfil: "vacio", nivel: NIVEL.PRINCIPIANTE })
  JEFE.id = await crearSocio(api, JEFE, { perfil: "completo", sinAceptar: [POLITICA], nivel: NIVEL.SENIOR })
  DIRECTIVO.id = await crearSocio(api, DIRECTIVO, { perfil: "completo", rol: "Directivo" })
  // La firma "de Directivo" solo la puede dar un Directivo con esta marca.
  await api.patch(`/api/v1/socios/${DIRECTIVO.id}/jefe-montana?valor=true`)

  const crear = async (s: SalidaDeTest, dias: number, formatoSalidaId: string, nivelMinimoRequeridoId?: string) => {
    s.id = await crearSalida(api, s.nombre, dias, undefined, { formatoSalidaId, nivelMinimoRequeridoId })
  }
  await crear(SALIDAS.perfil, 5, FORMATO.EVENTO_SOCIAL)
  await crear(SALIDAS.reunion, 1, FORMATO.REUNION)
  await crear(SALIDAS.entrenamiento, 1, FORMATO.ENTRENAMIENTO)
  await crear(SALIDAS.paseo, 1, FORMATO.PASEO)
  await crear(SALIDAS.politica, 0, FORMATO.EVENTO_SOCIAL)
  // Paseo sin ruta: el formato no exige comprobar nada, así que lo único que
  // puede retener la inscripción es el nivel mínimo.
  await crear(SALIDAS.aprobar, 6, FORMATO.PASEO, NIVEL.SENIOR)
  await crear(SALIDAS.negar, 7, FORMATO.PASEO, NIVEL.SENIOR)
  // SALIDAS.cena la crea su test, por la interfaz.

  const abrir = async (socio: typeof NUEVO) => {
    const page = await browser.newPage()
    await entrar(page, socio.usuario, socio.clave)
    return page
  }
  paginaNuevo = await abrir(NUEVO)
  paginaDirectivo = await abrir(DIRECTIVO)
  paginaJefe = await abrir(JEFE)
})

test.afterAll(async () => {
  for (const p of [paginaNuevo, paginaDirectivo, paginaJefe]) await p?.close()
  if (!api) return
  for (const { id } of Object.values(SALIDAS)) if (id) await retirarSalida(api, id)
  // Solo puede haber dos Jefes de Montaña, y retirar al socio no libera el puesto.
  if (DIRECTIVO.id) await api.patch(`/api/v1/socios/${DIRECTIVO.id}/jefe-montana?valor=false`)
  for (const socio of [NUEVO, JEFE, DIRECTIVO]) await retirarSocio(api, socio)
  await api.raw.dispose()
})

async function irASalidas(page: Page) {
  await irPorMenu(page, "Salidas")
  await expect(page.getByRole("heading", { level: 1, name: /salidas/i })).toBeVisible({ timeout: 8_000 })
}

/** Lo mismo con una carga completa, para ver lo que cambió fuera de esta página. */
async function recargarSalidas(page: Page) {
  await page.goto("/salidas")
  await expect(page.getByRole("heading", { level: 1, name: /salidas/i })).toBeVisible({ timeout: 8_000 })
}

/** Abre el detalle de una salida pulsando su tarjeta. */
async function abrirDetalle(page: Page, nombre: string): Promise<Locator> {
  await (await tarjetaDe(page, nombre)).getByRole("heading", { level: 3 }).click()
  const detalle = page.getByRole("dialog", { name: /detalle de la salida/i })
  await expect(detalle.getByRole("heading", { level: 2, name: nombre })).toBeVisible({ timeout: 8_000 })
  return detalle
}

/** Ejecuta `accion` y comprueba el código de la petición que provoca. */
async function esperarGuardado(page: Page, metodo: string, ruta: RegExp, estado: number, accion: () => Promise<void>) {
  const respuesta = page.waitForResponse((r) => ruta.test(r.url()) && r.request().method() === metodo)
  await accion()
  expect((await respuesta).status(), `${metodo} ${ruta}`).toBe(estado)
}

/** Acepta un documento pendiente en Perfil → Documentos, solo con teclado (#296). */
async function aceptarEnPerfil(page: Page, titulo: string) {
  const casilla = casillaDe(page, titulo)
  const confirmar = page.getByRole("button", { name: `Confirmar aceptación: ${titulo}`, exact: true })
  const leer = page.getByRole("button", { name: `Leer documento completo: ${titulo}`, exact: true })
  const ocultar = page.getByRole("button", { name: `Ocultar contenido: ${titulo}`, exact: true })
  await expect(confirmar).toBeDisabled()

  // El foco se queda en este botón, que va antes que la casilla: a ella se sigue
  // llegando con Tab.
  await tabularHasta(page, leer)
  await page.keyboard.press("Enter")
  await expect(ocultar).toBeVisible()
  await expect(leer).toHaveCount(0)
  await page.keyboard.press("Enter")
  await expect(leer).toBeVisible()
  await expect(ocultar).toHaveCount(0)

  await marcarConTeclado(page, titulo)
  await tabularHasta(page, confirmar)
  await esperarGuardado(page, "POST", /\/legal-documents\/[^/]+\/accept$/, 201, () =>
    page.keyboard.press("Enter"))
  await expect(casilla).toHaveCount(0)
}

// ─── Perfil incompleto ─────────────────────────────────────────────────────────

test("con el perfil incompleto no puede inscribirse; al completarlo, sí", async () => {
  const page = paginaNuevo
  const documentos = await documentosLegales(api)

  await test.step("antes: el detalle dice qué falta y no deja inscribirse", async () => {
    await irASalidas(page)
    const detalle = await abrirDetalle(page, SALIDAS.perfil.nombre)
    await expect(detalle.getByText(/no puedes inscribirte/i)).toBeVisible()
    await expect(detalle.getByText(/completar su número de teléfono/i)).toBeVisible()
    await expect(detalle.getByText(/registrar 2 contactos de emergencia/i)).toBeVisible()
    await expect(detalle.getByText(/completar su información médica/i)).toBeVisible()
    for (const { title } of documentos) await expect(detalle.getByText(`Debe aceptar: ${title}`)).toBeVisible()
    await expect(detalle.getByRole("button", { name: /^inscribirme$/i })).toBeDisabled()
    await page.keyboard.press("Escape")
    await expect(detalle).not.toBeVisible()
  })

  await test.step("antes: el servidor también lo rechaza", async () => {
    // El botón de la tarjeta no mira el perfil: aquí quien frena es el backend.
    const tarjeta = await tarjetaDe(page, SALIDAS.perfil.nombre)
    const rechazo = await altaDeInscripcion(page, SALIDAS.perfil.id, () =>
      tarjeta.getByRole("button", { name: /^inscribirse$/i }).click())
    expect(rechazo.status()).toBe(403)
    await expect(page.getByText(/perfil incompleto/i)).toBeVisible()
    expect(await inscripcionDe(api, SALIDAS.perfil.id, NUEVO.id)).toBeUndefined()
  })

  await test.step("completa el teléfono", async () => {
    await irPorMenu(page, "Mi Perfil")
    await page.getByRole("button", { name: /editar perfil/i }).click()
    await page.getByLabel("Teléfono", { exact: true }).fill("0991234567")
    await esperarGuardado(page, "PATCH", /\/socios\/me$/, 200, () =>
      page.getByRole("button", { name: /guardar cambios/i }).click())
  })

  // Los documentos van antes que la ficha médica: sin el consentimiento de
  // datos de salud, el backend rechaza guardarla.
  await test.step("acepta los documentos legales", async () => {
    const pestana = page.getByRole("tab", { name: /documentos/i })
    await pestana.click()
    await comprobarClicEnTexto(page, documentos[0].title)
    // El clic deja el foco en la casilla: se devuelve a la pestaña para que
    // aceptarla con teclado empiece fuera de ella.
    await pestana.click()
    for (const { title } of documentos) await aceptarEnPerfil(page, title)
    await expect(page.getByText(/todos los documentos requeridos al día/i)).toBeVisible()
  })

  await test.step("registra los contactos de emergencia", async () => {
    await page.getByRole("tab", { name: /contactos/i }).click()
    await page.getByRole("button", { name: /agregar segundo contacto/i }).click()
    for (const [i, nombre] of ["Contacto Uno E2E", "Contacto Dos E2E"].entries()) {
      await page.getByLabel("Nombre completo").nth(i).fill(nombre)
      await page.getByLabel("Relación").nth(i).selectOption("Amigo/a")
      await page.getByLabel("Celular").nth(i).fill(`099000000${i + 1}`)
    }
    await esperarGuardado(page, "PUT", /\/me\/emergency-contacts$/, 200, () =>
      page.getByRole("button", { name: /guardar contactos/i }).click())
  })

  await test.step("rellena la información médica", async () => {
    await page.getByRole("tab", { name: /salud/i }).click()
    await page.getByLabel("Tipo de sangre").selectOption("O+")
    await esperarGuardado(page, "PUT", /\/me\/medical-info$/, 200, () =>
      page.getByRole("button", { name: /guardar información médica/i }).click())
  })

  // Se vuelve con una carga completa a propósito. Volviendo por el menú, el
  // detalle sigue diciendo que faltan requisitos hasta dos minutos: el estado
  // del perfil está en caché y ni aceptar documentos ni guardar el teléfono la
  // invalidan. Es un fallo de la aplicación que este test no cubre.
  await test.step("después: se inscribe", async () => {
    await recargarSalidas(page)
    const detalle = await abrirDetalle(page, SALIDAS.perfil.nombre)
    const alta = await altaDeInscripcion(page, SALIDAS.perfil.id, () =>
      detalle.getByRole("button", { name: /^inscribirme$/i }).click())
    expect(alta.status(), await alta.text()).toBe(201)
    await expect(detalle.getByText(/no puedes inscribirte/i)).toHaveCount(0)
    await expect(detalle.getByRole("button", { name: /cancelar inscripción/i })).toBeVisible()
    expect((await inscripcionDe(api, SALIDAS.perfil.id, NUEVO.id))?.estadoInscripcion).toBe("INSCRITO")
    await page.keyboard.press("Escape")
    await expect(detalle).not.toBeVisible()
  })
})

// ─── FR-029: formato y plazo de cancelación ────────────────────────────────────

test("un Directivo crea una cena: el formulario no pide categoría ni ruta", async () => {
  const page = paginaDirectivo
  await irASalidas(page)
  await page.getByRole("button", { name: /^nueva salida$/i }).click()
  const form = page.getByRole("dialog", { name: /nueva salida/i })

  await expect(form.getByLabel("Categoría", { exact: true })).toBeVisible()
  await form.getByLabel("Formato", { exact: true }).click()
  await page.getByRole("option", { name: "Evento social", exact: true }).click()
  await expect(form.getByLabel("Categoría", { exact: true })).toHaveCount(0)
  await expect(form.getByLabel("Ruta", { exact: true })).toHaveCount(0)

  await form.getByLabel("Nombre *", { exact: true }).fill(SALIDAS.cena.nombre)
  await form.getByLabel("Fecha *", { exact: true }).fill(fechaRelativa(1))
  await form.getByRole("button", { name: /^crear salida$/i }).click()

  // Ese día ya hay otras salidas (las crea beforeAll), así que siempre avisa.
  const aviso = page.getByRole("dialog", { name: /solapamiento de fechas/i })
  const alta = page.waitForResponse(
    (r) => new URL(r.url()).pathname.endsWith("/v1/salidas") && r.request().method() === "POST")
  await aviso.getByRole("button", { name: /sí, continuar/i }).click()
  const respuesta = await alta
  expect(respuesta.status(), await respuesta.text()).toBe(201)
  SALIDAS.cena.id = (await respuesta.json()).data.id
})

for (const [que, evento] of [["cena", SALIDAS.cena], ["reunión", SALIDAS.reunion]] as const) {
  test(`${que}: inscribe directo y se puede cancelar a menos de 48 h`, async () => {
    const page = paginaNuevo
    await irASalidas(page)
    expect(await inscribirseEn(page, evento)).toBe("INSCRITO")

    const tarjeta = await tarjetaDe(page, evento.nombre)
    await esperarGuardado(page, "DELETE", new RegExp(`/salidas/${evento.id}/inscripciones/\\d+$`), 204, () =>
      tarjeta.getByRole("button", { name: /cancelar inscripción/i }).click())
    await expect(tarjeta.getByRole("button", { name: /^inscribirse$/i })).toBeVisible()
    expect(await inscripcionDe(api, evento.id, NUEVO.id)).toBeUndefined()
  })
}

test("entrenamiento sin ruta: la inscripción va a aprobación", async () => {
  const page = paginaNuevo
  await irASalidas(page)
  expect(await inscribirseEn(page, SALIDAS.entrenamiento)).toBe("PENDIENTE_APROBACION")

  // Quién falta por firmar sale del historial, que solo se pide al cargar.
  await recargarSalidas(page)
  const tarjeta = await tarjetaDe(page, SALIDAS.entrenamiento.nombre)
  await expect(tarjeta.getByText("Pendiente aprobación Jefe de Montaña y Jefe de Salida")).toBeVisible()
  await expect(tarjeta.getByRole("button", { name: /cancelar solicitud/i })).toBeVisible()
})

test("paseo a menos de 48 h: inscribe directo, pero ya no deja cancelar", async () => {
  const page = paginaNuevo
  await irASalidas(page)
  const conSesion = page.waitForRequest((r) => r.url().includes("/v1/salidas") && !!r.headers().authorization)
  expect(await inscribirseEn(page, SALIDAS.paseo)).toBe("INSCRITO")
  const { authorization } = (await conSesion).headers()

  const tarjeta = await tarjetaDe(page, SALIDAS.paseo.nombre)
  await expect(tarjeta.getByText(/ya no se puede cancelar a menos de 48 h/i)).toBeVisible()
  await expect(tarjeta.getByRole("button", { name: /cancelar/i })).toHaveCount(0)

  // La interfaz solo esconde el botón: la regla la tiene que sostener el
  // servidor. Se pide con el token de la página y no con otro login: un login
  // desde el mismo navegador revoca la sesión anterior y dejaría fuera a la página.
  const inscripcion = await inscripcionDe(api, SALIDAS.paseo.id, NUEVO.id)
  const intento = await api.raw.delete(
    `/api/v1/salidas/${SALIDAS.paseo.id}/inscripciones/${inscripcion!.id}`, { headers: { Authorization: authorization } })
  expect(intento.status()).toBe(400)
  expect(await intento.text()).toContain("48 horas")
  expect((await inscripcionDe(api, SALIDAS.paseo.id, NUEVO.id))?.estadoInscripcion).toBe("INSCRITO")
})

// ─── #267: sin la política aceptada no entra nadie ─────────────────────────────

test("un Directivo no puede inscribir a quien no aceptó la política, hasta que la acepta", async () => {
  const titulo = (await documentosLegales(api)).find((d) => d.code === POLITICA)!.title
  // Que lo único que le falte sea la política: si no, el rechazo no probaría la regla.
  expect(await requisitosPendientes(api, JEFE.id)).toEqual([`Debe aceptar: ${titulo}`])

  // La interfaz solo deja apuntar a otra persona desde el informe, y el informe
  // lo abre el Jefe de Salida de una salida en curso: el Directivo lo es de esta.
  const { id: suInscripcion } = await api.post(
    `/api/v1/salidas/${SALIDAS.politica.id}/inscripciones`, { socioId: DIRECTIVO.id }) as { id: number }
  await api.patch(`/api/v1/salidas/${SALIDAS.politica.id}/inscripciones/${suInscripcion}/jefe`)
  await api.patch(`/api/v1/salidas/${SALIDAS.politica.id}/estado`, { estado: "EN_CURSO" })

  const page = paginaDirectivo
  await irASalidas(page)
  const buscador = page.getByPlaceholder(/buscar salidas/i)
  await buscador.fill(SALIDAS.politica.nombre)
  await buscador.press("Enter")
  await page.getByRole("row").filter({ hasText: SALIDAS.politica.nombre }).click()
  await page.getByRole("dialog", { name: /detalle de la salida/i })
    .getByRole("button", { name: /llenar informe/i }).click()
  const informe = page.getByRole("dialog", { name: /crear informe de salida/i })
  await informe.getByRole("tab", { name: /participantes/i }).click()
  await informe.getByRole("button", { name: /agregar participante/i }).click()
  await informe.getByPlaceholder(/buscar socio/i).fill(JEFE.apellido)
  const candidato = informe.getByRole("button", { name: `${JEFE.apellido}, ${JEFE.nombre}` })

  await test.step("sin la política: rechazado y no queda inscrito", async () => {
    const rechazo = await altaDeInscripcion(page, SALIDAS.politica.id, () => candidato.click())
    expect(rechazo.status()).toBe(403)
    await expect(page.getByText(`Requisitos faltantes: Debe aceptar: ${titulo}`)).toBeVisible()
    expect(await inscripcionDe(api, SALIDAS.politica.id, JEFE.id)).toBeUndefined()
  })

  await test.step("el socio acepta la política en su perfil", async () => {
    await irPorMenu(paginaJefe, "Mi Perfil")
    await paginaJefe.getByRole("tab", { name: /documentos/i }).click()
    await expect(paginaJefe.getByText("Pendientes de aceptar (1)")).toBeVisible({ timeout: 8_000 })
    await aceptarEnPerfil(paginaJefe, titulo)
  })

  await test.step("con la política: el mismo Directivo ya puede", async () => {
    const alta = await altaDeInscripcion(page, SALIDAS.politica.id, () => candidato.click())
    expect(alta.status(), await alta.text()).toBe(201)
    await expect(informe.getByRole("listitem").filter({ hasText: JEFE.apellido })).toBeVisible()
    expect((await inscripcionDe(api, SALIDAS.politica.id, JEFE.id))?.estadoInscripcion).toBe("INSCRITO")
  })
})

// ─── Aprobación por nivel ──────────────────────────────────────────────────────

/** NUEVO pide plaza en una salida que exige más nivel del que tiene. */
async function solicitarSinNivel(pedida: SalidaDeTest) {
  const page = paginaNuevo
  await irASalidas(page)
  const tarjeta = await tarjetaDe(page, pedida.nombre)
  await tarjeta.getByRole("button", { name: /^inscribirse$/i }).click()
  await expect(page.getByRole("heading", { name: /requisitos no cumplidos/i })).toBeVisible()
  const alta = await altaDeInscripcion(page, pedida.id, () =>
    page.getByRole("button", { name: /continuar y solicitar aprobación/i }).click())
  expect(alta.status(), await alta.text()).toBe(201)
  expect((await alta.json()).data.estadoInscripcion).toBe("PENDIENTE_APROBACION")
}

/** Decide sobre la solicitud desde Notificaciones y devuelve el estado resultante. */
async function decidir(page: Page, pedida: SalidaDeTest, decision: "Aprobar" | "Negar", motivo: string) {
  // Carga completa: que un socio sea Jefe de Salida solo se sabe al renovar sesión.
  await page.goto("/notificaciones")
  const solicitud = page.getByText(pedida.nombre, { exact: true })
    .locator("xpath=ancestor::div[contains(@class,'rounded-lg')][1]")
  await expect(solicitud).toContainText(NUEVO.apellido, { timeout: 8_000 })
  await solicitud.getByRole("button", { name: "Decidir" }).click()
  await solicitud.getByRole("button", { name: decision }).click()
  await solicitud.getByPlaceholder(/motivo/i).fill(motivo)
  const respuesta = page.waitForResponse(
    (r) => r.url().endsWith("/aprobacion-riesgo") && r.request().method() === "PATCH")
  await solicitud.getByRole("button", { name: "Confirmar" }).click()
  const r = await respuesta
  expect(r.status(), await r.text()).toBe(200)
  return (await r.json()).data.estadoInscripcion
}

test("por debajo del nivel: hacen falta la firma del Directivo y la del Jefe de Salida", async () => {
  const { aprobar } = SALIDAS
  const { id: jefatura } = await api.post(
    `/api/v1/salidas/${aprobar.id}/inscripciones`, { socioId: JEFE.id }) as { id: number }
  await api.patch(`/api/v1/salidas/${aprobar.id}/inscripciones/${jefatura}/jefe`)

  await solicitarSinNivel(aprobar)

  await test.step("con una sola firma sigue pendiente", async () => {
    expect(await decidir(paginaDirectivo, aprobar, "Aprobar", "Lo conozco de otras salidas"))
      .toBe("PENDIENTE_APROBACION")
    await recargarSalidas(paginaNuevo)
    const tarjeta = await tarjetaDe(paginaNuevo, aprobar.nombre)
    await expect(tarjeta.getByText("Pendiente aprobación Jefe de Salida", { exact: true })).toBeVisible()
    expect((await inscripcionDe(api, aprobar.id, NUEVO.id))?.estadoInscripcion).toBe("PENDIENTE_APROBACION")
  })

  await test.step("con las dos queda inscrito", async () => {
    expect(await decidir(paginaJefe, aprobar, "Aprobar", "Va en mi cordada")).toBe("INSCRITO")
    await recargarSalidas(paginaNuevo)
    const tarjeta = await tarjetaDe(paginaNuevo, aprobar.nombre)
    await expect(tarjeta.getByRole("button", { name: /cancelar inscripción/i })).toBeVisible()
    await expect(tarjeta.getByText(/pendiente aprobación/i)).toHaveCount(0)
  })
})

test("por debajo del nivel: un rechazo deja la inscripción negada y dice el motivo", async () => {
  const { negar } = SALIDAS
  const motivo = "Falta experiencia para esta travesía"
  await solicitarSinNivel(negar)
  expect(await decidir(paginaDirectivo, negar, "Negar", motivo)).toBe("NEGADO")

  await recargarSalidas(paginaNuevo)
  const detalle = await abrirDetalle(paginaNuevo, negar.nombre)
  await expect(detalle.getByText(/tu inscripción fue negada/i)).toBeVisible()
  await expect(detalle.getByText(motivo)).toBeVisible()
  expect((await inscripcionDe(api, negar.id, NUEVO.id))?.estadoInscripcion).toBe("NEGADO")
})
