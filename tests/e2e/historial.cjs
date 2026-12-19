// BL-MJ-22: el historial visible de punta a punta en Chromium (Playwright), sobre el build de dist/.
// En 1280 × 800 (ratón y teclado) y 1024 × 1366 (dedo), en el taller, la Vía y el Escenario («Mundo · Objetos»):
//   1) mantener pulsado ↶ abre la lista del documento de ese botón, con todos sus pasos, el de ahora marcado, sin deshacer nada;
//   2) tocar (o hacer clic en) un paso vuelve ahí; ↶ ↷ quedan al día;
//   3) con el teclado (1280): el foco en ↷, Flecha abajo abre, Inicio va al más nuevo, Intro vuelve ahí; Esc cierra y devuelve el foco;
//   4) la lista cabe en la ventana y cada fila mide al menos 44 px; sin errores de consola.
// Uso: npx vite build && node tests/e2e/historial.cjs   (capturas en tests/capturas/historial/)
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..');
const DIST = path.join(RAIZ, 'dist');
const CAPTURAS = path.join(RAIZ, 'tests', 'capturas', 'historial');
const PUERTO = 4297;
const BASE = `http://127.0.0.1:${PUERTO}/`;
const TAMANOS = [
  { id: 'laptop', ancho: 1280, alto: 800, tactil: false },
  { id: 'ipad-vertical', ancho: 1024, alto: 1366, tactil: true },
];
const PULSACION_MS = 700;

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const fallas = [];
const errores = [];

function afirmar(cond, msg) {
  if (cond) console.log('  ✓ ' + msg);
  else {
    fallas.push(msg);
    console.log('  ✗ ' + msg);
  }
  return cond;
}

async function capturar(page, nombre) {
  fs.mkdirSync(CAPTURAS, { recursive: true });
  await page.screenshot({ path: path.join(CAPTURAS, `${nombre}.png`) }).catch(() => {});
}

async function abrir(ctx, ruta, etiqueta) {
  const page = await ctx.newPage();
  page.on('console', (m) => {
    if (m.type() === 'error') errores.push(`${etiqueta} · consola: ${m.text()}`);
  });
  page.on('pageerror', (e) => errores.push(`${etiqueta} · página: ${e.message}`));
  await page.goto(BASE + ruta);
  await page.waitForFunction(() => window.__blocky && window.__blocky.estado, null, { timeout: 60000 });
  await esperar(300);
  return page;
}

/** Mantiene pulsado el botón: con el ratón (down, espera, up) o con el dedo (toque de CDP que dura `PULSACION_MS`). */
async function mantener(page, sel, tactil) {
  const b = page.locator(`${sel} >> visible=true`).first();
  await b.scrollIntoViewIfNeeded().catch(() => {});
  const r = await b.boundingBox();
  if (!r) return false;
  const x = r.x + r.width / 2;
  const y = r.y + r.height / 2;
  if (tactil) {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    await esperar(PULSACION_MS);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } else {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await esperar(PULSACION_MS);
    await page.mouse.up();
  }
  await esperar(250);
  return true;
}

const lista = (page) =>
  page.evaluate(() => {
    const p = document.querySelector('[data-prueba="historial"]');
    if (!p || p.hidden) return null;
    const r = p.getBoundingClientRect();
    const filas = [...p.querySelectorAll('[role="option"]')];
    return {
      documento: p.dataset.documento,
      titulo: p.querySelector('.bl-historial__titulo')?.textContent ?? '',
      nombres: filas.map((f) => f.querySelector('.bl-historial__nombre').textContent),
      actual: Number(p.querySelector('[aria-selected="true"]')?.dataset.indice ?? -1),
      dentro: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight,
      altoMin: Math.min(...filas.map((f) => f.getBoundingClientRect().height)),
      foco: document.activeElement?.dataset?.indice ?? null,
    };
  });

async function elegirPaso(page, indice, tactil) {
  const sel = `[data-prueba="historial"] [data-indice="${indice}"]`;
  if (tactil) await page.tap(sel);
  else await page.click(sel);
  await esperar(300);
}

const habilitado = (page, prueba) => page.evaluate((p) => [...document.querySelectorAll(`[data-prueba="${p}"]`)].some((b) => b.offsetParent !== null && !b.disabled), prueba);

/** Comprueba la lista abierta y vuelve al inicio (paso 0) tocándolo. `leer` devuelve el conteo del documento. */
async function listaYVolver(page, t, doc, botonDeshacer, botonRehacer, leer, pasosEsperados, conteoInicio, nombreEsperado) {
  const conteoAntes = await leer();
  await mantener(page, `[data-prueba="${botonDeshacer}"]`, t.tactil);
  const l = await lista(page);
  if (!afirmar(l !== null && l.documento === doc, `${t.id} · ${doc}: mantener pulsado ↶ abre el historial («${l?.titulo ?? '—'}»)`)) {
    await capturar(page, `${t.id}-${doc}-sin-lista`);
    return;
  }
  await capturar(page, `${t.id}-${doc}-lista`);
  afirmar(l.nombres.length === pasosEsperados + 1, `${t.id} · ${doc}: lista ${l.nombres.length} filas (${pasosEsperados} pasos + inicio): ${l.nombres.join(' · ')}`);
  if (nombreEsperado) afirmar(l.nombres.some((n) => n.startsWith(nombreEsperado)), `${t.id} · ${doc}: los pasos tienen nombre («${nombreEsperado}…»)`);
  afirmar(l.actual === pasosEsperados, `${t.id} · ${doc}: el paso de ahora está marcado (${l.actual})`);
  afirmar((await leer()) === conteoAntes, `${t.id} · ${doc}: abrir la lista no deshizo nada`);
  afirmar(l.dentro, `${t.id} · ${doc}: la lista cabe en la ventana`);
  afirmar(l.altoMin >= 44, `${t.id} · ${doc}: cada fila mide ≥ 44 px (${l.altoMin.toFixed(0)} px)`);
  await elegirPaso(page, 0, t.tactil);
  afirmar((await lista(page)) === null, `${t.id} · ${doc}: ${t.tactil ? 'tocar' : 'hacer clic en'} un paso cierra la lista`);
  afirmar((await leer()) === conteoInicio, `${t.id} · ${doc}: volvió al inicio (${conteoAntes} → ${await leer()})`);
  afirmar(!(await habilitado(page, botonDeshacer)) && (await habilitado(page, botonRehacer)), `${t.id} · ${doc}: ↶ apagado y ↷ encendido al quedar en el inicio`);
}

/** Con el teclado: foco en ↷, Flecha abajo abre, Inicio (Home) va al más nuevo, Intro vuelve ahí. Esc cierra y devuelve el foco al botón. */
async function conTeclado(page, t, doc, botonRehacer, leer, conteoFinal) {
  await page.locator(`[data-prueba="${botonRehacer}"] >> visible=true`).first().focus();
  await page.keyboard.press('ArrowDown');
  await esperar(200);
  let l = await lista(page);
  if (!afirmar(l !== null, `${t.id} · ${doc}: Flecha abajo con el foco en ↷ abre la lista`)) return;
  afirmar(l.foco === String(l.actual), `${t.id} · ${doc}: el foco va al paso de ahora (${l.foco})`);
  await page.keyboard.press('Escape');
  await esperar(150);
  const foco = await page.evaluate(() => document.activeElement?.dataset?.prueba);
  afirmar((await lista(page)) === null && foco === botonRehacer, `${t.id} · ${doc}: Esc cierra y devuelve el foco a ↷`);
  await page.keyboard.press('ArrowDown');
  await esperar(150);
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Home');
  await esperar(100);
  l = await lista(page);
  afirmar(l && l.foco === String(l.nombres.length - 1), `${t.id} · ${doc}: Inicio lleva el foco al paso más nuevo`);
  await page.keyboard.press('Enter');
  await esperar(300);
  afirmar((await leer()) === conteoFinal, `${t.id} · ${doc}: Intro vuelve a ese paso (${await leer()})`);
}

async function taller(ctx, t) {
  console.log(`Taller · ${t.id}`);
  const page = await abrir(ctx, '', `${t.id} taller`);
  const piezas = () => page.evaluate(() => window.__blocky.estado().grafo.piezas.length);
  let pasos = 0;
  if (!t.tactil) {
    // Dos bloques puestos con el ratón: dos pasos «Colocar pieza».
    for (const p of [[-0.25, 0, 0.5], [1.75, 0, 0.5]]) {
      await page.locator('[data-prueba="pieza-bloque"] >> visible=true').first().click();
      await esperar(200);
      const s = await page.evaluate((q) => window.__blocky.escena.aPantalla(q), p);
      await page.mouse.move(s.x - 3, s.y);
      await page.mouse.move(s.x, s.y);
      await esperar(200);
      await page.mouse.click(s.x, s.y);
      await esperar(300);
      await page.keyboard.press('Escape');
      await esperar(150);
    }
    pasos = await page.evaluate(() => window.__blocky.estado().grafo.piezas.length);
  } else {
    // Con el dedo, los pasos se preparan por el gancho de pruebas (cada uno, un «Abrir plano»): lo que se mide es la lista con el dedo.
    await page.evaluate(() => {
      const g = window.__blocky.estado().grafo;
      for (let i = 1; i <= 3; i++) {
        const h = structuredClone(g);
        for (let k = 0; k < i; k++) h.piezas.push({ uid: `h${k}`, tipo: 'bloque', posicion: [k * 0.5 - 0.25, 0.25, 0.5], rotacion: [0, 0, 0], enGrilla: true });
        window.__blocky.f10.abrirGrafo(h);
      }
    });
    await esperar(300);
    pasos = 3;
  }
  const final = await piezas();
  afirmar(final > 0 && (await habilitado(page, 'deshacer')), `${t.id} · taller: ${pasos} pasos preparados (${final} piezas)`);
  await listaYVolver(page, t, 'vehiculo', 'deshacer', 'rehacer', piezas, pasos, 0, t.tactil ? 'Abrir plano' : 'Colocar pieza');
  if (!t.tactil) await conTeclado(page, t, 'vehiculo', 'rehacer', piezas, final);
  else {
    await mantener(page, '[data-prueba="rehacer"]', true);
    const l = await lista(page);
    if (afirmar(l !== null, `${t.id} · taller: mantener pulsado ↷ también abre la lista`)) {
      await elegirPaso(page, pasos, true);
      afirmar((await piezas()) === final, `${t.id} · taller: tocar el último paso lo rehace todo (${await piezas()} piezas)`);
    }
  }
  // Un toque corto en ↶ sigue deshaciendo un paso (la lista no se lleva el clic).
  const antes = await piezas();
  if (t.tactil) await page.tap('[data-prueba="deshacer"] >> visible=true');
  else await page.click('[data-prueba="deshacer"] >> visible=true');
  await esperar(250);
  afirmar((await piezas()) < antes && (await lista(page)) === null, `${t.id} · taller: un toque corto en ↶ deshace (${antes} → ${await piezas()}) y no abre la lista`);
  await page.close();
}

async function entrarMundo(page, t, pestana) {
  const ir = (sel) => (t.tactil ? page.tap(sel) : page.click(sel));
  if ((await page.locator('[data-prueba="boton-via"] >> visible=true').count()) === 0) await ir('[data-prueba="primeros-mas"] >> visible=true');
  await ir('[data-prueba="boton-via"] >> visible=true');
  await esperar(400);
  if ((await page.locator(`[data-pestana-mundo="${pestana}"] >> visible=true`).count()) > 0) await ir(`[data-pestana-mundo="${pestana}"] >> visible=true`);
  await esperar(400);
}

async function via(ctx, t) {
  console.log(`Vía · ${t.id}`);
  const page = await abrir(ctx, '', `${t.id} vía`);
  await entrarMundo(page, t, 'via');
  const tramos = () => page.evaluate(() => window.__blocky.estado().via.via.tramos.length);
  const inicio = await tramos();
  await (t.tactil ? page.tap('[data-prueba="tramo-recto"] >> visible=true') : page.click('[data-prueba="tramo-recto"] >> visible=true'));
  await esperar(200);
  // El gancho toca como un dedo (apunta); «Colocar» de la hoja lo pone. El segundo va al extremo libre del primero.
  for (const p of [[0, 0, 0], [0, 0, 2]]) {
    await page.evaluate((q) => window.__blocky.via.tocarSuelo(q), p);
    await esperar(200);
    await (t.tactil ? page.tap('[data-prueba="via-colocar"] >> visible=true') : page.click('[data-prueba="via-colocar"] >> visible=true'));
    await esperar(200);
  }
  const pasos = (await tramos()) - inicio;
  afirmar(pasos === 2 && (await habilitado(page, 'via-deshacer')), `${t.id} · vía: 2 tramos puestos (${pasos})`);
  await listaYVolver(page, t, 'via', 'via-deshacer', 'via-rehacer', tramos, pasos, inicio, 'Colocar recto');
  if (!t.tactil) await conTeclado(page, t, 'via', 'via-rehacer', tramos, inicio + pasos);
  await page.close();
}

async function escenario(ctx, t) {
  console.log(`Escenario · ${t.id}`);
  const page = await abrir(ctx, '', `${t.id} escenario`);
  await entrarMundo(page, t, 'objetos');
  await page.waitForFunction(() => window.__blockyF12 && window.__blockyF12.abierto(), null, { timeout: 5000 }).catch(() => {});
  const elementos = () => page.evaluate(() => window.__blockyF12.modo().editor.elementos.length);
  const inicio = await elementos();
  await page.evaluate(() => {
    const m = window.__blockyF12.modo();
    m.editor.elegirHerramienta('caja');
    m.editor.colocar([0, 0, 3]);
    m.editor.colocar([2, 0, 3]);
    m.editor.elegirHerramienta('caja');
    m.refrescar();
  });
  await esperar(250);
  const pasos = (await elementos()) - inicio;
  afirmar(pasos === 2 && (await habilitado(page, 'esc-deshacer')), `${t.id} · escenario: 2 cajas puestas (${pasos})`);
  await listaYVolver(page, t, 'escenario', 'esc-deshacer', 'esc-rehacer', elementos, pasos, inicio, 'Colocar caja');
  if (!t.tactil) await conTeclado(page, t, 'escenario', 'esc-rehacer', elementos, inicio + pasos);
  await page.close();
}

(async () => {
  if (!fs.existsSync(path.join(DIST, 'index.html'))) {
    console.error('Falta dist/: corre antes «npx vite build».');
    process.exit(1);
  }
  const { preview } = await import('vite');
  const servidor = await preview({ root: RAIZ, logLevel: 'error', preview: { port: PUERTO, strictPort: true, host: '127.0.0.1' } });
  const navegador = await chromium.launch();
  try {
    for (const t of TAMANOS) {
      const ctx = await navegador.newContext({ viewport: { width: t.ancho, height: t.alto }, hasTouch: t.tactil, isMobile: false, deviceScaleFactor: 1 });
      for (const f of [taller, via, escenario]) {
        try {
          await f(ctx, t);
        } catch (e) {
          afirmar(false, `${t.id} · ${f.name}: ${e.message.split('\n')[0]}`);
        }
      }
      await ctx.close();
    }
  } finally {
    await navegador.close();
    await new Promise((r) => servidor.httpServer.close(r));
  }
  afirmar(errores.length === 0, `sin errores de consola ni de página${errores.length ? ': ' + errores.slice(0, 3).join(' | ') : ''}`);
  console.log(fallas.length ? `\n${fallas.length} fallas` : '\nTodo en verde');
  process.exit(fallas.length ? 1 : 0);
})();
