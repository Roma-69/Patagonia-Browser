import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:patagonia_browser/src/accesos_rapidos.dart';
import 'package:shared_preferences/shared_preferences.dart';

final _png = Uint8List.fromList([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);

void main() {
  tearDown(() => IconosDeSitios.debugDescargar = null);

  test('crear: nombre opcional y solo direcciones web', () {
    final a = AccesoRapido.crear('', 'www.youtube.com')!;
    expect(a.nombre, 'YouTube');
    expect(AccesoRapido.crear(null, 'web.whatsapp.com')!.nombre, 'WhatsApp');
    expect(a.url, 'https://www.youtube.com/');
    expect(AccesoRapido.crear(' Mi clima ', 'https://windguru.cz/123')!.nombre, 'Mi clima');
    expect(AccesoRapido.crear('x', 'javascript:alert(1)'), isNull);
    // Texto para buscar no es un acceso (antes quedaba uno al buscador).
    for (final texto in ['clima Sarmiento', 'v1.4.2', '3.14', 'hola']) {
      expect(AccesoRapido.crear(null, texto), isNull, reason: texto);
    }
    expect(AccesoRapido.crear(null, 'localhost:3000'), isNotNull);
    expect(AccesoRapido.crear('x', 'https://user:clave@sitio.com'), isNull);
    expect(AccesoRapido.crear('x', 'hola mundo'), isNull);
    expect(AccesoRapido.crear('x', 'file:///sdcard/a.png'), isNull);
  });

  test('elige el ícono más grande, sin SVG, y deja /favicon.ico al final', () {
    const html = '''<link rel="icon" href="/chico.png" sizes="16x16">
      <link rel="apple-touch-icon" href="https://cdn.example/grande.png">
      <link rel="icon" type="image/svg+xml" href="logo.svg">
      <link rel="icon" href="javascript:alert(1)">''';
    expect(
      IconosDeSitios.buscarIconosEnHtml(
        html,
        Uri.parse('https://example.com/inicio/'),
      ).map((u) => '$u'),
      [
        'https://cdn.example/grande.png',
        'https://example.com/chico.png',
        'https://example.com/favicon.ico',
      ],
    );
  });

  test('reconoce imágenes por su contenido', () {
    expect(IconosDeSitios.tipoDeImagen(_png), 'png');
    expect(IconosDeSitios.tipoDeImagen(Uint8List.fromList([0, 0, 1, 0, 1, 0, 16, 16])), 'ico');
    expect(IconosDeSitios.tipoDeImagen(Uint8List.fromList(utf8.encode('<html>no</html>'))), isNull);
  });

  test('busca el ícono en la página y lo guarda; un archivo que no es imagen no sirve', () async {
    IconosDeSitios.debugDescargar = (url) async {
      if (url.toString() == 'https://sitio.example/') {
        return (
          datos: Uint8List.fromList(utf8.encode('<link rel="icon" href="/i.png">')),
          tipo: 'text/html',
          url: url,
        );
      }
      if (url.path == '/i.png') return (datos: _png, tipo: 'image/png', url: url);
      return (datos: Uint8List.fromList(utf8.encode('<html>')), tipo: 'image/png', url: url);
    };
    expect(await IconosDeSitios.buscar('https://sitio.example/'), _png);
    expect(await IconosDeSitios.buscar('https://otro.example/'), isNull);
  });

  test('se guardan y se leen con el ícono; ocho como máximo', () async {
    SharedPreferences.setMockInitialValues({});
    final lista = [for (var i = 0; i < 10; i++) AccesoRapido.crear('S$i', 'sitio$i.example')!];
    lista[0] = lista[0].copiar(icono: _png);
    await AccesoRapido.guardar(lista);
    final leidos = await AccesoRapido.leer();
    expect(leidos, hasLength(AccesoRapido.maximo));
    expect(leidos.first.icono, _png);
    expect(leidos[1].necesitaIcono(DateTime.now().millisecondsSinceEpoch), isTrue);
    expect(leidos[1].copiar(iconoIntentado: 1000).necesitaIcono(2000), isFalse);
  });
}
