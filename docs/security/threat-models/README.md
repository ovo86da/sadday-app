# Threat models por funcionalidad

El [threat model general](../threat_model.md) describe el sistema entero y se
revisa de vez en cuando. Esta carpeta es otra cosa: **un threat model pequeño por
cada cambio de alto impacto**, escrito **antes de implementarlo**, para que el
diseño salga ya con las defensas puestas y no se descubran en la revisión.

## Cuándo hace falta

Un ticket lleva la etiqueta `high-impact` —y por tanto su threat model— si toca
alguna de estas cosas:

- Autenticación, sesiones, credenciales o segundo factor (passkeys, por ejemplo).
- Quién puede hacer qué: roles, permisos, acceso a datos de otro socio.
- Datos personales o de salud.
- Subida o descarga de ficheros.
- Un endpoint público nuevo, o una integración con un servicio externo.

Cuando hay duda, se escribe. Cuesta media hora y los dos fallos reales del
proyecto (un socio borrando documentos de otro, y la descarga sin cabecera
`Authorization`) eran justo de esta clase: ninguna herramienta los vio.

## Cómo

1. Copiar [`_PLANTILLA.md`](./_PLANTILLA.md) como `FR-0XX-slug.md`, con el mismo
   número que el FR.
2. Rellenarlo **antes de escribir código**. Cada amenaza con mitigación acaba en
   un criterio de aceptación del ticket, y cada criterio en un test.
3. Al terminar, el agente `sec-review` revisa la rama contra este documento.
4. Si algo cambia lo que dice el threat model general (un activo nuevo, un
   componente nuevo), se actualiza también allí.

## Índice

| FR | Documento | Estado |
|---|---|---|
| — | — | — |
