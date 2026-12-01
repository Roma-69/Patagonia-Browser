const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const { crearConfiguracion } = require('../src/main/settings');
const texto = archivo => fs.readFileSync(path.join(__dirname, '..', archivo), 'utf8');
const turno = () => new Promise(resolve => setTimeout(resolve, 5));
// Guardar calcula la huella del PIN y escribe en el disco: en Windows tarda más. Se espera
// hasta que la interfaz termine (sin "Guardando…"), con un máximo de 5 segundos.
async function hastaQue(condicion) {
    for (let i = 0; i < 500 && !condicion(); i++) await turno();
}

test('Configuración: el tilde del modo chicos pide PIN para prender y para apagar', async t => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'patagonia-pin-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    const gestor = crearConfiguracion(path.join(dir, 'configuracion.json'));
    await gestor.iniciar();
    const dom = new JSDOM(texto('index.html'), { runScripts: 'outside-only' });
    t.after(() => dom.window.close());
    const w = dom.window;
    const llamada = async promesa => { try { return { correcto: true, configuracion: await promesa }; } catch (error) { return { correcto: false, error: error.message }; } };
    w.patagonia = {
        obtenerConfiguracion: async () => ({ correcto: true, configuracion: gestor.estado() }),
        guardarConfiguracion: datos => llamada(gestor.guardar(datos)),
        cambiarModoChicos: (accion, pin) => llamada(gestor.cambiarModoChicos({ accion, pin })),
        usarComoPredeterminado: async () => ({ correcto: true })
    };
    w.HTMLElement.prototype.scrollIntoView = () => {};
    w.eval(texto('ui/modules/settings.js'));
    const $ = id => w.document.getElementById(id);
    $('abrirConfiguracion').click();
    await turno();

    const chicos = $('modoChicos');
    chicos.checked = true;
    chicos.dispatchEvent(new w.Event('change'));
    assert.equal(chicos.checked, false, 'no se prende hasta confirmar el PIN');
    assert.equal($('pinChicos').hidden, false);
    assert.equal($('pinChicosRepetir').hidden, false);
    $('pinChicosValor').value = '4321';
    $('pinChicosRepetir').value = '4320';
    $('pinChicosAceptar').click();
    assert.match($('estadoConfiguracion').textContent, /no coinciden/);
    $('pinChicosRepetir').value = '4321';
    $('pinChicosAceptar').click();
    await hastaQue(() => chicos.checked && !chicos.disabled);
    assert.equal(chicos.checked, true);
    assert.equal(gestor.estado().modoChicos, true);

    chicos.checked = false;
    chicos.dispatchEvent(new w.Event('change'));
    assert.equal(chicos.checked, true);
    assert.equal($('pinChicosRepetir').hidden, true);
    $('pinChicosValor').value = '9999';
    $('pinChicosAceptar').click();
    await hastaQue(() => /incorrecto/.test($('estadoConfiguracion').textContent));
    assert.match($('estadoConfiguracion').textContent, /incorrecto/);
    assert.equal(chicos.checked, true);
    assert.equal(gestor.estado().modoChicos, true);

    chicos.checked = false;
    chicos.dispatchEvent(new w.Event('change'));
    $('pinChicosValor').value = '4321';
    $('pinChicosValor').dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await hastaQue(() => !chicos.checked && !chicos.disabled);
    assert.equal(chicos.checked, false);
    assert.equal(gestor.estado().modoChicos, false);
});
