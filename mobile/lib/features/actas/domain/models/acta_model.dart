/// Hora con la que se propone un acta nueva. Los mismos valores que la web.
String horaPorDefecto(String tipo) => tipo == 'DIRECTIVA' ? '19:00' : '20:00';

class CreateActaRequest {
  CreateActaRequest({
    this.numero,
    this.fecha,
    required this.hora,
    required this.tipo,
    this.lugar,
    this.descripcion,
    this.actividadesRealizadas,
    this.actividadesPorRealizar,
    this.acuerdos,
    this.varios,
    this.observaciones,
  });

  final String? numero;
  final DateTime? fecha;
  final String hora; // HH:mm
  final String tipo;
  final String? lugar;
  final String? descripcion;
  final String? actividadesRealizadas;
  final String? actividadesPorRealizar;
  final String? acuerdos;
  final String? varios;
  final String? observaciones;

  Map<String, dynamic> toJson() {
    final m = <String, dynamic>{'tipoActa': tipo, 'hora': hora};
    if (fecha != null) m['fecha'] = fecha!.toIso8601String().substring(0, 10);
    _textos.forEach((campo, valor) {
      final v = valor?.trim() ?? '';
      if (v.isNotEmpty) m[campo] = v;
    });
    return m;
  }

  /// Lo que se envía al editar [original]. Para la API, un texto omitido
  /// significa «no lo toques» y uno vacío, «bórralo», así que solo van los que
  /// el usuario cambió: mandarlos todos pisaría lo que otra persona haya
  /// escrito desde que se cargó el acta. El tipo, la fecha y la hora son
  /// obligatorios y van siempre.
  Map<String, dynamic> toUpdateJson(ActaDetalle original) {
    final m = <String, dynamic>{'tipoActa': tipo, 'hora': hora};
    if (fecha != null) m['fecha'] = fecha!.toIso8601String().substring(0, 10);
    final antes = original._textos;
    _textos.forEach((campo, valor) {
      if ((valor ?? '') != (antes[campo] ?? '')) m[campo] = (valor ?? '').trim();
    });
    // El número es un entero: vacío no es un valor que la API sepa borrar.
    if (m['numeroReunion'] == '') m.remove('numeroReunion');
    return m;
  }

  Map<String, String?> get _textos => {
        'numeroReunion': numero,
        'lugar': lugar,
        'descripcion': descripcion,
        'actividadesRealizadasDesc': actividadesRealizadas,
        'actividadesPorRealizar': actividadesPorRealizar,
        'acuerdos': acuerdos,
        'varios': varios,
        'observaciones': observaciones,
      };
}

class ActaAsistente {
  const ActaAsistente({
    required this.id,
    required this.nombre,
    this.socioId,
  });
  final int id; // Long
  final String? socioId;
  final String nombre;

  factory ActaAsistente.fromJson(Map<String, dynamic> j) => ActaAsistente(
        id: (j['id'] as num?)?.toInt() ?? 0,
        socioId: j['socioId']?.toString(),
        nombre: '${j['socioNombre'] ?? j['nombre'] ?? ''} '
                '${j['socioApellido'] ?? j['apellido'] ?? ''}'
            .trim(),
      );
}

class Acta {
  const Acta({
    required this.id,
    this.numero,
    this.fecha,
    this.tipo,
    this.descripcion,
    this.lugar,
    this.tienePdf = false,
    this.totalAsistentes = 0,
  });

  final String id; // UUID
  final String? numero;
  final DateTime? fecha;
  final String? tipo; // DIRECTIVA | SOCIOS
  final String? descripcion;
  final String? lugar;
  final bool tienePdf;
  final int totalAsistentes;

  factory Acta.fromJson(Map<String, dynamic> j) => Acta(
        id: j['id']?.toString() ?? '',
        numero: j['numeroReunion']?.toString() ?? j['numero']?.toString(),
        fecha: j['fecha'] != null
            ? DateTime.tryParse(j['fecha'] as String)
            : null,
        tipo: j['tipoActa'] as String? ?? j['tipo'] as String?,
        descripcion: j['descripcion'] as String?,
        lugar: j['lugar'] as String?,
        tienePdf: j['documentoId'] != null || (j['tienePdf'] as bool? ?? false),
        totalAsistentes: (j['totalAsistentes'] as num?)?.toInt() ?? 0,
      );
}

class ActaDetalle extends Acta {
  const ActaDetalle({
    required super.id,
    super.numero,
    super.fecha,
    super.tipo,
    super.descripcion,
    super.lugar,
    super.tienePdf,
    super.totalAsistentes,
    this.hora,
    this.asistentes = const [],
    this.actividadesRealizadas,
    this.actividadesPorRealizar,
    this.acuerdos,
    this.varios,
    this.observaciones,
    this.presidenteNombre,
    this.secretariaNombre,
  });

  final String? hora; // HH:mm
  final List<ActaAsistente> asistentes;
  final String? actividadesRealizadas;
  final String? actividadesPorRealizar;
  final String? acuerdos;
  final String? varios;
  final String? observaciones;
  final String? presidenteNombre;
  final String? secretariaNombre;

  factory ActaDetalle.fromJson(Map<String, dynamic> j) {
    final base = Acta.fromJson(j);
    final asistentes = (j['asistentes'] as List<dynamic>? ?? [])
        .map((a) => ActaAsistente.fromJson(a as Map<String, dynamic>))
        .toList();
    return ActaDetalle(
      id: base.id,
      numero: base.numero,
      fecha: base.fecha,
      tipo: base.tipo,
      descripcion: base.descripcion,
      lugar: base.lugar,
      tienePdf: base.tienePdf,
      totalAsistentes: asistentes.length,
      hora: _hhmm(j['hora'] as String?),
      asistentes: asistentes,
      actividadesRealizadas: j['actividadesRealizadasDesc'] as String?,
      actividadesPorRealizar: j['actividadesPorRealizar'] as String?,
      acuerdos: j['acuerdos'] as String?,
      varios: j['varios'] as String?,
      observaciones: j['observaciones'] as String?,
      presidenteNombre: j['presidenteReunionNombre'] as String?,
      secretariaNombre: j['secretariaReunionNombre'] as String?,
    );
  }

  /// La API puede devolver los segundos («19:30:00»).
  static String? _hhmm(String? hora) =>
      hora != null && hora.length > 5 ? hora.substring(0, 5) : hora;

  Map<String, String?> get _textos => {
        'numeroReunion': numero,
        'lugar': lugar,
        'descripcion': descripcion,
        'actividadesRealizadasDesc': actividadesRealizadas,
        'actividadesPorRealizar': actividadesPorRealizar,
        'acuerdos': acuerdos,
        'varios': varios,
        'observaciones': observaciones,
      };
}
