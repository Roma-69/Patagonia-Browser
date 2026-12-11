// Escudo contra estafas: decide si una dirección es peligrosa. Todo se revisa en
// el equipo: no se manda a ningún lado qué páginas se visitan.
//
// Dos controles:
// 1. Lista de páginas peligrosas conocidas (estafas que roban claves y páginas
//    con virus), que se baja de listas públicas y se guarda en el equipo.
// 2. Imitaciones: direcciones que usan el nombre de Mercado Pago, ANSES, ARCA,
//    los bancos, el Correo, etc., pero que no son las oficiales
//    (mercadopago-seguridad.com, arca-clavefiscal.com, bna-homebanking.com,
//    correoargentino.com.ar.xyz.top...), aunque estén escritas con letras de
//    otros alfabetos que se ven iguales (mеrcadopago.com con una "е" rusa).
//
// Este mismo archivo va copiado en el celular (extensión patagonia_escudo), por
// eso no usa nada de Node ni del navegador: solo JavaScript común.
(function (raiz) {
    "use strict";

    // Segundo nivel de dominios de país (mercadopago.com.ar → el sitio es mercadopago.com.ar).
    const SEGUNDO_NIVEL = new Set(["com", "gob", "gov", "org", "net", "edu", "mil", "int", "tur", "co", "ac", "or", "ne", "nom", "coop", "info"]);

    // Palabras que, junto al nombre corto de una marca (arca, macro, modo...), delatan
    // una página de trámites o de banco. Sin ellas, "arca-de-noe.com" no es estafa.
    const TRAMITES = ["clave", "fiscal", "afip", "monotributo", "tramite", "tramites", "factura", "impuesto",
        "impuestos", "deuda", "reintegro", "devolucion", "gob", "gobierno", "turno", "turnos", "cuit", "cuil"];
    const BANCO = ["banco", "bank", "homebanking", "online", "clave", "seguridad", "seguro", "cuenta", "cuentas",
        "token", "acceso", "login", "ingreso", "tarjeta", "tarjetas", "pago", "pagos", "transferencia", "qr",
        "billetera", "app", "soporte", "ayuda", "verificar", "verificacion", "validar", "premio", "beneficio"];

    // Marcas que más usan las estafas en Argentina (y algunas de todo el mundo).
    // "palabras": cómo aparece el nombre en una dirección trucha: al comienzo de una
    //   parte de la dirección (mercadopago-ayuda.com, ayuda.mercadopago.top) o pegado a
    //   una palabra de PREFIJOS (tumercadopago.com).
    // "etiquetas": nombres cortos que solo cuentan como palabra suelta (bna-online.com),
    //   y si hay "con", solo junto a alguna de esas palabras.
    // "oficiales": los sitios de verdad (y todo lo que cuelga de ellos).
    const MARCAS = [
        { nombre: "Mercado Pago", palabras: ["mercadopago"],
            oficiales: [/^mercadopago\.com(\.(ar|br|mx|cl|co|pe|uy|ve|ec))?$/, /^mercadopago\.cl$/] },
        { nombre: "Mercado Libre", palabras: ["mercadolibre", "mercadolivre"],
            oficiales: [/^mercadoli(b|v)re\.com(\.(ar|br|mx|cl|co|pe|uy|ve|ec|do|pa|cr|bo|gt|hn|ni|py|sv))?$/, /^mercadolibre\.(cl|com\.uy)$/] },
        { nombre: "ANSES", palabras: ["anses"], oficiales: ["anses.gob.ar", "anses.gov.ar"] },
        { nombre: "ARCA (ex AFIP)", palabras: ["afip", "clavefiscal"], etiquetas: ["arca"], con: TRAMITES,
            oficiales: ["arca.gob.ar", "afip.gob.ar", "afip.gov.ar"] },
        { nombre: "Mi Argentina", palabras: ["miargentina"], oficiales: ["argentina.gob.ar"] },
        { nombre: "Correo Argentino", palabras: ["correoargentino"], oficiales: ["correoargentino.com.ar"] },
        { nombre: "Andreani", palabras: ["andreani"], oficiales: ["andreani.com", "andreani.com.ar"] },
        { nombre: "Banco Nación", palabras: ["banconacion", "bnaconecta"], etiquetas: ["bna"], oficiales: ["bna.com.ar"] },
        { nombre: "Banco del Chubut", palabras: ["bancochubut", "bancodelchubut"], oficiales: ["bancochubut.com.ar"] },
        { nombre: "Banco Provincia / Cuenta DNI", palabras: ["bancoprovincia", "cuentadni"],
            oficiales: ["bancoprovincia.com.ar", "cuentadni.com.ar"] },
        { nombre: "Banco Ciudad", palabras: ["bancociudad"], oficiales: ["bancociudad.com.ar"] },
        { nombre: "Banco Galicia", palabras: ["bancogalicia"], oficiales: ["bancogalicia.com", "bancogalicia.com.ar"] },
        { nombre: "Santander", palabras: ["santander"],
            oficiales: ["santander.com.ar", "santander.com", "santanderrio.com.ar", "bancosantander.es", "santander.com.br",
                "santander.com.mx", "santander.cl", "santander.com.uy", "santander.co.uk", "santander.pt", "santander.de",
                "santander.pl", "santanderbank.com", "santanderconsumerusa.com",
                /^santanderconsumer\.(com|es|de|pt|it|fr|be|nl|at|pl|no|se|dk|fi|co\.uk|com\.ar|com\.br|cl)$/,
                // Santander también es una provincia de España y un departamento de Colombia.
                "santander.gov.co", "cantabria.es"] },
        { nombre: "BBVA", palabras: ["bbva"],
            oficiales: ["bbva.com.ar", "bbva.com", "bbva.es", "bbva.mx", "bbva.pe", "bbva.com.co", "bbva.com.uy", "bbva.it",
                "bbva.pt", "bbva.ch", "bbva.com.tr", "bbvaresearch.com", "bbvaopenmind.com", "bbvaspark.com"] },
        { nombre: "Banco Macro", palabras: ["bancomacro"], etiquetas: ["macro"], con: BANCO, oficiales: ["macro.com.ar"] },
        { nombre: "Banco Patagonia", palabras: ["bancopatagonia"], oficiales: ["bancopatagonia.com.ar"] },
        { nombre: "Banco Supervielle", palabras: ["supervielle"], oficiales: ["supervielle.com.ar"] },
        { nombre: "Banco Credicoop", palabras: ["credicoop"], oficiales: ["bancocredicoop.coop"] },
        // icbc.com es otra empresa (un seguro de autos de Canadá), no una imitación.
        { nombre: "ICBC", etiquetas: ["icbc"], oficiales: ["icbc.com.ar", "icbc.com.cn", "icbc.com", "icbc-us.com"] },
        { nombre: "Ualá", palabras: ["ualabis"], etiquetas: ["uala"], oficiales: ["uala.com.ar", "uala.com", "uala.com.mx", "uala.com.co"] },
        { nombre: "MODO", etiquetas: ["modo"], con: BANCO, oficiales: ["modo.com.ar"] },
        { nombre: "Personal Pay", palabras: ["personalpay"], oficiales: ["personalpay.com.ar"] },
        { nombre: "Naranja X", palabras: ["naranjax", "tarjetanaranja"], oficiales: ["naranjax.com", "naranja.com"] },
        { nombre: "Brubank", palabras: ["brubank"], oficiales: ["brubank.com"] },
        { nombre: "PayPal", palabras: ["paypal"],
            oficiales: ["paypal.com", "paypal.me", "paypalobjects.com", "paypal-community.com", "paypalcorp.com",
                /^paypal\.(de|fr|es|it|nl|be|at|ch|pl|ca|jp|cn|co\.uk|com\.au|com\.ar|com\.br|com\.mx|com\.hk|com\.sg)$/] },
        { nombre: "Netflix", palabras: ["netflix"],
            oficiales: ["netflix.com", "netflix.net", "netflixtechblog.com", "netflixstudios.com", "netflixhouse.com",
                "netflixanimation.com"] },
        { nombre: "WhatsApp", palabras: ["whatsapp"], oficiales: ["whatsapp.com", "whatsapp.net", "whatsappbrand.com"] },
        { nombre: "Apple (iCloud)", palabras: ["icloud", "appleid"], oficiales: ["icloud.com", "apple.com", "icloud.com.cn", "apple.com.cn"] }
    ];

    function normalizarHost(host) {
        return String(host || "").toLowerCase().replace(/\.$/, "").replace(/^www\./, "");
    }

    function sitioDe(host) {
        const partes = normalizarHost(host).split(".").filter(Boolean);
        if (partes.length <= 2) return partes.join(".");
        const n = partes.length;
        if (partes[n - 1].length === 2 && SEGUNDO_NIVEL.has(partes[n - 2])) return partes.slice(n - 3).join(".");
        return partes.slice(n - 2).join(".");
    }

    // Direcciones con letras de otros idiomas: el navegador las escribe como "xn--...".
    // Esto las vuelve a sus letras (RFC 3492) para poder compararlas.
    function decodificarPunycode(texto) {
        const BASE = 36, T_MIN = 1, T_MAX = 26, SKEW = 38, DAMP = 700;
        const digito = c => c - 48 < 10 ? c - 22 : c - 65 < 26 ? c - 65 : c - 97 < 26 ? c - 97 : BASE;
        const adaptar = (delta, puntos, primera) => {
            let k = 0;
            delta = primera ? Math.floor(delta / DAMP) : delta >> 1;
            delta += Math.floor(delta / puntos);
            for (; delta > ((BASE - T_MIN) * T_MAX) >> 1; k += BASE) delta = Math.floor(delta / (BASE - T_MIN));
            return Math.floor(k + (BASE - T_MIN + 1) * delta / (delta + SKEW));
        };
        const salida = [];
        let n = 128, i = 0, sesgo = 72;
        const guion = texto.lastIndexOf("-");
        for (let j = 0; j < Math.max(guion, 0); j++) salida.push(texto.charCodeAt(j));
        for (let pos = guion > 0 ? guion + 1 : 0; pos < texto.length;) {
            const anterior = i;
            for (let w = 1, k = BASE; ; k += BASE) {
                if (pos >= texto.length) throw new Error("punycode incompleto");
                const d = digito(texto.charCodeAt(pos++));
                if (d >= BASE) throw new Error("punycode inválido");
                i += d * w;
                const t = k <= sesgo ? T_MIN : k >= sesgo + T_MAX ? T_MAX : k - sesgo;
                if (d < t) break;
                w *= BASE - t;
                if (i > 0x7fffffff || w > 0x7fffffff) throw new Error("punycode inválido");
            }
            const largo = salida.length + 1;
            sesgo = adaptar(i - anterior, largo, anterior === 0);
            n += Math.floor(i / largo);
            i %= largo;
            if (n > 0x10ffff) throw new Error("punycode inválido");
            salida.splice(i++, 0, n);
        }
        return String.fromCodePoint(...salida);
    }

    // Letras de otros alfabetos que a la vista son iguales a las nuestras
    // (la "е" rusa en mеrcadopago.com, la "ο" griega, etc.).
    const PARECIDAS = {
        "а": "a", "в": "b", "е": "e", "ё": "e", "о": "o", "р": "p", "с": "c", "у": "y", "х": "x", "к": "k", "м": "m",
        "н": "h", "т": "t", "і": "i", "ї": "i", "ј": "j", "ѕ": "s", "ԁ": "d", "һ": "h", "ӏ": "l", "ԛ": "q", "ԝ": "w",
        "ɡ": "g", "ɑ": "a", "ı": "i", "ℓ": "l",
        "α": "a", "β": "b", "ε": "e", "ι": "i", "κ": "k", "ν": "v", "ο": "o", "ρ": "p", "τ": "t", "υ": "u", "χ": "x",
        "ω": "w", "η": "n", "μ": "u"
    };

    function aLatin(host) {
        const etiquetas = normalizarHost(host).split(".").map(etiqueta => {
            if (!etiqueta.startsWith("xn--")) return etiqueta;
            try { return decodificarPunycode(etiqueta.slice(4)); } catch { return etiqueta; }
        });
        let texto = etiquetas.join(".");
        try { texto = texto.normalize("NFKD"); } catch { /* sin normalize */ }
        return texto.replace(/[\u0300-\u036f]/g, "").toLowerCase()
            .replace(/[^\x00-\x7f]/g, letra => PARECIDAS[letra] || letra);
    }

    // Las estafas cambian letras por números o meten guiones: m3rcado-pag0 → mercadopago.
    function parecido(texto) {
        return String(texto).toLowerCase()
            .replace(/rn/g, "m").replace(/vv/g, "w")
            .replace(/0/g, "o").replace(/[1i!|]/g, "l").replace(/3/g, "e").replace(/4/g, "a")
            .replace(/5/g, "s").replace(/7/g, "t").replace(/[^a-z]/g, "");
    }

    // Palabras que las estafas pegan delante de la marca sin guion (tumercadopago.com,
    // wwwbna-online.com). Fuera de estas, la marca tiene que empezar una parte de la
    // dirección: así "fans.es" no es ANSES ni "digitalcloud.com" es iCloud.
    const PREFIJOS = ["mi", "tu", "su", "my", "app", "web", "www", "home", "login", "online", "seguro", "segura",
        "seguridad", "soporte", "ayuda", "cliente", "clientes", "portal", "acceso", "ingreso", "secure", "verify",
        "verificar", "oficial", "official", "nuevo", "nueva", "new", "info"].map(parecido);

    const PALABRAS = MARCAS.flatMap(marca => (marca.palabras || []).map(palabra => ({ marca, clave: parecido(palabra) })));
    const ETIQUETAS = MARCAS.flatMap(marca => (marca.etiquetas || []).map(etiqueta => ({
        marca, clave: parecido(etiqueta), con: marca.con ? marca.con.map(parecido) : null
    })));

    function esOficial(marca, sitio) {
        return marca.oficiales.some(oficial => typeof oficial === "string" ? oficial === sitio : oficial.test(sitio));
    }

    function revisarImitacion(host) {
        const limpio = normalizarHost(host);
        if (!limpio || /^\d+\.\d+\.\d+\.\d+$/.test(limpio) || limpio.includes(":")) return null;
        const sitio = sitioDe(limpio);
        const latino = aLatin(limpio);
        const trozos = latino.split(/[.-]+/).filter(Boolean);
        // Lo que se lee desde el comienzo de cada parte hasta el final (mercado-pago.app → "mercadopagoapp", "pagoapp", "app").
        const desdeCadaParte = trozos.map((_, i) => parecido(trozos.slice(i).join("")));
        const empiezaCon = clave => desdeCadaParte.some(texto =>
            texto.startsWith(clave) || PREFIJOS.some(prefijo => texto.startsWith(prefijo + clave)));
        for (const { marca, clave } of PALABRAS) {
            if (empiezaCon(clave) && !esOficial(marca, sitio)) return { motivo: "imitacion", marca: marca.nombre, sitio };
        }
        const partes = trozos.map(parecido).filter(Boolean);
        for (const { marca, clave, con } of ETIQUETAS) {
            if (!partes.includes(clave) || esOficial(marca, sitio)) continue;
            // La palabra tiene que empezar o terminar la parte: "happy" no cuenta como "app".
            if (con && !partes.some(parte => parte !== clave &&
                con.some(palabra => parte.startsWith(palabra) || parte.endsWith(palabra)))) continue;
            return { motivo: "imitacion", marca: marca.nombre, sitio };
        }
        return null;
    }

    function leerLista(texto) {
        const dominios = new Set();
        for (const linea of String(texto || "").split(/\r?\n/)) {
            const valor = linea.trim().toLowerCase().replace(/^(0\.0\.0\.0|127\.0\.0\.1)\s+/, "").replace(/^\|\|/, "").replace(/\^$/, "");
            if (!valor || valor.startsWith("#") || valor.startsWith("!")) continue;
            if (/^[a-z0-9.-]+\.[a-z0-9-]{2,}$/.test(valor)) dominios.add(valor.replace(/^www\./, ""));
        }
        return dominios;
    }

    function crearEscudo(listaInicial) {
        let dominios = listaInicial instanceof Set ? listaInicial : leerLista(listaInicial);

        function enLista(host) {
            const partes = normalizarHost(host).split(".");
            for (let i = 0; i < partes.length - 1; i++) {
                if (dominios.has(partes.slice(i).join("."))) return true;
            }
            return false;
        }

        // null si se puede entrar; si no, por qué no.
        function revisar(direccion) {
            let url;
            try { url = new URL(direccion); } catch { return null; }
            if (url.protocol !== "http:" && url.protocol !== "https:") return null;
            const host = normalizarHost(url.hostname);
            if (enLista(host)) return { motivo: "lista", sitio: sitioDe(host), host };
            const imitacion = revisarImitacion(host);
            return imitacion ? { ...imitacion, host } : null;
        }

        return {
            revisar,
            cambiarLista(texto) { dominios = texto instanceof Set ? texto : leerLista(texto); },
            cantidad: () => dominios.size
        };
    }

    // Listas públicas (las mismas en la PC y el celu). Se prueban en orden.
    const FUENTES = [
        ["https://malware-filter.gitlab.io/malware-filter/phishing-filter-domains.txt",
            "https://curbengh.github.io/phishing-filter/phishing-filter-domains.txt",
            "https://phishing-filter.pages.dev/phishing-filter-domains.txt"],
        ["https://malware-filter.gitlab.io/malware-filter/urlhaus-filter-domains.txt",
            "https://curbengh.github.io/urlhaus-filter/urlhaus-filter-domains.txt",
            "https://urlhaus-filter.pages.dev/urlhaus-filter-domains.txt"]
    ];

    const api = { crearEscudo, leerLista, revisarImitacion, sitioDe, parecido, aLatin, decodificarPunycode, MARCAS, FUENTES };
    if (typeof module !== "undefined" && module && module.exports) module.exports = api;
    else raiz.PatagoniaEscudo = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
