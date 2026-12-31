// F9, cierre de la tanda 3 (BL-T9-T3-CIERRE): el taller unificado de punta a punta en la app real, con `main.ts` enganchado.
// En 1280 × 800 (laptop, ratón y teclado), 1024 × 1366 y 1366 × 1024 (iPad Air 13", toque): tocar una pieza la elige y salen la barra contextual y el
// gizmo; el gizmo mueve y gira la pieza; Modelar · Puntos esculpe un punto con el gizmo; «Elegir más» + «Unir» de la barra unen dos piezas; la placa
// renombra; Esc (y «◀ Taller» con toque) sale de la prueba y del modo Vía. En 390 × 844 solo se comprueba que no se rompe.
// Los arrastres con toque van por el protocolo de Chromium (`Input.dispatchTouchEvent`): llegan como `pointerType: 'touch'`, como en el iPad.
// Capturas en tests/capturas/cierre-f9-t3/. Uso: node tests/e2e/cierre-f9-t3.cjs   (levanta Vite en desarrollo; no corre en el CI)
// MEDIR=1 (o MEDIR=<archivo.json>) mide los criterios 13 y 14 de F9 en lugar del recorrido: primer nivel y pasos de las 7 tareas clave.
const { chromium } = require('playwright');
const { tocarEsquina } = require('./f9-hojas.cjs');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..');
const CAPTURAS = path.join(RAIZ, 'tests', 'capturas', 'cierre-f9-t3');
const PUERTO = 4231;
const BASE = `http://127.0.0.1:${PUERTO}/`;
const fallas = [];
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

function afirmar(cond, msg) {
  if (!cond) {
    fallas.push(msg);
    console.log('  ✗ ' + msg);
  } else console.log('  ✓ ' + msg);
}

const TAMANOS = [
  { id: 'laptop-1280x800', w: 1280, h: 800, tactil: false },
  { id: 'ipad-1024x1366', w: 1024, h: 1366, tactil: true },
  { id: 'ipad-1366x1024', w: 1366, h: 1024, tactil: true },
];

/** Un dedo o el ratón, según el tamaño. */
function puntero(page, cdp, tactil) {
  const toque = (tipo, x, y) => cdp.send('Input.dispatchTouchEvent', { type: tipo, touchPoints: tipo === 'touchEnd' ? [] : [{ x, y, id: 1, radiusX: 4, radiusY: 4, force: 1 }] });
  return {
    async tocar(x, y) {
      if (!tactil) return page.mouse.click(x, y);
      await toque('touchStart', x, y);
      await esperar(40);
      await toque('touchEnd', x, y);
    },
    async arrastrar(x0, y0, x1, y1, pasos = 12) {
      if (!tactil) {
        await page.mouse.move(x0, y0);
        await page.mouse.down();
        for (let i = 1; i <= pasos; i++) await page.mouse.move(x0 + ((x1 - x0) * i) / pasos, y0 + ((y1 - y0) * i) / pasos);
        await esperar(60);
        await page.mouse.up();
        return;
      }
      await toque('touchStart', x0, y0);
      for (let i = 1; i <= pasos; i++) {
        await esperar(16);
        await toque('touchMove', x0 + ((x1 - x0) * i) / pasos, y0 + ((y1 - y0) * i) / pasos);
      }
      await esperar(60);
      await toque('touchEnd', x1, y1);
    },
    async boton(sel) {
      if (tactil) return page.tap(sel);
      return page.click(sel);
    },
  };
}

const pieza = (page, uid) => page.evaluate((u) => structuredClone(window.__blocky.estado().grafo.piezas.find((p) => p.uid === u) ?? null), uid);
const centroDe = (page, uid) => page.evaluate((u) => window.__blocky.enPantalla(u), uid);
const gizmo = (page) => page.evaluate(() => {
  const d = window.__blocky.escena.gizmoDibujado;
  return d ? { centro: { ...d.centro }, radioPx: d.radioPx, objetivo: d.objetivo, asas: d.asas.filter((a) => a.visible).map((a) => ({ id: a.id, x: a.x, y: a.y })) } : null;
});
const barra = (page) => page.evaluate(() => {
  const b = document.querySelector('[data-prueba="barra-contextual"]');
  const r = b?.getBoundingClientRect();
  return { visible: !!b && !!r && r.width > 0 && !b.closest('[hidden]'), tipo: b?.dataset.tipo ?? '', acciones: [...document.querySelectorAll('.bl-ctx__accion')].map((x) => x.dataset.accion), caja: r ? { x: r.x, y: r.y, w: r.width, h: r.height } : null };
});
const seleccion = (page) => page.evaluate(() => document.querySelector('.bl-taller')?.dataset.sel ?? document.querySelector('[data-sel]')?.dataset.sel ?? '');

/** Suelta todo lo elegido (Esc con teclado; el ✕ de la placa con toque). */
async function soltar(page, p, tactil) {
  for (let i = 0; i < 4; i++) {
    const b = await barra(page);
    if (!b.visible) return;
    if (tactil && (await page.isVisible('[data-prueba="ctx-soltar"]'))) await p.boton('[data-prueba="ctx-soltar"]');
    else {
      await page.focus('#bl-lienzo');
      await page.keyboard.press('Escape');
    }
    await esperar(150);
  }
}

async function elegirPieza(page, p, uid) {
  const c = await centroDe(page, uid);
  const asa = await page.evaluate(([x, y]) => window.__blocky.escena.asaBajo(x, y), [c.x, c.y]);
  if (asa) console.log(`    (aviso: el centro de ${uid} cae en el asa ${asa} del gizmo)`);
  await p.tocar(c.x, c.y);
  // Elegir encuadra lo elegido con una transición de la cámara: se espera a que termine antes de medir o tocar otra cosa.
  await esperar(700);
}

async function recorrido(b, t) {
  console.log(`\n${t.id}`);
  const ctx = await b.newContext({ viewport: { width: t.w, height: t.h }, hasTouch: t.tactil, isMobile: false, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const errores = [];
  page.on('pageerror', (e) => errores.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && errores.push(m.text()));
  const cdp = await ctx.newCDPSession(page);
  const p = puntero(page, cdp, t.tactil);
  const foto = (n) => page.screenshot({ path: path.join(CAPTURAS, `${t.id}-${n}.png`) });

  await page.goto(`${BASE}?ejemplo=primera-biela`);
  await page.waitForFunction(() => window.__blocky, null, { timeout: 30000 });
  await esperar(800);

  // 1. Tocar una pieza la elige: barra contextual (S2) y gizmo (G1).
  afirmar(!(await barra(page)).visible, 'sin nada elegido no hay barra contextual (S1)');
  await elegirPieza(page, p, 'p1');
  await esperar(300);
  let bb = await barra(page);
  let gz = await gizmo(page);
  afirmar(bb.visible && bb.tipo === 'pieza', `tocar el bloque lo elige: barra de pieza (${bb.acciones.join(', ')})`);
  afirmar(!!gz && gz.objetivo === 'pieza' && gz.asas.length >= 6, `sale el gizmo de pieza (${gz?.asas.length ?? 0} asas a la vista)`);
  if (gz && bb.caja) {
    const caja = { x: gz.centro.x - gz.radioPx, y: gz.centro.y - gz.radioPx, w: 2 * gz.radioPx, h: 2 * gz.radioPx };
    const cruza = !(bb.caja.x + bb.caja.w <= caja.x || bb.caja.x >= caja.x + caja.w || bb.caja.y + bb.caja.h <= caja.y || bb.caja.y >= caja.y + caja.h);
    afirmar(!cruza, 'la barra queda fuera de la caja del gizmo');
  }
  await foto('1-elegida');

  // 2. Mover con el gizmo: arrastrar una flecha hacia afuera, una celda o más.
  const antes = await pieza(page, 'p1');
  gz = await gizmo(page);
  const flecha = gz?.asas.find((a) => a.id === 'flechaX') ?? gz?.asas.find((a) => a.id.startsWith('flecha'));
  if (flecha && gz) {
    const dx = flecha.x - gz.centro.x;
    const dy = flecha.y - gz.centro.y;
    const n = Math.hypot(dx, dy) || 1;
    await p.arrastrar(flecha.x, flecha.y, flecha.x + (dx / n) * 90, flecha.y + (dy / n) * 90);
    await esperar(300);
  }
  const movida = await pieza(page, 'p1');
  afirmar(!!movida && movida.posicion.some((v, i) => Math.abs(v - antes.posicion[i]) > 1e-6), `el gizmo mueve la pieza (${flecha?.id ?? 'sin flecha'}: ${antes.posicion.join(', ')} → ${movida?.posicion.join(', ')})`);
  await foto('2-movida');

  // 3. Girar con el gizmo: un anillo, 60° alrededor del centro.
  gz = await gizmo(page);
  const anillo = gz?.asas.find((a) => a.id === 'anilloY') ?? gz?.asas.find((a) => a.id.startsWith('anillo'));
  if (anillo && gz) {
    const r = Math.hypot(anillo.x - gz.centro.x, anillo.y - gz.centro.y);
    const a0 = Math.atan2(anillo.y - gz.centro.y, anillo.x - gz.centro.x);
    const a1 = a0 - Math.PI / 3;
    // El arrastre sigue el arco (con pasos, para que el giro se lea alrededor del centro).
    if (!t.tactil) {
      await page.mouse.move(anillo.x, anillo.y);
      await page.mouse.down();
      for (let i = 1; i <= 12; i++) {
        const a = a0 + ((a1 - a0) * i) / 12;
        await page.mouse.move(gz.centro.x + r * Math.cos(a), gz.centro.y + r * Math.sin(a));
      }
      await esperar(60);
      await page.mouse.up();
    } else {
      const toque = (tipo, x, y) => cdp.send('Input.dispatchTouchEvent', { type: tipo, touchPoints: tipo === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
      await toque('touchStart', anillo.x, anillo.y);
      for (let i = 1; i <= 12; i++) {
        const a = a0 + ((a1 - a0) * i) / 12;
        await esperar(16);
        await toque('touchMove', gz.centro.x + r * Math.cos(a), gz.centro.y + r * Math.sin(a));
      }
      await esperar(60);
      await toque('touchEnd', 0, 0);
    }
    await esperar(300);
  }
  const girada = await pieza(page, 'p1');
  afirmar(!!girada && girada.rotacion.some((v, i) => Math.abs(v - movida.rotacion[i]) > 1e-6), `el anillo gira la pieza (${anillo?.id ?? 'sin anillo'}: ${movida?.rotacion.join(', ')} → ${girada?.rotacion.join(', ')} °)`);
  await foto('3-girada');

  // 4. Esculpir un punto: Modelar · Puntos, elegir v0 y subirlo con el gizmo del punto (G4).
  await p.boton('[data-prueba="ctx-modelar"]');
  await esperar(250);
  // F11 (BL-P9, BL-T11-HOJAS): Modelar es Forma · Malla · Pincel · Caja; los puntos de control se abren tocando una esquina con Modelar en Forma.
  afirmar(await page.isVisible('[data-prueba="hoja-pestana-malla"]'), 'Modelar abre su hoja con las pestañas de BL-P9 (Malla)');
  await tocarEsquina(page, t.tactil, 'p1');
  await esperar(250);
  if (!(await page.isVisible('[data-prueba="punto-v0"]')) && (await page.locator('[data-prueba="hoja-mas"]:visible').count()) > 0) {
    await p.boton('[data-prueba="hoja-mas"]:visible');
    await esperar(200);
  }
  if (await page.isVisible('[data-prueba="punto-v0"]')) await p.boton('[data-prueba="punto-v0"]');
  await esperar(250);
  gz = await gizmo(page);
  afirmar(gz?.objetivo === 'punto', `elegir v0 deja el gizmo del punto (${gz?.objetivo ?? 'sin gizmo'})`);
  const antesEsc = await pieza(page, 'p1');
  const fy = gz?.asas.find((a) => a.id === 'flechaY');
  if (fy && gz) {
    const dx = fy.x - gz.centro.x;
    const dy = fy.y - gz.centro.y;
    const n = Math.hypot(dx, dy) || 1;
    await p.arrastrar(fy.x, fy.y, fy.x + (dx / n) * 28, fy.y + (dy / n) * 28, 6);
    await esperar(300);
  }
  const esculpida = await pieza(page, 'p1');
  const firma = (x) => JSON.stringify({ ...x, posicion: null, rotacion: null });
  afirmar(!!esculpida && firma(esculpida) !== firma(antesEsc), 'el gizmo del punto esculpe la pieza (cambia su forma)');
  await foto('4-esculpida');
  await soltar(page, p, t.tactil);
  afirmar(!(await barra(page)).visible, 'Esc (o el ✕ de la placa) suelta todo por niveles');

  // 5. Unir dos piezas desde la barra: elegir una, «Elegir más», tocar la otra, «Unir» y confirmar.
  // Con la biela de ejemplo recién abierta: la base (b1) y el pistón (p1), que no están unidos entre sí y quedan lejos (el toque no cae en un asa del gizmo).
  await page.goto(`${BASE}?ejemplo=primera-biela`);
  await page.waitForFunction(() => window.__blocky, null, { timeout: 30000 });
  await esperar(800);
  const [UA, UB] = ['b1', 'p1'];
  const unionesAntes = await page.evaluate(() => window.__blocky.estado().grafo.uniones.length);
  await elegirPieza(page, p, UA);
  await p.boton('[data-prueba="ctx-elegirMas"]');
  await esperar(150);
  await elegirPieza(page, p, UB);
  bb = await barra(page);
  afirmar(bb.tipo === 'varias' && bb.acciones.includes('unir'), `con dos elegidas la barra ofrece Unir (${bb.tipo}: ${bb.acciones.join(', ')})`);
  if (bb.acciones.includes('unir')) await p.boton('[data-prueba="ctx-unir"]');
  await esperar(300);
  const puede = await page.evaluate(() => {
    const b = document.querySelector('[data-prueba="unir-confirmar"]');
    return !!b && !b.disabled && !b.closest('[hidden]');
  });
  if (puede) await p.boton('[data-prueba="unir-confirmar"]');
  await esperar(300);
  const uniones = await page.evaluate(([a, b]) => window.__blocky.estado().grafo.uniones.filter((u) => [u.a.pieza, u.b.pieza].includes(a) && [u.a.pieza, u.b.pieza].includes(b)).map((u) => u.tipo), [UA, UB]);
  const ayuda = await page.evaluate(() => document.querySelector('[data-prueba="unir-ayuda"]')?.textContent ?? '');
  afirmar(puede && uniones.some((u) => u !== 'fija'), `«Unir» de la barra une las dos piezas (${uniones.join(', ') || 'ninguna'}; antes ${unionesAntes} uniones${puede ? '' : `; ${ayuda}`})`);
  await foto('5-unidas');
  await soltar(page, p, t.tactil);

  // 6. Renombrar desde la cabecera del panel (F20: el nombre sale una sola vez).
  await elegirPieza(page, p, 'c1');
  await p.boton('[data-prueba="panel-nombre"] button');
  await page.fill('[data-prueba="panel-renombrar"]', 'Manivela grande');
  await page.press('[data-prueba="panel-renombrar"]', 'Enter');
  await esperar(250);
  const c1 = await pieza(page, 'c1');
  const placa = await page.evaluate(() => document.querySelector('[data-prueba="panel-nombre"]')?.textContent ?? '');
  afirmar(c1?.nombre === 'Manivela grande' && placa.includes('Manivela grande'), `la cabecera renombra la pieza (${c1?.nombre ?? '—'})`);
  await foto('6-renombrada');
  await soltar(page, p, t.tactil);

  // 7. Probar y salir con Esc (y con «◀ Taller» con toque); lo mismo en el modo Vía.
  await page.goto(`${BASE}?ejemplo=capas-carro`);
  await page.waitForFunction(() => window.__blocky, null, { timeout: 30000 });
  await esperar(600);
  await p.boton('[data-prueba="probar"]');
  await page.waitForFunction(() => window.__blocky.estado().modo === 'manejo', null, { timeout: 10000 }).catch(() => undefined);
  afirmar((await page.evaluate(() => window.__blocky.estado().modo)) === 'manejo', 'Probar entra a la prueba');
  await esperar(400);
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.__blocky.estado().modo === 'taller', null, { timeout: 5000 }).catch(() => undefined);
  afirmar((await page.evaluate(() => window.__blocky.estado().modo)) === 'taller', 'Esc sale de la prueba al taller');
  if (t.tactil) {
    await p.boton('[data-prueba="probar"]');
    await page.waitForFunction(() => window.__blocky.estado().modo === 'manejo', null, { timeout: 10000 }).catch(() => undefined);
    await p.boton('[data-prueba="volver"]');
    await page.waitForFunction(() => window.__blocky.estado().modo === 'taller', null, { timeout: 5000 }).catch(() => undefined);
    afirmar((await page.evaluate(() => window.__blocky.estado().modo)) === 'taller', '«◀ Taller» sale de la prueba con un toque');
  }
  // BL-VR-11 llevó «Vía» al menú «Más» de arriba: se abre antes si el botón no se ve (BL-VR-15).
  if ((await page.locator('[data-prueba="boton-via"] >> visible=true').count()) === 0) await p.boton('[data-prueba="primeros-mas"] >> visible=true');
  await p.boton('[data-prueba="boton-via"] >> visible=true');
  await page.waitForFunction(() => window.__blocky.estado().modo === 'via', null, { timeout: 5000 }).catch(() => undefined);
  afirmar((await page.evaluate(() => window.__blocky.estado().modo)) === 'via' && (await page.isVisible('[data-prueba="subir-nivel"]')), 'en el modo Vía se ve «◀ Taller»');
  await foto('7-via');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.__blocky.estado().modo === 'taller', null, { timeout: 5000 }).catch(() => undefined);
  afirmar((await page.evaluate(() => window.__blocky.estado().modo)) === 'taller', 'Esc sale del modo Vía al taller');

  afirmar(errores.length === 0, `sin errores en la consola${errores.length ? `: ${errores.slice(0, 3).join(' | ')}` : ''}`);
  await ctx.close();
}

async function telefono(b) {
  console.log('\ntelefono-390x844 (solo «no se rompe»)');
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const errores = [];
  page.on('pageerror', (e) => errores.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && errores.push(m.text()));
  await page.goto(`${BASE}?ejemplo=primera-biela`);
  await page.waitForFunction(() => window.__blocky, null, { timeout: 30000 });
  await esperar(800);
  const c = await centroDe(page, 'p1');
  await page.touchscreen.tap(c.x, c.y);
  await esperar(300);
  const bb = await barra(page);
  afirmar(bb.visible, `elegir una pieza muestra la barra (${bb.tipo})`);
  await page.screenshot({ path: path.join(CAPTURAS, 'telefono-390x844-elegida.png') });
  afirmar(errores.length === 0, `sin errores en la consola${errores.length ? `: ${errores.slice(0, 3).join(' | ')}` : ''}`);
  await ctx.close();
}


// ——— Criterios 13 y 14 de F9 (MEDIR=1): primer nivel y pasos de las 7 tareas clave, con la regla del inventario (`informes/F9-inventario/datos/`) ———
// Un paso es un clic, un toque, una tecla, un Mayús + clic o un arrastre terminado; tocar algo que no se ve sin desplazar suma «desplazar».
// 1280 × 800 con ratón y teclado; 1024 × 1366 y 1366 × 1024 con el dedo. Cada tarea comprueba su resultado en el grafo.
const MEDIDAS = [
  { id: '1280x800-teclado', w: 1280, h: 800, tactil: false },
  { id: '1024x1366-toque', w: 1024, h: 1366, tactil: true },
  { id: '1366x1024-toque', w: 1366, h: 1024, tactil: true },
];

async function medirTamano(b, t) {
  const ctx = await b.newContext({ viewport: { width: t.w, height: t.h }, hasTouch: t.tactil, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  const cdp = await ctx.newCDPSession(page);
  const pt = puntero(page, cdp, t.tactil);
  let pasos = [];
  const g = () => page.evaluate(() => window.__blocky.estado().grafo);
  const abrir = async (q) => {
    await page.goto(BASE + q);
    await page.waitForFunction(() => window.__blocky, null, { timeout: 60000 });
    await esperar(1000);
    pasos = [];
  };
  const enVista = (sel) => page.locator(sel).first().evaluate((el) => {
    const r = el.getBoundingClientRect();
    if (r.width === 0) return false;
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) return false;
    const h = document.elementFromPoint(x, y);
    return !!h && (h === el || el.contains(h));
  });
  const tocar = async (sel, nota) => {
    const l = page.locator(sel).first();
    if (!(await enVista(sel))) {
      await l.scrollIntoViewIfNeeded();
      pasos.push('desplazar');
      await esperar(300);
    }
    if (t.tactil) await l.tap({ timeout: 5000 });
    else await l.click({ timeout: 5000 });
    pasos.push(nota || sel);
    await esperar(450);
  };
  /** Un punto de la pieza que el rayo toca y que no cae en un asa del gizmo. */
  const sobre = (uid) => page.evaluate((u) => {
    const b = window.__blocky;
    const c = b.enPantalla(u);
    for (let r = 0; r < 120; r += 4) for (let a = 0; a < 6.28; a += 0.3) {
      const x = c.x + r * Math.cos(a), y = c.y + r * Math.sin(a);
      const h = b.escena.raycastPiezas(x, y);
      if (h && h.pieza === u && !b.escena.asaBajo(x, y) && document.elementFromPoint(x, y)?.id === 'bl-lienzo') return { x, y };
    }
    return null;
  }, uid);
  const tocarPieza = async (uid, nota, mayus = false) => {
    const q = await sobre(uid);
    if (mayus) {
      await page.keyboard.down('Shift');
      await page.mouse.click(q.x, q.y);
      await page.keyboard.up('Shift');
    } else await pt.tocar(q.x, q.y);
    pasos.push(nota);
    await esperar(750);
  };
  const tecla = async (k) => {
    await page.focus('#bl-lienzo').catch(() => undefined);
    await page.keyboard.press(k);
    pasos.push('tecla ' + k);
    await esperar(400);
  };
  const arrastrarAsa = async (id, nota, giro = false, px = 90) => {
    const gz = await gizmo(page);
    const a = gz?.asas.find((x) => x.id === id);
    if (!a) throw new Error(`sin asa ${id}`);
    const tapa = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.className?.toString() ?? '', [a.x, a.y]);
    if (!/bl-gizmo|^$/.test(tapa) && tapa !== '') console.log(`    (el asa ${id} queda bajo ${tapa})`);
    const dx = a.x - gz.centro.x, dy = a.y - gz.centro.y, n = Math.hypot(dx, dy) || 1;
    if (!giro) await pt.arrastrar(a.x, a.y, a.x + (dx / n) * px, a.y + (dy / n) * px);
    else {
      const r = n, a0 = Math.atan2(dy, dx), pts = [];
      for (let i = 1; i <= 12; i++) pts.push([gz.centro.x + r * Math.cos(a0 - (Math.PI / 3) * (i / 12)), gz.centro.y + r * Math.sin(a0 - (Math.PI / 3) * (i / 12))]);
      if (!t.tactil) {
        await page.mouse.move(a.x, a.y);
        await page.mouse.down();
        for (const [x, y] of pts) await page.mouse.move(x, y);
        await page.mouse.up();
      } else {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: a.x, y: a.y, id: 1 }] });
        for (const [x, y] of pts) {
          await esperar(16);
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y, id: 1 }] });
        }
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      }
    }
    pasos.push(nota);
    await esperar(400);
  };
  const r = {};
  const fin = async (id, ok, extra = {}) => {
    r[id] = { pasos: pasos.length, ok, detalle: pasos.slice(), ...extra };
    // Las capturas de la medición van a la carpeta temporal (son evidencia de una corrida, no del repo).
    await page.screenshot({ path: path.join(require('node:os').tmpdir(), `medir-${t.id}-${id}.png`) });
  };
  const tarea = async (id, f) => {
    try {
      await f();
    } catch (e) {
      r[id] = { pasos: pasos.length, ok: false, err: String(e.message).split('\n')[0], detalle: pasos.slice() };
    }
  };
  const P = (x) => JSON.stringify(x);

  // Primer nivel: los controles a la vista en el taller en reposo (las piezas del catálogo no cuentan), como `barrer.cjs`.
  await abrir('?ejemplo=primera-biela');
  const primer = await page.evaluate(() => {
    const vis = (el) => { const q = el.getBoundingClientRect(); const s = getComputedStyle(el); return q.width > 0 && q.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && el.closest('[hidden]') === null; };
    return [...document.querySelectorAll('button, [role=button], [role=tab], input, select, textarea, a[href]')].filter((el) => vis(el) && !el.closest('.bl-paleta [data-pieza]') && !el.matches('[data-pieza]') && !el.closest('.bl-paleta [data-ensamble]')).map((el) => (el.getAttribute('aria-label') || el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 30));
  });

  await tarea('A-colocar', async () => {
    await abrir('?ejemplo=primera-biela');
    const n0 = (await g()).piezas.length;
    await tocar('[data-prueba="pieza-bloque"]', 'elegir Bloque');
    const q = await page.evaluate(() => window.__blocky.enPantalla('b1', 'y+'));
    if (!t.tactil) await page.mouse.move(q.x, q.y);
    await pt.tocar(q.x, q.y);
    pasos.push('tocar la unión libre');
    await esperar(500);
    if ((await g()).piezas.length === n0 && (await page.locator('[data-prueba="confirmar"]').isVisible().catch(() => false))) await tocar('[data-prueba="confirmar"]', 'Colocar');
    await fin('A-colocar', (await g()).piezas.length === n0 + 1);
  });
  await tarea('B-mover-rotar', async () => {
    await abrir('?ejemplo=primera-biela');
    const a = (await g()).piezas.find((x) => x.uid === 'p1');
    await tocarPieza('p1', 'tocar la pieza');
    if (!t.tactil) {
      await tecla('ArrowRight');
      await tecla('KeyY');
    } else {
      await arrastrarAsa('flechaX', 'arrastrar la flecha X');
      await arrastrarAsa('anilloY', 'arrastrar el anillo Y', true);
    }
    const d = (await g()).piezas.find((x) => x.uid === 'p1');
    await fin('B-mover-rotar', P(a.posicion) !== P(d.posicion) && P(a.rotacion) !== P(d.rotacion), { antes: [a.posicion, a.rotacion], despues: [d.posicion, d.rotacion] });
  });
  await tarea('C-esculpir', async () => {
    await abrir('?ejemplo=primera-biela');
    const a = P((await g()).piezas.find((x) => x.uid === 'p1'));
    await tocarPieza('p1', 'tocar el bloque');
    await tocar('[data-prueba="ctx-modelar"]', 'Modelar');
    // F11: sin pestaña Puntos; agarrar la esquina con Modelar en Forma la abre en el mismo gesto (BL-T10-CIERRE).
    // El punto se agarra en la escena (sus marcas salen con Puntos abierta) y se arrastra: una esquina que no cae en un asa del gizmo ni bajo la barra.
    const esquina = await page.evaluate(() => {
      const b = window.__blocky;
      const p = b.estado().grafo.piezas.find((x) => x.uid === 'p1');
      for (const sx of [1, -1]) for (const sy of [1, -1]) for (const sz of [1, -1]) {
        const q = b.via.aPantalla([p.posicion[0] + 0.25 * sx, p.posicion[1] + 0.25 * sy, p.posicion[2] + 0.25 * sz]);
        if (!b.escena.asaBajo(q.x, q.y) && document.elementFromPoint(q.x, q.y)?.id === 'bl-lienzo') return q;
      }
      return null;
    });
    if (!esquina) throw new Error('ninguna esquina libre');
    await pt.arrastrar(esquina.x, esquina.y, esquina.x, esquina.y - 40, 8);
    pasos.push('arrastrar un punto en la escena');
    await esperar(400);
    const d = P((await g()).piezas.find((x) => x.uid === 'p1'));
    await fin('C-esculpir', a !== d);
  });
  await tarea('D-unir', async () => {
    await abrir('?ejemplo=primera-biela');
    // Conectar desde la barra de la pieza A abre Unir con A como base; tocar B la pone de brazo.
    await tocarPieza('b1', 'tocar la pieza A');
    await tocar('[data-prueba="ctx-conectar"]', 'Conectar (barra)');
    await tocarPieza('c1', 'tocar la pieza B');
    if ((await page.getAttribute('[data-prueba="unir-tipo-bisagra"]', 'aria-checked').catch(() => null)) !== 'true') await tocar('[data-prueba="unir-tipo-bisagra"]', 'tipo Bisagra');
    await tocar('[data-prueba="unir-confirmar"]', 'Unir (confirmar)');
    const gg = await g();
    await fin('D-unir', gg.uniones.some((u) => u.tipo === 'bisagra' && [u.a.pieza, u.b.pieza].sort().join() === 'b1,c1'), { uniones: gg.uniones.map((u) => `${u.tipo}:${u.a.pieza}-${u.b.pieza}`) });
  });
  await tarea('E-grupo', async () => {
    await abrir('?ejemplo=primera-biela');
    await tocarPieza('p1', 'tocar la pieza 1');
    if (!t.tactil) await tocarPieza('d1', 'Mayús + clic en la pieza 2', true);
    else {
      await tocar('[data-prueba="ctx-elegirMas"]', 'Elegir más');
      await tocarPieza('d1', 'tocar la pieza 2');
    }
    const nombre = await page.locator('[data-prueba="panel-nombre"]').innerText().catch(() => '');
    const tipo = await page.evaluate(() => document.querySelector('[data-prueba="barra-contextual"]')?.dataset.tipo);
    await fin('E-grupo', tipo === 'varias' && /2/.test(nombre), { placa: nombre });
  });
  await tarea('F-regla', async () => {
    // BL-T9-CIERRE (BL-F9-VIVO, camino corto): la tarea empieza por la pieza, como las demás: tocar la bisagra · Ajustar · «＋ Regla con esta pieza»
    // (abre Lógica con la regla que ya apunta a la bisagra) · tecla 2 · alternada · objetivo + · Listo.
    await abrir('?ejemplo=primera-biela');
    await tocarPieza('m1', 'tocar la bisagra');
    await tocar('[data-prueba="ctx-ajustar"]', 'Ajustar');
    await tocar('[data-prueba="regla-con-pieza"]', '＋ Regla con esta pieza');
    await tocar('[data-a="grupo"][data-v="2"]', 'tecla 2');
    await tocar('[data-a="modoTecla"][data-v="alternada"]', 'alternada');
    await tocar('[data-a="paso"][data-c="objetivo"][data-v="1"]', 'objetivo + (un paso)');
    await tocar('[data-prueba="regla-listo"]', 'Listo');
    const lg = (await g()).logica;
    await fin('F-regla', !!lg && lg.bloques.some((x) => x.tipo === 'mover-actuador' && x.parametros.pieza === 'm1'));
  });
  await tarea('G-probar-volver', async () => {
    await abrir('?ejemplo=primera-biela');
    await tocar('[data-prueba="probar"]', 'Probar');
    await esperar(800);
    const m1 = await page.evaluate(() => window.__blocky.estado().modo);
    if (!t.tactil) await tecla('Escape');
    else await tocar('[data-prueba="volver"]', '◀ Taller');
    await esperar(300);
    const m2 = await page.evaluate(() => window.__blocky.estado().modo);
    await fin('G-probar-volver', m1 === 'manejo' && m2 === 'taller', { m1, m2 });
  });
  await ctx.close();
  const suma = Object.values(r).reduce((s, x) => s + x.pasos, 0);
  return { primerNivel: primer.length, primer, tareas: r, suma, errs };
}

async function medir(b) {
  const out = {};
  for (const t of MEDIDAS) {
    out[t.id] = await medirTamano(b, t);
    const m = out[t.id];
    console.log(`\n${t.id}: primer nivel ${m.primerNivel} · suma ${m.suma} pasos`);
    for (const [id, x] of Object.entries(m.tareas)) console.log(`  ${x.ok ? '✓' : '✗'} ${id}: ${x.pasos} — ${x.detalle.join(' · ')}${x.err ? ` (${x.err})` : ''}`);
  }
  return out;
}

(async () => {
  fs.mkdirSync(CAPTURAS, { recursive: true });
  const { createServer } = await import('vite');
  const servidor = await createServer({ root: RAIZ, logLevel: 'error', server: { port: PUERTO, strictPort: true, host: '127.0.0.1' } });
  await servidor.listen();
  const b = await chromium.launch();
  try {
    if (process.env.MEDIR) {
      const m = await medir(b);
      if (process.env.MEDIR !== '1') fs.writeFileSync(process.env.MEDIR, JSON.stringify(m, null, 1));
      return;
    }
    const solo = process.env.SOLO;
    for (const t of TAMANOS) if (!solo || t.id.startsWith(solo)) await recorrido(b, t);
    if (!solo || solo === 'telefono') await telefono(b);
  } finally {
    await b.close();
    await servidor.close();
  }
  console.log(fallas.length ? `\nFALLA: ${fallas.length} comprobación(es)` : '\nPASA');
  process.exit(fallas.length ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
