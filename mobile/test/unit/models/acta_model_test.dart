import 'package:flutter_test/flutter_test.dart';
import 'package:sadday_app/features/actas/domain/models/acta_model.dart';

final _original = ActaDetalle.fromJson({
  'id': 'a1',
  'tipoActa': 'SOCIOS',
  'numeroReunion': 21,
  'fecha': '2026-05-15',
  'hora': '18:45:00',
  'lugar': 'Sede',
  'acuerdos': 'Comprar cuerdas ',
  'varios': 'Ninguno',
});

CreateActaRequest _edicion({
  String numero = '21',
  String hora = '18:45',
  String lugar = 'Sede',
  String acuerdos = 'Comprar cuerdas ',
  String varios = 'Ninguno',
  String observaciones = '',
}) =>
    CreateActaRequest(
      tipo: 'SOCIOS',
      numero: numero,
      fecha: DateTime(2026, 5, 15),
      hora: hora,
      lugar: lugar,
      acuerdos: acuerdos,
      varios: varios,
      observaciones: observaciones,
    );

void main() {
  test('la hora por defecto es la de la web', () {
    expect(horaPorDefecto('SOCIOS'), '20:00');
    expect(horaPorDefecto('DIRECTIVA'), '19:00');
  });

  group('ActaDetalle.fromJson', () {
    test('lee la hora sin los segundos', () {
      expect(_original.hora, '18:45');
      expect(ActaDetalle.fromJson({'id': 'a', 'hora': '18:45'}).hora, '18:45');
      expect(ActaDetalle.fromJson({'id': 'a'}).hora, isNull);
    });
  });

  group('crear', () {
    test('incluye la hora y omite los textos vacíos', () {
      final json = CreateActaRequest(
        tipo: 'DIRECTIVA',
        numero: '',
        fecha: DateTime(2026, 5, 15),
        hora: '19:00',
        lugar: '  ',
        acuerdos: ' Uno ',
      ).toJson();

      expect(json, {
        'tipoActa': 'DIRECTIVA',
        'fecha': '2026-05-15',
        'hora': '19:00',
        'acuerdos': 'Uno',
      });
    });
  });

  group('editar', () {
    const obligatorios = {
      'tipoActa': 'SOCIOS',
      'fecha': '2026-05-15',
      'hora': '18:45',
    };

    test('sin cambios solo van los campos obligatorios', () {
      expect(_edicion().toUpdateJson(_original), obligatorios);
    });

    test('un texto vaciado se envía como cadena vacía', () {
      expect(_edicion(acuerdos: '', varios: '   ').toUpdateJson(_original),
          {...obligatorios, 'acuerdos': '', 'varios': ''});
    });

    test('un texto cambiado o nuevo se envía; la hora nueva también', () {
      expect(
        _edicion(hora: '21:05', lugar: 'Refugio', observaciones: 'Nueva')
            .toUpdateJson(_original),
        {
          ...obligatorios,
          'hora': '21:05',
          'lugar': 'Refugio',
          'observaciones': 'Nueva',
        },
      );
    });

    test('el número se envía si cambia, pero nunca vacío', () {
      expect(_edicion(numero: '22').toUpdateJson(_original),
          {...obligatorios, 'numeroReunion': '22'});
      expect(_edicion(numero: '').toUpdateJson(_original), obligatorios);
    });
  });
}
