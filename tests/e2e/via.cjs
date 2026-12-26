// F8 (BL-T8-EDITOR-VIA) de punta a punta en Chromium (Playwright): el modo «Vía» en el juego real.
// 1280 × 800 con teclado y ratón: arma el óvalo del contrato tramo a tramo (F, Intro, R), un tramo suelto sale marcado con su cifra, quitar y deshacer,
// guardar, recargar y ver la misma vía, y «Probar en la vía». 390 × 844 con toque: el mismo óvalo con toques en el suelo y en la hoja.
// Después, los estados de `ModoVia.md` en los siete tamaños, con medidas (escena libre, zonas de toque, desborde, paneles que se cruzan). Capturas en tests/capturas/via/.
// Uso: npm run via   (levanta Vite en desarrollo)
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..');
const CAPTURAS = path.join(RAIZ, 'tests', 'capturas', 'via');
const PUERTO = 4211;
const BASE = `http://localhost:${PUERTO}/`;
const fallas = [];
const errores = [];
const medidas = [];
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

function afirmar(cond, msg) {
  if (!cond) {
    fallas.push(msg);
    console.log('  ✗ ' + msg);
  } else console.log('  ✓ ' + msg);
}

let contrato = null;

/** Pulsa «Vía/Mundo»: desde BL-VR-11 vive en «Más» de la barra superior, que se abre antes si el botón no está a la vista. */
async function entrarVia(page, tactil) {
  const ir = (sel) => (tactil ? page.tap(sel) : page.click(sel));
  if ((await page.locator('[data-prueba="boton-via"] >> visible=true').count()) === 0) await ir('[data-prueba="primeros-mas"] >> visible=true');
  await ir('[data-prueba="boton-via"] >> visible=true');
}

async function servir() {
  const { createServer } = await import('vite');
  const servidor = await createServer({ root: RAIZ, logLevel: 'error', server: { port: PUERTO, strictPort: true, host: '127.0.0.1' } });
  await servidor.listen();
  const ej = await servidor.ssrLoadModule('/src/contratos/ejemplos/rieles.ts');
  contrato = { ovalo: ej.OVALO_EJEMPLO, libre: ej.VIA_LIBRE_EJEMPLO };
  return servidor;
}

const estadoVia = (page) => page.evaluate(() => window.__blocky.estado().via);
const foto = (page, nombre) => page.screenshot({ path: path.join(CAPTURAS, `${nombre}.png`) });
const poses = (v) => v.tramos.map((t) => ({ forma: t.forma, p: t.posicion.map((x) => Math.round(x * 1000) / 1000 + 0), r: ((Math.round(t.rumboGrados) % 360) + 360) % 360 }));
const porPose = (a, b) => a.posicion[2] - b.posicion[2] || a.posicion[0] - b.posicion[0] || a.posicion[1] - b.posicion[1];
const mismasPoses = (a, b) => JSON.stringify(poses(a)) === JSON.stringify(poses(b));

async function abrir(page, consulta = '') {
  await page.goto(BASE + consulta);
  await page.waitForFunction(() => !!window.__blocky && !!window.__blocky.via, null, { timeout: 30000 });
  await page.evaluate(() => window.__blocky.via.cargada());
  await esperar(300);
}

/** Un punto del suelo del mundo en la pantalla, y si ahí está el lienzo (no un panel). */
async function enPantalla(page, p) {
  return page.evaluate((q) => {
    const s = window.__blocky.via.aPantalla(q);
    const el = document.elementFromPoint(s.x, s.y);
    return { ...s, libre: !!el && el.id === 'bl-lienzo' };
  }, p);
}

// ——— Laptop: teclado y ratón ———
async function laptop(browser) {
  console.log('— laptop 1280 × 800 · teclado y ratón —');
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errores.push(`laptop: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && errores.push(`laptop: ${m.text()}`));
  await abrir(page);
  await page.focus('#bl-lienzo');
  await page.keyboard.press('KeyV');
  await page.waitForSelector('body[data-modo="via"][data-state="vacio"]', { timeout: 5000 });
  afirmar(await page.isVisible('.bl-modo--via'), 'V abre el modo «Vía»: placa «Vía» en la barra, estado vacío (V1)');
  afirmar((await page.textContent('[data-prueba="hoja-via"]')).includes('Arma la vía de tu tren'), 'la hoja vacía dice «Arma la vía de tu tren»');
  afirmar(await page.isHidden('[data-prueba="probar"]'), 'el «Probar ▶» del taller se esconde; va «Probar en la vía»');
  await foto(page, 'laptop-v1-vacio');

  // El óvalo con el teclado: F cambia la forma, Intro coloca; los −/+ de la hoja dan el desnivel que baja.
  const tecla = async (t, n = 1) => {
    for (let i = 0; i < n; i++) {
      await page.keyboard.press(t);
      await esperar(60);
    }
  };
  await tecla('KeyF', 3); // pendiente
  await page.waitForSelector('.bl-hoja[data-tramo="pendiente"]');
  await tecla('Enter');
  await tecla('KeyF', 2); // recto (F cicla recto → curva → pendiente → trazo)
  await tecla('Enter');
  await tecla('KeyF'); // curva
  await page.waitForSelector('.bl-hoja[data-tramo="curva"]');
  await foto(page, 'laptop-v2-colocando-curva');
  afirmar(await page.isVisible('[data-prueba="chip-encaja"]'), 'colocando (V2): chip «Encaja ✓» junto al fantasma');
  await tecla('Enter', 2);
  await tecla('KeyF', 3); // recto
  await tecla('Enter');
  await tecla('KeyF', 2); // pendiente
  for (let i = 0; i < 3; i++) await page.click('[data-via="desnivel-menos"]');
  await tecla('Enter');
  await tecla('KeyF', 3); // curva
  await tecla('Enter', 2);
  await page.click('[data-prueba="tramo-curva"]'); // soltar la herramienta
  await esperar(200);
  let v = await estadoVia(page);
  afirmar(v.via.tramos.length === 8 && mismasPoses(v.via, contrato.ovalo), `el óvalo armado con el teclado es el del contrato (${v.via.tramos.length} tramos)`);
  afirmar(v.cerrada && v.fallos.length === 0 && (await page.$('body[data-state="cerrada"]')) !== null, 'la vía queda cerrada y sin fallos (V6)');
  afirmar((await page.textContent('[data-prueba="resumen-via"]')).includes('cerrada ✓'), 'los stats dicen «… · cerrada ✓»');
  await foto(page, 'laptop-v6-cerrada');

  // Un tramo suelto: lejos de los extremos, sale marcado con su cifra.
  await page.click('[data-prueba="tramo-recto"]');
  const lejos = await enPantalla(page, [4, 0, 3]);
  await page.mouse.move(lejos.x, lejos.y);
  await esperar(250);
  afirmar(await page.isVisible('.bl-hoja--aviso'), 'apuntar lejos de la vía: hoja con aviso (V3)');
  const chip = await page.textContent('[data-prueba="chip-no-guia"]');
  afirmar(/^No conecta · [\d,]+ m$/.test(chip.trim()), `el chip dice el motivo y la cifra: «${chip.trim()}»`);
  await foto(page, 'laptop-v3-no-conecta');
  await page.mouse.click(lejos.x, lejos.y);
  await esperar(250);
  v = await estadoVia(page);
  const suelto = v.via.tramos[v.via.tramos.length - 1];
  const falla = v.fallos.find((f) => f.tramo === suelto.id);
  afirmar(v.via.tramos.length === 9 && falla && falla.tipo === 'no-conecta' && falla.cifra && falla.cifra.unidad === 'm', 'colocado igual: queda marcado «no conecta» con su cifra en m (criterio 9)');
  await page.keyboard.press('Control+KeyZ');
  await esperar(150);
  afirmar((await estadoVia(page)).via.tramos.length === 8, 'Ctrl+Z lo quita');

  // Quitar con el ratón: el tramo bajo el cursor se marca; el clic lo quita; Ctrl+Z lo devuelve.
  await page.click('[data-prueba="via-quitar"]');
  const b = await enPantalla(page, [0, 0.5, 5]);
  await page.mouse.move(b.x, b.y);
  await esperar(250);
  afirmar((await page.textContent('[data-prueba="hoja-via-titulo"]')).includes('abierta en 2 extremos'), 'quitar (V8): «Quitar Recto · la vía queda abierta en 2 extremos»');
  await foto(page, 'laptop-v8-quitar');
  await page.mouse.click(b.x, b.y);
  await esperar(200);
  afirmar((await estadoVia(page)).via.tramos.length === 7, 'el clic lo quita');
  await page.keyboard.press('Control+KeyZ');
  await esperar(200);
  v = await estadoVia(page);
  afirmar(v.via.tramos.length === 8 && v.cerrada, 'Ctrl+Z lo devuelve y la vía vuelve a cerrarse');
  await page.keyboard.press('Control+KeyY');
  await esperar(200);
  afirmar((await estadoVia(page)).via.tramos.length === 7, 'Ctrl+Y lo vuelve a quitar: la vía queda abierta');
  await page.click('[data-prueba="via-quitar"]');

  // Un tramo suelto en la vía abierta: aviso con «Encajar»; Encajar lo lleva al extremo libre y la vía se vuelve a cerrar.
  await page.click('[data-prueba="tramo-recto"]');
  const cerca = await enPantalla(page, [3, 0, 4]);
  await page.mouse.move(cerca.x, cerca.y);
  await esperar(250);
  afirmar(await page.isVisible('.bl-hoja--aviso') && (await page.isVisible('[data-prueba="via-encajar"]')), 'vía abierta y tramo suelto: la hoja con aviso suma «Encajar» (V3)');
  afirmar((await page.textContent('[data-prueba="via-aviso"]')).includes('del extremo libre'), `la línea de aviso dice cuánto falta: «${(await page.textContent('[data-prueba="via-aviso"]')).trim()}»`);
  await foto(page, 'laptop-v3-encajar');
  await page.click('[data-prueba="via-encajar"]');
  await esperar(200);
  afirmar(await page.isVisible('[data-prueba="chip-encaja"]'), 'Encajar: el fantasma encaja en el extremo libre («Encaja ✓»)');
  await page.keyboard.press('Enter');
  await esperar(200);
  v = await estadoVia(page);
  afirmar(v.via.tramos.length === 8 && v.cerrada && mismasPoses({ tramos: [...v.via.tramos].sort(porPose) }, { tramos: [...contrato.ovalo.tramos].sort(porPose) }), 'Intro lo coloca y la vía vuelve a ser el óvalo, cerrada');
  await page.click('[data-prueba="tramo-recto"]');

  // Guardar, recargar y ver la misma vía.
  await page.evaluate(() => window.__blocky.via.guardarYa());
  await page.reload();
  await page.waitForFunction(() => !!window.__blocky && !!window.__blocky.via, null, { timeout: 30000 });
  await page.evaluate(() => window.__blocky.via.cargada());
  await esperar(300);
  v = await estadoVia(page);
  afirmar(mismasPoses({ tramos: [...v.via.tramos].sort(porPose) }, { tramos: [...contrato.ovalo.tramos].sort(porPose) }) && v.cerrada, 'recargar la página da la misma vía (guardada en su base aparte)');
  const bases = await page.evaluate(async () => (await indexedDB.databases()).map((d) => d.name));
  afirmar(bases.includes('blocky-vias'), `la vía está en su propia base IndexedDB (${bases.join(', ')})`);

  // «Probar en la vía» con un carro de ejemplo (la prueba pide un vehículo): arranca con la vía en el escenario; V vuelve al modo «Vía».
  await page.goto(BASE + '?ejemplo=capas-carro&calculo=real');
  await page.waitForFunction(() => !!window.__blocky && !!window.__blocky.via, null, { timeout: 30000 });
  await page.evaluate(() => window.__blocky.via.cargada());
  afirmar((await estadoVia(page)).via.tramos.length === 8, 'la vía guardada también está con otro vehículo en el taller');
  await page.focus('#bl-lienzo');
  await page.keyboard.press('KeyV');
  await page.waitForSelector('body[data-modo="via"]');
  await page.click('[data-prueba="via-probar"]');
  await page.waitForFunction(() => window.__blocky.estado().modo === 'manejo', null, { timeout: 10000 });
  afirmar(true, '«Probar en la vía» arranca la prueba');
  await esperar(500);
  await foto(page, 'laptop-prueba-con-via');
  await page.click('[data-prueba="primeros-mas"]');
  afirmar(await page.isVisible('[data-prueba="menu-mas"] [data-prueba="boton-via"]'), 'en la prueba, «Más» tiene el botón Vía (D-179)');
  await page.keyboard.press('Escape');
  await page.focus('#bl-lienzo');
  await page.keyboard.press('KeyV');
  await page.waitForFunction(() => window.__blocky.estado().modo === 'via', null, { timeout: 5000 });
  afirmar(true, 'V desde la prueba vuelve al modo «Vía»');
  await page.click('[data-prueba="subir-nivel"]');
  await page.waitForFunction(() => window.__blocky.estado().modo === 'taller');
  afirmar(await page.isVisible('[data-prueba="probar"]') && (await page.$('body[data-modo]')) === null, '«◀ Taller» vuelve al taller con su barra de siempre');
  const tri = await page.evaluate(() => window.__blocky.via.triangulos());
  afirmar(tri > 0, `la vía sigue dibujada en el taller y en la prueba (${tri} triángulos)`);
  await ctx.close();
}

// ——— Trazo libre (F8 tanda 4, BL-T8-TRAZO): dibujar con puntos, mover, marcar, vía mixta ———
/** Los 5 puntos de la vía libre del ejemplo del contrato, a nivel del suelo (la altura se sube con la hoja: +0,25 m al 3 y otro +0,25 m al 4). */
const TOQUES_LIBRE = [
  [20, 0, 0],
  [20, 0, 5],
  [22, 0, 10],
  [22, 0, 15],
  [20, 0, 20],
];

/** La cámara del taller mirando desde arriba a `centro`, a `alto` m (para que se vean todos los puntos). */
async function mirarDesdeArriba(page, centro, alto) {
  await page.evaluate(
    ([c, h]) => {
      const e = window.__blocky.escena;
      e.orbita.target.set(c[0], c[1], c[2]);
      e.camaraTaller.position.set(c[0], h, c[2] - h * 0.25);
      e.orbita.update();
    },
    [centro, alto],
  );
  await esperar(400);
}

/** Toca o hace clic en un punto del suelo; si cae bajo un panel, va por el gancho de pruebas (el mismo `ModoVia.tocar`). Devuelve si fue un toque real. */
async function tocarEn(page, p, tactil) {
  const s = await enPantalla(page, p);
  if (s.libre) {
    if (tactil) await page.touchscreen.tap(s.x, s.y);
    else await page.mouse.click(s.x, s.y);
  } else await page.evaluate((q) => window.__blocky.via.tocarSuelo(q), p);
  await esperar(150);
  return s.libre;
}

/** Arrastra de un punto del mundo a otro: con el ratón, o con un dedo (eventos táctiles de Chromium por CDP). */
async function arrastrar(page, desde, hasta, tactil) {
  const a = await enPantalla(page, desde);
  const b = await enPantalla(page, hasta);
  if (!a.libre || !b.libre) return false;
  const pasos = 12;
  if (!tactil) {
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    for (let i = 1; i <= pasos; i++) await page.mouse.move(a.x + ((b.x - a.x) * i) / pasos, a.y + ((b.y - a.y) * i) / pasos);
    await page.mouse.up();
  } else {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: a.x, y: a.y, id: 3 }] });
    for (let i = 1; i <= pasos; i++) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: a.x + ((b.x - a.x) * i) / pasos, y: a.y + ((b.y - a.y) * i) / pasos, id: 3 }] });
      await esperar(16);
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  }
  await esperar(250);
  return true;
}

const formaYPose = (t) => JSON.stringify({ forma: t.forma, p: t.posicion.map((x) => Math.round(x * 1e6) / 1e6 + 0), r: Math.round(t.rumboGrados) });

/** Dibuja la vía libre del ejemplo: cinco toques o clics y «Altura +» en los puntos 3 y 4. Devuelve cuántos fueron toques reales en el lienzo. */
async function dibujarLibre(page, tactil) {
  const pulsar = (sel) => (tactil ? page.tap(sel) : page.click(sel));
  let reales = 0;
  for (let i = 0; i < TOQUES_LIBRE.length; i++) {
    if (await tocarEn(page, TOQUES_LIBRE[i], tactil)) reales++;
    if (i === 2 || i === 3) {
      await pulsar('[data-prueba="via-punto-altura-mas"]');
      await esperar(120);
    }
  }
  return reales;
}

async function trazo(browser, tactil) {
  const n = tactil ? 'teléfono' : 'laptop';
  console.log(`— trazo libre · ${n} —`);
  const ctx = await browser.newContext(tactil ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true } : { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errores.push(`trazo ${n}: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && errores.push(`trazo ${n}: ${m.text()}`));
  const pulsar = (sel) => (tactil ? page.tap(sel) : page.click(sel));
  await abrir(page);
  await entrarVia(page, tactil);
  await page.waitForSelector('body[data-modo="via"][data-state="vacio"]');
  await pulsar('[data-prueba="tramo-trazo"]');
  await page.waitForSelector('body[data-state="trazo"] .bl-hoja--via[data-herramienta="trazo"]');
  afirmar((await page.textContent('[data-prueba="hoja-via-titulo"]')).includes('Trazo libre · 0 puntos'), `${n}: «Trazo» abre la hoja «Trazo libre · 0 puntos»`);
  await mirarDesdeArriba(page, tactil ? [21, 0, 8] : [15, 0, 10], tactil ? 34 : 26);
  const reales = await dibujarLibre(page, tactil);
  let v = await estadoVia(page);
  afirmar(v.via.tramos.length === 1 && formaYPose(v.via.tramos[0]) === formaYPose(contrato.libre.tramos[0]) && v.fallos.length === 0, `${n}: los 5 puntos dibujados ${tactil ? 'con el dedo' : 'con el ratón'} son la vía libre del ejemplo, sin fallos (${reales} de 5 en el lienzo)`);
  afirmar(reales >= 4, `${n}: al menos 4 de los 5 puntos se tocaron de verdad en el lienzo (${reales})`);
  afirmar((await page.textContent('[data-prueba="hoja-via-titulo"]')).includes('Trazo libre · 5 puntos'), `${n}: la hoja dice «Trazo libre · 5 puntos» (V4)`);
  const puntos = await page.$$eval('[data-prueba="via-punto"]', (es) => es.map((e) => ({ n: e.dataset.numero, elegido: e.dataset.elegido === 'si' })));
  afirmar(puntos.length === 5 && puntos[4].elegido, `${n}: cinco discos numerados en la escena, el 5 elegido (con anillo)`);
  const cifras = await page.textContent('[data-prueba="via-trazo-cifras"]');
  afirmar(['Vía', 'Puntos', 'Radio mín.', 'Pendiente máx.', ' m', '%'].every((t) => cifras.includes(t)), `${n}: la hoja tiene Vía, Puntos, Radio mín. y Pendiente máx. con su unidad`);
  await foto(page, `trazo-${tactil ? 'telefono' : 'laptop'}-v4`);

  // Mover el punto 3 hasta cerrar la curva: el trazo queda marcado con su cifra y la hoja dice qué punto mover (V5).
  const movio = await arrastrar(page, [22, 0.25, 10], [26, 0, 10], tactil);
  if (!movio) {
    // Bajo un panel: el mismo cambio con los pasos de la hoja (punto 3 elegido con [ ]).
    afirmar(false, `${n}: el punto 3 o su destino quedan bajo un panel; no se pudo arrastrar`);
  }
  v = await estadoVia(page);
  const p3 = v.via.tramos[0].forma.puntos[2];
  afirmar(Math.abs(p3[0] + 20 - 26) < 1e-6 && p3[1] === 0.25, `${n}: arrastrar ${tactil ? 'con el dedo' : 'con el ratón'} mueve el punto 3 a x = 26 m (conserva su altura de 0,25 m)`);
  afirmar(v.fallos.some((f) => f.tipo === 'curva-cerrada') && v.estado === 'aviso', `${n}: la curva cerrada marca el trazo «curva muy cerrada» con su cifra (${v.fallos.map((f) => f.motivo).join('; ')})`);
  afirmar(await page.isVisible('.bl-hoja--aviso[data-herramienta="trazo"]'), `${n}: hoja con borde de aviso (V5)`);
  const aviso = (await page.textContent('[data-prueba="via-aviso"]')).trim();
  afirmar(/El trazo no guía/.test(aviso) && /entre los puntos \d y \d/.test(aviso) && /separa el punto 3/.test(aviso), `${n}: la hoja dice entre qué puntos y qué punto mover: «${aviso}»`);
  const chip = (await page.textContent('[data-prueba="chip-no-guia"]')).trim();
  afirmar(/^Curva muy cerrada · radio [\d,]+ m$/.test(chip), `${n}: el segmento marcado lleva su chip con la cifra: «${chip}»`);
  afirmar(await page.$eval('[data-prueba="via-trazo-cifras"]', (e) => !!e.querySelector('.bl-peor')), `${n}: Radio mín. en rojo (empeora)`);
  await foto(page, `trazo-${tactil ? 'telefono' : 'laptop'}-v5`);
  // Deshacer devuelve el punto en un solo paso.
  await pulsar('[data-prueba="via-deshacer"]');
  await esperar(200);
  v = await estadoVia(page);
  afirmar(formaYPose(v.via.tramos[0]) === formaYPose(contrato.libre.tramos[0]) && v.fallos.length === 0, `${n}: ↶ Deshacer devuelve el punto 3 en un solo paso`);
  // Quitar punto (con el 5 elegido) y la tecla Supr en la laptop.
  await pulsar('[data-prueba="via-punto-quitar"]');
  await esperar(150);
  v = await estadoVia(page);
  afirmar(v.via.tramos[0].forma.puntos.length === 4, `${n}: «Quitar punto» quita el elegido`);
  if (!tactil) {
    await page.focus('#bl-lienzo');
    await page.keyboard.press('KeyN');
    await esperar(150);
    afirmar((await estadoVia(page)).via.tramos[0].forma.puntos.length === 5, 'laptop: N suma un punto');
    await page.keyboard.press('Delete');
    await esperar(150);
    afirmar((await estadoVia(page)).via.tramos[0].forma.puntos.length === 4, 'laptop: Supr lo quita');
  }
  await ctx.close();
}

/** Vía mixta: un recto fijo y un trazo que sale de su extremo; se guarda, se recarga igual y la locomotora la recorre de un tramo al otro. */
async function viaMixta(browser) {
  console.log('— vía mixta (tramos fijos + trazo) · laptop —');
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errores.push(`mixta: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && errores.push(`mixta: ${m.text()}`));
  await abrir(page, '?ejemplo=locomotora');
  await page.focus('#bl-lienzo');
  await page.keyboard.press('KeyV');
  await page.waitForSelector('body[data-modo="via"]');
  // Un recto de 4 m con el teclado (F elige Recto, el + de la hoja lo alarga, Intro lo pone en el origen hacia +Z).
  await page.keyboard.press('KeyF');
  await esperar(100);
  for (let i = 0; i < 4; i++) await page.click('[data-via="largo-mas"]');
  await page.focus('#bl-lienzo');
  await page.keyboard.press('Enter');
  await esperar(150);
  await page.click('[data-prueba="tramo-trazo"]');
  await mirarDesdeArriba(page, [2, 0, 14], 30);
  // Con «Trazo»: un clic cerca del extremo libre del recto lo une; después dos puntos más.
  for (const p of [[0.3, 0, 4.3], [2, 0, 14], [4, 0, 24]]) await tocarEn(page, p, false);
  await page.click('[data-prueba="via-trazo-listo"]');
  await esperar(150);
  let v = await estadoVia(page);
  const fijo = v.via.tramos.find((t) => t.forma.tipo === 'recto');
  const libre = v.via.tramos.find((t) => t.forma.tipo === 'libre');
  afirmar(v.via.tramos.length === 2 && fijo && libre && v.fallos.length === 0 && v.libres === 2, `vía mixta: un recto y un trazo unidos por su extremo, sin fallos y con 2 finales (${v.via.tramos.length} tramos, ${v.libres} extremos libres)`);
  afirmar(libre && libre.posicion.join() === '0,0,4' && libre.rumboGrados === 0, 'el trazo empieza justo en el extremo del recto, con su rumbo');
  await foto(page, 'trazo-mixta');
  const antes = JSON.stringify(v.via);
  await page.evaluate(() => window.__blocky.via.guardarYa());
  await page.reload();
  await page.waitForFunction(() => !!window.__blocky && !!window.__blocky.via, null, { timeout: 30000 });
  await page.evaluate(() => window.__blocky.via.cargada());
  await esperar(300);
  v = await estadoVia(page);
  afirmar(JSON.stringify(v.via) === antes, 'recargar la página da la misma vía mixta, ida y vuelta igual');
  // La locomotora la recorre: «Probar en la vía», W, hasta que sus ruedas pasan al trazo.
  await page.focus('#bl-lienzo');
  await page.keyboard.press('KeyV');
  await page.waitForSelector('body[data-modo="via"]');
  await page.click('[data-prueba="via-probar"]');
  await page.waitForFunction(() => window.__blocky.estado().modo === 'manejo', null, { timeout: 10000 });
  await esperar(400);
  await page.focus('#bl-lienzo');
  await page.keyboard.down('KeyW');
  const vistos = new Set();
  let enVia = 0;
  let total = 0;
  const t0 = Date.now();
  while (Date.now() - t0 < 25000 && !vistos.has(libre.id)) {
    const r = await page.evaluate(() => window.__blocky.estado().telemetria?.ruedasTren ?? []);
    for (const g of r) {
      if (g.tramo) vistos.add(g.tramo);
      total++;
      if (g.enVia) enVia++;
    }
    await esperar(200);
  }
  // Que siga un poco más por el trazo y mirar que va guiado.
  await esperar(1500);
  const r = await page.evaluate(() => window.__blocky.estado().telemetria?.ruedasTren ?? []);
  await page.keyboard.up('KeyW');
  await foto(page, 'trazo-mixta-tren');
  afirmar(vistos.has(fijo.id) && vistos.has(libre.id), `la locomotora pasa del recto al trazo (tramos vistos: ${[...vistos].join(', ')})`);
  afirmar(r.length > 0 && r.every((g) => g.enVia || g.motivo === 'fin-de-via'), `sobre el trazo sus ruedas siguen guiadas (${r.map((g) => `${g.tramo}:${g.enVia ? 'en vía' : g.motivo}`).join(', ')})`);
  await ctx.close();
}

// ——— Teléfono: toque ———
async function telefono(browser) {
  console.log('— teléfono 390 × 844 · toque —');
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errores.push(`teléfono: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && errores.push(`teléfono: ${m.text()}`));
  await abrir(page);
  await entrarVia(page, true);
  await page.waitForSelector('body[data-modo="via"][data-state="vacio"]');
  afirmar(await page.isVisible('.bl-modo--via'), 'el botón Vía abre el modo; la placa «Vía» se ve también en el teléfono');
  await foto(page, 'telefono-v1-vacio');

  const elegir = async (t) => {
    const ya = await page.evaluate(() => window.__blocky.estado().via.herramienta);
    if (ya !== t) await page.tap(`[data-prueba="tramo-${t}"]`);
  };
  let tocados = 0;
  let porGancho = 0;
  /** Toca el suelo donde está el extremo libre (o el origen con la vía vacía) y luego «Colocar» en la hoja. */
  const tocarYColocar = async () => {
    const v = await estadoVia(page);
    let objetivo = [0, 0, 0];
    if (v.via.tramos.length) {
      const ext = await page.evaluate(() => window.__blocky.via.extremosEnPantalla());
      const ultimo = v.via.tramos[v.via.tramos.length - 1].id;
      const e = ext.find((x) => x.tramo === ultimo && x.lado === 'fin') || ext[0];
      const s = await page.evaluate((q) => {
        const el = document.elementFromPoint(q.x, q.y);
        return { libre: !!el && el.id === 'bl-lienzo' };
      }, e);
      if (s.libre) {
        await page.touchscreen.tap(e.x, e.y);
        tocados++;
      } else {
        // El extremo cae bajo un panel: el toque va por el gancho de pruebas (el mismo camino que un dedo en el suelo, `ModoVia.tocar`).
        await page.evaluate((q) => window.__blocky.via.tocarSuelo(q), e.posicion);
        porGancho++;
      }
    } else {
      const s = await enPantalla(page, objetivo);
      if (s.libre) {
        await page.touchscreen.tap(s.x, s.y);
        tocados++;
      } else {
        await page.evaluate((q) => window.__blocky.via.tocarSuelo(q), objetivo);
        porGancho++;
      }
    }
    await esperar(150);
    await page.tap('[data-prueba="via-colocar"]');
    await esperar(150);
  };
  await elegir('pendiente');
  await tocarYColocar();
  await elegir('recto');
  await tocarYColocar();
  await elegir('curva');
  await foto(page, 'telefono-v2-colocando');
  await tocarYColocar();
  await tocarYColocar();
  await elegir('recto');
  await tocarYColocar();
  await elegir('pendiente');
  for (let i = 0; i < 3; i++) await page.tap('[data-via="desnivel-menos"]');
  await tocarYColocar();
  await elegir('curva');
  await tocarYColocar();
  await tocarYColocar();
  await page.tap('[data-prueba="tramo-curva"]');
  await esperar(200);
  const v = await estadoVia(page);
  afirmar(v.via.tramos.length === 8 && mismasPoses(v.via, contrato.ovalo) && v.cerrada, `el óvalo armado con toques es el del contrato y queda cerrado (${tocados} toques en el suelo, ${porGancho} por el gancho porque el extremo quedaba bajo un panel)`);
  await foto(page, 'telefono-v6-cerrada');

  // Quitar con toque: el primer toque marca, el segundo quita; deshacer lo devuelve.
  await page.tap('[data-prueba="via-quitar"]');
  await page.evaluate(() => window.__blocky.via.tocarSuelo([0, 0.5, 5]));
  await esperar(150);
  afirmar((await estadoVia(page)).via.tramos.length === 8 && (await page.isVisible('[data-prueba="via-quitar-confirmar"]')), 'con el dedo, el primer toque solo marca el tramo (V8)');
  await foto(page, 'telefono-v8-quitar');
  await page.tap('[data-prueba="via-quitar-confirmar"]');
  await esperar(150);
  afirmar((await estadoVia(page)).via.tramos.length === 7, '«Quitar» en la hoja lo quita');
  await page.tap('[data-prueba="via-deshacer"]');
  await esperar(150);
  afirmar((await estadoVia(page)).cerrada, '↶ Deshacer lo devuelve');
  await ctx.close();
}

// ——— Siete tamaños: estados y medidas ———
const TAMANOS = [
  { n: 'iphone-v', w: 390, h: 844, t: true },
  { n: 'iphone-grande-v', w: 430, h: 932, t: true },
  { n: 'iphone-h', w: 844, h: 390, t: true },
  { n: 'iphone-grande-h', w: 932, h: 430, t: true },
  { n: 'ipad-v', w: 810, h: 1080, t: true },
  { n: 'ipad-h', w: 1080, h: 810, t: true },
  { n: 'laptop', w: 1280, h: 800, t: false },
];

async function medir(page) {
  return page.evaluate(() => {
    const visibles = (sel) => [...document.querySelectorAll(sel)].filter((e) => e.offsetParent !== null || getComputedStyle(e).position === 'fixed').map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0 && r.height > 0);
    const tactil = document.body.dataset.tactil === 'si';
    const botones = [...document.querySelectorAll('.bl-paleta--via button, .bl-hoja--via button, .bl-barra button, .bl-stats--via button')].filter((e) => e.offsetParent !== null);
    const chicos = tactil ? botones.filter((b) => {
      const r = b.getBoundingClientRect();
      return r.width < 43.5 || r.height < 43.5;
    }).map((b) => `${b.dataset.prueba || b.dataset.via || b.textContent.trim()} ${Math.round(b.getBoundingClientRect().width)}×${Math.round(b.getBoundingClientRect().height)}`) : [];
    // La barra de la clase A es una franja sin fondo (la columna de cámara del taller ya vive bajo ella): cuentan sus botones y placas, no la franja.
    const nombres = ['.bl-barra > :not(.bl-separador)', '.bl-paleta--via', '.bl-hoja--via', '.bl-stats--via', '.bl-camara-taller__columna'];
    const paneles = nombres.flatMap((n) => visibles(n).map((r) => Object.assign(r, { n })));
    const cruces = [];
    for (let i = 0; i < paneles.length; i++)
      for (let j = i + 1; j < paneles.length; j++) {
        const a = paneles[i];
        const b = paneles[j];
        const x = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (x > 1 && y > 1) cruces.push(`${a.n} × ${b.n}`);
      }
    // Escena libre en vertical: lo que queda entre la barra y lo más alto de la paleta y la hoja.
    const barra = document.querySelector('.bl-barra').getBoundingClientRect();
    const abajo = visibles('.bl-paleta--via, .bl-hoja--via, .bl-stats--via').reduce((m, r) => Math.min(m, r.top), innerHeight);
    return {
      clase: document.body.dataset.clase,
      escenaLibrePct: Math.round(((abajo - barra.bottom) / innerHeight) * 1000) / 10,
      chicos,
      cruces,
      desborde: document.documentElement.scrollWidth > innerWidth + 1,
    };
  });
}

async function tamanos(browser) {
  console.log('— siete tamaños —');
  for (const t of TAMANOS) {
    const ctx = await browser.newContext({ viewport: { width: t.w, height: t.h }, deviceScaleFactor: 1, hasTouch: t.t, isMobile: t.t });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errores.push(`${t.n}: ${e.message}`));
    page.on('console', (m) => m.type() === 'error' && errores.push(`${t.n}: ${m.text()}`));
    const estados = {};
    // V1: sin vía guardada (contexto nuevo), el modo abre vacío.
    await abrir(page);
    await entrarVia(page, false);
    await page.waitForSelector('body[data-modo="via"][data-state="vacio"]');
    await esperar(300);
    await foto(page, `${t.n}-v1-vacio`);
    estados.vacio = await medir(page);
    await abrir(page, '?via=ovalo');
    await entrarVia(page, false);
    await page.waitForSelector('body[data-modo="via"][data-state="cerrada"]');
    await esperar(400);
    const tocar = (p) => page.evaluate((q) => window.__blocky.via.tocarSuelo(q), p);
    await foto(page, `${t.n}-v6-cerrada`);
    estados.cerrada = await medir(page);
    // V8: Quitar marca el recto «b»; con «Quitar» en la hoja sale y la vía queda abierta.
    await page.click('[data-prueba="via-quitar"]');
    await tocar([0, 0.5, 5]);
    await esperar(250);
    await foto(page, `${t.n}-v8-quitar`);
    estados.quitar = await medir(page);
    await page.click('[data-prueba="via-quitar-confirmar"]');
    // V2: la curva apuntada al extremo libre que dejó «b».
    await page.click('[data-prueba="tramo-curva"]');
    await tocar([0, 0.5, 4]);
    await esperar(250);
    afirmar(await page.isVisible('[data-prueba="chip-encaja"]'), `${t.n}: V2 con «Encaja ✓»`);
    await foto(page, `${t.n}-v2-colocando`);
    estados.colocando = await medir(page);
    // V3: un recto suelto dentro del óvalo: aviso con su cifra y «Encajar».
    await page.click('[data-prueba="tramo-recto"]');
    await tocar([3, 0, 4]);
    await esperar(250);
    afirmar((await page.isVisible('.bl-hoja--aviso')) && (await page.isVisible('[data-prueba="via-encajar"]')), `${t.n}: V3 con aviso y «Encajar»`);
    await foto(page, `${t.n}-v3-no-conecta`);
    estados.aviso = await medir(page);
    // V4 y V5 (F8 tanda 4), en un contexto nuevo (vía vacía): un trazo suelto en una vía con otros tramos sale «no conecta», que no es el estado de la lámina.
    const ctx2 = await browser.newContext({ viewport: { width: t.w, height: t.h }, deviceScaleFactor: 1, hasTouch: t.t, isMobile: t.t });
    const p2 = await ctx2.newPage();
    p2.on('pageerror', (e) => errores.push(`${t.n} trazo: ${e.message}`));
    p2.on('console', (m) => m.type() === 'error' && errores.push(`${t.n} trazo: ${m.text()}`));
    await abrir(p2);
    await entrarVia(p2, false);
    await p2.waitForSelector('body[data-modo="via"]');
    await p2.click('[data-prueba="tramo-trazo"]');
    for (let i = 0; i < TOQUES_LIBRE.length; i++) {
      await p2.evaluate((q) => window.__blocky.via.tocarSuelo(q), TOQUES_LIBRE[i]);
      if (i === 2 || i === 3) await p2.click('[data-prueba="via-punto-altura-mas"]');
    }
    await p2.focus('#bl-lienzo');
    await p2.keyboard.press('Home');
    await esperar(500);
    afirmar((await p2.$('body[data-state="trazo"] .bl-hoja--via[data-herramienta="trazo"]')) !== null && (await p2.textContent('[data-prueba="hoja-via-titulo"]')).includes('5 puntos'), `${t.n}: V4 «Trazo libre · 5 puntos»`);
    await foto(p2, `${t.n}-v4-trazo`);
    estados.trazo = await medir(p2);
    // V5: [ dos veces elige el punto 3; «Lado +» ocho veces lo lleva 4 m afuera y cierra la curva.
    await p2.keyboard.press('BracketLeft');
    await p2.keyboard.press('BracketLeft');
    await esperar(100);
    for (let i = 0; i < 8; i++) await p2.click('[data-prueba="via-punto-lado-mas"]');
    await esperar(300);
    afirmar((await p2.$('.bl-hoja--aviso[data-herramienta="trazo"]')) !== null && (await p2.isVisible('[data-prueba="chip-no-guia"]')), `${t.n}: V5 trazo marcado, con aviso y chip`);
    await foto(p2, `${t.n}-v5-trazo-aviso`);
    estados.trazoAviso = await medir(p2);
    await ctx2.close();
    for (const [e, m] of Object.entries(estados)) {
      medidas.push({ tamano: t.n, estado: e, ...m });
      afirmar(!m.desborde, `${t.n} ${e}: sin desborde horizontal`);
      afirmar(m.chicos.length === 0, `${t.n} ${e}: zonas de toque ≥ 44 px${m.chicos.length ? ` (chicas: ${m.chicos.join(', ')})` : ''}`);
      afirmar(m.cruces.length === 0, `${t.n} ${e}: paneles sin cruzarse${m.cruces.length ? ` (${m.cruces.join(', ')})` : ''}`);
      if (m.clase === 'CV') afirmar(m.escenaLibrePct >= 55, `${t.n} ${e}: escena libre ${m.escenaLibrePct} % (≥ 55 %)`);
    }
    await ctx.close();
  }
}

// ——— F10 (BL-T10-VIA, criterio 6): solo el hueco sin guía sale discontinuo ———
/** El trazo del ejemplo con el punto 3 movido hasta cerrar la curva: la capa discontinua (`via-noGuia`) cae solo en el hueco que no guía y los rieles continuos cubren el resto. */
async function huecoDiscontinuo(browser) {
  console.log('— F10 · solo el hueco sin guía, discontinuo —');
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errores.push(`hueco: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && errores.push(`hueco: ${m.text()}`));
  await abrir(page);
  await entrarVia(page, false);
  await page.waitForSelector('body[data-modo="via"][data-state="vacio"]');
  await page.click('[data-prueba="tramo-trazo"]');
  await page.waitForSelector('body[data-state="trazo"] .bl-hoja--via[data-herramienta="trazo"]');
  await mirarDesdeArriba(page, [15, 0, 10], 26);
  await dibujarLibre(page, false);
  await arrastrar(page, [22, 0.25, 10], [26, 0, 10], false);
  await esperar(200);
  const r = await page.evaluate(async () => {
    const { prepararVia, muestrearTramo } = await import('/src/contratos/rieles.ts');
    const via = window.__blocky.estado().via.via;
    const prep = prepararVia(via);
    const t = via.tramos[0];
    const rangos = prep.rangosGuia?.get(t.id) ?? null;
    const grupo = window.__blocky.escena.scene.getObjectByName('via');
    const capa = (n) => grupo?.getObjectByName(`via-${n}`);
    const pos = (n) => Array.from(capa(n)?.geometry.getAttribute('position').array ?? []);
    const noGuia = pos('noGuia');
    const rieles = pos('rieles');
    // Distancia de cada vértice discontinuo a lo largo del tramo: la muestra más cercana (cada 5 cm).
    const L = rangos ? rangos[rangos.length - 1][1] : 0;
    const ms = [];
    for (let s = 0; s <= L; s += 0.05) ms.push([s, muestrearTramo(t, s).posicion]);
    const sDe = (x, z) => {
      let mejor = [Infinity, 0];
      for (const [s, p] of ms) {
        const d = (p[0] - x) ** 2 + (p[2] - z) ** 2;
        if (d < mejor[0]) mejor = [d, s];
      }
      return mejor[1];
    };
    const sNoGuia = [];
    for (let i = 0; i < noGuia.length; i += 3) sNoGuia.push(sDe(noGuia[i], noGuia[i + 2]));
    return { rangos, L, trisNoGuia: noGuia.length / 9, trisRieles: rieles.length / 9, desde: Math.min(...sNoGuia), hasta: Math.max(...sNoGuia) };
  });
  console.log(`  hueco: rangos que guían ${JSON.stringify(r.rangos?.map((x) => x.map((y) => +y.toFixed(2))))} · discontinuo de ${r.desde.toFixed(2)} a ${r.hasta.toFixed(2)} m · triángulos ${r.trisRieles} continuos, ${r.trisNoGuia} en raya`);
  afirmar(!!r.rangos && r.rangos.length >= 1, 'el trazo con la curva cerrada guía en parte (rangosGuia)');
  afirmar(r.trisRieles > 0 && r.trisNoGuia > 0, 'la vía tiene rieles continuos y una capa discontinua');
  if (r.rangos) {
    // El hueco: lo que queda fuera de los rangos. Tolerancia: una muestra (0,25 m) más medio riel en diagonal.
    const huecos = [];
    let previo = 0;
    for (const [a, b] of r.rangos) {
      if (a > previo + 1e-6) huecos.push([previo, a]);
      previo = b;
    }
    if (r.L > previo + 1e-6) huecos.push([previo, r.L]);
    const tol = 0.65;
    afirmar(huecos.length > 0 && r.desde >= huecos[0][0] - tol && r.hasta <= huecos[huecos.length - 1][1] + tol, `la capa discontinua cae solo en el hueco sin guía (${huecos.map((h) => h.map((x) => x.toFixed(2)).join('–')).join(', ')} m)`);
  }
  await foto(page, 'f10-hueco-discontinuo');
  await ctx.close();
}

(async () => {
  fs.mkdirSync(CAPTURAS, { recursive: true });
  const servidor = await servir();
  const browser = await chromium.launch();
  try {
    // VIA_SOLO=trazo corre solo los casos del trazo libre (para iterar); sin él, todo.
    const solo = process.env.VIA_SOLO;
    if (!solo) {
      await laptop(browser);
      await telefono(browser);
    }
    await trazo(browser, false);
    await trazo(browser, true);
    await viaMixta(browser);
    await huecoDiscontinuo(browser);
    if (!solo) await tamanos(browser);
  } catch (e) {
    fallas.push(`se cortó: ${e.message}`);
    console.log(e);
  } finally {
    await browser.close();
    await servidor.close();
  }
  fs.writeFileSync(path.join(CAPTURAS, 'medidas.json'), JSON.stringify(medidas, null, 2));
  const propios = errores.filter((e) => !/fonts\.googleapis|ERR_|net::/.test(e));
  if (propios.length) console.log('Errores de consola:\n  ' + propios.join('\n  '));
  console.log(fallas.length || propios.length ? `\n${fallas.length} fallas, ${propios.length} errores de consola` : '\nTodo bien');
  process.exit(fallas.length || propios.length ? 1 : 0);
})();
