const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { crearEscudo, leerLista, sitioDe, FUENTES, decodificarPunycode, aLatin } = require("../src/shared/escudo");
const { domainToUnicode } = require("node:url");
const { crearEscudoPC, bajarListas, INTERVALO } = require("../src/main/escudo");

test("frena imitaciones de Mercado Pago, ANSES, el Correo y otras marcas", () => {
    const escudo = crearEscudo("");
    const casos = {
        "https://mercadopago-seguridad.com/login": "Mercado Pago",
        "https://m3rcado-pag0.net/": "Mercado Pago",
        "https://www.mercadopago.com.ar.verificar-cuenta.top/": "Mercado Pago",
        "https://anses-bono-extra.net/": "ANSES",
        "https://correo-argentino.com.ar.paquete-retenido.xyz/": "Correo Argentino",
        "https://chat.whatsapp-grupos.net/": "WhatsApp",
        "http://paypa1-ayuda.com/": "PayPal"
    };
    for (const [url, marca] of Object.entries(casos)) {
        const resultado = escudo.revisar(url);
        assert.equal(resultado?.motivo, "imitacion", url);
        assert.equal(resultado.marca, marca, url);
    }
});

test("deja pasar los sitios oficiales y las páginas comunes", () => {
    const escudo = crearEscudo("");
    for (const url of ["https://www.mercadopago.com.ar/home", "https://articulo.mercadolibre.com.ar/MLA-1",
        "https://www.mercadolivre.com.br/", "https://www.anses.gob.ar/", "https://www.correoargentino.com.ar/",
        "https://web.whatsapp.com/", "https://www.paypal.com/ar", "https://www.netflix.com/ar/", "https://appleid.apple.com/",
        "https://www.google.com/", "https://www.clarin.com/", "https://www.lanacion.com.ar/economia/anses-aumento",
        "https://192.168.0.1/", "http://localhost:3000/", "file:///C:/foto.jpg", "about:blank", "no es una url"]) {
        assert.equal(escudo.revisar(url), null, url);
    }
});

test("frena imitaciones de ARCA y de los bancos argentinos", () => {
    const escudo = crearEscudo("");
    const casos = {
        "https://arca-clavefiscal.com/": "ARCA (ex AFIP)",
        "https://arca-tramites.net/ingreso": "ARCA (ex AFIP)",
        "https://clavefiscal-afip.online/": "ARCA (ex AFIP)",
        "https://bna-homebanking.com/": "Banco Nación",
        "https://bancochubut-online.com/": "Banco del Chubut",
        "https://cuentadni-bono.com/": "Banco Provincia / Cuenta DNI",
        "https://santander-ar.com/": "Santander",
        "https://bbva-seguridad.com/": "BBVA",
        "https://macro-homebanking.net/": "Banco Macro",
        "https://uala-soporte.com/": "Ualá",
        "https://modo-pagos-qr.com/": "MODO",
        "https://icbc-acceso.com/": "ICBC",
        "https://www.bancopatagonia-online.com/": "Banco Patagonia",
        "https://miargentina-turnos.com/": "Mi Argentina"
    };
    for (const [url, marca] of Object.entries(casos)) {
        assert.equal(escudo.revisar(url)?.marca, marca, url);
    }
});

test("frena imitaciones escritas con letras de otros alfabetos", () => {
    const escudo = crearEscudo("");
    // El navegador las convierte a "xn--...": se prueban así, como llegan de verdad.
    for (const [texto, marca] of [["mеrcadopago.com", "Mercado Pago"], ["paурal.com", "PayPal"],
        ["mercadopagó.com", "Mercado Pago"], ["bancoсhubut.com", "Banco del Chubut"], ["аnses-bono.net", "ANSES"]]) {
        const url = new URL(`https://${texto}/login`);
        assert.ok(url.hostname.includes("xn--"), url.hostname);
        assert.equal(escudo.revisar(url.href)?.marca, marca, texto);
    }
    for (const dominio of ["xn--mnchen-3ya.de", "xn--80ak6aa92e.com", "xn--mrcadopago-ibb.com", "xn--espaa-rta.com"]) {
        assert.equal(decodificarPunycode(dominio.split(".")[0].slice(4)), domainToUnicode(dominio).split(".")[0], dominio);
    }
    assert.equal(aLatin("xn--80ak6aa92e.com"), "apple.com");
    assert.throws(() => decodificarPunycode("zzzzzzzz"));
});

test("los sitios oficiales de ARCA y los bancos, y las palabras comunes, pasan", () => {
    const escudo = crearEscudo("");
    for (const url of ["https://www.arca.gob.ar/", "https://auth.afip.gob.ar/", "https://www.argentina.gob.ar/",
        "https://www.bna.com.ar/", "https://hb.bna.com.ar/", "https://www.bancochubut.com.ar/", "https://www.cuentadni.com.ar/",
        "https://onlinebanking.santander.com.ar/", "https://www.bbva.com.ar/", "https://www.macro.com.ar/", "https://www.uala.com.ar/",
        "https://modo.com.ar/", "https://www.bancopatagonia.com.ar/", "https://www.bancocredicoop.coop/",
        "https://arcade.com/", "https://arca-de-noe.org/", "https://modo-oscuro.com/", "https://macrodata.com/",
        "https://www.macromedia.com/", "https://xn--mnchen-3ya.de/", "https://xn--espaa-rta.com/"]) {
        assert.equal(escudo.revisar(url), null, url);
    }
});

test("no confunde sitios comunes con marcas (falsos positivos de la revisión de diciembre 2026)", () => {
    const escudo = crearEscudo("");
    for (const url of ["https://fans.es/", "https://www.plans.es/", "https://trans-escolar.com.ar/", "https://digitalcloud.com/",
        "https://mailcloud.net/", "https://localcloud.io/", "https://icbc.com/", "https://racingsantander.com/",
        "https://www.santander.gov.co/", "https://www.santanderbank.com/", "https://www.santander.pt/",
        "https://www.santanderconsumer.es/", "https://www.paypal.de/", "https://www.bbva.it/", "https://www.bbvaresearch.com/",
        "https://www.netflixhouse.com/", "https://whatsappbrand.com/", "https://www.icloud.com.cn/", "https://ami-argentina.org/",
        "https://www.mercadopago.cl/", "https://modo-happy.com/"]) {
        assert.equal(escudo.revisar(url), null, url);
    }
});

test("sigue frenando la marca pegada a otra palabra o al final de la dirección", () => {
    const escudo = crearEscudo("");
    const casos = {
        "https://tumercadopago.com/": "Mercado Pago",
        "https://wwwmercadopago.com.ar/": "Mercado Pago",
        "https://mercado-pago.app/": "Mercado Pago",
        "https://mercadopagoar.com/": "Mercado Pago",
        "https://rnercadopago.com/": "Mercado Pago",
        "https://seguridad.anses-gob.ar/": "ANSES",
        "https://login.paypal.com.cuenta.top/": "PayPal",
        "https://soporte-icloud.com/": "Apple (iCloud)",
        "https://santander-ar.online/": "Santander",
        "https://misantander.com/": "Santander"
    };
    for (const [url, marca] of Object.entries(casos)) {
        assert.equal(escudo.revisar(url)?.marca, marca, url);
    }
});

test("PC: los recuadros de páginas de la lista se cortan; las imitaciones adentro de otra página, no", async t => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "patagonia-escudo-"));
    t.after(() => fs.rm(dir, { recursive: true, force: true }));
    const lista = path.join(dir, "incluida.txt");
    await fs.writeFile(lista, "estafa-lista.top\n");
    const avisos = [];
    const escudo = crearEscudoPC({ directorioDatos: dir, rutaListaIncluida: lista, fetchImpl: null,
        alBloquear: (...args) => avisos.push(args) });
    await escudo.iniciar();
    const revisar = (resourceType, url) => escudo.revisarNavegacion({ resourceType, webContentsId: 3, url });
    assert.equal(revisar("subFrame", "https://estafa-lista.top/pagar"), true);
    assert.equal(revisar("subFrame", "https://mercadopago-ayuda.top/"), false);
    assert.equal(revisar("image", "https://estafa-lista.top/x.png"), false);
    assert.equal(avisos.length, 0, "un recuadro no muestra la pantalla roja");
    assert.equal(revisar("mainFrame", "https://mercadopago-ayuda.top/"), true);
    assert.equal(avisos.length, 1);
    // "Entrar igual" en esa pestaña también deja ver sus recuadros de ese sitio.
    escudo.permitir(3, "https://estafa-lista.top/");
    assert.equal(revisar("subFrame", "https://estafa-lista.top/pagar"), false);
});

test("la lista frena el dominio y todo lo que cuelga de él", () => {
    const escudo = crearEscudo("# comentario\nestafa-ejemplo.top\n0.0.0.0 virus-ejemplo.xyz\n||otra-estafa.click^\nno valido\n");
    assert.equal(escudo.cantidad(), 3);
    assert.equal(escudo.revisar("https://estafa-ejemplo.top/")?.motivo, "lista");
    assert.equal(escudo.revisar("https://cuenta.estafa-ejemplo.top/x")?.sitio, "estafa-ejemplo.top");
    assert.equal(escudo.revisar("http://virus-ejemplo.xyz/a.exe")?.motivo, "lista");
    assert.equal(escudo.revisar("https://otra-estafa.click/")?.motivo, "lista");
    assert.equal(escudo.revisar("https://ejemplo.top/"), null);
});

test("el sitio real se calcula bien con dominios de país", () => {
    assert.equal(sitioDe("www.anses.gob.ar"), "anses.gob.ar");
    assert.equal(sitioDe("a.b.mercadopago.com.ar"), "mercadopago.com.ar");
    assert.equal(sitioDe("mercadopago.com.ar.estafa.top"), "estafa.top");
    assert.equal(sitioDe("x.ejemplo.co.uk"), "ejemplo.co.uk");
});

function respuesta(texto, ok = true) { return { ok, status: ok ? 200 : 503, text: async () => texto }; }
const listaGrande = n => Array.from({ length: n }, (_, i) => `estafa-${i}.top`).join("\n");

test("bajar las listas prueba las copias en orden y rechaza respuestas rotas", async () => {
    const pedidos = [];
    const dominios = await bajarListas(async url => {
        pedidos.push(url);
        if (url === FUENTES[0][0]) return respuesta("", false);
        if (url === FUENTES[0][1]) return respuesta("<!doctype html><html>portal cautivo</html>");
        if (url === FUENTES[0][2]) return respuesta(listaGrande(600));
        if (url === FUENTES[1][0]) return respuesta("virus-1.xyz\nvirus-2.xyz\n" + listaGrande(60));
        throw new Error("no debería pedirse " + url);
    });
    assert.deepEqual(pedidos, [...FUENTES[0], FUENTES[1][0]]);
    assert.ok(dominios.has("virus-1.xyz") && dominios.has("estafa-599.top"));
    await assert.rejects(bajarListas(async () => respuesta(listaGrande(80))), /incompleta/);
    await assert.rejects(bajarListas(async () => { throw new Error("sin red"); }), /No se pudo bajar/);
});

test("en la PC frena la página, avisa solo por la página entera y respeta 'Entrar igual' por pestaña", async t => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "patagonia-escudo-"));
    t.after(() => fs.rm(dir, { recursive: true, force: true }));
    const incluida = path.join(dir, "incluida.txt");
    await fs.writeFile(incluida, "estafa-ejemplo.top\n");
    const avisos = [];
    const escudo = crearEscudoPC({ directorioDatos: dir, rutaListaIncluida: incluida, fetchImpl: null,
        alBloquear: (...datos) => avisos.push(datos) });
    assert.equal(await escudo.iniciar(), 1);
    const url = "https://estafa-ejemplo.top/clave";
    assert.equal(escudo.revisarNavegacion({ resourceType: "subFrame", url, webContentsId: 7 }), true);
    assert.equal(avisos.length, 0, "un recuadro se corta sin pantalla roja");
    assert.equal(escudo.revisarNavegacion({ resourceType: "mainFrame", url: "https://www.anses.gob.ar/", webContentsId: 7 }), false);
    assert.equal(escudo.revisarNavegacion({ resourceType: "mainFrame", url, webContentsId: 7 }), true);
    assert.equal(avisos.length, 1);
    assert.equal(avisos[0][0], 7);
    assert.equal(avisos[0][2].motivo, "lista");
    escudo.permitir(7, url);
    assert.equal(escudo.revisarNavegacion({ resourceType: "mainFrame", url, webContentsId: 7 }), false);
    assert.equal(escudo.revisarNavegacion({ resourceType: "mainFrame", url, webContentsId: 8 }), true);
    escudo.olvidarPestana(7);
    assert.equal(escudo.revisarNavegacion({ resourceType: "mainFrame", url, webContentsId: 7 }), true);
});

test("la PC actualiza la lista una vez por día y la guarda en el equipo", async t => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "patagonia-escudo-"));
    t.after(() => fs.rm(dir, { recursive: true, force: true }));
    let pedidos = 0;
    const escudo = crearEscudoPC({ directorioDatos: dir, rutaListaIncluida: path.join(dir, "no-existe.txt"),
        fetchImpl: async () => { pedidos++; return respuesta(listaGrande(600)); } });
    await escudo.iniciar();
    assert.equal(escudo.cantidad(), 0);
    assert.equal(await escudo.actualizarSiHaceFalta(), true);
    assert.equal(escudo.cantidad(), 600);
    assert.equal(await escudo.actualizarSiHaceFalta(), false);
    assert.equal(pedidos, FUENTES.length);
    assert.equal(INTERVALO, 24 * 60 * 60 * 1000, "las estafas nuevas aparecen todos los días");
    const otra = crearEscudoPC({ directorioDatos: dir, rutaListaIncluida: path.join(dir, "no-existe.txt"), fetchImpl: null });
    assert.equal(await otra.iniciar(), 600);
});

test("el celu usa exactamente las mismas reglas y lista que la PC", async () => {
    const carpeta = path.join(__dirname, "..", "mobile", "android", "app", "src", "main", "assets", "patagonia_escudo");
    assert.equal(await fs.readFile(path.join(carpeta, "escudo-reglas.js"), "utf8"),
        await fs.readFile(path.join(__dirname, "..", "src", "shared", "escudo.js"), "utf8"),
        "copiar src/shared/escudo.js a la extensión del celu");
    const manifiesto = JSON.parse(await fs.readFile(path.join(carpeta, "manifest.json"), "utf8"));
    assert.equal(manifiesto.browser_specific_settings.gecko.id, "escudo@patagoniabrowser.com");
    assert.deepEqual(manifiesto.background.scripts, ["escudo-reglas.js", "escudo.js"]);
    const pc = leerLista(await fs.readFile(path.join(__dirname, "..", "assets", "escudo-lista.txt"), "utf8"));
    const celu = leerLista(await fs.readFile(path.join(carpeta, "escudo-lista.txt"), "utf8"));
    assert.ok(pc.size >= 500, `la lista incluida tiene ${pc.size} dominios`);
    assert.deepEqual([...celu].sort(), [...pc].sort());
    const motor = await fs.readFile(path.join(__dirname, "..", "mobile", "android", "app", "src", "main", "kotlin",
        "com", "patagoniabrowser", "patagonia_browser", "gecko", "GeckoEngine.kt"), "utf8");
    assert.match(motor, /ensureBuiltIn\(ESCUDO_PATH, ESCUDO_ID\)/);
});

test("la pantalla roja no se borra cuando la carga frenada termina, y sí al ir a otra página", () => {
    const { EventEmitter } = require("node:events");
    const { registrarErroresCarga } = require("../src/main/loadErrors");
    const contenido = Object.assign(new EventEmitter(), { isDestroyed: () => false, getURL: () => "https://anterior.example/" });
    const vista = { webContents: contenido, visible: true, setVisible(v) { this.visible = v; } };
    const pestana = { vista, url: "" };
    registrarErroresCarga(pestana, () => {});
    contenido.emit("did-start-navigation", {}, "https://estafa.top/", false, true);
    pestana.peligro = { url: "https://estafa.top/", motivo: "lista" };
    vista.setVisible(false);
    contenido.emit("did-fail-load", {}, -20, "ERR_BLOCKED_BY_CLIENT", "https://estafa.top/", true);
    assert.equal(pestana.errorCarga ?? null, null);
    assert.equal(pestana.url, "https://estafa.top/");
    assert.ok(pestana.peligro);
    contenido.emit("did-start-navigation", {}, "https://www.google.com/", false, true);
    assert.equal(pestana.peligro, null);
    assert.equal(vista.visible, true);
});

// Los objetos que vienen del Android simulado son de otro "mundo" de JavaScript: se comparan como datos.
const plano = valor => JSON.parse(JSON.stringify(valor));

// El escudo del celu (extensión patagonia_escudo/escudo.js) corrido con un Android simulado.
async function escudoCelu({ guardado = {}, incluida = "" } = {}) {
    const vm = require("node:vm");
    const carpeta = path.join(__dirname, "..", "mobile", "android", "app", "src", "main", "assets", "patagonia_escudo");
    const oyentes = {};
    const almacen = { ...guardado };
    const contexto = {
        URL, URLSearchParams, Date, Promise, Number, String, Boolean, console,
        setInterval: () => 0,
        fetch: async url => url === "moz-extension://escudo/escudo-lista.txt"
            ? { ok: true, text: async () => incluida }
            : { ok: false, text: async () => "" },
        browser: {
            runtime: { getURL: archivo => `moz-extension://escudo/${archivo}`, onMessage: { addListener: fn => { oyentes.mensaje = fn; } } },
            webRequest: { onBeforeRequest: { addListener: (fn, filtro) => { oyentes.pedido = fn; oyentes.filtro = filtro; } } },
            tabs: { onRemoved: { addListener: fn => { oyentes.cerrada = fn; } } },
            storage: { local: {
                get: async claves => Object.fromEntries([].concat(claves).filter(c => c in almacen).map(c => [c, almacen[c]])),
                set: async datos => Object.assign(almacen, datos)
            } }
        }
    };
    contexto.globalThis = contexto;
    vm.createContext(contexto);
    for (const archivo of ["escudo-reglas.js", "escudo.js"]) {
        vm.runInContext(await fs.readFile(path.join(carpeta, archivo), "utf8"), contexto, { filename: archivo });
    }
    await new Promise(resolve => setImmediate(resolve));
    await new Promise(resolve => setImmediate(resolve));
    return oyentes;
}

test("celu: 'Entrar igual' vale solo en esa pestaña y se olvida al cerrarla, como en la PC", async () => {
    const celu = await escudoCelu();
    const url = "https://mercadopago-seguridad.com/login";
    const pedir = (tabId, type = "main_frame") => celu.pedido({ url, tabId, type });
    assert.match(pedir(4).redirectUrl, /aviso\.html\?.*t=4/);
    await celu.mensaje({ tipo: "entrar", url, pestana: 4 }, { tab: { id: 4 } });
    assert.deepEqual(plano(pedir(4)), {});
    assert.ok(pedir(5).redirectUrl, "otra pestaña (por ejemplo, una de incógnito) sigue frenada");
    celu.cerrada(4);
    assert.ok(pedir(4).redirectUrl);
});

test("celu: los recuadros de la lista se cortan sin pantalla roja; las imitaciones adentro de otra página, no", async () => {
    const celu = await escudoCelu({ incluida: "# Generado el 2026-12-01\nestafa-lista.top\n" });
    assert.deepEqual(plano(celu.filtro.types).sort(), ["main_frame", "sub_frame"]);
    assert.deepEqual(plano(celu.pedido({ url: "https://estafa-lista.top/x", tabId: 2, type: "sub_frame" })), { cancel: true });
    assert.deepEqual(plano(celu.pedido({ url: "https://mercadopago-ayuda.top/", tabId: 2, type: "sub_frame" })), {});
    assert.ok(celu.pedido({ url: "https://estafa-lista.top/x", tabId: 2, type: "main_frame" }).redirectUrl);
});

test("celu: si la lista guardada es más vieja que la que trae la app, usa la de la app", async () => {
    const vieja = { lista: "vieja-estafa.top", fecha: Date.parse("2026-10-01") };
    const incluida = "# Escudo contra estafas de Patagonia. Generado el 2026-12-01 por scripts/actualizar-listas-escudo.cjs.\nnueva-estafa.top\n";
    let celu = await escudoCelu({ guardado: vieja, incluida });
    assert.ok(celu.pedido({ url: "https://nueva-estafa.top/", tabId: 1, type: "main_frame" }).redirectUrl);
    const nueva = { lista: "bajada-estafa.top", fecha: Date.parse("2026-12-05") };
    celu = await escudoCelu({ guardado: nueva, incluida });
    assert.ok(celu.pedido({ url: "https://bajada-estafa.top/", tabId: 1, type: "main_frame" }).redirectUrl);
    assert.deepEqual(plano(celu.pedido({ url: "https://nueva-estafa.top/", tabId: 1, type: "main_frame" })), {});
});
