// BL-T13-CIERRE-B: el daño de F13 de punta a punta en Chromium (Playwright) sobre dist/, sin bandera (F13 encendida para todos desde BL-T13-BANDERA).
// 1280 × 800 con teclado: P prueba, N abre y cierra «Clima y terreno», W acelera hacia un muro; el frente se suelta («Se soltó» con su cifra), Esc vuelve al taller
// y sale la placa «Daño de la prueba»; Tab llega a «Ver», Intro abre la hoja numerada, ↓ recorre y Esc la cierra. 1024 × 1366 con el dedo: lo mismo tocando.
// Lago con un bote: la Hélice gira en el dibujo a las rpm de la física.
// Con `?f13=0`: el mismo choque no suelta nada y no sale placa (DA0).
// El muro lo pone el gancho de la prueba (`window.__blockyDano.muro`, salvo con `?f13=0`): ningún terreno trae un muro. El gancho también lleva la velocidad a 18 m/s
// justo antes del golpe, para no depender de la pista.
// Uso: npx vite build && node tests/e2e/f13-dano.cjs   (capturas en tests/capturas/f13-dano/)
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..');
const DIST = path.join(RAIZ, 'dist');
const CAPTURAS = path.join(RAIZ, 'tests', 'capturas', 'f13-dano');
const PUERTO = 4294;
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

async function apagada(navegador) {
  console.log('Con ?f13=0 (DA0):');
  const ctx = await navegador.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await abrir(ctx, '?f13=0', 'apagada');
  await page.locator('#bl-lienzo').focus();
  await page.keyboard.press('KeyP');
  await page.waitForFunction(() => window.__blocky.estado().modo === 'manejo', null, { timeout: 10000 }).catch(() => {});
  afirmar((await page.evaluate(() => typeof window.__blockyDano)) === 'undefined', 'sin la bandera no hay daño en la prueba');
  await page.keyboard.press('KeyN');
  afirmar((await page.locator('.bl-hoja-clima').count()) === 0, 'N no abre nada sin la bandera');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.__blocky.estado().modo === 'taller', null, { timeout: 10000 }).catch(() => {});
  afirmar((await page.locator('.bl-placa-dano').count()) === 0, 'al volver no sale placa de daño');
  await ctx.close();
}

async function teclado(navegador) {
  console.log('1280 × 800, teclado:');
  const ctx = await navegador.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await abrir(ctx, '', 'teclado');
  await cargar(page);
  await page.locator('#bl-lienzo').focus();
  await page.keyboard.press('KeyP');
  await page.waitForFunction(() => window.__blocky.estado().modo === 'manejo', null, { timeout: 10000 }).catch(() => {});
  afirmar((await modo(page)) === 'manejo', 'P empieza la prueba');
  await page.keyboard.press('KeyN');
  afirmar(await page.locator('.bl-hoja-clima').isVisible(), 'N abre «Clima y terreno»');
  await page.locator('#bl-lienzo').focus();
  await page.keyboard.press('KeyN');
  afirmar(await page.locator('.bl-hoja-clima').isHidden(), 'N otra vez la cierra');
  await page.locator('#bl-lienzo').focus();
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(1000);
  const cortes = await chocar(page);
  await page.keyboard.up('KeyW');
  afirmar(cortes > 0, `el golpe contra el muro suelta el frente (${cortes} corte)`);
  // BL-T13-ARREGLOS (BL-F13-VIVO 2 y 3): «Se soltó» va en la banda bajo el HUD (worse, ⌄ y ✕), con el mismo texto que el diagnóstico.
  const aviso = page.locator('[data-prueba="aviso12"][data-tipo="se-solto"]');
  await aviso.first().waitFor({ state: 'visible', timeout: 4000 }).catch(() => {});
  const texto = (await aviso.count()) > 0 ? (await aviso.first().textContent()).replace(/\s+/g, ' ') : '';
  afirmar(/Se soltó .+: golpe de [\d  ]+ N\. Su unión aguanta [\d  ]+ N y el golpe la pasó un \d+ %/.test(texto), `la banda dice el golpe contra lo que aguanta, en N: «${texto.slice(0, 110)}…»`);
  afirmar((await aviso.getAttribute('data-tono')) === 'worse', 'la banda «Se soltó» es worse (A9)');
  afirmar((await page.locator('.bl-aviso', { hasText: 'Se soltó' }).count()) === 0, 'y no sale además como aviso pasajero');
  const diag = await page.evaluate(() => [...document.querySelectorAll('.bl-diag, [data-prueba="diagnostico"]')].map((e) => e.textContent).join(' '));
  const pct = texto.match(/la pasó un (\d+) %/)?.[1];
  afirmar(!diag.includes('se soltó') || (!!pct && diag.includes(`la pasó un ${pct} %`) && !/\d\.\d{3} N/.test(diag)), `el diagnóstico dice el mismo % y sin punto de miles («${diag.replace(/\s+/g, ' ').slice(0, 120)}»)`);
  const r = await dano(page, 'resumen');
  const suelta = r.lineas.find((l) => l.tipo === 'suelta');
  if (suelta) cifras.push(`teclado: ${suelta.motivo}`);
  await capturar(page, 'teclado-choque');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.__blocky.estado().modo === 'taller', null, { timeout: 10000 }).catch(() => {});
  afirmar((await modo(page)) === 'taller', 'Esc vuelve al taller');
  afirmar((await page.locator('.bl-avisos .bl-aviso').count()) === 0 && (await page.locator('[data-prueba="aviso12"]').isHidden()), 'al volver no queda ningún aviso de la prueba sobre la placa (BL-F13-VIVO 4)');
  const placa = page.locator('.bl-placa-dano');
  afirmar(await placa.isVisible(), 'sale la placa del daño (DA1)');
  afirmar(/Daño de la prueba · \d+ uni(ón rota|ones rotas)/.test(await placa.textContent()), `la placa cuenta: «${(await placa.textContent()).replace(/\s+/g, ' ').trim()}»`);
  afirmar(await tabHasta(page, '[data-accion="ver-dano"]'), 'Tab llega a «Ver»');
  await page.keyboard.press('Enter');
  const hoja = page.locator('.bl-hoja-dano');
  afirmar(await hoja.isVisible(), 'Intro abre la hoja del daño (DA2)');
  afirmar((await page.locator('.bl-dano-fila[data-tipo="rota"]').count()) >= 1, 'una fila de lo que se soltó, con borde worse');
  afirmar(/golpe [\d\s.  ]+ N > [\d\s.  ]+ N/.test(await page.locator('.bl-dano-fila[data-tipo="rota"] .bl-dano-fila__cifra').first().textContent()), 'la fila dice su cifra con unidad');
  await page.keyboard.press('ArrowDown');
  afirmar(await page.evaluate(() => document.activeElement && document.activeElement.classList.contains('bl-dano-fila')), '↓ recorre las filas (DA6)');
  await capturar(page, 'teclado-hoja');
  await page.keyboard.press('Escape');
  afirmar(await hoja.isHidden(), 'Esc cierra la hoja');
  await ctx.close();
}

async function dedo(navegador) {
  console.log('1024 × 1366, dedo:');
  const ctx = await navegador.newContext({ viewport: { width: 1024, height: 1366 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
  const page = await abrir(ctx, '', 'dedo');
  await cargar(page);
  await page.locator('[data-prueba="probar"] >> visible=true').first().tap();
  await page.waitForFunction(() => window.__blocky.estado().modo === 'manejo', null, { timeout: 10000 }).catch(() => {});
  afirmar((await modo(page)) === 'manejo', 'tocar Probar empieza la prueba');
  const cortes = await chocar(page);
  afirmar(cortes > 0, `el golpe contra el muro suelta el frente (${cortes} corte)`);
  const aviso = page.locator('[data-prueba="aviso12"][data-tipo="se-solto"]');
  await aviso.first().waitFor({ state: 'visible', timeout: 4000 }).catch(() => {});
  afirmar((await aviso.count()) > 0, '«Se soltó» sale en la banda');
  const abrirA9 = page.locator('[data-prueba="aviso12"] [data-aviso12="abrir"]');
  const cajaA9 = await abrirA9.boundingBox();
  afirmar(!!cajaA9 && cajaA9.width >= 44 && cajaA9.height >= 44, '⌄ «Qué hacer» mide al menos 44 × 44 px');
  await abrirA9.tap();
  afirmar(await page.locator('.bl-aviso12__que').isVisible(), 'tocar ⌄ abre «Qué hacer» (AV9)');
  await capturar(page, 'dedo-choque');
  await page.locator('[data-prueba="volver"] >> visible=true').first().tap();
  await page.waitForFunction(() => window.__blocky.estado().modo === 'taller', null, { timeout: 10000 }).catch(() => {});
  const placa = page.locator('.bl-placa-dano');
  afirmar(await placa.isVisible(), 'al volver sale la placa del daño');
  const ver = page.locator('[data-accion="ver-dano"]');
  const caja = await ver.boundingBox();
  afirmar(!!caja && caja.width >= 44 && caja.height >= 44, `«Ver» mide al menos 44 × 44 px (${caja ? `${Math.round(caja.width)} × ${Math.round(caja.height)}` : '—'})`);
  await ver.tap();
  afirmar(await page.locator('.bl-hoja-dano').isVisible(), 'tocar «Ver» abre la hoja');
  await capturar(page, 'dedo-hoja');
  await page.locator('.bl-hoja-dano__cerrar').tap();
  afirmar(await page.locator('.bl-hoja-dano').isHidden(), '✕ cierra la hoja');
  await page.locator('.bl-placa-dano__cerrar').tap();
  afirmar((await page.locator('.bl-placa-dano').count()) === 0, '✕ de la placa la quita');
  await ctx.close();
}

/** Un bote de 6 × 6 bloques de madera con motor, batería y hélice atrás (como el barco de f13.cjs, más chico): para ver que la Hélice gira en el dibujo. */
function bote() {
  const piezas = [];
  for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) piezas.push(pieza(`c${i}-${j}`, 'bloque', v3(-1.25 + i * 0.5, 0.25, -1.25 + j * 0.5), { material: 'madera', soldadura: 'casco' }));
  piezas.push(pieza('m1', 'motor-electrico', v3(0.25, 0.65, -1.25), { soldadura: 'casco' }), pieza('e1', 'bateria', v3(-0.25, 0.625, -1.25), { soldadura: 'casco' }), pieza('h1', 'helice', v3(0, 0.15, -2.15)));
  return { nombre: 'Bote', piezas, uniones: [bisagra('u1', 'h1', 'eje', 'm1', 'base')], cables: [{ uid: 'k1', desde: 'e1', hasta: 'm1' }], controles: controles('m1', ['acelerar']) };
}

async function helice(navegador) {
  console.log('Hélice que gira en el dibujo (resto de CIERRE-A), Lago, 1280 × 800:');
  const ctx = await navegador.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await abrir(ctx, '?escenario=lago', 'helice');
  await page.evaluate((g) => window.__blockyF13.cargar(g), bote());
  await page.waitForTimeout(300);
  await page.locator('#bl-lienzo').focus();
  await page.keyboard.press('KeyP');
  await page.waitForFunction(() => window.__blocky.estado().modo === 'manejo', null, { timeout: 10000 }).catch(() => {});
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(2500);
  const g1 = await dano(page, 'giro', 'h1');
  await page.waitForTimeout(150);
  const g2 = await dano(page, 'giro', 'h1');
  const rpm = await dano(page, 'rpm', 'h1');
  await capturar(page, 'helice-gira');
  await page.keyboard.up('KeyW');
  afirmar(typeof rpm === 'number' && Math.abs(rpm) > 1, `la Hélice gira en la física (${rpm === null ? '—' : rpm.toFixed(0)} rpm)`);
  afirmar(typeof g1 === 'number' && typeof g2 === 'number' && g1 !== g2, `y en el dibujo: el ángulo cambia entre dos cuadros (${g1 === null ? '—' : g1.toFixed(2)} → ${g2 === null ? '—' : g2.toFixed(2)} rad)`);
  afirmar((await page.evaluate(() => !!document.querySelector('#bl-lienzo'))) && (await modo(page)) === 'manejo', 'sigue en la prueba');
  if (typeof rpm === 'number') cifras.push(`Hélice del bote: ${rpm.toFixed(0)} rpm a fondo en la salida del Lago (en tierra: gira pero no empuja)`);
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
    await helice(navegador);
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
