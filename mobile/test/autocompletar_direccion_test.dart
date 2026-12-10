import 'package:flutter_test/flutter_test.dart';
import 'package:patagonia_browser/src/autocompletar_direccion.dart';

// Mismos casos que tests/autocompletar.test.cjs (PC y celu iguales).
const historial = [
  'https://www.youtube.com/watch?v=1',
  'https://yahoo.com/',
  'https://www.youtube.com/',
  'http://192.168.0.1/admin',
  'https://user:clave@secreto.com/',
  'file:///C:/privado.txt',
  'no es una url',
];

void main() {
  test('la barra recuerda los sitios visitados, el más visitado primero', () {
    final sitios = AutocompletarDireccion.sitiosDe(historial);
    expect(sitios.map((s) => s.clave), [
      'youtube.com',
      'yahoo.com',
      '192.168.0.1',
    ]);
    Completado? c(String t) => AutocompletarDireccion.completar(t, sitios);
    expect(
      [c('y')!.texto, c('y')!.url],
      ['youtube.com', 'https://www.youtube.com/'],
    );
    expect([c('ya')!.texto, c('ya')!.url], ['yahoo.com', 'https://yahoo.com/']);
    expect(c('You')!.texto, 'Youtube.com');
    expect(c('www.you')!.texto, 'www.youtube.com');
    // Un sitio que solo anda con http sigue abriendo con http.
    expect(
      [c('192')!.texto, c('192')!.url],
      ['192.168.0.1', 'http://192.168.0.1/'],
    );
  });

  test(
    'no completa búsquedas, direcciones con ruta ni lo que ya está completo',
    () {
      final sitios = AutocompletarDireccion.sitiosDe(historial);
      for (final texto in [
        '',
        'you tube',
        'youtube.com',
        'youtube.com/',
        'https://you',
        'z',
        'secreto',
      ]) {
        expect(
          AutocompletarDireccion.completar(texto, sitios),
          isNull,
          reason: texto,
        );
      }
      expect(AutocompletarDireccion.sitiosDe(const []), isEmpty);
    },
  );
}
