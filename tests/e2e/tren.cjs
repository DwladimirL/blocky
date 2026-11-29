// Tren motriz de punta a punta en Chromium (Playwright): importa el camión de referencia (chasis, motores de cilindros, caja de cambios 3:1 y
// eje trasero), lo prueba en `?escenario=carga` (una cuesta de 14°) con UN motor y con DOS, con teclado en 1280 × 800 y con toque (joystick)
// en 390 × 844. Con dos motores el camión sube a la meseta; con uno no pasa de la mitad. Capturas en tests/capturas/tren/.
// Uso: node tests/e2e/tren.cjs   (no hace falta construir: levanta Vite en modo desarrollo)
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..');
const CAPTURAS = path.join(RAIZ, 'tests', 'capturas', 'tren');
const PUERTO = 4183;
const URL_JUEGO = `http://localhost:${PUERTO}/?escenario=carga`;
const resultados = { laptop: {}, telefono: {}, errores: [] };
const ALTURA_MESETA_M = 6.5;
const LIMITE_MS = 150000;
const TIEMPO_UN_MOTOR_MS = 25000;

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

function afirmar(cond, msg) {
  if (!cond) throw new Error('FALLA: ' + msg);
  console.log('  ✓ ' + msg);
}

/** Vite en modo desarrollo y los dos camiones de referencia ya serializados. */
async function servir() {
  const { createServer } = await import('vite');
  const servidor = await createServer({ root: RAIZ, logLevel: 'error', server: { port: PUERTO, strictPort: true, host: '127.0.0.1' } });
  await servidor.listen();
  const serial = await servidor.ssrLoadModule('/src/vehiculo/serializacion.ts');
  const camion = await servidor.ssrLoadModule('/src/mundo/camion-referencia.ts');
  const hacer = (motores) => {
    const g = camion.camionDeReferencia({ motores });
    return { json: JSON.stringify(serial.serializarGrafo(g)), piezas: g.piezas.length };
  };
  return { servidor, camiones: { 1: hacer(1), 2: hacer(2) } };
}

function crearKit(page, nombre) {
  let n = 0;
  return {
    async captura(paso) {
      n++;
      const archivo = `${nombre}-${String(n).padStart(2, '0')}-${paso}.jpg`;
      await esperar(250);
      await page.screenshot({ path: path.join(CAPTURAS, archivo), type: 'jpeg', quality: 82 });
      console.log('  📷 ' + archivo);
    },
    estado: () => page.evaluate(() => window.__blocky.estado()),
  };
}

/** Abre el panel de planos, importa el camión como archivo y comprueba que quedó en el taller. */
async function cargarCamion(page, kit, tactil, camion, nombre) {
  await (tactil ? page.tap('[data-prueba="planos"]') : page.click('[data-prueba="planos"]'));
  await page.setInputFiles('.bl-planos__importar input', { name: `${nombre}.json`, mimeType: 'application/json', buffer: Buffer.from(camion.json) });
  await page.waitForFunction((n) => window.__blocky.estado().grafo.piezas.length === n, camion.piezas, { timeout: 10000 });
  afirmar((await kit.estado()).grafo.piezas.length === camion.piezas, `${nombre} importado desde archivo (${camion.piezas} piezas)`);
}

/**
 * Conduce a fondo: `mando(gas)` pone o quita el acelerador (tecla W o joystick arriba). Con `hasta`, para al llegar a esa altura;
 * si no, sigue `duracionMs`. Guarda lo que mide por el camino.
 */
async function conducir(kit, mando, { hasta, duracionMs }, res) {
  const t0 = Date.now();
  let altMax = -Infinity;
  let vMax = 0;
  let limitesVistos = 0;
  let sinCombustible = 0;
  let capturaSubiendo = false;
  while (Date.now() - t0 < (hasta === undefined ? duracionMs : LIMITE_MS)) {
    const e = await kit.estado();
    const t = e.telemetria;
    altMax = Math.max(altMax, t.altitudM);
    vMax = Math.max(vMax, t.velocidadKmh);
    limitesVistos += (t.limites ?? []).length;
    sinCombustible += (t.sinCombustible ?? []).length;
    if (!capturaSubiendo && t.altitudM > 2.5) {
      capturaSubiendo = true;
      await kit.captura('subiendo');
    }
    if (hasta !== undefined && t.altitudM >= hasta) break;
    await mando(1);
    await esperar(80);
  }
  await mando(0);
  res.alturaMaxM = Math.round(altMax * 100) / 100;
  res.velocidadMaxKmh = Math.round(vMax * 10) / 10;
  res.relojS = Math.round((Date.now() - t0) / 100) / 10;
  res.limitesVistos = limitesVistos;
  res.pasosConMotorSinCombustible = sinCombustible;
  return altMax;
}

async function correr(browser, nombre, opciones, tactil, motores, datos) {
  const etiqueta = `${nombre}-${motores}motor${motores === 2 ? 'es' : ''}`;
  console.log(`\n== ${etiqueta} ==`);
  const ctx = await browser.newContext(opciones);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => resultados.errores.push(`${etiqueta}: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') resultados.errores.push(`${etiqueta} consola: ${m.text()}`);
  });
  await page.goto(URL_JUEGO);
  await page.waitForFunction(() => window.__blocky, null, { timeout: 60000 });
  const kit = crearKit(page, etiqueta);
  const res = (resultados[nombre][`${motores}Motor`] = {});
  await cargarCamion(page, kit, tactil, datos.camiones[motores], `camion-${motores}-motor`);
  const hoja = (await kit.estado()).hoja;
  res.velocidadMaxEstimadaKmh = Math.round(hoja.velocidadMax.valor * 10) / 10;
  res.masaKg = Math.round(hoja.masa.valor);
  afirmar(hoja.velocidadMax.valor > 50, `la hoja da una velocidad máxima de ${res.velocidadMaxEstimadaKmh} km/h con ${motores} motor(es)`);
  await kit.captura('taller-con-el-camion');
  await (tactil ? page.tap('[data-prueba="probar"]') : page.click('[data-prueba="probar"]'));
  await esperar(600);
  afirmar((await kit.estado()).modo === 'manejo', 'modo manejo en el escenario de carga');
  await kit.captura('inicio-de-la-prueba');

  let mando;
  let cdp = null;
  if (!tactil) {
    let w = false;
    mando = async (gas) => {
      if (gas > 0 && !w) {
        await page.keyboard.down('KeyW');
        w = true;
      } else if (gas === 0 && w) {
        await page.keyboard.up('KeyW');
        w = false;
      }
    };
  } else {
    const j = await page.locator('[data-prueba="joystick"]').boundingBox();
    const c = { x: j.x + j.width / 2, y: j.y + j.height / 2 };
    const radio = j.width / 2;
    cdp = await page.context().newCDPSession(page);
    let abierto = false;
    mando = async (gas) => {
      if (gas === 0) {
        if (abierto) await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        abierto = false;
        return;
      }
      const punto = { x: c.x, y: c.y - gas * radio * 0.9, id: 7 };
      await cdp.send('Input.dispatchTouchEvent', { type: abierto ? 'touchMove' : 'touchStart', touchPoints: [punto] });
      abierto = true;
    };
  }

  if (motores === 2) {
    const alt = await conducir(kit, mando, { hasta: ALTURA_MESETA_M }, res);
    afirmar(alt >= ALTURA_MESETA_M, `con dos motores sube a la meseta: altura máx. ${res.alturaMaxM} m (la meseta está a 7,3 m) en ${res.relojS} s de reloj`);
    afirmar(res.limitesVistos === 0, 'dos motores con ejes de aluminio: nada se ahoga ni patina en la subida');
    await kit.captura('en-la-meseta');
  } else {
    const alt = await conducir(kit, mando, { duracionMs: TIEMPO_UN_MOTOR_MS }, res);
    afirmar(alt < 5, `con un motor no llega a la meseta: altura máx. ${res.alturaMaxM} m en ${res.relojS} s de reloj`);
    afirmar(alt > 1, 'con un motor sí empieza a subir la cuesta (el par llega a las ruedas por la caja y el eje)');
    await kit.captura('un-motor-sin-llegar');
  }
  afirmar(res.pasosConMotorSinCombustible === 0, 'los motores tuvieron combustible todo el tiempo');
  if (cdp) await cdp.detach();
  await ctx.close();
}

(async () => {
  fs.mkdirSync(CAPTURAS, { recursive: true });
  for (const f of fs.readdirSync(CAPTURAS)) if (f.endsWith('.jpg')) fs.unlinkSync(path.join(CAPTURAS, f));
  const datos = await servir();
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  let ok = true;
  try {
    for (const motores of [2, 1]) {
      await correr(browser, 'laptop', { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 }, false, motores, datos);
      await correr(browser, 'telefono', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, true, motores, datos);
    }
  } catch (e) {
    ok = false;
    console.error(e);
  } finally {
    await browser.close();
    await datos.servidor.close();
  }
  console.log('\nResultados:', JSON.stringify(resultados, null, 2));
  fs.writeFileSync(path.join(CAPTURAS, 'resultados.json'), JSON.stringify(resultados, null, 2));
  if (!ok || resultados.errores.length) process.exit(1);
})();
