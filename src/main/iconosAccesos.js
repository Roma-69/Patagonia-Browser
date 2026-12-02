"use strict";

// Íconos de los accesos rápidos de la pestaña nueva.
//
// Cuando la persona agrega un acceso, Patagonia busca el ícono del sitio UNA vez,
// sin cookies (sesión aparte, en memoria), y la pestaña nueva lo guarda como
// imagen (data:). Así abrir una pestaña nueva no le avisa nada a ningún sitio.

const MAX_HTML = 512 * 1024;
const MAX_ICONO = 256 * 1024;
const ESPERA_MS = 8000;
const REINTENTAR_MS = 7 * 24 * 60 * 60 * 1000;

function urlWeb(valor, base) {
    try {
        const url = new URL(String(valor || "").trim(), base);
        if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return null;
        return url;
    } catch {
        return null;
    }
}

function atributo(etiqueta, nombre) {
    const encontrado = new RegExp(`\\s${nombre}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i").exec(etiqueta);
    return encontrado ? (encontrado[1] ?? encontrado[2] ?? encontrado[3] ?? "").trim() : null;
}

function decodificarEntidades(texto) {
    return texto.replace(/&amp;/gi, "&").replace(/&#x2f;/gi, "/").replace(/&#47;/g, "/");
}

function tamanoDeclarado(sizes) {
    if (!sizes) return 0;
    if (/any/i.test(sizes)) return 512;
    return Math.max(0, ...sizes.split(/\s+/).map(par => Number.parseInt(par, 10) || 0));
}

// Lista de lugares donde puede estar el ícono, del mejor al peor.
// Los SVG van al final: no todos se ven bien en un círculo chico y algunos no cargan.
function buscarIconosEnHtml(html, base) {
    const candidatos = [];
    for (const [etiqueta] of String(html || "").matchAll(/<link\b[^>]*>/gi)) {
        const rel = (atributo(etiqueta, "rel") || "").toLowerCase().split(/\s+/);
        const esApple = rel.includes("apple-touch-icon") || rel.includes("apple-touch-icon-precomposed");
        if (!esApple && !rel.includes("icon")) continue;
        const href = atributo(etiqueta, "href");
        const url = href && urlWeb(decodificarEntidades(href), base);
        if (!url) continue;
        const tipo = (atributo(etiqueta, "type") || "").toLowerCase();
        const svg = tipo.includes("svg") || /\.svg(?:$|[?#])/i.test(url.pathname);
        const puntos = (svg ? 0 : 1000) + (esApple ? 180 : Math.min(tamanoDeclarado(atributo(etiqueta, "sizes")) || 32, 512));
        candidatos.push({ url: url.href, puntos });
    }
    const lista = candidatos.sort((a, b) => b.puntos - a.puntos).map(c => c.url);
    const raiz = urlWeb("/favicon.ico", base);
    if (raiz) lista.push(raiz.href);
    return [...new Set(lista)];
}

function tipoDeImagen(datos, tipoServidor = "") {
    if (datos.length > 8 && datos.readUInt32BE(0) === 0x89504e47) return "image/png";
    if (datos.length > 3 && datos[0] === 0xff && datos[1] === 0xd8 && datos[2] === 0xff) return "image/jpeg";
    if (datos.length > 6 && datos.toString("ascii", 0, 3) === "GIF") return "image/gif";
    if (datos.length > 12 && datos.toString("ascii", 0, 4) === "RIFF" && datos.toString("ascii", 8, 12) === "WEBP") return "image/webp";
    if (datos.length > 6 && datos.readUInt16LE(0) === 0 && [1, 2].includes(datos.readUInt16LE(2))) return "image/x-icon";
    const inicio = datos.toString("utf8", 0, Math.min(datos.length, 512)).trimStart().toLowerCase();
    if (/svg/.test(tipoServidor) || inicio.startsWith("<svg") || (inicio.startsWith("<?xml") && inicio.includes("<svg"))) {
        return "image/svg+xml";
    }
    return null;
}

async function leerLimitado(respuesta, maximo) {
    const largo = Number(respuesta.headers.get("content-length") || 0);
    if (largo > maximo) return null;
    const datos = Buffer.from(await respuesta.arrayBuffer());
    return datos.length > maximo ? null : datos;
}

// pedir(url, opciones) => Response (net.fetch / session.fetch).
async function iconoDeSitio(direccion, pedir) {
    const sitio = urlWeb(direccion);
    if (!sitio) return "";
    const opciones = () => ({ credentials: "omit", redirect: "follow", signal: AbortSignal.timeout(ESPERA_MS) });
    let base = sitio.href;
    let html = "";
    try {
        const pagina = await pedir(sitio.href, opciones());
        if (pagina.ok && /html/i.test(pagina.headers.get("content-type") || "")) {
            base = pagina.url || base;
            html = (await leerLimitado(pagina, MAX_HTML))?.toString("utf8") || "";
        }
    } catch { /* se prueba igual con /favicon.ico */ }
    const baseEtiqueta = /<base\b[^>]*>/i.exec(html);
    const baseDeclarada = baseEtiqueta && urlWeb(atributo(baseEtiqueta[0], "href"), base);
    for (const candidato of buscarIconosEnHtml(html, baseDeclarada?.href || base).slice(0, 4)) {
        try {
            const respuesta = await pedir(candidato, opciones());
            if (!respuesta.ok) continue;
            const datos = await leerLimitado(respuesta, MAX_ICONO);
            const tipo = datos?.length ? tipoDeImagen(datos, respuesta.headers.get("content-type") || "") : null;
            if (tipo) return `data:${tipo};base64,${datos.toString("base64")}`;
        } catch { /* probamos el siguiente */ }
    }
    return "";
}

// Completa los íconos que faltan en una pestaña nueva ya cargada.
// La pestaña nueva es una página propia de Patagonia: se le pregunta qué accesos no tienen ícono
// y se le pasa el ícono encontrado. Las páginas web nunca ven esto.
function crearCompletadorIconos({ pedir, urlNuevaPestana, ahora = () => Date.now() }) {
    const enCurso = new Map();
    // Cada script se fija él mismo, adentro de la página, que siga siendo la pestaña nueva:
    // si la persona ya se fue a un sitio web, no se le pregunta ni se le pasa nada.
    const soloEnNuevaPestana = codigo =>
        `(location.protocol + "//" + location.host + location.pathname === ${JSON.stringify(urlNuevaPestana)}) ? (${codigo}) : null`;

    function buscar(direccion) {
        const clave = urlWeb(direccion)?.origin;
        if (!clave) return Promise.resolve("");
        if (!enCurso.has(clave)) {
            const promesa = iconoDeSitio(direccion, pedir).finally(() => enCurso.delete(clave));
            enCurso.set(clave, promesa);
        }
        return enCurso.get(clave);
    }

    async function completar(contenido) {
        if (!contenido || contenido.isDestroyed()) return;
        let faltan;
        try {
            faltan = await contenido.executeJavaScript(soloEnNuevaPestana(`window.PatagoniaNewTab?.accesosSinIcono?.(${REINTENTAR_MS}, ${ahora()}) || []`));
        } catch {
            return;
        }
        if (!Array.isArray(faltan)) return;
        for (const direccion of faltan.slice(0, 8)) {
            if (!urlWeb(direccion)) continue;
            const icono = await buscar(direccion);
            if (contenido.isDestroyed()) return;
            try {
                await contenido.executeJavaScript(soloEnNuevaPestana(`window.PatagoniaNewTab?.ponerIcono?.(${JSON.stringify(direccion)}, ${JSON.stringify(icono)}, ${ahora()})`));
            } catch { /* la pestaña se cerró o cambió de página */ }
        }
    }

    return { completar, buscar };
}

module.exports = { buscarIconosEnHtml, tipoDeImagen, iconoDeSitio, crearCompletadorIconos, REINTENTAR_MS };
