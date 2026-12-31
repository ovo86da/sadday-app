import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import type { ActaDetail } from "@/types/actas"
import type { SalidaDetail } from "@/types/salidas"

/**
 * Estado que se reinicia cuando cambia su origen (#274).
 *
 * Los dos diálogos se quedan montados entre aperturas (en modo crear) o reciben
 * sus datos en varias entregas (en modo editar: primero la caché, luego el
 * servidor). Inicializarlos una sola vez dejaría a la vista datos viejos, y al
 * guardar se escribirían encima de los nuevos.
 */
const datos = vi.hoisted(() => ({
  acta: undefined as unknown,
  salida: undefined as unknown,
  ruta: undefined as unknown,
  pendientes: [] as unknown[],
  refetch: vi.fn(),
  post: vi.fn(),
  actualizarActa: vi.fn(),
}))

const mutacion = vi.hoisted(() => () => ({ mutateAsync: vi.fn(), mutate: vi.fn(), isPending: false }))

vi.mock("@tanstack/react-query", async (original) => ({
  ...(await original<typeof import("@tanstack/react-query")>()),
  useQuery: () => ({ data: [], isLoading: false }),
}))
vi.mock("@/lib/api", () => ({ default: { post: datos.post, get: vi.fn() } }))
vi.mock("@/lib/auth-broadcast", () => ({
  withRefreshLock: (fn: () => Promise<void>) => fn(),
  broadcastRefreshDone: vi.fn(),
  broadcastRefreshFailed: vi.fn(),
}))
vi.mock("@/hooks/use-actas", () => ({
  useActaDetail: (id?: string) => ({ data: id ? datos.acta : undefined }),
  useCreateActa: mutacion,
  useUpdateActa: () => ({ ...mutacion(), mutateAsync: datos.actualizarActa }),
  useAgregarAsistente: mutacion,
  useEliminarAsistente: mutacion,
}))
vi.mock("@/hooks/use-salidas", () => ({
  useSalidaDetail: (id?: string) => ({ data: id ? datos.salida : undefined }),
  useSalidaLookups: () => ({ data: undefined }),
  useCreateSalida: mutacion,
  useUpdateSalida: mutacion,
  verificarSolapamiento: vi.fn(),
}))
vi.mock("@/hooks/use-socios", () => ({ useLookups: () => ({ data: undefined }) }))
vi.mock("@/hooks/use-mountains", () => ({
  useMountainsList: () => ({ data: { content: [{ id: 7, nombre: "Cotopaxi", altitud: 5897 }] } }),
}))
vi.mock("@/hooks/use-rutas", () => ({
  useRutasByMountain: (id: number | null) => ({
    data: id === 7 ? { content: [{ id: 3, nombre: "Ruta normal" }] } : undefined, isLoading: false,
  }),
  useRutasByActividad: () => ({ data: undefined, isLoading: false }),
  useRutaDetail: (id?: number) => ({ data: id ? datos.ruta : undefined }),
}))
vi.mock("@/hooks/use-informes", () => ({
  useInformesPendientesJefe: () => ({
    data: datos.pendientes, isLoading: false, refetch: datos.refetch,
  }),
}))
vi.mock("@/pages/informes/informe-jefe-dialog", () => ({ InformeJefeDialog: () => null }))

import { InformePendienteGuard } from "@/components/informe-pendiente-guard"
import { ActaFormDialog } from "@/pages/actas/acta-form-dialog"
import { SalidaFormDialog } from "@/pages/salidas/salida-form-dialog"
import { useAuthStore } from "@/stores/auth-store"

const campo = (etiqueta: string) => screen.getByLabelText(etiqueta)
const nada = () => {}

beforeEach(() => {
  Object.assign(datos, { acta: undefined, salida: undefined, ruta: undefined, pendientes: [] })
  datos.refetch.mockReset()
  datos.post.mockReset()
  datos.actualizarActa.mockReset()
})

describe("ActaFormDialog", () => {
  const acta = {
    id: "a1", tipoActa: "SOCIOS", fecha: "2026-03-01", hora: "18:30", horaFin: null,
    lugar: "Virtual", varios: "varios viejos", asistentes: [], informes: [],
  } as unknown as ActaDetail

  it("al editar muestra el acta cuando llega, y la versión nueva si se refresca", () => {
    const ui = () => <ActaFormDialog open onClose={nada} mode="edit" actaId="a1" />
    const { rerender } = render(ui())
    expect(campo("Fecha *")).toHaveValue("")

    datos.acta = acta
    rerender(ui())
    expect(campo("Fecha *")).toHaveValue("2026-03-01")
    expect(campo("Hora *")).toHaveValue("18:30")
    expect(campo("Lugar")).toHaveTextContent("Virtual")

    datos.acta = { ...acta, varios: "varios nuevos" }
    rerender(ui())
    expect(campo("Varios")).toHaveValue("varios nuevos")
  })

  it("al editar conserva lo escrito mientras los datos no cambien", () => {
    datos.acta = acta
    const ui = () => <ActaFormDialog open onClose={nada} mode="edit" actaId="a1" />
    const { rerender } = render(ui())
    expect(campo("Varios")).toHaveValue("varios viejos")
    fireEvent.change(campo("Varios"), { target: { value: "a medias" } })
    rerender(ui())
    expect(campo("Varios")).toHaveValue("a medias")
  })

  it("al crear se vacía al reabrir y toma la hora del tipo de acta", () => {
    const ui = (open: boolean, tipo: "SOCIOS" | "DIRECTIVA") =>
      <ActaFormDialog open={open} onClose={nada} mode="create" defaultTipo={tipo} />
    const { rerender } = render(ui(true, "SOCIOS"))
    expect(campo("Hora *")).toHaveValue("20:00")
    fireEvent.change(campo("Varios"), { target: { value: "borrador" } })

    rerender(ui(false, "SOCIOS"))
    rerender(ui(true, "SOCIOS"))
    expect(campo("Varios")).toHaveValue("")

    rerender(ui(true, "DIRECTIVA"))
    expect(campo("Hora inicio *")).toHaveValue("19:00")
  })

  // Un campo omitido significa «no lo toques» (#293): si el formulario se callara
  // los que se vacían, el servidor conservaría el texto viejo.
  it.each([
    ["SOCIOS", {
      "Actividades realizadas": "actividadesRealizadasDesc",
      "Actividades por realizar": "actividadesPorRealizar",
      "Varios": "varios",
      "Observaciones": "observaciones",
    }],
    ["DIRECTIVA", {
      "Hora fin": "horaFin",
      "Orden del día": "actividadesPorRealizar",
      "Desarrollo de la reunión y compromisos": "actividadesRealizadasDesc",
    }],
  ] as const)("al editar un acta de %s, lo que se vacía se envía vacío", async (tipoActa, campos) => {
    datos.acta = {
      ...acta, tipoActa, horaFin: "21:30", varios: "v", observaciones: "o",
      actividadesRealizadasDesc: "r", actividadesPorRealizar: "p",
      numeroReunion: 7, acuerdos: "a", presidenteReunionId: "s1", secretariaReunionId: "s2",
    }
    render(<ActaFormDialog open onClose={nada} mode="edit" actaId="a1" />)
    for (const etiqueta of Object.keys(campos)) {
      expect(campo(etiqueta)).not.toHaveValue("")
      fireEvent.change(campo(etiqueta), { target: { value: "" } })
    }
    fireEvent.click(screen.getByRole("button", { name: "Guardar cambios" }))

    await waitFor(() => expect(datos.actualizarActa).toHaveBeenCalledOnce())
    const enviado = datos.actualizarActa.mock.calls[0][0]
    for (const clave of Object.values(campos)) expect(enviado).toHaveProperty(clave, "")
    // Lo que el formulario no enseña no se envía: el servidor lo conserva.
    for (const clave of ["numeroReunion", "acuerdos", "presidenteReunionId", "secretariaReunionId"]) {
      expect(enviado).not.toHaveProperty(clave)
    }
  })

  it("al editar solo envía los textos que cambiaron", async () => {
    datos.acta = { ...acta, varios: null, observaciones: "o" }
    render(<ActaFormDialog open onClose={nada} mode="edit" actaId="a1" />)
    fireEvent.change(campo("Actividades realizadas"), { target: { value: "nuevo" } })
    fireEvent.click(screen.getByRole("button", { name: "Guardar cambios" }))

    await waitFor(() => expect(datos.actualizarActa).toHaveBeenCalledOnce())
    const enviado = datos.actualizarActa.mock.calls[0][0]
    expect(enviado.actividadesRealizadasDesc).toBe("nuevo")
    expect(enviado.varios).toBeUndefined()
    expect(enviado.observaciones).toBeUndefined()
  })

  it("al editar no deja guardar hasta que llega el acta", () => {
    const ui = () => <ActaFormDialog open onClose={nada} mode="edit" actaId="a1" />
    const { rerender } = render(ui())
    expect(screen.getByRole("button", { name: "Guardar cambios" })).toBeDisabled()
    datos.acta = acta
    rerender(ui())
    expect(screen.getByRole("button", { name: "Guardar cambios" })).toBeEnabled()
  })
})

describe("SalidaFormDialog", () => {
  const salida = {
    id: "s1", nombre: "Cotopaxi — Ruta normal", fechaInicio: "2027-01-10", fechaFin: "2027-01-11",
    horaEncuentroClub: "05:00", horaEstimadaRegresoClub: null, rutaId: 3, tipoActividad: "ALPINISMO",
    capacidadMaxima: 12,
  } as unknown as SalidaDetail

  it("al editar carga categoría, montaña y ruta aunque la ruta llegue después", () => {
    datos.salida = salida
    const ui = () => <SalidaFormDialog open onClose={nada} mode="edit" salidaId="s1" />
    const { rerender } = render(ui())
    expect(campo("Nombre *")).toHaveValue("Cotopaxi — Ruta normal")
    expect(campo("Categoría")).toHaveTextContent("Seleccionar categoría...")

    datos.ruta = { id: 3, tipoActividad: "ALPINISMO", mountainId: 7 }
    rerender(ui())
    expect(campo("Categoría")).toHaveTextContent("Alpinismo")
    expect(campo("Montaña")).toHaveTextContent("Cotopaxi")
    expect(campo("Ruta")).toHaveTextContent("Ruta normal")
    expect(campo("Fecha fin *")).toHaveValue("2027-01-11")
  })

  it("al editar pasa a la versión nueva si la caché se refresca", () => {
    datos.salida = salida
    const ui = () => <SalidaFormDialog open onClose={nada} mode="edit" salidaId="s1" />
    const { rerender } = render(ui())
    fireEvent.change(campo("Capacidad máxima"), { target: { value: "5" } })
    rerender(ui())
    expect(campo("Capacidad máxima")).toHaveValue(5)

    datos.salida = { ...salida, capacidadMaxima: 20 }
    rerender(ui())
    expect(campo("Capacidad máxima")).toHaveValue(20)
  })

  it("al crear se vacía al reabrir", () => {
    const ui = (open: boolean) => <SalidaFormDialog open={open} onClose={nada} mode="create" />
    const { rerender } = render(ui(true))
    fireEvent.change(campo("Nombre *"), { target: { value: "borrador" } })
    rerender(ui(false))
    rerender(ui(true))
    expect(campo("Nombre *")).toHaveValue("")
    expect(campo("Hora encuentro *")).toHaveValue("06:00")
  })
})

describe("InformePendienteGuard", () => {
  it("olvida el error de sesión al volver a entrar, y vuelve a consultar", async () => {
    const user = { socioId: "u1" } as Parameters<
      ReturnType<typeof useAuthStore.getState>["setAuth"]>[0]["user"]
    const entrar = () => useAuthStore.setState({ isAuthenticated: true, tokenExpiresAt: null, user })
    datos.pendientes = [{ salidaId: "s1", salidaNombre: "Cotopaxi" }]
    datos.post.mockRejectedValue(new Error("401"))

    act(entrar)
    render(<InformePendienteGuard>app</InformePendienteGuard>)
    fireEvent.click(screen.getByRole("button", { name: /llenar informe ahora/i }))
    await waitFor(() => expect(useAuthStore.getState().isAuthenticated).toBe(false))
    await waitFor(() => expect(screen.queryByText(/informe de salida pendiente/i)).toBeNull())
    expect(datos.refetch).toHaveBeenCalledTimes(1)

    act(entrar)
    expect(await screen.findByRole("button", { name: /llenar informe ahora/i })).toBeEnabled()
    expect(screen.queryByText(/tu sesión expiró/i)).toBeNull()
    expect(datos.refetch).toHaveBeenCalledTimes(2)
  })
})
