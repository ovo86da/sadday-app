#!/usr/bin/env bash
#
# Un segundo entorno de trabajo, aislado del de desarrollo, para el agente /work.
#
#   ./scripts/worktree.sh create <rama>     worktree nuevo desde origin/develop
#   ./scripts/worktree.sh up     [ruta]     backend :8081 + Vite :5174 de ese worktree
#   ./scripts/worktree.sh down   [ruta]     para lo que levantó `up`
#   ./scripts/worktree.sh remove [ruta]     down + borra el worktree (no la rama)
#   ./scripts/worktree.sh list
#
# [ruta] por defecto es el directorio actual, si está dentro de un worktree.
#
# Salidas: 0 bien · 1 fallo · 2 no se pudo comprobar
#
# Por qué existe: el agente que implementa tickets trabaja en su propia carpeta
# para no tocar el checkout del usuario, que suele tener el backend corriendo en
# :8080 y Vite en :5173. Para ejecutar sus E2E necesita su propio backend y su
# propio Vite, en otros puertos, y los ficheros locales que no están en git
# (claves JWT, credenciales de los E2E). Hacerlo a mano ya falló una vez: el
# backend de un worktree no arrancó porque le faltaban las claves.
#
# Ojo: los dos entornos comparten la MISMA base de datos (el postgres de
# docker compose). Si la rama trae una migración nueva, se aplica también a la
# base del usuario. Flyway ignora por defecto las migraciones "del futuro" al
# volver a develop, pero el esquema queda cambiado: avisarlo en el PR.
#
# Regla compartida con los demás scripts: lo que no se puede interpretar cuenta
# como fallo, nunca como "todo bien".

set -uo pipefail

PRINCIPAL="$(git rev-parse --path-format=absolute --git-common-dir 2>/dev/null | sed 's#/\.git$##')"
[ -n "$PRINCIPAL" ] && [ -d "$PRINCIPAL" ] || { echo "FALLO: no es un repo git" >&2; exit 2; }
BASE_WT="$(dirname "$PRINCIPAL")/sadday-app-wt"
PUERTO_BACK=8081
PUERTO_FRONT=5174
REPO_URL="https://github.com/ovo86da/sadday-app.git"

# Ficheros locales que no están en git y que un worktree necesita.
LOCALES=(
  "backend/src/main/resources/keys"
  "frontend/.env.e2e"
  "mobile/.env.dev"
  "mobile/.env.staging"
  "mobile/.env.prod"
)

ACCION="${1:-}"; shift || true

pid_en()  { lsof -nP -iTCP:"$1" -sTCP:LISTEN -t 2>/dev/null | head -1; }
cwd_de()  { lsof -a -p "$1" -d cwd -Fn 2>/dev/null | sed -n 's/^n//p' | head -1; }
logs_de() { echo "/tmp/sadday-wt-$(basename "$1")"; }

ruta_wt() {   # resuelve y valida que es un worktree de este repo, distinto del principal
  local r="${1:-$PWD}"
  r="$(cd "$r" 2>/dev/null && git rev-parse --show-toplevel 2>/dev/null)" || { echo "FALLO: '$1' no es un worktree" >&2; exit 1; }
  [ "$r" = "$PRINCIPAL" ] && { echo "FALLO: esa es la carpeta principal, no un worktree del agente" >&2; exit 1; }
  echo "$r"
}

# Para el proceso que escucha en un puerto SOLO si su directorio está dentro
# del worktree. Nunca toca el entorno del usuario.
parar_puerto() {
  local puerto="$1" wt="$2" pid cwd
  pid="$(pid_en "$puerto")"; [ -z "$pid" ] && return 0
  cwd="$(cwd_de "$pid")"
  case "$cwd" in
    "$wt"*) pkill -P "$pid" 2>/dev/null; kill "$pid" 2>/dev/null; echo "  parado :$puerto (pid $pid)";;
    *) echo "  :$puerto lo usa otro proceso ($cwd) — no lo toco";;
  esac
}

case "$ACCION" in
create)
  RAMA="${1:-}"; [ -z "$RAMA" ] && { echo "uso: $0 create <rama>" >&2; exit 1; }
  DEST="$BASE_WT/${RAMA//\//-}"
  [ -e "$DEST" ] && { echo "FALLO: ya existe $DEST" >&2; exit 1; }
  mkdir -p "$BASE_WT"
  echo "actualizando origin/develop…"
  git -C "$PRINCIPAL" -c credential.helper= -c 'credential.helper=!gh auth git-credential' \
      fetch -q "$REPO_URL" develop:refs/remotes/origin/develop \
      || { echo "FALLO: no se pudo actualizar develop" >&2; exit 1; }
  git -C "$PRINCIPAL" worktree add -q -b "$RAMA" "$DEST" origin/develop \
      || { echo "FALLO: git worktree add" >&2; exit 1; }
  for f in "${LOCALES[@]}"; do
    if [ -e "$PRINCIPAL/$f" ]; then
      mkdir -p "$(dirname "$DEST/$f")"; cp -R "$PRINCIPAL/$f" "$DEST/$f"
      git -C "$DEST" check-ignore -q "$f" || { echo "FALLO: $f no está en .gitignore — no se copia" >&2; rm -rf "${DEST:?}/$f"; exit 1; }
      echo "  copiado $f"
    else
      echo "  aviso: no existe $f en la carpeta principal"
    fi
  done
  echo "instalando dependencias del frontend…"
  (cd "$DEST/frontend" && pnpm install --frozen-lockfile --prefer-offline >/dev/null 2>&1) \
      || { echo "FALLO: pnpm install en $DEST/frontend" >&2; exit 1; }
  echo "LISTO $DEST  (rama $RAMA desde origin/develop)"
  ;;

up)
  WT="$(ruta_wt "${1:-}")"; LOGS="$(logs_de "$WT")"; mkdir -p "$LOGS"
  for p in $PUERTO_BACK $PUERTO_FRONT; do
    pid="$(pid_en "$p")"
    if [ -n "$pid" ]; then
      case "$(cwd_de "$pid")" in "$WT"*) ;; *) echo "FALLO: :$p ocupado por $(cwd_de "$pid")" >&2; exit 1;; esac
    fi
  done
  # Se captura antes de filtrar: con pipefail, `grep -q` cierra la tubería y
  # docker muere por SIGPIPE, lo que daba "no corre" con postgres arriba.
  SERVICIOS="$(cd "$PRINCIPAL" && docker compose ps --status running --services 2>/dev/null)"
  grep -qx postgres <<<"$SERVICIOS" \
      || { echo "FALLO: postgres no está corriendo (docker compose up -d postgres minio mailpit)" >&2; exit 1; }
  if [ -z "$(pid_en $PUERTO_BACK)" ]; then
    (cd "$WT/backend" && SERVER_PORT=$PUERTO_BACK nohup ./mvnw -q spring-boot:run \
        -Dspring-boot.run.profiles=local > "$LOGS/backend.log" 2>&1 &)
  fi
  if [ -z "$(pid_en $PUERTO_FRONT)" ]; then
    (cd "$WT/frontend" && API_PROXY_TARGET="http://localhost:$PUERTO_BACK" nohup pnpm exec vite \
        --port $PUERTO_FRONT --strictPort > "$LOGS/vite.log" 2>&1 &)
  fi
  echo "esperando al backend :$PUERTO_BACK (hasta 4 min)…"
  for _ in $(seq 1 48); do
    curl -sf -o /dev/null --max-time 3 "http://localhost:$PUERTO_BACK/actuator/health" && break
    sleep 5
  done
  curl -sf -o /dev/null --max-time 3 "http://localhost:$PUERTO_BACK/actuator/health" \
      || { echo "FALLO: el backend no responde — ver $LOGS/backend.log" >&2; tail -5 "$LOGS/backend.log" >&2; exit 1; }
  curl -sf -o /dev/null --max-time 5 "http://localhost:$PUERTO_FRONT" \
      || { echo "FALLO: Vite no responde — ver $LOGS/vite.log" >&2; exit 1; }
  echo "LISTO backend :$PUERTO_BACK · frontend http://localhost:$PUERTO_FRONT · logs $LOGS"
  echo "E2E:  cd $WT/frontend && E2E_BASE_URL=http://localhost:$PUERTO_FRONT pnpm exec playwright test"
  echo "Recordatorio: misma base de datos que el entorno del usuario."
  ;;

down)
  WT="$(ruta_wt "${1:-}")"
  parar_puerto $PUERTO_FRONT "$WT"
  parar_puerto $PUERTO_BACK "$WT"
  # mvnw deja un proceso padre; se busca por la ruta del worktree.
  pkill -f "$WT/backend.*spring-boot:run" 2>/dev/null || true
  echo "LISTO"
  ;;

remove)
  WT="$(ruta_wt "${1:-}")"
  "$0" down "$WT" >/dev/null
  git -C "$PRINCIPAL" worktree remove "$WT" \
      || { echo "FALLO: git worktree remove (¿cambios sin commitear? revísalos antes de forzar)" >&2; exit 1; }
  rm -rf "$(logs_de "$WT")"
  echo "LISTO borrado $WT (la rama sigue existiendo)"
  ;;

list)
  git -C "$PRINCIPAL" worktree list
  ;;

*)
  sed -n '3,12p' "$0" | sed 's/^# \{0,1\}//'
  exit 1
  ;;
esac
