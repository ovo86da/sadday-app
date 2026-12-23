-- =============================================================================
-- V25 — Reunión y Evento social no llevan ruta (FR-029)
--
-- Una reunión o una cena del club no van a ningún monte: no tiene sentido
-- pedirles categoría ni ruta. El formulario elige primero el formato y, si no
-- lleva ruta, no muestra categoría, montaña ni ruta. El servidor rechaza una
-- ruta para estos formatos aunque llegue por la API.
--
-- Paseo / Relax SÍ puede llevar ruta (un paseo de trekking): solo deja de
-- exigir las dos firmas cuando no la tiene (V24).
--
-- DEFAULT true: un formato nuevo que no diga nada admite ruta.
-- =============================================================================

ALTER TABLE public.formato_salida
    ADD COLUMN lleva_ruta BOOLEAN NOT NULL DEFAULT true;

COMMENT ON COLUMN public.formato_salida.lleva_ruta IS
    'Si es false, la salida no tiene categoria ni ruta (reunion, evento social). Ver FR-029.';

UPDATE public.formato_salida
   SET lleva_ruta = false
 WHERE id IN ('FS002', 'FS003');
