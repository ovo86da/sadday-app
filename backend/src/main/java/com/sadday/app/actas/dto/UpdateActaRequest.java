package com.sadday.app.actas.dto;

import com.sadday.app.actas.entity.TipoActa;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import tools.jackson.databind.annotation.JsonDeserialize;

import java.time.LocalDate;
import java.time.LocalTime;
import java.util.Optional;
import java.util.UUID;

/**
 * Cambios sobre un acta. Un campo opcional que no viene en la petición conserva
 * su valor; uno que viene vacío ({@code ""}) se borra.
 *
 * <p>{@code horaFin} es un {@link Optional} porque una hora no puede ser una
 * cadena vacía: {@code null} es «no se envió» y {@code Optional.empty()} es
 * «se envió vacía».
 */
public record UpdateActaRequest(
        @NotNull TipoActa tipoActa,
        Integer numeroReunion,
        @NotNull LocalDate fecha,
        @NotNull LocalTime hora,
        @JsonDeserialize(using = HoraEnviadaDeserializer.class) Optional<LocalTime> horaFin,
        @Size(max = 200) String lugar,
        @Size(max = 5000) String actividadesRealizadasDesc,
        @Size(max = 5000) String actividadesPorRealizar,
        @Size(max = 5000) String acuerdos,
        @Size(max = 2000) String varios,
        @Size(max = 2000) String observaciones,
        UUID presidenteReunionId,
        UUID secretariaReunionId
) {}
