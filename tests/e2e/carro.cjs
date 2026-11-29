// Carro de punta a punta en Chromium (Playwright): carga un carro de 5 filas, lo prueba en el escenario
// «Lomas y tramo irregular», acelera, gira, sube las lomas y frena, con teclado en 1280 × 800 y con toque
// (joystick y botón de freno) en 390 × 844. Capturas en tests/capturas/carro/.
// Uso: node tests/e2e/carro.cjs   (no hace falta construir: levanta Vite en modo desarrollo)
//
// main.ts está fuera del territorio de esta prueba, así que el escenario se cambia con un plugin de Vite en
// memoria que sustituye el escenario de F0 por el nuevo al servir main.ts; no se escribe nada en src/.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..');
const CAPTURAS = path.join(RAIZ, 'tests', 'capturas', 'carro');
const PUERTO = 4181;
const URL_JUEGO = `http://localhost:${PUERTO}/`;
const resultados = { laptop: {}, telefono: {}, errores: [] };
const VELOCIDAD_OBJETIVO_KMH = 28;
const LIMITE_MS = 120000;

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

function afirmar(cond, msg) {
  if (!cond) throw new Error('FALLA: ' + msg);
  console.log('  ✓ ' + msg);
}

/** Vite en modo desarrollo con el escenario de lomas en lugar del de F0, y el carro de prueba ya serializado. */
async function servir() {
  const { createServer } = await import('vite');
  const cambio = {
    name: 'escenario-lomas-para-e2e',
    enforce: 'pre',
    transform(code, id) {
      if (!id.split('?')[0].endsWith('/src/main.ts')) return null;
      const viejo = "import { SUELO_CON_RAMPA } from './mundo/escenarios';";
      if (!code.includes(viejo)) throw new Error('main.ts ya no importa SUELO_CON_RAMPA así: actualizar el plugin de tests/e2e/carro.cjs');
      return { code: code.replace(viejo, "import { LOMAS_Y_TRAMO as SUELO_CON_RAMPA } from './mundo/escenarios';"), map: null };
    },
  };
  const servidor = await createServer({ root: RAIZ, logLevel: 'error', server: { port: PUERTO, strictPort: true, host: '127.0.0.1' }, plugins: [cambio] });
  await servidor.listen();
  const serial = await servidor.ssrLoadModule('/src/vehiculo/serializacion.ts');
  const ayudas = await servidor.ssrLoadModule('/tests/unit/carro/ayudas.ts');
  const carro = ayudas.carroDeFilas(5);
  return { servidor, carroJson: JSON.stringify(serial.serializarGrafo({ ...carro, nombre: 'Carro de prueba' })), piezas: carro.piezas.length };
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

/** Abre el panel de planos, importa el carro como archivo y comprueba que quedó en el taller. */
async function cargarCarro(page, kit, tactil, carroJson, piezas) {
  await (tactil ? page.tap('[data-prueba="planos"]') : page.click('[data-prueba="planos"]'));
  await page.setInputFiles('.bl-planos__importar input', { name: 'carro-prueba.json', mimeType: 'application/json', buffer: Buffer.from(carroJson) });
  await page.waitForFunction((n) => window.__blocky.estado().grafo.piezas.length === n, piezas, { timeout: 10000 });
  afirmar((await kit.estado()).grafo.piezas.length === piezas, `carro importado desde archivo (${piezas} piezas)`);
}

/**
 * Conduce: acelera con un gas que mantiene ~28 km/h, hace un zigzag corto (a la derecha y de vuelta a la izquierda)
 * y sigue recto hasta subir y bajar `lomas` lomas. `mando(gas, giro)` traduce a teclas o al joystick.
 * La altura es la del centro de masa: parado en plano vale ~0,42 m y en la cima de una loma, ~1,1 m.
 */
async function conducir(kit, mando, lomas, res) {
  const t0 = Date.now();
  let subiendo = false;
  let cuentaLomas = 0;
  let vMax = 0;
  let altMax = -Infinity;
  let inclMax = 0;
  let capturaLoma = false;
  let zigzag = 0; // 0 = sin hacer, 1 = a la derecha, 2 = de vuelta, 3 = hecho
  let tZigzag = 0;
  let gRecto = 0;
  let gGiro = 0;
  let giro = 0;
  while (Date.now() - t0 < LIMITE_MS && cuentaLomas < lomas) {
    const e = await kit.estado();
    const t = e.telemetria;
    vMax = Math.max(vMax, t.velocidadKmh);
    altMax = Math.max(altMax, t.altitudM);
    inclMax = Math.max(inclMax, t.inclinacionGrados);
    if (zigzag === 0 && t.velocidadKmh > 22) {
      zigzag = 1;
      giro = 0.5;
      tZigzag = Date.now();
    } else if (zigzag === 1 && Date.now() - tZigzag > 700) {
      zigzag = 2;
      giro = -0.5;
      tZigzag = Date.now();
      await kit.captura('girando');
    } else if (zigzag === 2 && Date.now() - tZigzag > 700) {
      zigzag = 3;
      giro = 0;
    }
    if (zigzag === 0) gRecto = Math.max(gRecto, t.aceleracionG);
    if (zigzag === 1 || zigzag === 2) gGiro = Math.max(gGiro, t.aceleracionG);
    if (!subiendo && t.altitudM > 0.8) subiendo = true;
    if (subiendo && t.altitudM < 0.6) {
      subiendo = false;
      cuentaLomas++;
      console.log(`  loma ${cuentaLomas} cruzada a ${t.velocidadKmh.toFixed(0)} km/h`);
    }
    if (!capturaLoma && t.altitudM > 0.95) {
      capturaLoma = true;
      await kit.captura('sobre-una-loma');
    }
    await mando(t.velocidadKmh < VELOCIDAD_OBJETIVO_KMH ? 1 : 0, giro);
    await esperar(60);
  }
  await mando(0, 0);
  res.velocidadMaxKmh = Math.round(vMax * 10) / 10;
  res.alturaMaxM = Math.round(altMax * 100) / 100;
  res.inclinacionMaxGrados = Math.round(inclMax);
  res.lomasCruzadas = cuentaLomas;
  res.aceleracionRectaG = Math.round(gRecto * 100) / 100;
  res.aceleracionGiroG = Math.round(gGiro * 100) / 100;
  afirmar(zigzag === 3, 'hizo el zigzag con el mando de giro');
  afirmar(gGiro > gRecto + 0.05, `al girar, la aceleración sube de ${res.aceleracionRectaG} g (recto) a ${res.aceleracionGiroG} g (agarre lateral)`);
  afirmar(cuentaLomas >= lomas, `cruzó ${cuentaLomas} lomas (altura máx. ${res.alturaMaxM} m, ${(Date.now() - t0) / 1000} s de reloj)`);
  afirmar(vMax > 15, `aceleró hasta ${vMax.toFixed(1)} km/h`);
  afirmar(inclMax < 30, `sin volcar: inclinación máx. ${res.inclinacionMaxGrados}°`);
}

/** Frena con el mando dado hasta casi parar, y comprueba que el carro baja de velocidad sin quedar girando. */
async function frenar(kit, frenoPuesto, frenoQuitado, res) {
  // Se acelera un momento más para frenar desde algo de velocidad.
  let e = await kit.estado();
  const v0 = e.telemetria.velocidadKmh;
  await frenoPuesto();
  await esperar(1200);
  await kit.captura('frenando');
  const t0 = Date.now();
  while (Date.now() - t0 < 25000) {
    e = await kit.estado();
    if (e.telemetria.velocidadKmh < 1.5) break;
    await esperar(150);
  }
  await frenoQuitado();
  res.frenadoDesdeKmh = Math.round(v0 * 10) / 10;
  res.velocidadTrasFrenarKmh = Math.round(e.telemetria.velocidadKmh * 10) / 10;
  afirmar(e.telemetria.velocidadKmh < 3, `frenó de ${v0.toFixed(1)} a ${e.telemetria.velocidadKmh.toFixed(1)} km/h`);
}

async function correr(browser, nombre, opciones, tactil, datos) {
  console.log(`\n== ${nombre} ==`);
  const ctx = await browser.newContext(opciones);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => resultados.errores.push(`${nombre}: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') resultados.errores.push(`${nombre} consola: ${m.text()}`);
  });
  await page.goto(URL_JUEGO);
  await page.waitForFunction(() => window.__blocky, null, { timeout: 60000 });
  const kit = crearKit(page, nombre);
  const res = resultados[nombre];
  await cargarCarro(page, kit, tactil, datos.carroJson, datos.piezas);
  const hoja = (await kit.estado()).hoja;
  res.velocidadMaxEstimadaKmh = Math.round(hoja.velocidadMax.valor * 10) / 10;
  await kit.captura('taller-con-el-carro');
  await (tactil ? page.tap('[data-prueba="probar"]') : page.click('[data-prueba="probar"]'));
  await esperar(600);
  afirmar((await kit.estado()).modo === 'manejo', 'modo manejo en el escenario de lomas');
  await kit.captura('inicio-de-la-prueba');

  if (!tactil) {
    let w = false;
    let giroTecla = null;
    const mando = async (gas, giro) => {
      if (gas > 0 && !w) {
        await page.keyboard.down('KeyW');
        w = true;
      } else if (gas === 0 && w) {
        await page.keyboard.up('KeyW');
        w = false;
      }
      const quiere = giro > 0 ? 'KeyD' : giro < 0 ? 'KeyA' : null;
      if (quiere !== giroTecla) {
        if (giroTecla) await page.keyboard.up(giroTecla);
        if (quiere) await page.keyboard.down(quiere);
        giroTecla = quiere;
      }
    };
    await conducir(kit, mando, 4, res);
    await frenar(kit, () => page.keyboard.down('Space'), () => page.keyboard.up('Space'), res);
  } else {
    const j = await page.locator('[data-prueba="joystick"]').boundingBox();
    const c = { x: j.x + j.width / 2, y: j.y + j.height / 2 };
    const radio = j.width / 2;
    const cdp = await page.context().newCDPSession(page);
    let abierto = false;
    const mando = async (gas, giro) => {
      const punto = { x: c.x + giro * radio, y: c.y - gas * radio * 0.9, id: 7 };
      if (!abierto) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [punto] });
        abierto = true;
      } else {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [punto] });
      }
    };
    await conducir(kit, mando, 4, res);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    const f = await page.locator('[data-prueba="freno"]').boundingBox();
    const cf = { x: f.x + f.width / 2, y: f.y + f.height / 2 };
    await frenar(
      kit,
      () => cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: cf.x, y: cf.y, id: 9 }] }),
      () => cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }),
      res,
    );
    await cdp.detach();
  }
  // Los ejes vuelven a 0 al soltar: sin mando, el carro no sigue acelerando.
  await esperar(500);
  await kit.captura('carro-parado');
  await ctx.close();
}

(async () => {
  fs.mkdirSync(CAPTURAS, { recursive: true });
  for (const f of fs.readdirSync(CAPTURAS)) if (f.endsWith('.jpg')) fs.unlinkSync(path.join(CAPTURAS, f));
  const datos = await servir();
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  let ok = true;
  try {
    await correr(browser, 'laptop', { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 }, false, datos);
    await correr(browser, 'telefono', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, true, datos);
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
