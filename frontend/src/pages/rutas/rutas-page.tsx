import { useId, useState, useEffect, useRef } from "react"
import { useRutasList, useDeleteRuta, useAprobarRuta, useRechazarRuta } from "@/hooks/use-rutas"
import { useMountainsList } from "@/hooks/use-mountains"
import { useLookups } from "@/hooks/use-socios"
import { useAuthStore } from "@/stores/auth-store"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table"
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select"
import { Label } from "@/components/ui/label"
import { toast } from "sonner"
import {
  Plus, Search, ChevronLeft, ChevronRight, Eye, Pencil, Trash2,
  CheckCircle, XCircle, Route, SlidersHorizontal, ChevronDown, X,
} from "lucide-react"
import { RutaFormDialog } from "./ruta-form-dialog"
import { RutaDetailDialog } from "./ruta-detail-dialog"
import type { RutaSummary, TipoActividad, EstadoRuta } from "@/types/rutas"
import { TIPO_ACTIVIDAD_LABELS, CATEGORIA_BADGE, CATEGORIA_BADGE_SOLID, ESTADO_RUTA_LABELS } from "@/types/rutas"

const actividadColor       = CATEGORIA_BADGE
const actividadColorActive = CATEGORIA_BADGE_SOLID

const ACTIVIDADES: TipoActividad[] = ["ALPINISMO", "ESCALADA", "TREKKING", "CICLISMO", "INTEGRAL"]

interface AdvancedFilters {
  mountainId: string
  nivelMinimoSocioId: string
  requierePermisos: string
  tieneTrack: string
  longitudKmMin: string
  longitudKmMax: string
  desnivelPositivoMin: string
  desnivelPositivoMax: string
  duracionDiasMin: string
  duracionDiasMax: string
}

const ADVANCED_DEFAULTS: AdvancedFilters = {
  mountainId: "",
  nivelMinimoSocioId: "",
  requierePermisos: "",
  tieneTrack: "",
  longitudKmMin: "",
  longitudKmMax: "",
  desnivelPositivoMin: "",
  desnivelPositivoMax: "",
  duracionDiasMin: "",
  duracionDiasMax: "",
}

function parsePositiveInt(v: string): number | undefined {
  const n = parseInt(v, 10)
  return !isNaN(n) && n >= 0 ? n : undefined
}

function parsePositiveFloat(v: string): number | undefined {
  const n = parseFloat(v)
  return !isNaN(n) && n >= 0 ? n : undefined
}

function countActiveAdvanced(f: AdvancedFilters): number {
  return Object.values(f).filter((v) => v !== "").length
}

export function RutasPage() {
  const uid = useId()
  const user = useAuthStore((s) => s.user)
  const userRole = user?.rol?.toUpperCase() ?? ""
  const canEdit = ["ADMIN", "SECRETARIA", "DIRECTIVO"].includes(userRole)
  const canApprove = ["ADMIN", "DIRECTIVO"].includes(userRole)

  const [page, setPage] = useState(0)
  const [search, setSearch] = useState("")
  const [searchDebounced, setSearchDebounced] = useState("")
  const [estadoFilter, setEstadoFilter] = useState<string>("")
  const [rechazarTarget, setRechazarTarget] = useState<RutaSummary | null>(null)
  const [rechazarMotivo, setRechazarMotivo] = useState("")
  const rechazarRef = useRef<HTMLTextAreaElement>(null)
  const [actividadFilter, setActividadFilter] = useState<TipoActividad | null>(null)
  const [advanced, setAdvanced] = useState<AdvancedFilters>(ADVANCED_DEFAULTS)
  const [advancedOpen, setAdvancedOpen] = useState(false)

  const [createOpen, setCreateOpen] = useState(false)
  const [editRuta, setEditRuta] = useState<RutaSummary | null>(null)
  const [detailId, setDetailId] = useState<number | null>(null)

  const { data: mountainsPage } = useMountainsList({ size: 500, sort: "nombre,asc" })
  const { data: lookups } = useLookups()

  const { data: rutasPage, isLoading, isError } = useRutasList({
    page,
    q: searchDebounced || undefined,
    estado: estadoFilter || undefined,
    tipoActividad: actividadFilter ?? undefined,
    mountainId: advanced.mountainId ? parseInt(advanced.mountainId, 10) : undefined,
    nivelMinimoSocioId: advanced.nivelMinimoSocioId || undefined,
    requierePermisos: advanced.requierePermisos === "" ? undefined : advanced.requierePermisos === "true",
    tieneTrack: advanced.tieneTrack === "" ? undefined : advanced.tieneTrack === "true",
    longitudKmMin: parsePositiveFloat(advanced.longitudKmMin),
    longitudKmMax: parsePositiveFloat(advanced.longitudKmMax),
    desnivelPositivoMin: parsePositiveInt(advanced.desnivelPositivoMin),
    desnivelPositivoMax: parsePositiveInt(advanced.desnivelPositivoMax),
    duracionDiasMin: parsePositiveInt(advanced.duracionDiasMin),
    duracionDiasMax: parsePositiveInt(advanced.duracionDiasMax),
  })

  const deleteMutation = useDeleteRuta()
  const aprobarMutation = useAprobarRuta()
  const rechazarMutation = useRechazarRuta()

  useEffect(() => {
    const timer = setTimeout(() => { setSearchDebounced(search); setPage(0) }, 300)
    return () => clearTimeout(timer)
  }, [search])

  const setAdv = (key: keyof AdvancedFilters, value: string) => {
    setAdvanced((prev) => ({ ...prev, [key]: value }))
    setPage(0)
  }

  const resetAdvanced = () => {
    setAdvanced(ADVANCED_DEFAULTS)
    setPage(0)
  }

  const hasAdvancedActive = countActiveAdvanced(advanced) > 0
  const activeAdvancedCount = countActiveAdvanced(advanced)

  const handleDelete = async (r: RutaSummary) => {
    if (!confirm(`¿Eliminar ruta "${r.nombre}"?`)) return
    try { await deleteMutation.mutateAsync(r.id); toast.success("Ruta eliminada") }
    catch (err: unknown) {
      const axiosErr = err as { response?: { data?: { message?: string } } }
      toast.error(axiosErr.response?.data?.message || "Error al eliminar ruta")
    }
  }

  const handleAprobar = async (r: RutaSummary) => {
    try { await aprobarMutation.mutateAsync(r.id); toast.success("Ruta aprobada") }
    catch (error) { console.error(error); toast.error("Error al aprobar") }
  }

  const handleRechazar = async () => {
    if (!rechazarTarget || !rechazarMotivo.trim()) return
    try {
      await rechazarMutation.mutateAsync({ id: rechazarTarget.id, motivo: rechazarMotivo.trim() })
      toast.success("Ruta rechazada")
      setRechazarTarget(null)
      setRechazarMotivo("")
    } catch (error) { console.error(error); toast.error("Error al rechazar") }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-foreground">Rutas</h1>
          <p className="text-muted-foreground">
            {isLoading ? "Cargando..." : `${rutasPage?.page.totalElements ?? 0} rutas registradas`}
          </p>
        </div>
        <Button onClick={() => setCreateOpen(true)} className="gap-2">
          <Plus className="h-4 w-4" /> Proponer ruta
        </Button>
      </div>

      {/* Filters */}
      <div className="rounded-xl border border-border bg-card overflow-hidden shadow-sm">
        <div className="border-b border-border/60 bg-gradient-to-r from-violet-500/5 to-transparent px-5 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-violet-500/10">
                <Route className="h-4 w-4 text-violet-600 dark:text-violet-400" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-foreground">Buscar rutas</h2>
                <p className="text-xs text-muted-foreground mt-0.5">Filtra por actividad, nombre, montaña y más</p>
              </div>
            </div>
            {hasAdvancedActive && (
              <button
                onClick={resetAdvanced}
                className="flex items-center gap-1.5 rounded-full bg-violet-500/10 px-3 py-1 text-xs font-medium text-violet-700 dark:text-violet-400 hover:bg-violet-500/20 transition-colors"
              >
                <X className="h-3 w-3" />
                Limpiar filtros ({activeAdvancedCount})
              </button>
            )}
          </div>
        </div>

        <div className="p-5 space-y-4">
          {/* Activity type pills */}
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => { setActividadFilter(null); setPage(0) }}
              className={`rounded-full px-3 py-1 text-sm font-medium transition-colors ${
                actividadFilter === null
                  ? "bg-foreground text-background"
                  : "bg-muted text-muted-foreground hover:bg-muted/80"
              }`}
            >
              Todas
            </button>
            {ACTIVIDADES.map((a) => (
              <button
                key={a}
                onClick={() => { setActividadFilter(a); setPage(0) }}
                className={`rounded-full px-3 py-1 text-sm font-medium transition-colors ${
                  actividadFilter === a ? actividadColorActive[a] : `${actividadColor[a]} hover:opacity-80`
                }`}
              >
                {TIPO_ACTIVIDAD_LABELS[a]}
              </button>
            ))}
          </div>

          {/* Basic filters row */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="Buscar por nombre, sector o lugar..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9"
              />
            </div>
            <Select
              value={estadoFilter}
              onValueChange={(v) => { setEstadoFilter(v === "all" ? "" : v); setPage(0) }}
            >
              <SelectTrigger className="w-[160px]"><SelectValue placeholder="Estado" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todas</SelectItem>
                <SelectItem value="APROBADA">Aprobadas</SelectItem>
                <SelectItem value="PENDIENTE">Pendientes</SelectItem>
                <SelectItem value="RECHAZADA">Rechazadas</SelectItem>
              </SelectContent>
            </Select>
            <Select
              value={advanced.mountainId}
              onValueChange={(v) => setAdv("mountainId", v === "all" ? "" : v)}
            >
              <SelectTrigger className="w-[180px]"><SelectValue placeholder="Montaña" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todas las montañas</SelectItem>
                {mountainsPage?.content.map((m) => (
                  <SelectItem key={m.id} value={String(m.id)}>{m.nombre}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Advanced filters */}
          <div>
            <button
              onClick={() => setAdvancedOpen((o) => !o)}
              className="flex items-center gap-2 text-sm font-medium text-muted-foreground hover:text-foreground transition-colors"
            >
              <SlidersHorizontal className="h-4 w-4" />
              Filtros avanzados
              {activeAdvancedCount > 0 && (
                <span className="rounded-full bg-violet-500 px-1.5 py-0 text-xs text-white">
                  {activeAdvancedCount}
                </span>
              )}
              <ChevronDown className={`h-4 w-4 transition-transform ${advancedOpen ? "rotate-180" : ""}`} />
            </button>

            {advancedOpen && <div className="pt-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">

                {/* Nivel mínimo */}
                <div className="space-y-1.5">
                  <Label htmlFor={`${uid}-nivelMinimoDeSocio`} className="text-xs text-muted-foreground">Nivel mínimo de socio</Label>
                  <Select
                    value={advanced.nivelMinimoSocioId}
                    onValueChange={(v) => setAdv("nivelMinimoSocioId", v === "all" ? "" : v)}
                  >
                    <SelectTrigger id={`${uid}-nivelMinimoDeSocio`} className="h-9 text-sm"><SelectValue placeholder="Cualquier nivel" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Cualquier nivel</SelectItem>
                      {lookups?.clasificaciones
                        .slice()
                        .sort((a, b) => a.nivel - b.nivel)
                        .map((c) => (
                          <SelectItem key={c.id} value={c.id}>{c.nombre}</SelectItem>
                        ))}
                    </SelectContent>
                  </Select>
                </div>

                {/* Requiere permisos */}
                <div className="space-y-1.5">
                  <Label htmlFor={`${uid}-permisos`} className="text-xs text-muted-foreground">Permisos</Label>
                  <Select
                    value={advanced.requierePermisos}
                    onValueChange={(v) => setAdv("requierePermisos", v === "all" ? "" : v)}
                  >
                    <SelectTrigger id={`${uid}-permisos`} className="h-9 text-sm"><SelectValue placeholder="Todos" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Todos</SelectItem>
                      <SelectItem value="true">Requiere permisos</SelectItem>
                      <SelectItem value="false">Sin permisos</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {/* Tiene track GPS */}
                <div className="space-y-1.5">
                  <Label htmlFor={`${uid}-trackGps`} className="text-xs text-muted-foreground">Track GPS</Label>
                  <Select
                    value={advanced.tieneTrack}
                    onValueChange={(v) => setAdv("tieneTrack", v === "all" ? "" : v)}
                  >
                    <SelectTrigger id={`${uid}-trackGps`} className="h-9 w-full text-sm"><SelectValue placeholder="Todos" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Todos</SelectItem>
                      <SelectItem value="true">Con track GPS</SelectItem>
                      <SelectItem value="false">Sin track GPS</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {/* Longitud */}
                <div className="space-y-1.5">
                  <Label htmlFor={`${uid}-longitudKmMin`} className="text-xs text-muted-foreground">Longitud (km)</Label>
                  <div className="flex items-center gap-2">
                    <Input
                      id={`${uid}-longitudKmMin`}
                      aria-label="Longitud (km), mínimo"
                      type="number"
                      min={0}
                      max={9999}
                      placeholder="Mín"
                      value={advanced.longitudKmMin}
                      onChange={(e) => setAdv("longitudKmMin", e.target.value)}
                      className="h-9 text-sm"
                    />
                    <span className="text-muted-foreground text-xs">—</span>
                    <Input
                      aria-label="Longitud (km), máximo"
                      type="number"
                      min={0}
                      max={9999}
                      placeholder="Máx"
                      value={advanced.longitudKmMax}
                      onChange={(e) => setAdv("longitudKmMax", e.target.value)}
                      className="h-9 text-sm"
                    />
                  </div>
                </div>

                {/* Desnivel */}
                <div className="space-y-1.5">
                  <Label htmlFor={`${uid}-desnivelMin`} className="text-xs text-muted-foreground">Desnivel + (m)</Label>
                  <div className="flex items-center gap-2">
                    <Input
                      id={`${uid}-desnivelMin`}
                      aria-label="Desnivel + (m), mínimo"
                      type="number"
                      min={0}
                      max={9999}
                      placeholder="Mín"
                      value={advanced.desnivelPositivoMin}
                      onChange={(e) => setAdv("desnivelPositivoMin", e.target.value)}
                      className="h-9 text-sm"
                    />
                    <span className="text-muted-foreground text-xs">—</span>
                    <Input
                      aria-label="Desnivel + (m), máximo"
                      type="number"
                      min={0}
                      max={9999}
                      placeholder="Máx"
                      value={advanced.desnivelPositivoMax}
                      onChange={(e) => setAdv("desnivelPositivoMax", e.target.value)}
                      className="h-9 text-sm"
                    />
                  </div>
                </div>

                {/* Duración */}
                <div className="space-y-1.5">
                  <Label htmlFor={`${uid}-duracionDiasMin`} className="text-xs text-muted-foreground">Duración (días)</Label>
                  <div className="flex items-center gap-2">
                    <Input
                      id={`${uid}-duracionDiasMin`}
                      aria-label="Duración (días), mínimo"
                      type="number"
                      min={1}
                      max={365}
                      placeholder="Mín"
                      value={advanced.duracionDiasMin}
                      onChange={(e) => setAdv("duracionDiasMin", e.target.value)}
                      className="h-9 text-sm"
                    />
                    <span className="text-muted-foreground text-xs">—</span>
                    <Input
                      aria-label="Duración (días), máximo"
                      type="number"
                      min={1}
                      max={365}
                      placeholder="Máx"
                      value={advanced.duracionDiasMax}
                      onChange={(e) => setAdv("duracionDiasMax", e.target.value)}
                      className="h-9 text-sm"
                    />
                  </div>
                </div>

              </div>
            </div>}
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-border bg-card overflow-hidden shadow-sm">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Ruta</TableHead>
              <TableHead className="hidden md:table-cell">Lugar</TableHead>
              <TableHead className="hidden lg:table-cell">Dificultad</TableHead>
              <TableHead className="hidden xl:table-cell">Duración</TableHead>
              <TableHead>Estado</TableHead>
              <TableHead className="text-right">Acciones</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isError ? (
              <TableRow>
                <TableCell colSpan={6} className="py-8 text-center text-destructive">
                  Error al cargar las rutas. Intente de nuevo.
                </TableCell>
              </TableRow>
            ) : isLoading ? (
              Array.from({ length: 5 }).map((_, i) => (
                <TableRow key={i}>
                  {Array.from({ length: 6 }).map((_, j) => (
                    <TableCell key={j}><div className="h-4 w-24 animate-pulse rounded bg-muted" /></TableCell>
                  ))}
                </TableRow>
              ))
            ) : rutasPage?.content.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="py-8 text-center text-muted-foreground">
                  No se encontraron rutas con los filtros aplicados
                </TableCell>
              </TableRow>
            ) : (
              rutasPage?.content.map((r) => (
                <TableRow key={r.id} className="cursor-pointer" onClick={() => setDetailId(r.id)}>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <Route className="h-4 w-4 text-muted-foreground shrink-0" />
                      <div>
                        <p className="font-medium">{r.nombre}</p>
                        <div className="flex items-center gap-1 mt-0.5">
                          <span className={`rounded-full px-1.5 py-0 text-xs font-medium ${actividadColor[r.tipoActividad]}`}>
                            {TIPO_ACTIVIDAD_LABELS[r.tipoActividad]}
                          </span>
                          {r.sectorZona && <span className="text-xs text-muted-foreground">{r.sectorZona}</span>}
                        </div>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="hidden md:table-cell text-sm">
                    {r.tipoActividad === "INTEGRAL"
                      ? r.numeroCumbres != null
                        ? `${r.numeroCumbres} cumbres${r.lugarReferencia ? ` — ${r.lugarReferencia}` : ""}`
                        : (r.lugarReferencia ?? "—")
                      : (r.mountainNombre ?? r.lugarReferencia ?? "—")}
                  </TableCell>
                  <TableCell className="hidden lg:table-cell text-sm">
                    {r.dificultadResumen || "—"}
                  </TableCell>
                  <TableCell className="hidden xl:table-cell text-sm">
                    {r.duracionDias ? `${r.duracionDias}d` : r.duracionHoras ? `${r.duracionHoras}h` : "—"}
                  </TableCell>
                  <TableCell>
                    <Badge variant={r.estado === 'APROBADA' ? 'default' : r.estado === 'RECHAZADA' ? 'destructive' : 'secondary'}>
                      {ESTADO_RUTA_LABELS[r.estado as EstadoRuta] ?? r.estado}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex items-center justify-end gap-1">
                      <Button variant="ghost" size="icon" onClick={(e) => { e.stopPropagation(); setDetailId(r.id) }}>
                        <Eye className="h-4 w-4" />
                      </Button>
                      {canApprove && r.estado !== 'APROBADA' && (
                        <Button variant="ghost" size="icon" title="Aprobar" onClick={(e) => { e.stopPropagation(); handleAprobar(r) }}>
                          <CheckCircle className="h-4 w-4 text-green-500" />
                        </Button>
                      )}
                      {canApprove && r.estado === 'PENDIENTE' && (
                        <Button variant="ghost" size="icon" title="Rechazar" onClick={(e) => { e.stopPropagation(); setRechazarTarget(r); setRechazarMotivo("") }}>
                          <XCircle className="h-4 w-4 text-destructive" />
                        </Button>
                      )}
                      {canEdit && (
                        <Button variant="ghost" size="icon" title="Editar" aria-label={`Editar ${r.nombre}`}
                                  onClick={(e) => { e.stopPropagation(); setEditRuta(r) }}>
                          <Pencil className="h-4 w-4" />
                        </Button>
                      )}
                      {canEdit && (
                        <Button variant="ghost" size="icon" title="Eliminar" aria-label={`Eliminar ${r.nombre}`}
                                  onClick={(e) => { e.stopPropagation(); handleDelete(r) }}>
                          <Trash2 className="h-4 w-4 text-destructive" />
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      {rutasPage && rutasPage.page.totalPages > 1 && (
        <div className="flex items-center justify-between">
          <p className="text-sm text-muted-foreground">
            Página {rutasPage.page.number + 1} de {rutasPage.page.totalPages}
          </p>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" disabled={rutasPage.page.number === 0} onClick={() => setPage((p) => p - 1)}>
              <ChevronLeft className="mr-1 h-4 w-4" /> Anterior
            </Button>
            <Button variant="outline" size="sm" disabled={rutasPage.page.number >= rutasPage.page.totalPages - 1} onClick={() => setPage((p) => p + 1)}>
              Siguiente <ChevronRight className="ml-1 h-4 w-4" />
            </Button>
          </div>
        </div>
      )}

      <RutaFormDialog open={createOpen} onClose={() => setCreateOpen(false)} mode="create"
        onCreated={(id) => setDetailId(id)} />
      {editRuta && <RutaFormDialog open={!!editRuta} onClose={() => setEditRuta(null)} mode="edit" ruta={editRuta} />}
      {detailId !== null && <RutaDetailDialog open={detailId !== null} onClose={() => setDetailId(null)} rutaId={detailId} />}

      {/* Modal rechazar ruta */}
      {rechazarTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
          <div className="w-full max-w-md rounded-xl bg-card border border-border p-6 shadow-xl space-y-4">
            <h2 className="text-lg font-semibold text-foreground">Rechazar ruta</h2>
            <p className="text-sm text-muted-foreground">
              Indica el motivo del rechazo para <span className="font-medium text-foreground">{rechazarTarget.nombre}</span>.
              El proponente podrá verlo al consultar la ruta.
            </p>
            <textarea
              ref={rechazarRef}
              className="w-full min-h-[96px] rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary resize-none"
              placeholder="Ej: La información técnica es incompleta, falta el nivel de dificultad..."
              maxLength={500}
              value={rechazarMotivo}
              onChange={(e) => setRechazarMotivo(e.target.value)}
              autoFocus
            />
            <p className="text-xs text-muted-foreground text-right">{rechazarMotivo.length}/500</p>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => { setRechazarTarget(null); setRechazarMotivo("") }}>
                Cancelar
              </Button>
              <Button
                variant="destructive"
                disabled={!rechazarMotivo.trim() || rechazarMutation.isPending}
                onClick={handleRechazar}
              >
                {rechazarMutation.isPending ? "Rechazando..." : "Rechazar ruta"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
