// BL-MEC · parte 2 de punta a punta en Chromium (Playwright): un reloj de 4 ejes (engranajes de 8 y 24 en una viga) en el banco (`?escenario=banco`).
// Taller: «Unir» sobre dos engranajes elige solo «Engranaje» y dice la relación. Prueba: con el grupo 1 el motor gira y el HUD dice «girando · N rpm».
// 1280 × 800 con teclado y 390 × 844 con toque. Uso: node tests/e2e/engranajes.cjs. Capturas en tests/capturas/engranajes/.
const { chromium } = require('playwright');
const { abrirHoja, abrirMas, cerrarHoja } = require('./f9-hojas.cjs');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..');
const CAPTURAS = path.join(RAIZ, 'tests', 'capturas', 'engranajes');
const PUERTO = 4194;
const BASE = `http://localhost:${PUERTO}/?escenario=banco`;
const errores = [];
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
function afirmar(cond, msg) {
  if (!cond) throw new Error('FALLA: ' + msg);
  console.log('  ✓ ' + msg);
}

async function servir() {
  const { createServer } = await import('vite');
  const servidor = await createServer({ root: RAIZ, logLevel: 'error', server: { port: PUERTO, strictPort: true, host: '127.0.0.1' } });
  await servidor.listen();
  const serial = await servidor.ssrLoadModule('/src/vehiculo/serializacion.ts');
  const ayudas = await servidor.ssrLoadModule('/tests/unit/mecanismos/engranajes-ayudas.ts');
  const g = ayudas.reloj({ ejes: 4, rpm: 15, lado: -1 });
  return { servidor, json: JSON.stringify(serial.serializarGrafo(g)), piezas: g.piezas.length };
}

async function correr(browser, datos, nombre, opciones, tactil) {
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
  await tocar('[data-prueba="planos"]');
  await page.setInputFiles('.bl-planos__importar input', { name: 'reloj.json', mimeType: 'application/json', buffer: Buffer.from(datos.json) });
  await page.waitForFunction((k) => window.__blocky.estado().grafo.piezas.length === k, datos.piezas, { timeout: 10000 });
  await page.keyboard.press('Escape');
  afirmar(true, `reloj importado (${datos.piezas} piezas)`);
  await captura('taller');

  await abrirHoja(page, tactil, 'unir', 'h3'); // F9: Conectar · Unir desde la barra de la primera pieza
  await esperar(200);
  for (const uid of ['h3', 'g4']) {
    const p = await page.evaluate((u) => window.__blocky.enPantalla(u), uid);
    if (tactil) await page.touchscreen.tap(p.x, p.y);
    else await page.mouse.click(p.x, p.y);
    await esperar(250);
  }
  const piezas = await page.textContent('[data-prueba="unir-piezas"]');
  afirmar(/Engranaje de 8/.test(piezas) && /Engranaje de 24/.test(piezas) && /engranaje/.test(piezas), `el panel dice los dos engranajes y su acople: «${piezas.trim()}»`);
  // F9: Engranaje, Correa, Leva y Rótula van en «Otra ▾» (revelación progresiva de BL-P7).
  afirmar((await page.inputValue('[data-prueba="unir-tipo-otra"]')) === 'engranaje', 'trae elegido «Engranaje» (en «Otra ▾»)');
  const ayuda = await page.textContent('[data-prueba="unir-ayuda"]');
  afirmar(/3 veces más lento/.test(ayuda) && /al revés/.test(ayuda), `dice la relación: «${ayuda.trim()}»`);
  afirmar(await page.isHidden('[data-seccion="eje"]'), 'un acople no pide eje (lo da cada engranaje)');
  await captura('unir-engranaje');
  await abrirMas(page, tactil);
  await tocar('[data-prueba="unir-de-nuevo"]');
  await cerrarHoja(page, tactil);

  await tocar('[data-prueba="probar"]');
  await esperar(800);
  afirmar((await page.evaluate(() => window.__blocky.estado().modo)) === 'manejo', 'arranca la prueba en el banco');
  if (tactil) await page.tap('[data-prueba="accion-grupo-1"]');
  else await page.keyboard.press('Digit1');
  await esperar(1500);
  await captura('girando-1');
  await esperar(1500);
  await captura('girando-2');
  const linea = await page.textContent('[data-prueba="linea-actuador"]');
  afirmar(/girando/.test(linea) && /rpm/.test(linea) && !/en camino/.test(linea), `el HUD dice que gira: «${linea.replace(/\s+/g, ' ').trim()}»`);
  const fps = await page.evaluate(() => window.__blocky.estado().fps);
  console.log(`  FPS en esta máquina (sin GPU, no es el iPhone): ${Math.round(fps)}`);
  await ctx.close();
}

(async () => {
  fs.mkdirSync(CAPTURAS, { recursive: true });
  const datos = await servir();
  const browser = await chromium.launch();
  try {
    await correr(browser, datos, 'laptop', { viewport: { width: 1280, height: 800 } }, false);
    await correr(browser, datos, 'telefono', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 }, true);
    afirmar(errores.length === 0, `sin errores de consola (${errores.length})`);
  } catch (e) {
    console.error(e.message, errores);
    process.exitCode = 1;
  } finally {
    await browser.close();
    await datos.servidor.close();
  }
})();
