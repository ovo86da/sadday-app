package com.sadday.app.actas.dto;

import tools.jackson.core.JsonParser;
import tools.jackson.databind.DeserializationContext;
import tools.jackson.databind.ValueDeserializer;

import java.time.LocalTime;
import java.util.Optional;

/**
 * Lee una hora distinguiendo «no se envió» ({@code null}) de «se envió vacía»
 * ({@code Optional.empty()}, tanto con {@code ""} como con {@code null}).
 *
 * <p>El deserializador de {@link Optional} que trae Jackson no sirve: también
 * devuelve {@code Optional.empty()} cuando el campo no viene, y entonces guardar
 * un acta sin mandar la hora la borraría.
 */
class HoraEnviadaDeserializer extends ValueDeserializer<Optional<LocalTime>> {

    @Override
    public Optional<LocalTime> deserialize(JsonParser p, DeserializationContext ctxt) {
        return Optional.ofNullable(ctxt.readValue(p, LocalTime.class));
    }

    @Override
    public Object getNullValue(DeserializationContext ctxt) {
        return Optional.empty();
    }

    @Override
    public Object getAbsentValue(DeserializationContext ctxt) {
        return null;
    }
}
