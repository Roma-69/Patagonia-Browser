/// La barra de direcciones recuerda los sitios que ya visitaste: escribís "you" y
/// completa "youtube.com" (lo agregado queda marcado; si seguís escribiendo, se reemplaza).
/// Usa solo el historial guardado en el celu, nada sale a internet.
/// Igual que la PC (ui/modules/autocompletar.js); las pruebas usan los mismos casos.
class SitioRecordado {
  const SitioRecordado(this.clave, this.url);

  final String clave;
  final String url;
}

class Completado {
  const Completado(this.texto, this.url);

  final String texto;
  final String url;
}

class AutocompletarDireccion {
  static const maximoSitios = 300;

  /// De las direcciones del historial (lo más nuevo primero) arma los sitios,
  /// el más visitado primero.
  static List<SitioRecordado> sitiosDe(Iterable<String> direcciones) {
    final visitas = <String, int>{};
    final orden = <String, int>{};
    final urls = <String, String>{};
    var i = 0;
    for (final direccion in direcciones) {
      final posicion = i++;
      final uri = Uri.tryParse(direccion);
      if (uri == null ||
          !(uri.scheme == 'http' || uri.scheme == 'https') ||
          uri.userInfo.isNotEmpty ||
          uri.host.isEmpty) {
        continue;
      }
      final anfitrion =
          uri.host.toLowerCase() + (uri.hasPort ? ':${uri.port}' : '');
      final clave = anfitrion.startsWith('www.')
          ? anfitrion.substring(4)
          : anfitrion;
      if (visitas.containsKey(clave)) {
        visitas[clave] = visitas[clave]! + 1;
        continue;
      }
      visitas[clave] = 1;
      orden[clave] = posicion;
      urls[clave] = '${uri.scheme}://$anfitrion/';
    }
    final claves = visitas.keys.toList()
      ..sort((a, b) {
        final porVisitas = visitas[b]!.compareTo(visitas[a]!);
        return porVisitas != 0 ? porVisitas : orden[a]!.compareTo(orden[b]!);
      });
    return [
      for (final clave in claves.take(maximoSitios))
        SitioRecordado(clave, urls[clave]!),
    ];
  }

  /// La dirección completa, o null si no hay nada que completar. Solo completa el
  /// nombre del sitio: si escribiste espacios, una barra o "://", es otra cosa.
  static Completado? completar(String texto, List<SitioRecordado> sitios) {
    if (texto.isEmpty ||
        RegExp(r'[\s/\\?#@]').hasMatch(texto) ||
        texto.contains('://')) {
      return null;
    }
    final buscado = texto.toLowerCase();
    final conWww = buscado.startsWith('www.');
    for (final sitio in sitios) {
      final candidato = conWww ? 'www.${sitio.clave}' : sitio.clave;
      if (candidato.length > buscado.length && candidato.startsWith(buscado)) {
        return Completado(
          texto + candidato.substring(buscado.length),
          sitio.url,
        );
      }
    }
    return null;
  }
}
