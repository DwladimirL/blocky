// BL-T6-BANCO de punta a punta en Chromium (Playwright): el banco con un motor de 4 cilindros (`?escenario=banco&ejemplo=motor-banco`) y con «Mi primer reloj».
// Taller: la pestaña «Por dentro» del motor (curva, barras, detonación y la marca en la escena). Banco: pestañas, motor en corte en la escena, acelerador,
// vista ⅟₁₆ y pausa con ±15°; dinamómetro: barrido hasta 13 puntos y la comparación con la calculada; carga a mano que para el motor; reloj: período y dientes.
// 1280 × 800 con ratón y teclado, 390 × 844 con toque. Uso: node tests/e2e/banco-f6.cjs. Capturas en tests/capturas/banco-f6/ (no se suben).
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const { tocarYAjustar } = require('./f9-hojas.cjs');

const RAIZ = path.resolve(__dirname, '..', '..');
const CAPTURAS = path.join(RAIZ, 'tests', 'capturas', 'banco-f6');
const PUERTO = 4198;
const URL_MOTOR = `http://localhost:${PUERTO}/?escenario=banco&ejemplo=motor-banco`;
const URL_RELOJ = `http://localhost:${PUERTO}/?escenario=banco&ejemplo=primer-reloj`;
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

  // — Taller: «Por dentro» del motor —
  await page.goto(URL_MOTOR);
  await page.waitForFunction(() => window.__blocky, null, { timeout: 60000 });
  afirmar((await estado()).grafo.piezas.length === 2, 'el enlace abre el motor de 4 cilindros con su tanque');
  const p = await page.evaluate(() => window.__blocky.enPantalla('motor'));
  await tocarYAjustar(page, tactil, p); // F9: tocar la pieza la elige y «Ajustar» sale en su barra
  await page.waitForSelector('[data-prueba="tab-por-dentro"]:not([hidden])', { timeout: 5000 });
  await tocar('[data-prueba="tab-por-dentro"]');
  await page.waitForSelector('[data-seccion="por-dentro"]:not([hidden]) [data-detonacion="ninguna"]', { timeout: 5000 });
  afirmar(true, 'Por dentro: «Sin detonación» con el motor de referencia (PM1)');
  afirmar((await page.$$('[data-seccion="por-dentro"] [data-prueba="curva-par"]')).length === 1, 'la curva de par se dibuja');
  const parMax = await page.textContent('[data-seccion="por-dentro"] [data-cifra="parMax"] .bl-banco6__numero');
  afirmar(/\d/.test(parMax), `Par máx. con cifra: ${parMax} N·m`);
  await captura('por-dentro');
  // Avance al tope (40°): detona; el aviso lo dice y la barra Avance lleva «! baja esta».
  for (let i = 0; i < 26; i++) await tocar('[data-barra-mec="avanceGrados"] .bl-forma__mas');
  await page.waitForSelector('[data-seccion="por-dentro"] [data-detonacion="leve"], [data-seccion="por-dentro"] [data-detonacion="fuerte"]', { timeout: 5000 });
  afirmar(true, 'subir el avance hace detonar (PM2/PM3) y el aviso lo dice');
  afirmar(!!(await page.$('[data-barra-mec="avanceGrados"][data-baja-esta]')), 'la barra Avance lleva «! baja esta»');
  const marcados = await page.evaluate(() => [...window.__blocky.escena.motoresQueDetonan.entries()]);
  afirmar(marcados.length === 1 && marcados[0][0] === 'motor', `el motor se marca en la escena (${JSON.stringify(marcados)})`);
  await captura('por-dentro-detona');
  // Volver al avance de referencia con el teclado / toque en −.
  for (let i = 0; i < 26; i++) await tocar('[data-barra-mec="avanceGrados"] .bl-forma__menos');
  await page.waitForSelector('[data-seccion="por-dentro"] [data-detonacion="ninguna"]', { timeout: 5000 });
  afirmar(true, 'al bajar el avance deja de detonar');
  if (await page.isVisible('[data-prueba="volver-taller-motor"]')) {
    await tocar('[data-prueba="volver-taller-motor"]');
    afirmar(!(await page.isVisible('[data-seccion="por-dentro"]')), '«◀ Taller» sale de la pantalla entera');
  }

  // — Banco: motor —
  const avanceAntes = await page.evaluate(() => window.__blocky.estado().grafo.piezas.find((x) => x.uid === 'motor').motor.mecanica.avanceGrados);
  await tocar('[data-prueba="probar"]');
  await page.waitForSelector('.bl-banco6:not([hidden]) [role=tablist]', { timeout: 10000 });
  afirmar(true, 'la hoja del banco sale con pestañas');
  const tabs = await page.$$eval('.bl-banco6 [data-tab]', (b) => b.filter((x) => !x.hidden).map((x) => x.dataset.tab));
  afirmar(tabs.join(',') === 'motor,dino', `pestañas Motor y Dinamómetro (${tabs})`);
  afirmar(await page.evaluate(() => window.__blocky.escena.tieneMotorCorte('motor')), 'el motor se dibuja en corte en la escena');
  await page.waitForSelector('[data-pestana="motor"][data-quieto]');
  afirmar(true, 'quieto con el acelerador en 0 (BM1)');
  await captura('banco-quieto');
  for (let i = 0; i < 12; i++) await tocar('[data-barra="acelerador"] .bl-forma__mas');
  await esperar(1500);
  const t1 = (await estado()).telemetria;
  afirmar(t1.rpmMotor > 500, `con el acelerador al 60 % gira: ${Math.round(t1.rpmMotor)} rpm (BM2)`);
  await captura('banco-marcha');
  await tocar('[data-prueba="seccion-cilindro"]');
  await tocar('[data-prueba="vista-lenta"]');
  await page.waitForSelector('[data-seccion-motor="cilindro"][data-vista="lenta"]');
  afirmar(true, 'un cilindro y vista ⅟₁₆ (BM3)');
  await captura('banco-lento');
  if (tactil) await tocar('[data-prueba="vista-pausa"]');
  else {
    await page.focus('#bl-lienzo, canvas');
    await page.keyboard.press('KeyP');
  }
  await page.waitForSelector('[data-pestana="motor"][data-vista="pausa"]', { timeout: 3000 });
  const l1 = await page.textContent('[data-prueba="nota-motor"]');
  if (tactil) await tocar('[data-prueba="pausa-adelante"]');
  else await page.keyboard.press('BracketRight');
  await esperar(400);
  const l2 = await page.textContent('[data-prueba="nota-motor"]');
  afirmar(/cigüeñal \d+°/.test(l2) && l1 !== l2, `pausa con ${tactil ? 'toque' : 'P y ]'}: «${l1}» → «${l2}» (BM4)`);
  await captura('banco-pausa');

  // — Dinamómetro: barrido —
  await tocar('[data-prueba="tab-dino"]');
  await tocar('[data-prueba="freno-barrido"]');
  await esperar(3000);
  await captura('dino-barriendo');
  await page.waitForFunction(() => (window.__blocky.estado().telemetria?.dinamometro?.curvaMedida.length ?? 0) >= 13, null, { timeout: 90000 });
  await esperar(500);
  const comp = await page.textContent('[data-prueba="comparacion"]');
  const max = Number(/máx\. ([\d,]+) %/.exec(comp)[1].replace(',', '.'));
  afirmar(max < 5, `barrido de 13 puntos: «${comp}» (DN1, criterio 5)`);
  await captura('dino-medida');
  // A mano con mucha carga: el motor se para y la hoja lo marca (DN4).
  await tocar('[data-prueba="freno-mano"]');
  await page.$eval('input[data-prueba="carga"]', (r) => {
    r.value = r.max;
    r.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await page.waitForSelector('[data-pestana="dino"][data-state="error"]', { timeout: 20000 });
  afirmar(true, 'con la carga al máximo el motor se para y la hoja lo marca en rojo');
  await captura('dino-parado');
  await tocar('[data-prueba="volver"]');
  await esperar(300);
  const av = await page.evaluate(() => window.__blocky.estado().grafo.piezas.find((x) => x.uid === "motor").motor.mecanica.avanceGrados);
  afirmar(av === avanceAntes, `probar no cambió el grafo (avance ${avanceAntes}° → ${av}°, D-11)`);

  // — Reloj —
  await page.goto(URL_RELOJ);
  await page.waitForFunction(() => window.__blocky, null, { timeout: 60000 });
  await tocar('[data-prueba="probar"]');
  await page.waitForSelector('.bl-banco6:not([hidden]) [data-pestana="reloj"]:not([hidden])', { timeout: 10000 });
  await esperar(5000);
  const reloj = await page.textContent('[data-pestana="reloj"]');
  afirmar(/Período/.test(reloj) && /2,00/.test(reloj), 'la pestaña Reloj dice el período: 2,00 s (RJ1/RJ2)');
  const hud = await page.textContent('.bl-hud');
  afirmar(/Período/.test(hud) && /Avanzó/.test(hud), 'el HUD del banco dice Período y Avanzó');
  await captura('reloj');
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
