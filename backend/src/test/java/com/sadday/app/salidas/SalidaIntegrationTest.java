package com.sadday.app.salidas;

import com.sadday.app.AbstractIntegrationTest;
import com.sadday.app.auth.entity.UsuarioAuth;
import com.sadday.app.auth.repository.UsuarioAuthRepository;
import com.sadday.app.salidas.dto.*;
import com.sadday.app.salidas.entity.EstadoInscripcion;
import com.sadday.app.salidas.entity.EstadoSalida;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.jdbc.Sql;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.LocalTime;
import java.util.Map;
import java.util.UUID;

import static org.hamcrest.Matchers.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/**
 * Tests de integración del módulo Salidas.
 *
 * <p>Carga socios-test-data.sql y salidas-test-data.sql.
 * Cada test se revierte por {@link Transactional}.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.MOCK)
@AutoConfigureMockMvc
@Transactional
@Sql({"/sql/socios-test-data.sql", "/sql/salidas-test-data.sql"})
@DisplayName("Salidas — Integration Tests")
class SalidaIntegrationTest extends AbstractIntegrationTest {

    @MockitoBean
    JavaMailSender mailSender;

    @Autowired PasswordEncoder       passwordEncoder;
    @Autowired UsuarioAuthRepository usuarioAuthRepository;
    @Autowired JdbcTemplate          jdbc;

    private static final UUID ADMIN_ID     = UUID.fromString("00000000-0000-4000-b000-000000000001");
    private static final UUID DIRECTIVO_ID = UUID.fromString("00000000-0000-4000-b000-000000000002");
    private static final UUID SOCIO_ID     = UUID.fromString("00000000-0000-4000-b000-000000000003");

    private static final UUID SALIDA_PLANIFICADA = UUID.fromString("aaaaaaaa-aaaa-4aaa-baaa-aaaaaaaaaaaa");
    private static final UUID SALIDA_LLENA       = UUID.fromString("bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb");

    private static final Integer RUTA_ID = 5000;

    @BeforeEach
    void setUpUsuarios() {
        String hash = passwordEncoder.encode(TEST_PASSWORD);
        usuarioAuthRepository.saveAndFlush(UsuarioAuth.builder()
                .socioId(ADMIN_ID).username("admin.test").passwordHash(hash).build());
        usuarioAuthRepository.saveAndFlush(UsuarioAuth.builder()
                .socioId(DIRECTIVO_ID).username("directivo.test").passwordHash(hash).build());
        usuarioAuthRepository.saveAndFlush(UsuarioAuth.builder()
                .socioId(SOCIO_ID).username("socio.test").passwordHash(hash).build());
    }

    // =========================================================================
    // Lookups
    // =========================================================================

    @Test
    @DisplayName("GET /salidas/lookups — autenticado → 200 con catálogos")
    void lookups_authenticated_returns200() throws Exception {
        String token = obtenerToken("admin.test");

        mockMvc.perform(get("/api/v1/salidas/lookups")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.publicosObjetivo").isArray())
                .andExpect(jsonPath("$.data.formatosSalida").isArray())
                .andExpect(jsonPath("$.data.dignidades").isArray())
                .andExpect(jsonPath("$.data.estadosSalida").isArray())
                .andExpect(jsonPath("$.data.estadosInscripcion").isArray());
    }

    // =========================================================================
    // Listar salidas
    // =========================================================================

    @Test
    @DisplayName("GET /salidas — autenticado → 200 paginado")
    void listar_salidas_returns200() throws Exception {
        String token = obtenerToken("socio.test");

        mockMvc.perform(get("/api/v1/salidas")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.content").isArray())
                .andExpect(jsonPath("$.data.page.totalElements").isNumber());
    }

    @Test
    @DisplayName("GET /salidas?estado=PLANIFICADA — filtra por estado")
    void listar_filtroEstado() throws Exception {
        String token = obtenerToken("admin.test");

        mockMvc.perform(get("/api/v1/salidas?estado=PLANIFICADA")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.content[0].estado").value("PLANIFICADA"));
    }

    @Test
    @DisplayName("GET /salidas?q=Planificada — filtra por nombre")
    void listar_filtroQ() throws Exception {
        String token = obtenerToken("admin.test");

        mockMvc.perform(get("/api/v1/salidas?q=Planificada")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.content[0].nombre").value("Salida Test Planificada"));
    }

    // =========================================================================
    // Crear salida
    // =========================================================================

    @Test
    @DisplayName("POST /salidas — Directivo → 201")
    void crear_salida_directivo_returns201() throws Exception {
        String token = obtenerToken("directivo.test");
        CreateSalidaRequest request = nuevaSalidaRequest("Nueva Salida Test");

        mockMvc.perform(post("/api/v1/salidas")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.nombre").value("Nueva Salida Test"))
                .andExpect(jsonPath("$.data.estado").value("PLANIFICADA"))
                // El mínimo que exige la ruta viaja en la respuesta, deducido de la
                // matriz: quien organiza ya no tiene que adivinarlo (FR-028).
                .andExpect(jsonPath("$.data.nivelMinimoDerivadoId").value("SO003"))
                .andExpect(jsonPath("$.data.nivelMinimoDerivadoNombre").exists());
    }

    /**
     * El mínimo tecleado puede subir el que exige la ruta, nunca bajarlo.
     *
     * <p>Esto es lo que antes no existía: el número se aceptaba tal cual, así que
     * una salida podía declarar «Principiante» sobre una ruta que la matriz no
     * permite a un principiante, y entonces la validación de la inscripción —que
     * comparaba contra ese mismo número— no detenía a nadie.
     */
    @Test
    @DisplayName("POST /salidas — mínimo por debajo del que exige la ruta → 400")
    void crear_salida_minimoPorDebajoDelDerivado_returns400() throws Exception {
        String token = obtenerToken("directivo.test");
        CreateSalidaRequest request = nuevaSalidaRequest("Salida Laxa", "SO002");

        mockMvc.perform(post("/api/v1/salidas")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isBadRequest())
                // El mensaje dice qué nivel hace falta, no solo que está mal.
                .andExpect(jsonPath("$.message", containsString("Semi-senior")));
    }

    @Test
    @DisplayName("POST /salidas — exigir más de lo que pide la ruta sí se permite")
    void crear_salida_minimoPorEncima_returns201() throws Exception {
        String token = obtenerToken("directivo.test");
        CreateSalidaRequest request = nuevaSalidaRequest("Salida Exigente", "SO006");

        mockMvc.perform(post("/api/v1/salidas")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.nivelMinimoRequeridoId").value("SO006"));
    }

    @Test
    @DisplayName("POST /salidas — Socio regular → 403")
    void crear_salida_socioRegular_returns403() throws Exception {
        String token = obtenerToken("socio.test");
        CreateSalidaRequest request = nuevaSalidaRequest("No Permitido");

        mockMvc.perform(post("/api/v1/salidas")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isForbidden());
    }

    @Test
    @DisplayName("POST /salidas — body inválido → 422")
    void crear_salida_bodyInvalido_returns422() throws Exception {
        String token = obtenerToken("admin.test");

        mockMvc.perform(post("/api/v1/salidas")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().is(422));
    }

    // =========================================================================
    // Obtener / actualizar / cambiar estado / eliminar
    // =========================================================================

    @Test
    @DisplayName("GET /salidas/{id} — Admin → 200 con participantes")
    void obtener_salida_returns200() throws Exception {
        String token = obtenerToken("admin.test");

        mockMvc.perform(get("/api/v1/salidas/" + SALIDA_PLANIFICADA)
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.id").value(SALIDA_PLANIFICADA.toString()))
                .andExpect(jsonPath("$.data.nombre").value("Salida Test Planificada"))
                .andExpect(jsonPath("$.data.participantes").isArray());
    }

    @Test
    @DisplayName("GET /salidas/{id} — Socio regular → 200 (cualquier autenticado puede ver detalles)")
    void obtener_salida_socioRegular_returns200() throws Exception {
        String token = obtenerToken("socio.test");

        mockMvc.perform(get("/api/v1/salidas/" + SALIDA_PLANIFICADA)
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.nombre").value("Salida Test Planificada"));
    }

    @Test
    @DisplayName("GET /salidas/{id} — ID inexistente → 404")
    void obtener_salida_noExiste_returns404() throws Exception {
        String token = obtenerToken("admin.test");

        mockMvc.perform(get("/api/v1/salidas/" + UUID.randomUUID())
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isNotFound());
    }

    @Test
    @DisplayName("PUT /salidas/{id} — Admin → 200")
    void actualizar_salida_admin_returns200() throws Exception {
        String token = obtenerToken("admin.test");
        UpdateSalidaRequest request = new UpdateSalidaRequest(
                "Salida Actualizada", LocalDate.of(2026, 6, 5), LocalTime.of(5, 30),
                // SO003 y no SO002: editar tampoco puede bajar el mínimo por debajo de
                // lo que exigen las dificultades de la ruta (FR-028).
                LocalDate.of(2026, 6, 7), null, RUTA_ID, "ALPINISMO", "PO001", "FS001", "SO003", (short) 10);

        mockMvc.perform(put("/api/v1/salidas/" + SALIDA_PLANIFICADA)
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.nombre").value("Salida Actualizada"));
    }

    @Test
    @DisplayName("PATCH /salidas/{id}/estado — Directivo → 200")
    void cambiarEstado_directivo_returns200() throws Exception {
        String token = obtenerToken("directivo.test");
        CambiarEstadoSalidaRequest request = new CambiarEstadoSalidaRequest(EstadoSalida.CANCELADA);

        mockMvc.perform(patch("/api/v1/salidas/" + SALIDA_PLANIFICADA + "/estado")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true));
    }

    @Test
    @DisplayName("PATCH /salidas/{id}/estado — Socio regular → 403")
    void cambiarEstado_socioRegular_returns403() throws Exception {
        String token = obtenerToken("socio.test");
        CambiarEstadoSalidaRequest request = new CambiarEstadoSalidaRequest(EstadoSalida.CANCELADA);

        mockMvc.perform(patch("/api/v1/salidas/" + SALIDA_PLANIFICADA + "/estado")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isForbidden());
    }

    @Test
    @DisplayName("DELETE /salidas/{id} — Admin → 204 (salida PLANIFICADA, requiere motivo)")
    void eliminar_salida_admin_returns204() throws Exception {
        String token = obtenerToken("admin.test");

        mockMvc.perform(delete("/api/v1/salidas/" + SALIDA_PLANIFICADA)
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"motivo\":\"Eliminación de prueba\"}"))
                .andExpect(status().isNoContent());
    }

    @Test
    @DisplayName("DELETE /salidas/{id} — Socio regular → 403")
    void eliminar_salida_socioRegular_returns403() throws Exception {
        String token = obtenerToken("socio.test");

        mockMvc.perform(delete("/api/v1/salidas/" + SALIDA_PLANIFICADA)
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"motivo\":\"Eliminación de prueba\"}"))
                .andExpect(status().isForbidden());
    }

    // =========================================================================
    // Inscripciones
    // =========================================================================

    /**
     * Este test demuestra el agujero que FR-028 cierra, y por eso cambió.
     *
     * <p>Antes esperaba {@code INSCRITO}. El socio de prueba es Principiante
     * (SO002) y la salida exige exactamente SO002, así que el mínimo tecleado a
     * mano lo deja pasar. Pero la ruta 5000 pide más de lo que la matriz permite a
     * un Principiante, y hasta FR-028 <b>nadie leía la matriz</b>: entraba sin
     * más, sin que nadie se enterara.
     *
     * <p>No se bloquea al socio: la inscripción se crea y queda esperando las dos
     * firmas que ya existían (Directivo + Jefe de Salida). Lo que cambia es que
     * ahora alguien tiene que mirarla.
     */
    @Test
    @DisplayName("POST /inscripciones — ruta por encima del nivel → retenida, con el motivo")
    void inscribir_rutaPorEncimaDelNivel_quedaPendiente() throws Exception {
        String token = obtenerToken("socio.test");
        InscribirRequest request = new InscribirRequest(SOCIO_ID);

        mockMvc.perform(post("/api/v1/salidas/" + SALIDA_PLANIFICADA + "/inscripciones")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.socioId").value(SOCIO_ID.toString()))
                .andExpect(jsonPath("$.data.estadoInscripcion").value("PENDIENTE_APROBACION"))
                // el mínimo tecleado SÍ se cumple: no es eso lo que la retiene
                .andExpect(jsonPath("$.data.nivelInsuficiente").value(false))
                .andExpect(jsonPath("$.data.evaluacionNivel.apto").value(false))
                // Y dice exactamente qué dos escalas no dan, no «nivel insuficiente».
                // La ruta 5000 pide roca UIAA-F002 y compromiso C002; el techo de un
                // Principiante es UIAA-F001 y C001. Las otras cinco sí le dan, y por
                // eso no aparecen: los hallazgos son lo que impide, no un informe.
                .andExpect(jsonPath("$.data.evaluacionNivel.hallazgos", hasSize(2)))
                .andExpect(jsonPath("$.data.evaluacionNivel.hallazgos[*].escala",
                        containsInAnyOrder("Roca", "Compromiso")))
                .andExpect(jsonPath("$.data.evaluacionNivel.hallazgos[*].tipo",
                        everyItem(is("EXCEDE"))))
                // con los dos valores, que es lo que hace falta para decidir
                .andExpect(jsonPath("$.data.evaluacionNivel.hallazgos[*].exigeRuta",
                        everyItem(notNullValue())))
                .andExpect(jsonPath("$.data.evaluacionNivel.hallazgos[*].permiteNivel",
                        everyItem(notNullValue())));
    }

    /**
     * El otro lado: cuando el nivel alcanza la ruta, se entra sin trámite.
     *
     * <p>Sin este test, «todo queda pendiente» pasaría por bueno.
     */
    @Test
    @DisplayName("POST /inscripciones — nivel suficiente para la ruta → INSCRITO directo")
    void inscribir_nivelAlcanzaLaRuta_entraDirecto() throws Exception {
        // El Directivo es Expert (SO006): su matriz cubre la ruta 5000 con holgura.
        String token = obtenerToken("directivo.test");
        InscribirRequest request = new InscribirRequest(DIRECTIVO_ID);

        mockMvc.perform(post("/api/v1/salidas/" + SALIDA_PLANIFICADA + "/inscripciones")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.estadoInscripcion").value("INSCRITO"))
                .andExpect(jsonPath("$.data.evaluacionNivel.apto").value(true))
                .andExpect(jsonPath("$.data.evaluacionNivel.hallazgos").isEmpty());
    }

    /**
     * Nadie entra en una salida sin haber aceptado la política, lo inscriba
     * quien lo inscriba.
     *
     * <p>Antes el perfil solo se comprobaba cuando el socio se inscribía a sí
     * mismo: un Directivo, Secretaria o Admin podía apuntar a un socio que no
     * había aceptado los documentos legales obligatorios. Se le borran las
     * aceptaciones al socio de prueba y lo intenta el Directivo.
     */
    @Test
    @DisplayName("POST /inscripciones — Directivo inscribe a socio sin la política aceptada → 403")
    void inscribir_directivoInscribeASocioSinPolitica_returns403() throws Exception {
        jdbc.update("DELETE FROM legal_document_acceptances WHERE socio_id = ?", SOCIO_ID);
        String token = obtenerToken("directivo.test");

        mockMvc.perform(post("/api/v1/salidas/" + SALIDA_PLANIFICADA + "/inscripciones")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new InscribirRequest(SOCIO_ID))))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.message", containsString("Perfil incompleto")));
    }

    /**
     * El contrapunto del anterior: con la política aceptada, el Directivo sí
     * puede inscribirlo. Sin este test, el 403 de arriba podría venir de
     * cualquier otra cosa.
     */
    @Test
    @DisplayName("POST /inscripciones — Directivo inscribe a socio con perfil completo → 201")
    void inscribir_directivoInscribeASocioConPerfilCompleto_returns201() throws Exception {
        String token = obtenerToken("directivo.test");

        mockMvc.perform(post("/api/v1/salidas/" + SALIDA_PLANIFICADA + "/inscripciones")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new InscribirRequest(SOCIO_ID))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.socioId").value(SOCIO_ID.toString()));
    }

    // ── FR-029: el formato decide si una salida sin ruta comprueba el nivel ──

    /** Crea una salida PLANIFICADA con la ruta y el formato dados (los dos pueden ser null). */
    private UUID crearSalida(Integer rutaId, String formatoId) {
        UUID id = UUID.randomUUID();
        jdbc.update("INSERT INTO salida (id, nombre, fecha_inicio, hora_encuentro_club, fecha_fin, "
                        + "ruta_id, publico_objetivo_id, formato_salida_id, "
                        + "capacidad_maxima, estado, creado_por_id, created_at, updated_at) "
                        + "VALUES (?, 'Salida FR-029', '2027-03-01', '19:00:00', '2027-03-01', "
                        + "?, 'PO001', ?, 20, 'PLANIFICADA', ?, NOW(), NOW())",
                id, rutaId, formatoId, ADMIN_ID);
        return id;
    }

    /** El socio de prueba (Principiante, perfil completo) se inscribe a sí mismo. */
    private org.springframework.test.web.servlet.ResultActions socioSeInscribeEn(UUID salidaId) throws Exception {
        return mockMvc.perform(post("/api/v1/salidas/" + salidaId + "/inscripciones")
                .header("Authorization", "Bearer " + obtenerToken("socio.test"))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(new InscribirRequest(SOCIO_ID))));
    }

    @Test
    @DisplayName("FR-029 — cena sin ruta (Evento social) → INSCRITO, sin firmas")
    void inscribir_sinRuta_eventoSocial_entraDirecto() throws Exception {
        socioSeInscribeEn(crearSalida(null, "FS003"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.estadoInscripcion").value("INSCRITO"))
                .andExpect(jsonPath("$.data.evaluacionNivel.apto").value(true))
                .andExpect(jsonPath("$.data.evaluacionNivel.hallazgos").isEmpty());
    }

    @Test
    @DisplayName("FR-029 — entrenamiento sin ruta → PENDIENTE_APROBACION")
    void inscribir_sinRuta_entrenamiento_quedaPendiente() throws Exception {
        socioSeInscribeEn(crearSalida(null, "FS004"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.estadoInscripcion").value("PENDIENTE_APROBACION"))
                .andExpect(jsonPath("$.data.evaluacionNivel.hallazgos[0].tipo").value("SIN_COMPROBAR"));
    }

    @Test
    @DisplayName("FR-029 — sin ruta y sin formato → PENDIENTE_APROBACION")
    void inscribir_sinRuta_sinFormato_quedaPendiente() throws Exception {
        socioSeInscribeEn(crearSalida(null, null))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.estadoInscripcion").value("PENDIENTE_APROBACION"));
    }

    /**
     * Con ruta manda la ruta, aunque el formato diga «Evento social». Si no, bastaría
     * cambiar el formato para saltarse la comprobación de una salida de montaña.
     */
    @Test
    @DisplayName("FR-029 — con ruta y formato Evento social → manda la ruta, PENDIENTE_APROBACION")
    void inscribir_conRuta_eventoSocial_mandaLaRuta() throws Exception {
        // La ruta 5000 excede lo que permite un Principiante (ver el test de arriba).
        socioSeInscribeEn(crearSalida(RUTA_ID, "FS003"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.estadoInscripcion").value("PENDIENTE_APROBACION"))
                .andExpect(jsonPath("$.data.evaluacionNivel.apto").value(false));
    }

    @Test
    @DisplayName("POST /inscripciones — Socio intenta inscribir a otro → 403")
    void inscribir_otroSocio_sinPermisos_returns403() throws Exception {
        String token = obtenerToken("socio.test");
        // Socio regular intenta inscribir a Admin (quien ya está inscrito, pero el 403 llega antes del 409)
        InscribirRequest request = new InscribirRequest(DIRECTIVO_ID);

        mockMvc.perform(post("/api/v1/salidas/" + SALIDA_PLANIFICADA + "/inscripciones")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isForbidden());
    }

    @Test
    @DisplayName("POST /inscripciones — ya inscrito → 409")
    void inscribir_yaInscrito_returns409() throws Exception {
        String token = obtenerToken("admin.test");
        // Admin ya está inscrito en SALIDA_PLANIFICADA (via SQL test data)
        InscribirRequest request = new InscribirRequest(ADMIN_ID);

        mockMvc.perform(post("/api/v1/salidas/" + SALIDA_PLANIFICADA + "/inscripciones")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isConflict());
    }

    @Test
    @DisplayName("POST /inscripciones — salida llena → 409")
    void inscribir_salidaLlena_returns409() throws Exception {
        String token = obtenerToken("socio.test");
        // SALIDA_LLENA tiene capacidad 1 y Admin ya está inscrito
        InscribirRequest request = new InscribirRequest(SOCIO_ID);

        mockMvc.perform(post("/api/v1/salidas/" + SALIDA_LLENA + "/inscripciones")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isConflict());
    }

    @Test
    @DisplayName("DELETE /inscripciones/{pid} — Socio cancela su propia inscripción → 204")
    void cancelarInscripcion_propia_returns204() throws Exception {
        // Paso 1: Socio se inscribe
        String token = obtenerToken("socio.test");
        InscribirRequest inscribirReq = new InscribirRequest(SOCIO_ID);

        MvcResult inscribirResult = mockMvc.perform(
                        post("/api/v1/salidas/" + SALIDA_PLANIFICADA + "/inscripciones")
                                .header("Authorization", "Bearer " + token)
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(objectMapper.writeValueAsString(inscribirReq)))
                .andExpect(status().isCreated())
                .andReturn();

        // Paso 2: Obtener el participanteId del response
        String body = inscribirResult.getResponse().getContentAsString();
        @SuppressWarnings("unchecked")
        Map<String, Object> data = (Map<String, Object>) objectMapper.readValue(body, Map.class).get("data");
        Long participanteId = ((Number) data.get("id")).longValue();

        // Paso 3: Cancelar
        mockMvc.perform(delete("/api/v1/salidas/" + SALIDA_PLANIFICADA + "/inscripciones/" + participanteId)
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isNoContent());
    }

    @Test
    @DisplayName("DELETE /inscripciones/{pid} — Socio cancela inscripción ajena → 403")
    void cancelarInscripcion_ajena_returns403() throws Exception {
        // Admin está inscrito en SALIDA_PLANIFICADA. Socio intenta borrar su inscripción.
        String adminToken = obtenerToken("admin.test");
        String socioToken = obtenerToken("socio.test");

        // Obtener el participanteId del Admin desde el detalle
        MvcResult detalleResult = mockMvc.perform(
                        get("/api/v1/salidas/" + SALIDA_PLANIFICADA)
                                .header("Authorization", "Bearer " + adminToken))
                .andReturn();

        String body = detalleResult.getResponse().getContentAsString();
        @SuppressWarnings("unchecked")
        Map<String, Object> data = (Map<String, Object>) objectMapper.readValue(body, Map.class).get("data");
        @SuppressWarnings("unchecked")
        java.util.List<Map<String, Object>> participantes = (java.util.List<Map<String, Object>>) data.get("participantes");
        Long adminParticipanteId = ((Number) participantes.get(0).get("id")).longValue();

        // Socio intenta cancelar la inscripción del Admin
        mockMvc.perform(delete("/api/v1/salidas/" + SALIDA_PLANIFICADA + "/inscripciones/" + adminParticipanteId)
                        .header("Authorization", "Bearer " + socioToken))
                .andExpect(status().isForbidden());
    }

    // =========================================================================
    // Estado inscripción / Jefe de salida / Dignidades
    // =========================================================================

    @Test
    @DisplayName("PATCH /inscripciones/{pid}/estado — Admin → 200")
    void cambiarEstadoInscripcion_admin_returns200() throws Exception {
        String adminToken = obtenerToken("admin.test");
        Long participanteId = obtenerAdminParticipanteId(adminToken);

        CambiarEstadoInscripcionRequest request = new CambiarEstadoInscripcionRequest(EstadoInscripcion.CONFIRMADO);

        mockMvc.perform(patch("/api/v1/salidas/" + SALIDA_PLANIFICADA + "/inscripciones/" + participanteId + "/estado")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.estadoInscripcion").value("CONFIRMADO"));
    }

    @Test
    @DisplayName("PATCH /inscripciones/{pid}/jefe — Directivo → 200")
    void designarJefeSalida_directivo_returns200() throws Exception {
        String adminToken = obtenerToken("admin.test");
        String directivoToken = obtenerToken("directivo.test");
        Long participanteId = obtenerAdminParticipanteId(adminToken);

        mockMvc.perform(patch("/api/v1/salidas/" + SALIDA_PLANIFICADA + "/inscripciones/" + participanteId + "/jefe")
                        .header("Authorization", "Bearer " + directivoToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.esJefeSalida").value(true));
    }

    @Test
    @DisplayName("POST /inscripciones/{pid}/dignidades — Directivo → 201")
    void agregarDignidad_directivo_returns201() throws Exception {
        String adminToken = obtenerToken("admin.test");
        String directivoToken = obtenerToken("directivo.test");
        Long participanteId = obtenerAdminParticipanteId(adminToken);

        // Dignidad 1 = "Jefe de Salida" (seeded en V8)
        AgregarDignidadRequest request = new AgregarDignidadRequest(1);

        mockMvc.perform(post("/api/v1/salidas/" + SALIDA_PLANIFICADA + "/inscripciones/" + participanteId + "/dignidades")
                        .header("Authorization", "Bearer " + directivoToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.dignidades[0].dignidadNombre").value("Jefe de Salida"));
    }

    @Test
    @DisplayName("POST /inscripciones/{pid}/dignidades — Socio regular → 403")
    void agregarDignidad_socioRegular_returns403() throws Exception {
        String adminToken = obtenerToken("admin.test");
        String socioToken = obtenerToken("socio.test");
        Long participanteId = obtenerAdminParticipanteId(adminToken);

        AgregarDignidadRequest request = new AgregarDignidadRequest(1);

        mockMvc.perform(post("/api/v1/salidas/" + SALIDA_PLANIFICADA + "/inscripciones/" + participanteId + "/dignidades")
                        .header("Authorization", "Bearer " + socioToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isForbidden());
    }

    @Test
    @DisplayName("DELETE /inscripciones/{pid}/dignidades/{did} — Admin → 204")
    void eliminarDignidad_admin_returns204() throws Exception {
        String adminToken = obtenerToken("admin.test");
        String directivoToken = obtenerToken("directivo.test");
        Long participanteId = obtenerAdminParticipanteId(adminToken);

        // Agregar dignidad primero
        AgregarDignidadRequest addReq = new AgregarDignidadRequest(1);
        MvcResult addResult = mockMvc.perform(
                        post("/api/v1/salidas/" + SALIDA_PLANIFICADA + "/inscripciones/" + participanteId + "/dignidades")
                                .header("Authorization", "Bearer " + directivoToken)
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(objectMapper.writeValueAsString(addReq)))
                .andExpect(status().isCreated())
                .andReturn();

        // Obtener ID de la dignidad asignada
        String body = addResult.getResponse().getContentAsString();
        @SuppressWarnings("unchecked")
        Map<String, Object> data = (Map<String, Object>) objectMapper.readValue(body, Map.class).get("data");
        @SuppressWarnings("unchecked")
        java.util.List<Map<String, Object>> dignidades = (java.util.List<Map<String, Object>>) data.get("dignidades");
        Long dignidadAsignadaId = ((Number) dignidades.get(0).get("id")).longValue();

        // Eliminar
        mockMvc.perform(delete("/api/v1/salidas/" + SALIDA_PLANIFICADA
                        + "/inscripciones/" + participanteId
                        + "/dignidades/" + dignidadAsignadaId)
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isNoContent());
    }

    // =========================================================================
    // Helpers privados
    // =========================================================================

    private Long obtenerAdminParticipanteId(String adminToken) throws Exception {
        MvcResult result = mockMvc.perform(
                        get("/api/v1/salidas/" + SALIDA_PLANIFICADA)
                                .header("Authorization", "Bearer " + adminToken))
                .andReturn();

        String body = result.getResponse().getContentAsString();
        @SuppressWarnings("unchecked")
        Map<String, Object> data = (Map<String, Object>) objectMapper.readValue(body, Map.class).get("data");
        @SuppressWarnings("unchecked")
        java.util.List<Map<String, Object>> participantes = (java.util.List<Map<String, Object>>) data.get("participantes");
        return ((Number) participantes.get(0).get("id")).longValue();
    }

    /**
     * El mínimo es «Semi-senior» (SO003) y no «Principiante», y eso lo decide la
     * matriz, no el gusto: la ruta {@code RUTA_ID} pide roca UIAA-F002 y
     * compromiso C002, por encima del techo de un principiante. Desde FR-028 el
     * mínimo tecleado no puede bajar del que exigen las dificultades de la ruta.
     */
    // ── FR-029: Reunión y Evento social no llevan ruta ──────────────────────

    private CreateSalidaRequest salidaConFormato(Integer rutaId, String tipoActividad, String formatoId) {
        return new CreateSalidaRequest("Cena del club", LocalDate.of(2027, 2, 1), LocalTime.of(20, 0),
                LocalDate.of(2027, 2, 1), null, rutaId, tipoActividad, "PO001", formatoId, null, (short) 30);
    }

    @Test
    @DisplayName("FR-029 — los formatos dicen si llevan ruta: Reunión y Evento social no")
    void lookups_formatosDicenSiLlevanRuta() throws Exception {
        mockMvc.perform(get("/api/v1/salidas/lookups")
                        .header("Authorization", "Bearer " + obtenerToken("admin.test")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.formatosSalida[?(@.id=='FS001')].llevaRuta").value(true))
                .andExpect(jsonPath("$.data.formatosSalida[?(@.id=='FS002')].llevaRuta").value(false))
                .andExpect(jsonPath("$.data.formatosSalida[?(@.id=='FS003')].llevaRuta").value(false))
                .andExpect(jsonPath("$.data.formatosSalida[?(@.id=='FS005')].llevaRuta").value(true));
    }

    @Test
    @DisplayName("FR-029 — Evento social sin ruta → 201, y la categoría que llegue se descarta")
    void crear_eventoSocialSinRuta_returns201SinCategoria() throws Exception {
        mockMvc.perform(post("/api/v1/salidas")
                        .header("Authorization", "Bearer " + obtenerToken("directivo.test"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(salidaConFormato(null, "ALPINISMO", "FS003"))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.rutaId").doesNotExist())
                .andExpect(jsonPath("$.data.tipoActividad").doesNotExist());
    }

    /** La API es la frontera: una ruta colada en una reunión volvería a pedir las dos firmas. */
    @Test
    @DisplayName("FR-029 — Reunión con ruta → 400")
    void crear_reunionConRuta_returns400() throws Exception {
        mockMvc.perform(post("/api/v1/salidas")
                        .header("Authorization", "Bearer " + obtenerToken("directivo.test"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(salidaConFormato(RUTA_ID, "ALPINISMO", "FS002"))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message", containsString("no lleva ruta")));
    }

    @Test
    @DisplayName("FR-029 — editar una salida a Evento social sin quitar la ruta → 400")
    void actualizar_aEventoSocialConRuta_returns400() throws Exception {
        mockMvc.perform(put("/api/v1/salidas/" + SALIDA_PLANIFICADA)
                        .header("Authorization", "Bearer " + obtenerToken("admin.test"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(salidaConFormato(RUTA_ID, "ALPINISMO", "FS003"))))
                .andExpect(status().isBadRequest());
    }

    // ── FR-029: reuniones y eventos sociales se cancelan hasta el último momento ──

    /** Salida que empieza MAÑANA (dentro de las 48 h) con el socio ya INSCRITO; devuelve el participanteId. */
    private long socioInscritoEnSalidaDeManana(UUID salidaId, String formatoId) {
        LocalDate manana = LocalDate.now().plusDays(1);
        jdbc.update("INSERT INTO salida (id, nombre, fecha_inicio, hora_encuentro_club, fecha_fin, "
                        + "publico_objetivo_id, formato_salida_id, estado, creado_por_id, created_at, updated_at) "
                        + "VALUES (?, 'Mañana', ?, '19:00:00', ?, 'PO001', ?, 'PLANIFICADA', ?, NOW(), NOW())",
                salidaId, manana, manana, formatoId, ADMIN_ID);
        return jdbc.queryForObject("INSERT INTO salida_participantes "
                        + "(salida_id, socio_id, estado_inscripcion, created_at, updated_at) "
                        + "VALUES (?, ?, 'INSCRITO', NOW(), NOW()) RETURNING id",
                Long.class, salidaId, SOCIO_ID);
    }

    @Test
    @DisplayName("FR-029 — Reunión mañana: se puede cancelar dentro de las 48 h → 204")
    void cancelar_reunionDentroDe48h_returns204() throws Exception {
        UUID salidaId = UUID.randomUUID();
        long participanteId = socioInscritoEnSalidaDeManana(salidaId, "FS002");
        String token = obtenerToken("socio.test");

        // La respuesta lo dice, para que la web y el móvil no repitan la regla.
        mockMvc.perform(get("/api/v1/salidas/" + salidaId).header("Authorization", "Bearer " + token))
                .andExpect(jsonPath("$.data.aplicaPlazoCancelacion").value(false));

        mockMvc.perform(delete("/api/v1/salidas/" + salidaId + "/inscripciones/" + participanteId)
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isNoContent());
    }

    /** El otro lado: una salida de campo mañana sigue sin poder cancelarse. */
    @Test
    @DisplayName("FR-029 — Salida de campo mañana: dentro de las 48 h no se cancela → 400")
    void cancelar_salidaDeCampoDentroDe48h_returns400() throws Exception {
        UUID salidaId = UUID.randomUUID();
        long participanteId = socioInscritoEnSalidaDeManana(salidaId, "FS001");
        String token = obtenerToken("socio.test");

        mockMvc.perform(get("/api/v1/salidas/" + salidaId).header("Authorization", "Bearer " + token))
                .andExpect(jsonPath("$.data.aplicaPlazoCancelacion").value(true));

        mockMvc.perform(delete("/api/v1/salidas/" + salidaId + "/inscripciones/" + participanteId)
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message", containsString("48 horas")));
    }

    private CreateSalidaRequest nuevaSalidaRequest(String nombre) {
        return nuevaSalidaRequest(nombre, "SO003");
    }

    private CreateSalidaRequest nuevaSalidaRequest(String nombre, String nivelMinimoId) {
        return new CreateSalidaRequest(
                nombre,
                LocalDate.of(2026, 9, 1),
                LocalTime.of(5, 0),
                LocalDate.of(2026, 9, 3),
                null,
                RUTA_ID,
                "ALPINISMO",
                "PO001",
                "FS001",
                nivelMinimoId,
                (short) 20
        );
    }
}
