#!/usr/bin/env bash
#
# Mueve un issue a una columna del tablero "Sadday" (GitHub Projects).
#
#   ./scripts/board.sh <issue> "<estado>"
#   ./scripts/board.sh 272 "In progress"
#
# Estados: Needs decision · Ready · In progress · In review · Done
#
# Salidas: 0 bien · 1 fallo · 2 no se pudo comprobar
#
# Por qué existe: mover una tarjeta con `gh` exige cuatro identificadores
# opacos (proyecto, item, campo y opción) y la lista de items del proyecto
# tarda en reflejar los cambios, así que "lo moví y no aparece" no significa
# nada. Este script resuelve los ids por nombre, añade el issue si no estaba
# (`item-add` es idempotente) y luego LEE el estado del item por su id para
# confirmar que quedó donde debía.
#
# Regla compartida con los demás scripts: lo que no se puede interpretar cuenta
# como fallo, nunca como "todo bien".

set -uo pipefail

OWNER="ovo86da"
REPO="ovo86da/sadday-app"
PROYECTO=1

ISSUE="${1:-}"; ESTADO="${2:-}"
if [ -z "$ISSUE" ] || [ -z "$ESTADO" ]; then
  sed -n '3,8p' "$0" | sed 's/^# \{0,1\}//'; exit 1
fi
ISSUE="${ISSUE#\#}"

URL="$(gh issue view "$ISSUE" -R "$REPO" --json url --jq .url 2>/dev/null)" \
  || { echo "FALLO: no existe el issue #$ISSUE (¿o falta el scope 'project' en gh?)" >&2; exit 1; }

PID="$(gh project view $PROYECTO --owner $OWNER --format json --jq .id 2>/dev/null)"
CAMPO="$(gh project field-list $PROYECTO --owner $OWNER --format json \
          --jq '.fields[] | select(.name=="Status")' 2>/dev/null)"
[ -n "$PID" ] && [ -n "$CAMPO" ] \
  || { echo "FALLO: no se pudo leer el proyecto (gh auth refresh -s project,read:project)" >&2; exit 2; }

FID="$(jq -r .id <<<"$CAMPO")"
OPT="$(jq -r --arg e "$ESTADO" '.options[] | select(.name==$e) | .id' <<<"$CAMPO")"
[ -n "$OPT" ] || { echo "FALLO: estado '$ESTADO' no existe. Válidos: $(jq -r '[.options[].name] | join(" · ")' <<<"$CAMPO")" >&2; exit 1; }

ITEM="$(gh project item-add $PROYECTO --owner $OWNER --url "$URL" --format json --jq .id 2>/dev/null)"
[ -n "$ITEM" ] || { echo "FALLO: no se pudo añadir #$ISSUE al tablero" >&2; exit 1; }

gh project item-edit --id "$ITEM" --project-id "$PID" --field-id "$FID" \
   --single-select-option-id "$OPT" >/dev/null 2>&1 \
  || { echo "FALLO: no se pudo cambiar el estado de #$ISSUE" >&2; exit 1; }

# Confirmación leyendo el item por su id (la lista del proyecto va con retraso).
ACTUAL="$(gh api graphql -f query='query($id:ID!){node(id:$id){... on ProjectV2Item{
  fieldValueByName(name:"Status"){... on ProjectV2ItemFieldSingleSelectValue{name}}}}}' \
  -f id="$ITEM" --jq '.data.node.fieldValueByName.name' 2>/dev/null)"

if [ "$ACTUAL" = "$ESTADO" ]; then
  echo "OK #$ISSUE → $ESTADO"
else
  echo "FALLO: #$ISSUE quedó en '${ACTUAL:-<sin leer>}', se pedía '$ESTADO'" >&2; exit 1
fi
