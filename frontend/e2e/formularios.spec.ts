/**
 * formularios.spec.ts — etiquetas accesibles de los formularios (#280)
 *
 * Cubre, comprobando que cada etiqueta lleva a su campo:
 *   - Proponer ruta, en los cinco tipos de actividad
 *   - Nueva acta, de socios y de directiva
 *   - El asistente de registro: datos personales, contactos e info medica
 *
 * Los formularios de socio y de salida estan en socios.spec.ts (#272).
 *
 * Nada de esto guarda: los dialogos se cancelan y el registro no se termina.
 * Lo unico que se crea es una invitacion, que se borra en `afterAll`.
 */

import { test, expect, type Locator, type Page } from "@playwright/test"
import { entrarComoAdmin } from "./login"
import { apiComoAdmin, SELLO, ultimoCorreoPara, type Api } from "./api"
import {
  comprobarCampos, comprobarDesplegables, comprobarDistintos, comprobarTotalDeCampos,
} from "./etiquetas"

const INVITADO = {
  cedula: String(Date.now()).slice(-10),       // 10 digitos, ficticia
  correo: `e2e.formularios.${SELLO}@sadday-e2e.test`,
}

// Una sesion por fichero, compartida entre sus tests: ver e2e/login.ts.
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

test.afterAll(async () => {
  await page?.close()
  if (!api) return
  const pendientes = async () =>
    (await api.get("/api/v1/socios/invitaciones") as { id: string; correo: string }[])
      .filter((i) => i.correo === INVITADO.correo)
  for (const { id } of await pendientes()) await api.delete(`/api/v1/socios/invitaciones/${id}`)
  expect(await pendientes(), "invitaciones de test sin borrar").toEqual([])
  await api.raw.dispose()
})

/** Elige una opcion de un desplegable de Radix, que se dibuja fuera del dialogo. */
async function elegir(desplegable: Locator, opcion: string) {
  await desplegable.click()
  await page.getByRole("option", { name: opcion, exact: true }).click()
  await expect(desplegable).toHaveText(opcion)
}

// ─── Ruta ─────────────────────────────────────────────────────────────────────

const DIFICULTAD_ALPINISMO = [
  "Escala Alpina IFAS *", "Dificultad Roca *", "Dificultad Hielo *", "Compromiso *",
  "Yosemite *", "Sadday Nivel Técnico *", "Sadday Nivel Físico *", "Equipo recomendado",
]
const DIFICULTAD_ESCALADA = {
  campos: ["N° de cintas", "Altura de la vía (m)", "Tipo de roca"],
  desplegables: ["Grado de roca *", "Tipo de escalada *"],
}

/** Lo que cambia entre tipos de actividad; el resto es comun a todos. */
const RUTAS: { tipo: string; campos: string[]; desplegables: string[] }[] = [
  {
    tipo: "Alpinismo",
    campos: ["Lugar / Zona de referencia *", "Duración (días)"],
    desplegables: ["Montaña *", ...DIFICULTAD_ALPINISMO],
  },
  {
    tipo: "Escalada",
    campos: ["Lugar / Zona de referencia *", "Duración (horas)", ...DIFICULTAD_ESCALADA.campos],
    desplegables: ["Montaña (opcional)", ...DIFICULTAD_ESCALADA.desplegables],
  },
  {
    tipo: "Trekking",
    campos: ["Lugar / Zona de referencia *", "Duración (horas)", "Tipo de terreno"],
    desplegables: ["Montaña (opcional)", "Dificultad *", "¿Ruta circular?", "¿Fuentes de agua?"],
  },
  {
    tipo: "Ciclismo",
    campos: [
      "Lugar / Zona de referencia *", "Duración (horas)", "Superficie predominante", "Ciclabilidad (%)",
    ],
    desplegables: ["Montaña (opcional)", "Tipo de bicicleta *", "Dificultad técnica (Singletrail)"],
  },
  {
    tipo: "Integral",
    campos: ["Macizo / Zona *", "Duración (horas)", "Descripción del itinerario"],
    desplegables: ["Tipo del tramo más difícil"],
  },
]

/** En una integral, los campos que añade cada tipo de tramo mas dificil. */
const TRAMOS: { tipo: string; campos: string[]; desplegables: string[] }[] = [
  { tipo: "Alpinismo", campos: [], desplegables: DIFICULTAD_ALPINISMO },
  { tipo: "Escalada", ...DIFICULTAD_ESCALADA },
  { tipo: "Trekking", campos: ["Tipo de terreno"], desplegables: ["Dificultad *"] },
  { tipo: "Ciclismo", campos: [], desplegables: ["Tipo de bicicleta *", "Dificultad técnica"] },
]

const RUTA_COMUNES = {
  campos: [
    "Nombre *", "Sector / Zona", "Longitud (km)", "Desnivel + (m)", "Desnivel − (m)",
    "Peligros / Notas", "URL Documentación", "URL Track GPS",
  ],
  desplegables: ["Nivel mínimo requerido", "¿Requiere permisos?"],
}

const ARCHIVO = "Tipo de archivo a adjuntar"

async function abrirRuta(tipo: string): Promise<Locator> {
  await page.goto("/rutas")
  await expect(page.getByRole("heading", { level: 1, name: /rutas/i })).toBeVisible({ timeout: 8_000 })
  await page.getByRole("button", { name: /^proponer ruta$/i }).click()
  const dialog = page.getByRole("dialog", { name: /proponer ruta/i })
  await expect(dialog).toBeVisible({ timeout: 5_000 })
  await dialog.getByRole("button", { name: tipo, exact: true }).click()
  return dialog
}

async function cancelar(dialog: Locator) {
  await dialog.getByRole("button", { name: /^cancelar$/i }).click()
  await expect(dialog).not.toBeVisible()
}

for (const { tipo, campos, desplegables } of RUTAS) {
  test(`los campos de una ruta de ${tipo.toLowerCase()} tienen etiqueta accesible`, async () => {
    const dialog = await abrirRuta(tipo)
    const textos = [...RUTA_COMUNES.campos, ...campos]
    const listas = [...RUTA_COMUNES.desplegables, ...desplegables]

    await comprobarCampos(dialog, textos)
    await comprobarDesplegables(dialog, [...listas, ARCHIVO])
    await comprobarDistintos(dialog, [...textos, ...listas, ARCHIVO])
    await comprobarTotalDeCampos(dialog, textos.length + listas.length + 1)

    await test.step("la etiqueta visible de los archivos enfoca su selector", async () => {
      // El `aria-label` le gana a la etiqueta como nombre accesible, asi que
      // getByLabel no la ve: que este asociada solo se nota al pulsarla.
      const selector = dialog.getByLabel(ARCHIVO, { exact: true })
      await expect(selector).not.toBeFocused()
      await dialog.getByText("Archivos (track GPX, mapa, plantilla de permiso)", { exact: true }).click()
      await expect(selector).toBeFocused()
    })

    await cancelar(dialog)
  })
}

test("al elegir montaña, la etiqueta sigue llevando al desplegable", async () => {
  const dialog = await abrirRuta("Alpinismo")
  const montana = dialog.getByLabel("Montaña *", { exact: true })
  await expect(montana).toHaveText("Selecciona una montaña...")
  await montana.click()
  // Acotado a la lista: el <select> nativo de archivos tambien tiene `option`.
  await page.getByRole("listbox").getByRole("option").first().click()
  await expect(montana).not.toHaveText("Selecciona una montaña...")
  await comprobarDesplegables(dialog, ["Montaña *"])
  // Con montaña, una ruta de alpinismo ya no pide lugar de referencia...
  await expect(dialog.getByLabel(/^lugar \/ zona de referencia/i)).toHaveCount(0)

  // ...y en trekking si lo pide, pero sin asterisco: es otro texto de etiqueta.
  await dialog.getByRole("button", { name: "Trekking", exact: true }).click()
  await comprobarCampos(dialog, ["Lugar / Zona de referencia"])
  await cancelar(dialog)
})

test("los campos del tramo más difícil de una integral tienen etiqueta accesible", async () => {
  const dialog = await abrirRuta("Integral")
  const integral = RUTAS.find((r) => r.tipo === "Integral")!
  const fijos = [
    ...RUTA_COMUNES.campos, ...RUTA_COMUNES.desplegables,
    ...integral.campos, ...integral.desplegables, ARCHIVO,
  ]

  for (const { tipo, campos, desplegables } of TRAMOS) {
    await test.step(`tramo de ${tipo.toLowerCase()}`, async () => {
      await elegir(dialog.getByLabel("Tipo del tramo más difícil", { exact: true }), tipo)
      await comprobarCampos(dialog, campos)
      await comprobarDesplegables(dialog, desplegables)
      await comprobarDistintos(dialog, [...fijos, ...campos, ...desplegables])
      await comprobarTotalDeCampos(dialog, fijos.length + campos.length + desplegables.length)
    })
  }
  await cancelar(dialog)
})

// ─── Acta ─────────────────────────────────────────────────────────────────────

const ACTAS: { tipo: string; pestana: string; campos: string[]; desplegables: string[] }[] = [
  {
    tipo: "socios",
    pestana: "Actas de Socios",
    campos: [
      "Fecha *", "Hora *", "Asistentes", "Actividades realizadas", "Actividades por realizar",
      "Varios", "Observaciones",
    ],
    desplegables: ["Lugar"],
  },
  {
    tipo: "directiva",
    pestana: "Actas de Directiva",
    campos: [
      "Fecha *", "Hora inicio *", "Hora fin", "Asistentes", "Orden del día",
      "Desarrollo de la reunión y compromisos",
    ],
    desplegables: [],
  },
]

for (const { tipo, pestana, campos, desplegables } of ACTAS) {
  test(`los campos de un acta de ${tipo} tienen etiqueta accesible`, async () => {
    await page.goto("/actas")
    await expect(page.getByRole("heading", { level: 1, name: /actas/i })).toBeVisible({ timeout: 8_000 })
    await page.getByRole("tab", { name: pestana, exact: true }).click()
    await page.getByRole("button", { name: /^nueva acta$/i }).click()
    const dialog = page.getByRole("dialog", { name: /nueva acta/i })
    await expect(dialog).toBeVisible({ timeout: 5_000 })

    await comprobarCampos(dialog, campos)
    await comprobarDesplegables(dialog, desplegables)
    await comprobarDistintos(dialog, [...campos, ...desplegables])
    // "Asistentes" tiene que ser el buscador de socios y no otro campo.
    await expect(dialog.getByLabel("Asistentes", { exact: true }))
      .toHaveAttribute("placeholder", "Buscar socio...")

    await cancelar(dialog)
  })
}

// ─── Asistente de registro ────────────────────────────────────────────────────

test("los campos del asistente de registro tienen etiqueta accesible", async ({ browser }) => {
  await api.post("/api/v1/socios", { cedula: INVITADO.cedula, correo: INVITADO.correo })
  const correo = await ultimoCorreoPara(api.raw, INVITADO.correo)
  const token = /registro\/completar\?token=([^"'&\s<]+)/.exec(correo)?.[1]
  expect(token, "enlace de registro en el correo de invitacion").toBeTruthy()

  // Quien se registra no tiene sesion: contexto aparte, sin la del admin.
  const contexto = await browser.newContext()
  try {
    const registro = await contexto.newPage()
    // El enlace del correo apunta a APP_URL, que puede ser otro puerto.
    await registro.goto(`/registro/completar?token=${token}`)
    const paso = (titulo: string) => registro.getByRole("heading", { level: 2, name: titulo, exact: true })
    const continuar = registro.getByRole("button", { name: /^continuar$/i })
    const main = registro.locator("body")

    await test.step("consentimientos", async () => {
      await expect(paso("Consentimientos requeridos")).toBeVisible({ timeout: 8_000 })
      const casillas = registro.getByRole("checkbox", { name: /^He leído y acepto el documento/ })
      await expect(casillas).toHaveCount(2)
      for (const casilla of await casillas.all()) {
        // Aquí se pulsa el recuadro; con teclado y por el texto, en cuenta.spec.ts.
        await expect(casilla).not.toBeChecked()
        await casilla.click()
        await expect(casilla).toBeChecked()
      }
      await continuar.click()
    })

    await test.step("datos personales", async () => {
      await expect(paso("Datos personales y credenciales")).toBeVisible()
      const campos = [
        "Nombre *", "Apellido *", "Fecha de nacimiento *", "Dirección *",
        "Nombre de usuario *", "Contraseña *", "Confirmar contraseña *",
      ]
      await comprobarCampos(main, campos)
      await comprobarTotalDeCampos(main, campos.length)

      const clave = `E2e-${SELLO}-Clave!9`
      const valores = ["Test", "Formularios", "1990-06-15", "Calle E2E", `e2e.f.${SELLO}`, clave, clave]
      for (const [i, campo] of campos.entries()) {
        await main.getByLabel(campo, { exact: true }).fill(valores[i])
      }
      await continuar.click()
    })

    await test.step("contactos de emergencia", async () => {
      await expect(paso("Contactos de emergencia")).toBeVisible()
      const campos = ["Nombre completo *", "Relación *", "Celular", "Dirección"]
      const ids: (string | null)[] = []
      for (const contacto of ["Contacto 1", "Contacto 2"]) {
        // Los dos repiten etiquetas y no son un `group`: se acota por el bloque
        // que encabeza cada titulo.
        const bloque = main.getByText(contacto, { exact: true }).locator("xpath=../..")
        await comprobarCampos(bloque, campos)
        await comprobarTotalDeCampos(bloque, campos.length)
        for (const c of campos) ids.push(await bloque.getByLabel(c, { exact: true }).getAttribute("id"))

        await bloque.getByLabel("Nombre completo *", { exact: true }).fill(`${contacto} E2E`)
        await bloque.getByLabel("Relación *", { exact: true }).fill("Amiga")
        await bloque.getByRole("button", { name: /guardar contacto/i }).click()
      }
      expect(new Set(ids).size, `ids de los dos contactos: ${ids.join(", ")}`).toBe(campos.length * 2)
      await continuar.click()
    })

    await test.step("información médica", async () => {
      await expect(paso("Información médica")).toBeVisible()
      await comprobarDesplegables(main, ["Tipo de sangre"])
      await comprobarTotalDeCampos(main, 1)

      const preguntas = [
        ["¿Tiene alergias relevantes?", "¿Cuáles?"],
        ["¿Tiene alguna condición médica relevante?", "¿Cuál?"],
        ["¿Usa medicación de emergencia?", "¿Cuál?"],
      ]
      for (const [i, [pregunta, detalle]] of preguntas.entries()) {
        const campo = main.getByLabel(`${pregunta} ${detalle}`, { exact: true })
        await expect(campo).toHaveCount(0)
        await main.getByText(pregunta, { exact: true }).locator("xpath=..")
          .getByRole("button", { name: "Sí", exact: true }).click()
        await expect(campo).toHaveCount(1)
        await expect(campo).toHaveRole("textbox")
        // Que el nombre sea el de su pregunta: escribir aqui no toca las otras.
        await campo.fill(`detalle ${i}`)
      }
      for (const [i, [pregunta, detalle]] of preguntas.entries()) {
        await expect(main.getByLabel(`${pregunta} ${detalle}`, { exact: true })).toHaveValue(`detalle ${i}`)
      }
      await comprobarTotalDeCampos(main, 1 + preguntas.length)
    })
  } finally {
    await contexto.close()
  }
})
