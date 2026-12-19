// Prueba de humo de punta a punta en Chromium (Playwright), la que corre el CI en cada PR (trabajo `humo` de .github/workflows/ci.yml).
// Sirve el build de dist/ con `vite preview` y comprueba tres cosas, sin errores de consola ni de página:
//   1) el juego arranca: aparece `window.__blocky`, el modo es «taller» y no sale el cartel «Blocky no pudo arrancar»;
//   2) el taller coloca una pieza: se toma el bloque de la paleta y se pone en el suelo (0 → 1 pieza);
//   3) la prueba del carro corre: con `?ejemplo=chasis-esculpido`, «Probar», W unos segundos; hay telemetría y el carro avanza.
// Uso: npx vite build && node tests/e2e/humo.cjs   (en 1280 × 800 con ratón y teclado; capturas en tests/capturas/humo/ si falla)
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..');
const DIST = path.join(RAIZ, 'dist');
const CAPTURAS = path.join(RAIZ, 'tests', 'capturas', 'humo');
const PUERTO = 4291;
const BASE = `http://127.0.0.1:${PUERTO}/`;
const ARRANQUE_MS = 60000;
const MANEJO_S = 5;
const VELOCIDAD_MIN_KMH = 3;

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const fallas = [];
const errores = [];

function afirmar(cond, msg) {
  if (cond) console.log('  ✓ ' + msg);
  else {
    fallas.push(msg);
    console.log('  ✗ ' + msg);
  }
  return cond;
}

/** Abre una página nueva que anota cada error de consola y cada excepción sin atrapar. */
async function abrir(ctx, ruta, etiqueta) {
  const page = await ctx.newPage();
  page.on('console', (m) => {
    if (m.type() === 'error') errores.push(`${etiqueta} · consola: ${m.text()}`);
  });
  page.on('pageerror', (e) => errores.push(`${etiqueta} · página: ${e.message}`));
  await page.goto(BASE + ruta);
  return page;
}

/** Espera a que el juego arranque (o a que diga que no pudo) y lo comprueba. */
async function arranca(page, etiqueta) {
  try {
    await page.waitForFunction(() => (window.__blocky && window.__blocky.estado) || document.querySelector('.bl-error'), null, { timeout: ARRANQUE_MS });
  } catch {
    /* lo dice la afirmación de abajo */
  }
  const cartel = await page.locator('.bl-error').count();
  const listo = await page.evaluate(() => Boolean(window.__blocky && window.__blocky.estado));
  const ok = afirmar(listo && cartel === 0, `${etiqueta}: el juego arranca (sin el cartel «no pudo arrancar»)`);
  if (!ok && cartel) console.log('    ' + (await page.locator('.bl-error').first().textContent()));
  return ok;
}

const estado = (page) => page.evaluate(() => window.__blocky.estado());

async function capturar(page, nombre) {
  fs.mkdirSync(CAPTURAS, { recursive: true });
  await page.screenshot({ path: path.join(CAPTURAS, `${nombre}.png`) }).catch(() => {});
}

/** 1 y 2: el taller vacío arranca y coloca un bloque en el suelo. */
async function taller(ctx) {
  console.log('Taller');
  const page = await abrir(ctx, '', 'taller');
  if (!(await arranca(page, 'taller'))) return capturar(page, 'taller-arranque');
  let e = await estado(page);
  afirmar(e.modo === 'taller', `abre en el taller (modo «${e.modo}»)`);
  const antes = e.grafo.piezas.length;
  await page.locator('[data-prueba="pieza-bloque"] >> visible=true').first().click();
  await esperar(250);
  const p = await page.evaluate(() => window.__blocky.escena.aPantalla([-0.25, 0, 0.5]));
  await page.mouse.move(p.x - 3, p.y);
  await page.mouse.move(p.x, p.y);
  await esperar(250);
  e = await estado(page);
  afirmar(Boolean(e.candidata && e.candidata.valida), 'el bloque en la mano tiene un lugar válido en el suelo');
  await page.mouse.click(p.x, p.y);
  await page.waitForFunction((n) => window.__blocky.estado().grafo.piezas.length === n + 1, antes, { timeout: 5000 }).catch(() => {});
  e = await estado(page);
  if (!afirmar(e.grafo.piezas.length === antes + 1, `coloca un bloque (${antes} → ${e.grafo.piezas.length} piezas)`)) await capturar(page, 'taller-colocar');
  await page.close();
}

/** 3: el carro de ejemplo se prueba unos segundos y avanza; probar no cambia el grafo (D-11). */
async function prueba(ctx) {
  console.log('Prueba del carro');
  const page = await abrir(ctx, '?ejemplo=chasis-esculpido', 'prueba');
  if (!(await arranca(page, 'prueba'))) return capturar(page, 'prueba-arranque');
  const grafoAntes = JSON.stringify((await estado(page)).grafo);
  afirmar(JSON.parse(grafoAntes).piezas.length > 0, 'el carro de ejemplo está en el taller');
  await page.locator('[data-prueba="probar"] >> visible=true').first().click();
  await page.waitForFunction(() => window.__blocky.estado().telemetria !== null, null, { timeout: 15000 }).catch(() => {});
  let e = await estado(page);
  if (!afirmar(e.modo === 'manejo' && e.telemetria !== null, `entra a la prueba (modo «${e.modo}», con telemetría)`)) return capturar(page, 'prueba-entrar');
  await page.keyboard.down('KeyW');
  let vMax = 0;
  for (let i = 0; i < MANEJO_S * 5; i++) {
    await esperar(200);
    e = await estado(page);
    if (e.telemetria) vMax = Math.max(vMax, e.telemetria.velocidadKmh);
  }
  await page.keyboard.up('KeyW');
  if (!afirmar(vMax >= VELOCIDAD_MIN_KMH, `con W durante ${MANEJO_S} s el carro avanza (${vMax.toFixed(1)} km/h máximo)`)) await capturar(page, 'prueba-manejo');
  await page.evaluate(() => document.querySelector('[data-accion="subirNivel"]')?.click());
  await esperar(800);
  e = await estado(page);
  afirmar(e.modo === 'taller' && JSON.stringify(e.grafo) === grafoAntes, 'vuelve al taller y probar no cambió el grafo (D-11)');
  await page.close();
}

async function main() {
  if (!fs.existsSync(path.join(DIST, 'index.html'))) {
    console.error('Falta dist/: corre antes «npx vite build».');
    process.exit(2);
  }
  const t0 = Date.now();
  const { preview } = await import('vite');
  const servidor = await preview({ root: RAIZ, logLevel: 'error', preview: { port: PUERTO, strictPort: true, host: '127.0.0.1' } });
  // SwiftShader: sin GPU (CI y contenedores) Three.js no arranca con el WebGL por defecto.
  const navegador = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  try {
    const ctx = await navegador.newContext({ viewport: { width: 1280, height: 800 } });
    await taller(ctx);
    await prueba(ctx);
    await ctx.close();
  } finally {
    await navegador.close();
    await servidor.close();
  }
  afirmar(errores.length === 0, `sin errores de consola ni de página (${errores.length})`);
  for (const e of errores) console.log('    ' + e);
  console.log(`\n${fallas.length === 0 ? 'PASA' : `FALLA (${fallas.length})`} · ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  process.exit(fallas.length === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
