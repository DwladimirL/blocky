// BL-T17-VISTA (F17, `MotorChico.md` v2, R1 a R7, B1 y B2): el motor chico por dentro, de punta a punta en Chromium, sobre dist/.
// 1280 × 800 con teclado y ratón; 1024 × 1366 y 1366 × 1024 con el dedo. En cada uno: quieto, de lejos, de cerca, en corte, en corte de lejos, sin combustible, con la biela
// suelta, el banco de un conjunto y el banco con un engranaje colgado. También: probar no cambia el grafo (D-11), nada tapa el botón y la repetición abre.
// Uso: npx vite build && node tests/e2e/motor-dentro.cjs   (capturas en tests/capturas/motor-dentro/, o en CAPTURAS=<carpeta>; PARTE=1280x800 corre un solo tamaño)
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..');
const CAPTURAS = process.env.CAPTURAS ?? path.join(RAIZ, 'tests', 'capturas', 'motor-dentro');
const PUERTO = Number(process.env.PUERTO ?? 4337);
const BASE = `http://127.0.0.1:${PUERTO}/?guia=0`;
const fallas = [];
const errores = [];
function afirmar(cond, msg) {
  console.log(`  ${cond ? '✓' : '✗'} ${msg}`);
  if (!cond) fallas.push(msg);
}

/** Los vehículos salen de las ayudas de las pruebas de Vitest: el carro con el motor chico hecho conjunto, y el motor con un engranaje colgado. */
async function vehiculos() {
  const { createServer } = await import('vite');
  const s = await createServer({ root: RAIZ, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' });
  const giro = await s.ssrLoadModule('/tests/unit/giro-armado/ayudas.ts');
  const motor = await s.ssrLoadModule('/tests/unit/motor-chico/ayudas.ts');
  const conjunto = (g, de) => ({ ...g, piezas: g.piezas.map((p) => (de(p.uid) ? { ...p, conjunto: 'motor-1' } : p)), conjuntos: [{ id: 'motor-1', nombre: 'Motor de 1 cilindro', posicion: [0, 0, 0], rotacion: [0, 0, 0] }] });
  const carro = conjunto(giro.carroChico(motor.conVolante(motor.motorAMano())), (u) => /^a[a-z]\d$/.test(u) && u !== 'ab1');
  const colgado = conjunto(giro.conEngranaje(motor.motorAMano()), () => true);
  delete colgado.anclaBanco;
  delete carro.anclaBanco;
  await s.close();
  return { carro, colgado };
}

const TAMANOS = {
  '1280x800': { opciones: { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 }, tactil: false },
  '1024x1366': { opciones: { viewport: { width: 1024, height: 1366 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }, tactil: true },
  '1366x1024': { opciones: { viewport: { width: 1366, height: 1024 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }, tactil: true },
};

async function recorrer(navegador, nombre, { opciones, tactil }, { carro, colgado }) {
  console.log(`${nombre}, ${tactil ? 'dedo' : 'teclado y ratón'}:`);
  const ctx = await navegador.newContext(opciones);
  const page = await ctx.newPage();
  page.on('console', (m) => m.type() === 'error' && errores.push(`${nombre} · consola: ${m.text()}`));
  page.on('pageerror', (e) => errores.push(`${nombre} · página: ${e.message}`));
  await page.goto(BASE);
  await page.waitForFunction(() => window.__blocky?.estado, null, { timeout: 60000 });

  const p = (id) => page.locator(`[data-prueba="${id}"] >> visible=true`).first();
  const tocar = (l) => (tactil ? l.tap() : l.click());
  const cargar = (g) => page.evaluate((x) => window.__blockyF13.cargar(x), g);
  const grafo = () => page.evaluate(() => JSON.stringify(window.__blocky.estado().grafo));
  const enModo = (m) => page.waitForFunction((x) => window.__blocky.estado().modo === x, m, { timeout: 20000 });
  const app = (atributo) => page.locator('#bl-app').getAttribute(atributo);
  const vista = (v) => page.waitForFunction((x) => document.querySelector('#bl-app').dataset.motorVista === x, v, { timeout: 15000 }).then(() => true, () => false);
  const aviso = (a) => page.waitForSelector(`.bl-aviso-motor[data-aviso="${a}"]:not([hidden])`, { timeout: 15000 }).then(() => true, () => false);
  const capturar = async (estado) => {
    await page.waitForTimeout(350);
    await page.screenshot({ path: path.join(CAPTURAS, `${nombre}-${estado}.png`) });
  };
  const cifra = async (n) => Number((await page.locator(`.bl-hud__cifra[data-nombre="${n}"] .bl-cifra__numero`).textContent()).replace(/\./g, '').replace(',', '.'));
  const boton = p('ver-dentro');
  /** Lo que se toca en el centro del botón es el botón, y mide 44 px o más. */
  const botonLibre = () =>
    page.evaluate(() => {
      const b = document.querySelector('.bl-ver-dentro');
      const r = b.getBoundingClientRect();
      const otros = [...document.querySelectorAll('.bl-repeticion-abrir, .bl-telemetria--prueba .bl-telemetria__boton')].filter((x) => x.checkVisibility()).map((x) => x.getBoundingClientRect());
      const puntos = [[0.5, 0.5], [0.05, 0.2], [0.95, 0.8]].every(([x, y]) => b.contains(document.elementFromPoint(r.left + r.width * x, r.top + r.height * y)));
      // «Gráficas» va en «Más» desde D-179.
      const debajo = otros.length === 1 && otros[0].top >= r.bottom + 7;
      return { puntos, alto: r.height, debajo, cabe: r.left >= 0 && r.bottom <= innerHeight };
    });

  // Acelerar: W, o el joystick con un dedo que se queda puesto.
  const cdp = tactil ? await ctx.newCDPSession(page) : null;
  const acelerar = async (si) => {
    if (!tactil) return si ? page.keyboard.down('KeyW') : page.keyboard.up('KeyW');
    if (!si) return cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    const j = await p('joystick').boundingBox();
    const c = { x: j.x + j.width / 2, y: j.y + j.height / 2, id: 7 };
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [c] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ ...c, y: c.y - 60 }] });
  };
  const otraCamara = () => (tactil ? tocar(p('accion-camara')) : page.keyboard.press('KeyC'));
  const alternar = () => (tactil ? tocar(boton) : page.keyboard.press('KeyX'));

  await cargar(carro);
  const antes = await grafo();
  await tocar(p('probar'));
  await enModo('manejo');

  // R3
  afirmar(await aviso('motor-quieto'), 'R3 · parado: sale «Motor quieto»');
  afirmar((await app('data-motor-chico')) === 'quieto' && (await cifra('Motor')) === 0, 'R3 · 0 rpm en el HUD');
  await capturar('R3-parado');

  // R1
  await acelerar(true);
  await page.waitForFunction(() => document.querySelector('#bl-app').dataset.motorChico === 'gira', null, { timeout: 15000 });
  await page.waitForTimeout(900);
  afirmar(await page.locator('.bl-aviso-motor').isHidden(), 'R1 · al girar, el aviso se va');
  afirmar((await cifra('Motor')) > 0 && (await cifra('Combustible')) > 0, `R1 · el HUD da rpm y litros (${await cifra('Motor')} rpm)`);
  afirmar(await vista('cerrado'), 'R1 · de lejos, cerrado');
  afirmar((await boton.getAttribute('aria-pressed')) === 'false', 'R1 · «Ver por dentro» apagado');
  const b = await botonLibre();
  afirmar(b.puntos && b.alto >= 44 && b.debajo && b.cabe, `R1 · nada tapa el botón; «Repetición» va debajo y «Gráficas» está en «Más» ${JSON.stringify(b)}`);
  await capturar('R1-lejos');

  // R2
  await otraCamara();
  afirmar(await vista('transparente'), 'R2 · con la cámara «Motor», transparente');
  await capturar('R2-cerca');

  // R6
  await alternar();
  afirmar((await vista('corte')) && (await boton.getAttribute('aria-pressed')) === 'true', 'R6 · «Ver por dentro»: en corte y el botón encendido');
  afirmar((await botonLibre()).puntos, 'R6 · nada tapa el botón');
  await capturar('R6-corte');
  await acelerar(false);

  // R7
  await otraCamara();
  await page.waitForTimeout(600);
  afirmar((await app('data-motor-vista')) === 'corte', 'R7 · de lejos sigue en corte');
  await capturar('R7-corte-lejos');
  // El otro mando del mismo tamaño: el ratón en la laptop, X en el iPad con teclado.
  if (tactil) await page.keyboard.press('KeyX');
  else await boton.click();
  afirmar(await vista('cerrado'), `R7 · ${tactil ? 'X' : 'el ratón'} lo apaga: cerrado`);

  // R4
  await otraCamara();
  await page.evaluate(() => window.__blockyMotor.vaciar());
  afirmar(await aviso('sin-combustible'), 'R4 · sin combustible: sale el aviso');
  await page.waitForTimeout(200);
  afirmar((await cifra('Combustible')) === 0, 'R4 · Combustible 0 L');
  await capturar('R4-sin-combustible');

  // La repetición abre como siempre, con la cámara del motor entre las suyas.
  await tocar(p('repeticion-abrir'));
  const abrio = await page.waitForSelector('[data-prueba="repeticion"]:not([hidden])', { timeout: 10000, state: 'attached' }).then(() => true, () => false);
  afirmar(abrio, 'la repetición abre');
  await capturar('repeticion');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.body.hasAttribute('data-repeticion'), null, { timeout: 10000 });
  await page.keyboard.press('Escape');
  await enModo('taller');
  afirmar((await grafo()) === antes, 'probar no cambió el grafo (D-11)');

  // R5
  await tocar(p('probar'));
  await enModo('manejo');
  await page.waitForTimeout(300);
  afirmar((await boton.getAttribute('aria-pressed')) === 'false', 'otra prueba empieza con «Ver por dentro» apagado');
  await otraCamara();
  await page.evaluate(() => window.__blockyDano.golpe('ad1'));
  afirmar(await aviso('motor-suelto'), 'R5 · biela suelta: sale el aviso');
  const texto = await page.locator('.bl-aviso-motor p').textContent();
  afirmar(/Se soltó la biela\./.test(texto) && /«Reparar»/.test(texto), `R5 · ${texto}`);
  afirmar(!/Se soltó Biela/.test(await page.locator('#bl-app').innerText()), 'R5 · la banda de los golpes no lo repite');
  await capturar('R5-suelta');
  await tocar(p('aviso-motor-taller'));
  await enModo('taller');

  // B1
  await cargar(carro);
  const sano = await grafo();
  const banco = async (g, estado) => {
    afirmar((await page.evaluate(() => window.__blockyMotor.verGirar('motor-1'))).ok, `${estado} · el banco abre con el conjunto`);
    await enModo('manejo');
    await page.waitForSelector('.bl-banco6:not([hidden]) [data-pestana="motor"]:not([hidden])', { timeout: 15000 });
    await page.waitForTimeout(2500);
    afirmar((await page.locator('[data-prueba="acelerador-valor"], [data-campo="acelerador-valor"]').first().textContent()) === '40', `${estado} · acelerador en 40 %`);
    afirmar((await app('data-motor-vista')) === 'corte' && (await page.locator('.bl-ver-dentro').isHidden()), `${estado} · en corte y sin botón`);
    afirmar(await page.locator('[data-fila="seccion"]').isHidden(), `${estado} · sin «Un cilindro / Todo el motor»`);
    await capturar(estado);
  };
  await banco(carro, 'B1-banco');
  afirmar((await p('vista-lenta').getAttribute('aria-checked')) === 'true' && /⅟₁₆/.test(await page.locator('[data-prueba="nota-motor"]').textContent()), `B1 · ${await page.locator('[data-prueba="nota-motor"]').textContent()}`);
  if (tactil) await tocar(p('volver'));
  else await page.keyboard.press('Escape');
  await enModo('taller');
  afirmar((await grafo()) === sano, 'B1 · al volver, el vehículo es el mismo, sin `anclaBanco`');

  // B2
  await cargar(colgado);
  await banco(colgado, 'B2-tope');
  const tope = page.locator('[data-tope-rpm="300"]');
  afirmar((await tope.isVisible()) && /Tope de 300 rpm.*engranaje/.test(await tope.textContent()), `B2 · ${await tope.textContent()}`);
  await tocar(p('volver'));
  await enModo('taller');
  await ctx.close();
}

(async () => {
  fs.mkdirSync(CAPTURAS, { recursive: true });
  const grafos = await vehiculos();
  const { preview } = await import('vite');
  const servidor = await preview({ root: RAIZ, logLevel: 'error', preview: { port: PUERTO, strictPort: true, host: '127.0.0.1' } });
  const navegador = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  try {
    for (const n of process.env.PARTE ? [process.env.PARTE] : Object.keys(TAMANOS)) await recorrer(navegador, n, TAMANOS[n], grafos);
  } catch (e) {
    fallas.push(String(e));
    console.error(e);
  } finally {
    await navegador.close();
    await servidor.close();
  }
  afirmar(errores.length === 0, `sin errores de consola${errores.length ? `: ${errores.join(' | ')}` : ''}`);
  console.log(fallas.length ? `✗ ${fallas.length} fallas` : '✓ todo pasa');
  process.exit(fallas.length ? 1 : 0);
})();
