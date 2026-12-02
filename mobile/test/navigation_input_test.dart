import 'package:flutter_test/flutter_test.dart';
import 'package:patagonia_browser/src/navigation_input.dart';

void main() {
  group('NavigationInput', () {
    test('conserva query y fragmento de un dominio sin esquema', () {
      expect(
        NavigationInput.resolve('example.com?q=patagonia#resultado').toString(),
        'https://example.com?q=patagonia#resultado',
      );
    });

    test('usa HTTP para redes privadas 172 y direcciones IPv6 locales', () {
      expect(NavigationInput.resolve('172.20.0.1:8080').scheme, 'http');
      expect(NavigationInput.resolve('[::1]:8080').scheme, 'http');
      expect(NavigationInput.resolve('172.32.0.1').scheme, 'https');
    });

    test(
      'no convierte protocolos ejecutables ni credenciales en navegación',
      () {
        for (final input in [
          'javascript:alert(1)',
          'file:///sdcard/data',
          'https://user:secret@example.com',
          '999.1.1.1',
        ]) {
          expect(NavigationInput.resolve(input).host, 'search.brave.com');
        }
      },
    );

    test('conserva direcciones HTTPS completas', () {
      expect(
        NavigationInput.resolve('https://example.com/path?q=1').toString(),
        'https://example.com/path?q=1',
      );
    });

    test('agrega HTTPS a un dominio', () {
      expect(
        NavigationInput.resolve('example.com/noticias').toString(),
        'https://example.com/noticias',
      );
    });

    test('usa HTTP local para desarrollo', () {
      expect(
        NavigationInput.resolve('localhost:8080').toString(),
        'http://localhost:8080',
      );
    });

    test('convierte texto en una búsqueda de Brave Search', () {
      final uri = NavigationInput.resolve('clima en Bariloche');
      expect(uri.host, 'search.brave.com');
      expect(uri.path, '/search');
      expect(uri.queryParameters['q'], 'clima en Bariloche');
    });

    test('versiones y números con punto se buscan, no se abren', () {
      for (final input in ['v1.4.2', '3.14', '1.2.3', 'archivo.2']) {
        final uri = NavigationInput.resolve(input);
        expect(uri.host, 'search.brave.com', reason: input);
        expect(uri.queryParameters['q'], input);
      }
      expect(NavigationInput.resolve('192.168.0.1').toString(), 'http://192.168.0.1');
      expect(NavigationInput.resolve('patagonia.com.ar').host, 'patagonia.com.ar');
      expect(NavigationInput.resolve('xn--and-6ma2c.ar').host, 'xn--and-6ma2c.ar');
    });

    test('DuckDuckGo queda como buscador de respaldo', () {
      final uri = NavigationInput.resolve(
        'clima en Bariloche',
        engine: SearchEngine.duckduckgo,
      );
      expect(uri.host, 'duckduckgo.com');
      expect(uri.path, '/');
      expect(uri.queryParameters['q'], 'clima en Bariloche');
      expect(
        NavigationInput.resolve('', engine: SearchEngine.duckduckgo).host,
        'duckduckgo.com',
      );
    });

    test('sin texto abre la portada del buscador, no Google', () {
      expect(NavigationInput.resolve('').toString(), 'https://search.brave.com/');
    });

    test('un buscador desconocido vuelve a Brave', () {
      expect(SearchEngine.fromId('google'), SearchEngine.brave);
      expect(SearchEngine.fromId(null), SearchEngine.brave);
      expect(SearchEngine.fromId('duckduckgo'), SearchEngine.duckduckgo);
    });
  });
}
