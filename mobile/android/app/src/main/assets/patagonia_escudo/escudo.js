'use strict';
// Escudo contra estafas en el celu (igual que la PC, src/main/escudo.js). Las reglas
// están en escudo-reglas.js, copia exacta de src/shared/escudo.js.
const { crearEscudo, leerLista, FUENTES } = globalThis.PatagoniaEscudo;
// Las estafas nuevas aparecen todos los días: la lista se renueva cada 24 horas.
const DIA = 24 * 60 * 60 * 1000;
// Solo si Android no dice de qué pestaña viene la página (no debería pasar).
const PERMISO_SIN_PESTANA_MS = 30 * 60 * 1000;
const escudo = crearEscudo('');
// "Entrar igual": como en la PC, solo en esa pestaña y hasta que se cierra.
// Clave "pestaña|sitio" → hasta cuándo vale (Infinity mientras la pestaña esté abierta).
const permitidos = new Map();

const clavePermiso = (pestana, host) => `${pestana}|${host}`;

function estaPermitido(pestana, host) {
  const hasta = permitidos.get(clavePermiso(pestana, host));
  return Boolean(hasta && hasta > Date.now());
}

// La lista incluida en la app dice en la primera línea cuándo se armó.
function fechaDeLista(texto) {
  const fecha = /Generado el (\d{4}-\d{2}-\d{2})/.exec(String(texto || '').slice(0, 400));
  return fecha ? Date.parse(fecha[1]) : 0;
}

async function bajar() {
  const dominios = new Set();
  for (const copias of FUENTES) {
    let ok = false;
    for (const url of copias) {
      try {
        const respuesta = await fetch(url, { cache: 'no-store' });
        if (!respuesta.ok) continue;
        const lista = leerLista(await respuesta.text());
        if (lista.size < 50) continue;
        for (const d of lista) dominios.add(d);
        ok = true;
        break;
      } catch (_) { /* se prueba la copia siguiente */ }
    }
    if (!ok) return null;
  }
  return dominios.size >= 500 ? dominios : null;
}

async function actualizarSiHaceFalta() {
  const { fecha } = await browser.storage.local.get('fecha');
  if (Date.now() - (fecha || 0) < DIA) return;
  const nueva = await bajar();
  if (!nueva) return;
  const texto = [...nueva].join('\n');
  escudo.cambiarLista(nueva);
  await browser.storage.local.set({ lista: texto, fecha: Date.now() });
}

async function iniciar() {
  const guardado = await browser.storage.local.get(['lista', 'fecha']);
  let incluida = '';
  try {
    incluida = await (await fetch(browser.runtime.getURL('escudo-lista.txt'))).text();
  } catch (_) { /* queda la guardada, o el control de imitaciones */ }
  // Gana la lista más nueva, como en la PC: la bajada de internet o la que vino con
  // la última versión de Patagonia (si hace mucho que no se puede bajar).
  if (guardado.lista && (!incluida || (guardado.fecha || 0) >= fechaDeLista(incluida))) {
    escudo.cambiarLista(guardado.lista);
  } else if (incluida) {
    escudo.cambiarLista(incluida);
  }
  await actualizarSiHaceFalta();
}

browser.webRequest.onBeforeRequest.addListener(
  (detalles) => {
    const resultado = escudo.revisar(detalles.url);
    if (!resultado || estaPermitido(detalles.tabId, resultado.host)) return {};
    // Recuadro dentro de otra página: se corta sin aviso, solo si está en la lista de
    // páginas peligrosas (las imitaciones de marca no, para no romper sitios buenos).
    if (detalles.type === 'sub_frame') return resultado.motivo === 'lista' ? { cancel: true } : {};
    const datos = new URLSearchParams({
      u: detalles.url, m: resultado.motivo, b: resultado.marca || '', s: resultado.sitio || '',
      t: String(detalles.tabId),
    });
    return { redirectUrl: `${browser.runtime.getURL('aviso.html')}?${datos}` };
  },
  { urls: ['http://*/*', 'https://*/*'], types: ['main_frame', 'sub_frame'] },
  ['blocking'],
);

browser.runtime.onMessage.addListener((mensaje, remitente) => {
  if (mensaje && mensaje.tipo === 'entrar' && typeof mensaje.url === 'string') {
    const resultado = escudo.revisar(mensaje.url);
    const pestana = remitente && remitente.tab && Number.isInteger(remitente.tab.id) ? remitente.tab.id : Number(mensaje.pestana);
    if (resultado && Number.isInteger(pestana)) {
      const hasta = pestana >= 0 ? Infinity : Date.now() + PERMISO_SIN_PESTANA_MS;
      permitidos.set(clavePermiso(pestana, resultado.host), hasta);
    }
  }
  return Promise.resolve(true);
});

// Al cerrar la pestaña se olvida su "Entrar igual" (también las de incógnito).
try {
  browser.tabs.onRemoved.addListener((pestana) => {
    for (const clave of [...permitidos.keys()]) {
      if (clave.startsWith(`${pestana}|`)) permitidos.delete(clave);
    }
  });
} catch (_) { /* sin aviso de pestañas cerradas: el permiso dura lo que dure la app abierta */ }

iniciar().catch(() => {});
// Si el navegador queda abierto varios días, el escudo se sigue renovando solo.
setInterval(() => { actualizarSiHaceFalta().catch(() => {}); }, 6 * 60 * 60 * 1000);
