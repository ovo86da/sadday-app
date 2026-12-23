package com.sadday.app.salidas.entity;

import jakarta.persistence.*;
import lombok.*;

@Entity
@Table(name = "formato_salida")
@Getter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class FormatoSalida {

    @Id
    @Column(length = 10)
    private String id;

    @Column(nullable = false, length = 60)
    private String nombre;

    @Column(nullable = false)
    private Short orden;

    /**
     * Solo cuenta si la salida no tiene ruta: si es false, la inscripción no
     * espera las dos firmas por nivel (reunión, evento social, paseo). Con ruta
     * manda la ruta, sea cual sea el formato. Ver FR-029.
     */
    @Column(name = "exige_comprobar_nivel", nullable = false)
    @Builder.Default
    private boolean exigeComprobarNivel = true;

    /**
     * Si es false, la salida no tiene categoría ni ruta: una reunión o un evento
     * social no van a ningún monte. El servidor rechaza una ruta para estos
     * formatos. Ver FR-029.
     */
    @Column(name = "lleva_ruta", nullable = false)
    @Builder.Default
    private boolean llevaRuta = true;
}
