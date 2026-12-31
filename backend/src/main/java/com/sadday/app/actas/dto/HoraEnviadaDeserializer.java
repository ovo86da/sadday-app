package com.sadday.app.actas.dto;

import tools.jackson.core.JsonParser;
import tools.jackson.databind.DeserializationContext;
import tools.jackson.databind.ValueDeserializer;

import java.time.LocalTime;

/**
 * Lee una hora distinguiendo «no se envió» ({@code null}) de «se envió vacía»
 * ({@link HoraEnviada} sin valor, tanto con {@code ""} como con {@code null}).
 */
class HoraEnviadaDeserializer extends ValueDeserializer<HoraEnviada> {

    @Override
    public HoraEnviada deserialize(JsonParser p, DeserializationContext ctxt) {
        return new HoraEnviada(ctxt.readValue(p, LocalTime.class));
    }

    @Override
    public Object getNullValue(DeserializationContext ctxt) {
        return new HoraEnviada(null);
    }

    @Override
    public Object getAbsentValue(DeserializationContext ctxt) {
        return null;
    }
}
