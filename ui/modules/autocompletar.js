// La barra de direcciones recuerda los sitios que ya visitaste: escribís "you" y
// completa "youtube.com" (lo agregado queda marcado; si seguís escribiendo, se reemplaza).
// Usa solo el historial guardado en el equipo, nada sale a internet.
// Lo mismo hace el celu (mobile/lib/src/autocompletar_direccion.dart); las pruebas usan los mismos casos.
(function () {
    const MAXIMO_SITIOS = 300;

    // De la lista del historial (lo más nuevo primero) arma los sitios, el más visitado primero.
    function sitiosDe(historial) {
        const sitios = new Map();
        (Array.isArray(historial) ? historial : []).forEach((visita, orden) => {
            let url;
            try { url = new URL(visita && visita.url); } catch { return; }
            if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || !url.host) return;
            const anfitrion = url.host.toLowerCase();
            const clave = anfitrion.replace(/^www\./, "");
            const sitio = sitios.get(clave);
            if (sitio) { sitio.visitas += 1; return; }
            sitios.set(clave, { clave, url: `${url.protocol}//${anfitrion}/`, visitas: 1, orden });
        });
        return [...sitios.values()]
            .sort((a, b) => b.visitas - a.visitas || a.orden - b.orden)
            .slice(0, MAXIMO_SITIOS)
            .map(({ clave, url }) => ({ clave, url }));
    }

    // Devuelve { texto, url } con la dirección completa, o null si no hay nada que completar.
    // Solo completa el nombre del sitio: si escribiste espacios, una barra o "://", es otra cosa.
    function completar(escrito, sitios) {
        const texto = String(escrito || "");
        if (!texto || /[\s/\\?#@]/.test(texto) || texto.includes("://")) return null;
        const buscado = texto.toLowerCase();
        const conWww = buscado.startsWith("www.");
        for (const sitio of Array.isArray(sitios) ? sitios : []) {
            const candidato = conWww ? `www.${sitio.clave}` : sitio.clave;
            if (candidato.length > buscado.length && candidato.startsWith(buscado)) {
                return { texto: texto + candidato.slice(buscado.length), url: sitio.url };
            }
        }
        return null;
    }

    const api = { sitiosDe, completar };
    if (typeof window !== "undefined") window.PatagoniaAutocompletar = api;
    if (typeof module !== "undefined") module.exports = api;
})();
