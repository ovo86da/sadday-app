package com.sadday.app.mountains.repository;

import com.sadday.app.mountains.entity.AccesoRutaPorNivel;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface AccesoRutaPorNivelRepository extends JpaRepository<AccesoRutaPorNivel, Short> {
    /*
     * Las escalas se cargan en la misma consulta, sin proxies perezosos.
     *
     * Con Hibernate 7.4.18 (Spring Boot 4.1.4), inicializar el proxy de una
     * escala desde aquí lanzó de forma intermitente un ClassCastException
     * («ClasificacionSocio incompatible with EscalaAlpinaIfas») y el cambio de
     * umbral respondía 500. Con 7.4.5 no pasaba. Sin proxies no hay nada que
     * inicializar. Son nueve catálogos de una fila cada uno: no cuesta nada.
     */
    @EntityGraph(attributePaths = {"nivelSocio", "maxIfas", "maxRoca", "maxHielo", "maxCompromiso", "maxYosemite", "maxSaddayTecnico", "maxSaddayFisico", "maxSenderismo", "maxCiclismo"})
    Optional<AccesoRutaPorNivel> findByNivelSocioId(String nivelSocioId);
    @EntityGraph(attributePaths = {"nivelSocio", "maxIfas", "maxRoca", "maxHielo", "maxCompromiso", "maxYosemite", "maxSaddayTecnico", "maxSaddayFisico", "maxSenderismo", "maxCiclismo"})
    List<AccesoRutaPorNivel> findAllByOrderByNivelSocioNivelAsc();
}
