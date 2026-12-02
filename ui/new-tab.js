(() => {
    "use strict";

    const CLAVE_ACCESOS = "patagonia-accesos-rapidos-v1";
    const MAXIMO_ACCESOS = 8;
    // Igual que src/shared/buscadores.js: Brave por defecto, DuckDuckGo de respaldo.
    const BUSQUEDAS = {
        brave: "https://search.brave.com/search?q=",
        duckduckgo: "https://duckduckgo.com/?q="
    };
    const buscador = (() => {
        try {
            const elegido = new URLSearchParams(window.location.search).get("buscador");
            return Object.prototype.hasOwnProperty.call(BUSQUEDAS, elegido) ? elegido : "brave";
        } catch {
            return "brave";
        }
    })();

    // Igual que src/main/navigation.js: "v1.4.2" o "3.14" son búsquedas, no sitios.
    function pareceSitio(texto) {
        if (/^\[[0-9a-f:.]+\](?::\d{1,5})?(?:[/?#]|$)/i.test(texto)) return true;
        const anfitrion = /^([^/?#:\s@]+)(?::\d{1,5})?(?:[/?#]|$)/.exec(texto)?.[1];
        if (!anfitrion) return false;
        if (/^\d+(?:\.\d+){3}$/.test(anfitrion)) return anfitrion.split(".").every(parte => Number(parte) <= 255);
        const partes = anfitrion.split(".");
        return partes.length >= 2 && partes.every(Boolean) && /^(?:\p{L}{2,63}|xn--[a-z0-9-]+)$/iu.test(partes.at(-1));
    }

    function prepararDireccion(valor) {
        const texto = String(valor || "").trim();
        if (!texto) return "";
        if (/^https?:\/\//i.test(texto)) return texto;
        if (/^(?:localhost|(?:[a-z0-9-]+\.)+localhost|127(?:\.\d{1,3}){3}|\[::1\])(?::\d{1,5})?(?:[/?#][^\s]*)?$/i.test(texto)) {
            return `http://${texto}`;
        }
        if (!pareceSitio(texto)) {
            return BUSQUEDAS[buscador] + encodeURIComponent(texto);
        }
        return `https://${texto}`;
    }

    // Mismos nombres en el celu (mobile/lib/src/accesos_rapidos.dart).
    const NOMBRES_CONOCIDOS = {
        youtube: "YouTube", whatsapp: "WhatsApp", github: "GitHub", linkedin: "LinkedIn", chatgpt: "ChatGPT",
        mercadolibre: "Mercado Libre", mercadopago: "Mercado Pago", tiktok: "TikTok"
    };

    function nombreDesdeDireccion(url) {
        const sitio = url.hostname.replace(/^(?:www|web|m|mobile)\./i, "").split(".")[0] || url.hostname;
        const conocido = NOMBRES_CONOCIDOS[sitio.toLowerCase()];
        return (conocido || sitio.charAt(0).toLocaleUpperCase("es") + sitio.slice(1)).slice(0, 24);
    }

    // El nombre es opcional: si no se escribe, se usa el del sitio ("youtube.com" → "YouTube").
    // La dirección tiene que ser un sitio: si es texto para buscar ("clima Sarmiento"),
    // no se guarda un acceso al buscador.
    function normalizarAcceso(nombre, direccion) {
        const texto = String(direccion || "").trim();
        const destino = prepararDireccion(texto);
        if (!/^https?:\/\//i.test(texto) && destino.startsWith(BUSQUEDAS[buscador])) return null;
        try {
            const url = new URL(destino);
            if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || !url.hostname) return null;
            const etiqueta = String(nombre || "").trim().slice(0, 24) || nombreDesdeDireccion(url);
            return { nombre: etiqueta, url: url.href };
        } catch {
            return null;
        }
    }

    // Solo se aceptan íconos guardados como imagen (data:image/...), nunca una dirección externa:
    // así abrir una pestaña nueva no se conecta con ningún sitio.
    function iconoValido(icono) {
        return typeof icono === "string" && icono.length <= 400000 &&
            /^data:image\/(?:png|jpeg|gif|webp|x-icon|svg\+xml);base64,[a-z0-9+/=]+$/i.test(icono) ? icono : "";
    }

    function leerAccesos() {
        try {
            const datos = JSON.parse(localStorage.getItem(CLAVE_ACCESOS) || "[]");
            if (!Array.isArray(datos)) return [];
            return datos.map(dato => {
                const acceso = normalizarAcceso(dato?.nombre, dato?.url);
                if (!acceso) return null;
                const icono = iconoValido(dato.icono);
                if (icono) acceso.icono = icono;
                if (Number.isFinite(dato.iconoIntentado)) acceso.iconoIntentado = dato.iconoIntentado;
                return acceso;
            }).filter(Boolean).slice(0, MAXIMO_ACCESOS);
        } catch {
            return [];
        }
    }

    function guardarAccesos(lista) {
        localStorage.setItem(CLAVE_ACCESOS, JSON.stringify(lista.slice(0, MAXIMO_ACCESOS)));
    }

    const formularioBusqueda = document.getElementById("busquedaPrincipal");
    const consulta = document.getElementById("consultaPrincipal");
    const contenedor = document.getElementById("accesosRapidos");
    const botonAgregar = document.getElementById("agregarAcceso");
    const dialogo = document.getElementById("dialogoAcceso");
    const formularioAcceso = document.getElementById("formularioAcceso");
    const nombreAcceso = document.getElementById("nombreAcceso");
    const urlAcceso = document.getElementById("urlAcceso");
    const errorAcceso = document.getElementById("errorAcceso");
    const estadoAccesos = document.getElementById("estadoAccesos");
    const pistaAccesos = document.getElementById("pistaAccesos");
    let accesos = leerAccesos();

    function inicial(nombre) {
        return [...nombre.trim()][0]?.toLocaleUpperCase("es") || "↗";
    }

    // Color fijo por sitio para la letra, mientras no hay ícono.
    function colorDe(texto) {
        let suma = 0;
        for (const letra of texto) suma = (suma * 31 + letra.codePointAt(0)) % 360;
        return `hsl(${suma} 45% 40%)`;
    }

    function ponerLetra(icono, acceso) {
        icono.textContent = inicial(acceso.nombre);
        icono.classList.add("con-letra");
        icono.style.setProperty("--color-letra", colorDe(new URL(acceso.url).hostname));
    }

    function quitarAcceso(acceso) {
        const actuales = leerAccesos();
        const posicion = actuales.findIndex(dato => dato.url === acceso.url && dato.nombre === acceso.nombre);
        if (posicion === -1) { accesos = actuales; renderizarAccesos(); return; }
        actuales.splice(posicion, 1);
        try {
            guardarAccesos(actuales);
            accesos = actuales;
            estadoAccesos.textContent = `Se quitó "${acceso.nombre}".`;
            renderizarAccesos();
            botonAgregar.focus();
        } catch { estadoAccesos.textContent = "No se pudo guardar el cambio. El acceso sigue disponible."; }
    }

    function crearAcceso(acceso) {
        const caja = document.createElement("div");
        caja.className = "acceso-personalizado";

        const enlace = document.createElement("a");
        enlace.className = "acceso-rapido";
        enlace.href = acceso.url;
        enlace.title = `${acceso.nombre}\n${acceso.url}`;

        const icono = document.createElement("span");
        icono.className = "icono-acceso";
        icono.setAttribute("aria-hidden", "true");
        if (acceso.icono) {
            const imagen = document.createElement("img");
            imagen.alt = "";
            imagen.src = acceso.icono;
            imagen.addEventListener("error", () => {
                imagen.remove();
                ponerLetra(icono, acceso);
            });
            icono.append(imagen);
        } else {
            ponerLetra(icono, acceso);
        }

        const etiqueta = document.createElement("span");
        etiqueta.className = "nombre-acceso";
        etiqueta.textContent = acceso.nombre;
        enlace.append(icono, etiqueta);
        enlace.addEventListener("contextmenu", evento => {
            evento.preventDefault();
            quitarAcceso(acceso);
        });

        const quitar = document.createElement("button");
        quitar.type = "button";
        quitar.className = "quitar-acceso";
        quitar.setAttribute("aria-label", `Quitar ${acceso.nombre}`);
        quitar.title = "Quitar";
        quitar.textContent = "×";
        quitar.addEventListener("click", () => quitarAcceso(acceso));

        caja.append(enlace, quitar);
        return caja;
    }

    function renderizarAccesos() {
        contenedor.querySelectorAll(".acceso-personalizado").forEach(elemento => elemento.remove());
        accesos.forEach(acceso => contenedor.insertBefore(crearAcceso(acceso), botonAgregar));
        botonAgregar.hidden = accesos.length >= MAXIMO_ACCESOS;
        pistaAccesos.hidden = accesos.length > 0;
    }

    // Lo usa Patagonia (el proceso principal) para completar los íconos. Las páginas web no lo
    // pueden usar: esta pestaña es un archivo propio y Patagonia revisa la dirección antes de llamar.
    function accesosSinIcono(reintentarMs, ahora) {
        return leerAccesos()
            .filter(acceso => !acceso.icono && !(acceso.iconoIntentado > ahora - reintentarMs))
            .map(acceso => acceso.url);
    }

    function ponerIcono(direccion, icono, ahora) {
        const actuales = leerAccesos();
        const valido = iconoValido(icono);
        let cambio = false;
        for (const acceso of actuales) {
            if (acceso.url !== direccion || acceso.icono) continue;
            if (valido) acceso.icono = valido;
            else acceso.iconoIntentado = ahora;
            cambio = true;
        }
        if (!cambio) return false;
        try {
            guardarAccesos(actuales);
        } catch {
            return false;
        }
        accesos = actuales;
        renderizarAccesos();
        return true;
    }

    // Avisa a Patagonia que hay un acceso nuevo sin ícono (cambia solo la parte después de "#").
    function pedirIconos() {
        try {
            history.replaceState(history.state, "", `${location.pathname}${location.search}#iconos-${Date.now()}`);
        } catch { /* el ícono se busca la próxima vez que se abra una pestaña nueva */ }
    }

    formularioBusqueda.addEventListener("submit", evento => {
        evento.preventDefault();
        const destino = prepararDireccion(consulta.value);
        if (destino) window.location.assign(destino);
    });

    botonAgregar.addEventListener("click", () => {
        errorAcceso.textContent = "";
        formularioAcceso.reset();
        dialogo.showModal();
        urlAcceso.focus();
    });

    function cerrarDialogo() { dialogo.close(); }
    document.getElementById("cancelarAcceso").addEventListener("click", cerrarDialogo);
    document.getElementById("cancelarAccesoSuperior").addEventListener("click", cerrarDialogo);

    formularioAcceso.addEventListener("submit", evento => {
        evento.preventDefault();
        const acceso = normalizarAcceso(nombreAcceso.value, urlAcceso.value);
        if (!acceso || !String(urlAcceso.value).trim()) {
            errorAcceso.textContent = "Escribí una dirección web, por ejemplo youtube.com.";
            return;
        }
        const actuales = leerAccesos();
        if (actuales.length >= MAXIMO_ACCESOS) {
            errorAcceso.textContent = `Ya tenés ${MAXIMO_ACCESOS} accesos. Quitá uno antes de agregar otro.`;
            accesos = actuales;
            renderizarAccesos();
            return;
        }
        if (actuales.some(dato => dato.url === acceso.url)) {
            errorAcceso.textContent = "Ese sitio ya está en tus accesos.";
            return;
        }
        try {
            guardarAccesos([...actuales, acceso]);
            accesos = [...actuales, acceso];
            estadoAccesos.textContent = `Se agregó "${acceso.nombre}".`;
            renderizarAccesos();
            cerrarDialogo();
            pedirIconos();
        } catch { errorAcceso.textContent = "No se pudo guardar el acceso. Volvé a intentarlo."; }
    });

    window.addEventListener("storage", evento => {
        if (evento.key !== null && evento.key !== CLAVE_ACCESOS) return;
        accesos = leerAccesos();
        renderizarAccesos();
    });

    // Modo incógnito: aviso de qué hace y qué no.
    try {
        if (new URLSearchParams(window.location.search).get("incognito") === "1") {
            document.getElementById("avisoIncognito").hidden = false;
            document.body.classList.add("incognito");
            document.title = "Nueva pestaña de incógnito";
            document.getElementById("estadoDatos").textContent = "Incógnito: se borra todo al cerrar";
        }
    } catch { /* sin aviso */ }

    window.PatagoniaNewTab = { prepararDireccion, normalizarAcceso, accesosSinIcono, ponerIcono };
    renderizarAccesos();
})();
