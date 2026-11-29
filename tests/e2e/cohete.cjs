// Cohete de punta a punta en Chromium (Playwright): importa un cohete de referencia, lo lanza desde la plataforma
// (?escenario=plataforma-lanzamiento) y lo inclina en cabeceo, con teclado en 1280 × 800 y con toque (joystick y botón) en 390 × 844.
// Capturas en tests/capturas/cohete/. Uso: node tests/e2e/cohete.cjs   (no hace falta construir: levanta Vite en modo desarrollo)
//
// Mando de hoy (la entrada aún no tiene teclas propias de cabeceo): W o el joystick arriba = empuje; A/D o el joystick a los lados = guiñada;
// Espacio o el botón «Freno» = cabeceo hacia adelante (+Z); S = cabeceo hacia atrás. Ver la entrega.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..');
const CAPTURAS = path.join(RAIZ, 'tests', 'capturas', 'cohete');
const PUERTO = 4182;
const URL_JUEGO = `http://localhost:${PUERTO}/?escenario=plataforma-lanzamiento`;
const resultados = { laptop: {}, telefono: {}, errores: [] };
const ALTITUD_OBJETIVO_M = 25;
const INCLINACION_OBJETIVO_GRADOS = 12;
const LIMITE_MS = 150000;

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

function afirmar(cond, msg) {
  if (!cond) throw new Error('FALLA: ' + msg);
  console.log('  ✓ ' + msg);
}

/** Vite en modo desarrollo y el cohete de referencia ya serializado. */
async function servir() {
  const { createServer } = await import('vite');
  const servidor = await createServer({ root: RAIZ, logLevel: 'error', server: { port: PUERTO, strictPort: true, host: '127.0.0.1' } });
  await servidor.listen();
  const serial = await servidor.ssrLoadModule('/src/vehiculo/serializacion.ts');
  const ayudas = await servidor.ssrLoadModule('/tests/unit/cohete/ayudas.ts');
  const grafo = ayudas.cohete();
  return { servidor, cohetesJson: JSON.stringify(serial.serializarGrafo({ ...grafo, nombre: 'Cohete de prueba' })), piezas: grafo.piezas.length };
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

/** Abre el panel de planos, importa el cohete como archivo y comprueba que quedó en el taller. */
async function cargarCohete(page, kit, tactil, json, piezas) {
  await (tactil ? page.tap('[data-prueba="planos"]') : page.click('[data-prueba="planos"]'));
  await page.setInputFiles('.bl-planos__importar input', { name: 'cohete-prueba.json', mimeType: 'application/json', buffer: Buffer.from(json) });
  await page.waitForFunction((n) => window.__blocky.estado().grafo.piezas.length === n, piezas, { timeout: 10000 });
  afirmar((await kit.estado()).grafo.piezas.length === piezas, `cohete importado desde archivo (${piezas} piezas)`);
}

/** Espera (sin pasarse del tiempo) a que `cond(estado)` sea verdad; guarda el máximo de cada cifra mientras tanto. */
async function esperarA(kit, cond, seguimiento) {
  const t0 = Date.now();
  while (Date.now() - t0 < LIMITE_MS) {
    const e = await kit.estado();
    if (e.telemetria) {
      seguimiento.altitudMaxM = Math.max(seguimiento.altitudMaxM, e.telemetria.altitudM);
      seguimiento.inclinacionMaxGrados = Math.max(seguimiento.inclinacionMaxGrados, e.telemetria.inclinacionGrados);
      seguimiento.tiempoPasoMs.push(e.telemetria.tiempoPasoMs);
      seguimiento.fps.push(e.fps);
    }
    if (cond(e)) return e;
    await esperar(120);
  }
  throw new Error('FALLA: se acabó el tiempo esperando');
}

/**
 * Lanza y inclina: `mando` pone o quita el empuje y el cabeceo (teclas o dedos).
 * Sube hasta ALTITUD_OBJETIVO_M, inclina hasta INCLINACION_OBJETIVO_GRADOS y suelta.
 */
async function lanzar(kit, mando, res) {
  const seg = { altitudMaxM: 0, inclinacionMaxGrados: 0, tiempoPasoMs: [], fps: [] };
  const inicio = await kit.estado();
  const wh0 = inicio.balance.cargaTotalWh;
  res.empujePesoEstimado = Math.round(inicio.hoja.empujePeso.valor * 100) / 100;
  await kit.captura('en-la-plataforma');
  await mando({ empuje: true, cabeceo: false });
  await esperarA(kit, (e) => e.telemetria.altitudM > ALTITUD_OBJETIVO_M, seg);
  afirmar(seg.altitudMaxM > ALTITUD_OBJETIVO_M, `despegó y sube: ${seg.altitudMaxM.toFixed(0)} m`);
  const recta = await kit.estado();
  res.inclinacionAntesDeInclinarGrados = Math.round(recta.telemetria.inclinacionGrados * 10) / 10;
  afirmar(recta.telemetria.inclinacionGrados < INCLINACION_OBJETIVO_GRADOS, `sube derecho antes de inclinar: ${recta.telemetria.inclinacionGrados.toFixed(1)}°`);
  await kit.captura('despegue');
  await mando({ empuje: true, cabeceo: true });
  await esperarA(kit, (e) => e.telemetria.inclinacionGrados > INCLINACION_OBJETIVO_GRADOS, seg);
  await mando({ empuje: true, cabeceo: false });
  await esperar(900);
  await kit.captura('inclinado-en-cabeceo');
  const fin = await kit.estado();
  await mando({ empuje: false, cabeceo: false });
  res.altitudMaxM = Math.round(seg.altitudMaxM);
  res.inclinacionMaxGrados = Math.round(seg.inclinacionMaxGrados);
  res.energiaGastadaWh = Math.round((wh0 - fin.balance.cargaTotalWh) * 10) / 10;
  const ms = seg.tiempoPasoMs.filter((x) => x > 0);
  res.tiempoPasoRapierMsMedia = Math.round((ms.reduce((s, x) => s + x, 0) / Math.max(1, ms.length)) * 1000) / 1000;
  res.tiempoPasoRapierMsMax = Math.round(Math.max(0, ...ms) * 1000) / 1000;
  res.fpsMedia = Math.round(seg.fps.reduce((s, x) => s + x, 0) / Math.max(1, seg.fps.length));
  afirmar(seg.inclinacionMaxGrados > INCLINACION_OBJETIVO_GRADOS, `se inclinó en cabeceo hasta ${seg.inclinacionMaxGrados.toFixed(0)}°`);
  afirmar(res.energiaGastadaWh > 1, `la batería se vació: ${res.energiaGastadaWh} Wh gastados`);
  afirmar(fin.telemetria.altitudM > ALTITUD_OBJETIVO_M, `sigue en el aire a ${fin.telemetria.altitudM.toFixed(0)} m`);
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
  await cargarCohete(page, kit, tactil, datos.cohetesJson, datos.piezas);
  await kit.captura('taller-con-el-cohete');
  await (tactil ? page.tap('[data-prueba="probar"]') : page.click('[data-prueba="probar"]'));
  await esperar(600);
  afirmar((await kit.estado()).modo === 'manejo', 'modo manejo en la plataforma de lanzamiento');

  if (!tactil) {
    let w = false;
    let espacio = false;
    const mando = async ({ empuje, cabeceo }) => {
      if (empuje && !w) await page.keyboard.down('KeyW');
      if (!empuje && w) await page.keyboard.up('KeyW');
      w = empuje;
      if (cabeceo && !espacio) await page.keyboard.down('Space');
      if (!cabeceo && espacio) await page.keyboard.up('Space');
      espacio = cabeceo;
    };
    await lanzar(kit, mando, res);
  } else {
    const j = await page.locator('[data-prueba="joystick"]').boundingBox();
    const f = await page.locator('[data-prueba="freno"]').boundingBox();
    const dedoJoystick = { x: j.x + j.width / 2, y: j.y + j.height / 2 - (j.width / 2) * 0.9, id: 7 };
    const dedoFreno = { x: f.x + f.width / 2, y: f.y + f.height / 2, id: 8 };
    const cdp = await page.context().newCDPSession(page);
    let abierto = false;
    const mando = async ({ empuje, cabeceo }) => {
      const puntos = [];
      if (empuje) puntos.push(dedoJoystick);
      if (cabeceo) puntos.push(dedoFreno);
      if (puntos.length === 0) {
        if (abierto) await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        abierto = false;
        return;
      }
      await cdp.send('Input.dispatchTouchEvent', { type: abierto ? 'touchMove' : 'touchStart', touchPoints: puntos });
      abierto = true;
    };
    await lanzar(kit, mando, res);
    await cdp.detach();
  }
  // Los ejes vuelven a 0 al soltar: sin mando, el empuje se corta.
  await esperar(500);
  await kit.captura('sin-mando');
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
