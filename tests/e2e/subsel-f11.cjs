// F11 · BL-T11-SUBSEL: elegir vértice, arista o cara de una pieza con malla y moverlos con el gizmo, en la app real (D-101, `Seleccion.md` v4, `Malla.md`
// MV1–MV6, `Gizmo.md` v4). En 1280 × 800 con ratón y teclado y en 1024 × 1366 con toque (iPad Air 13" vertical):
// - un Bloque pasado a malla, elegido, con Modelar abierto; tocar su cara de arriba la elige (`data-sub=cara`, placa «Cara de arriba · Bloque · 500 × 500 mm»);
// - el gizmo de la cara la sube de a 10 mm (flecha ↑ con teclado, la flecha Y con el dedo); la malla cambia, los convexos llegan fuera del cuadro y un solo
//   Deshacer la devuelve;
// - la clase Vértice (tecla V con teclado; acción `subelementoVertice` con toque hasta que exista el segmento) y tocar una esquina elige el vértice; Mayús + clic suma otro;
//   Alt + clic en una arista elige toda la vuelta (teclado); Esc suelta el subelemento y deja la pieza con Modelar abierto;
// - una pieza sin malla sigue como en F9: Modelar · Puntos con v0 en «Más» y el gizmo del punto (lo que `cierre-f9-t3` no llega a abrir).
// Capturas en tests/capturas/subsel-f11/. Uso: node tests/e2e/subsel-f11.cjs   (levanta Vite en desarrollo; no corre en el CI)
const { chromium } = require('playwright');
const { tocarEsquina } = require('./f9-hojas.cjs');
/** La clase de subelemento: con teclado, la tecla de `TECLAS_F11` (y no abre la Vía ni mueve la cámara); con toque, la acción (el segmento es de la hoja Malla). */
async function claseSub(page, tactil, tecla, boton) {
  if (tactil) return page.evaluate((b) => window.__blocky.entrada.pulsarUnaVez(b, 'toque'), boton);
  await page.keyboard.press(tecla);
  await new Promise((r) => setTimeout(r, 150));
  const via = await page.evaluate(() => window.__blocky.estado().modo === 'via');
  if (via) throw new Error(`la tecla ${tecla} abrió el modo Vía en vez de elegir la clase`);
}
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..');
const CAPTURAS = path.join(RAIZ, 'tests', 'capturas', 'subsel-f11');
const PUERTO = 4237;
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
];

function puntero(page, cdp, tactil) {
  const toque = (tipo, x, y) => cdp.send('Input.dispatchTouchEvent', { type: tipo, touchPoints: tipo === 'touchEnd' ? [] : [{ x, y, id: 1, radiusX: 4, radiusY: 4, force: 1 }] });
  return {
    async tocar(x, y, mod) {
      if (!tactil) {
        if (mod) await page.keyboard.down(mod);
        await page.mouse.click(x, y);
        if (mod) await page.keyboard.up(mod);
        return;
      }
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
const aPantalla = (page, p) => page.evaluate((q) => window.__blocky.escena.aPantalla(q), p);
const asaBajo = (page, x, y) => page.evaluate(([a, b]) => window.__blocky.escena.asaBajo(a, b), [x, y]);
const sub = (page) => page.evaluate(() => ({ clase: window.__blocky.escena.lienzo.dataset.sub ?? null, n: Number(window.__blocky.escena.lienzo.dataset.n ?? 0) }));
const placa = (page) => page.evaluate(() => [...document.querySelectorAll('.bl-ctx-nom, [data-prueba="placa-nombre"]')].map((e) => e.textContent).join(' | '));
const gizmo = (page) =>
  page.evaluate(() => {
    const d = window.__blocky.escena.gizmoDibujado;
    return d ? { centro: { ...d.centro }, radioPx: d.radioPx, objetivo: d.objetivo, asas: d.asas.filter((a) => a.visible).map((a) => ({ id: a.id, x: a.x, y: a.y })) } : null;
  });
const v = (m, id) => m.vertices.find((x) => x.id === id).p;

/**
 * Tocar un punto del mundo. Con el ratón, primero se pasa por encima y se espera: la zona libre de la escena (y con ella la cámara) se acomoda al pasar el
 * puntero por la hoja; después se vuelve a medir dónde cae el punto.
 */
async function tocarMundo(page, p, punto, tactil, mod) {
  let s = await aPantalla(page, punto);
  if (!tactil) {
    await page.mouse.move(s.x, s.y, { steps: 4 });
    await esperar(400);
    s = await aPantalla(page, punto);
  }
  await p.tocar(s.x, s.y, mod);
  return s;
}

/** Un punto del mundo en pantalla que no cae en un asa del gizmo: prueba el punto y, si hace falta, otros cerca sobre la misma cara. */
async function sinAsa(page, candidatos) {
  for (const c of candidatos) {
    const s = await aPantalla(page, c);
    if (!(await asaBajo(page, s.x, s.y))) return s;
  }
  return aPantalla(page, candidatos[0]);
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

  await page.goto(BASE);
  await page.waitForFunction(() => window.__blocky, null, { timeout: 30000 });
  await esperar(600);
  // Un Bloque de 0,5 m pasado a malla (la operación que lo pasa es de OPS/HOJAS): se abre como un plano, sin contar pasos.
  await page.evaluate(async () => {
    const { mallaCaja } = await import('/src/contratos/ejemplos/malla.ts');
    const g = { nombre: 'Prueba F11', piezas: [{ uid: 'm1', tipo: 'bloque', posicion: [0, 0.25, 0], rotacion: [0, 0, 0], enGrilla: true, malla: mallaCaja(500, 500, 500) }], uniones: [], cables: [], controles: [] };
    window.__blocky.f10.abrirGrafo(g);
  });
  await esperar(500);
  const c = await aPantalla(page, [0, 0.25, 0]);
  await p.tocar(c.x, c.y);
  await esperar(300);
  await p.boton('[data-prueba="ctx-modelar"]');
  await esperar(300);
  const sel0 = await page.evaluate(() => window.__blocky.estado().seleccion);
  afirmar(sel0.herramienta === 'modelar' && sel0.seleccion.tipo === 'pieza', `Modelar abierto sobre el Bloque con malla (${sel0.herramienta}/${sel0.seleccion.tipo})`);

  // 1. La cara de arriba (MV3): la clase Cara (segmento o C: acción `subelementoCara`) y tocarla.
  await claseSub(page, t.tactil, 'KeyC', 'subelementoCara');
  await esperar(200);
  const arriba = await sinAsa(page, [[0.15, 0.5, -0.15], [-0.15, 0.5, 0.15], [0.15, 0.5, 0.15], [-0.15, 0.5, -0.15]]);
  await p.tocar(arriba.x, arriba.y);
  await esperar(300);
  let s = await sub(page);
  afirmar(s.clase === 'cara' && s.n === 1, `tocar la cara de arriba la elige (data-sub=${s.clase}, n=${s.n})`);
  const pl = await placa(page);
  afirmar(/Cara de arriba · Bloque · 500 × 500 mm/.test(pl), `la placa dice clase, pieza y medida («${pl}»)`);
  let gz = await gizmo(page);
  afirmar(gz?.objetivo === 'punto' && gz.asas.some((a) => a.id === 'anilloX'), `gizmo de punto con anillos para la cara (${gz?.objetivo}, ${gz?.asas.map((a) => a.id).join(' ')})`);
  await foto('1-cara');

  // 2. Subirla 10 mm (MV5): teclado ↑ o la flecha Y con el dedo.
  const antes = await pieza(page, 'm1');
  if (!t.tactil) {
    await page.keyboard.press('ArrowUp');
    await esperar(300);
  } else {
    const fy = gz?.asas.find((a) => a.id === 'flechaY');
    if (fy && gz) {
      const dx = fy.x - gz.centro.x;
      const dy = fy.y - gz.centro.y;
      const n = Math.hypot(dx, dy) || 1;
      // Un arrastre corto: un paso de 10 mm o algunos más.
      await p.arrastrar(fy.x, fy.y, fy.x + (dx / n) * 12, fy.y + (dy / n) * 12, 6);
      await esperar(300);
    }
  }
  const subida = await pieza(page, 'm1');
  const dy = subida.malla ? v(subida.malla, 7)[1] - v(antes.malla, 7)[1] : 0;
  afirmar(dy >= 10 && dy % 10 === 0 && v(subida.malla, 0)[1] === v(antes.malla, 0)[1], `el gizmo sube la cara de a 10 mm (vértice 7: Y ${v(antes.malla, 7)[1]} → ${subida.malla ? v(subida.malla, 7)[1] : '—'} mm; la de abajo quieta)`);
  await page.waitForFunction(() => !!window.__blocky.estado().grafo.piezas[0].malla?.convexos?.length, null, { timeout: 5000 }).catch(() => {});
  const conConv = await pieza(page, 'm1');
  afirmar((conConv.malla?.convexos?.length ?? 0) > 0, `los convexos llegan después de soltar (${conConv.malla?.convexos?.length ?? 0} convexos)`);
  s = await sub(page);
  afirmar(s.clase === 'cara', 'la cara sigue elegida tras mover (ids estables)');
  await foto('2-subida');
  // Un solo paso de deshacer.
  if (!t.tactil) await page.keyboard.press('Control+z');
  else await p.boton('[data-prueba="deshacer"]');
  await esperar(300);
  const deshecha = await pieza(page, 'm1');
  afirmar(v(deshecha.malla, 7)[1] === v(antes.malla, 7)[1], `un Deshacer la devuelve (Y ${v(deshecha.malla, 7)[1]} mm)`);

  // 3. Vértice (MV1): la clase y tocar una esquina; Mayús + clic suma otro (teclado).
  await claseSub(page, t.tactil, 'KeyV', 'subelementoVertice');
  // La cámara del taller termina su movimiento (tras Deshacer) antes de medir dónde cae la esquina.
  await esperar(900);
  s = await sub(page);
  afirmar(s.clase === null, `la clase Vértice suelta la cara (data-sub=${s.clase})`);
  await tocarMundo(page, p, [0.25, 0.5, 0.25], t.tactil);
  await esperar(300);
  s = await sub(page);
  afirmar(s.clase === 'vertice' && s.n === 1, `tocar una esquina elige el vértice (data-sub=${s.clase})`);
  const plV = await placa(page);
  afirmar(/Vértice · Bloque · X 250 · Y 500 · Z 250 mm/.test(plV), `la placa del vértice («${plV}»)`);
  gz = await gizmo(page);
  afirmar(gz?.objetivo === 'punto' && !gz.asas.some((a) => a.id.startsWith('anillo')), 'el gizmo del vértice solo mueve (sin anillos)');
  await foto('3-vertice');
  if (!t.tactil) {
    await tocarMundo(page, p, [-0.25, 0.5, 0.25], t.tactil, 'Shift');
    await esperar(300);
    s = await sub(page);
    afirmar(s.clase === 'vertice' && s.n === 2, `Mayús + clic suma otro vértice (n=${s.n})`);
    // Alt + clic en una arista: toda la vuelta.
    await claseSub(page, t.tactil, 'KeyA', 'subelementoArista');
    await esperar(200);
    const borde = await sinAsa(page, [[0.25, 0.5, 0.1], [0.25, 0.5, -0.1], [0.1, 0.5, 0.25]]);
    await p.tocar(borde.x, borde.y, 'Alt');
    await esperar(300);
    s = await sub(page);
    afirmar(s.clase === 'arista' && s.n === 4, `Alt + clic en una arista elige toda la vuelta (n=${s.n})`);
    await foto('4-vuelta');
  }
  // 4. Esc suelta el subelemento y deja la pieza con Modelar (con toque, «◀»/✕ no aplica: la acción subirNivel).
  if (!t.tactil) await page.keyboard.press('Escape');
  else await page.evaluate(() => window.__blocky.entrada.pulsarUnaVez('subirNivel', 'toque'));
  await esperar(300);
  s = await sub(page);
  const sel1 = await page.evaluate(() => window.__blocky.estado().seleccion);
  afirmar(s.clase === null && sel1.herramienta === 'modelar' && sel1.seleccion.tipo === 'pieza', `Esc suelta el subelemento y queda la pieza con Modelar (${sel1.seleccion.tipo}/${sel1.herramienta})`);

  // 5. Una pieza sin malla sigue como en F9: Modelar · Puntos, v0 en «Más» (BL-T10-CIERRE) y el gizmo del punto (los 6 ✗ de cierre-f9-t3).
  await page.goto(`${BASE}?ejemplo=primera-biela`);
  await page.waitForFunction(() => window.__blocky, null, { timeout: 30000 });
  await esperar(800);
  const pc = await page.evaluate(() => window.__blocky.enPantalla('p1'));
  await p.tocar(pc.x, pc.y);
  await esperar(300);
  await p.boton('[data-prueba="ctx-modelar"]');
  await esperar(250);
  // F11 (BL-P9, BL-T11-HOJAS): Modelar ya no tiene la pestaña Puntos; los puntos se abren tocando una esquina con Modelar en Forma.
  await tocarEsquina(page, t.tactil, 'p1');
  await esperar(250);
  if (!(await page.isVisible('[data-prueba="punto-v0"]')) && (await page.locator('[data-prueba="hoja-mas"]:visible').count()) > 0) {
    await p.boton('[data-prueba="hoja-mas"]:visible');
    await esperar(200);
  }
  if (await page.isVisible('[data-prueba="punto-v0"]')) await p.boton('[data-prueba="punto-v0"]');
  await esperar(250);
  gz = await gizmo(page);
  afirmar(gz?.objetivo === 'punto', `sin malla, v0 (en «Más» de Puntos) deja el gizmo del punto (${gz?.objetivo ?? 'sin gizmo'})`);
  s = await sub(page);
  afirmar(s.clase === null, 'sin malla no hay subelementos');

  afirmar(errores.length === 0, `sin errores en la consola${errores.length ? ': ' + errores.slice(0, 3).join(' | ') : ''}`);
  await ctx.close();
}

(async () => {
  fs.mkdirSync(CAPTURAS, { recursive: true });
  const { createServer } = await import('vite');
  const servidor = await createServer({ root: RAIZ, logLevel: 'error', server: { port: PUERTO, strictPort: true, host: '127.0.0.1' } });
  await servidor.listen();
  const b = await chromium.launch();
  try {
    for (const t of TAMANOS) await recorrido(b, t);
  } finally {
    await b.close();
    await servidor.close();
  }
  console.log(fallas.length ? `\nFALLA: ${fallas.length} comprobación(es)` : '\nPASA');
  process.exit(fallas.length ? 1 : 0);
})();
