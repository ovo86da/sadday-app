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

**Backend**
- `FormatoSalida.exigeComprobarNivel`.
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

**Frontend y mobile** — sin cambios. Los dos muestran la evaluación que devuelve
el servidor; no deciden nada por su cuenta.
