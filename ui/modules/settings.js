(() => {
    const abrir = document.getElementById("abrirConfiguracion");
    const panel = document.getElementById("panelConfiguracion");
    const formulario = document.getElementById("formularioConfiguracion");
    const inicio = document.getElementById("paginaInicio");
    const restaurar = document.getElementById("restaurarPestanas");
    const actualizar = document.getElementById("actualizarAutomatico");
    const chicos = document.getElementById("modoChicos");
    const letra = document.getElementById("letraGrande");
    const viento = document.getElementById("sonidoViento");
    const buscador = document.getElementById("buscador");
    const guardar = document.getElementById("guardarConfiguracion");
    const estado = document.getElementById("estadoConfiguracion");
    let ocupado = false;
    // La IA elegida se cambia desde la tarjeta "Tu IA"; acá solo se conserva al guardar.
    let iaGuardada = "";
    window.addEventListener("patagonia:ia-cambiada", evento => { iaGuardada = evento.detail || ""; });
    let bloqueada = false;
    function habilitar() {
        for (const elemento of [buscador, inicio, restaurar, actualizar, chicos, letra, viento, guardar]) elemento.disabled = ocupado || bloqueada;
    }
    async function ejecutar(accion, guardando = false) {
        if (ocupado) return;
        ocupado = true;
        habilitar();
        estado.textContent = guardando ? "Guardando…" : "Cargando…";
        try {
            const respuesta = await accion();
            if (!respuesta.correcto) throw new Error(respuesta.error);
            const configuracion = respuesta.configuracion;
            inicio.value = configuracion.inicio;
            restaurar.checked = configuracion.restaurar;
            actualizar.checked = configuracion.actualizar !== false;
            chicos.checked = configuracion.modoChicos === true;
            window.dispatchEvent(new CustomEvent("patagonia:configuracion", { detail: configuracion }));
            letra.checked = configuracion.letraGrande === true;
            viento.checked = configuracion.sonidoViento !== false;
            buscador.value = configuracion.buscador || "brave";
            iaGuardada = configuracion.ia || "";
            bloqueada = Boolean(configuracion.error);
            const avisos = {
                chicos: configuracion.modoChicos
                    ? (configuracion.tienePinChicos ? "Modo chicos activado, con PIN." : "Modo chicos activado sin PIN: apagalo y volvelo a prender para ponerle uno.")
                    : "Modo chicos desactivado.",
                letra: configuracion.letraGrande ? "Letra grande activada." : "Letra grande desactivada.",
                viento: configuracion.sonidoViento !== false ? "Sonido de viento activado." : "Sonido de viento desactivado.",
                buscador: `Buscador: ${buscador.selectedOptions[0]?.textContent.replace(/\s*\(.*\)$/, "") || "Brave Search"}.`
            };
            estado.textContent = configuracion.error || avisos[guardando] || (guardando ? "Configuración guardada." : "");
        } catch (error) { estado.textContent = error.message || "No se pudo completar la operación."; }
        finally { ocupado = false; habilitar(); }
    }
    abrir.addEventListener("click", () => {
        panel.hidden = !panel.hidden;
        abrir.setAttribute("aria-expanded", String(!panel.hidden));
        if (!panel.hidden) {
            panel.scrollIntoView({ block: "start" });
            ejecutar(() => window.patagonia.obtenerConfiguracion());
        }
    });
    const predeterminado = document.getElementById("usarPredeterminado");
    const estadoPredeterminado = document.getElementById("estadoPredeterminado");
    predeterminado.addEventListener("click", async () => {
        predeterminado.disabled = true;
        estadoPredeterminado.textContent = "Abriendo la configuración de Windows…";
        try {
            const respuesta = await window.patagonia.usarComoPredeterminado();
            if (!respuesta?.correcto) throw new Error(respuesta?.error);
            estadoPredeterminado.textContent = "En la ventana de Windows, elegí Patagonia Browser para HTTP y HTTPS (o tocá \"Establecer como predeterminado\").";
        } catch (error) {
            estadoPredeterminado.textContent = error.message || "No se pudo abrir la configuración de Windows.";
        } finally {
            predeterminado.disabled = false;
        }
    });
    const datosFormulario = () => ({ inicio: inicio.value.trim(), restaurar: restaurar.checked, actualizar: actualizar.checked, modoChicos: chicos.checked, letraGrande: letra.checked, sonidoViento: viento.checked, buscador: buscador.value, ia: iaGuardada });
    formulario.addEventListener("submit", evento => {
        evento.preventDefault();
        ejecutar(() => window.patagonia.guardarConfiguracion(datosFormulario()), true);
    });
    // Al cambiar de buscador, si el inicio era la portada del otro, pasa al nuevo.
    let buscadorAnterior = buscador.value;
    buscador.addEventListener("focus", () => { buscadorAnterior = buscador.value; });
    buscador.addEventListener("change", () => {
        const portadas = [...buscador.options].map(opcion => opcion.dataset.inicio);
        if (!inicio.value.trim() || portadas.includes(inicio.value.trim())) {
            inicio.value = buscador.selectedOptions[0].dataset.inicio;
        }
        if (!formulario.reportValidity()) { buscador.value = buscadorAnterior; return; }
        buscadorAnterior = buscador.value;
        ejecutar(() => window.patagonia.guardarConfiguracion(datosFormulario()), "buscador");
    });
    // Modo chicos con PIN: prenderlo pide elegir un PIN; apagarlo pide ese PIN.
    const cajaPin = document.getElementById("pinChicos");
    const textoPin = document.getElementById("pinChicosTexto");
    const valorPin = document.getElementById("pinChicosValor");
    const repetirPin = document.getElementById("pinChicosRepetir");
    const aceptarPin = document.getElementById("pinChicosAceptar");
    const cancelarPin = document.getElementById("pinChicosCancelar");
    let accionPin = "";
    let tienePin = false;
    window.addEventListener("patagonia:configuracion", evento => { tienePin = evento.detail?.tienePinChicos === true; });
    function cerrarPin() {
        cajaPin.hidden = true;
        accionPin = "";
        valorPin.value = "";
        repetirPin.value = "";
    }
    function pedirPin(accion) {
        accionPin = accion;
        valorPin.value = "";
        repetirPin.value = "";
        repetirPin.hidden = accion !== "activar";
        textoPin.textContent = accion === "activar"
            ? "Elegí un PIN para el modo chicos. Lo vas a necesitar para apagarlo."
            : "Escribí el PIN para apagar el modo chicos.";
        cajaPin.hidden = false;
        valorPin.focus();
    }
    function confirmarPin() {
        const pin = valorPin.value.trim();
        if (!/^\d{4,8}$/.test(pin)) { estado.textContent = "El PIN tiene que tener de 4 a 8 números."; valorPin.focus(); return; }
        if (accionPin === "activar" && repetirPin.value.trim() !== pin) {
            estado.textContent = "Los dos PIN no coinciden. Escribilos de nuevo.";
            repetirPin.value = "";
            repetirPin.focus();
            return;
        }
        const accion = accionPin;
        cerrarPin();
        ejecutar(() => window.patagonia.cambiarModoChicos(accion, pin), "chicos");
    }
    aceptarPin.addEventListener("click", confirmarPin);
    cancelarPin.addEventListener("click", () => { cerrarPin(); estado.textContent = ""; });
    for (const campo of [valorPin, repetirPin]) {
        campo.addEventListener("keydown", evento => {
            if (evento.key === "Enter" && !evento.isComposing) { evento.preventDefault(); confirmarPin(); }
            if (evento.key === "Escape") { evento.preventDefault(); cerrarPin(); }
        });
    }
    chicos.addEventListener("change", () => {
        // El tilde no cambia hasta que el PIN se confirma.
        const quiere = chicos.checked;
        chicos.checked = !quiere;
        if (!quiere && !tienePin) {
            // Modo chicos prendido antes de la 1.4.2, sin PIN: se apaga directo.
            ejecutar(() => window.patagonia.cambiarModoChicos("desactivar", ""), "chicos");
            return;
        }
        pedirPin(quiere ? "activar" : "desactivar");
    });
    // La letra grande y el sonido se guardan y aplican al instante.
    for (const [casilla, aviso] of [[letra, "letra"], [viento, "viento"]]) {
        casilla.addEventListener("change", () => {
            if (!formulario.reportValidity()) { casilla.checked = !casilla.checked; return; }
            ejecutar(() => window.patagonia.guardarConfiguracion(datosFormulario()), aviso);
        });
    }
})();
