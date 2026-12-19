// BL-T13-CIERRE-A: F13 de punta a punta en Chromium (Playwright) sobre dist/, con `?f13`.
// 1280 × 800 con teclado: la Hélice en la paleta, «En el agua ≈ ✓ Flota» del carro anfibio, Probar (P), abrir «Clima y terreno» con el foco, elegir Lluvia y el
// Mar con Tab e Intro, y botar: el carro baja por la rampa y la hélice empuja en el agua. 1024 × 1366 con el dedo: lo mismo tocando (Lluvia, Marejada) y el
// acelerador del dedo. Además mide los FPS con lluvia y un barco de 100 piezas (SwiftShader: cifra relativa, no la del iPad).
// Sin `?f13`: ni botón de clima ni Hélice (K0, W0, HE0).
// Uso: npx vite build && node tests/e2e/f13.cjs   (capturas en tests/capturas/f13/)
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..');
const DIST = path.join(RAIZ, 'dist');
const CAPTURAS = path.join(RAIZ, 'tests', 'capturas', 'f13');
const PUERTO = 4293;
const BASE = `http://127.0.0.1:${PUERTO}/`;

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const fallas = [];
const errores = [];
const cifras = [];

function afirmar(cond, msg) {
  console.log(`  ${cond ? '✓' : '✗'} ${msg}`);
  if (!cond) fallas.push(msg);
  return cond;
}

// — Vehículos —
const v3 = (x, y, z) => [x, y, z];
const pieza = (uid, tipo, posicion, extra = {}) => ({ uid, tipo, posicion, rotacion: [0, 0, 0], enGrilla: false, ...extra });
const fija = (uid, a, pa, b, pb) => ({ uid, tipo: 'fija', a: { pieza: a, punto: pa }, b: { pieza: b, punto: pb } });
const bisagra = (uid, a, pa, b, pb) => ({ uid, tipo: 'bisagra', a: { pieza: a, punto: pa }, b: { pieza: b, punto: pb } });
const controles = (p, acciones) => acciones.map((accion) => ({ pieza: p, accion, invertir: false }));

/** El carro de ejemplo del contrato con una hélice atrás unida al motor: baja por la rampa con sus ruedas y en el agua lo lleva la hélice. */
function carroAnfibio() {
  const bloques = [['b1', 0.25, 0.5], ['b2', -0.25, 0.5], ['b3', 0.25, 0], ['b4', -0.25, 0], ['b5', 0.25, -0.5], ['b6', -0.25, -0.5]];
  return {
    nombre: 'Carro anfibio',
    piezas: [
      ...bloques.map(([uid, x, z]) => pieza(uid, 'bloque', v3(x, 0.25, z), { enGrilla: true })),
      pieza('r1', 'rueda', v3(0.625, 0.25, 0.5), { rotacion: [0, 180, 0] }),
      pieza('r2', 'rueda', v3(-0.625, 0.25, 0.5)),
      pieza('r3', 'rueda', v3(0.625, 0.25, -0.5), { rotacion: [0, 180, 0] }),
      pieza('r4', 'rueda', v3(-0.625, 0.25, -0.5)),
      pieza('m1', 'motor-electrico', v3(-0.25, 0.65, 0)),
      pieza('e1', 'bateria', v3(0.25, 0.625, 0)),
      pieza('h1', 'helice', v3(0, -0.05, -0.9)),
    ],
    uniones: [
      fija('u1', 'b1', 'x-', 'b2', 'x+'), fija('u2', 'b3', 'x-', 'b4', 'x+'), fija('u3', 'b5', 'x-', 'b6', 'x+'),
      fija('u4', 'b1', 'z-', 'b3', 'z+'), fija('u5', 'b3', 'z-', 'b5', 'z+'), fija('u6', 'b2', 'z-', 'b4', 'z+'), fija('u7', 'b4', 'z-', 'b6', 'z+'),
      bisagra('u8', 'b1', 'x+', 'r1', 'eje'), bisagra('u9', 'b2', 'x-', 'r2', 'eje'), bisagra('u10', 'b5', 'x+', 'r3', 'eje'), bisagra('u11', 'b6', 'x-', 'r4', 'eje'),
      fija('u12', 'b4', 'y+', 'm1', 'base'), fija('u13', 'b3', 'y+', 'e1', 'base'), bisagra('u14', 'h1', 'eje', 'm1', 'base'),
    ],
    cables: [{ uid: 'c1', desde: 'e1', hasta: 'm1' }],
    controles: [...controles('m1', ['acelerar']), ...['r1', 'r2', 'r3', 'r4'].flatMap((r) => controles(r, ['acelerar', 'girar', 'frenar']))],
  };
}

/** Un barco de 100 piezas de madera (10 × 10 bloques soldados en un cuerpo) con motor, batería y hélice: para medir los FPS con lluvia. */
function barco100() {
  const piezas = [];
  for (let i = 0; i < 10; i++) for (let j = 0; j < 9; j++) piezas.push(pieza(`c${i}-${j}`, 'bloque', v3(-2.25 + i * 0.5, 0.25, -2.25 + j * 0.5), { material: 'madera', soldadura: 'casco' }));
  for (let i = 0; i < 7; i++) piezas.push(pieza(`p${i}`, 'bloque', v3(-1.5 + i * 0.5, 0.75, 2.25), { material: 'madera', soldadura: 'casco' }));
  piezas.push(pieza('m1', 'motor-electrico', v3(0.25, 0.65, -2), { soldadura: 'casco' }), pieza('e1', 'bateria', v3(-0.25, 0.625, -2), { soldadura: 'casco' }), pieza('h1', 'helice', v3(0, 0.15, -2.9)));
  return { nombre: 'Barco de 100 piezas', piezas, uniones: [bisagra('u1', 'h1', 'eje', 'm1', 'base')], cables: [{ uid: 'k1', desde: 'e1', hasta: 'm1' }], controles: controles('m1', ['acelerar']) };
}

async function abrir(ctx, ruta, etiqueta) {
  const page = await ctx.newPage();
  page.on('console', (m) => m.type() === 'error' && errores.push(`${etiqueta} · consola: ${m.text()}`));
  page.on('pageerror', (e) => errores.push(`${etiqueta} · página: ${e.message}`));
  await page.goto(BASE + ruta);
  await page.waitForFunction(() => window.__blocky && window.__blocky.estado, null, { timeout: 60000 });
  return page;
}
const capturar = (page, nombre) => page.screenshot({ path: path.join(CAPTURAS, `${nombre}.png`) }).catch(() => {});
const f13 = (page, fn, arg) => page.evaluate(([f, a]) => window.__blockyF13[f](a), [fn, arg]);
const modo = (page) => page.evaluate(() => window.__blocky.estado().modo);

/** Recorre con Tab hasta el control que cumple el selector (lo más 30 veces). */
async function tabHasta(page, selector) {
  for (let i = 0; i < 30; i++) {
    if (await page.evaluate((s) => !!document.activeElement && document.activeElement.matches(s), selector)) return true;
    await page.keyboard.press('Tab');
  }
  return false;
}

/** Acelera unos segundos y dice si el vehículo entró al agua y si la hélice empujó. */
async function botar(page, segundos, acelerar, soltar) {
  await acelerar();
  let sumergida = 0;
  let empuje = 0;
  let velocidad = 0;
  for (let t = 0; t < segundos * 2; t++) {
    await esperar(500);
    const p = await f13(page, 'prueba');
    if (process.env.DBG) console.log(JSON.stringify(p));
    if (!p) continue;
    sumergida = Math.max(sumergida, p.sumergida);
    empuje = Math.max(empuje, ...p.helices.map((h) => h.empujeN));
    velocidad = Math.max(velocidad, p.velocidadKmh);
  }
  await soltar();
  return { sumergida, empuje, velocidad };
}

async function apagada(navegador) {
  console.log('Sin ?f13 (K0, W0, HE0):');
  const ctx = await navegador.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await abrir(ctx, '?escenario=lago', 'apagada');
  afirmar((await page.locator('[data-pieza="helice"]').count()) === 0, 'la paleta no trae la Hélice');
  afirmar((await page.evaluate(() => typeof window.__blockyF13)) === 'undefined', 'no hay clima registrado');
  await page.locator('[data-prueba="probar"] >> visible=true').first().click();
  await page.waitForFunction(() => window.__blocky.estado().modo === 'manejo', null, { timeout: 10000 }).catch(() => {});
  afirmar((await page.locator('.bl-clima').count()) === 0, 'el HUD de la prueba no tiene botón de clima');
  await ctx.close();
}

async function teclado(navegador) {
  console.log('1280 × 800, teclado:');
  const ctx = await navegador.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await abrir(ctx, '?f13&escenario=lago', 'teclado');
  afirmar((await page.locator('[data-pieza="helice"]').count()) > 0, 'la Hélice está en la paleta (HE1)');
  await f13(page, 'cargar', carroAnfibio());
  await page.waitForTimeout(300);
  afirmar((await page.locator('.bl-en-agua [data-flota="si"]').count()) === 1, '«En el agua ≈ ✓ Flota» en las stats del taller (W8)');
  afirmar((await page.locator('.bl-en-agua').textContent()).includes('Empuje en el agua'), 'las stats dicen el empuje de la hélice');
  await page.locator('#bl-lienzo').focus();
  await page.keyboard.press('KeyP');
  await page.waitForFunction(() => window.__blocky.estado().modo === 'manejo', null, { timeout: 10000 }).catch(() => {});
  afirmar((await modo(page)) === 'manejo', 'P empieza la prueba');
  const boton = page.locator('.bl-hud .bl-clima');
  afirmar(await boton.isVisible(), 'el botón «Clima y terreno» está en el HUD (K1)');
  await boton.focus();
  await page.keyboard.press('Enter');
  afirmar(await page.locator('.bl-hoja-clima').isVisible(), 'Intro abre la hoja (K2)');
  afirmar((await boton.getAttribute('aria-expanded')) === 'true', 'el botón dice que está abierta');
  afirmar(await tabHasta(page, '[data-elegir-clima="lluvia"]'), 'Tab llega a «Lluvia» (K9)');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(400);
  afirmar((await page.locator('.bl-hoja-clima[data-clima="lluvia"]').count()) === 1, 'Lluvia elegida (K3)');
  afirmar((await f13(page, 'particulas')).gotas > 0, 'llueve en la escena');
  afirmar(/Lluvia ×0,\d\d/.test(await boton.textContent()), `el botón dice el factor: «${(await boton.textContent()).trim()}»`);
  await capturar(page, 'teclado-lluvia');
  afirmar(await tabHasta(page, '[data-tab="terreno"]'), 'Tab llega a la pestaña Terreno');
  await page.keyboard.press('Enter');
  afirmar(await tabHasta(page, '[data-terreno="mar"]'), 'Tab llega a «Mar» (W7)');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.__blockyF13.terreno() === 'mar' && window.__blocky.estado().modo === 'manejo', null, { timeout: 15000 }).catch(() => {});
  const s = await f13(page, 'sesion');
  afirmar((await f13(page, 'terreno')) === 'mar' && (await modo(page)) === 'manejo', 'el Mar reinicia la prueba en su salida (W2)');
  afirmar(s.clima.tipo === 'lluvia' && s.oleaje.alturaM === 0.8, `el clima se queda y el Mar abre con olas de 0,8 m (${s.oleaje.alturaM} m)`);
  afirmar((await f13(page, 'aguas')) === 1, 'el agua del Mar se dibuja');
  afirmar(/ola 0,8 m/.test(await boton.textContent()), 'el botón suma «· ola 0,8 m» (K6)');
  await page.keyboard.press('Escape');
  afirmar(await page.locator('.bl-hoja-clima').isHidden(), 'Esc cierra la hoja');
  await page.locator('#bl-lienzo').focus();
  const r = await botar(page, 14, () => page.keyboard.down('KeyW'), () => page.keyboard.up('KeyW'));
  await capturar(page, 'teclado-mar');
  afirmar(r.sumergida > 0.05, `botar: el carro entra al agua (sumergido hasta ${(r.sumergida * 100).toFixed(0)} %)`);
  afirmar(r.empuje > 50, `la hélice empuja en el agua (hasta ${r.empuje.toFixed(0)} N)`);
  cifras.push(`teclado: ${r.velocidad.toFixed(1)} km/h máx., empuje ${r.empuje.toFixed(0)} N, sumergido ${(r.sumergida * 100).toFixed(0)} %`);
  await ctx.close();
}

async function dedo(navegador) {
  console.log('1024 × 1366, dedo:');
  const ctx = await navegador.newContext({ viewport: { width: 1024, height: 1366 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
  const page = await abrir(ctx, '?f13&escenario=mar', 'dedo');
  await f13(page, 'cargar', carroAnfibio());
  await page.locator('[data-prueba="probar"] >> visible=true').first().tap();
  await page.waitForFunction(() => window.__blocky.estado().modo === 'manejo', null, { timeout: 10000 }).catch(() => {});
  const boton = page.locator('.bl-hud .bl-clima');
  afirmar(await boton.isVisible(), 'el botón de clima está en el HUD');
  const caja = await boton.boundingBox();
  afirmar(!!caja && caja.height >= 44, `el botón mide ≥ 44 px de alto (${caja ? caja.height.toFixed(0) : '—'})`);
  await boton.tap();
  afirmar(await page.locator('.bl-hoja-clima').isVisible(), 'tocar abre la hoja');
  await page.locator('[data-elegir-clima="lluvia"]').tap();
  await page.locator('[data-tab="oleaje"]').tap();
  afirmar((await page.locator('[data-tab="oleaje"]').getAttribute('aria-disabled')) === 'false', 'en el Mar la pestaña Oleaje se usa');
  await page.locator('[data-preparado="marejada"]').tap();
  const s = await f13(page, 'sesion');
  afirmar(s.clima.tipo === 'lluvia' && s.oleaje.alturaM === 1.2, `Lluvia y Marejada (${s.oleaje.alturaM} m)`);
  await capturar(page, 'dedo-oleaje');
  await page.locator('[data-cerrar]').tap();
  const r = await botar(
    page,
    14,
    () => page.evaluate(() => window.__blocky.entrada.fijarEje('acelerar', 1, 'toque')),
    () => page.evaluate(() => window.__blocky.entrada.fijarEje('acelerar', 0, 'toque')),
  );
  await capturar(page, 'dedo-mar');
  afirmar(r.sumergida > 0.05 && r.empuje > 50, `con el dedo: entra al agua y la hélice empuja (${r.empuje.toFixed(0)} N)`);
  cifras.push(`dedo: ${r.velocidad.toFixed(1)} km/h máx., empuje ${r.empuje.toFixed(0)} N`);
  await ctx.close();
}

async function fps(navegador) {
  console.log('FPS con lluvia y un barco de 100 piezas (SwiftShader, sin GPU):');
  const ctx = await navegador.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await abrir(ctx, '?f13&escenario=lago', 'fps');
  const g = barco100();
  afirmar(g.piezas.length === 100, `el barco tiene ${g.piezas.length} piezas`);
  await f13(page, 'cargar', g);
  await page.locator('[data-prueba="probar"] >> visible=true').first().click();
  await page.waitForFunction(() => window.__blocky.estado().modo === 'manejo', null, { timeout: 10000 }).catch(() => {});
  const medir = async () => {
    await esperar(3000);
    const m = [];
    for (let i = 0; i < 6; i++) {
      await esperar(500);
      m.push(await page.evaluate(() => window.__blocky.estado().fps));
    }
    return m.reduce((a, b) => a + b, 0) / m.length;
  };
  const seco = await medir();
  await page.evaluate(() => window.__blockyF13 && document.querySelector('.bl-clima').click());
  await page.locator('[data-elegir-clima="lluvia"]').click();
  await page.locator('[data-cerrar]').click();
  const lluvia = await medir();
  cifras.push(`FPS en este contenedor (SwiftShader): seco ${seco.toFixed(1)}, lluvia 60 % ${lluvia.toFixed(1)} (barco de 100 piezas, Lago)`);
  afirmar(lluvia > 0, 'la prueba sigue dibujando con lluvia');
  await ctx.close();
}

async function main() {
  if (!fs.existsSync(path.join(DIST, 'index.html'))) {
    console.error('Falta dist/: corre antes «npx vite build».');
    process.exit(2);
  }
  fs.mkdirSync(CAPTURAS, { recursive: true });
  const t0 = Date.now();
  const { preview } = await import('vite');
  const servidor = await preview({ root: RAIZ, logLevel: 'error', preview: { port: PUERTO, strictPort: true, host: '127.0.0.1' } });
  const navegador = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  try {
    await apagada(navegador);
    await teclado(navegador);
    await dedo(navegador);
    await fps(navegador);
  } finally {
    await navegador.close();
    await servidor.close();
  }
  afirmar(errores.length === 0, `sin errores de consola ni de página (${errores.length})`);
  for (const e of errores) console.log('    ' + e);
  for (const c of cifras) console.log('  · ' + c);
  console.log(`\n${fallas.length === 0 ? 'PASA' : `FALLA (${fallas.length})`} · ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  process.exit(fallas.length === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
