// BL-T10-MISPIEZAS (F10, D-94, criterio 18) de punta a punta en Chromium (Playwright), sobre la app entera:
// 1. Se abre un carro con un alerón (dos bloques unidos sobre una base) y se pide «Guardar como pieza» con lo unido del alerón
//    (el evento `bl:guardar-como-pieza` que emite «Guardar» de la barra contextual; la barra es de BL-T10-SELECCION).
// 2. La hoja propone un nombre; se escribe «Mi alerón» (con teclado: Espacio y R no los toma el juego; Enter guarda) o se toca «Guardar» (dedo).
// 3. La paleta pasa a «Mis piezas» con «Mi alerón» primera y «Nueva». Repetir el nombre muestra «Reemplazar» y «Guardar como …» (S18).
// 4. Se recarga la página: «Mi alerón» sigue en «Mis piezas» con «Mía» (IndexedDB). Se coloca sobre un bloque en una creación nueva: 1 → 3 piezas, un deshacer la quita.
// Tamaños: 1280 × 800 con ratón y teclado; 1024 × 1366 (iPad Air 13" vertical) con toque. Capturas en tests/capturas/mis-piezas/.
// Necesita el enganche de `escucharGuardarComoPieza` en `src/main.ts` (lo pone el cierre de la tanda 6). Uso: node tests/e2e/mis-piezas.cjs
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..');
const CAPTURAS = path.join(RAIZ, 'tests', 'capturas', 'mis-piezas');
const PUERTO = 4243;
const BASE = `http://127.0.0.1:${PUERTO}/`;
const fallas = [];
const errores = [];
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

function afirmar(cond, msg) {
  if (!cond) {
    fallas.push(msg);
    console.log('  ✗ ' + msg);
  } else console.log('  ✓ ' + msg);
  return cond;
}

const TAMANOS = [
  { id: 'laptop-1280x800', w: 1280, h: 800, tactil: false },
  { id: 'ipad-1024x1366', w: 1024, h: 1366, tactil: true },
];

const pieza = (uid, tipo, posicion, extra = {}) => ({ uid, tipo, posicion, rotacion: [0, 0, 0], enGrilla: true, ...extra });
const fija = (uid, a, pa, b, pb) => ({ uid, tipo: 'fija', a: { pieza: a, punto: pa }, b: { pieza: b, punto: pb } });
/** Base, y el alerón encima: dos bloques unidos (lo que se guarda). */
const CARRO = {
  nombre: 'Carro con alerón',
  piezas: [pieza('b1', 'bloque', [0, 0.25, 0]), pieza('a1', 'bloque', [0, 0.75, 0]), pieza('a2', 'bloque', [0, 0.75, -0.5])],
  uniones: [fija('u1', 'b1', 'y+', 'a1', 'y-'), fija('u2', 'a1', 'z-', 'a2', 'z+')],
  cables: [],
  controles: [],
};
const DESTINO = { nombre: 'Otra creación', piezas: [pieza('d1', 'bloque', [0, 0.25, 0])], uniones: [], cables: [], controles: [] };

async function recorrido(navegador, t) {
  console.log(`\n— ${t.id} (${t.tactil ? 'toque' : 'ratón y teclado'}) —`);
  const ctx = await navegador.newContext({ viewport: { width: t.w, height: t.h }, hasTouch: t.tactil, isMobile: t.tactil, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errores.push(`${t.id}: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && errores.push(`${t.id} consola: ${m.text()}`));
  let n = 0;
  const captura = async (paso) => {
    n++;
    await esperar(250);
    const archivo = `${t.id}-${String(n).padStart(2, '0')}-${paso}.png`;
    await page.screenshot({ path: path.join(CAPTURAS, archivo) });
    console.log('  📷 ' + archivo);
  };
  const estado = () => page.evaluate(() => window.__blocky.estado());
  const tocar = async (sel) => {
    const l = page.locator(`${sel} >> visible=true`).first();
    if (t.tactil) await l.tap();
    else await l.click();
    await esperar(200);
  };
  const abrir = async () => {
    await page.goto(BASE);
    await page.waitForFunction(() => window.__blocky && window.__blocky.f10, null, { timeout: 30000 });
    await esperar(400);
  };
  const abrirGrafo = (g) => page.evaluate((g) => window.__blocky.f10.abrirGrafo(g), g);
  const pedirGuardar = (piezas) => page.evaluate((piezas) => document.dispatchEvent(new CustomEvent('bl:guardar-como-pieza', { detail: { piezas } })), piezas);
  const HOJA = '[data-prueba="guardar-pieza"]';
  const CAMPO = `${HOJA} [data-mia="nombre"]`;

  // — 1 · Pedir «Guardar como pieza» con lo unido del alerón —
  await abrir();
  await abrirGrafo(CARRO);
  await esperar(300);
  const antes = JSON.stringify((await estado()).grafo);
  await pedirGuardar(['a1', 'a2']);
  const abierta = await page.waitForSelector(`${HOJA}:not([hidden])`, { timeout: 5000 }).then(() => true, () => false);
  if (!afirmar(abierta, 'el evento abre la hoja «Guardar como pieza» (si no: falta el enganche de escucharGuardarComoPieza en src/main.ts)')) {
    await ctx.close();
    return;
  }
  const hoja = await page.evaluate((h) => {
    const c = document.querySelector(h);
    return { texto: c.textContent, valor: c.querySelector('[data-mia="nombre"]').value, foco: document.activeElement?.dataset.mia, img: !!c.querySelector('img.bl-guardar__silueta') };
  }, HOJA);
  afirmar(hoja.valor === 'Mi pieza', `nombre propuesto «${hoja.valor}»`);
  afirmar(/2 piezas · [\d,]+ kg/.test(hoja.texto), 'dice cuántas piezas y su masa con unidad (2 piezas · … kg)');
  afirmar(hoja.texto.includes('Va a Mis piezas'), 'dice que va a «Mis piezas»');
  afirmar(hoja.img, 'lleva la silueta (miniatura del render)');
  afirmar(t.tactil || hoja.foco === 'nombre', 'el cursor está en el campo Nombre');
  await captura('hoja');

  // — 2 · Escribir el nombre y guardar —
  if (t.tactil) {
    await page.locator(CAMPO).tap();
    await page.fill(CAMPO, 'Mi alerón');
    await captura('nombre');
    await tocar(`${HOJA} [data-mia="guardar"]`);
  } else {
    await page.keyboard.press('Control+A');
    await page.keyboard.type('Mi aleRón'.replace('R', 'r')); // «r» y Espacio van al campo, no al juego (R gira, Espacio frena)
    const v = await page.inputValue(CAMPO);
    afirmar(v === 'Mi alerón', `con teclado el campo recibe Espacio y R: «${v}»`);
    afirmar(JSON.stringify((await estado()).grafo) === antes, 'escribir no cambia la creación (el teclado del juego no se come las teclas)');
    await captura('nombre');
    await page.keyboard.press('Enter');
  }
  await esperar(600);
  afirmar(await page.isHidden(HOJA), 'la hoja se cierra al guardar');
  afirmar(JSON.stringify((await estado()).grafo) === antes, 'guardar no cambia la creación');
  const otraHoja = await page.evaluate(() => [...document.querySelectorAll('.bl-hoja--herr')].some((h) => !h.hidden));
  afirmar(!otraHoja && !(await estado()).candidata, 'guardar no abre otra herramienta (ni «Colocar pieza»)');
  const paleta = await page.evaluate(() => {
    const p = document.querySelector('.bl-paleta');
    const primera = p.querySelector('.bl-ens-lista [data-ensamble]');
    return {
      pestana: p.dataset.pestanaPaleta,
      etiqueta: document.querySelector('[data-prueba="pestana-mis-piezas"]').textContent,
      nombre: primera?.querySelector('.bl-ens-pieza__nombre')?.textContent,
      nueva: !!primera?.querySelector('.bl-ens-etiqueta--nueva'),
      datos: primera?.querySelector('.bl-ens-pieza__datos small')?.textContent,
      idCatalogo: primera?.dataset.idCatalogo,
      avisos: document.querySelector('.bl-avisos')?.textContent ?? '',
    };
  });
  afirmar(paleta.pestana === 'ensambles' && /^Mis piezas/.test(paleta.etiqueta), `la paleta pasa a la pestaña «${paleta.etiqueta}»`);
  afirmar(paleta.nombre === 'Mi alerón' && paleta.nueva, `«Mi alerón» primera con «Nueva» (${paleta.nombre})`);
  afirmar(/^2 piezas · [\d,]+ kg$/.test(paleta.datos ?? ''), `cuenta de piezas y masa con unidad: «${paleta.datos}»`);
  afirmar((paleta.idCatalogo ?? '').startsWith('ensamble:'), `id de catálogo de «Mis piezas»: ${paleta.idCatalogo}`);
  afirmar(paleta.avisos.includes('Guardada en Mis piezas: Mi alerón'), 'aviso «Guardada en Mis piezas: Mi alerón»');
  await captura('guardada');

  // — 3 · El mismo nombre otra vez (S18): Reemplazar y Guardar como nueva; Esc cierra sin guardar —
  await pedirGuardar(['a1', 'a2']);
  await page.waitForSelector(`${HOJA}:not([hidden])`, { timeout: 5000 });
  await page.fill(CAMPO, 'Mi alerón');
  await esperar(300);
  const repetido = await page.evaluate((h) => {
    const c = document.querySelector(h);
    const vis = (q) => !c.querySelector(q).hidden;
    return { reemplazar: vis('[data-mia="reemplazar"]'), nueva: vis('[data-mia="nueva"]'), nuevaTexto: c.querySelector('[data-mia="nueva"]').textContent, guardar: vis('[data-mia="guardar"]'), mal: c.querySelector('[data-mia="nombre"]').getAttribute('aria-invalid') };
  }, HOJA);
  afirmar(repetido.reemplazar && repetido.nueva && !repetido.guardar && repetido.mal === 'true', `nombre repetido: Reemplazar y «${repetido.nuevaTexto}», campo marcado`);
  await captura('nombre-repetido');
  if (t.tactil) await tocar(`${HOJA} [data-mia="cancelar"]`);
  else {
    await page.locator(CAMPO).focus();
    await page.keyboard.press('Escape');
  }
  await esperar(300);
  afirmar(await page.isHidden(HOJA), 'Cancelar / Esc cierra sin guardar');

  // — 4 · Recargar: sigue en «Mis piezas»; ponerla sobre un bloque de otra creación —
  await abrir();
  await abrirGrafo(DESTINO);
  await tocar('[data-prueba="pestana-mis-piezas"]');
  await page.waitForSelector('.bl-ens-lista [data-ensamble] >> visible=true', { timeout: 5000 });
  const tras = await page.evaluate(() => [...document.querySelectorAll('.bl-ens-lista [data-ensamble]')].map((b) => `${b.querySelector('.bl-ens-pieza__nombre').textContent}|${b.querySelector('.bl-ens-etiqueta').textContent}`));
  afirmar(tras.length === 1 && tras[0] === 'Mi alerón|Mía', `tras recargar, «Mis piezas» trae «Mi alerón» con «Mía» (${tras.join(', ')})`);
  await captura('recargada');
  await tocar('.bl-ens-lista [data-ensamble]');
  const punto = await page.evaluate(() => window.__blocky.enPantalla('d1', 'y+'));
  if (t.tactil) await page.touchscreen.tap(punto.x, punto.y);
  else {
    await page.mouse.move(punto.x, punto.y);
    await esperar(300);
  }
  const fantasma = await page.waitForSelector('.bl-hoja--ok:not([hidden]) [data-ens="montar"]:not([disabled])', { timeout: 5000 }).then(() => true, () => false);
  afirmar(fantasma, 'sobre el punto amarillo del bloque, el fantasma encaja');
  await captura('poner');
  if (t.tactil) await tocar('.bl-hoja--ok [data-ens="montar"]');
  else await page.mouse.click(punto.x, punto.y);
  await esperar(400);
  const puesta = (await estado()).grafo;
  afirmar(puesta.piezas.length === 3, `puesta: la creación pasa de 1 a ${puesta.piezas.length} piezas`);
  afirmar(puesta.uniones.some((u) => (u.a.pieza === 'd1' || u.b.pieza === 'd1')), 'queda unida al bloque');
  await captura('puesta');
  if (t.tactil) await tocar('[data-prueba="deshacer"]');
  else await page.keyboard.press('Control+Z');
  await esperar(400);
  afirmar((await estado()).grafo.piezas.length === 1, 'un deshacer la quita (un solo paso)');
  await ctx.close();
}

(async () => {
  fs.mkdirSync(CAPTURAS, { recursive: true });
  const { createServer } = await import('vite');
  const servidor = await createServer({ root: RAIZ, logLevel: 'error', server: { port: PUERTO, strictPort: true, host: '127.0.0.1' } });
  await servidor.listen();
  const navegador = await chromium.launch();
  try {
    for (const t of TAMANOS) await recorrido(navegador, t);
  } catch (e) {
    fallas.push(`excepción: ${e && e.stack ? e.stack : e}`);
    console.log(e);
  } finally {
    await navegador.close();
    await servidor.close();
  }
  const ruido = errores.filter((e) => !/favicon|WebGL|GPU stall|Failed to load resource/i.test(e));
  for (const e of ruido) fallas.push(`error en la página: ${e}`);
  console.log(`\n${fallas.length ? `✗ ${fallas.length} falla(s)` : '✓ todo en verde'} · capturas en ${path.relative(RAIZ, CAPTURAS)}`);
  process.exit(fallas.length ? 1 : 0);
})();
