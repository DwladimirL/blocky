// BL-MJ-2: recorrido en Chromium del autoguardado y la hoja «Seguir con lo de la última vez · Empezar de cero», y sin IndexedDB.
// Uso: npx vite build && node tests/unit/autoguardado/recorrido.cjs   (capturas en tests/capturas/autoguardado/; 1280 × 800 y 1024 × 1366 con toque)
const { chromium } = require('playwright');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..', '..');
const CAPTURAS = path.join(RAIZ, 'tests', 'capturas', 'autoguardado');
const PUERTO = 4293;
const BASE = `http://127.0.0.1:${PUERTO}/`;
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const fallas = [];
const errores = [];
function afirmar(c, m) {
  console.log(`  ${c ? '✓' : '✗'} ${m}`);
  if (!c) fallas.push(m);
  return c;
}
async function abrir(ctx, ruta, etiqueta) {
  const page = await ctx.newPage();
  page.on('console', (m) => m.type() === 'error' && errores.push(`${etiqueta} · ${m.text()}`));
  page.on('pageerror', (e) => errores.push(`${etiqueta} · ${e.message}`));
  await page.goto(BASE + ruta);
  await page.waitForFunction(() => window.__blocky && window.__blocky.estado, null, { timeout: 60000 });
  return page;
}
const piezas = (p) => p.evaluate(() => window.__blocky.estado().grafo.piezas.length);
const hoja = (p) => p.locator('[data-prueba="recuperar"]');
async function foto(p, n) {
  fs.mkdirSync(CAPTURAS, { recursive: true });
  await p.screenshot({ path: path.join(CAPTURAS, `${n}.png`) });
}

async function conIndexedDB(browser, tam, toque, sufijo) {
  console.log(`Con IndexedDB · ${tam.width}×${tam.height}`);
  const ctx = await browser.newContext({ viewport: tam, hasTouch: toque, isMobile: false });
  const ej = await abrir(ctx, '?ejemplo=chasis-esculpido', 'ejemplo');
  const grafo = await ej.evaluate(() => window.__blocky.estado().grafo);
  await ej.close();
  const p = await abrir(ctx, '', 'taller');
  afirmar((await hoja(p).count()) === 0, 'la primera vez no sale la hoja');
  await p.evaluate((g) => window.__blocky.f10.abrirGrafo(g), grafo);
  const n = await piezas(p);
  await esperar(1000);
  await p.reload();
  await p.waitForFunction(() => window.__blocky && window.__blocky.estado);
  await esperar(600);
  afirmar((await hoja(p).count()) === 0, 'recargar 1 s después del cambio: aún no se escribió (antirrebote de 2 s)');
  await p.evaluate((g) => window.__blocky.f10.abrirGrafo(g), grafo);
  await esperar(2600);
  await p.reload();
  await p.waitForFunction(() => window.__blocky && window.__blocky.estado);
  await hoja(p).waitFor({ timeout: 5000 }).catch(() => {});
  afirmar(await hoja(p).isVisible(), 'tras 2 s y recargar sale «Seguir con lo de la última vez»');
  afirmar((await p.evaluate(() => document.activeElement?.dataset.accion)) === 'recuperar-seguir', 'el foco está en «Seguir» (teclado)');
  await foto(p, `hoja-${sufijo}`);
  if (toque) await p.locator('[data-accion="recuperar-seguir"]').tap();
  else await p.keyboard.press('Enter');
  await esperar(300);
  afirmar((await hoja(p).count()) === 0, 'la hoja se cierra al elegir');
  afirmar((await piezas(p)) === n, `«Seguir» trae el vehículo (${n} piezas)`);
  await foto(p, `seguir-${sufijo}`);
  await p.reload();
  await p.waitForFunction(() => window.__blocky && window.__blocky.estado);
  await hoja(p).waitFor({ timeout: 5000 }).catch(() => {});
  if (toque) await p.locator('[data-accion="recuperar-cero"]').tap();
  else await p.locator('[data-accion="recuperar-cero"]').click();
  await esperar(300);
  afirmar((await piezas(p)) === 0, '«Empezar de cero» deja el taller vacío');
  await p.reload();
  await p.waitForFunction(() => window.__blocky && window.__blocky.estado);
  await esperar(1000);
  afirmar((await hoja(p).count()) === 0, 'tras «Empezar de cero» y recargar, la hoja ya no sale');
  await ctx.close();
}

async function sinIndexedDB(browser) {
  console.log('Sin IndexedDB (navegación privada)');
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await ctx.addInitScript(() => Object.defineProperty(window, 'indexedDB', { value: undefined, configurable: true }));
  const antes = errores.length;
  const p = await abrir(ctx, '', 'sin-idb');
  await esperar(800);
  const avisos = await p.evaluate(() => document.body.innerText);
  afirmar(/no se guarda al cerrar/.test(avisos), 'avisa «no se guarda al cerrar»');
  await foto(p, 'sin-indexeddb');
  await p.locator('[data-prueba="planos"] >> visible=true').first().click();
  await esperar(500);
  afirmar(errores.length === antes, `sin errores de consola al arrancar y abrir Planos (${errores.slice(antes).join(' | ') || 'ninguno'})`);
  await ctx.close();
}

(async () => {
  const servidor = spawn('npx', ['vite', 'preview', '--port', String(PUERTO), '--strictPort', '--host', '127.0.0.1'], { cwd: RAIZ, stdio: 'ignore' });
  await esperar(2500);
  const browser = await chromium.launch();
  try {
    await conIndexedDB(browser, { width: 1280, height: 800 }, false, 'L');
    await conIndexedDB(browser, { width: 1024, height: 1366 }, true, 'iPad');
    await sinIndexedDB(browser);
  } finally {
    await browser.close();
    servidor.kill();
  }
  afirmar(errores.length === 0, `sin errores de consola (${errores.join(' | ') || 'ninguno'})`);
  console.log(fallas.length ? `FALLA: ${fallas.length}` : 'PASA');
  process.exit(fallas.length ? 1 : 0);
})();
