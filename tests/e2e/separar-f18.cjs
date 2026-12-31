// F18 (BL-T18-SEPARAR, `SepararPiezas.md` v2, D-164, D-165): separar jalando, con el botón y con el teclado; dejar suelto y volver a unir. Recorre los estados S1–S11 y L1–L7,
// comprueba que girar la cámara y mover con el gizmo no separan nada, y mide el ritmo con 100 piezas.
// Tamaños: 1366 × 1024 y 1024 × 1366 (iPad Air 13") con toque; 1280 × 800 con ratón y teclado. Capturas en tests/capturas/separar-f18/ (o en CAPTURAS). OSCURO=1, en oscuro.
// Uso: node tests/e2e/separar-f18.cjs   (levanta Vite en modo dev; no corre en el CI). SOLO=laptop deja un tamaño y PUERTO=<n> permite correr los tres a la vez.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..');
const CAPTURAS = process.env.CAPTURAS ?? path.join(RAIZ, 'tests', 'capturas', 'separar-f18');
const PUERTO = Number(process.env.PUERTO ?? 4281);
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const TAMANOS = [
  { id: 'laptop-1280x800', w: 1280, h: 800, tactil: false, giros: 50 },
  { id: 'ipad-1024x1366', w: 1024, h: 1366, tactil: true, giros: 20 },
  { id: 'ipad-1366x1024', w: 1366, h: 1024, tactil: true, giros: 20 },
].filter((t) => !process.env.SOLO || t.id.includes(process.env.SOLO));
/** Lo que pide el encargo. */
const TOPE = { cuadroMs: 8, soltarMs: 100, sobreElDedoPx: 64 };
const fallas = [];
const cifras = [];

const PZ = (uid, tipo, posicion, mas = {}) => ({ uid, tipo, posicion, rotacion: [0, 0, 0], enGrilla: true, ...mas });
const FIJA = (uid, a, pa, b, pb) => ({ uid, tipo: 'fija', a: { pieza: a, punto: pa }, b: { pieza: b, punto: pb } });
const fila = (n) => ({
  piezas: Array.from({ length: n }, (_, i) => PZ(`b${i + 1}`, 'bloque', [i * 0.5 - 1, 0.25, 0])),
  uniones: Array.from({ length: n - 1 }, (_, i) => FIJA(`u${i + 1}`, `b${i + 1}`, 'x+', `b${i + 2}`, 'x-')),
  controles: [],
  cables: [],
});
/** Cinco bloques en fila con un motor en una punta: la del medio (b3) se lleva dos. */
const CADENA = (() => {
  const g = fila(5);
  g.piezas.push(PZ('m1', 'motor-electrico', [-1, 0.75, 0]));
  g.uniones.push(FIJA('um', 'b1', 'y+', 'm1', 'y-'));
  return g;
})();
const SOLDADA = (() => {
  const g = structuredClone(CADENA);
  for (const p of g.piezas) if (p.uid === 'b4' || p.uid === 'b5') p.soldadura = 's1';
  return g;
})();
/** Un vehículo de `n` bloques en una placa de 10 de ancho, todos unidos. */
const placa = (n) => {
  const g = { piezas: [], uniones: [], controles: [], cables: [] };
  for (let i = 0; i < n; i++) {
    const [x, z] = [i % 10, Math.floor(i / 10)];
    g.piezas.push(PZ(`b${i}`, 'bloque', [x * 0.5 - 2.25, 0.25, z * 0.5 - 2.25]));
    if (x) g.uniones.push(FIJA(`x${i}`, `b${i - 1}`, 'x+', `b${i}`, 'x-'));
    if (z) g.uniones.push(FIJA(`z${i}`, `b${i - 10}`, 'z+', `b${i}`, 'z-'));
  }
  return g;
};

async function probar(nav, t) {
  console.log(`\n— ${t.id} (${t.tactil ? 'toque' : 'ratón y teclado'}) —`);
  const afirmar = (cond, msg) => {
    if (!cond) fallas.push(`${t.id}: ${msg}`);
    console.log(`  ${cond ? '✓' : '✗'} ${msg}`);
  };
  const ctx = await nav.newContext({ viewport: { width: t.w, height: t.h }, hasTouch: t.tactil, isMobile: t.tactil, deviceScaleFactor: process.env.CAPTURAS ? 2 : 1, colorScheme: process.env.OSCURO ? 'dark' : 'light' });
  const page = await ctx.newPage();
  await require('./en-piezas.cjs')(page); // F20: la paleta a la vista
  const cdp = await ctx.newCDPSession(page);
  const errores = [];
  page.on('pageerror', (e) => errores.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errores.push(m.text()));

  const grafo = () => page.evaluate(() => window.__blocky.estado().grafo);
  const app = () => page.evaluate(() => ({ ...document.querySelector('#bl-app').dataset }));
  const leer = (s) => page.evaluate((x) => [...document.querySelectorAll(x)].find((e) => e.checkVisibility())?.textContent.replace(/\s+/g, ' ').trim() ?? null, s);
  const ve = (s) => page.evaluate((x) => [...document.querySelectorAll(x)].some((e) => e.checkVisibility()), s);
  const foto = (n) => page.screenshot({ path: path.join(CAPTURAS, `${t.id}${process.env.OSCURO ? '-oscuro' : ''}-${n}.png`) });
  const aP = (q) => page.evaluate((p) => window.__blocky.escena.aPantalla(p), q);
  const tocar = async (s) => {
    const l = page.locator(`${s} >> visible=true`).first();
    if (t.tactil) await l.tap({ timeout: 6000 });
    else await l.click({ timeout: 6000 });
    await esperar(250);
  };
  const tocarEn = async (p) => {
    if (t.tactil) await page.touchscreen.tap(p.x, p.y);
    else await page.mouse.click(p.x, p.y);
    await esperar(350);
  };
  const abrir = async (g) => {
    await page.evaluate((p) => {
      window.__blocky.f10.abrirGrafo({ ...structuredClone(window.__blocky.estado().grafo), conjuntos: undefined, ...p });
    }, g);
    await esperar(300);
    // F20 (D-188): un vehículo armado abre en «Árbol», que en iPad vertical tapa el suelo.
    if (await ve('[data-izq="piezas"]')) {
      await tocar('[data-izq="piezas"]');
      await page.keyboard.press('Escape');
      await esperar(300);
    }
    // Sin nada elegido, Encuadrar muestra todo: cada caso empieza con la misma vista.
    await page.evaluate(() => document.querySelector('.bl-ctx-nom [data-prueba="ctx-soltar"], .bl-ctx-nom button[aria-label^="Soltar"]')?.click());
    await tocar('[data-encuadrar]');
    await esperar(450);
    // Y un poco más lejos, para que al elegir una punta lo demás no quede bajo los paneles.
    await page.evaluate(() => {
      const { lienzo } = window.__blocky.escena;
      for (let i = 0; i < 5; i++) lienzo.dispatchEvent(new WheelEvent('wheel', { deltaY: 120, bubbles: true, cancelable: true }));
    });
    await esperar(300);
  };
  /** Un punto de la pieza que se ve y que no tapa un asa del gizmo; el más cercano a su centro. */
  const agarrar = (uid) =>
    page.evaluate((u) => {
      const { escena, enPantalla } = window.__blocky;
      const c = enPantalla(u);
      for (let r = 0; r < 220; r += 5) {
        for (let a = 0; a < 24; a++) {
          const [x, y] = [c.x + r * Math.cos((a * Math.PI) / 12), c.y + r * Math.sin((a * Math.PI) / 12)];
          if (document.elementFromPoint(x, y) === escena.lienzo && !escena.asaBajo(x, y) && escena.raycastPiezas(x, y)?.pieza === u) return { x, y };
        }
      }
      return null;
    }, uid);
  /** Elegir y encuadrar mueven la cámara: se espera a que llegue. */
  const camaraQuieta = async () => {
    let antes = '';
    for (let i = 0; i < 40; i++) {
      const ahora = JSON.stringify(await aP([0, 0, 0]));
      if (ahora === antes) return;
      antes = ahora;
      await esperar(80);
    }
  };
  const elegir = async (uid) => {
    await camaraQuieta();
    await tocarEn(await agarrar(uid));
    await camaraQuieta();
    return agarrar(uid);
  };
  const dedo = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p.x, y: p.y, id: 1 }] : [] });
  const bajar = async (p) => {
    if (t.tactil) return dedo('touchStart', p);
    await page.mouse.move(p.x, p.y);
    await page.mouse.down();
  };
  const mover = async (de, a, n = 6, quieto = 200) => {
    for (let i = 1; i <= n; i++) {
      const p = { x: de.x + ((a.x - de.x) * i) / n, y: de.y + ((a.y - de.y) * i) / n };
      if (t.tactil) await dedo('touchMove', p);
      else await page.mouse.move(p.x, p.y);
      await esperar(16);
    }
    await esperar(quieto);
  };
  const subir = async () => {
    if (t.tactil) await dedo('touchEnd');
    else await page.mouse.up();
    await esperar(400);
  };
  /** Dónde poner el puntero para que la pieza vaya a ese punto del suelo. */
  const haciaElSuelo = async (q) => {
    const p = await aP(q);
    return t.tactil ? { x: p.x, y: p.y + TOPE.sobreElDedoPx } : p;
  };
  const deshacer = async () => {
    await tocar('.bl-barra [data-accion="deshacer"]');
    await esperar(200);
  };
  const texto = (g) => JSON.stringify({ piezas: g.piezas, uniones: g.uniones, cables: g.cables });
  const uneA = (g, a, b) => g.uniones.some((u) => [u.a.pieza, u.b.pieza].includes(a) && [u.a.pieza, u.b.pieza].includes(b));

  await page.goto(`http://127.0.0.1:${PUERTO}/`);
  await page.waitForFunction(() => !!window.__blocky?.f10, null, { timeout: 90000 });
  await esperar(800);
  await abrir(CADENA);
  const original = await grafo();

  // — S1: elegida —
  let p = await elegir('m1');
  afirmar(p !== null, 'la pieza elegida deja dónde agarrarla sin tocar un asa');
  const barra = await page.evaluate(() => [...document.querySelectorAll('.bl-ctx__accion')].map((b) => b.dataset.accion));
  afirmar(barra[0] === 'separar', `S1: Separar va primero (${barra.join(', ')})`);
  afirmar(await ve('.bl-jala'), 'S1: la flecha está a la vista');
  afirmar(/al jalar sale sola/.test((await leer('.bl-ctx-nom')) ?? ''), 'S1: la placa dice que sale sola');
  await foto('S1');

  // — S2: antes del umbral —
  await bajar(p);
  await mover(p, { x: p.x + 8, y: p.y + 4 }, 3);
  afirmar((await app()).separar === 'antes', 'S2: antes del umbral');
  afirmar(/Jala un poco más/.test((await leer('.bl-separar')) ?? '') && (await ve('.bl-separar-aro')), 'S2: el aro y su texto');
  await foto('S2');
  await subir();
  afirmar((await app()).separarAviso === 'cancelada' && texto(await grafo()) === texto(original), 'S2: soltar ahí no cambia nada');

  // — S6: Esc (o un segundo dedo) cancela —
  p = await elegir('m1');
  const lejos = await haciaElSuelo([0.25, 0, 1.75]);
  await bajar(p);
  await mover(p, lejos);
  afirmar(['suelo', 'despues'].includes((await app()).separar), 'S3: pasado el umbral va con el puntero');
  if (t.tactil) await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...lejos, id: 1 }, { x: lejos.x + 90, y: lejos.y, id: 2 }] });
  else await page.keyboard.press('Escape');
  await esperar(250);
  afirmar((await app()).separarAviso === 'cancelada' && !(await app()).separar, `S6: ${t.tactil ? 'el segundo dedo' : 'Esc'} cancela`);
  await foto('S6');
  await subir();
  afirmar(texto(await grafo()) === texto(original), 'S6: todo como antes');

  // — S3 y S5: en el cielo no hay dónde; en el suelo queda suelta —
  p = await elegir('m1');
  await bajar(p);
  await mover(p, lejos);
  afirmar((await app()).separar === 'suelo' && (await app()).separarVan === '1', 'S5: sobre el suelo');
  const s5 = await leer('.bl-separar');
  afirmar(/Suelta y queda suelto aquí/.test(s5 ?? '') && /Se va 1 pieza · 40 kg/.test(s5 ?? ''), `S5: ${s5}`);
  afirmar(await page.evaluate(() => /antes/.test(document.querySelector('[data-prueba="panel-stats"]')?.textContent ?? '')), 'S3: el panel ya muestra las cifras de lo que se queda');
  await foto('S5');
  await subir();
  let g = await grafo();
  afirmar(!uneA(g, 'b1', 'm1') && g.uniones.length === original.uniones.length - 1, 'al soltar queda suelto');
  afirmar((await app()).sueltas === '1' && /suelta: no cuenta para el carro/.test((await leer('.bl-ctx-nom')) ?? ''), 'L1: con ella elegida, lo dice su placa');
  afirmar(await ve('[data-accion="unirSuelta"]'), 'L4: Unir en lugar de Separar');
  await foto('L4');
  // F20 (D-192): el panel habla de lo elegido; la línea de las sueltas está en el del vehículo, sin nada elegido.
  await tocar('.bl-ctx-nom [data-prueba="ctx-soltar"]');
  afirmar(/1 suelta · 40 kg no cuenta/.test((await leer('.bl-stats-sueltas')) ?? ''), 'L1: la línea del panel');
  await deshacer();
  afirmar(texto(await grafo()) === texto(original), 'un Deshacer lo deja idéntico');

  // — S4: a otro conector —
  p = await elegir('m1');
  const otro = await aP([1, 0.5, 0]);
  if (t.tactil) otro.y += TOPE.sobreElDedoPx;
  await bajar(p);
  await mover(p, otro, 8);
  const s4 = await leer('.bl-separar');
  afirmar((await app()).separar === 'conector' && /Suelta y queda en/.test(s4 ?? ''), `S4: ${s4}`);
  await foto('S4');
  await subir();
  g = await grafo();
  afirmar(uneA(g, 'm1', 'b5') && !uneA(g, 'm1', 'b1'), 'S4: queda unida a la otra');
  await deshacer();
  afirmar(texto(await grafo()) === texto(original), 'S4: un Deshacer');

  // — S10: la del medio de una cadena —
  await page.evaluate(() => document.activeElement?.blur());
  p = await elegir('b3');
  afirmar(/al jalar se van 3 piezas/.test((await leer('.bl-ctx-nom')) ?? ''), 'S10: la placa dice cuántas se irían');
  afirmar((await page.getAttribute('[data-separar-solo]', 'aria-checked')) === 'false', 'S10: «Solo esta» viene apagado');
  const fuera = await haciaElSuelo([0.25, 0, 1.75]);
  await bajar(p);
  await mover(p, fuera);
  afirmar((await app()).separarVan === '3' && /Se van 3 piezas · 75 kg/.test((await leer('.bl-separar')) ?? ''), `S10: ${await leer('.bl-separar')}`);
  await foto('S10');
  await subir();
  g = await grafo();
  afirmar(uneA(g, 'b3', 'b4') && uneA(g, 'b4', 'b5') && !uneA(g, 'b2', 'b3'), 'S10: el tramo se fue unido');
  await deshacer();

  // — S11: «Solo esta» —
  p = await elegir('b3');
  if (t.tactil) await tocar('[data-separar-solo]');
  else {
    await page.focus('[data-separar-solo]');
    await page.keyboard.press('Enter');
    await esperar(250);
  }
  afirmar((await page.getAttribute('[data-separar-solo]', 'aria-checked')) === 'true' && /al jalar sale sola/.test((await leer('.bl-ctx-nom')) ?? ''), 'S11: encendido, la placa dice «al jalar sale sola»');
  await foto('S11');
  p = await agarrar('b3');
  await bajar(p);
  await mover(p, fuera);
  afirmar((await app()).separarVan === '1', 'S11: se va una');
  await subir();
  g = await grafo();
  const quietas = ['b4', 'b5'].every((u) => JSON.stringify(g.piezas.find((x) => x.uid === u).posicion) === JSON.stringify(CADENA.piezas.find((x) => x.uid === u).posicion));
  afirmar(quietas && uneA(g, 'b4', 'b5') && !uneA(g, 'b3', 'b4') && (await app()).sueltas === '3', 'S11: las dos de la punta quedan sueltas en su sitio');

  // — L6: aviso al probar; L7: Verlas y La otra —
  await tocar('[data-accion="probar"]');
  afirmar((await app()).aviso === 'sueltas' && /3 piezas sueltas: 75 kg\. Se quedan en el suelo al probar\./.test((await leer('.bl-aviso-sueltas')) ?? ''), `L6: ${await leer('.bl-aviso-sueltas')}`);
  await foto('L6');
  await tocar('[data-prueba="aviso-verlas"]');
  afirmar((await app()).sueltaDe === '2' && /Suelta 1 de 2/.test((await leer('.bl-ctx-nom')) ?? ''), 'L7: Verlas, «Suelta 1 de 2»');
  await foto('L7');
  await tocar('[data-accion="otraSuelta"]');
  afirmar(/Suelta 2 de 2/.test((await leer('.bl-ctx-nom')) ?? ''), 'L7: La otra pasa a la segunda');
  const antesDeUnir = (await grafo()).uniones.length;
  await tocar('[data-accion="unirSuelta"]');
  afirmar((await grafo()).uniones.length > antesDeUnir && Number((await app()).sueltas ?? 0) < 3, `Unir la lleva al vehículo (${await leer('.bl-separar')})`);
  await deshacer();

  // — L5: acercar una suelta la une —
  await abrir({ ...fila(3), piezas: [...fila(3).piezas, PZ('s1', 'bloque', [0.25, 0.25, 1.75])] });
  p = await elegir('s1');
  const encima = await aP([-0.5, 0.5, 0]);
  if (t.tactil) encima.y += TOPE.sobreElDedoPx;
  await bajar(p);
  await mover(p, encima, 8);
  const l5 = await leer('.bl-separar');
  afirmar((await app()).separar === 'conector' && /Suelta y queda unido a/.test(l5 ?? ''), `L5: ${l5}`);
  await foto('L5');
  await subir();
  afirmar((await app()).sueltas === undefined, 'L5: vuelve a contar');

  // — S8: soldadura —
  await abrir(SOLDADA);
  p = await elegir('b5');
  await bajar(p);
  await mover(p, await haciaElSuelo([0.25, 0, 1.75]));
  afirmar((await app()).separarVan === '2' && /va soldado a/.test((await leer('.bl-separar')) ?? ''), `S8: ${await leer('.bl-separar')}`);
  await foto('S8');
  await subir();
  await deshacer();

  // — S9: el conjunto entero, y L2: en la mesa, una por una —
  await page.evaluate(() => window.__blocky.f10.abrirGrafo({ ...structuredClone(window.__blocky.estado().grafo), piezas: [], uniones: [], cables: [], controles: [], conjuntos: undefined }));
  await abrir({
    ...fila(2),
    piezas: [...fila(2).piezas, PZ('v1', 'viga-chica', [-1, 0.525, 0], { enGrilla: false, conjunto: 'c1' }), PZ('v2', 'viga-chica', [-1, 0.575, 0], { enGrilla: false, conjunto: 'c1' })],
    uniones: [...fila(2).uniones, FIJA('uc', 'b1', 'y+', 'v1', 'y-'), FIJA('uv', 'v1', 'y+', 'v2', 'y-')],
    conjuntos: [{ id: 'c1', nombre: 'Torre', posicion: [0, 0, 0], rotacion: [0, 0, 0] }],
  });
  p = await elegir('v2');
  if (p) {
    await bajar(p);
    await mover(p, await haciaElSuelo([-1, 0, -1.25]));
    const d = await app();
    afirmar(d.separarConjunto === '' && /entero/.test((await leer('.bl-separar')) ?? ''), `S9: ${await leer('.bl-separar')}`);
    await foto('S9');
    await subir();
    g = await grafo();
    afirmar(uneA(g, 'v1', 'v2') && !uneA(g, 'b1', 'v1'), 'S9: sale entero');
    await deshacer();
  } else afirmar(false, 'S9: el conjunto elegido deja dónde agarrarlo');
  await page.evaluate(() => document.activeElement?.blur());
  await tocar('[data-accion="mesa"]');
  await esperar(500);
  p = await elegir('v2');
  await tocar('[data-accion="separar"]');
  await esperar(300);
  await tocar('[data-prueba="mano-colocar"], .bl-mano-colocar');
  afirmar((await app()).sueltas === '1' && /en la mesa\. Vuelve al vehículo contigo, pero sin unir/.test((await leer('.bl-mesa-panel .bl-stats-sueltas')) ?? ''), `L2: ${await leer('.bl-stats-sueltas')}`);
  await foto('L2');
  await deshacer();
  await tocar('[data-mesa="salir"]');

  // — L1: una pieza nueva, lejos —
  await abrir(CADENA);
  await tocar('[data-pieza="bloque"]');
  const nueva = await aP([0.25, 0, 1.75]);
  if (t.tactil) {
    await tocarEn(nueva);
    await tocar('.bl-mano-colocar');
  } else {
    await page.mouse.move(nueva.x, nueva.y, { steps: 4 });
    await esperar(200);
    afirmar(/en el suelo, suelto/.test((await leer('.bl-mano-texto')) ?? ''), `L1: ${await leer('.bl-mano-texto')}`);
    await page.mouse.click(nueva.x, nueva.y);
  }
  await esperar(300);
  if (!t.tactil) await page.keyboard.press('Escape');
  else if (await ve('.bl-mano-soltar')) await tocar('.bl-mano-soltar');
  afirmar((await app()).sueltas === '1' && (await grafo()).piezas.length === CADENA.piezas.length + 1, 'L1: un segundo bloque lejos se acepta');
  await foto('L1');

  // — S7: con el botón y con el teclado (tarea V: elegir, Mayús + U, Intro) —
  await abrir(CADENA);
  await elegir('m1');
  if (t.tactil) await tocar('[data-accion="separar"]');
  else await page.keyboard.press('Shift+KeyU');
  await esperar(400);
  afirmar((await app()).mano !== undefined && !(await app()).separar && (await ve('.bl-mano')), `S7: en la mano (${await leer('.bl-mano-texto')})`);
  await foto('S7');
  if (t.tactil) await tocar('.bl-mano-colocar');
  else {
    const antes = await page.evaluate(() => window.__blocky.estado().candidata);
    await page.keyboard.press('ArrowRight');
    await esperar(200);
    afirmar(JSON.stringify(antes) !== JSON.stringify(await page.evaluate(() => window.__blocky.estado().candidata)), 'S7: las flechas la mueven');
    await page.keyboard.press('Enter');
    await esperar(300);
  }
  afirmar((await app()).sueltas === '1', 'S7: Intro la deja');
  await deshacer();

  // — Girar la cámara o mover con el gizmo no separa —
  await abrir(CADENA);
  await elegir('b1');
  const quieto = texto(await grafo());
  let separo = 0;
  let lado = 1;
  const girar = async (de) => {
    // Una vez para cada lado: volver al punto de partida sería un toque, que elige.
    lado = -lado;
    await bajar(de);
    await mover(de, { x: de.x + 30 * lado, y: de.y + 4 * lado }, 3, 0);
    if ((await app()).separar) separo++;
    if (t.tactil) await dedo('touchEnd');
    else await page.mouse.up();
  };
  const vacio = await page.evaluate(() => {
    const { escena } = window.__blocky;
    const r = escena.lienzo.getBoundingClientRect();
    for (let y = r.height * 0.25; y < r.height; y += 12) for (let x = r.width * 0.3; x < r.width * 0.7; x += 12) if (document.elementFromPoint(x, y) === escena.lienzo && !escena.asaBajo(x, y) && !escena.raycastPiezas(x, y)) return { x, y };
    return null;
  });
  for (let i = 0; i < t.giros; i++) await girar(vacio);
  let b4 = await agarrar('b4');
  for (let i = 0; i < t.giros; i++) {
    // La cámara vuelve casi a donde estaba: cada tanto se busca otra vez la pieza.
    if (i % 5 === 4) b4 = await agarrar('b4');
    await girar(b4);
  }
  afirmar(separo === 0 && texto(await grafo()) === quieto, `girar la cámara ${t.giros} veces desde el vacío y ${t.giros} desde una pieza sin elegir no separa nada`);
  await elegir('b1');
  const asa = await page.evaluate(() => {
    const c = window.__blocky.escena.gizmoDibujado.centro;
    return { x: c.x, y: c.y };
  });
  await bajar(asa);
  await mover(asa, { x: asa.x + 40, y: asa.y + 30 });
  afirmar((await app()).separar === undefined, 'el asa del gizmo gana');
  if (!t.tactil) await page.keyboard.press('Escape');
  await subir();

  // — Ritmo con 100 piezas —
  await abrir(placa(100));
  await elegir('b99');
  await tocar('[data-encuadrar]');
  await esperar(450);
  const ms = await page.evaluate(() => {
    const { escena, enPantalla } = window.__blocky;
    const { lienzo } = escena;
    const c = enPantalla('b99');
    let p = null;
    for (let r = 0; r < 220 && !p; r += 4) for (let a = 0; a < 24 && !p; a++) {
      const [x, y] = [c.x + r * Math.cos((a * Math.PI) / 12), c.y + r * Math.sin((a * Math.PI) / 12)];
      if (document.elementFromPoint(x, y) === lienzo && !escena.asaBajo(x, y) && escena.raycastPiezas(x, y)?.pieza === 'b99') p = { x, y };
    }
    if (!p) return null;
    const evento = (tipo, x, y) => {
      const t0 = performance.now();
      lienzo.dispatchEvent(new PointerEvent(tipo, { bubbles: true, cancelable: true, isPrimary: true, pointerType: 'mouse', pointerId: 1, button: tipo === 'pointermove' ? -1 : 0, buttons: tipo === 'pointerup' ? 0 : 1, clientX: x, clientY: y }));
      return performance.now() - t0;
    };
    evento('pointerdown', p.x, p.y);
    const tomar = evento('pointermove', p.x + 14, p.y + 4);
    const [a, b] = [escena.aPantalla([0, 0.5, 0]), escena.aPantalla([3.5, 0, 3.5])];
    const lista = [];
    for (let i = 0; i < 100; i++) lista.push(evento('pointermove', a.x + ((b.x - a.x) * i) / 99, a.y + ((b.y - a.y) * i) / 99));
    // Se suelta donde sí queda: el sitio del suelo más lejos de lo demás.
    const { left, top, width, height } = lienzo.getBoundingClientRect();
    const app = document.querySelector('#bl-app');
    let fin = null;
    for (let y = height * 0.9; y > height * 0.1 && !fin; y -= 20) for (let x = width * 0.7; x > width * 0.25 && !fin; x -= 20) {
      if (document.elementFromPoint(left + x, top + y) !== lienzo) continue;
      evento('pointermove', left + x, top + y);
      if (app.dataset.separar === 'suelo' || app.dataset.separar === 'conector') fin = { x: left + x, y: top + y };
    }
    const soltar = fin ? evento('pointerup', fin.x, fin.y) : Infinity;
    lista.sort((x, y) => x - y);
    return { tomar, p50: lista[50], p90: lista[89], soltar, suelta: document.querySelector('#bl-app').dataset.separarAviso };
  });
  afirmar(!!ms, 'ritmo: hay dónde agarrarla');
  if (ms) {
    cifras.push(`${t.id}: 100 piezas · tomarla ${ms.tomar.toFixed(1)} ms · moverla mediana ${ms.p50.toFixed(1)}, p90 ${ms.p90.toFixed(1)} ms · soltarla ${ms.soltar.toFixed(1)} ms (${ms.suelta})`);
    afirmar(ms.p90 <= TOPE.cuadroMs, `ritmo: moverla, p90 ${ms.p90.toFixed(1)} ms (tope ${TOPE.cuadroMs})`);
    afirmar(ms.tomar <= TOPE.soltarMs && ms.soltar <= TOPE.soltarMs, `ritmo: tomarla ${ms.tomar.toFixed(0)} ms y soltarla ${ms.soltar.toFixed(0)} ms (tope ${TOPE.soltarMs})`);
  }

  // — Probar igual: entra a la prueba, y no se repite —
  await abrir({ ...fila(3), piezas: [...fila(3).piezas, PZ('s1', 'bloque', [0.25, 0.25, 1.75])] });
  await tocar('[data-accion="probar"]');
  await tocar('[data-prueba="aviso-probar-igual"]');
  await page.waitForFunction(() => window.__blocky.estado().modo === 'manejo' || document.querySelector('.bl-aviso--mal'), null, { timeout: 30000 }).catch(() => {});
  afirmar(!(await ve('.bl-aviso-sueltas')), 'Probar igual sigue sin volver a avisar');

  afirmar(errores.length === 0, `sin errores en la consola ${errores.slice(0, 3).join(' | ')}`);
  await ctx.close();
}

(async () => {
  fs.mkdirSync(CAPTURAS, { recursive: true });
  const { createServer } = await import('vite');
  const servidor = await createServer({ root: RAIZ, cacheDir: process.env.PUERTO ? path.join(RAIZ, 'node_modules', `.vite-${PUERTO}`) : undefined, server: { port: PUERTO, host: '127.0.0.1', strictPort: true }, logLevel: 'error' });
  await servidor.listen();
  const nav = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  try {
    for (const t of TAMANOS) await probar(nav, t).catch((e) => (fallas.push(`${t.id}: se cortó: ${e.message.split('\n')[0]}`), console.log(e.stack)));
  } finally {
    await nav.close();
    await servidor.close();
  }
  console.log(`\n${cifras.map((c) => `· ${c}`).join('\n')}`);
  console.log(fallas.length ? `\n${fallas.length} fallas:\n${fallas.map((f) => `- ${f}`).join('\n')}` : '\nTodo pasa.');
  process.exit(fallas.length ? 1 : 0);
})();
