package com.sadday.app.actas.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import tools.jackson.databind.annotation.JsonDeserialize;

import java.time.LocalTime;

/**
 * Una hora opcional que sí vino en la petición. Si {@code valor} es {@code null},
 * vino vacía y hay que borrarla; si no vino, el campo entero es {@code null}.
 */
@Schema(type = "string", example = "21:30", description = "Omitida se conserva; vacía se borra")
@JsonDeserialize(using = HoraEnviadaDeserializer.class)
public record HoraEnviada(LocalTime valor) {}
