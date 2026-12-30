/**
 * Preparación de datos por API para los tests E2E.
 *
 * En la CI la base arranca vacía: solo existen los usuarios y catálogos que
 * siembra DevDataInitializer (perfil `local`). Un test que necesita una salida
 * planificada o un informe con PDF no puede contar con que "ya haya alguno":
 * antes se saltaba con `test.skip(true, …)` cuando faltaba, y en la CI faltaba
 * siempre, así que esos tests no se ejecutaron nunca. Ahora cada fichero se
 * crea lo que necesita aquí y lo retira al terminar.
 *
 * Cada login por API cuenta contra el límite de logins por minuto igual que
 * uno por la interfaz, así que se hace uno por fichero, en `beforeAll`.
 */

import { expect, type APIRequestContext, type APIResponse } from "@playwright/test"
import "./login"   // carga .env.e2e

export const MAILPIT_URL = process.env.E2E_MAILPIT_URL ?? "http://localhost:8025"

/** Sufijo único por ejecución, para no chocar con datos de una pasada anterior. */
export const SELLO = Date.now().toString(36)

/** Cliente con el token de acceso de un usuario. */
export interface Api {
  get(url: string): Promise<unknown>
  post(url: string, data?: unknown, estados?: number[]): Promise<unknown>
  put(url: string, data?: unknown): Promise<unknown>
  patch(url: string, data?: unknown): Promise<unknown>
  delete(url: string, data?: unknown, estados?: number[]): Promise<void>
  /** La petición sin interpretar, para cuando el cuerpo no es JSON. */
  raw: APIRequestContext
  headers: Record<string, string>
}

async function loginApi(request: APIRequestContext, usuario: string, clave: string): Promise<Api> {
  const login = await request.post("/api/v1/auth/login", { data: { username: usuario, password: clave } })
  expect(login.status(), `login por API de ${usuario}`).toBe(200)
  const token: string = (await login.json()).data.accessToken
  const headers = { Authorization: `Bearer ${token}` }

  const comprobar = async (metodo: string, url: string, r: APIResponse, estados: number[]) => {
    if (!estados.includes(r.status())) {
      throw new Error(`${metodo} ${url} → ${r.status()} (esperaba ${estados.join("/")}): ${await r.text()}`)
    }
  }
  const datos = async (r: APIResponse): Promise<unknown> =>
    r.status() === 204 ? undefined : ((await r.json()) as { data: unknown }).data

  return {
    raw: request,
    headers,
    async get(url) {
      const r = await request.get(url, { headers })
      await comprobar("GET", url, r, [200])
      return datos(r)
    },
    async post(url, data, estados = [200, 201]) {
      const r = await request.post(url, { headers, data })
      await comprobar("POST", url, r, estados)
      return datos(r)
    },
    async put(url, data) {
      const r = await request.put(url, { headers, data })
      await comprobar("PUT", url, r, [200])
      return datos(r)
    },
    async patch(url, data) {
      const r = await request.patch(url, { headers, data })
      await comprobar("PATCH", url, r, [200])
      return datos(r)
    },
    async delete(url, data, estados = [200, 204]) {
      const r = await request.delete(url, { headers, data })
      await comprobar("DELETE", url, r, estados)
    },
  }
}

export function apiComoAdmin(request: APIRequestContext): Promise<Api> {
  const u = process.env.E2E_ADMIN_USERNAME
  const p = process.env.E2E_ADMIN_PASSWORD
  if (!u || !p) throw new Error("Faltan E2E_ADMIN_USERNAME / E2E_ADMIN_PASSWORD en .env.e2e")
  return loginApi(request, u, p)
}

/** Fecha local en ISO (yyyy-mm-dd) desplazada `dias` respecto a hoy. */
export function fechaRelativa(dias: number): string {
  const d = new Date()
  d.setDate(d.getDate() + dias)
  const dd = (n: number) => String(n).padStart(2, "0")
  return `${d.getFullYear()}-${dd(d.getMonth() + 1)}-${dd(d.getDate())}`
}

/** Formatos de salida que siembra Flyway (V2). */
export const FORMATO = {
  REUNION: "FS002",
  EVENTO_SOCIAL: "FS003",
  ENTRENAMIENTO: "FS004",
  PASEO: "FS005",
} as const

/** Niveles técnicos que siembra Flyway (V2), de los que usan los tests. */
export const NIVEL = { PRINCIPIANTE: "SO002", SENIOR: "SO004" } as const

/**
 * Crea una salida a `desdeHoy` días (negativo = en el pasado). Sin formato ni
 * nivel mínimo, salvo que se pidan en `extra`.
 */
export async function crearSalida(
  api: Api, nombre: string, desdeHoy: number, rutaId?: number,
  extra: { formatoSalidaId?: string; nivelMinimoRequeridoId?: string } = {},
): Promise<string> {
  const salida = await api.post("/api/v1/salidas", {
    nombre,
    fechaInicio: fechaRelativa(desdeHoy),
    fechaFin: fechaRelativa(desdeHoy),
    horaEncuentroClub: "05:00:00",
    horaEstimadaRegresoClub: "18:00:00",
    rutaId,
    ...extra,
  }) as { id: string }
  return salida.id
}

/** Baja lógica de una salida. Una ya REALIZADA no se puede borrar: se deja. */
export async function retirarSalida(api: Api, id: string): Promise<void> {
  await api.delete(`/api/v1/salidas/${id}`, { motivo: "Limpieza de datos de test E2E" }, [200, 204, 400, 404, 409, 422])
}

/**
 * Busca en mailpit el último correo enviado a `destinatario` y devuelve su
 * texto. Reintenta: el backend envía el correo de forma asíncrona.
 *
 * `asunto` hace falta cuando esa dirección ya recibió otro correo: sin él, la
 * primera consulta encuentra el anterior y no espera al nuevo.
 */
export async function ultimoCorreoPara(
  request: APIRequestContext, destinatario: string, asunto?: string,
): Promise<string> {
  let id: string | undefined
  await expect.poll(async () => {
    const r = await request.get(`${MAILPIT_URL}/api/v1/search`, {
      params: { query: `to:"${destinatario}"${asunto ? ` subject:"${asunto}"` : ""}` },
    })
    if (!r.ok()) return undefined
    const { messages } = await r.json() as { messages: { ID: string }[] }
    id = messages[0]?.ID
    return id
  }, { message: `correo para ${destinatario} en mailpit (${MAILPIT_URL})`, timeout: 15_000 }).toBeTruthy()

  const r = await request.get(`${MAILPIT_URL}/api/v1/message/${id}`)
  expect(r.ok(), "leer el correo de mailpit").toBeTruthy()
  const m = await r.json() as { Text: string; HTML: string }
  return `${m.Text}\n${m.HTML}`
}

/**
 * Saca el token del enlace a `ruta` que lleva un correo. Solo el token: el
 * enlace apunta al APP_URL del backend, que puede no ser el baseURL del test.
 */
export function tokenDelEnlace(correo: string, ruta: string): string {
  const token = new RegExp(`${ruta}\\?token=([^"'&\\s<]+)`).exec(correo)?.[1]
  if (!token) throw new Error(`El correo no trae un enlace a ${ruta}:\n${correo}`)
  return decodeURIComponent(token)
}

export interface DatosSocio {
  nombre: string
  apellido: string
  cedula: string
  correo: string
  usuario: string
  clave: string
  telefono: string
}

let sociosGenerados = 0

/** Datos únicos y ficticios. `alias` distingue a los socios de una misma pasada. */
export function datosDeSocio(alias: string): DatosSocio {
  // Cédula, correo y usuario son únicos en la base. El contador evita que dos
  // socios creados en el mismo milisegundo compartan cédula.
  const cedula = String(Date.now() + sociosGenerados++).slice(-10)
  return {
    nombre: "E2E",
    apellido: `${alias}${SELLO}`,
    cedula,
    correo: `e2e.${alias.toLowerCase()}.${SELLO}@sadday-e2e.test`,
    usuario: `e2e.${alias.toLowerCase()}.${SELLO}`,
    clave: `E2e-${SELLO}-Clave!9`,
    telefono: "0991234567",
  }
}

export interface DocumentoLegal { id: string; code: string; title: string }

export async function documentosLegales(api: Api): Promise<DocumentoLegal[]> {
  return await api.get("/api/v1/legal-documents/active") as DocumentoLegal[]
}

/** Id del socio con esa cédula, o undefined si aún no completó el registro. */
export async function buscarSocio(api: Api, cedula: string): Promise<string | undefined> {
  const { content } = await api.get(`/api/v1/socios?q=${cedula}`) as { content: { id: string }[] }
  return content[0]?.id
}

/**
 * Da de alta por API un socio desechable (invitación, correo y registro) y
 * devuelve su id.
 *
 * `perfil: "vacio"` lo deja sin teléfono, contactos, ficha médica ni
 * documentos; `"completo"`, listo para inscribirse, salvo los códigos de
 * documento de `sinAceptar`.
 *
 * OJO: POST /registro/complete admite 10 altas cada 10 minutos por IP, y no es
 * configurable. La suite entera gasta 5 (una es de socios.spec.ts), justo lo
 * que cabe para pasarla dos veces seguidas. Antes de añadir otra alta, mira si
 * sirve un socio que ya exista en el fichero.
 */
export async function crearSocio(
  api: Api, datos: DatosSocio,
  opciones: { perfil: "vacio" | "completo"; sinAceptar?: string[]; rol?: string; nivel?: string },
): Promise<string> {
  const completo = opciones.perfil === "completo"

  await api.post("/api/v1/socios", {
    cedula: datos.cedula, correo: datos.correo, telefono: completo ? datos.telefono : undefined,
  })
  const token = tokenDelEnlace(await ultimoCorreoPara(api.raw, datos.correo), "/registro/completar")

  const sinAceptar = opciones.sinAceptar ?? []
  const wizard = completo ? {
    documentIdsToAccept: (await documentosLegales(api)).filter((d) => !sinAceptar.includes(d.code)).map((d) => d.id),
    contactosEmergencia: [
      { nombreCompleto: "Contacto Uno E2E", relacion: "Hermana", celular: "0990000001" },
      { nombreCompleto: "Contacto Dos E2E", relacion: "Padre", celular: "0990000002" },
    ],
    informacionMedica: {
      bloodType: "O+", hasRelevantAllergies: false,
      hasRelevantMedicalCondition: false, usesEmergencyMedication: false,
    },
  } : {}
  const registro = await api.raw.post("/api/v1/registro/complete", {
    data: {
      token,
      nombre: datos.nombre,
      apellido: datos.apellido,
      fechaNacimiento: "1990-06-15",
      direccion: "Calle Ficticia 123",
      username: datos.usuario,
      password: datos.clave,
      confirmPassword: datos.clave,
      ...wizard,
    },
  })
  expect(registro.status(),
    `registro de ${datos.usuario} (429 = agotadas las 10 altas por 10 minutos): ${await registro.text()}`).toBe(200)

  const id = await buscarSocio(api, datos.cedula)
  if (!id) throw new Error(`${datos.usuario} completó el registro pero no aparece en /socios`)

  if (opciones.rol) {
    const { rolesSistema } = await api.get("/api/v1/socios/lookups") as { rolesSistema: { id: number; nombre: string }[] }
    const rol = rolesSistema.find((r) => r.nombre === opciones.rol)
    if (!rol) throw new Error(`No existe el rol ${opciones.rol}`)
    await api.patch(`/api/v1/socios/${id}/rol`, { rolSistemaId: rol.id })
  }
  if (opciones.nivel) {
    await api.patch(`/api/v1/socios/${id}/nivel-tecnico`, { nivelTecnicoId: opciones.nivel })
  }
  return id
}

/**
 * Retira a un socio de test. No se borra: quien aceptó un documento legal no
 * se puede eliminar (la aceptación es evidencia y su FK lo impide), así que se
 * le da de baja, que es lo que hace la secretaría. Si solo llegó a la
 * invitación, se elimina la invitación.
 */
export async function retirarSocio(api: Api, socio: { cedula: string; correo: string }): Promise<void> {
  const id = await buscarSocio(api, socio.cedula)
  if (id) await api.post(`/api/v1/admin/socios/${id}/retire`, { reason: "Limpieza de datos de test E2E" })
  const invitaciones = await api.get("/api/v1/socios/invitaciones") as { id: string; correo: string }[]
  for (const inv of invitaciones.filter((i) => i.correo === socio.correo)) {
    await api.delete(`/api/v1/socios/invitaciones/${inv.id}`)
  }
}

/** Requisitos de perfil que le faltan a un socio, vistos por un admin. */
export async function requisitosPendientes(api: Api, socioId: string): Promise<string[]> {
  const estado = await api.get(`/api/v1/admin/socios/${socioId}/profile-completion-status`) as EstadoPerfil
  return estado.missingRequirements
}

/** Inscripción de un socio en una salida, o undefined si no está en ella. */
export async function inscripcionDe(
  api: Api, salidaId: string, socioId: string,
): Promise<{ id: number; estadoInscripcion: string } | undefined> {
  const { participantes } = await api.get(`/api/v1/salidas/${salidaId}`) as {
    participantes: { id: number; socioId: string; estadoInscripcion: string }[]
  }
  return participantes.find((p) => p.socioId === socioId)
}

export function apiComoSocio(request: APIRequestContext): Promise<Api> {
  const u = process.env.E2E_SOCIO_USERNAME
  const p = process.env.E2E_SOCIO_PASSWORD
  if (!u || !p) throw new Error("Faltan E2E_SOCIO_USERNAME / E2E_SOCIO_PASSWORD en .env.e2e")
  return loginApi(request, u, p)
}

interface EstadoPerfil {
  canEnrollActivities: boolean
  missingRequirements: string[]
  pendingDocuments: string[]
  expiredDocuments: string[]
}

/**
 * Deja al usuario de `api` en condiciones de inscribirse en salidas.
 *
 * El backend solo deja auto-inscribirse a quien tiene el perfil completo: dos
 * contactos de emergencia, ficha medica y los documentos legales obligatorios
 * aceptados. Los usuarios que siembra DevDataInitializer no tienen nada de eso,
 * asi que en una base limpia el alta devuelve 403 "Perfil incompleto". Solo se
 * rellena lo que falta, para no pisar datos que alguien haya puesto a mano.
 */
export async function completarPerfilParaInscribirse(api: Api): Promise<void> {
  const estado = await api.get("/api/v1/me/profile-completion-status") as EstadoPerfil
  if (estado.canEnrollActivities) return

  const falta = (texto: RegExp) => estado.missingRequirements.some((m) => texto.test(m))

  // Los documentos van primero: la ficha medica se rechaza con 403 si antes
  // no se acepto el consentimiento de datos de salud (MEDICAL_DATA_CONSENT).
  const codigos = [...estado.pendingDocuments, ...estado.expiredDocuments]
  if (codigos.length > 0) {
    const activos = await api.get("/api/v1/legal-documents/active") as { id: string; code: string }[]
    for (const codigo of codigos) {
      const doc = activos.find((d) => d.code === codigo)
      if (!doc) throw new Error(`El perfil pide aceptar ${codigo}, pero no esta entre los documentos activos`)
      await api.post(`/api/v1/legal-documents/${doc.id}/accept`)
    }
  }

  if (falta(/contactos de emergencia/i)) {
    await api.raw.put("/api/v1/me/emergency-contacts", {
      headers: api.headers,
      data: {
        contactos: [
          { orden: 1, nombreCompleto: "Contacto Uno E2E", relacion: "Hermana", celular: "0990000001" },
          { orden: 2, nombreCompleto: "Contacto Dos E2E", relacion: "Padre", celular: "0990000002" },
        ],
      },
    }).then((r) => expect(r.status(), "contactos de emergencia").toBe(200))
  }
  if (falta(/informaci[oó]n m[eé]dica/i)) {
    await api.raw.put("/api/v1/me/medical-info", {
      headers: api.headers,
      data: {
        bloodType: "O+",
        hasRelevantAllergies: false,
        hasRelevantMedicalCondition: false,
        usesEmergencyMedication: false,
      },
    }).then((r) => expect(r.status(), "informacion medica").toBe(200))
  }

  // Si aun falta algo (p. ej. el telefono, que este helper no toca), mejor
  // fallar aqui con el motivo que dejar que el test lo descubra como un 403.
  const despues = await api.get("/api/v1/me/profile-completion-status") as EstadoPerfil
  expect(despues.missingRequirements, "requisitos de perfil pendientes tras completarlo").toEqual([])
  expect(despues.canEnrollActivities).toBe(true)
}
