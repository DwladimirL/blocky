// BL-T6-T3-CIERRE de punta a punta en Chromium (Playwright), en 1280 × 800 con ratón y teclado y en 390 × 844 con toque:
// (1) `?escenario=banco&ejemplo=primer-motor` abre «Mi primer motor»; en el taller, «Ajustar» sobre el cilindro muestra diámetro, compresión, mezcla y avance
//     con unidad, y + sube el diámetro en `PiezaColocada.motor`; en el banco, con el acelerador, gira solo (rpm > 0 en `__blocky.estado()`).
// (2) `?escenario=banco&ejemplo=motor-banco`: el dinamómetro barre el motor paramétrico y se lee la curva medida.
// (3) `?escenario=banco&ejemplo=primer-reloj`: «Ajustar» sobre el escape cambia el largo del péndulo (`PiezaColocada.escape`), la vista dice el período en s,
//     y el banco muestra el período nuevo.
// Uso: node tests/e2e/cierre-f6-t3.cjs. Capturas en tests/capturas/cierre-f6-t3/ (no se suben). Sale con código 1 si algo falla.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const { tocarYAjustar } = require('./f9-hojas.cjs');

const RAIZ = path.resolve(__dirname, '..', '..');
const CAPTURAS = path.join(RAIZ, 'tests', 'capturas', 'cierre-f6-t3');
const PUERTO = 4263;
const BASE = `http://127.0.0.1:${PUERTO}/?escenario=banco&ejemplo=`;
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
    await esperar(250);
    const archivo = `${nombre}-${String(++n).padStart(2, '0')}-${paso}.png`;
    await page.screenshot({ path: path.join(CAPTURAS, archivo) });
    console.log('  📷 ' + archivo);
  };
  const tocar = (sel) => (tactil ? page.tap(sel) : page.click(sel));
  const estado = () => page.evaluate(() => window.__blocky.estado());
  const pieza = async (uid) => (await estado()).grafo.piezas.find((p) => p.uid === uid);
  const abrir = async (ejemplo) => {
    await page.goto(BASE + ejemplo);
    await page.waitForFunction(() => window.__blocky, null, { timeout: 120000 });
    await esperar(300);
  };
  const ajustar = async (uid) => {
    const p = await page.evaluate((u) => window.__blocky.enPantalla(u), uid);
    await tocarYAjustar(page, tactil, p); // F9: tocar la pieza la elige y «Ajustar» sale en su barra
    await page.waitForSelector('[data-prueba="seccion-ajustes"]:not([hidden])', { timeout: 5000 });
  };
  /** Pulsa + o − de una fila del panel (con el ratón en la laptop; con un dedo, un toque). */
  const paso = async (campo, signo, veces) => {
    const sel = `[data-ajuste="${campo}"] ${signo > 0 ? '.bl-forma__mas' : '.bl-forma__menos'}`;
    for (let i = 0; i < veces; i++) {
      if (tactil) await page.tap(sel);
      else await page.click(sel);
      await esperar(60);
    }
  };

  // — (1) «Mi primer motor»: el panel del cilindro en el taller —
  await abrir('primer-motor');
  afirmar(!!(await pieza('k1')), 'el enlace abre «Mi primer motor» (cilindro k1)');
  await ajustar('k1');
  const filas = await page.$$eval('[data-prueba="seccion-ajustes"] [data-ajuste]', (fs) => fs.map((f) => `${f.dataset.ajuste}:${f.querySelector('.bl-forma__unidad').textContent}`));
  afirmar(filas.join(',') === 'diametroMm:mm,compresion::1,mezcla:λ,avanceGrados:°', `el panel del cilindro: ${filas.join(', ')}`);
  afirmar(/Cilindro/.test(await page.textContent('[data-prueba="panel-motor"] [data-campo="titulo"]')), 'el título dice «Cilindro»');
  await paso('diametroMm', +1, 4);
  await esperar(200);
  const k1 = await pieza('k1');
  afirmar(k1.motor?.cilindros[0]?.diametroMm === 84, `+ 4 veces: diámetro 84 mm en PiezaColocada.motor (${k1.motor?.cilindros[0]?.diametroMm})`);
  const vista = await page.textContent('[data-prueba="motor-vista"]');
  afirmar(/Par máximo del motor/.test(vista) && /N·m/.test(vista), 'la vista dice el par máximo del motor armado con su unidad');
  await captura('cilindro-ajustado');
  const parHoja = (await estado()).hoja;
  afirmar(parHoja !== null, 'la hoja del vehículo se calcula con el motor armado');

  // — (1b) en el banco gira solo —
  await tocar('[data-prueba="probar"]');
  await esperar(800);
  const rpm = async () => {
    const t = (await estado()).telemetria;
    return Math.max(t?.ejesBanco?.find((e) => e.uid === 'k1')?.rpm ?? 0, t?.rpmMotor ?? 0);
  };
  if (tactil) {
    const j = await page.locator('[data-prueba="joystick"]').boundingBox();
    afirmar(!!j, 'con un cilindro hay joystick para el gas en el teléfono');
    const c = { x: j.x + j.width / 2, y: j.y + j.height / 2 };
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: c.x, y: c.y, id: 7 }] });
    for (let i = 0; i < 150; i++) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: c.x + (i % 2), y: c.y - 60, id: 7 }] });
      await esperar(16);
    }
    var girando = await rpm();
    await captura('primer-motor-gira');
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
  } else {
    await page.focus('canvas');
    await page.keyboard.down('KeyW');
    await esperar(2500);
    var girando = await rpm();
    await captura('primer-motor-gira');
    await page.keyboard.up('KeyW');
  }
  afirmar(girando > 0, `«Mi primer motor» gira en el banco: ${Math.round(girando)} rpm`);
  await tocar('[data-prueba="volver"]');
  await esperar(300);
  afirmar((await pieza('k1')).motor.cilindros[0].diametroMm === 84, 'probar no cambió el grafo (D-11)');

  // — (2) dinamómetro con un motor paramétrico —
  await abrir('motor-banco');
  await tocar('[data-prueba="probar"]');
  await page.waitForSelector('.bl-banco6:not([hidden]) [role=tablist]', { timeout: 10000 });
  await tocar('[data-prueba="tab-dino"]');
  await tocar('[data-prueba="freno-barrido"]');
  await page.waitForFunction(() => (window.__blocky.estado().telemetria?.dinamometro?.curvaMedida.length ?? 0) >= 13, null, { timeout: 120000 });
  await esperar(500);
  const curva = (await estado()).telemetria.dinamometro.curvaMedida;
  afirmar(curva.length >= 13 && curva.every((p) => p.parNm > 0), `el dinamómetro lee la curva: ${curva.length} puntos, par a ${curva[0].rpm} rpm ${curva[0].parNm.toFixed(1)} N·m`);
  const comp = await page.textContent('[data-prueba="comparacion"]');
  afirmar(/máx\. [\d,]+ %/.test(comp), `la hoja compara medida y calculada: «${comp.trim()}»`);
  await captura('dino-curva');
  await tocar('[data-prueba="volver"]');

  // — (3) el escape se ajusta en el taller —
  await abrir('primer-reloj');
  await ajustar('x1');
  afirmar(/Escape/.test(await page.textContent('[data-prueba="panel-motor"] [data-campo="titulo"]')), 'el título dice «Escape»');
  const largo0 = (await pieza('x1')).escape?.largoPenduloM ?? null;
  if (tactil) await paso('largoPenduloM', -1, 5);
  else {
    // Con el teclado: el deslizador con el foco baja con ← (cada tecla aplica, como soltar).
    await page.focus('[data-ajuste="largoPenduloM"] input');
    for (let i = 0; i < 5; i++) {
      await page.keyboard.press('ArrowLeft');
      await esperar(80);
    }
  }
  await esperar(200);
  const largo1 = (await pieza('x1')).escape?.largoPenduloM;
  afirmar(typeof largo1 === 'number' && largo1 < (largo0 ?? 0.994), `${tactil ? '− con el dedo' : '← con el teclado'} 5 veces: péndulo de ${largo1} m en PiezaColocada.escape`);
  const v2 = await page.textContent('[data-prueba="motor-vista"]');
  afirmar(/Período del péndulo/.test(v2) && /\bs\b/.test(v2), 'la vista dice el período del péndulo en s');
  const mueve = await page.textContent('[data-prueba="ajustes-mueve"]');
  afirmar(/más largo/.test(mueve), `dice qué sube el período: «${mueve.slice(0, 60)}…»`);
  await captura('escape-ajustado');
  await tocar('[data-prueba="probar"]');
  await page.waitForSelector('.bl-banco6:not([hidden]) [data-pestana="reloj"]:not([hidden])', { timeout: 10000 });
  await esperar(1500);
  const reloj = await page.textContent('[data-pestana="reloj"]');
  const esperado = (2 * Math.PI * Math.sqrt(largo1 / 9.81)).toFixed(2).replace('.', ',');
  afirmar(reloj.includes(esperado), `el banco dice el período nuevo: ${esperado} s`);
  await captura('reloj-ajustado');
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
