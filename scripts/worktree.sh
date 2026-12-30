#!/usr/bin/env bash
#
# Un segundo entorno de trabajo, aislado del de desarrollo, para el agente /work.
#
#   ./scripts/worktree.sh create <rama>     worktree nuevo desde origin/develop
#   ./scripts/worktree.sh up     [ruta]     backend + Vite + base de datos propios
#   ./scripts/worktree.sh ports  [ruta]     puertos y base asignados (BACK= FRONT= DB=)
#   ./scripts/worktree.sh down   [ruta]     para lo que levantó `up`
#   ./scripts/worktree.sh remove [ruta]     down + borra el worktree y su base (no la rama)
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
# Cada worktree recibe un HUECO (1-9) la primera vez que se levanta, y lo
# conserva hasta que se borra:
#
#   backend :8080+N · Vite :5173+N · base sadday_wt_N (en el mismo postgres)
#
# Así varios agentes pueden trabajar a la vez sin pisarse los puertos ni los
# datos, y las migraciones de una rama no tocan la base del usuario. Antes los
# puertos eran fijos (8081/5174): dos tickets no podían ir en paralelo, y
# cualquier otro proyecto que usara el 8081 bloqueaba los E2E. La base se crea
# vacía; Flyway la migra y el perfil local siembra los usuarios de prueba.
# Lo que sí se comparte: MinIO y Mailpit.
#
# Regla compartida con los demás scripts: lo que no se puede interpretar cuenta
# como fallo, nunca como "todo bien".

set -uo pipefail

PRINCIPAL="$(git rev-parse --path-format=absolute --git-common-dir 2>/dev/null | sed 's#/\.git$##')"
[ -n "$PRINCIPAL" ] && [ -d "$PRINCIPAL" ] || { echo "FALLO: no es un repo git" >&2; exit 2; }
BASE_WT="$(dirname "$PRINCIPAL")/sadday-app-wt"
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

# El hueco se guarda dentro del directorio git del worktree (no en el árbol de
# trabajo), así que nunca acaba en un commit y desaparece al borrarlo.
fichero_hueco() { echo "$(git -C "$1" rev-parse --path-format=absolute --git-dir)/sadday-hueco"; }
hueco_de()      { cat "$(fichero_hueco "$1")" 2>/dev/null; }
huecos_usados() {
  git -C "$PRINCIPAL" worktree list --porcelain | sed -n 's/^worktree //p' | while read -r w; do
    [ "$w" = "$PRINCIPAL" ] || hueco_de "$w"
  done
}
fijar_puertos() { PUERTO_BACK=$((8080 + $1)); PUERTO_FRONT=$((5173 + $1)); BD="sadday_wt_$1"; }

# Postgres del docker compose del usuario; las órdenes van con el usuario
# administrador del propio contenedor.
psql_admin() {
  (cd "$PRINCIPAL" && docker compose exec -T postgres sh -c 'psql -v ON_ERROR_STOP=1 -qtA -U "$POSTGRES_USER" -d postgres' ) 2>/dev/null
}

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
  # Si Dependabot sube Playwright, su navegador cambia de versión y los E2E
  # fallan con "Executable doesn't exist". No hace nada si ya está instalado.
  (cd "$DEST/frontend" && pnpm exec playwright install chromium >/dev/null 2>&1) \
      || { echo "FALLO: no se pudo instalar el navegador de Playwright" >&2; exit 1; }
  echo "LISTO $DEST  (rama $RAMA desde origin/develop)"
  ;;

up)
  WT="$(ruta_wt "${1:-}")"; LOGS="$(logs_de "$WT")"; mkdir -p "$LOGS"
  # Se captura antes de filtrar: con pipefail, `grep -q` cierra la tubería y
  # docker muere por SIGPIPE, lo que daba "no corre" con postgres arriba.
  SERVICIOS="$(cd "$PRINCIPAL" && docker compose ps --status running --services 2>/dev/null)"
  grep -qx postgres <<<"$SERVICIOS" \
      || { echo "FALLO: postgres no está corriendo (docker compose up -d postgres minio mailpit)" >&2; exit 1; }

  N="$(hueco_de "$WT")"
  if [ -z "$N" ]; then
    # Candado: dos `up` simultáneos elegirían el mismo hueco. mkdir es atómico.
    CANDADO="$PRINCIPAL/.git/sadday-hueco.lock"
    TENGO=""
    for _ in $(seq 1 60); do mkdir "$CANDADO" 2>/dev/null && { TENGO=1; break; }; sleep 1; done
    [ -n "$TENGO" ] || { echo "FALLO: no se pudo tomar $CANDADO (si no hay otro 'up' en marcha, bórralo)" >&2; exit 1; }
    trap 'rmdir "$CANDADO" 2>/dev/null' EXIT
    USADOS=" $(huecos_usados | tr '\n' ' ') "
    for c in 1 2 3 4 5 6 7 8 9; do
      fijar_puertos "$c"
      case "$USADOS" in *" $c "*) continue;; esac
      [ -n "$(pid_en $PUERTO_BACK)" ] || [ -n "$(pid_en $PUERTO_FRONT)" ] && continue
      N="$c"; break
    done
    [ -n "$N" ] || { echo "FALLO: no queda ningún hueco libre (1-9). Borra worktrees que ya no hagan falta." >&2; exit 1; }
    fijar_puertos "$N"
    # Base nueva y vacía: si quedó una de un worktree anterior con este hueco, se tira.
    printf 'DROP DATABASE IF EXISTS %s WITH (FORCE);\nCREATE DATABASE %s;\n' "$BD" "$BD" | psql_admin \
      || { echo "FALLO: no se pudo crear la base $BD" >&2; exit 1; }
    echo "$N" > "$(fichero_hueco "$WT")"
    rmdir "$CANDADO" 2>/dev/null; trap - EXIT
    echo "hueco $N asignado: backend :$PUERTO_BACK · Vite :$PUERTO_FRONT · base $BD (nueva)"
  else
    fijar_puertos "$N"
  fi

  for p in $PUERTO_BACK $PUERTO_FRONT; do
    pid="$(pid_en "$p")"
    if [ -n "$pid" ]; then
      case "$(cwd_de "$pid")" in "$WT"*) ;; *) echo "FALLO: :$p (hueco $N) ocupado por $(cwd_de "$pid")" >&2; exit 1;; esac
    fi
  done
  if [ -z "$(pid_en $PUERTO_BACK)" ]; then
    (cd "$WT/backend" && SERVER_PORT=$PUERTO_BACK DB_NAME=$BD \
        APP_URL="http://localhost:$PUERTO_FRONT" \
        CORS_ORIGINS="http://localhost:$PUERTO_FRONT,http://127.0.0.1:$PUERTO_FRONT" \
        nohup ./mvnw -q spring-boot:run -Dspring-boot.run.profiles=local > "$LOGS/backend.log" 2>&1 &)
  fi
  if [ -z "$(pid_en $PUERTO_FRONT)" ]; then
    (cd "$WT/frontend" && API_PROXY_TARGET="http://localhost:$PUERTO_BACK" nohup pnpm exec vite \
        --port $PUERTO_FRONT --strictPort > "$LOGS/vite.log" 2>&1 &)
  fi
  echo "esperando al backend :$PUERTO_BACK (hasta 4 min; con base nueva, Flyway migra todo)…"
  for _ in $(seq 1 48); do
    curl -sf -o /dev/null --max-time 3 "http://localhost:$PUERTO_BACK/actuator/health" && break
    sleep 5
  done
  curl -sf -o /dev/null --max-time 3 "http://localhost:$PUERTO_BACK/actuator/health" \
      || { echo "FALLO: el backend no responde — ver $LOGS/backend.log" >&2; tail -5 "$LOGS/backend.log" >&2; exit 1; }
  curl -sf -o /dev/null --max-time 5 "http://localhost:$PUERTO_FRONT" \
      || { echo "FALLO: Vite no responde — ver $LOGS/vite.log" >&2; exit 1; }
  echo "LISTO hueco $N · backend :$PUERTO_BACK · frontend http://localhost:$PUERTO_FRONT · base $BD · logs $LOGS"
  echo "E2E:  cd $WT/frontend && E2E_BASE_URL=http://localhost:$PUERTO_FRONT pnpm exec playwright test"
  ;;

ports)
  WT="$(ruta_wt "${1:-}")"; N="$(hueco_de "$WT")"
  [ -n "$N" ] || { echo "FALLO: este worktree aún no tiene hueco; se asigna con 'up'" >&2; exit 1; }
  fijar_puertos "$N"; echo "BACK=$PUERTO_BACK FRONT=$PUERTO_FRONT DB=$BD"
  ;;

down)
  WT="$(ruta_wt "${1:-}")"; N="$(hueco_de "$WT")"
  [ -n "$N" ] || { echo "LISTO (nunca se levantó)"; exit 0; }
  fijar_puertos "$N"
  parar_puerto $PUERTO_FRONT "$WT"
  parar_puerto $PUERTO_BACK "$WT"
  # mvnw deja un proceso padre; se busca por la ruta del worktree.
  pkill -f "$WT/backend.*spring-boot:run" 2>/dev/null || true
  echo "LISTO"
  ;;

remove)
  WT="$(ruta_wt "${1:-}")"
  N="$(hueco_de "$WT")"
  "$0" down "$WT" >/dev/null
  git -C "$PRINCIPAL" worktree remove "$WT" \
      || { echo "FALLO: git worktree remove (¿cambios sin commitear? revísalos antes de forzar)" >&2; exit 1; }
  rm -rf "$(logs_de "$WT")"
  if [ -n "$N" ]; then
    fijar_puertos "$N"
    printf 'DROP DATABASE IF EXISTS %s WITH (FORCE);\n' "$BD" | psql_admin \
      && echo "  base $BD borrada" || echo "  aviso: no se pudo borrar la base $BD (¿postgres parado?)"
  fi
  echo "LISTO borrado $WT (la rama sigue existiendo)"
  ;;

list)
  git -C "$PRINCIPAL" worktree list --porcelain | sed -n 's/^worktree //p' | while read -r w; do
    n="$(hueco_de "$w")"; echo "$w  ${n:+(hueco $n: :$((8080+n)) / :$((5173+n)) / sadday_wt_$n)}"
  done
  ;;

*)
  sed -n '3,13p' "$0" | sed 's/^# \{0,1\}//'
  exit 1
  ;;
esac
