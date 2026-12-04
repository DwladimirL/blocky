// BL-T5-T2-CIERRE (F5, D-38): el intérprete real (BL-T5-LOGICA) enganchado en `src/main.ts` con el monitor y el modo del editor (BL-T5-EDITOR), en Chromium.
//  · 1280 × 800 con teclado: un carro con alerón y una lógica de dos reglas y dos modos («tecla 2 → alerón a 70°», «en modo sport → alerón a 30°»). Al probar,
//    `__blocky.estado().logica` trae el estado del intérprete; la tecla 2 despliega el alerón en la física; la tecla M pasa a «sport» y la placa del HUD lo dice;
//    el monitor muestra la regla encendida; volver al taller deja el grafo igual (D-11) y el estado en null.
//  · 390 × 844 con toque: lo mismo con el botón de modo y el botón «2» en pantalla.
// Uso: node tests/e2e/cierre-t5-t2.cjs   (levanta Vite en modo desarrollo; capturas en tests/capturas/cierre-t5-t2/)
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..');
const CAPTURAS = path.join(RAIZ, 'tests', 'capturas', 'cierre-t5-t2');
const PUERTO = 4193;
const BASE = `http://localhost:${PUERTO}/`;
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
  const ejemplos = await servidor.ssrLoadModule('/src/contratos/ejemplos/index.ts');
  // El alerón de editor-logica.cjs: la bisagra sin tecla de grupo, solo las reglas la mueven.
  const g = structuredClone(ejemplos.PUERTA_EJEMPLO);
  g.nombre = 'Carro con alerón programado';
  g.piezas = g.piezas.filter((p) => p.uid !== 'b7');
  const bisagra = g.piezas.find((p) => p.uid === 'a1');
  bisagra.rotacion = [0, 0, -90];
  bisagra.nombre = 'Alerón';
  bisagra.actuador = { grupo: null, modo: 'alternar', reposo: 0, activo: 80 };
  g.piezas.push({ uid: 'f1', tipo: 'aleta', posicion: [-0.25, 0.625, -0.875], rotacion: [90, 0, 90], enGrilla: true });
  g.uniones = g.uniones.filter((u) => u.uid !== 'u15');
  g.uniones.push({ uid: 'u17', tipo: 'fija', a: { pieza: 'a1', punto: 'salida' }, b: { pieza: 'f1', punto: 'x-' } });
  g.logica = {
    modos: ['normal', 'sport'],
    bloques: [
      { id: 'sp', tipo: 'modo-es', parametros: { modo: 'sport' }, entradas: [] },
      { id: 'r1', tipo: 'mover-actuador', parametros: { pieza: 'a1', objetivo: 30 }, entradas: ['sp'] },
      { id: 't2', tipo: 'tecla', parametros: { grupo: 2, modo: 'alternada' }, entradas: [] },
      { id: 'r2', tipo: 'mover-actuador', parametros: { pieza: 'a1', objetivo: 70 }, entradas: ['t2'] },
    ],
  };
  return { servidor, vehiculo: { json: JSON.stringify(serial.serializarGrafo(g)), piezas: g.piezas.length } };
}

async function recorrido(browser, vehiculo, nombre, opciones, tactil) {
  const ctx = await browser.newContext(opciones);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errores.push(`${nombre}: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && errores.push(`${nombre} consola: ${m.text()}`));
  await page.goto(BASE);
  await page.waitForFunction(() => window.__blocky, null, { timeout: 60000 });
  const tocar = (sel) => (tactil ? page.tap(sel) : page.click(sel));
  const estado = () => page.evaluate(() => window.__blocky.estado());
  const angulo = async () => (await estado()).telemetria?.actuadores?.find((a) => a.uid === 'a1')?.posicion ?? null;
  console.log(`— ${nombre}`);

  await tocar('[data-prueba="planos"]');
  await page.setInputFiles('.bl-planos__importar input', { name: 'v.json', mimeType: 'application/json', buffer: Buffer.from(vehiculo.json) });
  await page.waitForFunction((n) => window.__blocky.estado().grafo.piezas.length === n, vehiculo.piezas, { timeout: 10000 });
  await page.keyboard.press('Escape');
  await page.evaluate(() => (document.querySelector('.bl-modal').hidden = true));
  const grafoAntes = JSON.stringify((await estado()).grafo);
  afirmar((await estado()).logica === null, 'en el taller no hay estado de la lógica');

  await tocar('[data-accion="probar"]');
  await page.waitForFunction(() => window.__blocky.estado().modo === 'manejo', null, { timeout: 10000 });
  await page.waitForFunction(() => window.__blocky.estado().logica !== null, null, { timeout: 5000 });
  let e = await estado();
  afirmar(e.logica.modo === 'normal', `al probar, el intérprete corre y el modo es «normal» (paso ${e.logica.paso})`);
  await page.waitForFunction(() => (document.querySelector('[data-prueba="hud-modo"]')?.textContent ?? '').includes('normal'), null, { timeout: 3000 });
  afirmar(true, 'la placa del HUD dice «Modo normal»');
  await esperar(800);
  const reposo = await angulo();
  afirmar(reposo !== null && Math.abs(reposo) < 3, `sin pulsar nada el alerón queda en reposo (${reposo?.toFixed(1)}°)`);

  // Tecla 2: la regla 2 se enciende y el alerón va a 70° en la física.
  if (tactil) await page.tap('[data-prueba="accion-grupo-2"]');
  else await page.keyboard.press('Digit2');
  await page.waitForFunction(() => window.__blocky.estado().logica?.salidas.find((s) => s.bloque === 'r2')?.activa === true, null, { timeout: 3000 });
  afirmar(true, `${tactil ? 'el botón «2» en pantalla' : 'la tecla 2'} enciende la regla «tecla 2 → Alerón a 70°» en el intérprete real`);
  await page.waitForFunction(() => Math.abs((window.__blocky.estado().telemetria?.actuadores?.find((a) => a.uid === 'a1')?.posicion ?? 0) - 70) < 3, null, { timeout: 8000 });
  afirmar(true, `el alerón llega a 70° en la física (${(await angulo()).toFixed(1)}°)`);
  await tocar('[data-prueba="hud-monitor"]');
  await page.waitForSelector('.bl-monitor:not([hidden])');
  const monitor = await page.textContent('.bl-monitor');
  afirmar(/encendida/.test(monitor) && /1 de 2|1\/2|encendida/.test(monitor), 'el monitor, con el estado real, dice qué regla está encendida');
  await esperar(300);
  fs.mkdirSync(CAPTURAS, { recursive: true });
  await page.screenshot({ path: path.join(CAPTURAS, `${nombre}-01-tecla2.jpg`), type: 'jpeg', quality: 80 });

  // Tecla 2 otra vez (alternada): se apaga. Luego M / botón de modo: «sport» → alerón a 30°.
  if (tactil) await page.tap('[data-prueba="accion-grupo-2"]');
  else await page.keyboard.press('Digit2');
  await page.waitForFunction(() => window.__blocky.estado().logica?.salidas.find((s) => s.bloque === 'r2')?.activa === false, null, { timeout: 3000 });
  if (tactil) await page.tap('[data-prueba="accion-modo"]');
  else await page.keyboard.press('KeyM');
  await page.waitForFunction(() => window.__blocky.estado().logica?.modo === 'sport', null, { timeout: 3000 });
  afirmar(true, `${tactil ? 'el botón de modo' : 'la tecla M'} pasa el intérprete a «sport»`);
  await page.waitForFunction(() => (document.querySelector('[data-prueba="hud-modo"]')?.textContent ?? '').includes('sport'), null, { timeout: 3000 });
  afirmar(true, 'la placa del HUD dice «Modo sport»');
  if (tactil) afirmar((await page.textContent('[data-prueba="accion-modo"]')).includes('sport'), 'el botón de modo dice «sport»');
  await page.waitForFunction(() => Math.abs((window.__blocky.estado().telemetria?.actuadores?.find((a) => a.uid === 'a1')?.posicion ?? 0) - 30) < 3, null, { timeout: 8000 });
  afirmar(true, `en «sport» la regla 1 lleva el alerón a 30° (${(await angulo()).toFixed(1)}°)`);
  await page.screenshot({ path: path.join(CAPTURAS, `${nombre}-02-sport.jpg`), type: 'jpeg', quality: 80 });

  await tocar('[data-accion="volver"]');
  await page.waitForFunction(() => window.__blocky.estado().modo === 'taller', null, { timeout: 10000 });
  e = await estado();
  afirmar(e.logica === null, 'al volver al taller el estado de la lógica es null');
  afirmar(JSON.stringify(e.grafo) === grafoAntes, 'probar y volver no cambia el grafo ni su lógica (D-11)');
  await ctx.close();
}

(async () => {
  const { servidor, vehiculo } = await servir();
  const browser = await chromium.launch();
  let fallo = null;
  try {
    await recorrido(browser, vehiculo, 'laptop', { viewport: { width: 1280, height: 800 } }, false);
    await recorrido(browser, vehiculo, 'telefono', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, true);
  } catch (e) {
    fallo = e;
  }
  await browser.close();
  await servidor.close();
  if (errores.length) console.log('Errores de consola:\n  ' + errores.join('\n  '));
  if (fallo) {
    console.error(fallo.message);
    process.exit(1);
  }
  if (errores.length) process.exit(1);
  console.log('cierre-t5-t2: todo bien, 0 errores de consola');
})();
