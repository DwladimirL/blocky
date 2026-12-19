// BL-VR-9 de punta a punta en Chromium (Playwright): Modelar · Malla · Cuchilla · Plano en el juego real.
// Tarea «cortar en plano»: en un Bloque ya colocado, cortarlo por la mitad con el plano del eje Y (lo de partida) y aplicar. Luego, «cortar con una línea»:
// en la vista de Frente, dos puntos (clics o toques; en el portátil, también flechas + Intro) y aplicar. Un toque, clic o tecla = 1 paso (regla de BL-P7).
// Comprueba en el grafo que la pieza pasó a malla y que el volumen bajó, y que no hubo errores de la página.
// Tamaños: 1280 × 800 ratón y teclado; 1024 × 1366 (iPad Air 13") con toque. Capturas en tests/capturas/corte-plano/.
// Uso: node tests/e2e/corte-plano.cjs   (levanta Vite en modo dev; no corre en el CI). SOLO=laptop o SOLO=ipad para un tamaño.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..');
const CAPTURAS = path.join(RAIZ, 'tests', 'capturas', 'corte-plano');
const PUERTO = 4253;
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const TAMANOS_TODOS = [
  { id: 'laptop-1280x800', w: 1280, h: 800, tactil: false },
  { id: 'ipad-1024x1366', w: 1024, h: 1366, tactil: true },
];
const TAMANOS = process.env.SOLO ? TAMANOS_TODOS.filter((t) => t.id.startsWith(process.env.SOLO)) : TAMANOS_TODOS;
const fallas = [];
function afirmar(cond, msg) {
  if (!cond) fallas.push(msg);
  console.log(`  ${cond ? '✓' : '✗'} ${msg}`);
}

async function tarea(nav, t) {
  console.log(`\n— ${t.id} (${t.tactil ? 'toque' : 'ratón y teclado'}) —`);
  const ctx = await nav.newContext({ viewport: { width: t.w, height: t.h }, hasTouch: t.tactil, isMobile: t.tactil, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const errores = [];
  page.on('pageerror', (e) => errores.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errores.push(m.text()));
  let pasos = [];
  const aP = (q) => page.evaluate((q) => window.__blocky.escena.aPantalla(q), q);
  const foto = (n) => page.screenshot({ path: path.join(CAPTURAS, `${t.id}-${n}.png`) });
  const sel = async (s, nota) => {
    const l = page.locator(`${s} >> visible=true`).first();
    try {
      if (t.tactil) await l.tap({ timeout: 5000 });
      else await l.click({ timeout: 5000 });
    } catch (e) {
      await foto(`error-${pasos.length}`);
      throw new Error(`${nota} (${s}): ${e.message.split('\n')[0]}`);
    }
    pasos.push(nota);
    await esperar(400);
  };
  const tecla = async (k, nota) => {
    await page.evaluate(() => document.activeElement?.blur());
    await page.keyboard.press(k);
    pasos.push(nota);
    await esperar(350);
  };
  const aplicar = (nota) => (t.tactil ? sel('[data-prueba="mod-aplicar"]', `Aplicar (${nota})`) : tecla('Enter', `Intro (${nota})`));
  const clic = async (q, nota) => {
    if (t.tactil) await page.touchscreen.tap(q.x, q.y);
    else {
      await page.mouse.move(q.x - 3, q.y);
      await page.mouse.move(q.x, q.y);
      await esperar(150);
      await page.mouse.click(q.x, q.y);
    }
    pasos.push(nota);
    await esperar(450);
  };
  /** El volumen de la malla de la pieza (m³), o null si no es malla. */
  const volumen = () =>
    page.evaluate(() => {
      const p = window.__blocky.estado().grafo.piezas[0];
      const m = p?.malla;
      if (!m) return null;
      const pos = new Map(m.vertices.map((v) => [v.id, v.p]));
      let v6 = 0;
      for (const c of m.caras) {
        const a = pos.get(c.v[0]);
        for (let i = 1; i + 1 < c.v.length; i++) {
          const b = pos.get(c.v[i]);
          const d = pos.get(c.v[i + 1]);
          v6 += a[0] * (b[1] * d[2] - b[2] * d[1]) - a[1] * (b[0] * d[2] - b[2] * d[0]) + a[2] * (b[0] * d[1] - b[1] * d[0]);
        }
      }
      return v6 / 6 / 1e9;
    });
  const preparar = async () => {
    await page.evaluate(() => {
      const g = structuredClone(window.__blocky.estado().grafo);
      g.piezas = [{ uid: 'bloque-c', tipo: 'bloque', posicion: [0, 0.25, 0], rotacion: [0, 0, 0], enGrilla: true }];
      g.uniones = [];
      g.controles = [];
      window.__blocky.f10.abrirGrafo(g);
      window.__blocky.f10.ponerEspejo(false);
      window.__blocky.tecnico.panel.fijarEncendido(false);
      window.__blocky.escena.verVistaLibre();
    });
    await esperar(1200);
    await page.keyboard.press('Escape');
    await esperar(300);
  };

  await page.goto(`http://127.0.0.1:${PUERTO}/`);
  await page.waitForFunction(() => !!window.__blocky?.f10, null, { timeout: 90000 });
  await esperar(1200);

  // — A. Corte plano por el eje Y (lo de partida). —
  await preparar();
  await clic(await aP([0.12, 0.5, 0.12]), 'clic en el Bloque');
  await sel('[data-prueba="ctx-modelar"]', 'Modelar');
  await sel('[data-prueba="hoja-pestana-malla"]', 'pestaña Malla');
  await sel('[data-prueba="mod-abrir-cuchilla"]', 'Cuchilla');
  const modo = await page.locator('[data-prueba="mod-op"]').first().getAttribute('data-modo');
  const lecturaA = await page.locator('[data-prueba="mod-lectura-op"]').first().textContent();
  const planoDibujado = await page.evaluate(() => (window.__blocky.escena.scene.getObjectByName('bl-corte-plano')?.children.length ?? 0) > 0);
  await foto('a-plano');
  await aplicar('corte plano');
  const vA = await volumen();
  const pasosA = pasos.length;
  console.log(`  A · ${pasosA} pasos: ${pasos.join(' · ')} · «${lecturaA}» · volumen 0,125 → ${vA?.toFixed(4)} m³`);
  afirmar(modo === 'plano', `la Cuchilla abre en modo Plano sin aristas elegidas (${modo})`);
  afirmar(planoDibujado, 'el plano y su flecha se dibujan en la escena');
  afirmar(vA !== null && Math.abs(vA - 0.0625) < 1e-4, `el corte plano deja la mitad del Bloque (${vA})`);
  await foto('a-final');

  // — B. Cortar con una línea en la vista de Frente. —
  pasos = [];
  await preparar();
  await clic(await aP([0.12, 0.5, 0.12]), 'clic en el Bloque');
  if (t.tactil) {
    await sel('[data-prueba="vistas"]', 'Vistas');
    await sel('[data-prueba="vista-frente"]', 'Frente');
  } else await tecla('1', 'tecla 1 (Frente)');
  await esperar(500);
  await sel('[data-prueba="ctx-modelar"]', 'Modelar');
  await sel('[data-prueba="hoja-pestana-malla"]', 'pestaña Malla');
  await sel('[data-prueba="mod-abrir-cuchilla"]', 'Cuchilla');
  await sel('[data-prueba="mod-plano-como-linea"]', 'Con una línea');
  // Una línea vertical a 150 mm del centro, hacia −X (a la izquierda en la pantalla, lejos de la hoja).
  await clic(await aP([-0.15, 0.05, 0.3]), 'primer punto');
  await clic(await aP([-0.15, 0.3, 0.3]), 'segundo punto');
  const ayuda = await page.locator('[data-prueba="mod-plano-ayuda"]').first().getAttribute('data-puntos');
  await foto('b-linea');
  await aplicar('cortar con línea');
  const vB = await volumen();
  console.log(`  B · ${pasos.length} pasos: ${pasos.join(' · ')} · volumen 0,125 → ${vB?.toFixed(4)} m³`);
  afirmar(ayuda === '2', `la hoja cuenta los dos puntos (${ayuda})`);
  afirmar(vB !== null && Math.abs(vB - 0.1) < 2e-3, `cortar con línea quita el lado chico (${vB})`);
  await foto('b-final');
  const pasosB = pasos.length;

  // — C. (Solo teclado) la misma línea con flechas + Intro. —
  let pasosC = null;
  if (!t.tactil) {
    pasos = [];
    await preparar();
    await clic(await aP([0.12, 0.5, 0.12]), 'clic en el Bloque');
    await tecla('1', 'tecla 1 (Frente)');
    await sel('[data-prueba="ctx-modelar"]', 'Modelar');
    await sel('[data-prueba="hoja-pestana-malla"]', 'pestaña Malla');
    await sel('[data-prueba="mod-abrir-cuchilla"]', 'Cuchilla');
    await sel('[data-prueba="mod-plano-como-linea"]', 'Con una línea');
    for (let i = 0; i < 3; i++) await tecla('ArrowLeft', '← (50 mm)');
    await tecla('Enter', 'Intro (fija el primer punto)');
    await tecla('ArrowDown', '↓ (50 mm)');
    await tecla('Enter', 'Intro (fija el segundo punto)');
    await tecla('Enter', 'Intro (corta)');
    const vC = await volumen();
    pasosC = pasos.length;
    console.log(`  C · ${pasosC} pasos: ${pasos.join(' · ')} · volumen 0,125 → ${vC?.toFixed(4)} m³`);
    afirmar(vC !== null && Math.abs(vC - 0.1) < 2e-3, `con flechas + Intro corta igual (${vC})`);
  }
  afirmar(errores.length === 0, `sin errores de la página${errores.length ? ': ' + errores[0] : ''}`);
  await ctx.close();
  return { pasosA, pasosB, pasosC };
}

(async () => {
  fs.mkdirSync(CAPTURAS, { recursive: true });
  const { createServer } = await import('vite');
  const sv = await createServer({ root: RAIZ, logLevel: 'error', server: { port: PUERTO, strictPort: true, host: '127.0.0.1' } });
  await sv.listen();
  const nav = await chromium.launch();
  const r = {};
  try {
    for (const t of TAMANOS) r[t.id] = await tarea(nav, t);
  } catch (e) {
    fallas.push(`se cortó: ${e.message.split('\n')[0]}`);
    console.log('  ✗ se cortó: ' + e.message.split('\n')[0]);
  }
  await nav.close();
  await sv.close();
  console.log(`\nPasos: ${Object.entries(r).map(([k, v]) => `${k} plano ${v.pasosA} · línea ${v.pasosB}${v.pasosC ? ` · línea con teclado ${v.pasosC}` : ''}`).join(' | ')}`);
  console.log(fallas.length ? `${fallas.length} fallas` : '✓ corte-plano: todo en verde');
  process.exit(fallas.length ? 1 : 0);
})();
