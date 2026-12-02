const {
    PAGINA_INICIO
} = require("../shared/constants");
const { urlBusqueda } = require("../shared/buscadores");

// "v1.4.2" o "3.14" son búsquedas, no sitios. Un sitio termina en letras (.com, .ar)
// y una IP lleva cuatro números de 0 a 255. Lo mismo en ui/new-tab.js y en el celu
// (mobile/lib/src/navigation_input.dart).
function pareceSitio(texto) {
    if (/^\[[0-9a-f:.]+\](?::\d{1,5})?(?:[/?#]|$)/i.test(texto)) return true;
    const anfitrion = /^([^/?#:\s@]+)(?::\d{1,5})?(?:[/?#]|$)/.exec(texto)?.[1];
    if (!anfitrion) return false;
    if (/^\d+(?:\.\d+){3}$/.test(anfitrion)) return anfitrion.split(".").every(parte => Number(parte) <= 255);
    const partes = anfitrion.split(".");
    return partes.length >= 2 && partes.every(Boolean) && /^(?:\p{L}{2,63}|xn--[a-z0-9-]+)$/iu.test(partes.at(-1));
}

function prepararDireccion(direccion) {
    const texto = String(
        direccion || ""
    ).trim();

    if (!texto) {
        return PAGINA_INICIO;
    }

    if (texto.toLowerCase() === "about:blank") return "about:blank";

    if (/^https?:\/\//i.test(texto)) {
        return texto;
    }

    // Los servidores de desarrollo locales suelen usar HTTP y un puerto.
    if (/^(?:localhost|(?:[a-z0-9-]+\.)+localhost|127(?:\.\d{1,3}){3}|\[::1\])(?::\d{1,5})?(?:[/?#][^\s]*)?$/i.test(texto)) {
        return `http://${texto}`;
    }

    if (!pareceSitio(texto)) {
        return urlBusqueda(texto);
    }

    return `https://${texto}`;
}

function obtenerContenido(pestana) {
    // La vista puede perder webContents al destruirse la página, incluso
    // mientras la pestaña aún forma parte de la sesión que se está cerrando.
    const contenido = pestana?.vista?.webContents;
    return contenido && !contenido.isDestroyed() ? contenido : null;
}

function estadoNavegacion(pestana) {
    const historial = obtenerContenido(pestana)?.navigationHistory;
    return {
        puedeRetroceder: Boolean(historial?.canGoBack()),
        puedeAvanzar: Boolean(historial?.canGoForward())
    };
}

function navegar(pestana, direccion) {
    const contenido = obtenerContenido(pestana);
    if (!contenido) return;

    return contenido.loadURL(
        prepararDireccion(direccion)
    ).catch(() => {
        // did-fail-load muestra el error en la interfaz de la pestaña.
    });
}

function atras(pestana) {
    const historial =
        obtenerContenido(pestana)?.navigationHistory;

    if (historial?.canGoBack()) {
        historial.goBack();
    }
}

function adelante(pestana) {
    const historial =
        obtenerContenido(pestana)?.navigationHistory;

    if (historial?.canGoForward()) {
        historial.goForward();
    }
}

function recargar(pestana) {
    if (pestana?.errorCarga) {
        return navegar(pestana, pestana.errorCarga.url);
    }
    // Pantalla del escudo: recargar vuelve a revisar la dirección (y la vuelve a frenar).
    if (pestana?.peligro) return navegar(pestana, pestana.peligro.url);
    obtenerContenido(pestana)?.reload();
}

function detener(pestana) {
    const contenido = obtenerContenido(pestana);
    if (!contenido || !contenido.isLoading()) return false;
    contenido.stop();
    pestana.cargando = false;
    // Una navegación cancelada puede dejar visible la página anterior.
    if (!pestana.errorCarga) pestana.url = contenido.getURL() || "about:blank";
    return true;
}

function irAInicio(pestana) {
    return navegar(pestana, PAGINA_INICIO);
}

module.exports = {
    prepararDireccion,
    navegar,
    atras,
    adelante,
    recargar,
    detener,
    obtenerContenido,
    estadoNavegacion,
    irAInicio
};
