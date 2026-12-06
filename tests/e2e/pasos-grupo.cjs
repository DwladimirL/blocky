// F10 (BL-T10-PASOS) de punta a punta en Chromium (Playwright): «Más» · Mover de a de lo unido. Se elige lo unido de la biela de ejemplo, se abre «Más»,
// se elige 0,25 m (botón) y 1,3 m (campo libre, con coma y Enter o «Listo») y se mueve con la flecha del teclado (laptop) y con el asa del gizmo (las dos):
// la posición sale de `__blocky.estado()` y cada movimiento es el paso elegido (o un múltiplo, con el asa). Revisa zonas de toque de 44 px y que Enter en
// el campo no llegue al juego. Tamaños: 1280 × 800 con teclado y ratón; 1024 × 1366 (iPad Air 13" vertical) con toque. Capturas en tests/capturas/pasos-grupo/.
// Uso: npm run pasos-grupo   (construye y sirve con `vite preview`; no corre en el CI)
const { chromium } = require('playwright');
const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { elegirTodo } = require('./f9-hojas.cjs');

const RAIZ = path.resolve(__dirname, '..', '..');
const CAPTURAS = path.join(RAIZ, 'tests', 'capturas', 'pasos-grupo');
const PUERTO = 4231;
const URL_JUEGO = `http://localhost:${PUERTO}/?ejemplo=primera-biela`;
const fallas = [];
const errores = [];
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

function construir() {
  const r = spawnSync(process.execPath, [path.join(RAIZ, 'node_modules', 'vite', 'bin', 'vite.js'), 'build'], { cwd: RAIZ, stdio: 'pipe' });
  if (r.status !== 0) throw new Error('vite build falló:\n' + r.stdout + r.stderr);
}

async function servir() {
  const p = spawn(process.execPath, [path.join(RAIZ, 'node_modules', 'vite', 'bin', 'vite.js'), 'preview', '--port', String(PUERTO), '--strictPort'], { cwd: RAIZ, stdio: 'pipe' });
  for (let i = 0; i < 50; i++) {
    try {
      if ((await fetch(URL_JUEGO)).ok) return p;
    } catch {}
    await esperar(200);
  }
  throw new Error('vite preview no arrancó');
}

const elegidas = (page) =>
  page.evaluate(() => {
    const s = window.__blocky.estado().seleccion.seleccion;
    return s.tipo === 'grupo' || s.tipo === 'varias' ? s.piezas : [];
  });
const posiciones = (page, uids) => page.evaluate((us) => us.map((u) => window.__blocky.estado().grafo.piezas.find((p) => p.uid === u).posicion.slice()), uids);
const gizmo = (page) =>
  page.evaluate(() => {
    const d = window.__blocky.escena.gizmoDibujado;
    return d ? { centro: { ...d.centro }, asas: d.asas.filter((a) => a.visible).map((a) => ({ id: a.id, x: a.x, y: a.y })) } : null;
  });

/** Cuánto se movieron todas las elegidas: el mismo vector para todas (si no, null) y su largo, en m. */
function desplazamiento(antes, despues) {
  const d0 = despues[0].map((v, k) => v - antes[0][k]);
  const iguales = despues.every((p, i) => p.every((v, k) => Math.abs(v - antes[i][k] - d0[k]) < 1e-6));
  return iguales ? Math.hypot(...d0) : null;
}
const multiplo = (d, paso) => d !== null && d > 1e-6 && Math.abs(d / paso - Math.round(d / paso)) < 1e-6;

async function recorrido(page, cdp, t) {
  const toque = (tipo, x, y) => cdp.send('Input.dispatchTouchEvent', { type: tipo, touchPoints: tipo === 'touchEnd' ? [] : [{ x, y, id: 1, radiusX: 4, radiusY: 4, force: 1 }] });
  const tocar = async (sel) => {
    const l = page.locator(`${sel} >> visible=true`).first();
    if (t.tactil) await l.tap();
    else await l.click();
    await esperar(200);
  };
  const arrastrar = async (x0, y0, x1, y1, pasos = 14) => {
    if (!t.tactil) {
      await page.mouse.move(x0, y0);
      await page.mouse.down();
      for (let i = 1; i <= pasos; i++) await page.mouse.move(x0 + ((x1 - x0) * i) / pasos, y0 + ((y1 - y0) * i) / pasos);
      await esperar(60);
      await page.mouse.up();
    } else {
      await toque('touchStart', x0, y0);
      for (let i = 1; i <= pasos; i++) {
        await esperar(16);
        await toque('touchMove', x0 + ((x1 - x0) * i) / pasos, y0 + ((y1 - y0) * i) / pasos);
      }
      await esperar(60);
      await toque('touchEnd', x1, y1);
    }
    await esperar(300);
  };
  const foto = (n) => page.screenshot({ path: path.join(CAPTURAS, `${t.id}-${n}.png`) });
  const abrirMas = async () => {
    if (!(await page.isVisible('[data-prueba="ctx-fila-paso-mover"]'))) await tocar('[data-prueba="ctx-mas"]');
  };
  /** Arrastra la flecha del gizmo hacia afuera ~2,6 veces el radio del asa; devuelve cuánto se movió lo elegido. */
  const conAsa = async (uids, px = 160) => {
    // El menú «Más» abierto puede tapar el asa: se cierra con su botón.
    if (await page.isVisible('[data-prueba="ctx-fila-paso-mover"]')) await tocar('[data-prueba="ctx-mas"]');
    await esperar(200);
    // Encuadrar lo elegido (F) para que el gizmo quede a la vista después de moverlo lejos.
    await page.focus('#bl-lienzo').catch(() => undefined);
    await page.keyboard.press('KeyF');
    await esperar(600);
    const gz = await gizmo(page);
    const f = gz?.asas.find((a) => a.id.startsWith('flecha'));
    if (!f) return { d: null, asa: 'sin flecha' };
    const antes = await posiciones(page, uids);
    const dx = f.x - gz.centro.x;
    const dy = f.y - gz.centro.y;
    let n = Math.hypot(dx, dy) || 1;
    // Hacia el lado que queda dentro de la ventana (el dedo que sale del marco cancela el arrastre).
    const v = page.viewportSize();
    const fuera = (k) => f.x + (dx / k) * px < 10 || f.x + (dx / k) * px > v.width - 10 || f.y + (dy / k) * px < 10 || f.y + (dy / k) * px > v.height - 10;
    if (fuera(n)) n = -n;
    const encima = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.id || document.elementFromPoint(x, y)?.className?.toString() || '', [f.x, f.y]);
    await arrastrar(f.x, f.y, f.x + (dx / n) * px, f.y + (dy / n) * px);
    return { d: desplazamiento(antes, await posiciones(page, uids)), asa: `${f.id} sobre ${encima}` };
  };
  const conFlecha = async (uids, tecla = 'ArrowRight') => {
    const antes = await posiciones(page, uids);
    await page.focus('#bl-lienzo').catch(() => undefined);
    await page.keyboard.press(tecla);
    await esperar(300);
    return desplazamiento(antes, await posiciones(page, uids));
  };

  await elegirTodo(page, t.tactil);
  const uids = await elegidas(page);
  afirmar(uids.length >= 2, `lo unido elegido (${uids.length} piezas)`);

  // Sin elegir paso: 0,5 m (la celda).
  if (!t.tactil) {
    const d = await conFlecha(uids);
    afirmar(d !== null && Math.abs(d - 0.5) < 1e-6, `por defecto la flecha mueve 0,5 m (${d})`);
  }

  // «Más» · Mover de a: la fila, sus botones y el campo de 44 px o más.
  await abrirMas();
  const fila = await page.evaluate(() => {
    const f = document.querySelector('[data-prueba="ctx-fila-paso-mover"]');
    const ctrls = f ? [...f.querySelectorAll('button, input')].map((b) => ({ p: b.dataset.prueba, h: Math.round(b.getBoundingClientRect().height), w: Math.round(b.getBoundingClientRect().width), pres: b.getAttribute('aria-pressed') })) : [];
    return { ctrls, texto: f?.textContent ?? '' };
  });
  afirmar(fila.ctrls.length === 5, `la fila «Mover de a» tiene 4 botones y el campo (${fila.ctrls.map((c) => c.p).join(', ')})`);
  afirmar(fila.ctrls.every((c) => c.h >= 44 && c.w >= 44), `zonas de toque ≥ 44 px (${fila.ctrls.map((c) => `${c.w}×${c.h}`).join(' ')})`);
  afirmar(fila.ctrls.find((c) => c.p === 'ctx-paso-mover-0.5')?.pres === 'true', '0,5 m marcado por defecto');
  await foto('1-mas');

  // 0,25 m con el botón.
  await tocar('[data-prueba="ctx-paso-mover-0.25"]');
  afirmar((await page.getAttribute('[data-prueba="ctx-paso-mover-0.25"]', 'aria-pressed')) === 'true', '0,25 m queda marcado');
  await foto('2-elegido-025');
  if (!t.tactil) {
    const d = await conFlecha(uids);
    afirmar(d !== null && Math.abs(d - 0.25) < 1e-6, `la flecha del teclado mueve 0,25 m (${d})`);
  }
  let a = await conAsa(uids);
  afirmar(multiplo(a.d, 0.25), `el asa ${a.asa} mueve en pasos de 0,25 m (${a.d})`);
  await foto('3-movido-025');

  // 1,3 m libre, con coma.
  await abrirMas();
  const campo = page.locator('[data-prueba="ctx-paso-mover-libre"] >> visible=true').first();
  const s0 = JSON.stringify(await elegidas(page));
  const p0 = await posiciones(page, uids);
  if (t.tactil) {
    await campo.tap();
    await campo.fill('1,3');
    await campo.evaluate((el) => el.blur());
  } else {
    await campo.click();
    await campo.fill('');
    await page.keyboard.type('1,3');
    await page.keyboard.press('Enter');
  }
  await esperar(300);
  afirmar(JSON.stringify(await elegidas(page)) === s0 && desplazamiento(p0, await posiciones(page, uids)) === 0, 'escribir y Enter en el campo no llega al juego (nada se mueve ni se suelta)');
  await abrirMas();
  const marcados = await page.evaluate(() => [...document.querySelectorAll('[data-ctx="paso-mover"][aria-pressed="true"]')].length);
  afirmar(marcados === 0, 'con 1,3 m libre ningún botón queda marcado');
  afirmar((await page.inputValue('[data-prueba="ctx-paso-mover-libre"] >> visible=true')) === '1,3', 'el campo dice 1,3');
  const avisos = await page.evaluate(() => [...document.querySelectorAll('.bl-aviso, [role=status]')].map((x) => x.textContent).join(' | '));
  afirmar(/1,3 m/.test(avisos), `el aviso lo dice con unidad (${avisos.slice(0, 120)})`);
  await foto('4-libre-13');
  if (!t.tactil) {
    const d = await conFlecha(uids, 'ArrowLeft');
    afirmar(d !== null && Math.abs(d - 1.3) < 1e-6, `la flecha mueve 1,3 m (${d})`);
  }
  a = await conAsa(uids, 480);
  afirmar(multiplo(a.d, 1.3), `el asa ${a.asa} mueve en pasos de 1,3 m (${a.d})`);
  await foto('5-movido-13');

  // Una pieza sola sigue en 0,5 m.
  const pz = await page.evaluate(() => window.__blocky.escena.gizmoDibujado?.objetivo ?? null);
  afirmar(pz === 'grupo', `el gizmo es el de lo unido (${pz})`);
}

(async () => {
  fs.mkdirSync(CAPTURAS, { recursive: true });
  for (const f of fs.readdirSync(CAPTURAS)) if (f.endsWith('.png')) fs.unlinkSync(path.join(CAPTURAS, f));
  construir();
  const servidor = await servir();
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  try {
    for (const t of TAMANOS) {
      console.log(`\n== ${t.id} ==`);
      const ctx = await browser.newContext({ viewport: { width: t.w, height: t.h }, deviceScaleFactor: 1, hasTouch: t.tactil, isMobile: false });
      const page = await ctx.newPage();
      page.on('pageerror', (e) => errores.push(`${t.id}: ${e.message}`));
      page.on('console', (m) => m.type() === 'error' && errores.push(`${t.id} consola: ${m.text()}`));
      await page.goto(URL_JUEGO);
      await page.waitForFunction(() => window.__blocky, null, { timeout: 30000 });
      await esperar(800);
      const cdp = await ctx.newCDPSession(page);
      try {
        await recorrido(page, cdp, t);
      } catch (e) {
        fallas.push(`${t.id}: ${e.message}`);
        console.log('  ✗ ' + e.message);
        await page.screenshot({ path: path.join(CAPTURAS, `${t.id}-FALLA.png`) }).catch(() => {});
      }
      await ctx.close();
    }
  } finally {
    await browser.close();
    servidor.kill();
  }
  for (const e of errores) console.log('  ! ' + e);
  console.log(`\n${fallas.length + errores.length === 0 ? 'VERDE' : 'ROJO'} · ${fallas.length} fallas, ${errores.length} errores`);
  fs.writeFileSync(path.join(CAPTURAS, 'resultados.json'), JSON.stringify({ fallas, errores }, null, 2));
  process.exit(fallas.length + errores.length ? 1 : 0);
})();
