---
name: work
description: Toma un ticket `ready` de GitHub Issues y lo lleva hasta un PR con la CI en verde — reclamarlo, threat model si es de alto impacto, implementar en un worktree aislado, tests, mutaciones, E2E ejecutados, sec-review, documentación y PR con `Closes #N`. Usar cuando el usuario pida trabajar la cola de tickets o uno concreto. Acepta un número de issue como argumento; sin él, coge el siguiente por prioridad. Nunca mergea.
arguments: [issue]
---

# Trabajar un ticket

Ticket pedido: $ARGUMENTS (vacío = el siguiente de la cola)

Este skill es el **implementador**. Lo de planificar —crear tickets, decidir
qué entra— se hace en otro chat con `/ticket`. Aquí se ejecuta, y se para en
cuanto haga falta una decisión que no es del agente.

## Límites que no se cruzan

- **Nunca se mergea** un PR, ni se aprueba, ni se pushea a `develop` o `main`.
  El merge es del usuario.
- **Las decisiones de producto son del usuario.** Si el ticket no dice algo que
  cambia lo que ve o puede hacer un socio, no se elige: se pregunta (ver
  «Parar»).
- **Una vulnerabilidad sin arreglar no se escribe en público** — ni en el issue,
  ni en el PR, ni en un commit. Si se encuentra una de pasada, se para y se le
  dice al usuario en el chat.
- **El checkout del usuario no se toca.** Todo pasa en un worktree propio, con
  sus propios puertos y su propia base de datos (los asigna `worktree.sh up`).
  El usuario suele tener :8080 y :5173 levantados; no se paran ni se
  reinician. Puede haber otros agentes trabajando a la vez en otros worktrees:
  tampoco se tocan sus procesos ni sus bases.
- **Nada irreversible fuera del código** sin confirmación explícita del usuario
  en el chat: borrar análisis o alertas de code scanning, releases, ramas
  ajenas, datos. Eso es «Parar» aunque el ticket lo pida.
- Commits en español, sin `Co-Authored-By`. Issue, PR y comentarios en inglés.
- Un ticket por vez, y un ticket = una rama = un PR.

## 1. Elegir el ticket

Con número: `gh issue view N -R ovo86da/sadday-app`. Comprobar que tiene
`ready` y no tiene `in-progress`, `blocked` ni `needs-decision`. Si no cumple,
decírselo al usuario y no empezar.

Sin número, el primero de esta lista, en este orden de prioridad:

```bash
for p in high medium low; do
  gh issue list -R ovo86da/sadday-app --state open \
    --label ready --label "priority: $p" \
    --search "-label:in-progress -label:blocked -label:needs-decision" \
    --json number,title --jq '.[] | "#\(.number) \(.title)"'
done
```

Leer el ticket **entero**, comentarios incluidos (`--comments`). Si algún
criterio de aceptación es ambiguo, eso es «Parar», no interpretar.

## 2. Reclamarlo

```bash
gh issue edit N -R ovo86da/sadday-app --add-label in-progress
./scripts/board.sh N "In progress"
gh issue comment N -R ovo86da/sadday-app --body "Picked up by the implementing agent. Branch: \`<rama>\`."
```

Rama: `feat/…`, `fix/…` o `chore/…` según el tipo del título, con un nombre
corto. Ejemplo: `fix/272-etiquetas-formulario-socio`.

## 3. Threat model (solo `high-impact`)

Si el ticket lleva `high-impact` y no existe ya su fichero en
`docs/security/threat-models/` (ver su README y `_PLANTILLA.md`):

1. Escribirlo **antes de tocar código**, en el worktree, y commitearlo.
2. Comentar en el issue un resumen: amenazas, mitigaciones previstas, y los
   **riesgos que se proponen aceptar**.
3. Etiqueta `needs-decision`, `./scripts/board.sh N "Needs decision"`, quitar
   `in-progress`, y **parar**. Aceptar un riesgo es decisión del usuario.

Cuando el usuario lo aprueba, el ticket vuelve a `ready` y se retoma desde el
paso 4 con el threat model ya hecho.

## 4. Worktree

```bash
./scripts/worktree.sh create <rama>     # desde origin/develop, copia claves y .env
cd ../sadday-app-wt/<rama-con-guiones>
```

Todo lo que sigue se hace **dentro del worktree**. `./scripts/check.sh`,
`./scripts/mutar.sh` y los demás funcionan igual desde ahí.

El worktree tiene su **propia base de datos** (`sadday_wt_N`), que nace vacía:
Flyway la migra y el perfil local siembra los usuarios de prueba. Una migración
de la rama no toca la base del usuario. Sí se comparten MinIO y Mailpit.

## 5. Implementar

- Seguir lo que pide el ticket, ni más ni menos. Lo que aparezca por el camino y
  no sea necesario se apunta como ticket nuevo (`/ticket`), no se mete en el PR.
- Antes de diseñar, leer el flujo afectado en `docs/flujos/` y el FR si existe.
- Tests de la lógica (unitarios o de integración) junto al código.
- Cada comparación, permiso o validación que importe se rompe a propósito con
  `./scripts/mutar.sh` y tiene que ponerse rojo. Si la mutación no entra, es
  fallo, no «no aplicó».
- `./scripts/check.sh <módulo>` de cada módulo tocado. Si se toca `mobile/`,
  también `analyze`.

## 6. E2E

```bash
./scripts/worktree.sh up                # asigna hueco: backend, Vite y base propios
./scripts/worktree.sh ports             # BACK=… FRONT=… DB=…
```

Delegar en el agente **`e2e`**, diciéndole explícitamente que trabaje en el
worktree y que ejecute con `E2E_BASE_URL=http://localhost:<FRONT>`, el puerto
que dio `ports`. Nunca `5173`: ese es el entorno del usuario. Tiene que
cubrir los flujos que lista la sección «E2E coverage» del ticket y devolver los
tests **ejecutados y en verde**. Revisar lo que devuelve: un `test.fixme`, un
`skip` o un `test.fail` nuevo no cuenta como cubierto.

El backend no recarga en caliente: tras cambiar Java, `down` y `up` otra vez.

## 7. Revisión de seguridad

Si el ticket es `high-impact`, o el cambio toca un endpoint, un permiso, un rol,
o la subida/descarga de ficheros: lanzar el agente **`sec-review`** sobre la
rama. Lo que encuentre se arregla antes del PR. Si encuentra algo explotable
que ya estaba en `develop`, eso es «Parar» y va al usuario en el chat, no a
GitHub.

## 8. Documentación

- `docs/flujos/` si cambia cómo funciona algo.
- El FR del ticket si lo hay (estado y lo implementado), y su índice.
- `endpoints.md` / `docs/db/` si cambian endpoints o esquema.

## 9. PR

```bash
# Por HTTPS con el token de gh; nunca pedir claves SSH ni passphrases.
git -c credential.helper= -c 'credential.helper=!gh auth git-credential' \
  push https://github.com/ovo86da/sadday-app.git <rama>:<rama>
gh pr create -R ovo86da/sadday-app --base develop --title "<tipo>: <resumen>" --body-file - <<'EOF'
## Summary
…
## How it was verified
- Unit/integration: …
- Mutations: … (all detected)
- E2E: <spec files>, N/N passing against the worktree environment
- sec-review: … / not applicable because …
## Notes for the reviewer
- (migrations, shared-DB effects, anything deliberately left out → follow-up issue #…)

Closes #N
EOF
./scripts/board.sh N "In review"
gh issue edit N -R ovo86da/sadday-app --remove-label in-progress
gh issue comment N -R ovo86da/sadday-app --body "PR #<pr> is ready for review."
```

Después, vigilar la CI **en segundo plano** (`gh pr checks <pr> --watch`). Si
algo se pone rojo, `./scripts/ci.sh <run_id>` dice por qué; se arregla en la
misma rama. Un HTTP 429 de Maven Central no es un fallo del código: relanzar el
job pasados unos minutos.

Para terminar: `./scripts/worktree.sh down`. El worktree se deja hasta que el
usuario mergee, por si hay que corregir algo de la revisión; luego
`./scripts/worktree.sh remove <ruta>`.

## Parar

Cuando falte una decisión, un criterio sea ambiguo, haga falta aceptar un
riesgo, o algo no salga tras dos intentos razonables:

```bash
gh issue comment N -R ovo86da/sadday-app --body-file - <<'EOF'
Paused: <what is blocking, in one sentence>.

**Question for the owner:** <the concrete decision, with the options seen and what each implies>

Work so far is on branch `<rama>` (pushed / not pushed).
EOF
gh issue edit N -R ovo86da/sadday-app --add-label needs-decision --remove-label ready,in-progress
./scripts/board.sh N "Needs decision"
./scripts/worktree.sh down
```

Y decírselo al usuario en el chat con las mismas palabras. No seguir con otro
ticket sin que lo pida.

## Qué contarle al usuario al acabar

En español y sin jerga: qué cambió para quien usa la aplicación, cómo se
comprobó (cuántos tests, qué flujos cubre el E2E), el enlace al PR, si la CI
está en verde, y qué queda para él: revisar y mergear.
