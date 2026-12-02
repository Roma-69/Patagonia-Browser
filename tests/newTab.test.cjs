const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { JSDOM } = require("jsdom");

test("new tab prepares searches, web addresses and safe custom shortcuts", () => {
    const html = fs.readFileSync(path.join(__dirname, "../ui/new-tab.html"), "utf8");
    const dom = new JSDOM(html, { runScripts: "outside-only", url: "https://patagonia.local/inicio" });
    try {
        const { window } = dom;
        window.HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open", ""); };
        window.HTMLDialogElement.prototype.close = function () { this.removeAttribute("open"); };
        window.eval(fs.readFileSync(path.join(__dirname, "../ui/new-tab.js"), "utf8"));
        const api = window.PatagoniaNewTab;
        assert.equal(api.prepararDireccion("montañas de la patagonia"), "https://search.brave.com/search?q=monta%C3%B1as%20de%20la%20patagonia");
        assert.equal(api.prepararDireccion("example.com"), "https://example.com");
        assert.equal(api.prepararDireccion("localhost:3000"), "http://localhost:3000");
        assert.equal(api.prepararDireccion("v1.4.2"), "https://search.brave.com/search?q=v1.4.2");
        assert.equal(api.prepararDireccion("3.14"), "https://search.brave.com/search?q=3.14");
        assert.deepEqual(
            { ...api.normalizarAcceso(" Ejemplo ", "example.com") },
            { nombre: "Ejemplo", url: "https://example.com/" }
        );
        assert.equal(api.normalizarAcceso("Clave", "https://user:secret@example.com"), null);
        // Sin accesos fijos: cada persona agrega los suyos.
        assert.equal(window.document.querySelectorAll(".acceso-rapido").length, 1);
        assert.equal(window.document.getElementById("pistaAccesos").hidden, false);
        assert.equal(api.normalizarAcceso("", "web.whatsapp.com").nombre, "WhatsApp");
        assert.deepEqual({ ...api.normalizarAcceso("", "www.youtube.com") }, { nombre: "YouTube", url: "https://www.youtube.com/" });
        window.document.getElementById("agregarAcceso").click();
        assert.equal(window.document.getElementById("dialogoAcceso").hasAttribute("open"), true);
    } finally {
        dom.window.close();
    }
});

function abrirPagina() {
    const html = fs.readFileSync(path.join(__dirname, "../ui/new-tab.html"), "utf8");
    const dom = new JSDOM(html, { runScripts: "outside-only", url: "https://patagonia.local/inicio" });
    const { window } = dom;
    window.HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open", ""); };
    window.HTMLDialogElement.prototype.close = function () { this.removeAttribute("open"); };
    window.eval(fs.readFileSync(path.join(__dirname, "../ui/new-tab.js"), "utf8"));
    return dom;
}

function agregar(window, direccion, nombre = "") {
    window.document.getElementById("agregarAcceso").click();
    window.document.getElementById("urlAcceso").value = direccion;
    window.document.getElementById("nombreAcceso").value = nombre;
    window.document.getElementById("formularioAcceso").dispatchEvent(new window.Event("submit", { cancelable: true }));
}

const PNG = "data:image/png;base64,iVBORw0KGgo=";

test("agregar un acceso muestra la letra y después el ícono que trae Patagonia", () => {
    const dom = abrirPagina();
    try {
        const { window } = dom;
        const api = window.PatagoniaNewTab;
        agregar(window, "windguru.cz");
        const accesos = window.document.querySelectorAll(".acceso-personalizado");
        assert.equal(accesos.length, 1);
        assert.equal(accesos[0].querySelector(".nombre-acceso").textContent, "Windguru");
        assert.equal(accesos[0].querySelector(".icono-acceso").textContent, "W");
        assert.equal(window.document.getElementById("pistaAccesos").hidden, true);
        assert.match(window.location.hash, /^#iconos-/);

        assert.deepEqual([...api.accesosSinIcono(1000, 5000)], ["https://windguru.cz/"]);
        assert.equal(api.ponerIcono("https://windguru.cz/", PNG, 5000), true);
        assert.equal(window.document.querySelector(".icono-acceso img").getAttribute("src"), PNG);
        assert.deepEqual([...api.accesosSinIcono(1000, 5000)], []);
    } finally {
        dom.window.close();
    }
});

test("un ícono que no es imagen guardada no se usa, y no se vuelve a pedir enseguida", () => {
    const dom = abrirPagina();
    try {
        const { window } = dom;
        const api = window.PatagoniaNewTab;
        agregar(window, "https://example.com", "Ejemplo");
        assert.equal(api.ponerIcono("https://example.com/", "https://malo.example/x.png", 5000), true);
        assert.equal(window.document.querySelector(".icono-acceso img"), null);
        assert.deepEqual([...api.accesosSinIcono(1000, 5500)], []);
        assert.deepEqual([...api.accesosSinIcono(1000, 7000)], ["https://example.com/"]);
    } finally {
        dom.window.close();
    }
});

test("no se repite un sitio, se quitan con la cruz y hay lugar para ocho", () => {
    const dom = abrirPagina();
    try {
        const { window } = dom;
        agregar(window, "uno.example");
        agregar(window, "https://uno.example/");
        assert.match(window.document.getElementById("errorAcceso").textContent, /ya está/);
        window.document.querySelector(".quitar-acceso").click();
        assert.equal(window.document.querySelectorAll(".acceso-personalizado").length, 0);
        for (let i = 1; i <= 8; i++) agregar(window, `sitio${i}.example`);
        assert.equal(window.document.querySelectorAll(".acceso-personalizado").length, 8);
        assert.equal(window.document.getElementById("agregarAcceso").hidden, true);
    } finally {
        dom.window.close();
    }
});

test("texto para buscar no se guarda como acceso, con cualquier buscador", () => {
    const html = fs.readFileSync(path.join(__dirname, "../ui/new-tab.html"), "utf8");
    for (const buscador of ["brave", "duckduckgo"]) {
        const dom = new JSDOM(html, { runScripts: "outside-only", url: `https://patagonia.local/inicio?buscador=${buscador}` });
        try {
            dom.window.eval(fs.readFileSync(path.join(__dirname, "../ui/new-tab.js"), "utf8"));
            const api = dom.window.PatagoniaNewTab;
            for (const texto of ["clima Sarmiento", "v1.4.2", "hola"]) assert.equal(api.normalizarAcceso("", texto), null, `${buscador}: ${texto}`);
            assert.equal(api.normalizarAcceso("", "duckduckgo.com").url, "https://duckduckgo.com/");
            assert.equal(api.normalizarAcceso("", "https://duckduckgo.com/?q=clima").url, "https://duckduckgo.com/?q=clima");
        } finally {
            dom.window.close();
        }
    }
});
