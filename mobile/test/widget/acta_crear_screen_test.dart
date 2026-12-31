import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:mocktail/mocktail.dart';
import 'package:sadday_app/core/widgets/app_button.dart';
import 'package:sadday_app/features/actas/data/actas_repository.dart';
import 'package:sadday_app/features/actas/domain/models/acta_model.dart';
import 'package:sadday_app/features/actas/presentation/providers/actas_provider.dart';
import 'package:sadday_app/features/actas/presentation/screens/acta_crear_screen.dart';

class _MockRepo extends Mock implements ActasRepository {}

final _acta = ActaDetalle.fromJson({
  'id': 'a1',
  'tipoActa': 'SOCIOS',
  'fecha': '2026-05-15',
  'hora': '18:45:00',
  'lugar': 'Sede',
});

void main() {
  late _MockRepo repo;

  setUpAll(() async {
    await initializeDateFormatting('es');
    registerFallbackValue(_acta);
    registerFallbackValue(CreateActaRequest(tipo: 'SOCIOS', hora: '20:00'));
  });

  setUp(() => repo = _MockRepo());

  Future<void> abrir(WidgetTester tester,
      {required String tipo, String? id}) async {
    // Alta, para que quepa el formulario entero: ListView no monta lo que no se ve.
    tester.view.physicalSize = const Size(1000, 2400);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(ProviderScope(
      overrides: [actasRepositoryProvider.overrideWithValue(repo)],
      child: MaterialApp(
        locale: const Locale('es'),
        supportedLocales: const [Locale('es')],
        localizationsDelegates: GlobalMaterialLocalizations.delegates,
        home: ActaCrearScreen(tipo: tipo, existingId: id, onSaved: () {}),
      ),
    ));
    await tester.pumpAndSettle();
  }

  Finder campoHora(String etiqueta) => find.ancestor(
      of: find.text(etiqueta), matching: find.byType(InputDecorator));

  void esperaHora(String etiqueta, String hora) => expect(
      find.descendant(of: campoHora(etiqueta), matching: find.text(hora)),
      findsOneWidget);

  testWidgets('un acta de socios nueva propone las 20:00', (tester) async {
    await abrir(tester, tipo: 'SOCIOS');
    esperaHora('Hora *', '20:00');
  });

  testWidgets('un acta de directiva nueva propone las 19:00', (tester) async {
    await abrir(tester, tipo: 'DIRECTIVA');
    esperaHora('Hora inicio *', '19:00');
  });

  testWidgets('al crear se envía la hora que muestra el formulario',
      (tester) async {
    when(() => repo.createActa(any())).thenAnswer((_) async {});
    await abrir(tester, tipo: 'DIRECTIVA');

    await tester.tap(find.widgetWithText(AppButton, 'Crear acta'));
    await tester.pump();

    final req = verify(() => repo.createActa(captureAny())).captured.single
        as CreateActaRequest;
    expect(req.toJson()['hora'], '19:00');
  });

  testWidgets('la hora elegida en el selector queda en el formulario',
      (tester) async {
    await abrir(tester, tipo: 'SOCIOS');
    await tester.tap(find.text('20:00'));
    await tester.pumpAndSettle();
    await tester.tap(find.byIcon(Icons.keyboard_outlined));
    await tester.pumpAndSettle();
    final campos = find.descendant(
        of: find.byType(Dialog), matching: find.byType(TextField));
    await tester.enterText(campos.at(0), '07');
    await tester.enterText(campos.at(1), '05');
    await tester.tap(find.descendant(
        of: find.byType(Dialog), matching: find.byType(TextButton)).last);
    await tester.pumpAndSettle();
    esperaHora('Hora *', '07:05');
  });

  testWidgets('al editar muestra la hora guardada y envía el texto vaciado',
      (tester) async {
    when(() => repo.getActaDetail('a1')).thenAnswer((_) async => _acta);
    when(() => repo.updateActa(any(), any())).thenAnswer((_) async {});
    await abrir(tester, tipo: 'SOCIOS', id: 'a1');
    esperaHora('Hora *', '18:45');

    await tester.enterText(find.widgetWithText(TextField, 'Sede'), '');
    await tester.tap(find.widgetWithText(AppButton, 'Guardar cambios'));
    await tester.pump();

    final args =
        verify(() => repo.updateActa(captureAny(), captureAny())).captured;
    expect((args[1] as CreateActaRequest).toUpdateJson(args[0] as ActaDetalle), {
      'tipoActa': 'SOCIOS',
      'fecha': '2026-05-15',
      'hora': '18:45',
      'lugar': '',
    });
  });

  testWidgets('si el acta no carga, no se puede guardar', (tester) async {
    when(() => repo.getActaDetail('a1')).thenAnswer((_) async => throw Exception('sin red'));
    await abrir(tester, tipo: 'SOCIOS', id: 'a1');
    final boton = tester.widget<AppButton>(
        find.widgetWithText(AppButton, 'Guardar cambios'));
    expect(boton.onPressed, isNull);
  });
}
