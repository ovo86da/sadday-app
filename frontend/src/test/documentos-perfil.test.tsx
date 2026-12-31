import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { fireEvent, render, screen } from "@testing-library/react"
import { MemoryRouter } from "react-router"
import { beforeEach, describe, expect, it, vi } from "vitest"
import api from "@/lib/api"
import { PerfilPage } from "@/pages/perfil"

/**
 * Cada botón de Perfil → Documentos dice de qué documento es (#308).
 *
 * Con varios pendientes, un lector de pantalla leía el mismo nombre en todas
 * las tarjetas. El estado de envío tiene que seguir en el nombre: un aria-label
 * fijo taparía "Procesando...".
 */
const DOCS = ["Política de datos", "Datos de salud"].map((title, i) => ({
  id: `d${i}`, code: `DOC_${i}`, title, description: "", requiredStage: "REGISTRATION",
  version: 1, content: "texto", required: true,
}))

const SOCIO = {
  id: "s1", nombre: "Ana", apellido: "Paz", cedula: "", correo: "", telefono: "", direccion: "",
  fechaNacimiento: "", fechaIngreso: "", edad: 30, estadoHabilitacion: "", tipoSocio: "", nivelTecnico: "",
  rolSistema: "Socio",
}

async function abrirDocumentos() {
  vi.spyOn(api, "get").mockImplementation(async (url: string) => {
    if (url === "/v1/socios/me") return { data: { data: SOCIO } }
    if (url === "/v1/legal-documents/active") return { data: { data: DOCS } }
    if (url === "/v1/me/legal-acceptances") return { data: { data: [] } }
    throw new Error(`petición inesperada: ${url}`)
  })
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={["/perfil?tab=documentos"]}>
        <PerfilPage />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  await screen.findByText("Pendientes de aceptar (2)")
}

const boton = (name: string) => screen.getByRole("button", { name })

describe("botones de los documentos del perfil", () => {
  beforeEach(() => vi.restoreAllMocks())

  it("cada botón lleva el título de su documento", async () => {
    await abrirDocumentos()
    for (const { title } of DOCS) {
      expect(boton(`Confirmar aceptación: ${title}`)).toBeDisabled()
      expect(boton(`Leer documento completo: ${title}`)).toBeEnabled()
    }

    fireEvent.click(boton("Leer documento completo: Datos de salud"))
    expect(boton("Ocultar contenido: Datos de salud")).toBeInTheDocument()
    expect(boton("Leer documento completo: Política de datos")).toBeInTheDocument()
  })

  it("mientras se envía, el botón anuncia «Procesando...»", async () => {
    const post = vi.spyOn(api, "post").mockReturnValue(new Promise(() => {}))
    await abrirDocumentos()
    fireEvent.click(screen.getByRole("checkbox", { name: "He leído y acepto el documento Datos de salud" }))
    fireEvent.click(boton("Confirmar aceptación: Datos de salud"))

    expect(await screen.findByRole("button", { name: "Procesando..." })).toBeDisabled()
    expect(post.mock.calls).toEqual([["/v1/legal-documents/d1/accept"]])
    expect(boton("Confirmar aceptación: Política de datos")).toBeInTheDocument()
  })
})
