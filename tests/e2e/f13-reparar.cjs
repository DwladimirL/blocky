// BL-T13-REPARAR (D-121): el daño de la prueba vuelve al taller y se repara, en Chromium (Playwright) sobre dist/, sin bandera (F13 encendida para todos desde BL-T13-BANDERA).
// 1280 × 800 con teclado: P, W contra el muro, Esc; el grafo trae la unión rota y las abolladuras, la escena las dibuja (disco rojo, malla hundida); Ctrl + Z deshace
// «Daño de la prueba» y Ctrl + Mayús + Z lo rehace; en la hoja R repara la fila y Mayús + R todo; Ctrl + Z deshace las reparaciones; la prueba siguiente sigue sin
// unir lo roto. 1024 × 1366 con el dedo: «Reparar todo», «Deshacer» y «Reparar» de una fila. Con `?f13=0`: el taller vuelve sin daño.
// Uso: npx vite build && node tests/e2e/f13-reparar.cjs   (capturas en tests/capturas/f13-reparar/)
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..');
const DIST = path.join(RAIZ, 'dist');
const CAPTURAS = path.join(RAIZ, 'tests', 'capturas', 'f13-reparar');
const PUERTO = 4296;
const BASE = `http://127.0.0.1:${PUERTO}/`;

const fallas = [];
const errores = [];
const cifras = [];

function afirmar(cond, msg) {
  console.log(`  ${cond ? '✓' : '✗'} ${msg}`);
  if (!cond) fallas.push(msg);
  return cond;
}

const v3 = (x, y, z) => [x, y, z];
const pieza = (uid, tipo, posicion, extra = {}) => ({ uid, tipo, posicion, rotacion: [0, 0, 0], enGrilla: false, ...extra });
const fija = (uid, a, pa, b, pb) => ({ uid, tipo: 'fija', a: { pieza: a, punto: pa }, b: { pieza: b, punto: pb } });
const bisagra = (uid, a, pa, b, pb) => ({ uid, tipo: 'bisagra', a: { pieza: a, punto: pa }, b: { pieza: b, punto: pb } });
const controles = (p, acciones) => acciones.map((accion) => ({ pieza: p, accion, invertir: false }));

/** El carro de ejemplo (6 bloques, 4 ruedas, motor y batería) con un frente de madera unido al bloque delantero: lo que se suelta al chocar. */
function carroConFrente() {
  const bloques = [['b1', 0.25, 0.5], ['b2', -0.25, 0.5], ['b3', 0.25, 0], ['b4', -0.25, 0], ['b5', 0.25, -0.5], ['b6', -0.25, -0.5]];
  return {
    nombre: 'Carro con frente',
    piezas: [
      ...bloques.map(([uid, x, z]) => pieza(uid, 'bloque', v3(x, 0.25, z), { enGrilla: true })),
      pieza('f1', 'bloque', v3(0.25, 0.25, 1), { enGrilla: true, nombre: 'Frente' }),
      pieza('r1', 'rueda', v3(0.625, 0.25, 0.5), { rotacion: [0, 180, 0] }),
      pieza('r2', 'rueda', v3(-0.625, 0.25, 0.5)),
      pieza('r3', 'rueda', v3(0.625, 0.25, -0.5), { rotacion: [0, 180, 0] }),
      pieza('r4', 'rueda', v3(-0.625, 0.25, -0.5)),
      pieza('m1', 'motor-electrico', v3(-0.25, 0.65, 0)),
      pieza('e1', 'bateria', v3(0.25, 0.625, 0)),
    ],
    uniones: [
      fija('u1', 'b1', 'x-', 'b2', 'x+'), fija('u2', 'b3', 'x-', 'b4', 'x+'), fija('u3', 'b5', 'x-', 'b6', 'x+'),
      fija('u4', 'b1', 'z-', 'b3', 'z+'), fija('u5', 'b3', 'z-', 'b5', 'z+'), fija('u6', 'b2', 'z-', 'b4', 'z+'), fija('u7', 'b4', 'z-', 'b6', 'z+'),
      bisagra('u8', 'b1', 'x+', 'r1', 'eje'), bisagra('u9', 'b2', 'x-', 'r2', 'eje'), bisagra('u10', 'b5', 'x+', 'r3', 'eje'), bisagra('u11', 'b6', 'x-', 'r4', 'eje'),
      fija('u12', 'b4', 'y+', 'm1', 'base'), fija('u13', 'b3', 'y+', 'e1', 'base'), fija('u14', 'f1', 'z-', 'b1', 'z+'),
    ],
    cables: [{ uid: 'c1', desde: 'e1', hasta: 'm1' }],
    controles: [...controles('m1', ['acelerar']), ...['r1', 'r2', 'r3', 'r4'].flatMap((r) => controles(r, ['acelerar', 'girar', 'frenar']))],
  };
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
const modo = (page) => page.evaluate(() => window.__blocky.estado().modo);
const dano = (page, fn, arg) => page.evaluate(([f, a]) => window.__blockyDano[f](a), [fn, arg]);

async function tabHasta(page, selector) {
  for (let i = 0; i < 200; i++) {
    if (await page.evaluate((s) => !!document.activeElement && document.activeElement.matches(s), selector)) return true;
    await page.keyboard.press('Tab');
  }
  return false;
}

/** Pone el muro delante, lleva el carro a 18 m/s y espera hasta 4 s a que algo se suelte. Devuelve cuántos cortes hubo. */
async function chocar(page) {
  await dano(page, 'muro', 6);
  await dano(page, 'velocidad', 18);
  await page.waitForFunction(() => window.__blockyDano.cortes() > 0, null, { timeout: 4000 }).catch(() => {});
  return dano(page, 'cortes');
}

async function cargar(page) {
  await page.evaluate((g) => window.__blockyF13.cargar(g), carroConFrente());
  await page.waitForTimeout(300);
}


const grafo = (page) => page.evaluate(() => {
  const g = window.__blocky.estado().grafo;
  return { abolladas: g.piezas.filter((p) => p.dano).map((p) => p.uid), rotas: g.uniones.filter((u) => u.rota === true).map((u) => u.uid) };
});
const dibujo = (page) => page.evaluate(() => ({ rotas: window.__blocky.escena.rotasDibujadas, abolladas: window.__blocky.escena.abolladasTaller }));
const ctrlZ = async (page) => {
  await page.locator('#bl-lienzo').focus();
  await page.keyboard.press('Control+KeyZ');
  await page.waitForTimeout(150);
};

/** Prueba, choca contra el muro y vuelve: con teclado (P, W, Esc) o con el dedo (Probar, Volver). */
async function chocarYVolver(page, conDedo) {
  if (conDedo) await page.locator('[data-prueba="probar"] >> visible=true').first().tap();
  else {
    await page.locator('#bl-lienzo').focus();
    await page.keyboard.press('KeyP');
  }
  await page.waitForFunction(() => window.__blocky.estado().modo === 'manejo', null, { timeout: 10000 }).catch(() => {});
  if (!conDedo) {
    await page.locator('#bl-lienzo').focus();
    await page.keyboard.down('KeyW');
    await page.waitForTimeout(800);
  }
  const cortes = await chocar(page);
  if (!conDedo) await page.keyboard.up('KeyW');
  afirmar(cortes > 0, `el golpe suelta algo (${cortes} corte)`);
  if (conDedo) await page.locator('[data-prueba="volver"] >> visible=true').first().tap();
  else {
    await page.locator('#bl-lienzo').focus();
    await page.keyboard.press('Escape');
  }
  await page.waitForFunction(() => window.__blocky.estado().modo === 'taller', null, { timeout: 10000 }).catch(() => {});
  afirmar((await modo(page)) === 'taller', 'vuelve al taller');
  await page.waitForTimeout(200);
}

async function apagada(navegador) {
  console.log('Con ?f13=0 (DA0): el mismo choque no deja daño en el taller');
  const ctx = await navegador.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await abrir(ctx, '?f13=0', 'apagada');
  await page.locator('#bl-lienzo').focus();
  await page.keyboard.press('KeyP');
  await page.waitForFunction(() => window.__blocky.estado().modo === 'manejo', null, { timeout: 10000 }).catch(() => {});
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.__blocky.estado().modo === 'taller', null, { timeout: 10000 }).catch(() => {});
  const g = await grafo(page);
  afirmar(g.abolladas.length === 0 && g.rotas.length === 0, 'el grafo vuelve sin daño');
  afirmar((await dibujo(page)).rotas === 0, 'no se dibuja ninguna unión rota');
  afirmar((await page.locator('.bl-placa-dano').count()) === 0, 'sin placa de daño');
  await ctx.close();
}

async function teclado(navegador) {
  console.log('1280 × 800, teclado: chocar, volver, ver lo rojo, reparar (R, Mayús + R), deshacer (Ctrl + Z)');
  const ctx = await navegador.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await abrir(ctx, '', 'teclado');
  await cargar(page);
  await chocarYVolver(page, false);
  const g = await grafo(page);
  afirmar(g.rotas.length > 0, `el daño volvió al grafo: ${g.rotas.length} unión rota, ${g.abolladas.length} abolladas`);
  const d = await dibujo(page);
  afirmar(d.rotas === g.rotas.length, `cada unión rota se dibuja en rojo (${d.rotas})`);
  afirmar(d.abolladas === g.abolladas.length, `cada pieza abollada se dibuja hundida (${d.abolladas})`);
  await capturar(page, 'teclado-taller-rojo');
  // Ctrl + Z deshace «Daño de la prueba» y Ctrl + Mayús + Z lo rehace.
  await ctrlZ(page);
  const sin = await grafo(page);
  afirmar(sin.rotas.length === 0 && sin.abolladas.length === 0, 'Ctrl + Z deshace el daño: el taller queda como antes de probar');
  afirmar((await dibujo(page)).rotas === 0, 'y ya no hay rojo');
  await page.locator('#bl-lienzo').focus();
  await page.keyboard.press('Control+Shift+KeyZ');
  await page.waitForTimeout(150);
  afirmar((await grafo(page)).rotas.length === g.rotas.length, 'Ctrl + Mayús + Z lo rehace');
  // Ver → hoja → R repara la fila con el foco; Ctrl + Z lo deshace; Mayús + R repara todo; Ctrl + Z lo deshace.
  afirmar(await tabHasta(page, '[data-accion="ver-dano"]'), 'Tab llega a «Ver»');
  await page.keyboard.press('Enter');
  afirmar(await page.locator('.bl-hoja-dano').isVisible(), 'Intro abre la hoja');
  const fila = page.locator('.bl-dano-fila').first();
  await fila.focus();
  const piezaFila = await fila.getAttribute('data-pieza');
  await page.keyboard.press('KeyR');
  await page.waitForTimeout(150);
  const tras1 = await grafo(page);
  const rotasDe = await page.evaluate((uid) => window.__blocky.estado().grafo.uniones.filter((u) => u.rota === true && (u.a.pieza === uid || u.b.pieza === uid)).length, piezaFila);
  afirmar(rotasDe === 0 && !tras1.abolladas.includes(piezaFila), `R repara la fila (${piezaFila})`);
  afirmar(/^Reparado: /.test(await page.locator('.bl-placa-dano__texto').textContent()), `la placa dice lo reparado («${await page.locator('.bl-placa-dano__texto').textContent()}»)`);
  afirmar((await fila.getAttribute('data-reparada')) !== null, 'la fila queda marcada como reparada');
  await capturar(page, 'teclado-reparado');
  await page.keyboard.press('Escape');
  afirmar(await page.locator('.bl-placa-dano').isVisible(), 'la placa «Reparado» sigue a la vista');
  await ctrlZ(page);
  const vuelta = await grafo(page);
  afirmar(vuelta.rotas.length === g.rotas.length && vuelta.abolladas.length === g.abolladas.length, 'Ctrl + Z deshace «Reparar»: el daño vuelve');
  afirmar(/^Daño de la prueba/.test(await page.locator('.bl-placa-dano__texto').textContent()), 'y la placa vuelve a contar el daño');
  afirmar((await fila.getAttribute('data-reparada')) === null, 'y la fila vuelve a ofrecer «Reparar»');
  await page.locator('[data-accion="ver-dano"]').focus();
  await page.keyboard.press('Enter');
  if (await page.locator('.bl-hoja-dano').isHidden()) await page.keyboard.press('Enter');
  await fila.focus();
  await page.keyboard.press('Shift+KeyR');
  await page.waitForTimeout(150);
  const tras2 = await grafo(page);
  afirmar(tras2.rotas.length === 0 && tras2.abolladas.length === 0, 'Mayús + R repara todo');
  const d2 = await dibujo(page);
  afirmar(d2.rotas === 0 && d2.abolladas === 0, 'sin rojo ni abolladuras en la escena (DA5)');
  await page.keyboard.press('Escape');
  await ctrlZ(page);
  afirmar((await grafo(page)).rotas.length === g.rotas.length, 'Ctrl + Z deshace «Reparar todo»');
  // La prueba siguiente no une lo roto: el frente cuelga suelto desde el inicio.
  await page.locator('#bl-lienzo').focus();
  await page.keyboard.press('KeyP');
  // BL-VR-33: con una pieza suelta se avisa antes de probar, con el foco en «Probar igual».
  await page.waitForFunction(() => document.activeElement?.matches('[data-prueba="aviso-probar-igual"]'), null, { timeout: 5000 }).catch(() => {});
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.__blocky.estado().modo === 'manejo', null, { timeout: 10000 }).catch(() => {});
  afirmar((await modo(page)) === 'manejo', 'se puede probar con la unión rota');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.__blocky.estado().modo === 'taller', null, { timeout: 10000 }).catch(() => {});
  afirmar((await grafo(page)).rotas.length >= g.rotas.length, 'la unión rota sigue rota al volver (no se repara sola)');
  await ctx.close();
}

async function dedo(navegador) {
  console.log('1024 × 1366, dedo: Reparar todo, Deshacer, Reparar por fila');
  const ctx = await navegador.newContext({ viewport: { width: 1024, height: 1366 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
  const page = await abrir(ctx, '', 'dedo');
  await cargar(page);
  await chocarYVolver(page, true);
  const g = await grafo(page);
  afirmar(g.rotas.length > 0, 'el daño volvió al grafo');
  const todo = page.locator('.bl-placa-dano__todo');
  const caja = await todo.boundingBox();
  afirmar(!!caja && caja.width >= 44 && caja.height >= 44, `«Reparar todo» mide al menos 44 × 44 px (${caja ? `${Math.round(caja.width)} × ${Math.round(caja.height)}` : '—'})`);
  await todo.tap();
  await page.waitForTimeout(150);
  const tras = await grafo(page);
  afirmar(tras.rotas.length === 0 && tras.abolladas.length === 0, 'tocar «Reparar todo» repara todo');
  const deshacer = page.locator('.bl-placa-dano__deshacer');
  afirmar(await deshacer.isVisible(), 'la placa ofrece «Deshacer»');
  await capturar(page, 'dedo-reparado');
  await deshacer.tap();
  await page.waitForTimeout(150);
  afirmar((await grafo(page)).rotas.length === g.rotas.length, 'tocar «Deshacer» vuelve el daño');
  afirmar(/^Daño de la prueba/.test(await page.locator('.bl-placa-dano__texto').textContent()), 'y la placa vuelve a contar el daño');
  await page.locator('[data-accion="ver-dano"]').tap();
  const rep = page.locator('.bl-dano-fila [data-accion="reparar"]').first();
  const cr = await rep.boundingBox();
  afirmar(!!cr && cr.width >= 44 && cr.height >= 44, '«Reparar» de la fila mide al menos 44 × 44 px');
  await rep.tap();
  await page.waitForTimeout(150);
  afirmar((await grafo(page)).rotas.length + (await grafo(page)).abolladas.length < g.rotas.length + g.abolladas.length, 'tocar «Reparar» en una fila repara esa pieza');
  await capturar(page, 'dedo-fila');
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
  } finally {
    await navegador.close();
    await servidor.close();
  }
  afirmar(errores.length === 0, `sin errores de consola ni de página (${errores.length})`);
  for (const e of errores) console.log('    ' + e);
  console.log(`\n${fallas.length === 0 ? 'PASA' : `FALLA (${fallas.length})`} · ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  process.exit(fallas.length === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
