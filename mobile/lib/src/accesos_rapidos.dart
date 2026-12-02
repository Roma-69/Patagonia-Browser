import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'navigation_input.dart';

/// Accesos de la pantalla de inicio. No vienen accesos fijos: cada persona
/// agrega los suyos y Patagonia busca el ícono del sitio una sola vez, sin
/// cookies, y lo guarda en el teléfono. Igual que la PC (ui/new-tab.js y
/// src/main/iconosAccesos.js).
class AccesoRapido {
  const AccesoRapido({required this.nombre, required this.url, this.icono, this.iconoIntentado});

  final String nombre;
  final String url;

  /// Ícono guardado (PNG, JPEG, GIF, WebP o ICO). null: se muestra la inicial.
  final Uint8List? icono;

  /// Cuándo se buscó el ícono sin encontrarlo (milisegundos), para no
  /// volver a pedirlo cada vez que se abre el inicio.
  final int? iconoIntentado;

  static const int maximo = 8;
  static const String clave = 'accesos-rapidos-v1';
  static const int reintentarMs = 7 * 24 * 60 * 60 * 1000;

  /// Mismos nombres que la PC (ui/new-tab.js).
  static const Map<String, String> _nombresConocidos = {
    'youtube': 'YouTube',
    'whatsapp': 'WhatsApp',
    'github': 'GitHub',
    'linkedin': 'LinkedIn',
    'chatgpt': 'ChatGPT',
    'mercadolibre': 'Mercado Libre',
    'mercadopago': 'Mercado Pago',
    'tiktok': 'TikTok',
  };

  /// Nombre opcional: si viene vacío se usa el del sitio ("youtube.com" → "YouTube").
  static AccesoRapido? crear(String? nombre, String? direccion) {
    var texto = (direccion ?? '').trim();
    if (texto.isEmpty || texto.length > 2048 || texto.contains(RegExp(r'\s'))) return null;
    if (!RegExp(r'^[a-zA-Z][a-zA-Z0-9+.-]*://').hasMatch(texto)) texto = 'https://$texto';
    final uri = Uri.tryParse(texto);
    if (uri == null ||
        !{'http', 'https'}.contains(uri.scheme) ||
        uri.host.isEmpty ||
        // Tiene que ser un sitio: dos palabras o "v1.4.2" no son un acceso.
        !NavigationInput.looksLikeHost(uri.host) ||
        uri.userInfo.isNotEmpty) {
      return null;
    }
    final normal = uri.path.isEmpty ? uri.replace(path: '/') : uri;
    var etiqueta = (nombre ?? '').trim();
    if (etiqueta.isEmpty) {
      final sitio = uri.host
          .replaceFirst(RegExp(r'^(?:www|web|m|mobile)\.', caseSensitive: false), '')
          .split('.')
          .first;
      etiqueta =
          _nombresConocidos[sitio.toLowerCase()] ??
          (sitio.isEmpty ? uri.host : sitio[0].toUpperCase() + sitio.substring(1));
    }
    if (etiqueta.characters.length > 24) etiqueta = etiqueta.characters.take(24).toString();
    return AccesoRapido(nombre: etiqueta, url: normal.toString());
  }

  AccesoRapido copiar({Uint8List? icono, int? iconoIntentado}) => AccesoRapido(
    nombre: nombre,
    url: url,
    icono: icono ?? this.icono,
    iconoIntentado: iconoIntentado ?? this.iconoIntentado,
  );

  String get inicial {
    final letras = nombre.trim().characters;
    return letras.isEmpty ? '↗' : letras.first.toUpperCase();
  }

  /// Color fijo por sitio para la inicial (mismo cálculo que la PC).
  Color get colorLetra {
    var suma = 0;
    for (final letra in (Uri.tryParse(url)?.host ?? url).runes) {
      suma = (suma * 31 + letra) % 360;
    }
    return HSLColor.fromAHSL(1, suma.toDouble(), .45, .40).toColor();
  }

  bool necesitaIcono(int ahora) =>
      icono == null && !(iconoIntentado != null && iconoIntentado! > ahora - reintentarMs);

  Map<String, Object?> toJson() => {
    'nombre': nombre,
    'url': url,
    if (icono != null) 'icono': base64Encode(icono!),
    if (iconoIntentado != null) 'iconoIntentado': iconoIntentado,
  };

  static AccesoRapido? fromJson(Object? dato) {
    if (dato is! Map) return null;
    final acceso = crear(dato['nombre'] as String?, dato['url'] as String?);
    if (acceso == null) return null;
    Uint8List? icono;
    final texto = dato['icono'];
    if (texto is String && texto.length <= 400000) {
      try {
        final bytes = base64Decode(texto);
        if (IconosDeSitios.tipoDeImagen(bytes) != null) icono = bytes;
      } catch (_) {}
    }
    final intento = dato['iconoIntentado'];
    return AccesoRapido(
      nombre: acceso.nombre,
      url: acceso.url,
      icono: icono,
      iconoIntentado: intento is int ? intento : null,
    );
  }

  static Future<List<AccesoRapido>> leer() async {
    try {
      final preferences = await SharedPreferences.getInstance();
      final datos = jsonDecode(preferences.getString(clave) ?? '[]');
      if (datos is! List) return [];
      return datos.map(fromJson).whereType<AccesoRapido>().take(maximo).toList();
    } catch (_) {
      return [];
    }
  }

  static Future<bool> guardar(List<AccesoRapido> accesos) async {
    try {
      final preferences = await SharedPreferences.getInstance();
      return await preferences.setString(
        clave,
        jsonEncode(accesos.take(maximo).map((a) => a.toJson()).toList()),
      );
    } catch (_) {
      return false;
    }
  }
}

/// Busca el ícono de un sitio. Sin cookies: usa su propio cliente HTTP.
class IconosDeSitios {
  const IconosDeSitios._();

  static const int _maxHtml = 512 * 1024;
  static const int _maxIcono = 256 * 1024;

  /// Para las pruebas: reemplaza la descarga real.
  @visibleForTesting
  static Future<({Uint8List datos, String tipo, Uri url})?> Function(Uri url)? debugDescargar;

  static String? _atributo(String etiqueta, String nombre) {
    final m = RegExp(
      '\\s$nombre\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\'|([^\\s>]+))',
      caseSensitive: false,
    ).firstMatch(etiqueta);
    if (m == null) return null;
    return (m.group(1) ?? m.group(2) ?? m.group(3) ?? '').trim();
  }

  static int _tamano(String? sizes) {
    if (sizes == null || sizes.isEmpty) return 0;
    if (sizes.toLowerCase().contains('any')) return 512;
    var mayor = 0;
    for (final par in sizes.split(RegExp(r'\s+'))) {
      final n = int.tryParse(par.split(RegExp('[xX]')).first) ?? 0;
      if (n > mayor) mayor = n;
    }
    return mayor;
  }

  /// Dónde puede estar el ícono, del mejor al peor. Sin SVG: el celu no los dibuja.
  static List<Uri> buscarIconosEnHtml(String html, Uri base) {
    final candidatos = <({Uri url, int puntos})>[];
    for (final m in RegExp(r'<link\b[^>]*>', caseSensitive: false).allMatches(html)) {
      final etiqueta = m.group(0)!;
      final rel = (_atributo(etiqueta, 'rel') ?? '').toLowerCase().split(RegExp(r'\s+'));
      final apple =
          rel.contains('apple-touch-icon') || rel.contains('apple-touch-icon-precomposed');
      if (!apple && !rel.contains('icon')) continue;
      final href = _atributo(etiqueta, 'href')?.replaceAll('&amp;', '&');
      if (href == null || href.isEmpty) continue;
      final Uri url;
      try {
        url = base.resolve(href);
      } catch (_) {
        continue;
      }
      if (!{'http', 'https'}.contains(url.scheme) || url.userInfo.isNotEmpty) continue;
      final tipo = (_atributo(etiqueta, 'type') ?? '').toLowerCase();
      if (tipo.contains('svg') || url.path.toLowerCase().endsWith('.svg')) continue;
      final medida = _tamano(_atributo(etiqueta, 'sizes'));
      candidatos.add((url: url, puntos: apple ? 180 : (medida == 0 ? 32 : medida.clamp(1, 512))));
    }
    candidatos.sort((a, b) => b.puntos.compareTo(a.puntos));
    final lista = <Uri>[for (final c in candidatos) c.url, base.resolve('/favicon.ico')];
    final vistos = <String>{};
    return [
      for (final u in lista)
        if (vistos.add(u.toString())) u,
    ];
  }

  static String? tipoDeImagen(Uint8List d) {
    if (d.length > 8 && d[0] == 0x89 && d[1] == 0x50 && d[2] == 0x4e && d[3] == 0x47) return 'png';
    if (d.length > 3 && d[0] == 0xff && d[1] == 0xd8 && d[2] == 0xff) return 'jpeg';
    if (d.length > 6 && d[0] == 0x47 && d[1] == 0x49 && d[2] == 0x46) return 'gif';
    if (d.length > 12 &&
        String.fromCharCodes(d.sublist(0, 4)) == 'RIFF' &&
        String.fromCharCodes(d.sublist(8, 12)) == 'WEBP') {
      return 'webp';
    }
    if (d.length > 6 && d[0] == 0 && d[1] == 0 && (d[2] == 1 || d[2] == 2) && d[3] == 0) {
      return 'ico';
    }
    return null;
  }

  static Future<({Uint8List datos, String tipo, Uri url})?> _descargar(Uri url, int maximo) async {
    if (debugDescargar != null) return debugDescargar!(url);
    final cliente = HttpClient()
      ..connectionTimeout = const Duration(seconds: 8)
      ..userAgent = 'Mozilla/5.0 (Linux; Android 14; Mobile) PatagoniaBrowser';
    try {
      final pedido = await cliente.getUrl(url).timeout(const Duration(seconds: 8));
      pedido.followRedirects = true;
      pedido.maxRedirects = 5;
      final respuesta = await pedido.close().timeout(const Duration(seconds: 8));
      if (respuesta.statusCode < 200 || respuesta.statusCode >= 300) return null;
      if (respuesta.contentLength > maximo) return null;
      final partes = BytesBuilder(copy: false);
      await for (final parte in respuesta.timeout(const Duration(seconds: 8))) {
        partes.add(parte);
        if (partes.length > maximo) return null;
      }
      final destino = respuesta.redirects.isEmpty
          ? url
          : url.resolveUri(respuesta.redirects.last.location);
      return (
        datos: partes.takeBytes(),
        tipo: respuesta.headers.contentType?.mimeType ?? '',
        url: destino,
      );
    } catch (_) {
      return null;
    } finally {
      cliente.close(force: true);
    }
  }

  static Future<Uint8List?> buscar(String direccion) async {
    final sitio = Uri.tryParse(direccion);
    if (sitio == null || !{'http', 'https'}.contains(sitio.scheme) || sitio.host.isEmpty) {
      return null;
    }
    var base = sitio;
    var html = '';
    final pagina = await _descargar(sitio, _maxHtml);
    if (pagina != null && pagina.tipo.contains('html')) {
      base = pagina.url;
      html = utf8.decode(pagina.datos, allowMalformed: true);
    }
    for (final candidato in buscarIconosEnHtml(html, base).take(4)) {
      final icono = await _descargar(candidato, _maxIcono);
      if (icono != null && icono.datos.isNotEmpty && tipoDeImagen(icono.datos) != null) {
        return icono.datos;
      }
    }
    return null;
  }
}

/// Los accesos de la pantalla de inicio, con el botón "Agregar".
class AccesosRapidos extends StatefulWidget {
  const AccesosRapidos({super.key, required this.onNavigate, this.onWhatsApp});

  final ValueChanged<String> onNavigate;

  /// Si está, un acceso a web.whatsapp.com abre la app de WhatsApp.
  final VoidCallback? onWhatsApp;

  @override
  State<AccesosRapidos> createState() => _AccesosRapidosState();
}

class _AccesosRapidosState extends State<AccesosRapidos> {
  List<AccesoRapido> _accesos = const [];
  bool _cargado = false;

  @override
  void initState() {
    super.initState();
    _cargar();
  }

  Future<void> _cargar() async {
    final accesos = await AccesoRapido.leer();
    if (!mounted) return;
    setState(() {
      _accesos = accesos;
      _cargado = true;
    });
    _completarIconos();
  }

  Future<void> _completarIconos() async {
    final ahora = DateTime.now().millisecondsSinceEpoch;
    for (final acceso in _accesos.where((a) => a.necesitaIcono(ahora)).toList()) {
      final icono = await IconosDeSitios.buscar(acceso.url);
      if (!mounted) return;
      final actuales = await AccesoRapido.leer();
      final i = actuales.indexWhere((a) => a.url == acceso.url);
      if (i == -1 || actuales[i].icono != null) continue;
      actuales[i] = icono != null
          ? actuales[i].copiar(icono: icono)
          : actuales[i].copiar(iconoIntentado: DateTime.now().millisecondsSinceEpoch);
      await AccesoRapido.guardar(actuales);
      if (!mounted) return;
      setState(() => _accesos = actuales);
    }
  }

  void _mensaje(String texto) {
    ScaffoldMessenger.maybeOf(context)?.showSnackBar(SnackBar(content: Text(texto)));
  }

  void _abrir(AccesoRapido acceso) {
    final host = Uri.tryParse(acceso.url)?.host.toLowerCase();
    if (widget.onWhatsApp != null && host == 'web.whatsapp.com') {
      widget.onWhatsApp!();
    } else {
      widget.onNavigate(acceso.url);
    }
  }

  Future<void> _agregar() async {
    final nuevo = await showDialog<AccesoRapido>(
      context: context,
      builder: (_) => _DialogoAgregar(existentes: _accesos),
    );
    if (nuevo == null || !mounted) return;
    final actuales = await AccesoRapido.leer();
    if (actuales.length >= AccesoRapido.maximo || actuales.any((a) => a.url == nuevo.url)) {
      setState(() => _accesos = actuales);
      return;
    }
    final lista = [...actuales, nuevo];
    if (!await AccesoRapido.guardar(lista)) {
      _mensaje('No se pudo guardar el acceso. Volvé a intentarlo.');
      return;
    }
    if (!mounted) return;
    setState(() => _accesos = lista);
    _mensaje('Se agregó "${nuevo.nombre}".');
    _completarIconos();
  }

  Future<void> _quitar(AccesoRapido acceso) async {
    final quitar = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: Text('¿Quitar "${acceso.nombre}"?'),
        content: Text(acceso.url),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dialogContext, false),
            child: const Text('Cancelar'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(dialogContext, true),
            child: const Text('Quitar'),
          ),
        ],
      ),
    );
    if (quitar != true || !mounted) return;
    final lista = (await AccesoRapido.leer()).where((a) => a.url != acceso.url).toList();
    if (!await AccesoRapido.guardar(lista)) {
      _mensaje('No se pudo guardar el cambio.');
      return;
    }
    if (!mounted) return;
    setState(() => _accesos = lista);
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        Wrap(
          spacing: 12,
          runSpacing: 12,
          alignment: WrapAlignment.center,
          children: [
            for (final acceso in _accesos)
              _Mosaico(
                key: ValueKey('acceso-${acceso.url}'),
                etiqueta: acceso.nombre,
                semantica: 'Abrir ${acceso.nombre}. Tocá y mantené para quitar.',
                icono: _IconoAcceso(acceso: acceso),
                onTap: () => _abrir(acceso),
                onLongPress: () => _quitar(acceso),
              ),
            if (_cargado && _accesos.length < AccesoRapido.maximo)
              _Mosaico(
                key: const ValueKey('agregar-acceso'),
                etiqueta: 'Agregar',
                semantica: 'Agregar un acceso',
                punteado: true,
                icono: Container(
                  width: 46,
                  height: 46,
                  decoration: BoxDecoration(
                    color: const Color(0x22FFC98A),
                    borderRadius: BorderRadius.circular(14),
                  ),
                  child: const Icon(Icons.add_rounded, color: Color(0xFFFFD2A8), size: 28),
                ),
                onTap: _agregar,
              ),
          ],
        ),
        if (_cargado && _accesos.isEmpty) ...[
          const SizedBox(height: 12),
          const Text(
            'Agregá los sitios que más usás y quedan acá, con su ícono.',
            textAlign: TextAlign.center,
            style: TextStyle(
              color: Color(0xFFECD6C6),
              shadows: [Shadow(color: Colors.black87, blurRadius: 8)],
            ),
          ),
        ],
      ],
    );
  }
}

class _IconoAcceso extends StatelessWidget {
  const _IconoAcceso({required this.acceso});

  final AccesoRapido acceso;

  Widget _letra() => Container(
    width: 46,
    height: 46,
    alignment: Alignment.center,
    decoration: BoxDecoration(
      borderRadius: BorderRadius.circular(14),
      gradient: LinearGradient(
        begin: Alignment.topLeft,
        end: Alignment.bottomRight,
        colors: [Color.lerp(acceso.colorLetra, Colors.white, .15)!, acceso.colorLetra],
      ),
    ),
    child: Text(
      acceso.inicial,
      style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w600, color: Colors.white),
    ),
  );

  @override
  Widget build(BuildContext context) {
    final icono = acceso.icono;
    if (icono == null) return _letra();
    return Container(
      width: 46,
      height: 46,
      alignment: Alignment.center,
      decoration: BoxDecoration(
        color: const Color(0xF0FFFFFF),
        borderRadius: BorderRadius.circular(14),
        boxShadow: const [BoxShadow(color: Colors.black26, blurRadius: 6, offset: Offset(0, 2))],
      ),
      child: Image.memory(
        icono,
        width: 30,
        height: 30,
        fit: BoxFit.contain,
        filterQuality: FilterQuality.medium,
        gaplessPlayback: true,
        errorBuilder: (_, _, _) => _letra(),
      ),
    );
  }
}

class _Mosaico extends StatelessWidget {
  const _Mosaico({
    super.key,
    required this.etiqueta,
    required this.semantica,
    required this.icono,
    required this.onTap,
    this.onLongPress,
    this.punteado = false,
  });

  final String etiqueta;
  final String semantica;
  final Widget icono;
  final VoidCallback onTap;
  final VoidCallback? onLongPress;
  final bool punteado;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      button: true,
      label: semantica,
      excludeSemantics: true,
      child: Material(
        color: punteado ? const Color(0x5524100F) : const Color(0x99240E14),
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(20),
          side: BorderSide(color: punteado ? const Color(0x66FFD6AA) : const Color(0x40FFD6AA)),
        ),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: onTap,
          onLongPress: onLongPress,
          child: SizedBox(
            width: 80,
            height: 88,
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                icono,
                const SizedBox(height: 8),
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 6),
                  child: Text(
                    etiqueta,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(fontSize: 12, color: Color(0xFFF7FBFF)),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _DialogoAgregar extends StatefulWidget {
  const _DialogoAgregar({required this.existentes});

  final List<AccesoRapido> existentes;

  @override
  State<_DialogoAgregar> createState() => _DialogoAgregarState();
}

class _DialogoAgregarState extends State<_DialogoAgregar> {
  final _direccion = TextEditingController();
  final _nombre = TextEditingController();
  String? _error;

  @override
  void dispose() {
    _direccion.dispose();
    _nombre.dispose();
    super.dispose();
  }

  void _guardar() {
    final acceso = AccesoRapido.crear(_nombre.text, _direccion.text);
    if (acceso == null) {
      setState(() => _error = 'Escribí una dirección web, por ejemplo youtube.com.');
      return;
    }
    if (widget.existentes.any((a) => a.url == acceso.url)) {
      setState(() => _error = 'Ese sitio ya está en tus accesos.');
      return;
    }
    Navigator.pop(context, acceso);
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: const Text('Agregar un acceso'),
      content: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            TextField(
              key: const ValueKey('direccion-acceso'),
              controller: _direccion,
              autofocus: true,
              keyboardType: TextInputType.url,
              autocorrect: false,
              textInputAction: TextInputAction.next,
              decoration: InputDecoration(
                labelText: 'Dirección del sitio',
                hintText: 'youtube.com',
                errorText: _error,
              ),
            ),
            const SizedBox(height: 10),
            TextField(
              key: const ValueKey('nombre-acceso'),
              controller: _nombre,
              maxLength: 24,
              textInputAction: TextInputAction.done,
              onSubmitted: (_) => _guardar(),
              decoration: const InputDecoration(
                labelText: 'Nombre (opcional)',
                hintText: 'Si lo dejás vacío, usamos el del sitio',
              ),
            ),
            const Text(
              'Patagonia busca el ícono del sitio una sola vez, sin tus cookies ni tu sesión.',
              style: TextStyle(fontSize: 12, color: Colors.white70),
            ),
          ],
        ),
      ),
      actions: [
        TextButton(onPressed: () => Navigator.pop(context), child: const Text('Cancelar')),
        FilledButton(onPressed: _guardar, child: const Text('Guardar')),
      ],
    );
  }
}
