/**
 * La vista de salidas del socio: una tarjeta por salida, con su botón de
 * inscribirse o cancelar. Compartido por salidas.spec.ts e inscripciones.spec.ts.
 */

import { expect, type Locator, type Page } from "@playwright/test"

export interface SalidaDeTest { nombre: string; id: string }

/** Filtra por nombre y devuelve la tarjeta de esa salida. */
export async function tarjetaDe(page: Page, nombre: string): Promise<Locator> {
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

/** Ejecuta `accion` y devuelve la respuesta al alta de inscripcion que provoca. */
export async function altaDeInscripcion(page: Page, salidaId: string, accion: () => Promise<void>) {
  const alta = page.waitForResponse(
    (r) => r.url().includes(`/salidas/${salidaId}/inscripciones`) && r.request().method() === "POST")
  await accion()
  return alta
}

/** Pulsa "Inscribirse" en la tarjeta y devuelve el estado que asigno el backend. */
export async function inscribirseEn(page: Page, salida: SalidaDeTest): Promise<string> {
  const tarjeta = await tarjetaDe(page, salida.nombre)
  const respuesta = await altaDeInscripcion(page, salida.id, () =>
    tarjeta.getByRole("button", { name: /^inscribirse$/i }).click())
  expect(respuesta.status(), `alta de inscripcion: ${await respuesta.text()}`).toBe(201)
  return (await respuesta.json()).data.estadoInscripcion
}
