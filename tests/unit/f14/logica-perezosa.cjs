// BL-T14-LOGICA (F14, criterio 5, D-127): el editor de lógica llega en su propio trozo al abrir «Lógica».
// Sirve el build de dist/ con `vite preview` en Chromium (Playwright) y comprueba, sin errores de consola ni de página:
//   1) el trozo del editor no se pide al arrancar el taller;
//   2) con la red a 9 Mbps (CDP), abrir Lógica con la tecla L (1280 × 800) sale con «Cargando la lógica…» y el editor queda listo en ≤ 500 ms;
//      con el editor abierto se agrega una regla con el teclado (foco en «+ Regla» y Enter);
//   3) lo mismo con el dedo en el iPad (1024 × 1366, toque);
//   4) sin red para el trozo: «No se pudo abrir la lógica. Revisa la conexión y vuelve a intentarlo.», nunca una hoja vacía; con la red de vuelta,
//      «Reintentar» abre el editor. Esc cierra el panel de carga.
// Uso: npx vite build && node tests/unit/f14/logica-perezosa.cjs   (capturas en tests/capturas/f14-logica/)
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..', '..');
const CAPTURAS = path.join(RAIZ, 'tests', 'capturas', 'f14-logica');
const PUERTO = 4293;
const BASE = `http://127.0.0.1:${PUERTO}/`;
const ARRANQUE_MS = 90000;
const TOPE_ABRIR_MS = 500;
/** 9 Mbps de bajada; 40 ms de latencia por pedido (una red de casa). */
const RED_9MBPS = { offline: false, latency: 40, downloadThroughput: (9e6 / 8) | 0, uploadThroughput: (3e6 / 8) | 0 };
const TROZO = /\/assets\/(editor|monitor)-logica-[^/]*\.js$/;
const TEXTO_CARGANDO = 'Cargando la lógica…';
const TEXTO_FALLO = 'No se pudo abrir la lógica. Revisa la conexión y vuelve a intentarlo.';

const fallas = [];
const errores = [];
const cifras = {};
function afirmar(cond, msg) {
  console.log(`  ${cond ? '✓' : '✗'} ${msg}`);
  if (!cond) fallas.push(msg);
  return cond;
}

async function abrir(ctx, etiqueta, { aceptarErrorDeRed = false } = {}) {
  const page = await ctx.newPage();
  const pedidos = [];
  page.on('request', (r) => pedidos.push(r.url()));
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    if (aceptarErrorDeRed && /Failed to (load|fetch)|ERR_FAILED|ERR_INTERNET_DISCONNECTED|dynamically imported module/i.test(m.text())) return;
    errores.push(`${etiqueta} · consola: ${m.text()}`);
  });
  page.on('pageerror', (e) => errores.push(`${etiqueta} · página: ${e.message}`));
  // Antes de cualquier script: anota cuándo aparece el panel de carga y cuándo el editor (un MutationObserver, sin esperar al sondeo de Playwright).
  await page.addInitScript(() => {
    const marcas = (window.__marcasLogica = { inicio: null, carga: null, editor: null, fallo: null });
    // El instante del toque o de la tecla, tal como lo recibe la página (sin lo que tarda Playwright en preparar el toque).
    const empieza = (e) => {
      if (marcas.inicio === null && marcas.editor === null) marcas.inicio = performance.now();
      void e;
    };
    document.addEventListener('pointerdown', (e) => e.target instanceof Element && e.target.closest('[data-prueba="logica"]') && empieza(e), true);
    document.addEventListener('touchstart', (e) => e.target instanceof Element && e.target.closest('[data-prueba="logica"]') && empieza(e), true);
    document.addEventListener('keydown', (e) => e.code === 'KeyL' && empieza(e), true);
    new MutationObserver(() => {
      const ahora = performance.now();
      if (marcas.carga === null && document.querySelector('[data-prueba="logica-carga"]')) marcas.carga = ahora;
      const ed = document.querySelector('[data-prueba="editor-logica"]');
      if (marcas.editor === null && ed && !ed.hidden) marcas.editor = ahora;
      if (marcas.fallo === null && document.querySelector('[data-prueba="logica-carga"][data-estado="fallo"]')) marcas.fallo = ahora;
    }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden', 'data-estado'] });
  });
  await page.goto(BASE + '?ejemplo=brazo');
  await page.waitForFunction(() => window.__blocky && window.__blocky.estado && window.__blocky.estado().modo === 'taller', null, { timeout: ARRANQUE_MS });
  await page.waitForTimeout(500);
  return { page, pedidos };
}

async function captura(page, nombre) {
  fs.mkdirSync(CAPTURAS, { recursive: true });
  await page.screenshot({ path: path.join(CAPTURAS, `${nombre}.png`) });
}

const reglas = (page) => page.locator('[data-prueba="editor-logica"] .bl-regla').count();

/** Abre Lógica (tecla o dedo) con la red a 9 Mbps y devuelve cuánto tardó el editor en quedar a la vista, en ms. */
async function abrirLogica(page, cdp, modo) {
  await cdp.send('Network.emulateNetworkConditions', RED_9MBPS);
  if (modo === 'tecla') {
    await page.mouse.click(5, 790); // foco en la página, fuera de los paneles
    await page.keyboard.press('KeyL');
  } else await page.tap('[data-prueba="logica"]');
  await page.waitForSelector('[data-prueba="editor-logica"]:not([hidden])', { timeout: 10000 });
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  const m = await page.evaluate(() => {
    const red = performance.getEntriesByType('resource').filter((r) => /\/assets\/(editor|monitor)-logica-/.test(r.name));
    return { ...window.__marcasLogica, redMs: red.length ? Math.max(...red.map((r) => r.responseEnd)) - Math.min(...red.map((r) => r.startTime)) : null };
  });
  return { ms: m.editor - m.inicio, redMs: m.redMs, cargaVista: m.carga !== null && m.carga <= m.editor };
}

async function caso(navegador, nombre, opciones, modo) {
  console.log(`\n${nombre}`);
  const ctx = await navegador.newContext(opciones);
  const { page, pedidos } = await abrir(ctx, nombre);
  afirmar(!pedidos.some((u) => TROZO.test(u)), `${nombre}: el taller arranca sin pedir el trozo del editor de lógica`);
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  const r = await abrirLogica(page, cdp, modo);
  cifras[nombre] = { totalMs: Math.round(r.ms), redMs: r.redMs === null ? null : Math.round(r.redMs) };
  afirmar(r.cargaVista, `${nombre}: sale «${TEXTO_CARGANDO}» antes que el editor`);
  afirmar(r.ms <= TOPE_ABRIR_MS, `${nombre}: abrir Lógica la primera vez a 9 Mbps tarda ${Math.round(r.ms)} ms (≤ ${TOPE_ABRIR_MS} ms)`);
  afirmar(pedidos.some((u) => TROZO.test(u)), `${nombre}: el trozo del editor se pidió al abrir`);
  afirmar((await page.getAttribute('[data-prueba="logica"]', 'aria-pressed')) === 'true', `${nombre}: el botón «Lógica» queda pulsado`);
  afirmar((await page.locator('[data-prueba="logica-carga"]').count()) === 0, `${nombre}: el panel de carga ya no está`);
  const antes = await reglas(page);
  if (modo === 'tecla') {
    await page.focus('[data-prueba="regla-nueva"]');
    await page.keyboard.press('Enter');
  } else await page.tap('[data-prueba="regla-nueva"]');
  await page.waitForSelector('.bl-regla--abierta', { timeout: 5000 });
  afirmar((await reglas(page)) === antes + 1, `${nombre}: se agrega una regla (${antes} → ${antes + 1})`);
  await captura(page, `${nombre}-editor`);
  // Cerrar y volver a abrir: ya no hay carga.
  await page.click('[data-prueba="logica-cerrar"]');
  await page.waitForSelector('[data-prueba="editor-logica"]', { state: 'hidden' });
  await page.evaluate(() => (window.__marcasLogica.carga = null));
  if (modo === 'tecla') await page.keyboard.press('KeyL');
  else await page.tap('[data-prueba="logica"]');
  await page.waitForSelector('[data-prueba="editor-logica"]:not([hidden])', { timeout: 5000 });
  afirmar((await page.evaluate(() => window.__marcasLogica.carga)) === null, `${nombre}: la segunda vez abre sin panel de carga`);
  await ctx.close();
}

async function casoFallo(navegador) {
  const nombre = 'sin-red';
  console.log(`\n${nombre}`);
  const ctx = await navegador.newContext({ viewport: { width: 1024, height: 1366 }, hasTouch: true });
  const { page } = await abrir(ctx, nombre, { aceptarErrorDeRed: true });
  const cortar = (ruta) => ruta.abort('internetdisconnected');
  await page.route(TROZO, cortar);
  await page.tap('[data-prueba="logica"]');
  await page.waitForSelector('[data-prueba="logica-carga"][data-estado="fallo"]', { timeout: 10000 });
  const texto = (await page.textContent('[data-prueba="logica-carga-texto"]'))?.trim();
  afirmar(texto === TEXTO_FALLO, `${nombre}: sale «${TEXTO_FALLO}»`);
  afirmar(await page.isVisible('[data-prueba="logica-reintentar"]'), `${nombre}: con «Reintentar» a la vista`);
  afirmar((await page.locator('[data-prueba="editor-logica"]').count()) === 0, `${nombre}: no queda una hoja vacía del editor`);
  await captura(page, `${nombre}-fallo`);
  // Esc cierra el panel de carga y suelta el botón.
  await page.keyboard.press('Escape');
  await page.waitForSelector('[data-prueba="logica-carga"]', { state: 'detached', timeout: 3000 }).catch(() => undefined);
  afirmar((await page.locator('[data-prueba="logica-carga"]').count()) === 0, `${nombre}: Esc cierra el panel de carga`);
  afirmar((await page.getAttribute('[data-prueba="logica"]', 'aria-pressed')) === 'false', `${nombre}: el botón «Lógica» se suelta`);
  // Otra vez sin red, y «Reintentar» con la red de vuelta.
  await page.tap('[data-prueba="logica"]');
  await page.waitForSelector('[data-prueba="logica-carga"][data-estado="fallo"]', { timeout: 10000 });
  await page.unroute(TROZO, cortar);
  await page.tap('[data-prueba="logica-reintentar"]');
  await page.waitForSelector('[data-prueba="editor-logica"]:not([hidden])', { timeout: 10000 });
  afirmar(true, `${nombre}: «Reintentar» con la red de vuelta abre el editor`);
  await ctx.close();
}

(async () => {
  if (!fs.existsSync(path.join(RAIZ, 'dist', 'index.html'))) {
    console.error('Falta dist/: corre antes `npx vite build`.');
    process.exit(2);
  }
  const { preview } = await import('vite');
  const servidor = await preview({ root: RAIZ, logLevel: 'error', preview: { port: PUERTO, strictPort: true, host: '127.0.0.1' } });
  const navegador = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  try {
    await caso(navegador, 'teclado-1280x800', { viewport: { width: 1280, height: 800 } }, 'tecla');
    await caso(navegador, 'toque-1024x1366', { viewport: { width: 1024, height: 1366 }, hasTouch: true }, 'dedo');
    await casoFallo(navegador);
  } catch (e) {
    fallas.push(`excepción: ${e && e.stack ? e.stack : e}`);
  } finally {
    await navegador.close();
    await servidor.close();
  }
  for (const f of fallas.filter((x) => x.startsWith('excepción'))) console.log(f);
  afirmar(errores.length === 0, `sin errores de consola ni de página${errores.length ? ': ' + errores.join(' | ') : ''}`);
  console.log(`\nAbrir Lógica la primera vez a 9 Mbps (ms): ${JSON.stringify(cifras)}`);
  if (fallas.length) {
    console.log(`\n${fallas.length} falla(s).`);
    process.exit(1);
  }
  console.log('\nTodo pasa.');
})();
