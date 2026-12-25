// La entrada al taller de motores (F21) desde el taller de vehículos, sobre dist/ con `vite preview`: «Más · Taller de motores» con ratón, teclado y toque;
// lo recién armado sigue al volver con «← Blocky» (el autoguardado escribe al salir, sin esperar sus 2 s).
// Uso: npx vite build && node tests/e2e/entrada-motores.cjs   (o `npm run entrada-motores`; CAPTURAS=dir guarda imágenes)
const { chromium } = require('playwright');
const path = require('node:path');

const PUERTO = 4298;
const BASE = `http://127.0.0.1:${PUERTO}/`;
const P = (n) => `[data-prueba="${n}"]`;
const fallas = [];
const errores = [];
const afirmar = (c, m) => (console.log(`  ${c ? '✓' : '✗'} ${m}`), c || fallas.push(m));

(async () => {
  const { preview } = await import('vite');
  const servidor = await preview({ root: path.resolve(__dirname, '..', '..'), logLevel: 'error', preview: { port: PUERTO, strictPort: true, host: '127.0.0.1' } });
  const navegador = await chromium.launch();
  try {
    for (const [nombre, width, height, modo] of [['laptop', 1280, 800, 'raton'], ['laptop con teclado', 1280, 800, 'teclado'], ['iPad acostado', 1366, 1024, 'toque'], ['iPad parado', 1024, 1366, 'toque']]) {
      const ctx = await navegador.newContext({ viewport: { width, height }, hasTouch: modo === 'toque', serviceWorkers: 'block' });
      const p = await ctx.newPage();
      p.setDefaultTimeout(15000);
      p.on('pageerror', (e) => errores.push(e.message));
      const listo = () => p.waitForFunction(() => window.__blocky && window.__blocky.estado, null, { timeout: 60000 });
      const tocar = (sel) => (modo === 'toque' ? p.tap(sel) : p.click(sel));
      await p.goto(`${BASE}?ejemplo=carro&guia=0`);
      await listo();
      const piezas = () => p.evaluate(() => window.__blocky.estado().grafo.piezas.length);
      const antes = await piezas();
      // Un cambio de verdad (duplicar todo) y salir enseguida, antes de los 2 s del autoguardado.
      await p.evaluate(() => document.activeElement?.blur());
      await p.keyboard.press('Control+a');
      await p.keyboard.press('Control+d');
      await p.waitForFunction((n) => window.__blocky.estado().grafo.piezas.length !== n, antes);
      const conCambio = await piezas();
      if (modo === 'teclado') {
        await p.focus(P('primeros-mas'));
        await p.keyboard.press('Enter');
        for (let i = 0; i < 20 && !(await p.evaluate(() => document.activeElement?.dataset?.prueba === 'abrir-motores')); i++) await p.keyboard.press('Tab');
        await p.keyboard.press('Enter');
      } else {
        await tocar(P('primeros-mas'));
        const caja = await p.locator(P('abrir-motores')).boundingBox();
        afirmar(caja && caja.height >= 43.5 && caja.x >= 0 && caja.x + caja.width <= width && caja.y + caja.height <= height, `${nombre}: «Taller de motores» se ve entero y mide al menos 44 px de alto`);
        if (process.env.CAPTURAS) await p.screenshot({ path: path.join(process.env.CAPTURAS, `entrada-motores-${width}.png`) });
        await tocar(P('abrir-motores'));
      }
      await p.waitForSelector('.tm-vista canvas');
      afirmar((await p.title()).startsWith('Taller de motores'), `${nombre}: abre el taller de motores`);
      await tocar('a[href="./index.html"]');
      await listo();
      const seguir = p.locator('[data-accion="recuperar-seguir"]');
      await seguir.waitFor();
      await (modo === 'toque' ? seguir.tap() : seguir.click());
      await p.waitForFunction((n) => window.__blocky.estado().grafo.piezas.length === n, conCambio).catch(() => {});
      afirmar((await piezas()) === conCambio, `${nombre}: al volver, «Seguir» trae el vehículo con el último cambio (${conCambio} piezas)`);
      await ctx.close();
    }
  } finally {
    await navegador.close();
    await new Promise((r) => servidor.httpServer.close(r));
  }
  afirmar(errores.length === 0, `sin errores de página${errores.length ? ': ' + errores.join(' | ') : ''}`);
  console.log(fallas.length ? `\n${fallas.length} fallas` : '\nTodo pasa');
  process.exit(fallas.length ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
