// Prueba de punta a punta de BL-MJ-1 en Chromium (Playwright): Blocky abre sin internet y avisa de una versión nueva.
// Sirve una copia de dist/ con `vite preview` y comprueba, sin errores de página:
//   1) el build trae sw.js y manifest.webmanifest, y el precache incluye el JS de la app (con el WebAssembly de Rapier);
//   2) el service worker se instala y controla la página tras recargar;
//   3) con la red cortada (`context.setOffline(true)`) se recarga y el taller abre (y también con `?f12`, otra URL);
//   4) con red otra vez, si cambia sw.js (otra versión publicada), sale la placa «Hay una versión nueva · Recargar»,
//      se llega con teclado y «Recargar» activa la versión nueva y recarga.
// Uso: npx vite build && node tests/unit/pwa/sin-conexion.cjs   (o `npm run sin-conexion`, que construye antes)
// Vive en tests/unit/pwa/ por el territorio de BL-MJ-1; Vitest no la toma (solo corre *.test.ts).
const { chromium } = require('playwright');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..', '..');
const DIST = path.join(RAIZ, 'dist');
const PUERTO = 4293;
const BASE = `http://127.0.0.1:${PUERTO}/`;
const ARRANQUE_MS = 60000;

const fallas = [];
const errores = [];
function afirmar(cond, msg) {
  console.log((cond ? '  ✓ ' : '  ✗ ') + msg);
  if (!cond) fallas.push(msg);
  return cond;
}

async function arranca(page) {
  try {
    await page.waitForFunction(() => (window.__blocky && window.__blocky.estado) || document.querySelector('.bl-error'), null, { timeout: ARRANQUE_MS });
  } catch {
    /* lo dice quien llama */
  }
  const cartel = await page.locator('.bl-error').count();
  const modo = await page.evaluate(() => (window.__blocky && window.__blocky.estado ? window.__blocky.estado().modo : null));
  return cartel === 0 && modo === 'taller';
}

(async () => {
  // 1) El build.
  afirmar(fs.existsSync(path.join(DIST, 'sw.js')), 'npm run build deja dist/sw.js');
  afirmar(fs.existsSync(path.join(DIST, 'manifest.webmanifest')), 'npm run build deja dist/manifest.webmanifest');
  const sw = fs.existsSync(path.join(DIST, 'sw.js')) ? fs.readFileSync(path.join(DIST, 'sw.js'), 'utf8') : '';
  const jsApp = fs.readdirSync(path.join(DIST, 'assets')).filter((f) => /^index-.*\.js$/.test(f));
  afirmar(jsApp.length > 0 && jsApp.every((f) => sw.includes(`assets/${f}`)), `el precache incluye el JS de la app (${jsApp.join(', ')})`);
  const manifiesto = JSON.parse(fs.readFileSync(path.join(DIST, 'manifest.webmanifest'), 'utf8'));
  afirmar(manifiesto.display === 'standalone' && manifiesto.orientation === 'any' && manifiesto.icons.length >= 2, 'manifiesto: standalone, orientación libre, íconos');

  // Copia de dist/ para poder cambiar sw.js sin tocar el build.
  const copia = fs.mkdtempSync(path.join(os.tmpdir(), 'blocky-pwa-'));
  fs.cpSync(DIST, copia, { recursive: true });

  const { preview } = await import('vite');
  const servidor = await preview({ root: RAIZ, logLevel: 'error', build: { outDir: copia }, preview: { port: PUERTO, strictPort: true, host: '127.0.0.1' } });
  const navegador = await chromium.launch();
  const ctx = await navegador.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errores.push(e.message));

  try {
    // 2) Instalar el service worker.
    await page.goto(BASE);
    afirmar(await arranca(page), 'con red: el taller abre');
    const activo = await page.evaluate(async () => {
      const r = await navigator.serviceWorker.ready;
      return Boolean(r.active);
    });
    afirmar(activo, 'el service worker queda activo');
    await page.reload();
    afirmar(await arranca(page), 'recarga con red: el taller abre');
    afirmar(await page.evaluate(() => Boolean(navigator.serviceWorker.controller)), 'el service worker controla la página');

    // 3) Sin red.
    await ctx.setOffline(true);
    await page.reload();
    afirmar(await arranca(page), 'sin red: recargar abre el taller');
    await page.goto(BASE + '?f12');
    afirmar(await arranca(page), 'sin red: abrir ?f12 (otra URL) abre el taller');
    afirmar(await page.evaluate(() => navigator.onLine === false), 'la página se sabe sin red');
    await ctx.setOffline(false);

    // 4) Versión nueva: cambia sw.js en el servidor y se le pide al registro que revise.
    await page.goto(BASE);
    afirmar(await arranca(page), 'con red de nuevo: el taller abre');
    fs.appendFileSync(path.join(copia, 'sw.js'), '\n// otra versión\n');
    await page.evaluate(async () => {
      const r = await navigator.serviceWorker.getRegistration();
      await r.update();
    });
    const placa = page.locator('.bl-aviso-version');
    let hay = false;
    try {
      await placa.waitFor({ state: 'visible', timeout: 30000 });
      hay = true;
    } catch {
      /* lo dice la afirmación */
    }
    afirmar(hay, 'sale la placa «Hay una versión nueva · Recargar»');
    if (hay) {
      const texto = (await placa.textContent()) || '';
      afirmar(texto.includes('Hay una versión nueva') && texto.includes('Recargar'), `la placa dice «${texto}»`);
      const caja = await page.locator('.bl-aviso-version__recargar').boundingBox();
      afirmar(caja && caja.height >= 44 && caja.width >= 44, `«Recargar» mide al menos 44 × 44 (${caja && Math.round(caja.width)} × ${caja && Math.round(caja.height)})`);
      // Teclado: Tab hasta «Recargar» y Espacio.
      let enfocado = false;
      for (let i = 0; i < 60 && !enfocado; i++) {
        await page.keyboard.press('Tab');
        enfocado = await page.evaluate(() => document.activeElement && document.activeElement.classList.contains('bl-aviso-version__recargar'));
      }
      afirmar(enfocado, 'Tab llega a «Recargar»');
      const navego = page.waitForEvent('framenavigated', { timeout: 30000 }).then(() => true, () => false);
      if (enfocado) await page.keyboard.press('Space');
      else await page.locator('.bl-aviso-version__recargar').click();
      afirmar(await navego, '«Recargar» activa la versión nueva y recarga');
      afirmar(await arranca(page), 'tras recargar: el taller abre');
      afirmar((await page.locator('.bl-aviso-version').count()) === 0, 'tras recargar: no queda la placa');
    }
  } finally {
    await navegador.close();
    await new Promise((r) => servidor.httpServer.close(r));
    fs.rmSync(copia, { recursive: true, force: true });
  }

  afirmar(errores.length === 0, `sin errores de página${errores.length ? ': ' + errores.join(' | ') : ''}`);
  console.log(fallas.length ? `\n${fallas.length} fallas` : '\nTodo pasa');
  process.exit(fallas.length ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
