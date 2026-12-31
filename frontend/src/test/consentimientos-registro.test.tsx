import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { fireEvent, render, screen } from "@testing-library/react"
import { MemoryRouter } from "react-router"
import { beforeEach, describe, expect, it, vi } from "vitest"
import api from "@/lib/api"
import { RegistroCompletarPage } from "@/pages/registro-completar"

/**
 * Los consentimientos del asistente de registro son casillas de verdad (#296).
 *
 * Eran un <div> con onClick: sin ratón no se podía completar el registro. El
 * riesgo contrario, al asociar la etiqueta, es que una pulsación cuente dos
 * veces y la casilla se quede como estaba. El teclado real lo prueba el E2E.
 */
const DOCS: Record<string, { id: string; code: string; title: string; content: string; version: number }> = {
  DATA_PROCESSING_POLICY: { id: "d1", code: "DATA_PROCESSING_POLICY", title: "Política de datos", content: "a", version: 1 },
  MEDICAL_DATA_CONSENT: { id: "d2", code: "MEDICAL_DATA_CONSENT", title: "Datos de salud", content: "b", version: 1 },
}

async function abrirPaso1() {
  vi.spyOn(api, "get").mockImplementation(async (url: string) => {
    if (url === "/v1/registro/token-info") return { data: { data: { requiresPersonalData: true, fromCsvImport: false } } }
    const doc = DOCS[/legal-documents\/(\w+)\/active/.exec(url)?.[1] ?? ""]
    if (!doc) throw new Error(`petición inesperada: ${url}`)
    return { data: { data: doc } }
  })
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={["/registro/completar?token=t"]}>
        <RegistroCompletarPage />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  const casilla = (titulo: string) =>
    screen.getByRole("checkbox", { name: `He leído y acepto el documento ${titulo}` })
  await screen.findByRole("heading", { name: "Consentimientos requeridos" })
  return { politica: casilla("Política de datos"), salud: casilla("Datos de salud") }
}

describe("consentimientos del registro", () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    localStorage.clear()
  })

  it("pulsar el texto marca su casilla una sola vez, y solo la suya", async () => {
    const { politica, salud } = await abrirPaso1()
    expect(politica).not.toBeChecked()

    fireEvent.click(screen.getAllByText(/^He leído y acepto el documento/)[0])
    expect(politica).toBeChecked()
    expect(salud).not.toBeChecked()
  })

  it("solo deja continuar con los dos aceptados, y guarda cuáles", async () => {
    const { politica, salud } = await abrirPaso1()
    const continuar = screen.getByRole("button", { name: "Continuar" })
    expect(continuar).toBeDisabled()
    fireEvent.click(politica)
    expect(continuar).toBeDisabled()
    fireEvent.click(salud)
    expect(continuar).toBeEnabled()
    fireEvent.click(salud)
    expect(continuar).toBeDisabled()
    fireEvent.click(salud)

    fireEvent.click(continuar)
    expect(JSON.parse(localStorage.getItem("registro_wizard_t")!)).toMatchObject({ step: 2, step1DocIds: ["d1", "d2"] })
  })
})
