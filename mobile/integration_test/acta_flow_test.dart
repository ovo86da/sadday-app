import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:integration_test/integration_test.dart';
import 'package:sadday_app/core/widgets/app_button.dart';
import 'package:sadday_app/main_dev.dart' as app;

/// Crea y edita un acta contra un backend local de verdad (perfil `local`).
///
///   flutter test integration_test/acta_flow_test.dart -d `dispositivo`
///
/// La API es la de `API_BASE_URL` en `.env.dev`. Desde el simulador de iOS el
/// anfitrión es `localhost`; desde el emulador de Android, `10.0.2.2`.
void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();

  /// `pumpAndSettle` no sirve mientras gira un indicador de carga.
  Future<void> espera(WidgetTester tester, Finder f) async {
    for (var i = 0; i < 100; i++) {
      await tester.pump(const Duration(milliseconds: 200));
      if (f.evaluate().isNotEmpty) {
        await tester.pump(const Duration(milliseconds: 500));
        return;
      }
    }
    final textos = find
        .byType(Text)
        .evaluate()
        .map((e) => (e.widget as Text).data)
        .join(' | ');
    fail('No apareció $f. En pantalla: $textos');
  }

  Future<void> toca(WidgetTester tester, Finder f) async {
    await espera(tester, f);
    // El teclado del dispositivo puede estar tapándolo.
    await tester.ensureVisible(f.first);
    await tester.pump(const Duration(milliseconds: 500));
    await tester.tap(f.first);
    await tester.pump(const Duration(milliseconds: 500));
  }

  Future<void> baja(WidgetTester tester, Finder f) async {
    await tester.scrollUntilVisible(f, 200,
        scrollable: find
            .descendant(
                of: find.byType(ListView).last,
                matching: find.byType(Scrollable))
            .first);
    await tester.pump(const Duration(milliseconds: 300));
  }

  Finder campo(String etiqueta) => find.widgetWithText(TextField, etiqueta);

  Finder aceptar() => find
      .descendant(of: find.byType(Dialog), matching: find.byType(TextButton))
      .last;

  Future<void> ponHora(
      WidgetTester tester, String actual, String hh, String mm) async {
    await toca(tester, find.text(actual));
    await toca(tester, find.byIcon(Icons.keyboard_outlined));
    final campos = find.descendant(
        of: find.byType(Dialog), matching: find.byType(TextField));
    await tester.enterText(campos.at(0), hh);
    await tester.enterText(campos.at(1), mm);
    await tester.tap(aceptar());
    await espera(tester, find.text('$hh:$mm'));
  }

  testWidgets('crear un acta, editarla y vaciar un texto', (tester) async {
    // Único por ejecución, para encontrar el acta en la lista.
    final numero =
        '${DateTime.now().millisecondsSinceEpoch ~/ 1000 % 1000000000}';
    final titulo = find.textContaining(numero);

    app.main();
    await espera(tester, find.text('Usuario'));
    await tester.enterText(find.byType(TextField).at(0), 'admin');
    await tester.enterText(find.byType(TextField).at(1), 'Admin123!');
    await toca(tester, find.widgetWithText(AppButton, 'Iniciar sesión'));

    await toca(tester, find.text('Más'));
    await toca(tester, find.text('Actas'));
    await toca(tester, find.byType(FloatingActionButton));
    await toca(tester, find.text('Nueva acta'));

    // Crear
    await espera(tester, find.text('Hora *'));
    expect(find.text('20:00'), findsOneWidget);
    await tester.enterText(campo('Número de reunión'), numero);
    await toca(tester, find.text('Seleccionar fecha'));
    await toca(tester, aceptar());
    await ponHora(tester, '20:00', '18', '45');
    await tester.enterText(campo('Lugar'), 'Sede E2E');
    await baja(tester, campo('Acuerdos'));
    await tester.enterText(campo('Acuerdos'), 'Acuerdo E2E');
    await baja(tester, find.widgetWithText(AppButton, 'Crear acta'));
    await toca(tester, find.widgetWithText(AppButton, 'Crear acta'));

    // Editar: sale la hora guardada; se cambia y se vacían los acuerdos
    await toca(tester, titulo);
    await espera(tester, find.text('Acuerdo E2E'));
    await baja(tester, find.widgetWithText(AppButton, 'Editar acta'));
    await toca(tester, find.widgetWithText(AppButton, 'Editar acta'));
    await espera(tester, find.text('18:45'));
    await ponHora(tester, '18:45', '21', '05');
    await baja(tester, campo('Acuerdos'));
    await tester.enterText(campo('Acuerdos'), '');
    await baja(tester, find.widgetWithText(AppButton, 'Guardar cambios'));
    await toca(tester, find.widgetWithText(AppButton, 'Guardar cambios'));

    // El detalle se vuelve a pedir a la API: los acuerdos ya no están y el
    // lugar, que no se tocó, sigue.
    await espera(tester, find.text('Sede E2E'));
    for (var i = 0; i < 50 && find.text('Acuerdo E2E').evaluate().isNotEmpty; i++) {
      await tester.pump(const Duration(milliseconds: 200));
    }
    expect(find.text('Acuerdo E2E'), findsNothing);
    await baja(tester, find.widgetWithText(AppButton, 'Editar acta'));
    await toca(tester, find.widgetWithText(AppButton, 'Editar acta'));
    await espera(tester, find.text('21:05'));
  });
}
