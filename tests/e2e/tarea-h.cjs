// Tarea H (criterio 20 de F10), redefinida por Wlady (pregunta 1 de BL-F10-VIVO, opción a): desde el taller vacío, con el espejo, un chasis de
// 2 Bloques (uno detrás del otro; con sus gemelos, un chasis de 1 × 1 m), un punto esculpido y 2 ruedas en el costado izquierdo (las gemelas van solas al derecho). Un toque, clic,
// tecla o arrastre = 1 paso. Comprueba el resultado: 2 Bloques, un punto movido, 4 ruedas con bisagra, simétricas en X.
// Tamaños: 1280 × 800 ratón y teclado; 1024 × 1366 y 1366 × 1024 (iPad Air 13") con toque. Capturas en tests/capturas/tarea-h/.
// Uso: npm run tarea-h   (levanta Vite en modo dev; no corre en el CI)
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..');
const CAPTURAS = path.join(RAIZ, 'tests', 'capturas', 'tarea-h');
const PUERTO = 4249;
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
// Metas: 11 con teclado; 15 con el dedo (la acordada al cerrar F10; antes decía 14).
const TAMANOS_TODOS = [
  { id: 'laptop-1280x800', w: 1280, h: 800, tactil: false, meta: 11 },
  { id: 'ipad-1024x1366', w: 1024, h: 1366, tactil: true, meta: 15 },
  { id: 'ipad-1366x1024', w: 1366, h: 1024, tactil: true, meta: 15 },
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
  const cdp = await ctx.newCDPSession(page);
  const errores = [];
  page.on('pageerror', (e) => errores.push(e.message));
  const pasos = [];
  const est = () => page.evaluate(() => window.__blocky.estado());
  const aP = (q) => page.evaluate((q) => window.__blocky.escena.aPantalla(q), q);
  const sel = async (s, nota) => {
    const l = page.locator(`${s} >> visible=true`).first();
    if (t.tactil) await l.tap({ timeout: 5000 });
    else await l.click({ timeout: 5000 });
    pasos.push(nota);
    await esperar(400);
  };
  const tecla = async (k, nota) => {
    await page.evaluate(() => document.activeElement?.blur());
    await page.keyboard.press(k);
    pasos.push(nota);
    await esperar(350);
  };
  const clic = async (q, nota) => {
    if (t.tactil) await page.touchscreen.tap(q.x, q.y);
    else {
      await page.mouse.move(q.x - 3, q.y);
      await page.mouse.move(q.x, q.y);
      await esperar(200);
      await page.mouse.click(q.x, q.y);
    }
    pasos.push(nota);
    await esperar(450);
  };
  const arrastrar = async (a, b, nota) => {
    if (!t.tactil) {
      await page.mouse.move(a.x, a.y);
      await page.mouse.down();
      for (let i = 1; i <= 10; i++) await page.mouse.move(a.x + ((b.x - a.x) * i) / 10, a.y + ((b.y - a.y) * i) / 10);
      await page.mouse.up();
    } else {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: a.x, y: a.y, id: 1 }] });
      for (let i = 1; i <= 10; i++) {
        await esperar(16);
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: a.x + ((b.x - a.x) * i) / 10, y: a.y + ((b.y - a.y) * i) / 10, id: 1 }] });
      }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    }
    pasos.push(nota);
    await esperar(450);
  };
  /** Pone la pieza que se está colocando donde se toca: con el dedo, el toque apunta y «Colocar» la pone (2 pasos). */
  const poner = async (q, nota) => {
    await clic(q, nota);
    if (t.tactil) await sel('[data-prueba="confirmar"]', 'Colocar');
  };
  const foto = (n) => page.screenshot({ path: path.join(CAPTURAS, `${t.id}-${n}.png`) });

  await page.goto(`http://127.0.0.1:${PUERTO}/`);
  await page.waitForFunction(() => !!window.__blocky?.f10, null, { timeout: 90000 });
  await esperar(1200);
  await page.evaluate(() => {
    const g = structuredClone(window.__blocky.estado().grafo);
    g.piezas = [];
    g.uniones = [];
    g.controles = [];
    window.__blocky.f10.abrirGrafo(g);
    window.__blocky.f10.ponerEspejo(false);
    window.__blocky.tecnico.panel.fijarEncendido(false);
  });
  await esperar(600);
  await page.keyboard.press('Escape');
  await esperar(300);

  // 1. El espejo: M con el teclado; con el dedo, en la hoja de colocar (después de tocar Bloque).
  if (!t.tactil) await tecla('KeyM', 'M (espejo)');
  await sel('[data-prueba="pieza-bloque"]', 'Bloque en la paleta');
  if (t.tactil) {
    // F16: en la barra de la mano, el espejo está en «Más».
    await sel('[data-prueba="mano-mas-boton"]', 'Más (barra de la mano)');
    await sel('[data-prueba="colocar-espejo"]', '⇋ Espejo');
  }
  // 2. El chasis: dos Bloques en el suelo, uno detrás del otro, a la izquierda (X+); con el espejo, sus gemelos a la derecha (1 × 1 m).
  // El primero en el suelo; el segundo en la cara de atrás del primero (con piezas, una pieza nueva se une a una cara, no va suelta al suelo).
  await esperar(800);
  await poner(await aP([0.25, 0, 0.25]), 'el suelo');
  await esperar(1200); // la cámara se acomoda a lo puesto
  // F16: con el dedo, la pieza se lleva arrastrando y al soltarla encaja sola (sin «Colocar»), y la mano queda vacía.
  if (t.tactil) await arrastrar(await aP([0.25, 0.5, 0.25]), await aP([0.25, 0.25, -0.001]), 'arrastra el Bloque hasta la cara de atrás del otro y suelta');
  else await poner(await aP([0.25, 0.25, -0.001]), 'la cara de atrás del Bloque');
  let g = (await est()).grafo;
  const bloques = g.piezas.filter((p) => p.tipo === 'bloque');
  if (!t.tactil) await tecla('Escape', 'Esc (soltar Bloque)');
  // 3. Un punto: el de arriba, adelante a la izquierda, del Bloque de adelante, hacia abajo (la cuña). Elegir · Modelar · Puntos · arrastrar.
  const ade = bloques.find((b) => b.posicion[2] > 0 && b.posicion[0] > 0) ?? bloques[0];
  if (ade) {
    await esperar(1000);
    await clic(await aP([ade.posicion[0], ade.posicion[1] + 0.25, ade.posicion[2]]), 'toca el Bloque de adelante');
    await sel('[data-prueba="ctx-modelar"]', 'Modelar');
    // BL-T10-CIERRE: con Modelar en «Forma», agarrar una esquina pasa a «Puntos» en el mismo gesto (sin tocar la pestaña).
    const esquina = await page.evaluate((p) => {
      const b = window.__blocky;
      // Las esquinas de arriba del costado de afuera.
      // Lejos del centro del gizmo (a menos de 24 px, el toque es del gizmo y el punto que se toma puede ser otro).
      const g = b.escena.gizmoDibujado;
      for (const c of [[p[0] + 0.25, p[1] + 0.25, p[2] - 0.25], [p[0] + 0.25, p[1] + 0.25, p[2] + 0.25]]) {
        const q = b.escena.aPantalla(c);
        const lejos = !g || Math.hypot(q.x - g.centro.x, q.y - g.centro.y) > 24;
        if (lejos && document.elementFromPoint(q.x, q.y)?.id === "bl-lienzo" && !b.escena.asaBajo(q.x, q.y)) return { ...q, c };
      }
      return null;
    }, ade.posicion);
    if (esquina) {
      // Hacia donde se ve 20 cm más abajo, por la arista vertical (40 px fijos lo corrían también hacia afuera según la cámara).
      const abajo = await aP([esquina.c[0], esquina.c[1] - 0.2, esquina.c[2]]);
      await arrastrar(esquina, abajo, 'arrastra el punto hacia abajo');
      const avisos = await page.evaluate(() => [...document.querySelectorAll('.bl-avisos *')].map((x) => x.textContent).join(' | '));
      console.log(`    pieza ${JSON.stringify(ade)} esquina en ${JSON.stringify(esquina)} · avisos: ${avisos}`);
    }
    else pasos.push('(ninguna esquina libre en pantalla)');
    await foto('esculpido');
    afirmar((await est()).seleccion.pestana === 'puntos', 'agarrar la esquina pasó Modelar a «Puntos»');
  }
  // 4. Dos ruedas en el costado izquierdo (X+), en los extremos de la cara: la gemela va sola al otro lado.
  g = (await est()).grafo;
  await sel('[data-prueba="pieza-rueda"]', 'Rueda en la paleta');
  for (const z of [0.4, -0.4]) {
    await esperar(1000);
    const q = await aP([0.5, 0.25, z]);
    if (process.env.DEPURAR && !t.tactil) {
      await page.mouse.move(q.x, q.y);
      await esperar(250);
      const e = await est();
      fs.writeFileSync(`/tmp/tarea-h-${z}.json`, JSON.stringify({ grafo: e.grafo, candidata: e.candidata }));
    }
    if (!t.tactil) {
      await page.mouse.move(q.x - 3, q.y);
      await page.mouse.move(q.x, q.y);
      await esperar(250);
      const c = (await est()).candidata;
      console.log(`    rueda z ${z}: ${c ? (c.valida ? 'válida' : 'no: ' + c.motivo) + ' en ' + c.pieza?.posicion?.map((v) => v.toFixed(2)).join(',') : 'sin candidata'}`);
    }
    await poner(q, `el costado, z ${z}`);
    if (process.env.DEPURAR) {
      const gg = (await est()).grafo;
      const av = await page.evaluate(() => [...document.querySelectorAll('.bl-avisos *')].map((x) => x.textContent).join(' | '));
      console.log(`    tras z ${z}: ${gg.piezas.filter((p) => p.tipo === 'rueda').map((p) => p.uid + '@' + p.posicion.map((v) => v.toFixed(2))).join(' ')} · avisos: ${av}`);
    }
  }
  g = (await est()).grafo;
  const ruedas = g.piezas.filter((p) => p.tipo === 'rueda');
  const conBisagra = ruedas.filter((r) => g.uniones.some((u) => u.tipo === 'bisagra' && (u.a.pieza === r.uid || u.b.pieza === r.uid)));
  const simetricas = ruedas.every((r) => ruedas.some((o) => Math.abs(o.posicion[0] + r.posicion[0]) < 1e-3 && Math.abs(o.posicion[2] - r.posicion[2]) < 1e-3));
  const esculpidos = g.piezas.filter((p) => p.esculpido).length;
  await foto('final');
  console.log(`  pasos (${pasos.length}): ${pasos.join(' · ')}`);
  afirmar(bloques.length === 4, `chasis de 2 Bloques con sus gemelos (${bloques.length} Bloques)`);
  afirmar(esculpidos >= 1, `un Bloque esculpido (${esculpidos})`);
  afirmar(ruedas.length === 4 && conBisagra.length === 4 && simetricas, `4 ruedas con bisagra y simétricas (${ruedas.length} ruedas, ${conBisagra.length} con bisagra)`);
  afirmar(pasos.length <= t.meta, `${pasos.length} pasos (meta ≤ ${t.meta})`);
  afirmar(errores.length === 0, `sin errores de la página${errores.length ? ': ' + errores[0] : ''}`);
  await ctx.close();
  return { pasos: pasos.length, lista: pasos };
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
  console.log(`\nTarea H: ${Object.entries(r).map(([k, v]) => `${k} ${v.pasos}`).join(' · ')}`);
  console.log(fallas.length ? `${fallas.length} fallas` : '✓ tarea-h: todo en verde');
  process.exit(fallas.length ? 1 : 0);
})();
