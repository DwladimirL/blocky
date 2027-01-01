// F24 (BL-T24-PIEZA): sin internet, tu motor sigue: con el build de dist/ ya visitado una vez y la red cortada, salen «Mis motores», un carro con motor propio abre con sus cifras, se maneja, y «Editar motor» abre el taller de motores.
// Completa a `tests/unit/pwa/sin-conexion.cjs`, que no lleva motor propio. Uso: npx vite build && node tests/e2e/motor-propio-f24-sin-red.cjs
const { chromium } = require('playwright');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..');
const PUERTO = Number(process.env.PUERTO ?? 4331);
const BASE = `http://127.0.0.1:${PUERTO}/`;
const fallas = [];
const afirmar = (cond, msg) => {
  console.log(`  ${cond ? '✓' : '✗'} ${msg}`);
  if (!cond) fallas.push(msg);
};

/** El carro con su motor y lo que guarda el taller de motores, con el código del juego. */
async function preparar() {
  const { createServer } = await import('vite');
  const v = await createServer({ root: RAIZ, logLevel: 'error', server: { middlewareMode: true, hmr: false }, optimizeDeps: { noDiscovery: true }, appType: 'custom' });
  try {
    const { CARRO_MOTOR_PROPIO_EJEMPLO } = await v.ssrLoadModule('/src/contratos/ejemplos/motor-propio.ts');
    const { guardarMios } = await v.ssrLoadModule('/src/taller-motores/guardados.ts');
    const { DE_FABRICA, normalizar } = await v.ssrLoadModule('/src/taller-motores/modelo.ts');
    const guardado = {};
    guardarMios({ getItem: (k) => guardado[k] ?? null, setItem: (k, x) => (guardado[k] = x), removeItem: (k) => delete guardado[k] }, [normalizar({ ...structuredClone(DE_FABRICA[0].config), nombre: 'Uno mío' })]);
    return { carro: CARRO_MOTOR_PROPIO_EJEMPLO, guardado };
  } finally {
    await v.close();
  }
}

(async () => {
  const { carro, guardado } = await preparar();
  const { preview } = await import('vite');
  const servidor = await preview({ root: RAIZ, logLevel: 'error', preview: { port: PUERTO, strictPort: true, host: '127.0.0.1' } });
  const nav = await chromium.launch();
  const ctx = await nav.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  const errores = [];
  page.on('pageerror', (e) => errores.push(e.message));
  const hasta = (f, ms = 20000) => page.waitForFunction(f, null, { timeout: ms, polling: 100 }).then(() => true, () => false);
  try {
    await page.goto(BASE);
    await page.evaluate(async (g) => {
      for (const [k, x] of Object.entries(g)) localStorage.setItem(k, x);
      await navigator.serviceWorker.ready;
    }, guardado);
    await ctx.setOffline(true);
    await page.goto(BASE);
    afirmar(await hasta(() => !!window.__blocky?.f10, 60000), 'sin red: el taller abre');
    afirmar(await hasta(() => !!document.querySelector('[data-motor="mio:Uno mío"]')), 'sin red: «Mis motores» trae el guardado');
    await page.evaluate((g) => window.__blocky.f10.abrirGrafo(g), carro);
    afirmar(await hasta(() => /\d+ hp · \d+ N·m/.test(document.body.innerText)), 'sin red: el carro con su motor abre con sus cifras');
    await page.locator('[data-accion="probar"] >> visible=true').first().click();
    afirmar(await hasta(() => window.__blocky.estado().modo === 'manejo' && !!document.querySelector('.bl-mot-barra'), 30000), 'sin red: entra a la prueba, con la barra de vueltas del motor');
    await page.keyboard.down('w');
    afirmar(await hasta(() => window.__blocky.estado().telemetria.velocidadKmh > 15, 30000), 'sin red: anda con la fuerza de tu motor');
    await page.keyboard.up('w');
    await page.keyboard.press('Escape');
    await hasta(() => window.__blocky.estado().modo === 'taller');
    await page.waitForTimeout(800);
    const xy = await page.evaluate(() => window.__blocky.enPantalla(window.__blocky.estado().grafo.piezas.find((p) => p.motorPropio).uid));
    await page.mouse.click(xy.x, xy.y);
    await page.waitForTimeout(500);
    await page.keyboard.press('Shift+T');
    afirmar(await page.waitForURL(/motores\.html/, { timeout: 15000 }).then(() => true, () => false), 'sin red: «Editar motor» abre el taller de motores');
    afirmar(await hasta(() => document.querySelectorAll('button').length > 5), 'sin red: y ese taller carga');
    afirmar(!errores.length, `sin errores de página (${errores.join(' | ') || 0})`);
  } finally {
    await nav.close();
    await servidor.close();
  }
  console.log(fallas.length ? `\nFALLA: ${fallas.join(' · ')}` : '\nTodo pasa');
  process.exit(fallas.length ? 1 : 0);
})();
