// BL-T6-RELOJ de punta a punta en Chromium (Playwright): «Mi primer reloj» abierto con `?escenario=banco&ejemplo=primer-reloj`.
// Se prueba en el banco y, tras unos segundos, la telemetría trae el escape `x1` con su período (≈ 2,000 s) y los dientes que avanzó.
// Necesita los dos cambios pedidos al cierre (src/main.ts abre el ejemplo; src/fisica/simulacion.ts arma los escapes y llena `escapesBanco`): sin ellos, falla
// diciendo cuál falta. 1280 × 800 con teclado y 390 × 844 con toque. Uso: node tests/e2e/reloj.cjs. Capturas en tests/capturas/reloj/.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..');
const CAPTURAS = path.join(RAIZ, 'tests', 'capturas', 'reloj');
const PUERTO = 4197;
const BASE = `http://localhost:${PUERTO}/?escenario=banco&ejemplo=primer-reloj`;
/** Piezas del ejemplo: 2 bloques de bancada, la viga, el escape, 14 engranajes y 3 manecillas. */
const PIEZAS_RELOJ = 21;
const errores = [];
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
function afirmar(cond, msg) {
  if (!cond) throw new Error('FALLA: ' + msg);
  console.log('  ✓ ' + msg);
}

async function correr(browser, nombre, opciones, tactil) {
  console.log(`\n== ${nombre} ==`);
  const ctx = await browser.newContext(opciones);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errores.push(`${nombre}: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && errores.push(`${nombre} consola: ${m.text()}`));
  let n = 0;
  const captura = async (paso) => {
    await esperar(300);
    const archivo = `${nombre}-${String(++n).padStart(2, '0')}-${paso}.jpg`;
    await page.screenshot({ path: path.join(CAPTURAS, archivo), type: 'jpeg', quality: 82 });
    console.log('  📷 ' + archivo);
  };
  const tocar = (sel) => (tactil ? page.tap(sel) : page.click(sel));
  await page.goto(BASE);
  await page.waitForFunction(() => window.__blocky, null, { timeout: 60000 });
  const piezas = await page.evaluate(() => window.__blocky.estado().grafo.piezas.length);
  afirmar(piezas === PIEZAS_RELOJ, `el enlace abre «Mi primer reloj» (${piezas} piezas; sin el cambio de src/main.ts abre el vehículo de siempre)`);
  await captura('taller');

  await tocar('[data-prueba="probar"]');
  await esperar(6000);
  await captura('banco');
  const t = await page.evaluate(() => window.__blocky.estado().telemetria);
  afirmar(t && Array.isArray(t.escapesBanco), 'la telemetría del banco trae `escapesBanco` (sin el cambio de src/fisica/simulacion.ts no lo trae)');
  const e = t.escapesBanco.find((x) => x.uid === 'x1');
  console.log('  escape:', JSON.stringify(e));
  afirmar(e && Math.abs(e.periodoS - 2) < 0.001, `el banco lee el período del escape: ${e && e.periodoS.toFixed(4)} s`);
  afirmar(e.dientesAvanzados >= 1, `el escape avanzó ${e.dientesAvanzados} dientes (uno cada ${e.periodoS.toFixed(3)} s)`);
  const antes = e.dientesAvanzados;
  await esperar(4500);
  const despues = await page.evaluate(() => window.__blocky.estado().telemetria.escapesBanco.find((x) => x.uid === 'x1').dientesAvanzados);
  afirmar(despues > antes, `sigue avanzando: ${antes} → ${despues} dientes`);
  await ctx.close();
}

(async () => {
  fs.mkdirSync(CAPTURAS, { recursive: true });
  const { createServer } = await import('vite');
  const servidor = await createServer({ root: RAIZ, logLevel: 'error', server: { port: PUERTO, strictPort: true, host: '127.0.0.1' } });
  await servidor.listen();
  const browser = await chromium.launch();
  try {
    await correr(browser, 'laptop', { viewport: { width: 1280, height: 800 } }, false);
    await correr(browser, 'telefono', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 }, true);
    afirmar(errores.length === 0, `sin errores de consola (${errores.length})`);
  } catch (e) {
    console.error(e.message, errores);
    process.exitCode = 1;
  } finally {
    await browser.close();
    await servidor.close();
  }
})();
