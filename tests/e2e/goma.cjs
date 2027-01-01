// H12 (F24): «Goma: De serie / Deportiva» en Ajustar de la rueda: se elige, se pone en todas, se deshace. Sobre `dist/` (antes, `npx vite build`).
// Laptop con teclado e iPad vertical con toque. Uso: node tests/e2e/goma.cjs · CAPTURAS=<carpeta> guarda una imagen de cada uno.
const { chromium } = require('playwright');
const { spawn } = require('node:child_process');
const path = require('node:path');
const { abrirHoja } = require('./f9-hojas.cjs');

const RAIZ = path.resolve(__dirname, '..', '..');
const PUERTO = Number(process.env.PUERTO ?? 4237);
const URL_JUEGO = `http://localhost:${PUERTO}/?ejemplo=carro`;
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
function afirmar(cond, msg) {
  if (!cond) throw new Error('FALLA: ' + msg);
  console.log('  ✓ ' + msg);
}

async function correr(browser, nombre, opciones, tactil) {
  console.log(nombre);
  const ctx = await browser.newContext(opciones);
  const page = await ctx.newPage();
  const errores = [];
  page.on('pageerror', (e) => errores.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && errores.push(m.text()));
  await page.goto(URL_JUEGO);
  await page.waitForFunction(() => window.__blocky?.estado().grafo.piezas.length > 0, null, { timeout: 30000 });
  await esperar(500);
  const ruedas = () => page.evaluate(() => window.__blocky.estado().grafo.piezas.filter((p) => p.tipo === 'rueda').map((p) => p.rueda?.goma ?? 'serie'));
  const uid = await page.evaluate(() => window.__blocky.estado().grafo.piezas.find((p) => p.tipo === 'rueda').uid);
  const todas = page.locator('[data-prueba="goma-todas"]');
  const deportiva = page.locator('[data-prueba="goma-deportiva"]');
  const tocar = async (l) => {
    if (tactil) await l.tap();
    else {
      await l.focus();
      await page.keyboard.press('Enter');
    }
    await esperar(250);
  };
  await abrirHoja(page, tactil, 'ajustar', uid);
  afirmar((await page.getAttribute('[data-prueba="goma-serie"]', 'aria-checked')) === 'true' && !(await todas.isVisible()), 'empieza en «De serie», sin botón de todas');
  await tocar(deportiva);
  const n = (await ruedas()).length;
  afirmar((await ruedas()).filter((g) => g === 'deportiva').length === 1 && (await deportiva.getAttribute('aria-checked')) === 'true', '«Deportiva» queda puesta en esa rueda');
  const caja = await deportiva.boundingBox();
  afirmar(caja.height >= 44, 'el botón mide 44 px o más');
  await deportiva.scrollIntoViewIfNeeded();
  if (process.env.CAPTURAS) await page.screenshot({ path: path.join(process.env.CAPTURAS, `goma-${nombre}.png`) });
  await tocar(todas);
  afirmar((await ruedas()).every((g) => g === 'deportiva') && !(await todas.isVisible()), `«Ponerla en todas las ruedas» la pone en las ${n}`);
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press('Control+z');
  await esperar(250);
  afirmar((await ruedas()).filter((g) => g === 'deportiva').length === 1, 'deshacer quita solo ese paso');
  afirmar(errores.length === 0, `sin errores de consola ${errores.join(' · ')}`);
  await ctx.close();
}

(async () => {
  const servidor = spawn(process.execPath, [path.join(RAIZ, 'node_modules', 'vite', 'bin', 'vite.js'), 'preview', '--port', String(PUERTO), '--strictPort'], { cwd: RAIZ, stdio: 'ignore' });
  for (let i = 0; i < 50 && !(await fetch(URL_JUEGO).then((r) => r.ok, () => false)); i++) await esperar(200);
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  let codigo = 0;
  try {
    await correr(browser, 'laptop', { viewport: { width: 1280, height: 800 } }, false);
    await correr(browser, 'ipad-vertical', { viewport: { width: 1024, height: 1366 }, isMobile: true, hasTouch: true }, true);
  } catch (e) {
    codigo = 1;
    console.error(e);
  } finally {
    await browser.close();
    servidor.kill();
  }
  process.exit(codigo);
})();
