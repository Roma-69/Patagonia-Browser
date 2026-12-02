const { test } = require("node:test");
const assert = require("node:assert/strict");
const { buscarIconosEnHtml, tipoDeImagen, iconoDeSitio, crearCompletadorIconos } = require("../src/main/iconosAccesos");

const PNG = Buffer.from("89504e470d0a1a0a0000000d49484452", "hex");

function respuesta(cuerpo, { tipo = "text/html", estado = 200, url = "" } = {}) {
    const datos = Buffer.isBuffer(cuerpo) ? cuerpo : Buffer.from(cuerpo);
    return {
        ok: estado >= 200 && estado < 300,
        url,
        headers: new Map([["content-type", tipo]]),
        arrayBuffer: async () => datos.buffer.slice(datos.byteOffset, datos.byteOffset + datos.length)
    };
}

test("elige el ícono más grande y deja /favicon.ico como último recurso", () => {
    const html = `<link rel="icon" href="/chico.png" sizes="16x16">
        <link rel="apple-touch-icon" href="https://cdn.example/grande.png">
        <link rel="icon" type="image/svg+xml" href="logo.svg">
        <link rel="stylesheet" href="estilo.css">
        <link rel="icon" href="javascript:alert(1)">`;
    assert.deepEqual(buscarIconosEnHtml(html, "https://example.com/inicio/"), [
        "https://cdn.example/grande.png",
        "https://example.com/chico.png",
        "https://example.com/inicio/logo.svg",
        "https://example.com/favicon.ico"
    ]);
});

test("reconoce las imágenes por su contenido, no por lo que dice el servidor", () => {
    assert.equal(tipoDeImagen(PNG, "text/html"), "image/png");
    assert.equal(tipoDeImagen(Buffer.from([0, 0, 1, 0, 1, 0, 16, 16]), ""), "image/x-icon");
    assert.equal(tipoDeImagen(Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'></svg>"), ""), "image/svg+xml");
    assert.equal(tipoDeImagen(Buffer.from("<html>no</html>"), "image/png"), null);
});

test("busca el ícono sin cookies y lo devuelve como imagen guardada", async () => {
    const pedidos = [];
    const pedir = async (url, opciones) => {
        pedidos.push({ url, credenciales: opciones.credentials });
        if (url === "https://sitio.example/") return respuesta('<link rel="icon" href="/i.png">', { url });
        if (url === "https://sitio.example/i.png") return respuesta(PNG, { tipo: "image/png" });
        return respuesta("", { estado: 404 });
    };
    assert.equal(await iconoDeSitio("https://sitio.example/", pedir), `data:image/png;base64,${PNG.toString("base64")}`);
    assert.ok(pedidos.every(p => p.credenciales === "omit"));
    assert.equal(await iconoDeSitio("file:///C:/secreto.png", pedir), "");
    assert.equal(await iconoDeSitio("https://nada.example/", async () => respuesta("", { estado: 404 })), "");
});

test("solo le habla a la pestaña nueva de Patagonia", async () => {
    const scripts = [];
    const contenido = {
        isDestroyed: () => false,
        executeJavaScript: async codigo => {
            scripts.push(codigo);
            return codigo.includes("accesosSinIcono") ? ["https://sitio.example/", "javascript:alert(1)"] : true;
        }
    };
    const completador = crearCompletadorIconos({
        urlNuevaPestana: "file:///C:/Patagonia/ui/new-tab.html",
        pedir: async () => respuesta(PNG, { tipo: "image/png" }),
        ahora: () => 1000
    });
    await completador.completar(contenido);
    assert.equal(scripts.length, 2);
    for (const codigo of scripts) assert.match(codigo, /location\.protocol \+ "\/\/" \+ location\.host \+ location\.pathname === "file:\/\/\/C:\/Patagonia\/ui\/new-tab\.html"/);
    assert.match(scripts[1], /ponerIcono\?\.\("https:\/\/sitio\.example\/", "data:image\/png;base64,/);
});
