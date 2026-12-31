/**
 * Casillas de "He leído y acepto el documento …" y su manejo con teclado (#296).
 * Compartido por los specs que aceptan documentos legales.
 */

import { expect, type Locator, type Page } from "@playwright/test"

/** La casilla de un documento, por su rol y su nombre accesible completo. */
export function casillaDe(page: Page, documento: string): Locator {
  return page.getByRole("checkbox", { name: `He leído y acepto el documento ${documento}`, exact: true })
}

/**
 * Llega a `destino` pulsando Tab, como quien no usa ratón. No vale `.focus()`:
 * también enfoca lo que está fuera del orden de tabulación (`tabindex="-1"`).
 */
export async function tabularHasta(page: Page, destino: Locator) {
  await expect(destino).toBeVisible()
  // Si ya tuviera el foco, no se probaría que Tab llega.
  await expect(destino).not.toBeFocused()
  for (let i = 0; i < 60; i++) {
    await page.keyboard.press("Tab")
    if (await destino.evaluate((el) => el === document.activeElement)) return
  }
  await expect(destino, "60 pulsaciones de Tab no llegan al control").toBeFocused()
}

/** Marca la casilla de un documento solo con teclado: Tab hasta ella y Espacio. */
export async function marcarConTeclado(page: Page, documento: string) {
  const casilla = casillaDe(page, documento)
  await expect(casilla).not.toBeChecked()
  await tabularHasta(page, casilla)
  await page.keyboard.press("Space")
  await expect(casilla).toBeChecked()
}

/**
 * Pulsa dos veces el texto, no el recuadro: cada clic conmuta una sola vez y la
 * casilla acaba como estaba.
 */
export async function comprobarClicEnTexto(page: Page, documento: string) {
  const casilla = casillaDe(page, documento)
  const texto = page.getByText(`He leído y acepto el documento ${documento}`, { exact: true })
    .and(page.locator("span"))
  await expect(casilla).toBeVisible()
  const marcada = await casilla.isChecked()
  await texto.click()
  await expect(casilla).toBeChecked({ checked: !marcada })
  await texto.click()
  await expect(casilla).toBeChecked({ checked: marcada })
}
