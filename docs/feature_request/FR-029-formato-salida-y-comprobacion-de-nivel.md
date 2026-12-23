# FR-029 — Las salidas sin ruta que no son de montaña no piden las dos firmas

**Fecha de solicitud:** 2026-12-21
**Fecha de implementación:** 2026-12-21
**Estado:** Implementado
**Prioridad:** Media
**Área:** Salidas / Inscripciones

---

## Contexto y motivación

Una salida puede crearse **sin ruta**: el formulario lo permite y `salida.ruta_id`
admite NULL. Es a propósito, para lo que el club organiza y no es ir al monte:
una reunión, una cena, un paseo.

FR-028 hizo que la inscripción compare el nivel del socio con la dificultad de
la ruta, con una regla deliberada: **lo que no se puede comprobar, frena**. Sin
ruta no hay dificultad con la que comparar, así que toda inscripción a una salida
sin ruta quedaba en `PENDIENTE_APROBACION` y necesitaba las dos firmas (Directivo
y Jefe de Salida). Para una salida de montaña a la que se le olvidó poner la ruta,
eso es lo correcto. Para la cena del club, no: nadie tiene que aprobar que un
socio vaya a cenar.

La salida ya tiene un campo que distingue esos casos: el **formato**
(`formato_salida`). Hasta ahora era solo informativo.

## Cambios solicitados

Se usa el formato para decidir si una salida **sin ruta** necesita comprobar el
nivel. Decidido con el responsable del proyecto el 2026-12-21:

| Salida | Inscripción |
|---|---|
| **Con ruta**, cualquier formato | Manda la ruta, como hasta ahora (FR-028) |
| Sin ruta · Reunión (FS002) | Directa, sin firmas |
| Sin ruta · Evento social (FS003) | Directa, sin firmas |
| Sin ruta · Paseo / Relax (FS005) | Directa, sin firmas |
| Sin ruta · Salida de campo (FS001) | Dos firmas |
| Sin ruta · Entrenamiento (FS004) | Dos firmas — puede ser escalada o esfuerzo físico |
| Sin ruta · **sin formato** | Dos firmas — del lado seguro |

Reglas que no cambian:

- **Si hay ruta, la ruta manda.** El formato solo se consulta cuando no hay ruta.
  Así nadie puede saltarse la comprobación de una salida de montaña poniéndole
  «Evento social».
- **El nivel mínimo tecleado a mano en la salida sigue valiendo.** Si quien crea
  una salida sin ruta le pone un mínimo, se respeta como en cualquier otra.
- **La política y el perfil completo se exigen siempre**, también para ir a una
  cena (ver PR #267). Lo único que se quita son las firmas por nivel.

### Reunión y Evento social no llevan ruta

Añadido el 2026-12-23, al probar el formulario: para crear una cena había que
elegir antes una categoría (Alpinismo, Trekking…), que era además obligatoria
—en la web el botón «Crear salida» no se activaba sin ella, y en el móvil lo
exigía al guardar—.

- El **formato es el primer campo** del formulario, en la web y en el móvil.
- Si es **Reunión** o **Evento social**, no se muestran categoría, montaña ni
  ruta, y la categoría deja de ser obligatoria.
- El **servidor rechaza** una ruta para esos formatos (400), venga de donde venga,
  y descarta la categoría que llegue. Una ruta colada en una reunión volvería a
  activar la comprobación de nivel y las dos firmas.
- **Paseo / Relax sí puede llevar ruta** (un paseo de trekking): sigue mostrando
  la categoría, opcional.

Igual que la otra marca, vive en la tabla: `formato_salida.lleva_ruta`.

### Tarjeta con el formato, y sin plazo de cancelación para reuniones

Añadido el 2026-12-23, también al probar:

- La tarjeta de cada salida (web y móvil) muestra el **formato**. Las salidas
  sin ruta no tienen categoría y solo se veían el nombre y la fecha.
- Una inscripción confirmada se puede cancelar hasta 48 horas antes de la
  salida. En una **Reunión** o un **Evento social** ese plazo **no se aplica**:
  el grupo, el transporte y los permisos que justifican el plazo no existen en
  una cena. El servidor decide y lo envía en cada salida
  (`aplicaPlazoCancelacion`); la web y el móvil solo lo leen. Usa la misma
  marca `lleva_ruta`: son exactamente los formatos que no van al monte.
- Cuando una inscripción ya no se puede cancelar, la tarjeta lo dice en vez de
  un «Inscrito» sin botón.

### Por qué una columna y no una lista en el código

La marca vive en la tabla: `formato_salida.exige_comprobar_nivel`. Los formatos
solo cambian por migración —no hay pantalla para editarlos—, así que cualquier
formato nuevo tiene que decidir explícitamente si exige comprobar el nivel. La
columna es `NOT NULL DEFAULT true`: un formato nuevo que no lo diga, frena.

### Descartado

- **«Sin ruta, entra directo».** Más simple, pero bastaría no poner la ruta para
  saltarse la comprobación de una salida de montaña.
- **Una casilla en cada salida, «requiere comprobar nivel».** Quien crea la salida
  podría desmarcarla. El formato ya existía y tiene un significado claro.

## Registro de implementación

**BD** — `V24__formato_salida_exige_comprobar_nivel.sql`: columna
`exige_comprobar_nivel BOOLEAN NOT NULL DEFAULT true` en `formato_salida`;
`false` para FS002, FS003 y FS005.

`V25__formato_salida_lleva_ruta.sql`: columna `lleva_ruta BOOLEAN NOT NULL
DEFAULT true`; `false` para FS002 y FS003.

**Backend**
- `FormatoSalida.exigeComprobarNivel` y `FormatoSalida.llevaRuta`; el segundo
  viaja en `GET /salidas/lookups` para que los formularios sepan qué mostrar.
- Al crear y al editar: ruta con formato que no la lleva → 400; la categoría se
  descarta.
- `SalidaService.evaluarNivel(salida, nivelSocio)`: un único punto que decide.
  Si la salida no tiene ruta y su formato no exige comprobar el nivel, devuelve
  apto sin hallazgos; en cualquier otro caso delega en
  `NivelRutaService.evaluar`, como antes. Se usa en los tres sitios que evaluaban
  el nivel: la inscripción, la lista de aprobaciones pendientes y la respuesta de
  cada participante. Así lo que se decide al inscribir y lo que ve quien aprueba
  no pueden discrepar.
- Tests de integración para los tres lados: cena sin ruta → `INSCRITO`;
  entrenamiento sin ruta → `PENDIENTE_APROBACION`; sin formato →
  `PENDIENTE_APROBACION`. Y uno con ruta y formato «Evento social», que sigue
  mandando la ruta.

**Frontend y mobile** — la evaluación de nivel no cambia: la muestran tal como
la devuelve el servidor. El formulario de crear y editar salida sí: el formato
va primero y, con Reunión o Evento social, no hay categoría, montaña ni ruta.
Tests: cuatro de integración más (lookups, crear sin ruta, crear con ruta → 400,
editar con ruta → 400) y dos del modelo en el móvil.
