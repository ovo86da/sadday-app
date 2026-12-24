import { useId, useRef, useState } from "react"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command"
import { Check, ChevronsUpDown, ChevronUp, ChevronDown, X, Upload, FileText, AlertTriangle } from "lucide-react"
import { cn } from "@/lib/utils"
import { toast } from "sonner"
import { analizarGpx, type DatosDelTrack } from "@/lib/analizar-gpx"
import { useCreateRuta, useUpdateRuta, useRutaDetail } from "@/hooks/use-rutas"
import api from "@/lib/api"
import { useMountainsList, useMountainLookups } from "@/hooks/use-mountains"
import type { RutaSummary, CreateRutaRequest, TipoActividad, TipoDocumentoRuta } from "@/types/rutas"
import { TIPO_ACTIVIDAD_LABELS, TIPOS_ESCALADA, TIPOS_BICICLETA, DIFICULTADES_CICLISMO, TIPO_BICICLETA_LABELS,
  OPCION_TIPO_DOCUMENTO, ORDEN_SELECTOR_TIPO, errorDeTamano } from "@/types/rutas"

interface Props {
  open: boolean
  onClose: () => void
  mode: "create" | "edit"
  ruta?: RutaSummary
  initialMountainId?: number
  /**
   * Se llama con el id de la ruta recien creada.
   *
   * Existe porque a una ruta que todavia no existe no se le puede adjuntar un
   * fichero: no hay id al que asociarlo. En lugar de un boton de subir que no
   * podria funcionar, al crear se abre el detalle, que es donde si se puede.
   */
  onCreated?: (id: number) => void
}

const EMPTY_FORM = {
  nombre: "", tipoActividad: "ALPINISMO" as TipoActividad,
  mountainId: "", lugarReferencia: "", sectorZona: "",
  longitudKm: "", desnivelPositivoM: "", desnivelNegativoM: "",
  duracionDias: "", duracionHoras: "",
  peligrosNotas: "", requierePermisos: "false", documentacionUrl: "", trackUrl: "",
  nivelMinimoSocioId: "",
  // Alpinismo
  escalaAlpinaIfasId: "", dificultadRocaId: "", dificultadHieloId: "",
  compromisoId: "", yosemiteId: "", saddayNivelTecnicoId: "", saddayNivelFisicoId: "",
  equipoMontanaId: "",
  // Escalada
  tipoEscalada: "", numCintas: "", alturaViaM: "", tipoRoca: "",
  // Trekking
  dificultadSenderismoId: "", esCircular: "false", fuentesAgua: "false", tipoTerreno: "",
  // Ciclismo
  tipoBicicleta: "", dificultadTecnicaCiclismo: "", superficiePredominante: "", ciclabilidadPct: "",
  // Integral
  dificultadMaxTipo: "", dificultadMaximaDescripcion: "", descripcionItinerario: "",
}

export function RutaFormDialog({ open, onClose, mode, ruta, initialMountainId, onCreated }: Props) {
  const uid = useId()
  const { data: rutaDetail } = useRutaDetail(mode === "edit" ? ruta?.id : undefined)
  const createMutation = useCreateRuta()
  const updateMutation = useUpdateRuta(ruta?.id ?? 0)

  const { data: mountainsPage } = useMountainsList({ size: 500, sort: "nombre,asc" })
  const mountains = mountainsPage?.content ?? []
  const { data: lookups } = useMountainLookups()

  const [mountainOpen, setMountainOpen] = useState(false)
  const [addCumbreOpen, setAddCumbreOpen] = useState(false)
  const [integralCumbres, setIntegralCumbres] = useState<number[]>([])
  const [form, setForm] = useState({ ...EMPTY_FORM })

  /**
   * Ficheros elegidos antes de que la ruta exista.
   *
   * No se pueden subir todavia: el endpoint los cuelga de una ruta y aqui no
   * hay id. Se guardan y se suben en cuanto la creacion devuelve uno. Si la
   * creacion falla, el dialogo sigue abierto con la cola intacta, asi que no
   * se pierde la seleccion.
   */
  const [pendientes, setPendientes] = useState<{ file: File; tipo: TipoDocumentoRuta }[]>([])
  const [tipoArchivo, setTipoArchivo] = useState<TipoDocumentoRuta>("TRACK_GPX")
  const archivoInputRef = useRef<HTMLInputElement>(null)

  const syncKey = `${mode}-${rutaDetail?.id ?? "new"}-${open}`
  const [prevSyncKey, setPrevSyncKey] = useState(syncKey)
  if (syncKey !== prevSyncKey) {
    setPrevSyncKey(syncKey)
    // Al abrir o cerrar el dialogo se vacia la cola: un fichero elegido en una
    // creacion cancelada no debe acabar subido a la ruta siguiente.
    setPendientes([])
    if (mode === "edit" && rutaDetail) {
      const alp = rutaDetail.alpinismo
      const esc = rutaDetail.escalada
      const trk = rutaDetail.trekking
      const cic = rutaDetail.ciclismo
      const int = rutaDetail.integral
      setForm({
        nombre:              rutaDetail.nombre,
        tipoActividad:       rutaDetail.tipoActividad,
        mountainId:          rutaDetail.mountainId ? String(rutaDetail.mountainId) : "",
        lugarReferencia:     rutaDetail.lugarReferencia ?? "",
        sectorZona:          rutaDetail.sectorZona ?? "",
        longitudKm:          rutaDetail.longitudKm ? String(rutaDetail.longitudKm) : "",
        desnivelPositivoM:   rutaDetail.desnivelPositivoM != null ? String(rutaDetail.desnivelPositivoM) : "",
        desnivelNegativoM:   rutaDetail.desnivelNegativoM != null ? String(rutaDetail.desnivelNegativoM) : "",
        duracionDias:        rutaDetail.duracionDias ? String(rutaDetail.duracionDias) : "",
        duracionHoras:       rutaDetail.duracionHoras ? String(rutaDetail.duracionHoras) : "",
        peligrosNotas:       rutaDetail.peligrosNotas ?? "",
        requierePermisos:    String(rutaDetail.requierePermisos),
        documentacionUrl:    rutaDetail.documentacionUrl ?? "",
        trackUrl:            rutaDetail.trackUrl ?? "",
        nivelMinimoSocioId:  rutaDetail.nivelMinimoSocioId ?? "",
        // Alpinismo
        escalaAlpinaIfasId:  alp?.escalaAlpinaIfasId ?? "",
        dificultadRocaId:    alp?.dificultadRocaId ?? esc?.dificultadRocaId ?? "",
        dificultadHieloId:   alp?.dificultadHieloId ?? "",
        compromisoId:        alp?.compromisoId ?? "",
        yosemiteId:          alp?.yosemiteId ?? "",
        saddayNivelTecnicoId:alp?.saddayNivelTecnicoId ?? "",
        saddayNivelFisicoId: alp?.saddayNivelFisicoId ?? "",
        equipoMontanaId:     alp?.equipoMontanaId ? String(alp.equipoMontanaId) : "",
        // Escalada
        tipoEscalada:        esc?.tipoEscalada ?? "",
        numCintas:           esc?.numCintas ? String(esc.numCintas) : "",
        alturaViaM:          esc?.alturaViaM ? String(esc.alturaViaM) : "",
        tipoRoca:            esc?.tipoRoca ?? "",
        // Trekking
        dificultadSenderismoId: trk?.dificultadId ?? "",
        esCircular:          trk ? String(trk.esCircular) : "false",
        fuentesAgua:         trk ? String(trk.fuentesAgua) : "false",
        tipoTerreno:         trk?.tipoTerreno ?? "",
        // Ciclismo
        tipoBicicleta:       cic?.tipoBicicleta ?? "",
        dificultadTecnicaCiclismo: cic?.dificultadTecnica ?? "",
        superficiePredominante:    cic?.superficiePredominante ?? "",
        ciclabilidadPct:     cic?.ciclabilidadPct ? String(cic.ciclabilidadPct) : "",
        // Integral
        dificultadMaxTipo:           int?.dificultadMaxTipo ?? "",
        dificultadMaximaDescripcion: int?.dificultadMaximaDescripcion ?? "",
        descripcionItinerario:       int?.descripcionItinerario ?? "",
      })
      setIntegralCumbres(int?.cumbres.map((c) => c.mountainId) ?? [])
    } else if (mode === "create") {
      setForm({ ...EMPTY_FORM, mountainId: initialMountainId ? String(initialMountainId) : "" })
      setIntegralCumbres([])
    }
  }

  const update = (field: string, value: string) => setForm((p) => ({ ...p, [field]: value }))

  // ── Datos tomados del GPX (FR-023) ────────────────────────────────────────
  //
  // Lo que el track propone, y los campos que la persona ya habia escrito con
  // otro valor. Un campo escrito NO se pisa: se avisa y se ofrece usarlo. Pisar
  // lo que alguien acaba de teclear es la forma mas rapida de que deje de
  // confiar en el formulario.
  const [track, setTrack] = useState<DatosDelTrack | null>(null)
  const [conflictos, setConflictos] = useState<{ campo: string; etiqueta: string; propuesto: string }[]>([])
  /** Motivo por el que la duracion del track no se pudo volcar a ningun campo. */
  const [duracionSinSitio, setDuracionSinSitio] = useState<string | null>(null)

  /** Analiza el GPX y rellena solo lo que este vacio. */
  const tomarDatosDelGpx = async (file: File) => {
    let datos: DatosDelTrack | null = null
    try {
      datos = analizarGpx(await file.text())
    } catch {
      datos = null
    }
    if (!datos) {
      toast.error("No se pudieron leer los datos del track")
      return
    }
    setTrack(datos)

    const propuestas: { campo: string; etiqueta: string; valor: string }[] = [
      { campo: "longitudKm",        etiqueta: "Longitud",   valor: String(datos.distanciaKm) },
      { campo: "desnivelPositivoM", etiqueta: "Desnivel +", valor: String(datos.desnivelPositivoM) },
      { campo: "desnivelNegativoM", etiqueta: "Desnivel \u2212", valor: String(datos.desnivelNegativoM) },
    ]
    // El formulario dibuja UN SOLO campo de duracion: dias si la actividad es
    // alpinismo, horas en los demas casos. Asi que la cifra del track solo cabe
    // si la unidad coincide con el campo que hay. Cuando no coincide no se
    // rellena nada y se explica, en vez de descartarla en silencio: convertir
    // 8,4 h en «1 dia» seria inventarse el dato.
    const midePorDias = form.tipoActividad === "ALPINISMO"
    setDuracionSinSitio(null)
    if (datos.duracionHoras != null) {
      if (midePorDias) {
        setDuracionSinSitio(
          `El track dura ${datos.duracionHoras} h, pero una ruta de alpinismo mide la ` +
          `duración en días. No se ha rellenado: ponlo a mano si procede.`)
      } else {
        propuestas.push({ campo: "duracionHoras", etiqueta: "Duración (h)", valor: String(datos.duracionHoras) })
      }
    }
    if (datos.duracionDias != null) {
      if (midePorDias) {
        propuestas.push({ campo: "duracionDias", etiqueta: "Duración (días)", valor: String(datos.duracionDias) })
      } else {
        setDuracionSinSitio(
          `El track abarca ${datos.duracionDias} día(s), pero esta actividad mide la duración ` +
          `en horas. No se ha rellenado: ponlo a mano si procede.`)
      }
    }

    // Se calcula FUERA del updater de setForm. Meter el empuje a `choques`
    // dentro era un efecto secundario en una funcion que React invoca dos veces
    // en modo estricto —justo para destapar esto—, y la lista de conflictos
    // salia duplicada.
    const choques: { campo: string; etiqueta: string; propuesto: string }[] = []
    const siguiente = { ...form }
    for (const { campo, etiqueta, valor } of propuestas) {
      const actual = String(form[campo as keyof typeof form] ?? "")
      if (actual === "") siguiente[campo as keyof typeof form] = valor as never
      else if (actual !== valor) choques.push({ campo, etiqueta, propuesto: valor })
    }
    setForm(siguiente)
    setConflictos(choques)

    const rellenados = propuestas.length - choques.length
    toast.success(rellenados > 0
      ? `${rellenados} campo(s) rellenados desde el track`
      : "El track no aporta nada que no estuviera ya escrito")
  }

  /** Acepta el valor que propone el track para un campo concreto. */
  const aceptarPropuesta = (campo: string, valor: string) => {
    update(campo, valor)
    setConflictos((c) => c.filter((x) => x.campo !== campo))
  }

  const selectedMountain = mountains.find((m) => String(m.id) === form.mountainId)
  const tipo = form.tipoActividad as TipoActividad

  /**
   * Sube la cola a la ruta recien creada y devuelve los nombres que fallaron.
   *
   * Secuencial y no en paralelo: son pocos ficheros y asi un fallo no deja a
   * medias a los demas. Un error aqui no revierte la ruta — ya existe, y
   * decirle al usuario que fallo todo le haria proponerla dos veces.
   */
  const subirPendientes = async (rutaId: number): Promise<string[]> => {
    const fallidos: string[] = []
    for (const { file, tipo } of pendientes) {
      try {
        const fd = new FormData()
        fd.append("file", file)
        fd.append("tipo", tipo)
        await api.post(`/v1/rutas/${rutaId}/documentos`, fd,
          { headers: { "Content-Type": "multipart/form-data" } })
      } catch {
        fallidos.push(file.name)
      }
    }
    return fallidos
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    if (tipo === "INTEGRAL") {
      if (integralCumbres.length < 2) {
        toast.error("Una integral debe incluir al menos 2 cumbres")
        return
      }
      if (!form.lugarReferencia.trim()) {
        toast.error("Indica el macizo o zona de la integral")
        return
      }
    } else if (!form.mountainId && !form.lugarReferencia.trim()) {
      toast.error("Indica una montaña o un lugar de referencia")
      return
    }

    const payload: CreateRutaRequest = {
      nombre:           form.nombre,
      tipoActividad:    tipo,
      mountainId:       form.mountainId ? Number(form.mountainId) : undefined,
      lugarReferencia:  form.lugarReferencia || undefined,
      sectorZona:       form.sectorZona || undefined,
      longitudKm:       form.longitudKm ? Number(form.longitudKm) : undefined,
      desnivelPositivoM: form.desnivelPositivoM !== "" ? Number(form.desnivelPositivoM) : undefined,
      desnivelNegativoM: form.desnivelNegativoM !== "" ? Number(form.desnivelNegativoM) : undefined,
      duracionDias:     form.duracionDias ? Number(form.duracionDias) : undefined,
      duracionHoras:    form.duracionHoras ? Number(form.duracionHoras) : undefined,
      peligrosNotas:    form.peligrosNotas || undefined,
      requierePermisos: form.requierePermisos === "true",
      documentacionUrl: form.documentacionUrl || undefined,
      trackUrl:         form.trackUrl || undefined,
      nivelMinimoSocioId: form.nivelMinimoSocioId || undefined,

      // Alpinismo
      ...(tipo === "ALPINISMO" && {
        escalaAlpinaIfasId:  form.escalaAlpinaIfasId,
        dificultadRocaId:    form.dificultadRocaId,
        dificultadHieloId:   form.dificultadHieloId,
        compromisoId:        form.compromisoId,
        yosemiteId:          form.yosemiteId,
        saddayNivelTecnicoId:form.saddayNivelTecnicoId,
        saddayNivelFisicoId: form.saddayNivelFisicoId,
        equipoMontanaId:     form.equipoMontanaId ? Number(form.equipoMontanaId) : undefined,
      }),

      // Escalada
      ...(tipo === "ESCALADA" && {
        dificultadRocaId: form.dificultadRocaId,
        tipoEscalada:     form.tipoEscalada,
        numCintas:        form.numCintas ? Number(form.numCintas) : undefined,
        alturaViaM:       form.alturaViaM ? Number(form.alturaViaM) : undefined,
        tipoRoca:         form.tipoRoca || undefined,
      }),

      // Trekking
      ...(tipo === "TREKKING" && {
        dificultadSenderismoId: form.dificultadSenderismoId,
        esCircular:  form.esCircular === "true",
        fuentesAgua: form.fuentesAgua === "true",
        tipoTerreno: form.tipoTerreno || undefined,
      }),

      // Ciclismo
      ...(tipo === "CICLISMO" && {
        tipoBicicleta:            form.tipoBicicleta,
        dificultadTecnicaCiclismo:form.dificultadTecnicaCiclismo || undefined,
        superficiePredominante:   form.superficiePredominante || undefined,
        ciclabilidadPct:          form.ciclabilidadPct ? Number(form.ciclabilidadPct) : undefined,
      }),

      // Integral
      ...(tipo === "INTEGRAL" && {
        cumbresMountainIds:          integralCumbres,
        dificultadMaxTipo:           form.dificultadMaxTipo || undefined,
        dificultadMaximaDescripcion: form.dificultadMaximaDescripcion || undefined,
        descripcionItinerario:       form.descripcionItinerario || undefined,
      }),

      // Integral — campos de dificultad del tramo más difícil
      ...(tipo === "INTEGRAL" && form.dificultadMaxTipo === "ALPINISMO" && {
        escalaAlpinaIfasId:   form.escalaAlpinaIfasId,
        dificultadRocaId:     form.dificultadRocaId,
        dificultadHieloId:    form.dificultadHieloId,
        compromisoId:         form.compromisoId,
        yosemiteId:           form.yosemiteId,
        saddayNivelTecnicoId: form.saddayNivelTecnicoId,
        saddayNivelFisicoId:  form.saddayNivelFisicoId,
        equipoMontanaId:      form.equipoMontanaId ? Number(form.equipoMontanaId) : undefined,
      }),
      ...(tipo === "INTEGRAL" && form.dificultadMaxTipo === "ESCALADA" && {
        dificultadRocaId: form.dificultadRocaId,
        tipoEscalada:     form.tipoEscalada,
        numCintas:        form.numCintas ? Number(form.numCintas) : undefined,
        alturaViaM:       form.alturaViaM ? Number(form.alturaViaM) : undefined,
        tipoRoca:         form.tipoRoca || undefined,
      }),
      ...(tipo === "INTEGRAL" && form.dificultadMaxTipo === "TREKKING" && {
        dificultadSenderismoId: form.dificultadSenderismoId,
        esCircular:  form.esCircular === "true",
        fuentesAgua: form.fuentesAgua === "true",
        tipoTerreno: form.tipoTerreno || undefined,
      }),
      ...(tipo === "INTEGRAL" && form.dificultadMaxTipo === "CICLISMO" && {
        tipoBicicleta:             form.tipoBicicleta,
        dificultadTecnicaCiclismo: form.dificultadTecnicaCiclismo || undefined,
        superficiePredominante:    form.superficiePredominante || undefined,
        ciclabilidadPct:           form.ciclabilidadPct ? Number(form.ciclabilidadPct) : undefined,
      }),
    }

    try {
      if (mode === "create") {
        const creada = await createMutation.mutateAsync(payload)
        const nuevoId = creada.data.id
        const fallidos = await subirPendientes(nuevoId)
        if (fallidos.length === 0) {
          toast.success(pendientes.length > 0
            ? `Ruta propuesta con ${pendientes.length} archivo(s)`
            : "Ruta propuesta correctamente")
        } else {
          // La ruta si se creo: hay que decirlo, o el usuario la propondria otra vez.
          toast.warning(`Ruta creada, pero no se pudieron subir: ${fallidos.join(", ")}`)
        }
        setPendientes([])
        onClose()
        onCreated?.(nuevoId)
        return
      } else {
        await updateMutation.mutateAsync(payload)
        const fallidos = ruta ? await subirPendientes(ruta.id) : []
        toast[fallidos.length ? "warning" : "success"](
          fallidos.length ? `Ruta actualizada, fallo al subir: ${fallidos.join(", ")}` : "Ruta actualizada")
        setPendientes([])
      }
      onClose()
    } catch (err: unknown) {
      const axiosErr = err as { response?: { data?: { message?: string } } }
      toast.error(axiosErr.response?.data?.message || "Error al guardar")
    }
  }

  const isSubmitting = createMutation.isPending || updateMutation.isPending

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{mode === "create" ? "Proponer ruta" : "Editar ruta"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-6">

          {/* ── Tipo de actividad ─────────────────────────────── */}
          <fieldset className="space-y-4">
            <legend className="text-sm font-semibold text-foreground">Tipo de actividad</legend>
            <div className="grid gap-2 grid-cols-3 sm:grid-cols-5">
              {(Object.keys(TIPO_ACTIVIDAD_LABELS) as TipoActividad[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => update("tipoActividad", t)}
                  className={cn(
                    "rounded-lg border p-3 text-sm font-medium transition-colors text-center",
                    form.tipoActividad === t
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border bg-card text-muted-foreground hover:border-primary/50"
                  )}
                >
                  {TIPO_ACTIVIDAD_LABELS[t]}
                </button>
              ))}
            </div>
          </fieldset>

          {/* ── Datos básicos ─────────────────────────────────── */}
          <fieldset className="space-y-4">
            <legend className="text-sm font-semibold text-foreground">Datos generales</legend>
            <div className="grid gap-4 sm:grid-cols-2">

              <div className="space-y-2">
                <Label htmlFor={`${uid}-nombre`}>Nombre *</Label>
                <Input id={`${uid}-nombre`} value={form.nombre} onChange={(e) => update("nombre", e.target.value)} required />
              </div>

              {/* Combobox montaña — oculto en INTEGRAL */}
              {tipo !== "INTEGRAL" && (
                <div className="space-y-2">
                  <Label htmlFor={`${uid}-montana`}>Montaña {tipo === "ALPINISMO" ? "*" : "(opcional)"}</Label>
                  <Popover open={mountainOpen} onOpenChange={setMountainOpen}>
                    <PopoverTrigger asChild>
                      <Button id={`${uid}-montana`} type="button" variant="outline" role="combobox"
                        aria-expanded={mountainOpen} className="w-full justify-between font-normal">
                        {selectedMountain
                          ? <span>{selectedMountain.nombre} <span className="text-muted-foreground text-xs">({selectedMountain.altitud.toLocaleString()} m)</span></span>
                          : <span className="text-muted-foreground">Selecciona una montaña...</span>
                        }
                        <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-[--radix-popover-trigger-width] p-0" align="start">
                      <Command>
                        <CommandInput placeholder="Buscar montaña..." />
                        <CommandList>
                          <CommandEmpty>No se encontraron montañas.</CommandEmpty>
                          <CommandGroup>
                            {mountains.map((m) => (
                              <CommandItem key={m.id} value={`${m.nombre} ${m.region}`}
                                onSelect={() => { update("mountainId", String(m.id)); setMountainOpen(false) }}>
                                <Check className={cn("mr-2 h-4 w-4", form.mountainId === String(m.id) ? "opacity-100" : "opacity-0")} />
                                <span>{m.nombre}</span>
                                <span className="ml-auto text-xs text-muted-foreground">{m.altitud.toLocaleString()} m</span>
                              </CommandItem>
                            ))}
                          </CommandGroup>
                        </CommandList>
                      </Command>
                    </PopoverContent>
                  </Popover>
                </div>
              )}

              {/* Lugar referencia */}
              {(tipo === "INTEGRAL" || tipo === "TREKKING" || tipo === "CICLISMO" || !form.mountainId) && (
                <div className={cn("space-y-2", tipo !== "INTEGRAL" && "sm:col-span-2")}>
                  <Label htmlFor={`${uid}-lugarReferencia`}>
                    {tipo === "INTEGRAL" ? "Macizo / Zona *" : `Lugar / Zona de referencia ${!form.mountainId ? "*" : ""}`}
                  </Label>
                  <Input id={`${uid}-lugarReferencia`} value={form.lugarReferencia} onChange={(e) => update("lugarReferencia", e.target.value)}
                    placeholder={tipo === "INTEGRAL" ? "Ej: Ilinizas, Nudo del Toisán..." : "Ej: Quilotoa Loop, Ruta Pasochoa-Antisana..."} />
                </div>
              )}

              <div className="space-y-2"><Label htmlFor={`${uid}-sectorZona`}>Sector / Zona</Label><Input id={`${uid}-sectorZona`} value={form.sectorZona} onChange={(e) => update("sectorZona", e.target.value)} /></div>
              <div className="space-y-2"><Label htmlFor="longitudKm">Longitud (km)</Label><Input id="longitudKm" type="number" step="0.01" value={form.longitudKm} onChange={(e) => update("longitudKm", e.target.value)} /></div>
              <div className="space-y-2">
                <Label htmlFor="desnivelPositivoM">Desnivel + (m)</Label>
                <Input id="desnivelPositivoM" type="number" min={0} placeholder="Subida acumulada"
                       value={form.desnivelPositivoM}
                       onChange={(e) => update("desnivelPositivoM", e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="desnivelNegativoM">Desnivel − (m)</Label>
                <Input id="desnivelNegativoM" type="number" min={0} placeholder="Bajada acumulada"
                       value={form.desnivelNegativoM}
                       onChange={(e) => update("desnivelNegativoM", e.target.value)} />
              </div>

              {tipo === "ALPINISMO" ? (
                <div className="space-y-2"><Label htmlFor="duracionDias">Duración (días)</Label><Input id="duracionDias" type="number" min={1} value={form.duracionDias} onChange={(e) => update("duracionDias", e.target.value)} /></div>
              ) : (
                <div className="space-y-2"><Label htmlFor="duracionHoras">Duración (horas)</Label><Input id="duracionHoras" type="number" min={1} value={form.duracionHoras} onChange={(e) => update("duracionHoras", e.target.value)} /></div>
              )}

              <div className="space-y-2">
                <Label htmlFor={`${uid}-nivelMinimoRequerido`}>Nivel mínimo requerido</Label>
                <Select value={form.nivelMinimoSocioId || "__none__"} onValueChange={(v) => update("nivelMinimoSocioId", v === "__none__" ? "" : v)}>
                  <SelectTrigger id={`${uid}-nivelMinimoRequerido`}><SelectValue placeholder="Sin restricción" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">Sin restricción</SelectItem>
                    {lookups?.clasificacionesSocio.map((c) => (
                      <SelectItem key={c.id} value={c.id}>{c.nombre}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="sm:col-span-2 space-y-2">
                <Label htmlFor={`${uid}-peligrosNotas`}>Peligros / Notas</Label>
                <Input id={`${uid}-peligrosNotas`} value={form.peligrosNotas} onChange={(e) => update("peligrosNotas", e.target.value)} />
              </div>
            </div>
          </fieldset>

          {/* ── Alpinismo ─────────────────────────────────────── */}
          {tipo === "ALPINISMO" && (
            <fieldset className="space-y-4">
              <legend className="text-sm font-semibold text-foreground">Dificultad técnica (Alpinismo)</legend>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor={`${uid}-escalaAlpinaIfas`}>Escala Alpina IFAS *</Label>
                  <Select value={form.escalaAlpinaIfasId} onValueChange={(v) => update("escalaAlpinaIfasId", v)} required>
                    <SelectTrigger id={`${uid}-escalaAlpinaIfas`}><SelectValue placeholder="Seleccionar..." /></SelectTrigger>
                    <SelectContent>{lookups?.escalasAlpina.map((e) => <SelectItem key={e.id} value={e.id}>{e.grado} — {e.nombre}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor={`${uid}-dificultadRoca`}>Dificultad Roca *</Label>
                  <Select value={form.dificultadRocaId} onValueChange={(v) => update("dificultadRocaId", v)} required>
                    <SelectTrigger id={`${uid}-dificultadRoca`}><SelectValue placeholder="Seleccionar..." /></SelectTrigger>
                    <SelectContent>{lookups?.dificultadesRoca.map((r) => <SelectItem key={r.id} value={r.id}>{r.uiaa} ({r.francesa})</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor={`${uid}-dificultadHielo`}>Dificultad Hielo *</Label>
                  <Select value={form.dificultadHieloId} onValueChange={(v) => update("dificultadHieloId", v)} required>
                    <SelectTrigger id={`${uid}-dificultadHielo`}><SelectValue placeholder="Seleccionar..." /></SelectTrigger>
                    <SelectContent>{lookups?.dificultadesHielo.map((h) => <SelectItem key={h.id} value={h.id}>{h.grado}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor={`${uid}-compromiso`}>Compromiso *</Label>
                  <Select value={form.compromisoId} onValueChange={(v) => update("compromisoId", v)} required>
                    <SelectTrigger id={`${uid}-compromiso`}><SelectValue placeholder="Seleccionar..." /></SelectTrigger>
                    <SelectContent>{lookups?.compromisos.map((c) => <SelectItem key={c.id} value={c.id}>{c.tipo}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor={`${uid}-yosemite`}>Yosemite *</Label>
                  <Select value={form.yosemiteId} onValueChange={(v) => update("yosemiteId", v)} required>
                    <SelectTrigger id={`${uid}-yosemite`}><SelectValue placeholder="Seleccionar..." /></SelectTrigger>
                    <SelectContent>{lookups?.yosemiteClases.map((y) => <SelectItem key={y.id} value={y.id}>{y.tipo}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor={`${uid}-saddayNivelTecnico`}>Sadday Nivel Técnico *</Label>
                  <Select value={form.saddayNivelTecnicoId} onValueChange={(v) => update("saddayNivelTecnicoId", v)} required>
                    <SelectTrigger id={`${uid}-saddayNivelTecnico`}><SelectValue placeholder="Seleccionar..." /></SelectTrigger>
                    <SelectContent>{lookups?.saddayRiesgos.map((s) => <SelectItem key={s.id} value={s.id}>{s.escala}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor={`${uid}-saddayNivelFisico`}>Sadday Nivel Físico *</Label>
                  <Select value={form.saddayNivelFisicoId} onValueChange={(v) => update("saddayNivelFisicoId", v)} required>
                    <SelectTrigger id={`${uid}-saddayNivelFisico`}><SelectValue placeholder="Seleccionar..." /></SelectTrigger>
                    <SelectContent>{lookups?.saddayRiesgos.map((s) => <SelectItem key={s.id} value={s.id}>{s.escala}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor={`${uid}-equipoRecomendado`}>Equipo recomendado</Label>
                  <Select value={form.equipoMontanaId || "__none__"} onValueChange={(v) => update("equipoMontanaId", v === "__none__" ? "" : v)}>
                    <SelectTrigger id={`${uid}-equipoRecomendado`}><SelectValue placeholder="Sin especificar" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__none__">Sin especificar</SelectItem>
                      {lookups?.equipos.map((e) => <SelectItem key={e.id} value={String(e.id)}>{e.nombre}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </fieldset>
          )}

          {/* ── Escalada ──────────────────────────────────────── */}
          {tipo === "ESCALADA" && (
            <fieldset className="space-y-4">
              <legend className="text-sm font-semibold text-foreground">Dificultad técnica (Escalada)</legend>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor={`${uid}-gradoDeRoca`}>Grado de roca *</Label>
                  <Select value={form.dificultadRocaId} onValueChange={(v) => update("dificultadRocaId", v)} required>
                    <SelectTrigger id={`${uid}-gradoDeRoca`}><SelectValue placeholder="Seleccionar..." /></SelectTrigger>
                    <SelectContent>{lookups?.dificultadesRoca.map((r) => <SelectItem key={r.id} value={r.id}>{r.uiaa} ({r.francesa})</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor={`${uid}-tipoDeEscalada`}>Tipo de escalada *</Label>
                  <Select value={form.tipoEscalada} onValueChange={(v) => update("tipoEscalada", v)} required>
                    <SelectTrigger id={`${uid}-tipoDeEscalada`}><SelectValue placeholder="Seleccionar..." /></SelectTrigger>
                    <SelectContent>{TIPOS_ESCALADA.map((t) => <SelectItem key={t} value={t}>{t.charAt(0) + t.slice(1).toLowerCase()}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div className="space-y-2"><Label htmlFor={`${uid}-numCintas`}>N° de cintas</Label><Input id={`${uid}-numCintas`} type="number" min={0} value={form.numCintas} onChange={(e) => update("numCintas", e.target.value)} /></div>
                <div className="space-y-2"><Label htmlFor={`${uid}-alturaDeLaVia`}>Altura de la vía (m)</Label><Input id={`${uid}-alturaDeLaVia`} type="number" min={1} value={form.alturaViaM} onChange={(e) => update("alturaViaM", e.target.value)} /></div>
                <div className="space-y-2 sm:col-span-2"><Label htmlFor={`${uid}-tipoDeRoca`}>Tipo de roca</Label><Input id={`${uid}-tipoDeRoca`} value={form.tipoRoca} onChange={(e) => update("tipoRoca", e.target.value)} placeholder="Basalto, granito, caliza..." /></div>
              </div>
            </fieldset>
          )}

          {/* ── Trekking ──────────────────────────────────────── */}
          {tipo === "TREKKING" && (
            <fieldset className="space-y-4">
              <legend className="text-sm font-semibold text-foreground">Características del trekking</legend>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor={`${uid}-dificultad`}>Dificultad *</Label>
                  <Select value={form.dificultadSenderismoId} onValueChange={(v) => update("dificultadSenderismoId", v)} required>
                    <SelectTrigger id={`${uid}-dificultad`}><SelectValue placeholder="Seleccionar..." /></SelectTrigger>
                    <SelectContent>{lookups?.dificultadesSenderismo?.map((d) => <SelectItem key={d.id} value={d.id}>{d.nombre}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div className="space-y-2"><Label htmlFor={`${uid}-tipoDeTerreno`}>Tipo de terreno</Label><Input id={`${uid}-tipoDeTerreno`} value={form.tipoTerreno} onChange={(e) => update("tipoTerreno", e.target.value)} placeholder="Sendero, páramo, bosque..." /></div>
                <div className="space-y-2">
                  <Label htmlFor={`${uid}-rutaCircular`}>¿Ruta circular?</Label>
                  <Select value={form.esCircular} onValueChange={(v) => update("esCircular", v)}>
                    <SelectTrigger id={`${uid}-rutaCircular`}><SelectValue /></SelectTrigger>
                    <SelectContent><SelectItem value="false">No (ida y vuelta)</SelectItem><SelectItem value="true">Sí (circular)</SelectItem></SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor={`${uid}-fuentesDeAgua`}>¿Fuentes de agua?</Label>
                  <Select value={form.fuentesAgua} onValueChange={(v) => update("fuentesAgua", v)}>
                    <SelectTrigger id={`${uid}-fuentesDeAgua`}><SelectValue /></SelectTrigger>
                    <SelectContent><SelectItem value="false">No</SelectItem><SelectItem value="true">Sí</SelectItem></SelectContent>
                  </Select>
                </div>
              </div>
            </fieldset>
          )}

          {/* ── Ciclismo ──────────────────────────────────────── */}
          {tipo === "CICLISMO" && (
            <fieldset className="space-y-4">
              <legend className="text-sm font-semibold text-foreground">Características del ciclismo</legend>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor={`${uid}-tipoDeBicicleta`}>Tipo de bicicleta *</Label>
                  <Select value={form.tipoBicicleta} onValueChange={(v) => update("tipoBicicleta", v)} required>
                    <SelectTrigger id={`${uid}-tipoDeBicicleta`}><SelectValue placeholder="Seleccionar..." /></SelectTrigger>
                    <SelectContent>{TIPOS_BICICLETA.map((t) => <SelectItem key={t} value={t}>{TIPO_BICICLETA_LABELS[t]}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor={`${uid}-dificultadTecnica`}>Dificultad técnica (Singletrail)</Label>
                  <Select value={form.dificultadTecnicaCiclismo || "__none__"} onValueChange={(v) => update("dificultadTecnicaCiclismo", v === "__none__" ? "" : v)}>
                    <SelectTrigger id={`${uid}-dificultadTecnica`}><SelectValue placeholder="Sin clasificar" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__none__">Sin clasificar</SelectItem>
                      {DIFICULTADES_CICLISMO.map((d) => <SelectItem key={d} value={d}>{d}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2"><Label htmlFor={`${uid}-superficiePredominante`}>Superficie predominante</Label><Input id={`${uid}-superficiePredominante`} value={form.superficiePredominante} onChange={(e) => update("superficiePredominante", e.target.value)} placeholder="Lastrado, singletrack, empedrado..." /></div>
                <div className="space-y-2"><Label htmlFor={`${uid}-ciclabilidad`}>Ciclabilidad (%)</Label><Input id={`${uid}-ciclabilidad`} type="number" min={0} max={100} step={5} value={form.ciclabilidadPct} onChange={(e) => update("ciclabilidadPct", e.target.value)} placeholder="0–100" /></div>
              </div>
            </fieldset>
          )}

          {/* ── Integral ──────────────────────────────────────── */}
          {tipo === "INTEGRAL" && (
            <fieldset className="space-y-4">
              <legend className="text-sm font-semibold text-foreground">Cumbres de la integral *</legend>

              {/* Selector para añadir cumbres */}
              <Popover open={addCumbreOpen} onOpenChange={setAddCumbreOpen}>
                <PopoverTrigger asChild>
                  <Button type="button" variant="outline" className="w-full justify-between font-normal">
                    <span className="text-muted-foreground">Añadir cumbre...</span>
                    <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-[--radix-popover-trigger-width] p-0" align="start">
                  <Command>
                    <CommandInput placeholder="Buscar montaña..." />
                    <CommandList>
                      <CommandEmpty>No se encontraron montañas.</CommandEmpty>
                      <CommandGroup>
                        {mountains
                          .filter((m) => !integralCumbres.includes(m.id))
                          .map((m) => (
                            <CommandItem key={m.id} value={`${m.nombre} ${m.region}`}
                              onSelect={() => {
                                setIntegralCumbres((prev) => [...prev, m.id])
                                setAddCumbreOpen(false)
                              }}>
                              <span>{m.nombre}</span>
                              <span className="ml-auto text-xs text-muted-foreground">{m.altitud.toLocaleString()} m</span>
                            </CommandItem>
                          ))}
                      </CommandGroup>
                    </CommandList>
                  </Command>
                </PopoverContent>
              </Popover>

              {/* Lista ordenada de cumbres */}
              {integralCumbres.length > 0 && (
                <ul className="space-y-1.5">
                  {integralCumbres.map((mid, idx) => {
                    const m = mountains.find((x) => x.id === mid)
                    if (!m) return null
                    return (
                      <li key={mid} className="flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2">
                        <span className="text-xs font-bold text-muted-foreground w-5 shrink-0 text-center">{idx + 1}</span>
                        <span className="flex-1 text-sm font-medium">{m.nombre}</span>
                        <span className="text-xs text-muted-foreground">{m.altitud.toLocaleString()} m</span>
                        <div className="flex gap-0.5 shrink-0">
                          <Button type="button" variant="ghost" size="icon" className="h-7 w-7"
                            title="Subir"
                            aria-label={`Subir ${m.nombre} en el orden`}
                            disabled={idx === 0}
                            onClick={() => setIntegralCumbres((prev) => {
                              const next = [...prev]; [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]]; return next
                            })}>
                            <ChevronUp className="h-3.5 w-3.5" />
                          </Button>
                          <Button type="button" variant="ghost" size="icon" className="h-7 w-7"
                            title="Bajar"
                            aria-label={`Bajar ${m.nombre} en el orden`}
                            disabled={idx === integralCumbres.length - 1}
                            onClick={() => setIntegralCumbres((prev) => {
                              const next = [...prev]; [next[idx], next[idx + 1]] = [next[idx + 1], next[idx]]; return next
                            })}>
                            <ChevronDown className="h-3.5 w-3.5" />
                          </Button>
                          <Button type="button" variant="ghost" size="icon" className="h-7 w-7"
                            title="Quitar"
                            aria-label={`Quitar ${m.nombre} de la integral`}
                            onClick={() => setIntegralCumbres((prev) => prev.filter((_, i) => i !== idx))}>
                            <X className="h-3.5 w-3.5 text-destructive" />
                          </Button>
                        </div>
                      </li>
                    )
                  })}
                </ul>
              )}
              {integralCumbres.length < 2 && (
                <p className="text-xs text-muted-foreground">Añade al menos 2 cumbres en el orden en que se ascenderán.</p>
              )}

              {/* Tipo del tramo más difícil + campos de dificultad */}
              <div className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor={`${uid}-tipoDelTramoMasDificil`}>Tipo del tramo más difícil</Label>
                  <Select value={form.dificultadMaxTipo || "__none__"}
                    onValueChange={(v) => update("dificultadMaxTipo", v === "__none__" ? "" : v)}>
                    <SelectTrigger id={`${uid}-tipoDelTramoMasDificil`}><SelectValue placeholder="Sin especificar" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__none__">Sin especificar</SelectItem>
                      <SelectItem value="ALPINISMO">Alpinismo</SelectItem>
                      <SelectItem value="ESCALADA">Escalada</SelectItem>
                      <SelectItem value="TREKKING">Trekking</SelectItem>
                      <SelectItem value="CICLISMO">Ciclismo</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {/* Alpinismo */}
                {form.dificultadMaxTipo === "ALPINISMO" && (
                  <div className="grid gap-4 sm:grid-cols-2 rounded-lg border border-border p-4">
                    <div className="space-y-2">
                      <Label htmlFor={`${uid}-escalaAlpinaIfas2`}>Escala Alpina IFAS *</Label>
                      <Select value={form.escalaAlpinaIfasId} onValueChange={(v) => update("escalaAlpinaIfasId", v)}>
                        <SelectTrigger id={`${uid}-escalaAlpinaIfas2`}><SelectValue placeholder="Seleccionar..." /></SelectTrigger>
                        <SelectContent>{lookups?.escalasAlpina.map((e) => <SelectItem key={e.id} value={e.id}>{e.grado} — {e.nombre}</SelectItem>)}</SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor={`${uid}-dificultadRoca2`}>Dificultad Roca *</Label>
                      <Select value={form.dificultadRocaId} onValueChange={(v) => update("dificultadRocaId", v)}>
                        <SelectTrigger id={`${uid}-dificultadRoca2`}><SelectValue placeholder="Seleccionar..." /></SelectTrigger>
                        <SelectContent>{lookups?.dificultadesRoca.map((r) => <SelectItem key={r.id} value={r.id}>{r.uiaa} ({r.francesa})</SelectItem>)}</SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor={`${uid}-dificultadHielo2`}>Dificultad Hielo *</Label>
                      <Select value={form.dificultadHieloId} onValueChange={(v) => update("dificultadHieloId", v)}>
                        <SelectTrigger id={`${uid}-dificultadHielo2`}><SelectValue placeholder="Seleccionar..." /></SelectTrigger>
                        <SelectContent>{lookups?.dificultadesHielo.map((h) => <SelectItem key={h.id} value={h.id}>{h.grado}</SelectItem>)}</SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor={`${uid}-compromiso2`}>Compromiso *</Label>
                      <Select value={form.compromisoId} onValueChange={(v) => update("compromisoId", v)}>
                        <SelectTrigger id={`${uid}-compromiso2`}><SelectValue placeholder="Seleccionar..." /></SelectTrigger>
                        <SelectContent>{lookups?.compromisos.map((c) => <SelectItem key={c.id} value={c.id}>{c.tipo}</SelectItem>)}</SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor={`${uid}-yosemite2`}>Yosemite *</Label>
                      <Select value={form.yosemiteId} onValueChange={(v) => update("yosemiteId", v)}>
                        <SelectTrigger id={`${uid}-yosemite2`}><SelectValue placeholder="Seleccionar..." /></SelectTrigger>
                        <SelectContent>{lookups?.yosemiteClases.map((y) => <SelectItem key={y.id} value={y.id}>{y.tipo}</SelectItem>)}</SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor={`${uid}-saddayNivelTecnico2`}>Sadday Nivel Técnico *</Label>
                      <Select value={form.saddayNivelTecnicoId} onValueChange={(v) => update("saddayNivelTecnicoId", v)}>
                        <SelectTrigger id={`${uid}-saddayNivelTecnico2`}><SelectValue placeholder="Seleccionar..." /></SelectTrigger>
                        <SelectContent>{lookups?.saddayRiesgos.map((s) => <SelectItem key={s.id} value={s.id}>{s.escala}</SelectItem>)}</SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor={`${uid}-saddayNivelFisico2`}>Sadday Nivel Físico *</Label>
                      <Select value={form.saddayNivelFisicoId} onValueChange={(v) => update("saddayNivelFisicoId", v)}>
                        <SelectTrigger id={`${uid}-saddayNivelFisico2`}><SelectValue placeholder="Seleccionar..." /></SelectTrigger>
                        <SelectContent>{lookups?.saddayRiesgos.map((s) => <SelectItem key={s.id} value={s.id}>{s.escala}</SelectItem>)}</SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor={`${uid}-equipoRecomendado2`}>Equipo recomendado</Label>
                      <Select value={form.equipoMontanaId || "__none__"} onValueChange={(v) => update("equipoMontanaId", v === "__none__" ? "" : v)}>
                        <SelectTrigger id={`${uid}-equipoRecomendado2`}><SelectValue placeholder="Sin especificar" /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="__none__">Sin especificar</SelectItem>
                          {lookups?.equipos.map((e) => <SelectItem key={e.id} value={String(e.id)}>{e.nombre}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                )}

                {/* Escalada */}
                {form.dificultadMaxTipo === "ESCALADA" && (
                  <div className="grid gap-4 sm:grid-cols-2 rounded-lg border border-border p-4">
                    <div className="space-y-2">
                      <Label htmlFor={`${uid}-gradoDeRoca2`}>Grado de roca *</Label>
                      <Select value={form.dificultadRocaId} onValueChange={(v) => update("dificultadRocaId", v)}>
                        <SelectTrigger id={`${uid}-gradoDeRoca2`}><SelectValue placeholder="Seleccionar..." /></SelectTrigger>
                        <SelectContent>{lookups?.dificultadesRoca.map((r) => <SelectItem key={r.id} value={r.id}>{r.uiaa} ({r.francesa})</SelectItem>)}</SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor={`${uid}-tipoDeEscalada2`}>Tipo de escalada *</Label>
                      <Select value={form.tipoEscalada} onValueChange={(v) => update("tipoEscalada", v)}>
                        <SelectTrigger id={`${uid}-tipoDeEscalada2`}><SelectValue placeholder="Seleccionar..." /></SelectTrigger>
                        <SelectContent>{TIPOS_ESCALADA.map((t) => <SelectItem key={t} value={t}>{t.charAt(0) + t.slice(1).toLowerCase()}</SelectItem>)}</SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-2"><Label htmlFor={`${uid}-numCintas2`}>N° de cintas</Label><Input id={`${uid}-numCintas2`} type="number" min={0} value={form.numCintas} onChange={(e) => update("numCintas", e.target.value)} /></div>
                    <div className="space-y-2"><Label htmlFor={`${uid}-alturaDeLaVia2`}>Altura de la vía (m)</Label><Input id={`${uid}-alturaDeLaVia2`} type="number" min={1} value={form.alturaViaM} onChange={(e) => update("alturaViaM", e.target.value)} /></div>
                    <div className="space-y-2 sm:col-span-2"><Label htmlFor={`${uid}-tipoDeRoca2`}>Tipo de roca</Label><Input id={`${uid}-tipoDeRoca2`} value={form.tipoRoca} onChange={(e) => update("tipoRoca", e.target.value)} placeholder="Basalto, granito, caliza..." /></div>
                  </div>
                )}

                {/* Trekking */}
                {form.dificultadMaxTipo === "TREKKING" && (
                  <div className="grid gap-4 sm:grid-cols-2 rounded-lg border border-border p-4">
                    <div className="space-y-2">
                      <Label htmlFor={`${uid}-dificultad2`}>Dificultad *</Label>
                      <Select value={form.dificultadSenderismoId} onValueChange={(v) => update("dificultadSenderismoId", v)}>
                        <SelectTrigger id={`${uid}-dificultad2`}><SelectValue placeholder="Seleccionar..." /></SelectTrigger>
                        <SelectContent>{lookups?.dificultadesSenderismo?.map((d) => <SelectItem key={d.id} value={d.id}>{d.nombre}</SelectItem>)}</SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-2"><Label htmlFor={`${uid}-tipoDeTerreno2`}>Tipo de terreno</Label><Input id={`${uid}-tipoDeTerreno2`} value={form.tipoTerreno} onChange={(e) => update("tipoTerreno", e.target.value)} placeholder="Sendero, páramo, bosque..." /></div>
                  </div>
                )}

                {/* Ciclismo */}
                {form.dificultadMaxTipo === "CICLISMO" && (
                  <div className="grid gap-4 sm:grid-cols-2 rounded-lg border border-border p-4">
                    <div className="space-y-2">
                      <Label htmlFor={`${uid}-tipoDeBicicleta2`}>Tipo de bicicleta *</Label>
                      <Select value={form.tipoBicicleta} onValueChange={(v) => update("tipoBicicleta", v)}>
                        <SelectTrigger id={`${uid}-tipoDeBicicleta2`}><SelectValue placeholder="Seleccionar..." /></SelectTrigger>
                        <SelectContent>{TIPOS_BICICLETA.map((t) => <SelectItem key={t} value={t}>{TIPO_BICICLETA_LABELS[t]}</SelectItem>)}</SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor={`${uid}-dificultadTecnica2`}>Dificultad técnica</Label>
                      <Select value={form.dificultadTecnicaCiclismo || "__none__"} onValueChange={(v) => update("dificultadTecnicaCiclismo", v === "__none__" ? "" : v)}>
                        <SelectTrigger id={`${uid}-dificultadTecnica2`}><SelectValue placeholder="Sin clasificar" /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="__none__">Sin clasificar</SelectItem>
                          {DIFICULTADES_CICLISMO.map((d) => <SelectItem key={d} value={d}>{d}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                )}
              </div>

              {/* Descripción del itinerario */}
              <div className="space-y-2">
                <Label htmlFor={`${uid}-descripcionDelItinerario`}>Descripción del itinerario</Label>
                <textarea
                  id={`${uid}-descripcionDelItinerario`}
                  value={form.descripcionItinerario}
                  onChange={(e) => update("descripcionItinerario", e.target.value)}
                  rows={3}
                  placeholder="Describe el recorrido entre cumbres, puntos de acampe, accesos..."
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring resize-none"
                />
              </div>
            </fieldset>
          )}

          {/* ── Info adicional ────────────────────────────────── */}
          <fieldset className="space-y-4">
            <legend className="text-sm font-semibold text-foreground">Información adicional</legend>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor={`${uid}-requierePermisos`}>¿Requiere permisos?</Label>
                <Select value={form.requierePermisos} onValueChange={(v) => update("requierePermisos", v)}>
                  <SelectTrigger id={`${uid}-requierePermisos`}><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="false">No</SelectItem><SelectItem value="true">Sí</SelectItem></SelectContent>
                </Select>
              </div>
              <div className="space-y-2"><Label htmlFor={`${uid}-urlDocumentacion`}>URL Documentación</Label><Input id={`${uid}-urlDocumentacion`} value={form.documentacionUrl} onChange={(e) => update("documentacionUrl", e.target.value)} /></div>
              <div className="sm:col-span-2 space-y-2">
                <Label htmlFor={`${uid}-urlTrackGps`}>URL Track GPS</Label>
                <Input id={`${uid}-urlTrackGps`} value={form.trackUrl} onChange={(e) => update("trackUrl", e.target.value)} placeholder="Wikiloc, Komoot, AllTrails, Strava..." />
              </div>
              {/* Los campos de arriba son enlaces; esto son ficheros. Se
                  eligen aqui y se suben en cuanto la ruta tiene id. */}
              <div className="sm:col-span-2 space-y-2 pt-2 border-t border-border">
                <Label htmlFor={`${uid}-tipoArchivo`}>Archivos (track GPX, mapa, plantilla de permiso)</Label>
                <div className="flex items-center gap-2">
                  <select
                    id={`${uid}-tipoArchivo`}
                    value={tipoArchivo}
                    onChange={(e) => setTipoArchivo(e.target.value as TipoDocumentoRuta)}
                    className="h-9 flex-1 rounded-md border border-border bg-background px-2 text-sm text-foreground"
                    aria-label="Tipo de archivo a adjuntar"
                  >
                    {ORDEN_SELECTOR_TIPO.map((t) => (
                      <option key={t} value={t}>{OPCION_TIPO_DOCUMENTO[t]}</option>
                    ))}
                  </select>
                  <Button type="button" variant="outline" className="gap-1.5"
                          onClick={() => archivoInputRef.current?.click()}>
                    <Upload className="h-3.5 w-3.5" /> Adjuntar
                  </Button>
                  <input
                    ref={archivoInputRef}
                    type="file"
                    accept={tipoArchivo === "TRACK_GPX" ? ".gpx" : ".pdf,.doc,.docx,.xls,.xlsx"}
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0]
                      e.target.value = ""
                      if (!f) return
                      // Igual que en el detalle: rechazar aqui y no tras subir
                      const err = errorDeTamano(f)
                      if (err) { toast.error(err); return }
                      setPendientes((p) => [...p, { file: f, tipo: tipoArchivo }])
                      // Solo el track trae datos que medir. Quitarlo despues NO revierte
                      // los valores: una vez en el formulario son datos de la ruta, y
                      // deshacerlos sorprenderia mas de lo que ayudaria (FR-023).
                      if (tipoArchivo === "TRACK_GPX") void tomarDatosDelGpx(f)
                    }}
                  />
                </div>

                {pendientes.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    Los campos de arriba son enlaces a Wikiloc o Komoot. Esto es para el fichero
                    en si, que se subira al guardar la ruta.
                  </p>
                ) : (
                  <ul className="divide-y divide-border rounded-lg border border-border bg-card">
                    {pendientes.map((p, i) => (
                      <li key={`${p.file.name}-${i}`} className="flex items-center gap-2 px-3 py-2">
                        <FileText className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                        <span className="flex-1 min-w-0 truncate text-sm">{p.file.name}</span>
                        <span className="shrink-0 text-xs text-muted-foreground">
                          {OPCION_TIPO_DOCUMENTO[p.tipo].split(" —")[0].split(" (")[0]}
                        </span>
                        <Button type="button" variant="ghost" size="icon" className="h-7 w-7"
                                onClick={() => setPendientes((prev) => prev.filter((_, j) => j !== i))}
                                title="Quitar">
                          <X className="h-3.5 w-3.5" />
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}

                {track && (
                  <div className="rounded-lg border border-border bg-muted/40 p-3 space-y-2">
                    {/* El aviso va arriba y con peso visual a proposito: lo
                        que no se puede permitir es que alguien guarde la ruta
                        sin haber mirado unos numeros que no escribio el. */}
                    <div className="flex gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-2.5">
                      <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-500" />
                      <p className="text-xs text-foreground">
                        <strong>Revisa estos datos antes de guardar.</strong> Se han rellenado
                        solos a partir del track que acabas de adjuntar, así que no los ha
                        escrito nadie. Todos los campos siguen siendo editables: si tu app de
                        montaña da otra cifra, corrígelos a mano.
                      </p>
                    </div>

                    <p className="text-xs font-medium text-foreground">Datos del track</p>
                    <p className="text-xs text-muted-foreground">
                      {track.distanciaKm} km · ↑ {track.desnivelPositivoM} m · ↓ {track.desnivelNegativoM} m
                      {track.altitudMaximaM != null && ` · cota máxima ${track.altitudMaximaM} m`}
                      {track.duracionHoras != null && ` · ${track.duracionHoras} h`}
                      {track.duracionDias != null && ` · ${track.duracionDias} día(s)`}
                    </p>

                    {/* La confianza no es la misma en todos los numeros, y decir
                        «del track» a secas seria engañoso: la duracion coincidio
                        al minuto en las dos referencias y el desnivel es una
                        estimacion con margen conocido. */}
                    <p className="text-xs text-muted-foreground">
                      La distancia y la duración salen del track. El <strong>desnivel es una
                      estimación</strong> con alrededor de un 5 % de margen: ajústalo si tu app
                      de montaña da otro número.
                    </p>

                    {duracionSinSitio && (
                      <p className="text-xs text-muted-foreground">{duracionSinSitio}</p>
                    )}

                    {track.duracionHoras == null && track.duracionDias == null && (
                      <p className="text-xs text-muted-foreground">
                        Este GPX no trae marcas de tiempo, así que la duración se queda vacía.
                        Es lo normal en una ruta planificada sobre el mapa y no caminada: no es
                        un fallo del fichero. <strong>Ojo con el desnivel en este caso:</strong> la
                        estimación está calibrada con tracks grabados en campo, y en uno
                        planificado —cuya altitud sale de un modelo del terreno— puede
                        desviarse más. Compáralo con tu app si la tienes.
                      </p>
                    )}

                    {track.muestreado && (
                      <p className="text-xs text-muted-foreground">
                        El track tiene {track.puntos} puntos y se ha muestreado para no bloquear
                        la pantalla. Los números pueden variar ligeramente.
                      </p>
                    )}

                    {conflictos.length > 0 && (
                      <div className="space-y-1.5 pt-1">
                        <p className="text-xs font-medium text-foreground">
                          Estos ya los habías escrito, así que no se han tocado:
                        </p>
                        {conflictos.map((c) => (
                          <div key={c.campo} className="flex items-center gap-2">
                            <span className="flex-1 text-xs text-muted-foreground">
                              {c.etiqueta}: el track dice <strong>{c.propuesto}</strong>
                            </span>
                            <Button type="button" variant="outline" size="sm" className="h-6 text-xs"
                                    onClick={() => aceptarPropuesta(c.campo, c.propuesto)}>
                              Usar este
                            </Button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </fieldset>

          <div className="flex justify-end gap-3 pt-4 border-t border-border">
            <Button type="button" variant="outline" onClick={onClose}>Cancelar</Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? "Guardando..." : mode === "create" ? "Proponer ruta" : "Guardar cambios"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
