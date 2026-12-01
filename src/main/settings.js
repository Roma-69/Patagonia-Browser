const fs = require("node:fs/promises");
const path = require("node:path");
const { randomUUID, randomBytes, scryptSync, timingSafeEqual } = require("node:crypto");
const { PAGINA_INICIO } = require("../shared/constants");
const { BUSCADORES, BUSCADOR_PREDETERMINADO, esBuscadorValido } = require("../shared/buscadores");
const { crearIPCInterfaz } = require("./security");
const { normalizarIA } = require("../shared/tuIA");

function validarConfiguracion(valor) {
    if (!valor || typeof valor.inicio !== "string" || valor.inicio.length > 2048 ||
        typeof valor.restaurar !== "boolean") throw new Error("Configuración inválida.");
    let url;
    try { url = new URL(valor.inicio); } catch { throw new Error("Escribí una dirección completa, por ejemplo https://example.com."); }
    if (!["https:", "http:"].includes(url.protocol) || url.username || url.password) {
        throw new Error("Usá una dirección HTTP o HTTPS sin usuario ni contraseña.");
    }
    // Los archivos de versiones anteriores no tienen esta opción: queda activada.
    const actualizar = typeof valor.actualizar === "boolean" ? valor.actualizar : true;
    const modoChicos = valor.modoChicos === true;
    const letraGrande = valor.letraGrande === true;
    // Desde la 1.4.1: viene prendido; las configuraciones viejas también.
    const sonidoViento = valor.sonidoViento !== false;
    // Hasta la 1.0.11 no se podía elegir buscador y el inicio de fábrica era DuckDuckGo:
    // esas configuraciones pasan a Brave. Si alguien puso su propia página, se respeta.
    const vieja = !("buscador" in valor);
    const buscador = esBuscadorValido(valor.buscador) ? valor.buscador : BUSCADOR_PREDETERMINADO;
    const inicio = vieja && url.href === BUSCADORES.duckduckgo.inicio ? BUSCADORES.brave.inicio : url.href;
    // "Tu IA" (desde la 1.4.1): vacío hasta que la persona elige una.
    const ia = normalizarIA(valor.ia);
    // PIN del modo chicos (desde la 1.4.2): se guarda solo su "huella" (scrypt), nunca el PIN.
    const pinChicos = typeof valor.pinChicos === "string" && FORMATO_PIN.test(valor.pinChicos) ? valor.pinChicos : "";
    return { inicio, restaurar: valor.restaurar, actualizar, modoChicos, letraGrande, sonidoViento, buscador, ia, pinChicos };
}

// ---- PIN del modo chicos ----
// Para que los chicos no lo apaguen: prenderlo pide elegir un PIN y apagarlo pide ese PIN.
const FORMATO_PIN = /^scrypt\$[0-9a-f]{32}\$[0-9a-f]{64}$/;
const PIN_VALIDO = /^\d{4,8}$/;
const MAX_INTENTOS = 5;
const ESPERA_MS = 60 * 1000;

function huellaPin(pin, sal = randomBytes(16).toString("hex")) {
    return `scrypt$${sal}$${scryptSync(String(pin), Buffer.from(sal, "hex"), 32).toString("hex")}`;
}

function pinCorrecto(pin, huella) {
    if (!FORMATO_PIN.test(huella || "") || typeof pin !== "string") return false;
    const [, sal, guardado] = huella.split("$");
    const calculado = scryptSync(pin, Buffer.from(sal, "hex"), 32);
    return timingSafeEqual(calculado, Buffer.from(guardado, "hex"));
}

function crearConfiguracion(archivo) {
    let datos = { inicio: PAGINA_INICIO, restaurar: true, actualizar: true, modoChicos: false, letraGrande: false, sonidoViento: true, buscador: BUSCADOR_PREDETERMINADO, ia: "", pinChicos: "" };
    let errorLectura = "";
    let cola = Promise.resolve();
    let fallidos = 0;
    let bloqueadoHasta = 0;
    // Lo que ve la interfaz: si hay PIN, pero nunca la huella.
    const estado = () => {
        const { pinChicos, ...publicos } = datos;
        return { ...publicos, tienePinChicos: Boolean(pinChicos), error: errorLectura };
    };
    async function iniciar() {
        try {
            datos = validarConfiguracion(JSON.parse(await fs.readFile(archivo, "utf8")));
        } catch (error) {
            if (error.code !== "ENOENT") errorLectura = "No se pudo leer la configuración. Se usan los valores predeterminados y se conserva el archivo original.";
        }
        return estado();
    }
    // Guardar desde la interfaz no puede prender ni apagar el modo chicos ni tocar el PIN:
    // eso va solo por cambiarModoChicos.
    function guardar(valor) {
        let nuevos;
        try {
            nuevos = validarConfiguracion({ ...(valor || {}), modoChicos: datos.modoChicos, pinChicos: datos.pinChicos });
        } catch (error) { return Promise.reject(error); }
        return escribir(nuevos);
    }
    function escribir(nuevos) {
        const tarea = cola.then(async () => {
            if (errorLectura) throw new Error(errorLectura);
            const temporal = `${archivo}.${randomUUID()}.tmp`;
            try {
                await fs.mkdir(path.dirname(archivo), { recursive: true });
                await fs.writeFile(temporal, JSON.stringify(nuevos, null, 2), "utf8");
                await fs.rename(temporal, archivo);
                datos = nuevos;
                return estado();
            } catch {
                throw new Error("No pudimos guardar la configuración. Volvé a intentar.");
            } finally { await fs.rm(temporal, { force: true }).catch(() => {}); }
        });
        cola = tarea.catch(() => {});
        return tarea;
    }
    // { accion: "activar", pin } elige el PIN y prende el modo chicos.
    // { accion: "desactivar", pin } lo apaga si el PIN es correcto (y borra el PIN).
    // Configuraciones de antes de la 1.4.2 (modo chicos prendido sin PIN) se apagan sin PIN.
    async function cambiarModoChicos({ accion, pin } = {}, ahora = Date.now()) {
        if (accion === "activar") {
            if (typeof pin !== "string" || !PIN_VALIDO.test(pin)) throw new Error("El PIN tiene que tener de 4 a 8 números.");
            fallidos = 0;
            return escribir({ ...datos, modoChicos: true, pinChicos: huellaPin(pin) });
        }
        if (accion !== "desactivar") throw new Error("Acción no válida.");
        if (!datos.modoChicos) return estado();
        if (datos.pinChicos) {
            if (ahora < bloqueadoHasta) {
                throw new Error(`Demasiados intentos. Esperá ${Math.ceil((bloqueadoHasta - ahora) / 1000)} segundos.`);
            }
            if (!pinCorrecto(pin, datos.pinChicos)) {
                fallidos++;
                if (fallidos >= MAX_INTENTOS) { fallidos = 0; bloqueadoHasta = ahora + ESPERA_MS; }
                throw new Error("PIN incorrecto.");
            }
        }
        fallidos = 0;
        return escribir({ ...datos, modoChicos: false, pinChicos: "" });
    }
    async function esperar() {
        let pendiente;
        do { pendiente = cola; await pendiente; } while (pendiente !== cola);
    }
    return { iniciar, estado, guardar, cambiarModoChicos, esperar };
}

function registrarConfiguracion({ ipcMain, archivo, obtenerVentana, alCambiar = () => {} }) {
    const gestor = crearConfiguracion(archivo);
    const ipc = crearIPCInterfaz(ipcMain, obtenerVentana);
    ipc.handle("obtener-configuracion", async () => ({ correcto: true, configuracion: gestor.estado() }));
    ipc.handle("guardar-configuracion", async (_evento, datos) => {
        try {
            const configuracion = await gestor.guardar(datos);
            alCambiar(configuracion);
            return { correcto: true, configuracion };
        }
        catch (error) { return { correcto: false, error: error.message }; }
    });
    ipc.handle("modo-chicos", async (_evento, datos) => {
        try {
            const configuracion = await gestor.cambiarModoChicos({ accion: datos?.accion, pin: datos?.pin });
            alCambiar(configuracion);
            return { correcto: true, configuracion };
        }
        catch (error) { return { correcto: false, error: error.message }; }
    });
    return gestor;
}

module.exports = { validarConfiguracion, crearConfiguracion, registrarConfiguracion, huellaPin, pinCorrecto };
