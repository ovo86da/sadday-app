package com.sadday.app.actas.dto;

import com.sadday.app.actas.entity.TipoActa;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.LocalDate;
import java.time.LocalTime;
import java.util.UUID;

/**
 * Cambios sobre un acta. Un campo opcional que no viene en la petición conserva
 * su valor; uno que viene vacío ({@code ""}) se borra.
 *
 * <p>{@code horaFin} es una {@link HoraEnviada} porque una hora no puede ser una
 * cadena vacía, y hay que distinguir «no se envió» de «se envió vacía».
 */
public record UpdateActaRequest(
        @NotNull TipoActa tipoActa,
        Integer numeroReunion,
        @NotNull LocalDate fecha,
        @NotNull LocalTime hora,
        HoraEnviada horaFin,
        @Size(max = 200) String lugar,
        @Size(max = 5000) String actividadesRealizadasDesc,
        @Size(max = 5000) String actividadesPorRealizar,
        @Size(max = 5000) String acuerdos,
        @Size(max = 2000) String varios,
        @Size(max = 2000) String observaciones,
        UUID presidenteReunionId,
        UUID secretariaReunionId
) {}
