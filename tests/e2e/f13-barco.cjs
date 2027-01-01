// BL-VR-16: armar a mano un barco con motor y hélice y botarlo en el Lago (F13 encendida para todos desde BL-T13-BANDERA), en Chromium (Playwright) sobre dist/.
// El casco con ruedas, el Motor eléctrico, la batería y su cable se cargan como un plano (como abrir uno guardado); la hélice se pone a mano: Piezas → Hélice,
// tocar la popa (vista de atrás, tecla 2), elegirla, Ajustar (T), «Unir al Motor eléctrico» y subir el diámetro con la flecha. Después P y W: el carro baja por la
// rampa, flota y la hélice lo lleva lago adentro. 1280 × 800 con ratón y teclado; 1024 × 1366 con el dedo (la hoja: botones de ≥ 44 px, + y Unir tocando).
// Uso: npx vite build && node tests/e2e/f13-barco.cjs   (capturas en tests/capturas/f13-barco/)
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..');
const DIST = path.join(RAIZ, 'dist');
const CAPTURAS = path.join(RAIZ, 'tests', 'capturas', 'f13-barco');
const PUERTO = 4296;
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

const v3 = (x, y, z) => [x, y, z];
const pieza = (uid, tipo, posicion, extra = {}) => ({ uid, tipo, posicion, rotacion: [0, 0, 0], enGrilla: false, ...extra });
const fija = (uid, a, pa, b, pb) => ({ uid, tipo: 'fija', a: { pieza: a, punto: pa }, b: { pieza: b, punto: pb } });
const bisagra = (uid, a, pa, b, pb) => ({ uid, tipo: 'bisagra', a: { pieza: a, punto: pa }, b: { pieza: b, punto: pb } });
const controles = (p, acciones) => acciones.map((accion) => ({ pieza: p, accion, invertir: false }));

/** El casco del carro anfibio de `f13.cjs` sin hélice: 6 bloques, 4 ruedas, Motor eléctrico y batería con su cable. La hélice se pone a mano. */
function casco() {
  const bloques = [['b1', 0.25, 0.5], ['b2', -0.25, 0.5], ['b3', 0.25, 0], ['b4', -0.25, 0], ['b5', 0.25, -0.5], ['b6', -0.25, -0.5]];
  return {
    nombre: 'Barco a mano',
    piezas: [
      ...bloques.map(([uid, x, z]) => pieza(uid, 'bloque', v3(x, 0.25, z), { enGrilla: true })),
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
      fija('u12', 'b4', 'y+', 'm1', 'base'), fija('u13', 'b3', 'y+', 'e1', 'base'),
    ],
    cables: [{ uid: 'c1', desde: 'e1', hasta: 'm1' }],
    controles: [...controles('m1', ['acelerar']), ...['r1', 'r2', 'r3', 'r4'].flatMap((r) => controles(r, ['acelerar', 'girar', 'frenar']))],
  };
}

async function abrir(ctx, ruta, etiqueta) {
  const page = await ctx.newPage();
  await require('./en-piezas.cjs')(page); // F20: la paleta a la vista
  page.on('console', (m) => m.type() === 'error' && errores.push(`${etiqueta} · consola: ${m.text()}`));
  page.on('pageerror', (e) => errores.push(`${etiqueta} · página: ${e.message}`));
  await page.goto(BASE + ruta);
  await page.waitForFunction(() => window.__blocky && window.__blocky.estado && window.__blockyF13, null, { timeout: 60000 });
  return page;
}
const capturar = (page, nombre) => page.screenshot({ path: path.join(CAPTURAS, `${nombre}.png`) }).catch(() => {});
const f13 = (page, fn, arg) => page.evaluate(([f, a]) => window.__blockyF13[f](a), [fn, arg]);
const estado = (page) => page.evaluate(() => window.__blocky.estado());
const enPantalla = (page, p) => page.evaluate((q) => window.__blocky.escena.aPantalla(q), p);
const helices = (g) => g.piezas.filter((p) => p.tipo === 'helice');
const unionesDe = (g, uid) => g.uniones.filter((u) => u.a.pieza === uid || u.b.pieza === uid);

/** Coloca la hélice a mano: Piezas → Hélice y un toque (o clic) en la cara de atrás del casco, en el medio. Devuelve su uid o null. */
async function colocarHelice(page, tocar) {
  await page.locator('#bl-lienzo').focus();
  await page.keyboard.press('Digit2');
  await esperar(400);
  const ficha = page.locator('[data-pieza="helice"] >> visible=true').first();
  if (tocar) await ficha.tap();
  else await ficha.click();
  await esperar(200);
  const p = await enPantalla(page, [0, 0.2, -0.76]);
  if (tocar) {
    // Con el dedo, el primer toque muestra el fantasma y el segundo, en el mismo sitio, lo coloca.
    await page.touchscreen.tap(p.x, p.y);
    await esperar(300);
    await page.touchscreen.tap(p.x, p.y);
  } else {
    await page.mouse.move(p.x, p.y);
    await esperar(150);
    await page.mouse.click(p.x, p.y);
  }
  await esperar(300);
  const h = helices((await estado(page)).grafo)[0];
  return h ? h.uid : null;
}

/** Elige la pieza `uid` tocándola o con un clic (sale de colocar con Esc antes). */
async function elegir(page, uid, tocar) {
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await esperar(200);
  const g = (await estado(page)).grafo;
  const h = g.piezas.find((x) => x.uid === uid);
  const p = await enPantalla(page, [h.posicion[0], h.posicion[1] - 0.05, h.posicion[2] - 0.05]);
  if (tocar) await page.touchscreen.tap(p.x, p.y);
  else await page.mouse.click(p.x, p.y);
  await esperar(300);
  const s = (await estado(page)).seleccion.seleccion;
  return JSON.stringify(s).includes(`"${uid}"`);
}

async function teclado(navegador) {
  console.log('1280 × 800, ratón y teclado:');
  const ctx = await navegador.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await abrir(ctx, '?escenario=lago', 'teclado');
  await f13(page, 'cargar', casco());
  await esperar(300);
  const uid = await colocarHelice(page, false);
  afirmar(!!uid, 'Piezas → Hélice y un clic en la popa la colocan (HE2)');
  if (!uid) return ctx.close();
  let g = (await estado(page)).grafo;
  const h0 = g.piezas.find((p) => p.uid === uid);
  afirmar(h0.posicion[2] < -0.75 && Math.abs(h0.posicion[0]) < 0.05, `queda en la popa, al medio (z ${h0.posicion[2].toFixed(2)} m)`);
  afirmar(unionesDe(g, uid).some((u) => u.tipo === 'fija'), 'unida fija al casco');
  await capturar(page, 'teclado-colocada');
  afirmar(await elegir(page, uid, false), 'un clic en la hélice la elige');
  await page.keyboard.press('KeyT');
  await esperar(300);
  const seccion = page.locator('[data-prueba="seccion-helice"]');
  afirmar(await seccion.isVisible(), 'T abre Ajustar con la hoja de la hélice (HE3)');
  afirmar(await page.locator('[data-prueba="panel-motor"] .bl-ayuda--warn').isVisible(), 'sin motor: la línea warn «Ningún motor la mueve» (HE4)');
  afirmar((await page.locator('[data-prueba="helice-empuje"] b').textContent()).startsWith('—'), 'sin motor el empuje sale «—», no 0');
  const placa = page.locator('[data-prueba="placa-helice"]');
  afirmar(await placa.isVisible() && (await placa.textContent()) === 'Hélice · sin motor · 0 N', `la placa dice «${await placa.textContent()}»`);
  await capturar(page, 'teclado-sin-motor');
  const unir = page.locator('[data-prueba="helice-unir-motor"]');
  await unir.focus();
  await page.keyboard.press('Enter');
  await esperar(300);
  g = (await estado(page)).grafo;
  afirmar(unionesDe(g, uid).some((u) => u.tipo === 'bisagra' && (u.a.pieza === 'm1' || u.b.pieza === 'm1')), 'Intro en «Unir al Motor eléctrico» la une con bisagra al motor');
  const empuje = (await page.locator('[data-prueba="helice-empuje"] b').textContent()).trim();
  afirmar(/^≈ [\d.]+ N$/.test(empuje), `con motor, «Empuje en el agua ${empuje}»`);
  afirmar((await placa.textContent()) === 'Hélice · Ø 0,30 m · paso 0,25 m', `la placa dice «${await placa.textContent()}»`);
  await page.locator('#bl-helice-diametroM').focus();
  await page.keyboard.press('ArrowRight');
  await esperar(300);
  g = (await estado(page)).grafo;
  const d = g.piezas.find((p) => p.uid === uid).helice;
  afirmar(!!d && Math.abs(d.diametroM - 0.31) < 1e-6, `la flecha sube el diámetro un paso (${d ? d.diametroM : '—'} m)`);
  const empuje2 = (await page.locator('[data-prueba="helice-empuje"] b').textContent()).trim();
  afirmar(empuje2 !== empuje, `y el empuje cambia (${empuje} → ${empuje2})`);
  afirmar(await page.evaluate(() => document.activeElement && document.activeElement.id === 'bl-helice-diametroM'), 'el foco se queda en la barra');
  await capturar(page, 'teclado-ajustar');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.locator('#bl-lienzo').focus();
  await page.keyboard.press('KeyP');
  await page.waitForFunction(() => window.__blocky.estado().modo === 'manejo', null, { timeout: 10000 }).catch(() => {});
  afirmar((await estado(page)).modo === 'manejo', 'P empieza la prueba en el Lago');
  await page.locator('#bl-lienzo').focus();
  await page.keyboard.down('KeyW');
  let empujeMax = 0;
  let zMax = -Infinity;
  let sumergida = 0;
  for (let t = 0; t < 50; t++) {
    await esperar(500);
    const p = await f13(page, 'prueba');
    if (!p) continue;
    sumergida = Math.max(sumergida, p.sumergida);
    for (const h of p.helices) {
      empujeMax = Math.max(empujeMax, h.empujeN);
      if (h.centro) zMax = Math.max(zMax, h.centro[2]);
    }
  }
  await page.keyboard.up('KeyW');
  await capturar(page, 'teclado-lago');
  afirmar(sumergida > 0.05, `entra al agua (sumergido hasta ${(sumergida * 100).toFixed(0)} %)`);
  afirmar(empujeMax > 50, `la hélice empuja (hasta ${empujeMax.toFixed(0)} N)`);
  afirmar(zMax > 10, `avanza lago adentro (la hélice llega a z = ${zMax.toFixed(1)} m; el agua empieza en ≈ 1,7 m)`);
  cifras.push(`teclado: empuje máx. ${empujeMax.toFixed(0)} N, z máx. ${zMax.toFixed(1)} m, sumergido ${(sumergida * 100).toFixed(0)} %`);
  await ctx.close();
}

async function dedo(navegador) {
  console.log('1024 × 1366, dedo:');
  const ctx = await navegador.newContext({ viewport: { width: 1024, height: 1366 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
  const page = await abrir(ctx, '?escenario=lago', 'dedo');
  await f13(page, 'cargar', casco());
  await esperar(300);
  const uid = await colocarHelice(page, true);
  afirmar(!!uid, 'tocar Hélice y la popa la colocan');
  if (!uid) return ctx.close();
  afirmar(await elegir(page, uid, true), 'tocar la hélice la elige');
  // Ajustar desde la barra contextual, tocando.
  const ajustar = page.locator('[data-prueba="ctx-ajustar"] >> visible=true').first();
  afirmar((await ajustar.count()) === 1, 'la barra contextual de la hélice trae «Ajustar»');
  if ((await ajustar.count()) === 1) await ajustar.tap();
  await esperar(300);
  const seccion = page.locator('[data-prueba="seccion-helice"]');
  afirmar(await seccion.isVisible(), 'Ajustar abre la hoja de la hélice');
  const unir = page.locator('[data-prueba="helice-unir-motor"]');
  const cu = await unir.boundingBox();
  afirmar(!!cu && cu.height >= 44, `«Unir al motor» mide ≥ 44 px (${cu ? cu.height.toFixed(0) : '—'})`);
  await unir.tap();
  await esperar(300);
  let g = (await estado(page)).grafo;
  afirmar(unionesDe(g, uid).some((u) => u.tipo === 'bisagra'), 'tocar «Unir al motor» la une con bisagra');
  const mas = page.locator('[data-campo-helice="pasoM"] [data-helice-paso="1"]');
  const cm = await mas.boundingBox();
  afirmar(!!cm && cm.width >= 44 && cm.height >= 44, `el + del paso mide ≥ 44 × 44 px (${cm ? `${cm.width.toFixed(0)} × ${cm.height.toFixed(0)}` : '—'})`);
  const barra = await page.locator('#bl-helice-pasoM').boundingBox();
  afirmar(!!barra && barra.height >= 44, `la barra del paso mide ≥ 44 px de alto (${barra ? barra.height.toFixed(0) : '—'})`);
  await mas.tap();
  await esperar(300);
  g = (await estado(page)).grafo;
  const h = g.piezas.find((p) => p.uid === uid).helice;
  afirmar(!!h && Math.abs(h.pasoM - 0.26) < 1e-6, `tocar + sube el paso a ${h ? h.pasoM : '—'} m`);
  await page.locator('[data-prueba="helice-mas"] summary').tap();
  afirmar(await page.locator('[data-helice-mm="pasoM"]').isVisible(), '«Más (2)» muestra los dos en mm');
  await capturar(page, 'dedo-ajustar');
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
    await teclado(navegador);
    await dedo(navegador);
  } finally {
    await navegador.close();
    await new Promise((r) => servidor.httpServer.close(r));
  }
  for (const c of cifras) console.log(`  · ${c}`);
  const propios = errores.filter((e) => !/favicon|ERR_FILE_NOT_FOUND|net::/.test(e));
  afirmar(propios.length === 0, `sin errores de consola${propios.length ? `: ${propios.slice(0, 3).join(' | ')}` : ''}`);
  console.log(`${fallas.length === 0 ? 'PASA' : 'FALLA'} · ${((Date.now() - t0) / 1000).toFixed(0)} s${fallas.length ? ` · ${fallas.length} falla(s)` : ''}`);
  process.exit(fallas.length === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
