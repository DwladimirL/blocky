// BL-MEC · parte 3 de punta a punta en Chromium (Playwright): el ejemplo guiado «Mi primera biela» abierto con `?escenario=banco&ejemplo=primera-biela`.
// Taller: el panel Unir reconoce la biela-manivela (carrera 0,4 m, λ 0,29) y, al achicar el recorrido de la guía, avisa que el tope corta la carrera.
// Prueba: con el grupo 1 la manivela gira. 1280 × 800 con teclado y 390 × 844 con toque. Uso: node tests/e2e/primera-biela.cjs. Capturas en tests/capturas/primera-biela/.
const { chromium } = require('playwright');
const { abrirHoja, abrirMas, cerrarHoja } = require('./f9-hojas.cjs');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..');
const CAPTURAS = path.join(RAIZ, 'tests', 'capturas', 'primera-biela');
const PUERTO = 4195;
const BASE = `http://localhost:${PUERTO}/?escenario=banco&ejemplo=primera-biela`;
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
  const tocarPieza = async (uid) => {
    const p = await page.evaluate((u) => window.__blocky.enPantalla(u), uid);
    if (tactil) await page.touchscreen.tap(p.x, p.y);
    else await page.mouse.click(p.x, p.y);
    await esperar(250);
  };
  await page.goto(BASE);
  await page.waitForFunction(() => window.__blocky, null, { timeout: 60000 });
  const piezas = await page.evaluate(() => window.__blocky.estado().grafo.piezas.length);
  afirmar(piezas === 7, `el enlace abre el ejemplo «Mi primera biela» (${piezas} piezas)`);
  // F9: Conectar · Unir se abre desde la barra de una pieza (la bancada, que el paso siguiente toca primero).
  await abrirHoja(page, tactil, 'unir', 'b2');
  await esperar(250);
  const rec = await page.textContent('[data-prueba="unir-reconocidos"]');
  console.log('  texto:', rec.replace(/\s+/g, ' ').slice(0, 300));
  afirmar(/Biela-manivela/.test(rec) && /Carrera\s*0,4\s*m/.test(rec) && /0,29/.test(rec), 'el panel reconoce la biela-manivela: carrera 0,4 m y λ 0,29');
  await abrirMas(page, tactil); // F9: la guía va plegada en «Más» de Conectar · Unir
  await tocar('[data-prueba="guia-biela"] summary');
  afirmar(await page.isVisible('[data-prueba="guia-cargar"]'), 'la guía se abre con sus pasos');
  await captura('reconocida');

  // Achica la guía del pistón (bancada b2 ↔ pistón p1): el tope corta la carrera.
  await tocar('[data-prueba="guia-biela"] summary');
  await tocarPieza('b2');
  await tocarPieza('p1');
  afirmar((await page.getAttribute('[data-prueba="unir-tipo-corredera"]', 'aria-checked')) === 'true', 'bancada y pistón traen su corredera');
  for (let i = 0; i < 4; i++) await tocar('[data-prueba="unir-recorrido-0"] + .bl-forma__botones [data-sentido="1"]');
  await tocar('[data-prueba="unir-confirmar"]');
  await esperar(300);
  const aviso = await page.textContent('[data-prueba="unir-reconocidos"]');
  afirmar(/El tope corta la carrera/.test(aviso), 'con el recorrido corto, avisa que el tope corta la carrera');
  await captura('tope-corto');
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+z' : 'Control+z');
  await esperar(300);
  await cerrarHoja(page, tactil);

  await tocar('[data-prueba="probar"]');
  await esperar(800);
  if (tactil) await page.tap('[data-prueba="accion-grupo-1"]');
  else await page.keyboard.press('Digit1');
  await esperar(4000);
  await captura('girando');
  const a = await page.evaluate(() => window.__blocky.estado().telemetria.actuadores.find((x) => x.uid === 'm1'));
  afirmar(Math.abs(a.posicion) > 200, `la manivela gira en el banco: ${a.posicion.toFixed(0)}°`);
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
