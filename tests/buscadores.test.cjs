const { test } = require("node:test");
const assert = require("node:assert/strict");
const buscadores = require("../src/shared/buscadores");
const { validarConfiguracion } = require("../src/main/settings");
const { prepararDireccion } = require("../src/main/navigation");

test("Brave Search es el buscador por defecto y DuckDuckGo el respaldo", () => {
    assert.equal(buscadores.BUSCADOR_PREDETERMINADO, "brave");
    assert.equal(buscadores.urlBusqueda("río Senguer", "brave"), "https://search.brave.com/search?q=r%C3%ADo%20Senguer");
    assert.equal(buscadores.urlBusqueda("río Senguer", "duckduckgo"), "https://duckduckgo.com/?q=r%C3%ADo%20Senguer");
    assert.equal(buscadores.obtenerBuscador("cualquiera").id, "brave");
});

test("la barra de direcciones usa el buscador elegido", t => {
    t.after(() => buscadores.elegirBuscador("brave"));
    buscadores.elegirBuscador("duckduckgo");
    assert.equal(prepararDireccion("clima Sarmiento"), "https://duckduckgo.com/?q=clima%20Sarmiento");
    buscadores.elegirBuscador("inventado");
    assert.equal(buscadores.buscadorActual(), "brave");
    assert.equal(prepararDireccion("clima Sarmiento"), "https://search.brave.com/search?q=clima%20Sarmiento");
});

test("versiones y números con punto se buscan, no se abren como sitio", () => {
    for (const texto of ["v1.4.2", "3.14", "1.2.3", "999.1.1.1", "archivo.2", "yo@correo.com"]) {
        assert.equal(prepararDireccion(texto), `https://search.brave.com/search?q=${encodeURIComponent(texto)}`, texto);
    }
    assert.equal(prepararDireccion("patagonia.com.ar/noticias"), "https://patagonia.com.ar/noticias");
    assert.equal(prepararDireccion("ñandú.ar"), "https://ñandú.ar");
    assert.equal(prepararDireccion("192.168.0.1:8080"), "https://192.168.0.1:8080");
    assert.equal(prepararDireccion("[2001:db8::1]/"), "https://[2001:db8::1]/");
    assert.equal(prepararDireccion("example.com?q=1"), "https://example.com?q=1");
});

test("la configuración guarda el buscador y pasa a Brave las de versiones anteriores", () => {
    assert.equal(validarConfiguracion({ inicio: "https://example.com/", restaurar: true }).buscador, "brave");
    assert.equal(validarConfiguracion({ inicio: "https://example.com/", restaurar: true, buscador: "duckduckgo" }).buscador, "duckduckgo");
    assert.equal(validarConfiguracion({ inicio: "https://example.com/", restaurar: true, buscador: "google" }).buscador, "brave");
    // Configuración vieja con el inicio de fábrica (DuckDuckGo): pasa a Brave.
    assert.equal(validarConfiguracion({ inicio: "https://duckduckgo.com/", restaurar: true }).inicio, "https://search.brave.com/");
    // Si ya eligió DuckDuckGo a propósito, se respeta.
    assert.equal(validarConfiguracion({ inicio: "https://duckduckgo.com/", restaurar: true, buscador: "duckduckgo" }).inicio, "https://duckduckgo.com/");
    // Una página de inicio propia nunca se toca.
    assert.equal(validarConfiguracion({ inicio: "https://www.windguru.cz/", restaurar: true }).inicio, "https://www.windguru.cz/");
});
