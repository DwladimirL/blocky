// BL-MEC · parte 1 de punta a punta en Chromium (Playwright): una biela-manivela armada con piezas sueltas y «Unir», en el banco (`?escenario=banco`).
// Taller: la herramienta Unir elige la manivela y la biela y muestra su panel (tipo, eje, giro); la viga con agujeros se ve con ellos.
// Prueba: con el grupo 1 la bisagra en giro continuo pasa de 360° (sin topes) y el pistón sube y baja. 1280 × 800 con teclado y 390 × 844 con toque.
// Uso: node tests/e2e/mecanismos.cjs   (levanta Vite en modo desarrollo). Capturas en tests/capturas/mecanismos/.
const { chromium } = require('playwright');
const { abrirHoja, abrirMas, cerrarHoja } = require('./f9-hojas.cjs');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..');
const CAPTURAS = path.join(RAIZ, 'tests', 'capturas', 'mecanismos');
const PUERTO = 4193;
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
  const ayudas = await servidor.ssrLoadModule('/tests/unit/mecanismos/ayudas.ts');
  const g = ayudas.bielaManivela({ conViga: true });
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
  await page.setInputFiles('.bl-planos__importar input', { name: 'biela.json', mimeType: 'application/json', buffer: Buffer.from(datos.json) });
  await page.waitForFunction((k) => window.__blocky.estado().grafo.piezas.length === k, datos.piezas, { timeout: 10000 });
  await page.keyboard.press('Escape');
  afirmar(true, `biela-manivela importada (${datos.piezas} piezas)`);
  await captura('taller');

  // Unir: manivela (c1) y biela (d1). Los toques van al centro de cada pieza en pantalla.
  await abrirHoja(page, tactil, 'unir', 'c1'); // F9: Conectar · Unir desde la barra de la primera pieza
  await esperar(200);
  afirmar(await page.isVisible('[data-prueba="panel-unir"]'), 'la herramienta Unir abre su panel');
  for (const uid of ['c1', 'd1']) {
    const p = await page.evaluate((u) => window.__blocky.enPantalla(u), uid);
    if (tactil) await page.touchscreen.tap(p.x, p.y);
    else await page.mouse.click(p.x, p.y);
    await esperar(250);
  }
  const texto = await page.textContent('[data-prueba="unir-piezas"]');
  afirmar(/Manivela/.test(texto) && /Biela/.test(texto) && /bisagra/.test(texto), `el panel dice las dos piezas y la unión que ya tienen: «${texto.trim()}»`);
  afirmar((await page.getAttribute('[data-prueba="unir-tipo-bisagra"]', 'aria-checked')) === 'true', 'trae elegido el tipo de la unión que ya existe (bisagra)');
  await tocar('[data-prueba="unir-tipo-corredera"]');
  afirmar(await page.isVisible('[data-prueba="unir-recorrido-0"]'), 'con corredera aparece el recorrido');
  await captura('unir-panel');
  await abrirMas(page, tactil); // F9: «Mecanismos en vivo» y «De nuevo» van plegados en «Más»
  afirmar((await page.getAttribute('[data-prueba="mecanismos-en-vivo"]', 'aria-pressed')) === 'false', '«Mecanismos en vivo» empieza apagado');
  await tocar('[data-prueba="mecanismos-en-vivo"]');
  afirmar((await page.getAttribute('[data-prueba="mecanismos-en-vivo"]', 'aria-pressed')) === 'true', 'se enciende con un toque');
  afirmar((await page.evaluate(() => localStorage.getItem('blocky.mecanismosEnVivo'))) === '1', 'y queda guardado en el navegador');
  await tocar('[data-prueba="mecanismos-en-vivo"]');
  await tocar('[data-prueba="unir-de-nuevo"]');
  await cerrarHoja(page, tactil);

  // Probar en el banco: grupo 1 enciende la manivela.
  await tocar('[data-prueba="probar"]');
  await esperar(800);
  afirmar((await page.evaluate(() => window.__blocky.estado().modo)) === 'manejo', 'arranca la prueba en el banco');
  if (tactil) await page.tap('[data-prueba="accion-grupo-1"]');
  else await page.keyboard.press('Digit1');
  await esperar(1500);
  await captura('girando-1');
  await esperar(1200);
  await captura('girando-2');
  await esperar(3000);
  const a = await page.evaluate(() => window.__blocky.estado().telemetria.actuadores.find((x) => x.uid === 'm1'));
  afirmar(Math.abs(a.posicion) > 360, `la manivela gira sin tope: ${a.posicion.toFixed(0)}° (más de una vuelta)`);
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
