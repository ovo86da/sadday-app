---
name: ticket
description: Crea un ticket en GitHub Issues con el formato del proyecto —tipo, criterios de aceptación, E2E, etiquetas, y si es de alto impacto— a partir de lo que se haya hablado en el chat. Usar cuando surja algo para hacer más tarde (una funcionalidad, un bug, deuda técnica) o cuando el usuario pida apuntarlo. Acepta como argumento una descripción breve.
allowed-tools: Bash(gh issue *) Bash(gh label list *) Bash(./scripts/board.sh *) Read Grep
arguments: [descripcion]
---

# Crear un ticket

Los tickets viven en **GitHub Issues** de `ovo86da/sadday-app`. Son la cola de
trabajo: el agente implementador toma los que tienen la etiqueta `ready`. Por eso
un ticket tiene que poder implementarse **sin preguntar nada**; si no, no está
listo.

Petición: $ARGUMENTS

## Antes de crearlo

1. **¿Ya existe?** Buscar duplicados:
   `gh issue list --state open --search "<palabras clave>"`.
   Si existe, proponer añadir un comentario en vez de crear otro.
2. **¿Es una vulnerabilidad sin arreglar?** El repo es público. **No se crea
   issue**: se dice al usuario que va en un aviso privado
   (`https://github.com/ovo86da/sadday-app/security/advisories/new`). Endurecer
   algo que no es explotable sí puede ir como issue con `security`.
3. **¿Qué tipo es?** Sigue las plantillas de `.github/ISSUE_TEMPLATE/`:

   | Tipo | Título | Etiqueta base | Plantilla |
   |---|---|---|---|
   | Funcionalidad o cambio de comportamiento | `feat: …` | `feature` | `feature.yml` |
   | Algo que no funciona como debía | `fix: …` | `bug` | `bug.yml` |
   | Deuda técnica, tooling, docs, tests | `chore: …` | `tech-debt` / `docs` / `e2e` | `task.yml` |

4. **Completar lo que falte preguntando al usuario**, no inventándolo. Lo mínimo:
   por qué, qué, criterios de aceptación comprobables y qué flujos cubre el E2E.

## Decidir las etiquetas

- **`ready`** solo si no queda ninguna decisión abierta. Si queda alguna, va en
  la sección «Open decisions» y la etiqueta es **`needs-decision`**. Las
  decisiones de producto son del usuario, nunca del agente.
- **`high-impact`** si toca autenticación, sesiones, credenciales, segundo
  factor, permisos o roles, datos personales o de salud, subida de ficheros, o
  un endpoint público nuevo. Exige threat model en
  `docs/security/threat-models/` **antes** de implementar
  (ver su README). Ante la duda, sí.
- Área: `backend`, `frontend`, `mobile`, `mcp`, `ci`.
- Prioridad: `priority: high` / `medium` / `low`. Si el usuario no la dice,
  preguntar.
- Un cambio de comportamiento necesita **FR** (`docs/feature_request/`,
  siguiente número libre en su README). El ticket enlaza el FR; el FR se escribe
  cuando se decide, no al crear el ticket.

## Crear

El cuerpo, **en inglés** (es GitHub), con las secciones de la plantilla en ese
orden. Ejemplo para una funcionalidad:

```bash
gh issue create --repo ovo86da/sadday-app \
  --title "feat: <resumen>" \
  --label feature,backend,frontend,needs-decision,high-impact,"priority: medium" \
  --body-file - <<'EOF'
### Why
…
### What
…
### Acceptance criteria
- [ ] …
### Open decisions
- …
### Feature request document
FR-0XX (to be written once decisions are made)
### Impact
- [x] High impact — requires a threat model
### E2E coverage
- …
EOF
```

## Ponerlo en el tablero

```bash
./scripts/board.sh <N> "Ready"            # o "Needs decision"
```

El tablero tiene una regla que añade los issues solo, pero tarda y los deja en
«Needs decision»; el script lo añade ya en su columna y comprueba que quedó ahí.

## Después

Responder al usuario con el número y el enlace del ticket, sus etiquetas, y si
quedó `ready` o `needs-decision` (y qué falta decidir).

## Qué significa «terminado» para un ticket

Lo que el implementador tiene que entregar, y por tanto lo que el ticket debe
dejar claro:

- Tests unitarios o de integración de la lógica, y **`./scripts/mutar.sh`** sobre
  las comparaciones y permisos que importan.
- **E2E** de los flujos de usuario afectados, escritos y **ejecutados** con el
  agente `e2e`.
- Si es `high-impact`: threat model escrito antes, y `sec-review` sobre la rama.
- `docs/flujos/` actualizado si cambia cómo funciona algo, y el FR si lo hay.
- PR a `develop` con `Closes #N` y la CI en verde. **El merge lo hace el
  usuario**, y al mergear el ticket se cierra solo.
