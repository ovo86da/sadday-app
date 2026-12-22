-- =============================================================================
-- V24 — El formato decide si una salida sin ruta comprueba el nivel (FR-029)
--
-- Sin ruta no hay dificultad que comparar, y FR-028 hace que lo que no se puede
-- comprobar frene: toda inscripción quedaba pendiente de las dos firmas. Para
-- una salida de montaña sin ruta es lo correcto; para una reunión o una cena,
-- no.
--
-- La columna solo se consulta cuando la salida NO tiene ruta. Con ruta, manda
-- la ruta, sea cual sea el formato.
--
-- DEFAULT true: un formato nuevo que no diga nada, frena.
-- =============================================================================

ALTER TABLE public.formato_salida
    ADD COLUMN exige_comprobar_nivel BOOLEAN NOT NULL DEFAULT true;

COMMENT ON COLUMN public.formato_salida.exige_comprobar_nivel IS
    'Solo para salidas sin ruta: si es false, la inscripcion no espera las dos firmas por nivel (FR-029).';

-- Reunión, Evento social y Paseo / Relax no son de montaña.
-- Salida de campo (FS001) y Entrenamiento (FS004) siguen frenando.
UPDATE public.formato_salida
   SET exige_comprobar_nivel = false
 WHERE id IN ('FS002', 'FS003', 'FS005');
