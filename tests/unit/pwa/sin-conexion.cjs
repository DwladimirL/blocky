// Prueba de punta a punta de BL-MJ-1 en Chromium (Playwright): Blocky abre sin internet y avisa de una versión nueva.
// Sirve una copia de dist/ con `vite preview` y comprueba, sin errores de página:
//   1) el build trae sw.js y manifest.webmanifest, y el precache incluye el JS de la app (con el WebAssembly de Rapier);
//   2) el service worker se instala y controla la página tras recargar;
//   3) con la red cortada (`context.setOffline(true)`) se recarga y el taller abre (y también con `?f12`, otra URL); desde F14 (BL-T14-CARGA, D-124)
//      además la física (su propio trozo, `modulo-fisica-*.js`, en el precache) carga sin red: la prueba entra y Modelar calcula los convexos de un bisel;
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

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

/** F14 (BL-T14-CARGA): sin red, la física carga del precache: la prueba del carro entra y Modelar calcula los convexos de un bisel. */
async function sinRedFisica(page) {
  await page.goto(BASE + '?ejemplo=chasis-esculpido');
  afirmar(await arranca(page), 'sin red: abre el carro de ejemplo en el taller');
  const lista = await page
    .waitForFunction(() => window.__blockyCarga && window.__blockyCarga.fisica() === 'lista', null, { timeout: 30000 })
    .then(() => true, () => false);
  afirmar(lista, 'sin red: la física se precarga del precache tras abrir el taller');
  await page.locator('[data-prueba="probar"] >> visible=true').first().click();
  const entra = await page
    .waitForFunction(() => window.__blocky.estado().modo === 'manejo' && window.__blocky.estado().telemetria !== null, null, { timeout: 15000 })
    .then(() => true, () => false);
  afirmar(entra, 'sin red: «Probar ▶» entra a la prueba');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.__blocky.estado().modo === 'taller', null, { timeout: 10000 }).catch(() => {});
  // Modelar: un Bloque solo, elegirlo, Modelar · Malla · Bisel, Intro; los convexos se calculan fuera del cuadro con la física del precache.
  await page.evaluate(() => {
    const g = structuredClone(window.__blocky.estado().grafo);
    g.piezas = [{ uid: 'bloque-sc', tipo: 'bloque', posicion: [0, 0.25, 0], rotacion: [0, 0, 0], enGrilla: true }];
    g.uniones = [];
    g.controles = [];
    window.__blocky.f10.abrirGrafo(g);
    window.__blocky.f10.ponerEspejo(false);
  });
  await esperar(800);
  const q = await page.evaluate(() => window.__blocky.escena.aPantalla([0.12, 0.5, 0.12]));
  await page.mouse.move(q.x - 3, q.y);
  await page.mouse.move(q.x, q.y);
  await esperar(200);
  await page.mouse.click(q.x, q.y);
  await esperar(450);
  for (const [sel, nota] of [
    ['[data-prueba="ctx-modelar"]', 'Modelar'],
    ['[data-prueba="hoja-pestana-malla"]', 'pestaña Malla'],
    ['[data-prueba="mod-abrir-bisel"]', 'Bisel'],
  ]) {
    const ok = await page
      .locator(`${sel} >> visible=true`)
      .first()
      .click({ timeout: 5000 })
      .then(() => true, () => false);
    if (!afirmar(ok, `sin red: Modelar abre (${nota})`)) return;
    await esperar(400);
  }
  await page.evaluate(() => document.activeElement && document.activeElement.blur());
  await page.keyboard.press('Enter');
  const convexos = await page
    .waitForFunction(() => (window.__blocky.estado().grafo.piezas[0]?.malla?.convexos?.length ?? 0) > 0, null, { timeout: 15000 })
    .then(() => true, () => false);
  const caras = await page.evaluate(() => window.__blocky.estado().grafo.piezas[0]?.malla?.caras.length ?? 0);
  afirmar(convexos, `sin red: el bisel se aplica (${caras} caras) y sus convexos se calculan con la física del precache`);
}

(async () => {
  // 1) El build.
  afirmar(fs.existsSync(path.join(DIST, 'sw.js')), 'npm run build deja dist/sw.js');
  afirmar(fs.existsSync(path.join(DIST, 'manifest.webmanifest')), 'npm run build deja dist/manifest.webmanifest');
  const sw = fs.existsSync(path.join(DIST, 'sw.js')) ? fs.readFileSync(path.join(DIST, 'sw.js'), 'utf8') : '';
  const jsApp = fs.readdirSync(path.join(DIST, 'assets')).filter((f) => /^index-.*\.js$/.test(f));
  afirmar(jsApp.length > 0 && jsApp.every((f) => sw.includes(`assets/${f}`)), `el precache incluye el JS de la app (${jsApp.join(', ')})`);
  // F14 (D-124): cada trozo de JS y cada .wasm del build va al precache (la física va aparte desde F14).
  const trozos = fs.readdirSync(path.join(DIST, 'assets')).filter((f) => /\.(js|wasm)$/.test(f));
  const fuera = trozos.filter((f) => !sw.includes(`assets/${f}`));
  afirmar(trozos.some((f) => /^modulo-fisica-.*\.js$/.test(f)), 'el build trae el trozo de la física aparte (modulo-fisica-*.js)');
  afirmar(fuera.length === 0, `el precache incluye todos los trozos de JS y WASM (${trozos.length}${fuera.length ? `; faltan ${fuera.join(', ')}` : ''})`);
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
    await sinRedFisica(page);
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
