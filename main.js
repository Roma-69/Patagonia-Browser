const {
    app,
    BrowserWindow,
    WebContentsView,
    ipcMain,
    session,
    shell,
    dialog,
    Menu,
    nativeImage,
    clipboard,
    autoUpdater,
    net,
    desktopCapturer,
    webContents
} = require("electron");

const eventoInstalador = typeof process !== "undefined" ? (process.argv || [])[1] : undefined;
// Versión de Microsoft Store (MSIX): la instala y actualiza Windows, no Squirrel.
const esTienda = typeof process !== "undefined" && Boolean(process.windowsStore);
if (!esTienda && typeof eventoInstalador === "string" && eventoInstalador.startsWith("--squirrel-") && process.platform === "win32") {
    // Registrar o quitar Patagonia de la lista de navegadores de Windows.
    require("./src/main/defaultBrowser").atenderEventoInstalador(
        process.argv,
        require("./src/main/webApps").ejecutableEstable(process.execPath)
    );
}

if (!esTienda && require("electron-squirrel-startup")) {
    app.quit();
    return;
}

const {
    ALTURA_BARRA,
    ALTURA_BUSQUEDA,
    ALTURA_TRADUCCION,
    ANCHO_BARRA_LATERAL,
    PAGINA_INICIO
} = require("./src/shared/constants");

const {
    prepararDireccion,
    navegar,
    atras,
    adelante,
    recargar,
    detener,
    obtenerContenido,
    estadoNavegacion
} = require("./src/main/navigation");

const path = require("path");
const fs = require("node:fs");
const { pathToFileURL } = require("node:url");
const { crearIPCInterfaz, protegerInterfaz } = require("./src/main/security");
const { registrarAtajos } = require("./src/main/shortcuts");
const { registrarConfiguracion } = require("./src/main/settings");
const { registrarSonidoViento, esBusquedaEscrita } = require("./src/main/sonidoViento");
const { registrarInstanciaUnica, registrarCierre, cerrarContenido } = require("./src/main/lifecycle");
const { registrarAperturas, PREFERENCIAS_WEB } = require("./src/main/newWindows");
const { crearEnlacesExternos } = require("./src/main/enlacesExternos");
const { crearBusqueda } = require("./src/main/find");
const { crearMotor: crearMotorTraductor, paresDisponibles } = require("./src/main/translator/motor");
const { crearPreferencias: crearPreferenciasTraductor } = require("./src/main/translator/preferencias");
const { crearGestorTraduccion } = require("./src/main/translator/gestor");
const { registrarMenu } = require("./src/main/menu");
const { registrarPermisos } = require("./src/main/permissions");
const { crearPestanasCerradas } = require("./src/main/closedTabs");
const { registrarSesiones, crearInstantanea } = require("./src/main/sessions");
const { registrarDescargas } = require("./src/main/downloads");
const { registrarHistorial } = require("./src/main/history");
const { registrarFavoritos } = require("./src/main/bookmarks");
const { registrarErroresCarga } = require("./src/main/loadErrors");
const { crearProteccion } = require("./src/main/adblocker");
const { crearEscudoPC } = require("./src/main/escudo");
const { obtenerHTMLPagina, MAX_ELEMENTOS } = require("./src/main/pageSnapshot");
const {
    extraerURLApp,
    urlAppValida,
    prepararIcono,
    ejecutableEstable,
    crearAccesoDirecto,
    crearVentanaApp
} = require("./src/main/webApps");
const { registrarMenuContextual } = require("./src/main/contextMenu");
const { elegirBuscador, buscadorActual, esURLDeBusqueda } = require("./src/shared/buscadores");
const navegadorPredeterminado = require("./src/main/defaultBrowser");
const zoom = require("./src/main/zoom");
const { crearActualizador, instaladoConSquirrel } = require("./src/main/updater");
const {
    Readability
} = require("@mozilla/readability");

const {
    JSDOM
} = require("jsdom");

const { resolverIA } = require("./src/shared/tuIA");
const { crearCompletadorIconos } = require("./src/main/iconosAccesos");

let ventanaPrincipal;
let pestanas = [];
let idPestanaActiva = null;
let siguienteId = 1;
let barraLateralAbierta = false;
let observarVisitas;
let gestorSesion;
let sesionInicial;
let restaurandoSesion = true;
let cerrandoVentana = false;
let gestorConfiguracion;
let gestorDescargas;
let gestorPermisos;
let gestorFavoritos;
let gestorProteccion;
let modoChicos;
// Modo incógnito: una sesión en memoria, aparte de la normal. Se crea con la primera
// pestaña de incógnito y se vacía cuando se cierra la última.
const PARTICION_INCOGNITO = "patagonia-incognito";
let sesionIncognito = null;
let gestorPermisosIncognito = null;
let escudo;
let actualizador;
const enlacesPendientes = [];
const ventanasApp = new Set();
const pestañasCerradas = crearPestanasCerradas();
const cierresSolicitados = new Set();
const ipcInterfaz = crearIPCInterfaz(ipcMain, () => ventanaPrincipal);
const sonidoViento = registrarSonidoViento({
    ipcMain,
    obtenerVentana: () => ventanaPrincipal,
    activo: () => gestorConfiguracion?.estado().sonidoViento !== false
});
const RUTA_NUEVA_PESTANA = path.join(__dirname, "ui", "new-tab.html");
const URL_NUEVA_PESTANA = pathToFileURL(RUTA_NUEVA_PESTANA).href;
const RUTA_ICONO = path.join(__dirname, "assets", "patagonia-oficial.ico");

// En la Store, Windows usa la identidad del paquete MSIX.
if (!esTienda) app.setAppUserModelId?.("com.squirrel.PatagoniaBrowser.PatagoniaBrowser");
if (typeof app.userAgentFallback === "string") {
    app.userAgentFallback = require("./src/main/userAgent").limpiarUserAgent(app.userAgentFallback);
}
if (typeof app.setPath === "function") {
    const perfilEstable = path.join(app.getPath("appData"), "patagonia-browser-main");
    fs.mkdirSync(perfilEstable, { recursive: true });
    app.setPath("userData", perfilEstable);
}
const gestorBusqueda = crearBusqueda({
    obtenerContenido: () => obtenerContenido(obtenerPestanaActiva()),
    notificar: (estado, enfocar) => {
        if (!ventanaPrincipal || ventanaPrincipal.isDestroyed()) return;
        ajustarVista();
        if (enfocar) ventanaPrincipal.webContents.focus();
        ventanaPrincipal.webContents.send("estado-busqueda", { ...estado, enfocar });
    }
});
// Traductor de páginas: corre en este equipo con el motor de Firefox Translations.
const paresTraductor = paresDisponibles();
// Los demás idiomas (portugués, francés, alemán, italiano) se bajan de Mozilla la primera vez.
let modelosTraductor = null;
const modelosDelTraductor = () => modelosTraductor ??= require("./src/main/translator/modelos").crearModelos({
    carpetaIncluida: require("./src/main/translator/motor").CARPETA_MODELOS,
    carpetaDescargas: () => path.join(app.getPath("userData"), "traductor-idiomas"),
    pedir: (url, opciones) => net.fetch(url, opciones)
});
const motorTraductor = crearMotorTraductor({ cargarModelo: par => modelosDelTraductor().leer(par) });
const preferenciasTraductor = crearPreferenciasTraductor(() => path.join(app.getPath("userData"), "traductor.json"));
const gestorTraduccion = crearGestorTraduccion({
    motor: motorTraductor,
    preferencias: preferenciasTraductor,
    pares: () => paresTraductor,
    modelos: {
        // soportado() no mira el disco: la barra del traductor no tiene que esperar nada.
        soportado: require("./src/main/translator/modelos").soportado,
        preparar: (...a) => modelosDelTraductor().preparar(...a)
    },
    obtenerContenido: () => obtenerContenido(obtenerPestanaActiva()),
    notificar: estado => {
        if (!ventanaPrincipal || ventanaPrincipal.isDestroyed()) return;
        ajustarVista();
        ventanaPrincipal.webContents.send("estado-traduccion", estado);
    }
});

function paginaInicio() {
    return gestorConfiguracion?.estado().inicio || PAGINA_INICIO;
}

// Login de Google: cómo se presenta Patagonia (ver googleLogin.js) y aviso claro
// si Google igual no deja entrar, con la opción de abrirlo en otro navegador.
const modoLoginGoogle = require("./src/main/googleLogin").modoLogin();
ipcMain.on("patagonia-modo-login", evento => { evento.returnValue = modoLoginGoogle; });
ipcMain.on("patagonia-ua-login", evento => { evento.returnValue = require("./src/main/googleLogin").userAgentElectron(); });
const avisoLoginGoogle = process.platform === "win32"
    ? require("./src/main/loginBloqueado").crearAvisoLoginBloqueado({
        dialog,
        obtenerVentana: () => ventanaPrincipal,
        existe: ruta => { try { return fs.statSync(ruta).isFile(); } catch { return false; } },
        abrirPrograma: (ruta, argumentos) => {
            try {
                require("node:child_process").spawn(ruta, argumentos, { detached: true, stdio: "ignore" }).unref();
            } catch (error) {
                console.error("No se pudo abrir el otro navegador:", error.message);
            }
        }
    })
    : null;

// Enlaces que abren una aplicación del equipo (claude://, zoommtg://, mailto:…).
const enlacesExternos = crearEnlacesExternos({
    shell,
    dialog,
    obtenerVentana: () => ventanaPrincipal
});

// Íconos de los accesos rápidos: se buscan una sola vez, en una sesión aparte y sin cookies.
let sesionIconos = null;
const iconosAccesos = crearCompletadorIconos({
    urlNuevaPestana: URL_NUEVA_PESTANA,
    pedir: (url, opciones) => (sesionIconos ??= session.fromPartition("patagonia-iconos-accesos", { cache: false })).fetch(url, opciones)
});

function esNuevaPestanaPatagonia(url) {
    // La pestaña nueva lleva el buscador elegido en la dirección (?buscador=brave).
    return typeof url === "string" && url.split(/[?#]/)[0] === URL_NUEVA_PESTANA;
}

function direccionNuevaPestana(incognito = false) {
    return `${URL_NUEVA_PESTANA}?buscador=${encodeURIComponent(buscadorActual())}${incognito ? "&incognito=1" : ""}`;
}

function irAInicio() {
    navegar(obtenerPestanaActiva(), paginaInicio());
}

function detenerCargaActiva() {
    const pestana = obtenerPestanaActiva();
    if (!detener(pestana)) return;
    if (esNuevaPestanaPatagonia(obtenerContenido(pestana)?.getURL())) {
        pestana.url = "";
        pestana.interna = true;
    }
    enviarURLActual();
    enviarPestanas();
}

function cambiarPestana(desplazamiento) {
    if (!pestanas.length) return;
    const indice = pestanas.findIndex(pestana => pestana.id === idPestanaActiva);
    activarPestana(pestanas[(indice + desplazamiento + pestanas.length) % pestanas.length].id);
}

function accionesNavegacion() {
    return {
        direccion: () => {
            ventanaPrincipal.webContents.focus();
            ventanaPrincipal.webContents.send("enfocar-direccion");
        },
        nueva: () => crearPestana(),
        nuevaIncognito: () => crearPestana(null, { incognito: true }),
        reabrir: reabrirUltimaPestana,
        cerrar: () => cerrarPestana(idPestanaActiva),
        recargar: () => recargar(obtenerPestanaActiva()),
        detener: detenerCargaActiva,
        atras: () => atras(obtenerPestanaActiva()),
        adelante: () => adelante(obtenerPestanaActiva()),
        inicio: irAInicio,
        buscar: () => gestorBusqueda.abrir(),
        buscarSiguiente: () => gestorBusqueda.siguiente(),
        buscarAnterior: () => gestorBusqueda.siguiente(false),
        cerrarBusqueda: () => {
            if (!gestorBusqueda.estado().abierta) return false;
            gestorBusqueda.cerrar();
            obtenerContenido(obtenerPestanaActiva())?.focus();
            return true;
        },
        cerrarVentana: () => ventanaPrincipal.close(),
        siguiente: () => cambiarPestana(1),
        anterior: () => cambiarPestana(-1),
        zoomMas: () => zoomActiva(1),
        zoomMenos: () => zoomActiva(-1),
        zoomNormal: () => zoomActiva(0),
        imprimir: () => zoom.imprimir(obtenerContenido(obtenerPestanaActiva()))
    };
}

function enviarActualizacion(estado = actualizador?.estado()) {
    if (!estado || !ventanaPrincipal || ventanaPrincipal.isDestroyed()) return;
    ventanaPrincipal.webContents.send("estado-actualizacion", estado);
}

function enviarZoom() {
    if (!ventanaPrincipal || ventanaPrincipal.isDestroyed()) return;
    const contenido = obtenerContenido(obtenerPestanaActiva());
    const factor = typeof contenido?.getZoomFactor === "function" ? contenido.getZoomFactor() : 1;
    ventanaPrincipal.webContents.send("zoom-actualizado", zoom.porcentaje(factor));
}

// Letra grande: las páginas abren al 125 % (si el usuario no cambió el zoom).
const ZOOM_LETRA_GRANDE = 1.25;
function letraGrandeActiva() {
    return gestorConfiguracion?.estado().letraGrande === true;
}
function aplicarLetraGrande(contenido) {
    if (!contenido || contenido.isDestroyed() || typeof contenido.getZoomFactor !== "function") return;
    if (!/^https?:/i.test(contenido.getURL?.() || "")) return;
    const factor = contenido.getZoomFactor();
    if (letraGrandeActiva() && Math.abs(factor - 1) < 0.001) contenido.setZoomFactor(ZOOM_LETRA_GRANDE);
    else if (!letraGrandeActiva() && Math.abs(factor - ZOOM_LETRA_GRANDE) < 0.001) contenido.setZoomFactor(1);
}
function aplicarLetraGrandeATodas() {
    for (const pestana of pestanas) aplicarLetraGrande(obtenerContenido(pestana));
    for (const ventana of ventanasApp) if (!ventana.isDestroyed()) aplicarLetraGrande(ventana.webContents);
    enviarZoom();
}

// Modo lectura: saca la nota de la página y la muestra limpia en otra ventana.
async function abrirModoLectura(contenido) {
    const lectura = require("./src/main/lectura");
    try {
        const datos = await obtenerHTMLPagina(contenido);
        const dom = new JSDOM(datos.html, { url: datos.url });
        let articulo;
        try {
            articulo = new Readability(dom.window.document, { maxElemsToParse: MAX_ELEMENTOS }).parse();
        } finally { dom.window.close(); }
        if (!articulo?.content || (articulo.textContent || "").trim().length < 200) {
            throw new Error("Esta página no tiene una nota o artículo para leer.");
        }
        const titulo = articulo.title || datos.titulo || "Sin título";
        const html = lectura.paginaLectura({
            titulo,
            sitio: articulo.siteName || new URL(datos.url).hostname.replace(/^www\./, ""),
            contenido: lectura.limpiarArticulo(articulo.content, datos.url, JSDOM),
            letraGrande: letraGrandeActiva()
        });
        lectura.crearVentanaLectura({ BrowserWindow, html, titulo, icono: RUTA_ICONO, abrirEnNavegador });
    } catch (error) {
        const ventana = ventanaPrincipal && !ventanaPrincipal.isDestroyed() ? ventanaPrincipal : undefined;
        const opciones = {
            type: "info", title: "Modo lectura", message: "No se pudo abrir el modo lectura.",
            detail: error?.message || "Probá de nuevo cuando la página termine de cargar."
        };
        (ventana ? dialog.showMessageBox(ventana, opciones) : dialog.showMessageBox(opciones)).catch(() => {});
    }
}

function zoomActiva(direccion) {
    zoom.cambiarZoom(obtenerContenido(obtenerPestanaActiva()), direccion);
    enviarZoom();
}

function conectarAtajos(contenido) {
    registrarAtajos(contenido, accionesNavegacion());
}

function recordarSesion() {
    // Las pestañas de incógnito no se guardan para la próxima vez.
    if (!restaurandoSesion && !cerrandoVentana) gestorSesion?.actualizar(pestanas.filter(pestana => !pestana.incognito), idPestanaActiva);
}

function obtenerPestanaActiva() {
    return pestanas.find(
        (pestana) => pestana.id === idPestanaActiva
    );
}

function obtenerURLPrincipal(idContenido) {
    for (const pestana of pestanas) {
        const contenido = obtenerContenido(pestana);
        if (contenido && contenido.id === idContenido) return contenido.getURL() || pestana.url;
    }
    return "";
}

function ajustarVista() {
    const pestanaActiva = obtenerPestanaActiva();

    if (cerrandoVentana || !ventanaPrincipal || ventanaPrincipal.isDestroyed() || !obtenerContenido(pestanaActiva)) {
        return;
    }

    const [ancho, alto] =
        ventanaPrincipal.getContentSize();

    // Pantalla completa de un video (YouTube, etc.): la página ocupa toda la ventana.
    if (pestanaActiva.pantallaCompleta) {
        pestanaActiva.vista.setBounds({ x: 0, y: 0, width: ancho, height: alto });
        return;
    }

    const anchoLateral = barraLateralAbierta
        ? ANCHO_BARRA_LATERAL
        : 0;
    const alturaSuperior = ALTURA_BARRA + (gestorBusqueda.estado().abierta ? ALTURA_BUSQUEDA : 0) +
        (gestorTraduccion.visible() ? ALTURA_TRADUCCION : 0);

    pestanaActiva.vista.setBounds({
        x: 0,
        y: alturaSuperior,
        width: Math.max(
            0,
            ancho - anchoLateral
        ),
        height: Math.max(
            0,
            alto - alturaSuperior
        )
    });
}

function enviarEstadoBarraLateral() {
    if (
        !ventanaPrincipal ||
        ventanaPrincipal.isDestroyed()
    ) {
        return;
    }

    ventanaPrincipal.webContents.send(
        "estado-barra-lateral",
        barraLateralAbierta
    );
}

function enviarEstadoProteccion() {
    if (!ventanaPrincipal || ventanaPrincipal.isDestroyed() || !gestorProteccion) return;
    const pestana = obtenerPestanaActiva();
    const contenido = pestana?.vista?.webContents;
    const contenidoDisponible = contenido && !contenido.isDestroyed();
    const url = contenidoDisponible
        ? contenido.getURL()
        : pestana?.url || "";
    ventanaPrincipal.webContents.send(
        "proteccion-actualizada",
        gestorProteccion.estado(contenidoDisponible ? contenido.id : 0, url)
    );
}

function enviarPestanas() {
    recordarSesion();
    if (
        !ventanaPrincipal ||
        ventanaPrincipal.isDestroyed()
    ) {
        return;
    }

    const datosPestanas = pestanas.map(
        (pestana) => ({
            id: pestana.id,
            titulo: pestana.titulo,
            url: pestana.url,
            favicon: pestana.favicon,
            cargando: pestana.cargando,
            ...estadoNavegacion(pestana),
            errorCarga: pestana.errorCarga || null,
            incognito: Boolean(pestana.incognito),
            peligro: pestana.peligro
                ? { url: pestana.peligro.url, motivo: pestana.peligro.motivo, marca: pestana.peligro.marca || "", sitio: pestana.peligro.sitio }
                : null,
            activa:
                pestana.id === idPestanaActiva
        })
    );

    ventanaPrincipal.webContents.send(
        "pestanas-actualizadas",
        datosPestanas
    );
}

function enviarURLActual() {
    const pestanaActiva =
        obtenerPestanaActiva();

    if (
        pestanaActiva &&
        ventanaPrincipal &&
        !ventanaPrincipal.isDestroyed()
    ) {
        ventanaPrincipal.webContents.send( 
            "url-actualizada",
            pestanaActiva.url
        );
}
}        
// Todo lo que necesita una sesión de páginas: permisos, compartir pantalla, fotos
// limpias y el arreglo del login de Google (con el modo chicos).
function prepararSesionPaginas(sesion) {
    const permisos = registrarPermisos({
        sesion,
        dialog,
        obtenerVentana: () => ventanaPrincipal,
        esPestanaPropia: contenido => pestanas.some(pestana => pestana.vista.webContents === contenido),
        esPestanaActiva: contenido => obtenerPestanaActiva()?.vista.webContents === contenido
    });
    require("./src/main/compartirPantalla").registrarCompartirPantalla({
        sesion,
        desktopCapturer,
        dialog,
        webContents,
        obtenerVentana: () => ventanaPrincipal,
        esPestanaPropia: contenido => pestanas.some(pestana => pestana.vista.webContents === contenido),
        esPestanaActiva: contenido => obtenerPestanaActiva()?.vista.webContents === contenido,
        origenSeguro: require("./src/main/permissions").origenSeguro
    });
    // Fotos limpias: las fotos que se suben pierden los datos escondidos (GPS, FBMD...).
    sesion.registerPreloadScript?.({
        id: "patagonia-fotos-limpias",
        type: "frame",
        filePath: path.join(__dirname, "src", "main", "fotosLimpias.js")
    });
    // YouTube sin anuncios desde el primer video: los filtros entran antes que la página.
    sesion.registerPreloadScript?.({
        id: "patagonia-youtube",
        type: "frame",
        filePath: path.join(__dirname, "src", "main", "youtubePreload.js")
    });
    require("./src/main/googleLogin").instalarLoginGoogle({
        app,
        sesion,
        userAgentNormal: () => app.userAgentFallback,
        extras: [modoChicos.ajustarCabeceras],
        modo: modoLoginGoogle
    });
    return permisos;
}

function obtenerSesionIncognito() {
    if (sesionIncognito) return sesionIncognito;
    // Sin "persist:": nada se guarda en el disco.
    sesionIncognito = session.fromPartition(PARTICION_INCOGNITO, { cache: false });
    gestorPermisosIncognito = prepararSesionPaginas(sesionIncognito);
    gestorDescargas?.agregarSesion?.(sesionIncognito, { privada: true });
    gestorProteccion?.agregarSesion?.(sesionIncognito);
    return sesionIncognito;
}

// Al cerrar la última pestaña de incógnito se borra todo: cuentas abiertas,
// cookies, lo guardado por las páginas, caché y permisos dados.
function vaciarIncognitoSiTermino() {
    if (!sesionIncognito || pestanas.some(pestana => pestana.incognito)) return;
    const sesion = sesionIncognito;
    gestorDescargas?.olvidarPrivadas?.();
    Promise.allSettled([
        sesion.clearStorageData(),
        sesion.clearCache(),
        sesion.clearAuthCache?.(),
        sesion.clearHostResolverCache?.()
    ]).then(resultados => {
        for (const resultado of resultados) {
            if (resultado.status === "rejected") console.error("No se pudo vaciar el modo incógnito:", resultado.reason?.message);
        }
    });
}

// ---- Pantalla completa de videos ----
// La página pide pantalla completa (botón ⛶ de YouTube): la ventana pasa a pantalla
// completa y la pestaña tapa todo (barra de Patagonia y barra de tareas de Windows).
let ventanaYaEstabaCompleta = false;
let pantallaCompletaNuestra = false;

function entrarPantallaCompleta(pestana) {
    if (!ventanaPrincipal || ventanaPrincipal.isDestroyed() || pestana.id !== idPestanaActiva) return;
    if (!pantallaCompletaNuestra) {
        ventanaYaEstabaCompleta = ventanaPrincipal.isFullScreen();
        pantallaCompletaNuestra = true;
        if (!ventanaYaEstabaCompleta) ventanaPrincipal.setFullScreen(true);
    }
    ajustarVista();
}

function salirPantallaCompleta() {
    if (!ventanaPrincipal || ventanaPrincipal.isDestroyed()) return;
    if (pantallaCompletaNuestra) {
        pantallaCompletaNuestra = false;
        if (!ventanaYaEstabaCompleta && ventanaPrincipal.isFullScreen()) ventanaPrincipal.setFullScreen(false);
    }
    ajustarVista();
}

// Le pide a la página que salga de pantalla completa (por ejemplo, al cambiar de pestaña).
function sacarDePantallaCompleta(pestana) {
    const contenido = obtenerContenido(pestana);
    if (!pestana?.pantallaCompleta || !contenido) return;
    contenido.executeJavaScript("document.fullscreenElement && document.exitFullscreen()").catch(() => {});
}

function crearPestana(
    url = null,
    { vista: vistaExistente, activar = true, cargar = true, opcionesCarga, incognito = false } = {}
) {
    if (cerrandoVentana || !ventanaPrincipal || ventanaPrincipal.isDestroyed()) return null;
    const id = siguienteId++;
    const esNuevaPestana = url === null;
    const destino = esNuevaPestana ? direccionNuevaPestana(incognito) : url;

    const vista = vistaExistente || new WebContentsView({
        webPreferences: incognito ? { ...PREFERENCIAS_WEB, session: obtenerSesionIncognito() } : PREFERENCIAS_WEB
    });
    const idContenido = vista.webContents.id;

    const pestana = {
        id,
        vista,
        titulo: "Nueva pestaña",
        url: esNuevaPestana ? "" : url,
        interna: esNuevaPestana,
        incognito: Boolean(incognito),
        favicon: "",
        cargando: false
    };

    pestanas.push(pestana);
    gestorProteccion?.reiniciarPestana(idContenido);
    conectarAtajos(vista.webContents);
    registrarMenuContextual({
        contenido: vista.webContents,
        Menu,
        clipboard,
        obtenerVentana: () => ventanaPrincipal,
        abrirEnPestana: destinoNuevo => crearPestana(destinoNuevo, { incognito }),
        abrirEnIncognito: destinoNuevo => crearPestana(destinoNuevo, { incognito: true }),
        zoom: direccion => {
            zoom.cambiarZoom(vista.webContents, direccion);
            if (pestana.id === idPestanaActiva) enviarZoom();
        },
        imprimir: () => zoom.imprimir(vista.webContents),
        traducir: () => {
            if (pestana.id !== idPestanaActiva) return;
            gestorTraduccion.abrir();
        },
        traducida: () => gestorTraduccion.estado(vista.webContents).traducida,
        original: () => { gestorTraduccion.mostrarOriginal(vista.webContents); },
        leer: () => abrirModoLectura(vista.webContents)
    });
    vista.webContents.on("enter-html-full-screen", () => {
        pestana.pantallaCompleta = true;
        entrarPantallaCompleta(pestana);
    });
    vista.webContents.on("leave-html-full-screen", () => {
        pestana.pantallaCompleta = false;
        if (pestana.id === idPestanaActiva) salirPantallaCompleta();
    });
    vista.webContents.on("zoom-changed", (_evento, sentido) => {
        zoom.cambiarZoom(vista.webContents, sentido === "in" ? 1 : -1);
        if (pestana.id === idPestanaActiva) enviarZoom();
    });
    // En incógnito no queda historial.
    if (!incognito) observarVisitas(vista.webContents);
    gestorBusqueda.observar(vista.webContents);
    vista.webContents.on("did-start-navigation", (_evento, _url, mismaPagina, principal) => {
        if (principal && !mismaPagina) gestorTraduccion.navego(vista.webContents);
    });
    vista.webContents.on("did-finish-load", () => { gestorTraduccion.paginaLista(vista.webContents); });
    // YouTube: si se cuela un anuncio, se saltea solo (salvo que la persona haya apagado la protección ahí).
    vista.webContents.on("dom-ready", () => {
        const url = vista.webContents.getURL();
        require("./src/main/youtubeAnuncios").protegerYouTube(vista.webContents, {
            activa: gestorProteccion?.estado(idContenido, url).permitida !== true
        });
    });
    enlacesExternos.observar(vista.webContents);
    registrarAperturas({
        contenido: vista.webContents,
        // Lo que se abre desde una pestaña de incógnito también es de incógnito.
        crearVista: opciones => new WebContentsView(incognito && !opciones.webContents
            ? { ...opciones, webPreferences: { ...opciones.webPreferences, session: obtenerSesionIncognito() } }
            : opciones),
        agregarPestana: (destinoNuevo, opciones) => crearPestana(destinoNuevo, { ...opciones, incognito }),
        puedeAbrir: () => Boolean(ventanaPrincipal && !ventanaPrincipal.isDestroyed() && !cerrandoVentana),
        abrirExterno: destino => enlacesExternos.desdeVentanaNueva(vista.webContents, destino)
    });
    vista.webContents.once("destroyed", () => {
        gestorProteccion?.olvidarPestana(idContenido);
        escudo?.olvidarPestana(idContenido);
        gestorTraduccion.olvidar(idContenido);
        const recordar = cierresSolicitados.delete(id);
        if (!cerrandoVentana && ventanaPrincipal && !ventanaPrincipal.isDestroyed()) quitarPestana(id, recordar);
    });

    registrarErroresCarga(pestana, () => {
        pestana.interna = esNuevaPestanaPatagonia(pestana.url);
        if (pestana.interna) pestana.url = "";
        enviarURLActual();
        enviarPestanas();
    });

    vista.webContents.on(
        "did-start-navigation",
        (_evento, _url, _enMismaPagina, esMarcoPrincipal) => {
            if (esMarcoPrincipal) gestorProteccion?.reiniciarPestana(idContenido);
        }
    );

    // Buscar desde el cuadro del inicio de Patagonia también hace sonar el viento.
    vista.webContents.on("will-navigate", (_evento, destino) => {
        if (esNuevaPestanaPatagonia(vista.webContents.getURL()) && esURLDeBusqueda(destino)) sonidoViento.sonar();
    });

    vista.webContents.on(
        "did-start-loading",
        () => {
            pestana.cargando = true;
            enviarPestanas();
        }
    );

    vista.webContents.on(
        "did-stop-loading",
        () => {
            pestana.cargando = false;
            enviarPestanas();
        }
    );

    vista.webContents.on(
        "did-navigate",
        (_evento, nuevaURL) => {
            pestana.interna = esNuevaPestanaPatagonia(nuevaURL);
            pestana.url = pestana.interna ? "" : nuevaURL;
            aplicarLetraGrande(vista.webContents);
            avisoLoginGoogle?.revisar(vista.webContents, nuevaURL, vista.webContents.getTitle());

            if (
                pestana.id ===
                idPestanaActiva
            ) {
                enviarURLActual();
                enviarEstadoProteccion();
                enviarZoom();
            }

            enviarPestanas();
        }
    );

    vista.webContents.on(
        "did-navigate-in-page",
        (_evento, nuevaURL, esMarcoPrincipal) => {
            if (!esMarcoPrincipal) return;
            pestana.interna = esNuevaPestanaPatagonia(nuevaURL);
            pestana.url = pestana.interna ? "" : nuevaURL;

            if (
                pestana.id ===
                idPestanaActiva
            ) {
                enviarURLActual();
                enviarEstadoProteccion();
            }

            enviarPestanas();
        }
    );

    vista.webContents.on(
        "page-title-updated",
        (_evento, titulo) => {
            pestana.titulo =
                titulo ||
                "Nueva pestaña";
            avisoLoginGoogle?.revisar(vista.webContents, vista.webContents.getURL(), titulo);

            enviarPestanas();
        }
    );

    const completarIconos = () => {
        if (esNuevaPestanaPatagonia(vista.webContents.getURL())) iconosAccesos.completar(vista.webContents).catch(() => {});
    };
    vista.webContents.on("did-finish-load", completarIconos);
    // La pestaña nueva cambia a "#iconos" cuando la persona agrega un acceso.
    vista.webContents.on("did-navigate-in-page", completarIconos);

    vista.webContents.on(
        "page-favicon-updated",
        (_evento, favicons) => {
            pestana.favicon =
                favicons[0] || "";

            enviarPestanas();
        }
    );

    if (cargar) {
        if (opcionesCarga) {
            vista.webContents.loadURL(destino, opcionesCarga).catch(() => {
                // registrarErroresCarga informa el fallo en esta pestaña.
            });
        } else if (esNuevaPestana) {
            vista.webContents.loadURL(destino).catch(() => {
                // registrarErroresCarga informa el fallo en esta pestaña.
            });
        } else navegar(pestana, destino);
    }
    if (activar || idPestanaActiva === null) activarPestana(id);
    else enviarPestanas();
    return id;
}

function activarPestana(id) {
    const pestana = pestanas.find(
        (elemento) =>
            elemento.id === id
    );

    if (cerrandoVentana || !ventanaPrincipal || ventanaPrincipal.isDestroyed() || !obtenerContenido(pestana)) {
        return;
    }

    // Al cambiar de pestaña, el video que estaba en pantalla completa sale de ella.
    const anterior = obtenerPestanaActiva();
    if (anterior && anterior.id !== id && anterior.pantallaCompleta) {
        sacarDePantallaCompleta(anterior);
        anterior.pantallaCompleta = false;
        salirPantallaCompleta();
    }

    pestanas.forEach(
        (elemento) => {
            ventanaPrincipal.contentView
                .removeChildView(
                    elemento.vista
                );
        }
    );

    idPestanaActiva = id;
    gestorPermisos?.cambiarPestana();
    gestorPermisosIncognito?.cambiarPestana();
    gestorBusqueda.cambiarPestana();
    gestorTraduccion.reenviar();

    ventanaPrincipal.contentView
        .addChildView(
            pestana.vista
        );

    ajustarVista();
    enviarURLActual();
    enviarPestanas();
    enviarEstadoProteccion();
    enviarZoom();
}

function cerrarPestana(id, { cerrarVentanaSiEsLaUltima = true } = {}) {
    const pestana = pestanas.find(elemento => elemento.id === id);
    if (!pestana || cerrandoVentana || cierresSolicitados.has(id)) return;
    // Cerrar la última pestaña cierra Patagonia, igual que la X de la ventana:
    // se guarda la sesión y la próxima vez se abre donde estabas.
    // (Si esa última pestaña era de incógnito, no queda nada para restaurar.)
    if (cerrarVentanaSiEsLaUltima && pestanas.length === 1 && ventanaPrincipal && !ventanaPrincipal.isDestroyed()) {
        ventanaPrincipal.close();
        return;
    }
    const contenido = obtenerContenido(pestana);
    if (!contenido) { quitarPestana(id); return; }
    cierresSolicitados.add(id);
    void cerrarContenido({ contenido, ventana: ventanaPrincipal, dialog })
        .then(cerrada => { if (!cerrada) cierresSolicitados.delete(id); });
}

// Separa una pestaña en su propia ventana (arrastrándola fuera o con clic derecho).
// La sesión es la misma, así que sigue logueada; la pestaña original se cierra.
function separarPestana(id, posicion) {
    const pestana = pestanas.find(elemento => elemento.id === id);
    if (!pestana || pestana.incognito || cerrandoVentana || !ventanaPrincipal || ventanaPrincipal.isDestroyed()) return;
    const url = urlAppValida(obtenerContenido(pestana)?.getURL());
    if (!url) return;
    const [ancho, alto] = ventanaPrincipal.getSize();
    const limites = { width: Math.max(800, Math.round(ancho * 0.8)), height: Math.max(600, Math.round(alto * 0.8)) };
    if (posicion && Number.isFinite(posicion.x) && Number.isFinite(posicion.y)) {
        limites.x = Math.round(posicion.x - 120);
        limites.y = Math.round(posicion.y - 20);
    }
    abrirVentanaApp(url, { soloMismoSitio: false, limites });
    // Al mover la única pestaña a otra ventana, la principal queda con una pestaña nueva.
    cerrarPestana(id, { cerrarVentanaSiEsLaUltima: false });
}

function mostrarMenuPestana(id) {
    const pestana = pestanas.find(elemento => elemento.id === id);
    if (!pestana || !ventanaPrincipal || ventanaPrincipal.isDestroyed()) return;
    const separable = Boolean(urlAppValida(obtenerContenido(pestana)?.getURL()));
    Menu.buildFromTemplate([
        // Una ventana aparte usa la sesión normal: en incógnito no se separa.
        { label: "Mover a ventana nueva", enabled: separable && !pestana.incognito, click: () => separarPestana(id) },
        { type: "separator" },
        { label: "Cerrar pestaña", click: () => cerrarPestana(id) }
    ]).popup({ window: ventanaPrincipal });
}

function reabrirUltimaPestana() {
    if (cerrandoVentana || !ventanaPrincipal || ventanaPrincipal.isDestroyed()) return false;
    const cerrada = pestañasCerradas.recuperar();
    if (!cerrada) return false;
    crearPestana(cerrada.url);
    return true;
}

function quitarPestana(id, recordar = false) {
    const indice =
        pestanas.findIndex(
            (pestana) =>
                pestana.id === id
        );

    if (indice === -1) {
        return;
    }

    const pestanaCerrada =
        pestanas[indice];

    // Las pestañas de incógnito no se pueden reabrir: no queda rastro.
    if (recordar && !pestanaCerrada.incognito) pestañasCerradas.guardar(pestanaCerrada);

    ventanaPrincipal.contentView
        .removeChildView(
            pestanaCerrada.vista
        );

    pestanas.splice(indice, 1);
    if (pestanaCerrada.incognito) vaciarIncognitoSiTermino();

    if (pestanas.length === 0) {
        crearPestana();
        return;
    }

    if (idPestanaActiva === id) {
        const nuevaActiva =
            pestanas[
                Math.min(
                    indice,
                    pestanas.length - 1
                )
            ];

        activarPestana(
            nuevaActiva.id
        );
    } else {
        enviarPestanas();
    }
}

function crearVentana() {
    console.log("Creando ventana...");

    ventanaPrincipal = new BrowserWindow({
        width: 1400,
        height: 900,
        minWidth: 800,
        minHeight: 600,
        show: false,
        center: true,
        title: "Patagonia Browser",
        titleBarStyle: "hidden",
        titleBarOverlay: {
            color: "#061624",
            symbolColor: "#e7f2f8",
            height: 44
        },
        autoHideMenuBar: true,
        backgroundColor: "#061624",
        icon: RUTA_ICONO,
        webPreferences: {
            preload: path.join(
                __dirname,
                "preload.js"
            ),
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true
        }
    });

    console.log("BrowserWindow creada.");
    protegerInterfaz(ventanaPrincipal.webContents);
    conectarAtajos(ventanaPrincipal.webContents);
    registrarMenu(Menu, accionesNavegacion());
    ventanaPrincipal.setMenuBarVisibility?.(false);

    ventanaPrincipal.webContents.on(
        "did-finish-load",
        () => {
            if (!restaurandoSesion) {
                enviarURLActual();
                enviarPestanas();
                enviarEstadoBarraLateral();
                enviarEstadoProteccion();
                enviarActualizacion();
                gestorBusqueda.reenviar();
                gestorTraduccion.reenviar();
                return;
            }
            console.log(
                "Interfaz principal lista."
            );

            ventanaPrincipal.center();
            ventanaPrincipal.show();
            ventanaPrincipal.restore();
            ventanaPrincipal.focus();

            const anteriores = gestorConfiguracion.estado().restaurar ? (sesionInicial?.pestanas || []) : [];
            const ids = anteriores.map(pestana => crearPestana(pestana.url));
            if (ids.length) activarPestana(ids[sesionInicial.activa] || ids[0]);
            else if (!enlacesPendientes.length) crearPestana();
            for (const enlace of enlacesPendientes.splice(0)) crearPestana(enlace);
            restaurandoSesion = false;
            recordarSesion();
            enviarActualizacion();
            enviarEstadoBarraLateral();
            enviarEstadoProteccion();
        }
    );

    ventanaPrincipal.webContents.on(
        "did-fail-load",
        (
            _evento,
            codigoError,
            descripcionError
        ) => {
            console.error(
                "Falló la carga de la interfaz:",
                codigoError,
                descripcionError
            );
        }
    );

    ventanaPrincipal
        .loadFile(path.join(__dirname, "index.html"))
        .then(() => {
            console.log(
                "index.html cargado correctamente."
            );
        })
        .catch((error) => {
            console.error(
                "Error al cargar index.html:",
                error
            );
        });

    ventanaPrincipal.on(
        "resize",
        ajustarVista
    );
    // Si la ventana sale de pantalla completa por otro lado (Windows, F11), el video también.
    ventanaPrincipal.on("leave-full-screen", () => {
        const activa = obtenerPestanaActiva();
        if (!pantallaCompletaNuestra || !activa?.pantallaCompleta) return;
        pantallaCompletaNuestra = false;
        sacarDePantallaCompleta(activa);
    });

    registrarCierre({
        ventana: ventanaPrincipal,
        dialog,
        contarDescargas: () => gestorDescargas.contarActivas(),
        guardarDatos: async () => {
            recordarSesion();
            const resultados = await Promise.allSettled([
                gestorSesion.guardarAhora(), gestorFavoritos.esperar(),
                observarVisitas.esperar(), gestorConfiguracion.esperar(), gestorProteccion?.esperar()
            ]);
            const fallo = resultados.find(resultado => resultado.status === "rejected");
            if (fallo) throw fallo.reason;
            // Las páginas pueden terminar de navegar mientras se guardan los otros datos.
            if (!gestorSesion.estado().guardada) await gestorSesion.guardarAhora();
        },
        cerrarPestanas: async () => {
            const ventana = ventanaPrincipal;
            const anteriores = [...pestanas];
            sesionInicial = crearInstantanea(anteriores, idPestanaActiva);
            // Conservar la sesión guardada mientras se cierran los documentos.
            // Si el usuario cancela, las pestañas restantes siguen disponibles.
            cerrandoVentana = true;
            let completado = false;
            try {
                for (const pestana of anteriores) {
                    if (!await cerrarContenido({ contenido: obtenerContenido(pestana), ventana, dialog })) return false;
                    pestañasCerradas.guardar(pestana);
                }
                completado = true;
                return true;
            } finally {
                if (!completado && !ventana.isDestroyed()) {
                    for (const pestana of pestanas) {
                        if (!obtenerContenido(pestana)) ventana.contentView.removeChildView(pestana.vista);
                    }
                    pestanas = pestanas.filter(pestana => obtenerContenido(pestana));
                    cerrandoVentana = false;
                    if (!pestanas.length) crearPestana();
                    else activarPestana(obtenerPestanaActiva()?.id ?? pestanas[0].id);
                }
            }
        }
    });

    ventanaPrincipal.on(
        "closed",
        () => {
            cerrandoVentana = true;
            const anteriores = pestanas;
            // Los eventos de destrucción y las solicitudes pendientes no deben
            // encontrar pestañas retiradas durante la limpieza final.
            pestanas = [];
            cierresSolicitados.clear();
            idPestanaActiva = null;
            barraLateralAbierta = false;
            ventanaPrincipal = null;
            for (const pestana of anteriores) obtenerContenido(pestana)?.close();
        }
    );
}

function abrirPrincipal() {
    if (ventanaPrincipal && !ventanaPrincipal.isDestroyed()) return;
    cerrandoVentana = false;
    restaurandoSesion = true;
    crearVentana();
}

function abrirEnNavegador(url) {
    if (ventanaPrincipal && !ventanaPrincipal.isDestroyed() && !restaurandoSesion) {
        crearPestana(url);
        if (ventanaPrincipal.isMinimized()) ventanaPrincipal.restore();
        ventanaPrincipal.show();
        ventanaPrincipal.focus();
        return;
    }
    enlacesPendientes.push(url);
    abrirPrincipal();
}

function abrirVentanaApp(url, { soloMismoSitio = true, limites } = {}) {
    const ventana = crearVentanaApp({
        BrowserWindow,
        url,
        icono: RUTA_ICONO,
        preferencias: PREFERENCIAS_WEB,
        abrirEnNavegador,
        abrirExterno: (contenido, destino) => enlacesExternos.desdeVentanaNueva(contenido, destino),
        soloMismoSitio,
        limites
    });
    registrarMenuContextual({
        contenido: ventana.webContents,
        Menu,
        clipboard,
        obtenerVentana: () => ventana,
        abrirEnPestana: abrirEnNavegador,
        zoom: direccion => zoom.cambiarZoom(ventana.webContents, direccion),
        imprimir: () => zoom.imprimir(ventana.webContents),
        leer: () => abrirModoLectura(ventana.webContents)
    });
    ventana.webContents.on("did-navigate", () => aplicarLetraGrande(ventana.webContents));
    ventanasApp.add(ventana);
    ventana.on("closed", () => ventanasApp.delete(ventana));
    return ventana;
}

function atenderLanzamiento(argv) {
    if (!observarVisitas) return false;
    const urlApp = extraerURLApp(argv);
    if (urlApp) {
        abrirVentanaApp(urlApp);
        return true;
    }
    const enlaces = navegadorPredeterminado.extraerEnlaces(argv);
    if (enlaces.length) {
        enlaces.forEach(abrirEnNavegador);
        return true;
    }
    if (!ventanaPrincipal || ventanaPrincipal.isDestroyed()) {
        abrirPrincipal();
        return true;
    }
    return false;
}

async function descargarIcono(direccion) {
    if (/^data:/i.test(direccion)) {
        const coma = direccion.indexOf(",");
        const cabecera = direccion.slice(0, coma);
        const datos = direccion.slice(coma + 1);
        return /;base64$/i.test(cabecera)
            ? Buffer.from(datos, "base64")
            : Buffer.from(decodeURIComponent(datos));
    }
    const respuesta = await session.defaultSession.fetch(direccion, { signal: AbortSignal.timeout(8000) });
    if (!respuesta.ok) throw new Error("Ícono no disponible");
    return Buffer.from(await respuesta.arrayBuffer());
}

ipcInterfaz.handle("crear-app-pagina", async () => {
    try {
        if (process.platform !== "win32") {
            throw new Error("Crear apps de páginas está disponible en Windows.");
        }
        const pestana = obtenerPestanaActiva();
        const contenido = obtenerContenido(pestana);
        const url = urlAppValida(contenido?.getURL() || pestana?.url);
        if (!pestana || !url) throw new Error("Abrí una página web para crear su app.");
        const icono = await prepararIcono({
            favicon: pestana.favicon,
            descargar: descargarIcono,
            nativeImage,
            carpeta: path.join(app.getPath("userData"), "apps"),
            url,
            iconoRespaldo: RUTA_ICONO
        });
        const { nombre } = await crearAccesoDirecto({
            shell,
            escritorio: app.getPath("desktop"),
            ejecutable: ejecutableEstable(process.execPath),
            argumentosBase: app.isPackaged ? "" : `"${app.getAppPath()}"`,
            url,
            titulo: pestana.titulo,
            // En la Store los archivos de AppData quedan dentro del paquete y Windows no los ve:
            // el acceso directo usa el ícono de Patagonia.
            icono: esTienda ? undefined : icono
        });
        return { correcto: true, nombre };
    } catch (error) {
        return { correcto: false, error: error.message || "No se pudo crear la app." };
    }
});

ipcInterfaz.handle("usar-como-predeterminado", async () => {
    try {
        if (process.platform !== "win32") throw new Error("Esta opción está disponible en Windows.");
        if (!app.isPackaged) throw new Error("Esta opción funciona en Patagonia instalado, no en modo desarrollo.");
        // En la Store, Patagonia ya figura como navegador por su manifiesto MSIX.
        if (!esTienda) {
            await navegadorPredeterminado.ejecutarEnSegundoPlano(
                navegadorPredeterminado.comandosRegistrar(ejecutableEstable(process.execPath))
            );
        }
        await navegadorPredeterminado.abrirConfiguracionWindows(shell);
        return { correcto: true };
    } catch (error) {
        return { correcto: false, error: error.message || "No se pudo abrir la configuración de Windows." };
    }
});

// ---- Escudo contra estafas ----
const TEXTO_ESCUDO = {
    lista: "Esta página está marcada como peligrosa: es conocida por robar claves, datos de tarjetas o meter virus.",
    imitacion: marca => `Esta página se hace pasar por ${marca}, pero su dirección no es la oficial.`
};

// Frena una página peligrosa. En una pestaña se muestra la pantalla roja; en una
// ventana de app (sin pestañas) se avisa con un cuadro.
function frenarPorEscudo(idContenido, url, resultado) {
    const pestana = pestanas.find(p => !p.vista.webContents.isDestroyed() && p.vista.webContents.id === idContenido);
    if (pestana) {
        pestana.peligro = { url, ...resultado };
        pestana.url = url;
        pestana.titulo = "Página peligrosa";
        pestana.favicon = "";
        pestana.cargando = false;
        pestana.vista.setVisible(false);
        if (pestana.id === idPestanaActiva) enviarURLActual();
        enviarPestanas();
        return;
    }
    const contenido = webContents.fromId(idContenido);
    if (!contenido || contenido.isDestroyed()) return;
    const ventana = BrowserWindow.fromWebContents(contenido);
    const mensaje = resultado.motivo === "imitacion" ? TEXTO_ESCUDO.imitacion(resultado.marca) : TEXTO_ESCUDO.lista;
    void dialog.showMessageBox(ventana || undefined, {
        type: "warning",
        title: "Patagonia te cuida",
        message: "Patagonia frenó esta página",
        detail: `${mensaje}\n\n${resultado.sitio}`,
        buttons: ["Volver", "Entrar igual (no recomendado)"],
        defaultId: 0,
        cancelId: 0
    }).then(({ response }) => {
        if (response !== 1 || contenido.isDestroyed()) return;
        escudo.permitir(idContenido, url);
        contenido.loadURL(url);
    });
}

function pestanaConPeligro() {
    const pestana = obtenerPestanaActiva();
    return pestana?.peligro && obtenerContenido(pestana) ? pestana : null;
}

ipcInterfaz.on("escudo-volver", () => {
    const pestana = pestanaConPeligro();
    if (!pestana) return;
    const contenido = obtenerContenido(pestana);
    const frenada = pestana.peligro.url;
    pestana.peligro = null;
    pestana.errorCarga = null;
    const actual = contenido.getURL();
    // Chromium deja una página de error en la dirección frenada: se vuelve a la anterior.
    if (!actual || actual === "about:blank" || actual === frenada) {
        if (actual === frenada && contenido.navigationHistory.canGoBack()) {
            contenido.navigationHistory.goBack();
        } else {
            // No hay a dónde volver (por ejemplo, un link de WhatsApp en una pestaña nueva): al inicio de Patagonia.
            pestana.interna = true;
            pestana.url = "";
            contenido.loadURL(direccionNuevaPestana(pestana.incognito)).catch(() => {});
        }
        pestana.vista.setVisible(true);
        enviarURLActual();
        enviarPestanas();
        return;
    }
    // La página anterior sigue cargada: se vuelve a mostrar.
    pestana.interna = esNuevaPestanaPatagonia(actual);
    pestana.url = pestana.interna ? "" : actual;
    pestana.titulo = contenido.getTitle() || pestana.titulo;
    pestana.vista.setVisible(true);
    enviarURLActual();
    enviarPestanas();
});

ipcInterfaz.on("escudo-entrar", () => {
    const pestana = pestanaConPeligro();
    if (!pestana) return;
    const { url } = pestana.peligro;
    escudo.permitir(obtenerContenido(pestana).id, url);
    navegar(pestana, url);
});

// ---- Aviso en descargas peligrosas ----
function confirmarDescargaPeligrosa(item, contenido) {
    const { revisarDescarga, textoAviso } = require("./src/shared/descargasPeligrosas");
    const nombre = item.getFilename();
    // La última dirección de la cadena es la que entrega el archivo (después de redirecciones).
    const cadena = typeof item.getURLChain === "function" ? item.getURLChain() : [];
    const aviso = revisarDescarga({ nombre, url: cadena.at(-1) || item.getURL(), pagina: contenido.getURL() });
    if (!aviso) return true;
    // Cuadro modal: hasta que la persona elija, la descarga no arranca.
    const respuesta = dialog.showMessageBoxSync(ventanaPrincipal && !ventanaPrincipal.isDestroyed() ? ventanaPrincipal : undefined, {
        type: "warning",
        title: "Patagonia te cuida",
        message: "¿Bajar este programa?",
        detail: textoAviso({ nombre, ...aviso }),
        buttons: ["No bajar", "Bajar igual"],
        defaultId: 0,
        cancelId: 0,
        noLink: true
    });
    return respuesta === 1;
}

ipcInterfaz.on("zoom-normal", () => zoomActiva(0));
ipcInterfaz.handle("reiniciar-para-actualizar", () => {
    if (!actualizador?.reiniciar()) return { correcto: false, error: "Todavía no hay una actualización lista." };
    return { correcto: true };
});
ipcInterfaz.on("abrir-busqueda", () => gestorBusqueda.abrir());
ipcInterfaz.on("traduccion-traducir", () => { gestorTraduccion.traducir(); });
ipcInterfaz.on("traduccion-original", () => { gestorTraduccion.mostrarOriginal(); });
ipcInterfaz.on("traduccion-siempre", (_evento, activo) => { if (typeof activo === "boolean") gestorTraduccion.siempre(activo); });
ipcInterfaz.on("traduccion-nunca", () => { gestorTraduccion.nunca(); });
ipcInterfaz.on("traduccion-cerrar", () => gestorTraduccion.cerrar());
// Menú del ícono del traductor (barra de direcciones).
ipcInterfaz.on("traduccion-menu", (_evento, posicion) => {
    const contenido = obtenerContenido(obtenerPestanaActiva());
    if (!contenido || !ventanaPrincipal || ventanaPrincipal.isDestroyed()) return;
    const { crearMenuTraduccion } = require("./src/main/translator/menu");
    const plantilla = crearMenuTraduccion(gestorTraduccion.estado(contenido), {
        traducir: () => { gestorTraduccion.traducir(contenido); },
        original: () => { gestorTraduccion.mostrarOriginal(contenido); },
        siempre: activo => { gestorTraduccion.siempre(activo); },
        nunca: () => { gestorTraduccion.nunca(); },
        google: () => {
            const destino = gestorTraduccion.google();
            if (destino) navegar(obtenerPestanaActiva(), destino);
        }
    });
    const x = Number.isFinite(posicion?.x) ? Math.max(0, Math.round(posicion.x)) : undefined;
    const y = Number.isFinite(posicion?.y) ? Math.max(0, Math.round(posicion.y)) : undefined;
    Menu.buildFromTemplate(plantilla).popup({ window: ventanaPrincipal, x, y });
});
ipcInterfaz.on("traduccion-google", () => {
    const destino = gestorTraduccion.google();
    if (destino) navegar(obtenerPestanaActiva(), destino);
});
ipcInterfaz.on("detener-carga", detenerCargaActiva);
ipcInterfaz.on("buscar-en-pagina", (_evento, datos) => {
    if (!datos || typeof datos.texto !== "string" || typeof datos.adelante !== "boolean" || typeof datos.repetir !== "boolean") return;
    gestorBusqueda.buscar(datos.texto, datos.adelante, datos.repetir);
});
ipcInterfaz.on("cerrar-busqueda", () => {
    gestorBusqueda.cerrar();
    obtenerContenido(obtenerPestanaActiva())?.focus();
});

ipcInterfaz.on(
    "nueva-pestana",
    () => {
        crearPestana();
    }
);

ipcInterfaz.on("nueva-pestana-incognito", () => crearPestana(null, { incognito: true }));

ipcInterfaz.on(
    "activar-pestana",
    (_evento, id) => {
        activarPestana(
            Number(id)
        );
    }
);

ipcInterfaz.on(
    "cerrar-pestana",
    (_evento, id) => {
        cerrarPestana(
            Number(id)
        );
    }
);

ipcInterfaz.on("separar-pestana", (_evento, id, posicion) => {
    const punto = posicion && typeof posicion === "object"
        ? { x: Number(posicion.x), y: Number(posicion.y) }
        : null;
    separarPestana(Number(id), punto);
});
ipcInterfaz.on("menu-pestana", (_evento, id) => mostrarMenuPestana(Number(id)));

ipcInterfaz.on(
    "navegar",
    (_evento, direccion) => {
        if (esBusquedaEscrita(direccion, prepararDireccion(direccion))) sonidoViento.sonar();
        navegar(
            obtenerPestanaActiva(),
            direccion
        );
    }
);

ipcInterfaz.on(
    "atras",
    () => {
        atras(
            obtenerPestanaActiva()
        );
    }
);

ipcInterfaz.on(
    "adelante",
    () => {
        adelante(
            obtenerPestanaActiva()
        );
    }
);

ipcInterfaz.on(
    "recargar",
    () => {
        recargar(
            obtenerPestanaActiva()
        );
    }
);

ipcInterfaz.on(
    "inicio",
    () => {
        irAInicio();
    }
);

ipcInterfaz.on(
    "alternar-barra-lateral",
    () => {
        barraLateralAbierta =
            !barraLateralAbierta;

        ajustarVista();
        enviarEstadoBarraLateral();
    }
);

ipcInterfaz.handle("obtener-proteccion", () => {
    const pestana = obtenerPestanaActiva();
    const contenido = pestana?.vista?.webContents;
    const contenidoDisponible = contenido && !contenido.isDestroyed();
    return {
        correcto: true,
        proteccion: gestorProteccion?.estado(
            contenidoDisponible ? contenido.id : 0,
            contenidoDisponible ? contenido.getURL() : pestana?.url || ""
        ) || { disponible: false, sitio: "", activa: false, permitida: false, anuncios: 0, rastreadores: 0, total: 0 }
    };
});

// Lo pide youtubePreload.js (sincrónico: la página espera, unos milisegundos).
ipcMain.on("patagonia-scriptlets-youtube", (evento, direccion) => {
    try {
        const contenido = evento.sender;
        const esPestana = pestanas.some(pestana => pestana.vista.webContents === contenido);
        evento.returnValue = esPestana && evento.senderFrame === contenido.mainFrame && typeof direccion === "string"
            ? gestorProteccion?.scriptletsYouTube(contenido.id, direccion) || ""
            : "";
    } catch {
        evento.returnValue = "";
    }
});

ipcInterfaz.handle("alternar-proteccion-sitio", async () => {
    const pestana = obtenerPestanaActiva();
    const contenido = pestana?.vista?.webContents;
    if (!gestorProteccion || !contenido || contenido.isDestroyed()) {
        return { correcto: false, error: "La protección todavía no está disponible." };
    }
    try {
        const proteccion = await gestorProteccion.alternarSitio(contenido.id, contenido.getURL());
        // La pestaña puede cerrarse mientras se guarda la excepción.
        if (!contenido.isDestroyed()) contenido.reload();
        enviarEstadoProteccion();
        return { correcto: true, proteccion };
    } catch (error) {
        return { correcto: false, error: error.message };
    }
});

// "Tu IA": abre en una pestaña nueva la IA que eligió la persona (ChatGPT, Claude…).
// Patagonia no tiene IA propia ni le manda nada de la página: solo abre el sitio.
ipcInterfaz.handle("abrir-mi-ia", async () => {
    const url = resolverIA(gestorConfiguracion?.estado()?.ia);
    if (!url) return { correcto: false, error: "Elegí primero qué IA usás." };
    crearPestana(url);
    return { correcto: true };
});

process.on(
    "uncaughtException",
    (error) => {
        console.error(
            "Error no controlado:",
            error
        );
    }
);

process.on(
    "unhandledRejection",
    (error) => {
        console.error(
            "Promesa rechazada:",
            error
        );
    }
);

if (registrarInstanciaUnica(app, () => ventanaPrincipal, atenderLanzamiento)) app.whenReady()
    .then(async () => {
        console.log("Electron listo.");
        preferenciasTraductor.iniciar().catch(() => {});
        if (app.isPackaged) {
            require("./src/main/iconRefresh").refrescarIconosSiCambioVersion({
                carpeta: app.getPath("userData"),
                version: app.getVersion()
            });
        }
        modoChicos = require("./src/main/modoChicos").crearModoChicos({ app, sesion: session.defaultSession });
        gestorConfiguracion = registrarConfiguracion({
            ipcMain,
            archivo: path.join(app.getPath("userData"), "configuracion.json"),
            obtenerVentana: () => ventanaPrincipal,
            alCambiar: configuracion => {
                elegirBuscador(configuracion.buscador);
                modoChicos.aplicar(configuracion.modoChicos);
                aplicarLetraGrandeATodas();
            }
        });
        await gestorConfiguracion.iniciar();
        elegirBuscador(gestorConfiguracion.estado().buscador);
        modoChicos.aplicar(gestorConfiguracion.estado().modoChicos);
        gestorSesion = registrarSesiones({
            ipcMain,
            archivo: path.join(app.getPath("userData"), "sesion.json"),
            obtenerVentana: () => ventanaPrincipal
        });
        sesionInicial = await gestorSesion.iniciar();
        gestorDescargas = registrarDescargas({
            ipcMain,
            sesion: session.defaultSession,
            shell,
            obtenerVentana: () => ventanaPrincipal,
            esPestanaPropia: contenido => pestanas.some(pestana => pestana.vista.webContents === contenido),
            confirmarPeligrosa: confirmarDescargaPeligrosa
        });
        gestorPermisos = prepararSesionPaginas(session.defaultSession);
        escudo = crearEscudoPC({
            directorioDatos: app.getPath("userData"),
            rutaListaIncluida: path.join(__dirname, "assets", "escudo-lista.txt"),
            fetchImpl: (...args) => net.fetch(...args),
            alBloquear: frenarPorEscudo
        });
        await escudo.iniciar().catch(error => console.error("El escudo contra estafas no pudo leer su lista:", error.message));
        gestorProteccion = crearProteccion({
            sesion: session.defaultSession,
            directorioDatos: app.getPath("userData"),
            rutaMotorIncluido: path.join(__dirname, "assets", "patagonia-adblock.bin"),
            obtenerURLPrincipal,
            notificar: enviarEstadoProteccion,
            revisarNavegacion: detalles => escudo.revisarNavegacion(detalles)
        });
        await gestorProteccion.iniciar().catch(error => {
            console.error("La protección contra anuncios no pudo iniciarse:", error.message);
        });
        observarVisitas = registrarHistorial({
            ipcMain,
            archivo: path.join(app.getPath("userData"), "historial.json"),
            obtenerVentana: () => ventanaPrincipal,
            obtenerPestana: obtenerPestanaActiva,
            navegar
        });
        gestorFavoritos = registrarFavoritos({
            ipcMain,
            archivo: path.join(app.getPath("userData"), "favoritos.json"),
            obtenerVentana: () => ventanaPrincipal,
            obtenerPestana: obtenerPestanaActiva,
            navegar,
            dialog
        });
        const argv = process.argv || [];
        const urlApp = extraerURLApp(argv);
        if (urlApp) abrirVentanaApp(urlApp);
        else {
            enlacesPendientes.push(...navegadorPredeterminado.extraerEnlaces(argv));
            crearVentana();
        }
        if (process.platform === "win32" && app.isPackaged && instaladoConSquirrel(process.execPath)) {
            actualizador = crearActualizador({
                autoUpdater,
                fetch: (...args) => net.fetch(...args),
                versionActual: app.getVersion(),
                habilitado: () => gestorConfiguracion.estado().actualizar !== false,
                notificar: enviarActualizacion
            });
            actualizador.iniciar();
        }
        if (process.platform === "win32" && app.isPackaged && !esTienda) {
            // Mantiene el registro al día aunque cambie la carpeta de instalación.
            void navegadorPredeterminado.ejecutarEnSegundoPlano(
                navegadorPredeterminado.comandosRegistrar(ejecutableEstable(process.execPath))
            );
        }
        gestorProteccion.actualizarSiHaceFalta();
        escudo.actualizarSiHaceFalta();
        // Si Patagonia queda abierto varios días, el escudo se sigue renovando solo.
        setInterval(() => escudo.actualizarSiHaceFalta(), 6 * 60 * 60 * 1000).unref?.();
    })
    .catch((error) => {
        console.error(
            "Error al iniciar Electron:",
            error
        );
    });

let datosGuardadosAlSalir = false;
let esperandoSalida = false;
app.on("will-quit", (evento) => {
    if (datosGuardadosAlSalir || !observarVisitas) {
        gestorProteccion?.cerrar();
        motorTraductor.cerrar();
        return;
    }
    evento.preventDefault();
    if (esperandoSalida) return;
    esperandoSalida = true;
    Promise.allSettled([observarVisitas.esperar(), gestorFavoritos?.esperar(), gestorSesion?.guardarAhora(), gestorConfiguracion?.esperar(), gestorProteccion?.esperar(), preferenciasTraductor.esperar()]).finally(() => {
        datosGuardadosAlSalir = true;
        app.quit();
    });
});

app.on(
    "window-all-closed",
    () => {
        if (
            process.platform !==
            "darwin"
        ) {
            app.quit();
        }
    }
);

// En macOS cerrar la última ventana no termina la aplicación.
app.on("activate", () => {
    if (!ventanaPrincipal && observarVisitas && gestorSesion) {
        cerrandoVentana = false;
        restaurandoSesion = true;
        crearVentana();
    }
});
