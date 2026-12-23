# Threat model — FR-0XX Título

**Ticket:** #NNN
**Fecha:** AAAA-MM-DD
**Estado:** Borrador | Revisado | Implementado

---

## 1. Qué cambia

Una frase sobre la funcionalidad y, sobre todo, **qué superficie nueva abre**:
endpoints, datos que se guardan, quién puede llamar a qué.

## 2. Activos

Lo que hay que proteger y por qué importa.

| Activo | Dónde vive | Qué pasa si se compromete |
|---|---|---|
| | | |

## 3. Flujo y fronteras de confianza

Quién habla con quién, y dónde se cruza una frontera (navegador → API,
API → servicio externo, móvil → API). Un diagrama mermaid si ayuda.

## 4. Amenazas (STRIDE)

Una fila por amenaza **concreta**, no por categoría. «Spoofing» no es una
amenaza; «un atacante registra su passkey en la cuenta de otro reutilizando
un challenge capturado» sí lo es.

| # | STRIDE | Amenaza | Mitigación | Test que lo prueba |
|---|---|---|---|---|
| T1 | | | | |

STRIDE: **S**poofing · **T**ampering · **R**epudiation · **I**nformation
disclosure · **D**enial of service · **E**levation of privilege.

## 5. Abuso y casos límite

Lo que no es un ataque de manual pero rompe cosas: límites (¿qué pasa con la
sexta passkey?), carreras, recuperación cuando el usuario pierde el acceso,
qué ve un rol que no debería.

## 6. Riesgos aceptados

Lo que se decide no mitigar, y por qué. Decidido por el responsable del
proyecto, no por quien implementa.

## 7. Verificación

- [ ] Cada amenaza con mitigación tiene su test (columna de la tabla).
- [ ] `sec-review` pasado sobre la rama.
- [ ] Threat model general actualizado si aparece un activo o componente nuevo.
