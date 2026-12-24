/**
 * Comprobaciones de etiquetas accesibles, compartidas por los specs que miran
 * formularios (#272, #280).
 */

import { test, expect, type Locator } from "@playwright/test"

/**
 * Comprueba que cada etiqueta lleva a un unico campo propio dentro de
 * `contenedor`, y que pulsarla lo enfoca.
 */
export async function comprobarCampos(contenedor: Locator, etiquetas: string[]) {
  for (const etiqueta of etiquetas) {
    await test.step(`campo "${etiqueta}"`, async () => {
      const input = contenedor.getByLabel(etiqueta, { exact: true })
      await expect(input).toHaveCount(1)
      await expect(input).toBeVisible()
      // El dialogo enfoca solo su primer campo al abrirse: sin quitar antes el
      // foco, pulsar esa etiqueta no probaria nada.
      await input.blur()
      await expect(input).not.toBeFocused()
      await contenedor.getByText(etiqueta, { exact: true }).click()
      await expect(input).toBeFocused()
    })
  }
  await comprobarDistintos(contenedor, etiquetas)
}

/** Igual para los desplegables, sin pulsar la etiqueta: eso los abriria. */
export async function comprobarDesplegables(contenedor: Locator, etiquetas: string[]) {
  for (const etiqueta of etiquetas) {
    await test.step(`desplegable "${etiqueta}"`, async () => {
      const desplegable = contenedor.getByLabel(etiqueta, { exact: true })
      await expect(desplegable).toHaveCount(1)
      await expect(desplegable).toBeVisible()
      await expect(desplegable).toHaveRole("combobox")
    })
  }
  await comprobarDistintos(contenedor, etiquetas)
}

/** Dos etiquetas con el mismo `htmlFor` resolverian las dos al mismo campo. */
export async function comprobarDistintos(contenedor: Locator, etiquetas: string[]) {
  const ids = await Promise.all(
    etiquetas.map((e) => contenedor.getByLabel(e, { exact: true }).getAttribute("id")))
  expect(new Set(ids).size, `ids de los campos: ${ids.join(", ")}`).toBe(etiquetas.length)
}

/**
 * Comprueba que en `contenedor` no hay mas campos visibles que los `esperados`.
 *
 * Las listas de etiquetas de los tests se escriben a mano: sin esto, un campo
 * nuevo sin etiqueta no lo miraria nadie. Radix dibuja un <select> nativo
 * oculto junto a cada desplegable; lleva `aria-hidden` y no cuenta.
 */
export async function comprobarTotalDeCampos(contenedor: Locator, esperados: number) {
  const campos = contenedor.locator(
    ["input", "textarea", "select", "button[role=combobox]"]
      .map((s) => `${s}:not([aria-hidden=true]):visible`).join(", "))
  await expect(campos, "campos visibles del formulario").toHaveCount(esperados)
}
