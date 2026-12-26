// BL-T13-CIERRE-A: F13 de punta a punta en Chromium (Playwright) sobre dist/, sin bandera (F13 encendida para todos desde BL-T13-BANDERA).
// 1280 × 800 con teclado: la Hélice en la paleta, «En el agua ≈ ✓ Flota» del carro anfibio, Probar (P), abrir «Clima y terreno» con el foco, elegir Lluvia y el
// Mar con Tab e Intro, y botar: el carro baja por la rampa y la hélice empuja en el agua. 1024 × 1366 con el dedo: lo mismo tocando (Lluvia, Marejada) y el
// acelerador del dedo. Además mide los FPS con lluvia y un barco de 100 piezas (SwiftShader: cifra relativa, no la del iPad).
// Con `?f13=0`: ni botón de clima ni Hélice (K0, W0, HE0).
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
  console.log('Con ?f13=0 (K0, W0, HE0):');
  const ctx = await navegador.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await abrir(ctx, '?f13=0&escenario=lago', 'apagada');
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
  const page = await abrir(ctx, '?escenario=lago', 'teclado');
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
  const page = await abrir(ctx, '?escenario=mar', 'dedo');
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
  const page = await abrir(ctx, '?escenario=lago', 'fps');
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

/** El carro anfibio con dos bloques del medio de acero: se hunde en el Lago (W6, A8) sin romper sus uniones al apoyarse (todo de acero, se suelta). */
function carroDeAcero() {
  const g = carroAnfibio();
  g.nombre = 'Carro de acero';
  for (const p of g.piezas) if (p.uid === 'b3' || p.uid === 'b4') p.material = 'acero';
  return g;
}

/** El carro anfibio con la hélice fija al chasis y no al motor: no gira (A12). Suelta no sirve: desde F18 lo suelto no cuenta para el vehículo. */
function carroSinMotorEnHelice() {
  const g = carroAnfibio();
  g.uniones = [...g.uniones.filter((u) => u.uid !== 'u14'), fija('u14', 'b5', 'z-', 'h1', 'eje')];
  return g;
}

/** ¿El centro del control se ve (lo de encima en ese punto es él o algo suyo)? */
async function seVe(page, selector) {
  return page.evaluate((s) => {
    const el = [...document.querySelectorAll(s)].find((e) => e.getClientRects().length > 0);
    if (!el) return false;
    const r = el.getBoundingClientRect();
    const arriba = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return !!arriba && (arriba === el || el.contains(arriba));
  }, selector);
}

const banda = (page, tipo) => page.locator(`[data-prueba="aviso12"][data-tipo="${tipo}"]`);

/**
 * BL-T13-ARREGLOS: los 7 arreglos de BL-F13-VIVO en 1280 × 800 (teclado) y 1024 × 1366 (dedo): la hoja Clima no tapa ◀ Taller ni el joystick; ↑ ↓ en Terreno
 * y las teclas de la tarea K; «Pared» en la lista; A8/A12 en la banda (worse/warn); margen con signo; placas del agua y de la hélice, estela y burbujas.
 */
async function arreglos(navegador, ancho, alto, conDedo) {
  console.log(`Arreglos de BL-F13-VIVO · ${ancho} × ${alto}${conDedo ? ', dedo' : ', teclado'}:`);
  const ctx = await navegador.newContext(conDedo ? { viewport: { width: ancho, height: alto }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 } : { viewport: { width: ancho, height: alto } });
  const etiqueta = `arreglos-${ancho}`;
  const page = await abrir(ctx, '', etiqueta);
  const tocar = (loc) => (conDedo ? loc.tap() : loc.click());
  const probar = async () => {
    await tocar(page.locator('[data-prueba="probar"] >> visible=true').first());
    await page.waitForFunction(() => window.__blocky.estado().modo === 'manejo', null, { timeout: 10000 }).catch(() => {});
  };
  const volver = async () => {
    await tocar(page.locator('[data-prueba="volver"] >> visible=true').first());
    await page.waitForFunction(() => window.__blocky.estado().modo === 'taller', null, { timeout: 10000 }).catch(() => {});
  };

  // 5 · margen con signo en el taller (W9).
  await f13(page, 'cargar', carroDeAcero());
  await page.waitForTimeout(300);
  const agua = (await page.locator('.bl-en-agua').textContent()).replace(/\s+/g, ' ');
  afirmar(/Se hunde/.test(agua) && /Masa a flote ≈ −[\d  ]+ kg/.test(agua) && /Le faltan [\d  ]+ kg de empuje/.test(agua), `«Masa a flote» negativa con «Le faltan…» (W9): «${agua.slice(0, 120)}…»`);

  // 1 · la hoja Clima no tapa ◀ Taller, el HUD ni el joystick; sus ayudas se leen.
  await f13(page, 'cargar', carroAnfibio());
  await probar();
  if (conDedo) await page.locator('.bl-hud .bl-clima').tap();
  else {
    await page.locator('#bl-lienzo').focus();
    await page.keyboard.press('KeyN');
  }
  afirmar(await page.locator('.bl-hoja-clima').isVisible(), 'la hoja Clima abre');
  afirmar((await page.locator('.bl-hoja-clima .bl-ayuda, .bl-en-agua .bl-ayuda').count()) === 0, 'la hoja no usa la clase `.bl-ayuda` de la hoja de atajos');
  afirmar(await seVe(page, '[data-prueba="volver"]'), '◀ Taller se ve con la hoja abierta');
  afirmar(await seVe(page, '.bl-hud__cifras'), 'las cifras del HUD se ven con la hoja abierta');
  if (conDedo) afirmar(await seVe(page, '[data-prueba="joystick"]'), 'el joystick se ve con la hoja abierta');
  const ayuda = page.locator('.bl-hoja-clima__ayuda').first();
  const caja = await ayuda.boundingBox();
  const hoja = await page.locator('.bl-hoja-clima').boundingBox();
  afirmar(!!caja && !!hoja && caja.x >= hoja.x - 1 && caja.x + caja.width <= hoja.x + hoja.width + 1, 'la ayuda queda dentro de la hoja (no en una columna aparte)');
  await capturar(page, `${etiqueta}-clima`);
  afirmar(!/(Lago|Mar) ·/.test((await f13(page, 'placa')) || ''), 'en un terreno sin agua la placa solo dice la hélice');

  // 6 y 8 · Terreno con flechas y «Pared» en la lista.
  if (conDedo) await page.locator('[data-tab="terreno"]').tap();
  else {
    await page.keyboard.press('ArrowRight');
    afirmar(await page.evaluate(() => document.activeElement?.dataset.tab === 'terreno'), '→ pasa a la pestaña Terreno (Oleaje no se usa fuera del Mar)');
  }
  afirmar((await page.locator('[data-terreno="pared"]').count()) === 1, '«Pared» está en la lista de terrenos');
  const ids = await page.locator('[data-terreno-lista] [data-terreno]').evaluateAll((els) => els.map((e) => e.dataset.terreno));
  if (!conDedo) {
    await page.keyboard.press('Tab');
    const primero = await page.evaluate(() => document.activeElement?.dataset.terreno);
    await page.keyboard.press('ArrowDown');
    const segundo = await page.evaluate(() => document.activeElement?.dataset.terreno);
    afirmar(primero === ids[0] && segundo === ids[1], `↓ recorre la lista (${primero} → ${segundo})`);
    await page.keyboard.press('ArrowUp');
    afirmar((await page.evaluate(() => document.activeElement?.dataset.terreno)) === ids[0], '↑ vuelve');
    // Tarea K con teclado desde el taller: P · N · → · Tab · L… (salta de L en L: Lomas, Lago) · Intro. Con flechas serían ↓ × (puesto de Lago).
    let eles = 0;
    while (eles < 4 && (await page.evaluate(() => document.activeElement?.dataset.terreno)) !== 'lago') {
      await page.keyboard.press('KeyL');
      eles++;
    }
    afirmar((await page.evaluate(() => document.activeElement?.dataset.terreno)) === 'lago', `L salta de terreno en terreno hasta «Lago» (${eles} veces)`);
    cifras.push(`tarea K con teclado: ${5 + eles} teclas (P · N · → · Tab · L×${eles} · Intro), o ${5 + ids.indexOf('lago')} con ↓ ×${ids.indexOf('lago')}; BL-F13-VIVO midió 12`);
    await page.keyboard.press('Enter');
  } else await page.locator('[data-terreno="lago"]').tap();
  await page.waitForFunction(() => window.__blockyF13.terreno() === 'lago' && window.__blocky.estado().modo === 'manejo', null, { timeout: 15000 }).catch(() => {});
  afirmar((await f13(page, 'terreno')) === 'lago', 'Lago elegido');
  if (conDedo) await page.locator('[data-cerrar]').tap();
  else await page.keyboard.press('Escape');

  // 7 · placas, estela (W3, W4, HE5).
  await page.waitForTimeout(400);
  const placa0 = await f13(page, 'placa');
  afirmar(!!placa0 && /Lago · baja por la rampa a \d+ km\/h/.test(placa0), `placa W3: «${placa0}»`);
  afirmar(!!placa0 && /Hélice · [\d  ]+ rpm · empuje [\d  ]+ N/.test(placa0), 'placa HE5 con rpm y empuje');
  if (!conDedo) await page.locator('#bl-lienzo').focus();
  let estela = 0;
  let placaAgua = '';
  const acelerar = (v) => (conDedo ? page.evaluate((x) => window.__blocky.entrada.fijarEje('acelerar', x, 'toque'), v) : v ? page.keyboard.down('KeyW') : page.keyboard.up('KeyW'));
  await acelerar(1);
  for (let t = 0; t < 28; t++) {
    await esperar(500);
    estela = Math.max(estela, (await f13(page, 'efectos')).estela);
    const p = (await f13(page, 'placa')) || '';
    if (/A flote/.test(p)) placaAgua = p;
  }
  await acelerar(0);
  afirmar(/A flote · calado ≈ \d,\d\d m · escora \d+°/.test(placaAgua), `placa W4: «${placaAgua}»`);
  afirmar(estela > 0, `la hélice deja estela (${estela} puntos)`);
  await capturar(page, `${etiqueta}-a-flote`);
  await volver();
  afirmar((await f13(page, 'placa')) === null, 'al volver la placa se va');

  // 2 · A12 al empezar con la hélice sin motor.
  await f13(page, 'cargar', carroSinMotorEnHelice());
  await probar();
  await banda(page, 'helice-sin-motor').waitFor({ state: 'visible', timeout: 4000 }).catch(() => {});
  const a12 = banda(page, 'helice-sin-motor');
  afirmar((await a12.count()) === 1 && (await a12.getAttribute('data-tono')) === 'warn', 'A12 «La hélice no gira» en la banda, warn');
  afirmar(/Empuje 0 N/.test(await a12.textContent()), 'A12 dice «Empuje 0 N»');
  await volver();

  // 2 y 7 · A8 en la banda (worse) y burbujas al hundirse (W6).
  await f13(page, 'cargar', carroDeAcero());
  await probar();
  if (!conDedo) await page.locator('#bl-lienzo').focus();
  await acelerar(1);
  let burbujas = 0;
  let placaHunde = '';
  for (let t = 0; t < 30; t++) {
    await esperar(500);
    burbujas = Math.max(burbujas, (await f13(page, 'efectos')).burbujas);
    const p = (await f13(page, 'placa')) || '';
    if (/Se hunde/.test(p)) placaHunde = p;
    if (burbujas > 0 && placaHunde && (await banda(page, 'se-hunde').count()) > 0) break;
  }
  await acelerar(0);
  const a8 = banda(page, 'se-hunde');
  afirmar((await a8.count()) === 1 && (await a8.getAttribute('data-tono')) === 'worse', 'A8 «Se hunde» en la banda bajo el HUD, worse (W6, AV7)');
  const textoA8 = (await a8.count()) ? (await a8.textContent()).replace(/\s+/g, ' ') : '';
  afirmar(/Se hunde: le faltan [\d  ]+ kg de empuje\./.test(textoA8) && /Masa [\d  ]+ kg contra empuje [\d  ]+ kg/.test(textoA8), `A8 con su cifra: «${textoA8.slice(0, 100)}»`);
  afirmar((await page.locator('.bl-aviso', { hasText: 'Se hunde' }).count()) === 0, 'y no como aviso pasajero');
  // A3 de la puerta de F13 (criterio 13): el diagnóstico también lo dice, con masa contra empuje en kg y lo que falta.
  const diag = page.locator('[data-prueba="diagnostico"]');
  const textoDiag = (await diag.count()) ? (await diag.first().textContent()).replace(/\s+/g, ' ') : '';
  afirmar(/Se hunde: masa [\d  ]+ kg contra [\d  ]+ kg de empuje; le faltan [\d  ]+ kg/.test(textoDiag), `diagnóstico «Se hunde» con masa contra empuje: «${textoDiag.slice(0, 120)}»`);
  afirmar(burbujas > 0, `burbujas al hundirse (${burbujas})`);
  afirmar(/Se hunde · \d+ % bajo el agua/.test(placaHunde), `placa «${placaHunde}»`);
  await capturar(page, `${etiqueta}-se-hunde`);
  // 4 · al volver, ningún aviso de la prueba queda a la vista.
  await volver();
  afirmar((await page.locator('.bl-avisos .bl-aviso').count()) === 0 && (await page.locator('[data-prueba="aviso12"]').isHidden()), 'al volver no queda ningún aviso de la prueba');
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
    await arreglos(navegador, 1280, 800, false);
    await arreglos(navegador, 1024, 1366, true);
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
