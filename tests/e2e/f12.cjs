// F12 de punta a punta (BL-T12-CIERRE, criterios 2 y 10–15 de F12; sin bandera desde BL-T12-BANDERA: F12 encendida por defecto), en 1280 × 800 (ratón y teclado) y 1024 × 1366 (dedo):
//   1) tarea J (BL-P10): poner una caja suelta y probar — meta ≤ 5 pasos con teclado, ≤ 7 con el dedo (desde la puerta de F13; «Más» suma un toque); en la prueba la caja es un cuerpo que cae y se apoya;
//   2) una cinta del mundo arrastra una caja (importada de un .json: también prueba importar); la caja avanza a lo largo de la lona;
//   3) guardar (el escenario sigue tras recargar, en «Mis escenarios») y exportar un .json;
//   4) Tab, flechas y Esc en «Mundo · Objetos» (pedido de BL-T12-MODO);
//   5) con `?f12=0`: el botón dice «Vía», no hay pestañas ni Cinta en la paleta, ni la banda de F12 (el juego como F11).
// «Vía/Mundo» vive en «Más» de la barra superior desde BL-VR-11: con el dedo se abre «Más» primero (un paso más).
// Un toque, clic o tecla = 1 paso. Sirve el build de dist/ con `vite preview`. Capturas en tests/capturas/f12/ (todas en la corrida local; no corre en el CI).
// Uso: npx vite build && node tests/e2e/f12.cjs   (SOLO=laptop o SOLO=ipad para un tamaño)
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..');
const DIST = path.join(RAIZ, 'dist');
const CAPTURAS = path.join(RAIZ, 'tests', 'capturas', 'f12');
const PUERTO = 4293;
const BASE = `http://127.0.0.1:${PUERTO}/`;
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const TAMANOS_TODOS = [
  { id: 'laptop-1280x800', w: 1280, h: 800, tactil: false, metaJ: 5 },
  { id: 'ipad-1024x1366', w: 1024, h: 1366, tactil: true, metaJ: 7 },
];
const TAMANOS = process.env.SOLO ? TAMANOS_TODOS.filter((t) => t.id.startsWith(process.env.SOLO)) : TAMANOS_TODOS;
const fallas = [];
const errores = [];
const resumen = {};

function afirmar(cond, msg) {
  console.log(`  ${cond ? '✓' : '✗'} ${msg}`);
  if (!cond) fallas.push(msg);
  return cond;
}

async function abrir(ctx, ruta, etiqueta) {
  const page = await ctx.newPage();
  page.on('console', (m) => m.type() === 'error' && errores.push(`${etiqueta} · consola: ${m.text()}`));
  page.on('pageerror', (e) => errores.push(`${etiqueta} · página: ${e.message}`));
  await page.goto(BASE + ruta);
  await page.waitForFunction(() => (window.__blocky && window.__blocky.estado) || document.querySelector('.bl-error'), null, { timeout: 60000 });
  afirmar((await page.locator('.bl-error').count()) === 0, `${etiqueta}: el juego arranca`);
  return page;
}

const foto = (page, t, nombre) => {
  fs.mkdirSync(CAPTURAS, { recursive: true });
  return page.screenshot({ path: path.join(CAPTURAS, `${t.id}-${nombre}.png`) }).catch(() => {});
};
const visible = (page, sel) => page.locator(`${sel} >> visible=true`).first();
const modo = (page) => page.evaluate(() => window.__blocky.estado().modo);
const f12 = (page, expr) => page.evaluate(expr);

/** Un toque o clic en un elemento, contado como paso. */
async function tocar(page, t, sel, pasos, nota) {
  const l = visible(page, sel);
  if (t.tactil) await l.tap({ timeout: 5000 });
  else await l.click({ timeout: 5000 });
  pasos.push(nota);
  await esperar(200);
}

/** Toca o hace clic en un punto del suelo (m), contado como paso. */
async function enSuelo(page, t, p, pasos, nota) {
  const s = await page.evaluate((q) => window.__blockyF12.aPantalla(q), p);
  if (t.tactil) await page.touchscreen.tap(s.x, s.y);
  else {
    await page.mouse.move(s.x - 2, s.y);
    await page.mouse.move(s.x, s.y);
    await esperar(80);
    await page.mouse.click(s.x, s.y);
  }
  pasos.push(nota);
  await esperar(250);
}

/** Abre «Más» de la barra superior si «Vía/Mundo» no está a la vista (BL-VR-11 lo llevó ahí), contado como paso. */
async function abrirMasBarra(page, t, pasos, nota = 'Más') {
  if ((await page.locator('[data-prueba="boton-via"] >> visible=true').count()) > 0) return;
  await tocar(page, t, '[data-prueba="primeros-mas"]', pasos, nota);
}

/** Abre «Mundo» y su pestaña Objetos: con teclado, V (2 pasos); con el dedo, «Más» y el botón «Mundo» (3 pasos). */
async function abrirObjetos(page, t, pasos) {
  if (t.tactil) {
    await abrirMasBarra(page, t, pasos);
    await tocar(page, t, '[data-prueba="boton-via"]', pasos, 'Mundo');
  }
  else {
    await page.locator('#bl-lienzo').focus().catch(() => {});
    await page.keyboard.press('KeyV');
    pasos.push('V (Mundo)');
    await esperar(250);
  }
  await tocar(page, t, '[data-pestana-mundo="objetos"]', pasos, 'pestaña Objetos');
  await page.waitForFunction(() => window.__blockyF12.abierto(), null, { timeout: 5000 }).catch(() => {});
  await page.evaluate(() => window.__blockyF12.modo().listo);
}

/** 1) Tarea J: una caja suelta y probar. */
async function tareaJ(ctx, t) {
  console.log('Tarea J');
  const page = await abrir(ctx, '', `${t.id} J`);
  // Cada tamaño empieza con un escenario propio (el almacén es del navegador: el contexto es nuevo en cada tamaño).
  const pasos = [];
  await abrirObjetos(page, t, pasos);
  afirmar(await f12(page, () => document.body.dataset.modo === 'mundo' && document.body.dataset.pestana === 'objetos'), 'Mundo · Objetos abierto (body data-modo=mundo, data-pestana=objetos)');
  const antes = (await f12(page, () => window.__blockyF12.elementos())).length;
  await tocar(page, t, '[data-prueba="ficha-caja"]', pasos, 'ficha Caja suelta');
  await enSuelo(page, t, [2, 0, 3], pasos, t.tactil ? 'toque en el suelo (apunta)' : 'clic en el suelo (pone)');
  if (t.tactil) await tocar(page, t, '[data-prueba="objeto-colocar"]', pasos, 'Colocar');
  const els = await f12(page, () => window.__blockyF12.elementos());
  afirmar(els.length === antes + 1 && els.some((e) => e.tipo === 'suelto'), `hay una caja suelta más (${antes} → ${els.length})`);
  await foto(page, t, 'J-colocada');
  // «Probar ▶» del modo Escenario: el taller vacío no se maneja, pero la caja cae igual; con un vehículo de ejemplo se prueba de verdad.
  await tocar(page, t, '[data-prueba="esc-probar"]', pasos, 'Probar ▶');
  console.log(`  pasos (${pasos.length}): ${pasos.join(' · ')}`);
  afirmar(pasos.length <= t.metaJ, `tarea J en ${pasos.length} pasos (meta ≤ ${t.metaJ})`);
  resumen[t.id] = { tareaJ: pasos.length };
  await page.close();
}

/** 1b) La prueba lleva la caja como cuerpo suelto (con un carro de ejemplo, que sí se maneja). */
async function cajaEnPrueba(ctx, t) {
  console.log('Caja suelta en la prueba');
  const page = await abrir(ctx, '?ejemplo=chasis-esculpido', `${t.id} prueba`);
  const pasos = [];
  await abrirObjetos(page, t, pasos);
  await tocar(page, t, '[data-prueba="ficha-caja"]', pasos, 'ficha Caja suelta');
  await enSuelo(page, t, [0, 0, 6], pasos, 'suelo');
  if (t.tactil) await tocar(page, t, '[data-prueba="objeto-colocar"]', pasos, 'Colocar');
  const grafoAntes = JSON.stringify((await page.evaluate(() => window.__blocky.estado())).grafo);
  const elsAntes = JSON.stringify(await f12(page, () => window.__blockyF12.elementos()));
  await tocar(page, t, '[data-prueba="esc-probar"]', pasos, 'Probar ▶');
  await page.waitForFunction(() => window.__blocky.estado().modo === 'manejo' && window.__blockyF12.poses().length > 0, null, { timeout: 15000 }).catch(() => {});
  const poses = await f12(page, () => window.__blockyF12.poses());
  afirmar((await modo(page)) === 'manejo' && poses.length >= 1, `la prueba arranca con los objetos del escenario (${poses.length} en la física)`);
  const dibujados = await page.evaluate(() => window.__blocky.escena.scene.getObjectsByProperty('name', 'bl-suelto').filter((o) => o.visible).length);
  afirmar(dibujados >= 1, `la caja se dibuja en la prueba (${dibujados})`);
  await esperar(1500);
  const p2 = await f12(page, () => window.__blockyF12.poses());
  afirmar(p2.length >= 1 && p2[0].posicion[1] > 0 && p2[0].posicion[1] < 1, `la caja queda apoyada en el suelo (y = ${p2[0]?.posicion[1]?.toFixed(2)} m)`);
  await foto(page, t, 'prueba-caja');
  // Reiniciar devuelve todo; volver al taller no cambia ni el grafo ni el escenario (D-11).
  await page.evaluate(() => document.querySelector('[data-accion="subirNivel"]')?.click());
  await esperar(600);
  const e = await page.evaluate(() => window.__blocky.estado());
  afirmar(e.modo === 'taller' && JSON.stringify(e.grafo) === grafoAntes, 'vuelve al taller y el grafo no cambió (D-11)');
  afirmar(JSON.stringify(await f12(page, () => window.__blockyF12.elementos())) === elsAntes, 'el escenario armado no cambió con la prueba (D-11)');
  await page.close();
}

/** 2) y 3) Importar un escenario con cinta + caja, ver que la cinta arrastra; guardar (recargar) y exportar. */
async function cintaGuardarExportar(ctx, t) {
  console.log('Cinta, importar, guardar y exportar');
  let page = await abrir(ctx, '?ejemplo=chasis-esculpido', `${t.id} cinta`);
  await abrirObjetos(page, t, []);
  await visible(page, '[data-prueba="esc-nombre"]').click();
  await page.waitForSelector('.bl-hoja[data-herr="escenarios"][data-state]:not([data-state="carga"])', { timeout: 5000 }).catch(() => {});
  const archivo = {
    formato: 'blocky.escenario',
    version: 1,
    id: 'cinta-prueba',
    nombre: 'Cinta de prueba',
    base: 'suelo-con-rampa',
    creado: '2026-12-18T10:00:00Z',
    actualizado: '2026-12-18T10:00:00Z',
    elementos: [
      { id: 'cinta-1', tipo: 'cinta', posicion: [6, 0.1, 6], medidas: [1, 0.2, 6], rotacion: [0, 0, 0], friccion: 0.8, cinta: { velocidadMs: 1 } },
      { id: 'caja-1', tipo: 'suelto', posicion: [6, 0.5, 4], medidas: [0.5, 0.5, 0.5], rotacion: [0, 0, 0], friccion: 0.6, masaKg: 10 },
    ],
  };
  await page.locator('[data-esc-archivo]').setInputFiles({ name: 'cinta-prueba.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(archivo)) });
  await esperar(600);
  const els = await f12(page, () => window.__blockyF12.elementos());
  afirmar(els.length === 2 && els.some((e) => e.tipo === 'cinta'), `importar abre el escenario con la cinta y la caja (${els.length} objetos)`);
  await foto(page, t, 'cinta-importada');
  // Guardar: el modo guarda solo al cambiar; se fuerza y se comprueba tras recargar.
  await page.evaluate(() => window.__blockyF12.modo().guardarAhora());
  await page.keyboard.press('Escape').catch(() => {});
  await visible(page, '[data-prueba="esc-probar"]').click();
  await page.waitForFunction(() => window.__blocky.estado().modo === 'manejo', null, { timeout: 15000 }).catch(() => {});
  const z0 = (await f12(page, () => window.__blockyF12.poses())).find((p) => p.id === 'caja-1')?.posicion[2] ?? null;
  await esperar(2500);
  const caja = (await f12(page, () => window.__blockyF12.poses())).find((p) => p.id === 'caja-1');
  const avance = caja && z0 !== null ? caja.posicion[2] - z0 : 0;
  afirmar(avance > 1, `la cinta arrastra la caja a lo largo de la lona (${avance.toFixed(2)} m en 2,5 s)`);
  const lecturas = await f12(page, () => window.__blockyF12.cintas());
  afirmar(lecturas.length === 1, `la física tiene la cinta del escenario (${lecturas.length})`);
  const banda = await f12(page, () => window.__blockyF12.banda());
  afirmar(!banda.some((a) => a.tipo === 'cinta-no-arrastra'), 'con fricción de sobra no sale «la cinta no arrastra»');
  await foto(page, t, 'cinta-arrastra');
  await page.close();

  page = await abrir(ctx, '?ejemplo=chasis-esculpido', `${t.id} recargar`);
  await page.evaluate(() => window.__blockyF12.modo().listo);
  const tras = await f12(page, () => window.__blockyF12.elementos());
  afirmar(tras.length === 2, `tras recargar, el último escenario del terreno se abre solo (${tras.length} objetos)`);
  await abrirObjetos(page, t, []);
  await visible(page, '[data-prueba="esc-nombre"]').click();
  await page.waitForSelector('.bl-esc-fila', { timeout: 5000 }).catch(() => {});
  afirmar((await page.locator('.bl-esc-fila').count()) >= 1, 'Mis escenarios lista el guardado');
  const bajada = page.waitForEvent('download', { timeout: 5000 }).catch(() => null);
  await visible(page, '[data-prueba="esc-exportar"]').click().catch(() => {});
  const d = await bajada;
  let ok = false;
  if (d) {
    const ruta = await d.path();
    const json = ruta ? JSON.parse(fs.readFileSync(ruta, 'utf8')) : null;
    ok = !!json && json.elementos?.length === 2;
  }
  afirmar(ok, `exportar baja un .json con los 2 objetos (${d ? d.suggestedFilename() : 'sin descarga'})`);
  await foto(page, t, 'mis-escenarios');
  await page.close();
}

/** 4) Teclado en «Mundo · Objetos»: Tab elige, flechas mueven 0,5 m, Esc suelta y sale. */
async function teclado(ctx, t) {
  console.log('Teclado en Mundo · Objetos');
  const page = await abrir(ctx, '', `${t.id} teclado`);
  await abrirObjetos(page, t, []);
  await visible(page, '[data-prueba="ficha-caja"]').click();
  await enSuelo(page, { tactil: false }, [1, 0, 2], [], 'suelo');
  // Tras poner con el ratón, la ficha sigue en la mano: Esc la suelta sin salir del mundo.
  await page.keyboard.press('Escape');
  await esperar(150);
  afirmar((await f12(page, () => window.__blockyF12.modo().editor.herramienta)) === null && (await f12(page, () => window.__blockyF12.abierto())), 'Esc suelta la ficha sin salir del mundo');
  await page.keyboard.press('Tab');
  await esperar(150);
  const elegido = await f12(page, () => window.__blockyF12.modo().editor.elegido);
  afirmar(elegido !== null, `Tab elige un objeto (${elegido})`);
  const x0 = await f12(page, () => window.__blockyF12.modo().editor.elegidoElemento?.posicion);
  await page.keyboard.press('ArrowRight');
  await esperar(150);
  const x1 = await f12(page, () => window.__blockyF12.modo().editor.elegidoElemento?.posicion);
  const d = x0 && x1 ? Math.hypot(x1[0] - x0[0], x1[2] - x0[2]) : 0;
  afirmar(Math.abs(d - 0.5) < 1e-6, `→ mueve el objeto 0,5 m (${d.toFixed(2)} m)`);
  await page.keyboard.press('Escape');
  await esperar(150);
  await page.keyboard.press('Escape');
  await esperar(250);
  afirmar((await modo(page)) === 'taller' && !(await f12(page, () => window.__blockyF12.abierto())), 'Esc sin nada elegido sale al taller');
  await page.close();
}

/** 5) Con `?f12=0`: todo como F11. */
async function sinBandera(ctx, t) {
  console.log('Con ?f12=0');
  const page = await abrir(ctx, '?f12=0', `${t.id} f12=0`);
  await abrirMasBarra(page, t, []);
  const texto = (await visible(page, '[data-prueba="boton-via"]').textContent()) ?? '';
  afirmar(texto.includes('Vía') && !texto.includes('Mundo'), `el botón dice «Vía» («${texto.trim()}»)`);
  afirmar((await page.locator('[data-pieza="cinta"], [data-prueba="pieza-cinta"]').count()) === 0, 'la Cinta no está en la paleta');
  // BL-T12-ARREGLOS: la banda existe también con ?f12=0 (escondida; solo dice A6 al probar con una Cinta de un plano), pero no se ve.
  afirmar((await page.locator('.bl-aviso12:not([hidden])').count()) === 0 && (await page.evaluate(() => !('__blockyF12' in window))), 'sin banda a la vista ni modo Escenario');
  await page.close();
  const con = await abrir(ctx, '', `${t.id} sin bandera`);
  afirmar((await con.locator('[data-prueba="pieza-cinta"]').count()) >= 1, 'sin bandera en la dirección la Cinta está en la paleta');
  await abrirMasBarra(con, t, []);
  const texto2 = (await visible(con, '[data-prueba="boton-via"]').textContent()) ?? '';
  afirmar(texto2.includes('Mundo'), `sin bandera el botón dice «Mundo» («${texto2.trim()}»)`);
  await con.close();
}

async function main() {
  if (!fs.existsSync(path.join(DIST, 'index.html'))) {
    console.error('Falta dist/: corre antes «npx vite build».');
    process.exit(2);
  }
  const t0 = Date.now();
  const { preview } = await import('vite');
  const servidor = await preview({ root: RAIZ, logLevel: 'error', preview: { port: PUERTO, strictPort: true, host: '127.0.0.1' } });
  const navegador = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  try {
    for (const t of TAMANOS) {
      console.log(`\n— ${t.id} (${t.tactil ? 'dedo' : 'ratón y teclado'}) —`);
      const ctx = await navegador.newContext({ viewport: { width: t.w, height: t.h }, hasTouch: t.tactil, isMobile: t.tactil, deviceScaleFactor: 1, acceptDownloads: true });
      await tareaJ(ctx, t);
      await ctx.close();
      const ctx2 = await navegador.newContext({ viewport: { width: t.w, height: t.h }, hasTouch: t.tactil, isMobile: t.tactil, deviceScaleFactor: 1, acceptDownloads: true });
      await cajaEnPrueba(ctx2, t);
      await ctx2.close();
      const ctx3 = await navegador.newContext({ viewport: { width: t.w, height: t.h }, hasTouch: t.tactil, isMobile: t.tactil, deviceScaleFactor: 1, acceptDownloads: true });
      await cintaGuardarExportar(ctx3, t);
      if (!t.tactil) await teclado(ctx3, t);
      await sinBandera(ctx3, t);
      await ctx3.close();
    }
  } finally {
    await navegador.close();
    await servidor.close();
  }
  afirmar(errores.length === 0, `sin errores de consola ni de página (${errores.length})`);
  for (const e of errores) console.log('    ' + e);
  console.log(`\nTarea J: ${Object.entries(resumen).map(([k, v]) => `${k} ${v.tareaJ}`).join(' · ')}`);
  console.log(`${fallas.length === 0 ? 'PASA' : `FALLA (${fallas.length})`} · ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  process.exit(fallas.length === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
