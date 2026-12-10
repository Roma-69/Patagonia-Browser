const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { JSDOM } = require("jsdom");
const { sitiosDe, completar } = require("../ui/modules/autocompletar.js");

// Mismos casos que mobile/test/autocompletar_direccion_test.dart (PC y celu iguales).
const HISTORIAL = [
    { url: "https://www.youtube.com/watch?v=1" },
    { url: "https://yahoo.com/" },
    { url: "https://www.youtube.com/" },
    { url: "http://192.168.0.1/admin" },
    { url: "https://user:clave@secreto.com/" },
    { url: "file:///C:/privado.txt" },
    { url: "no es una url" }
];

test("la barra recuerda los sitios visitados, el más visitado primero", () => {
    const sitios = sitiosDe(HISTORIAL);
    assert.deepEqual(sitios.map(s => s.clave), ["youtube.com", "yahoo.com", "192.168.0.1"]);
    assert.deepEqual(completar("y", sitios), { texto: "youtube.com", url: "https://www.youtube.com/" });
    assert.deepEqual(completar("ya", sitios), { texto: "yahoo.com", url: "https://yahoo.com/" });
    assert.deepEqual(completar("You", sitios), { texto: "Youtube.com", url: "https://www.youtube.com/" });
    assert.deepEqual(completar("www.you", sitios), { texto: "www.youtube.com", url: "https://www.youtube.com/" });
    // Un sitio que solo anda con http sigue abriendo con http.
    assert.deepEqual(completar("192", sitios), { texto: "192.168.0.1", url: "http://192.168.0.1/" });
});

test("no completa búsquedas, direcciones con ruta ni lo que ya está completo", () => {
    const sitios = sitiosDe(HISTORIAL);
    for (const texto of ["", "you tube", "youtube.com", "youtube.com/", "https://you", "z", "secreto"]) {
        assert.equal(completar(texto, sitios), null, texto);
    }
    assert.deepEqual(sitiosDe(null), []);
});

function barra(t, historial) {
    const dom = new JSDOM(fs.readFileSync(path.join(__dirname, "../index.html"), "utf8"), { runScripts: "outside-only" });
    t.after(() => dom.window.close());
    const { window } = dom;
    const destinos = [];
    window.patagonia = {
        recibirURL() {}, recibirPestanas() {}, recibirEstadoBarraLateral() {},
        navegar: url => destinos.push(url),
        listarHistorial: async () => ({ correcto: true, historial })
    };
    window.PatagoniaFavorites = { actualizarPagina() {} };
    window.PatagoniaTuIA = { iniciar: () => true };
    window.eval(fs.readFileSync(path.join(__dirname, "../ui/modules/autocompletar.js"), "utf8"));
    window.eval(fs.readFileSync(path.join(__dirname, "../renderer.js"), "utf8"));
    const entrada = window.document.getElementById("direccion");
    function escribir(texto, inputType = "insertText") {
        const inicio = entrada.selectionStart;
        entrada.value = entrada.value.slice(0, inicio) + texto;
        entrada.setSelectionRange(entrada.value.length, entrada.value.length);
        entrada.dispatchEvent(new window.InputEvent("input", { inputType }));
    }
    function tecla(key) { entrada.dispatchEvent(new window.KeyboardEvent("keydown", { key })); }
    return { window, entrada, destinos, escribir, tecla };
}

test("PC: al escribir, la barra completa el sitio y Enter lo abre", async t => {
    const f = barra(t, HISTORIAL);
    f.entrada.focus();
    await new Promise(r => setTimeout(r, 0));
    f.escribir("y");
    assert.equal(f.entrada.value, "youtube.com");
    assert.equal(f.entrada.selectionStart, 1);
    assert.equal(f.entrada.selectionEnd, "youtube.com".length);
    f.escribir("a");
    assert.equal(f.entrada.value, "yahoo.com");
    f.tecla("Enter");
    assert.deepEqual(f.destinos, ["https://yahoo.com/"]);
});

test("PC: al borrar no vuelve a completar, y si cambiás el texto se usa lo escrito", async t => {
    const f = barra(t, HISTORIAL);
    f.entrada.focus();
    await new Promise(r => setTimeout(r, 0));
    f.escribir("you");
    assert.equal(f.entrada.value, "youtube.com");
    f.entrada.value = "you";
    f.entrada.dispatchEvent(new f.window.InputEvent("input", { inputType: "deleteContentBackward" }));
    assert.equal(f.entrada.value, "you");
    f.tecla("Enter");
    assert.deepEqual(f.destinos, ["you"]);
});
