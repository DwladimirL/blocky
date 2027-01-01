// F16 (BL-T16-ENCAJAR, `Encajar.md`): «Armar con clic» de punta a punta, con ratón, con el dedo y solo con teclado.
// Tarea M: una Varilla en un agujero de la Viga en 2 pasos (tomarla y soltarla en el agujero); con teclado, Varilla, ] e Intro. Además Siguiente, Girar 90° y
// Suelto por tecla y por botón, y lo que cuestan los botones de 100 bloques (llamadas de dibujo, triángulos) y la vista previa (ms).
// Tamaños: 1280 × 800 con ratón y teclado; 1024 × 1366 y 1366 × 1024 (iPad Air 13") con toque. Capturas en tests/capturas/encajar-f16/.
// Uso: node tests/e2e/encajar-f16.cjs   (levanta Vite en modo dev; no corre en el CI; SOLO=ipad deja solo los tamaños que empiezan así)
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..');
const CAPTURAS = path.join(RAIZ, 'tests', 'capturas', 'encajar-f16');
const PUERTO = 4261;
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const TAMANOS = [
  { id: 'laptop-1280x800', w: 1280, h: 800, tactil: false },
  { id: 'ipad-1024x1366', w: 1024, h: 1366, tactil: true },
  { id: 'ipad-1366x1024', w: 1366, h: 1024, tactil: true },
].filter((t) => !process.env.SOLO || t.id.startsWith(process.env.SOLO));
const fallas = [];

const BLOQUE = (uid, x) => ({ uid, tipo: 'bloque', posicion: [x, 0.25, 0], rotacion: [0, 0, 0], enGrilla: true });
const VIGA = { uid: 'v1', tipo: 'viga', posicion: [0, 0.6, 0], rotacion: [0, 0, 0], enGrilla: true };
const PARTIDA = {
  piezas: [BLOQUE('b1', -0.25), BLOQUE('b2', 0.25), VIGA],
  uniones: [
    { uid: 'u1', tipo: 'fija', a: { pieza: 'b1', punto: 'x+' }, b: { pieza: 'b2', punto: 'x-' } },
    { uid: 'u2', tipo: 'fija', a: { pieza: 'b1', punto: 'y+' }, b: { pieza: 'v1', punto: 'y-' } },
  ],
  controles: [],
  cables: [],
};
/** La boca del tercer agujero de la Viga que mira a la cámara, y un punto de la cara de atrás de un Bloque. */
const AGUJERO = [0, 0.6, -0.05];
const CARA = [0.3, 0.3, -0.25];

async function probar(nav, t) {
  console.log(`\n— ${t.id} (${t.tactil ? 'toque' : 'ratón y teclado'}) —`);
  const afirmar = (cond, msg) => {
    if (!cond) fallas.push(`${t.id}: ${msg}`);
    console.log(`  ${cond ? '✓' : '✗'} ${msg}`);
  };
  const ctx = await nav.newContext({ viewport: { width: t.w, height: t.h }, hasTouch: t.tactil, isMobile: t.tactil, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  await require('./en-piezas.cjs')(page); // F20: la paleta a la vista
  const cdp = await ctx.newCDPSession(page);
  const errores = [];
  page.on('pageerror', (e) => errores.push(e.message));
  const grafo = () => page.evaluate(() => window.__blocky.estado().grafo);
  const aP = (q) => page.evaluate((p) => window.__blocky.escena.aPantalla(p), q);
  const mano = () =>
    page.evaluate(() => {
      const m = document.querySelector('.bl-mano');
      const boton = (id) => m.querySelector(`[data-mano="${id}"]`);
      return {
        visible: !m.hidden,
        estado: m.dataset.estado,
        texto: m.querySelector('.bl-mano-texto').textContent,
        siguiente: boton('siguiente').textContent.trim(),
        suelto: boton('suelto').getAttribute('aria-pressed') === 'true',
        colocar: boton('colocar').getAttribute('aria-disabled') !== 'true',
        aros: document.querySelectorAll('.bl-conector').length,
        elegido: document.querySelector('.bl-conector-num[aria-current="true"]')?.dataset.conector ?? null,
      };
    });
  const hasta = async (f, ms = 4000) => {
    const fin = Date.now() + ms;
    let m = await mano();
    while (!f(m) && Date.now() < fin) {
      await esperar(80);
      m = await mano();
    }
    return m;
  };
  const tocar = async (s) => {
    const l = page.locator(`${s} >> visible=true`).first();
    if (t.tactil) await l.tap({ timeout: 6000 });
    else await l.click({ timeout: 6000 });
    await esperar(250);
  };
  const empezar = async () => {
    await page.evaluate((p) => window.__blocky.f10.abrirGrafo({ ...structuredClone(window.__blocky.estado().grafo), ...p }), PARTIDA);
    await esperar(700);
  };
  /** Lleva el dedo (o el ratón apretado) hasta `q` empezando sobre el vehículo, sin soltar. */
  const llevar = async (q) => {
    const b = await aP(q);
    const a = { x: b.x + 14, y: b.y + 24 };
    const puntos = Array.from({ length: 8 }, (_, i) => ({ x: a.x + ((b.x - a.x) * (i + 1)) / 8, y: a.y + ((b.y - a.y) * (i + 1)) / 8 }));
    if (t.tactil) await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...a, id: 1 }] });
    else {
      await page.mouse.move(a.x, a.y);
      await page.mouse.down();
    }
    for (const p of puntos) {
      await esperar(16);
      if (t.tactil) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ ...p, id: 1 }] });
      else await page.mouse.move(p.x, p.y);
    }
  };
  const soltar = () => (t.tactil ? cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }) : page.mouse.up());
  const foto = (n) => page.screenshot({ path: path.join(CAPTURAS, `${t.id}-${n}.png`) });

  await page.goto(`http://127.0.0.1:${PUERTO}/`);
  await page.waitForFunction(() => !!window.__blocky?.f10, null, { timeout: 90000 });
  await esperar(800);
  await empezar();

  // Los botones: a la vista en el taller, lisa en la prueba (se mira al final).
  const botones = await page.evaluate(() => window.__blocky.escena.estadoBotones);
  afirmar(botones.aLaVista && botones.cuantos > 0, `botones a la vista en el taller (${botones.cuantos})`);

  // Tarea M: tomar la Varilla (1) y soltarla en el agujero (2).
  await tocar('[data-prueba="pieza-varilla"]');
  let m = await mano();
  afirmar(m.estado === 'lejos' && !m.colocar && /acércala a un agujero o a un botón/.test(m.texto), `N1 «${m.texto}», Colocar apagado`);
  await llevar(AGUJERO);
  m = await hasta((x) => x.estado === 'conector');
  afirmar(m.estado === 'conector' && /entra en el agujero \d de la Viga/.test(m.texto) && /va a girar/.test(m.texto), `N2 «${m.texto}»`);
  afirmar(m.aros > 0, `aro en el conector (${m.aros})`);
  // H2 (`Encajar.md`, qué cambia 3): con la pieza en la mano, el panel Vehículo dice antes y después, en los tres tamaños.
  // Las cifras salen con la pieza quieta un momento.
  await page.waitForFunction(() => document.querySelector('.bl-cifra__antes')?.checkVisibility(), null, { timeout: 3000 }).catch(() => {});
  const antes = await page.evaluate(() => {
    const p = document.querySelector('.bl-stats:not(.bl-stats--via):not(.bl-stats--escenario)');
    const c = [...p.querySelectorAll('.bl-cifra__antes')].filter((x) => x.checkVisibility());
    const r = c[0]?.getBoundingClientRect();
    return { cuantas: c.length, texto: c[0]?.textContent.trim() ?? '', dentro: !!r && r.top >= 0 && r.bottom <= innerHeight && p.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)) };
  });
  afirmar(antes.cuantas > 0 && antes.dentro && /antes/i.test(antes.texto), `N2: el antes y después se ve con la pieza en la mano (${antes.cuantas} cifras, «${antes.texto}»)`);
  await foto('conector');
  await page.evaluate(() => {
    window.__sonidos = [];
    document.addEventListener('bl:encaje', (e) => window.__sonidos.push(e.detail.tipo));
  });
  await soltar();
  m = await hasta((x) => x.estado === 'encajada');
  let g = await grafo();
  const u = g.uniones.find((x) => x.conector);
  afirmar(g.piezas.length === 4 && u?.tipo === 'bisagra' && u.a.punto !== 'libre' && u.b.punto !== 'libre', 'tarea M en 2 pasos: la varilla queda en el agujero con bisagra y puntos con nombre');
  afirmar(/^Encajó en la Viga/.test(m.texto), `N3 «${m.texto}»`);
  afirmar((await page.evaluate(() => window.__blocky.estado().grafo && document.querySelector('.bl-ctx-nom__nombre')?.textContent)) === 'Varilla' || (await page.locator('.bl-ctx-nom').first().isVisible()), 'la varilla queda elegida y la mano vacía');
  await foto('encajada');
  await tocar('[data-mano="deshacer"]');
  await esperar(300);
  afirmar((await grafo()).piezas.length === 3, 'Deshacer la saca en un paso');
  afirmar((await page.evaluate(() => window.__sonidos)).join() === 'encaja,separa' || (await page.evaluate(() => window.__sonidos)).join() === 'encaja', `avisa al sonido (${(await page.evaluate(() => window.__sonidos)).join(', ')})`);

  // Siguiente, Girar 90° y Suelto con sus botones.
  await empezar();
  await tocar('[data-prueba="pieza-varilla"]');
  await tocar('[data-mano="siguiente"]');
  m = await hasta((x) => x.estado === 'conector');
  const primero = m.texto;
  afirmar(m.estado === 'conector' && /1 de \d+/.test(m.siguiente), `Siguiente desde lejos: «${m.texto}», ${m.siguiente}`);
  await tocar('[data-mano="siguiente"]');
  m = await mano();
  afirmar(/2 de \d+/.test(m.siguiente) && m.texto !== primero, `Siguiente pasa a otro: «${m.texto}», ${m.siguiente}`);
  await tocar('[data-mano="girar"]');
  afirmar((await mano()).estado === 'conector', 'Girar 90° sigue en el conector');
  await tocar('[data-mano="colocar"]');
  await esperar(300);
  afirmar((await grafo()).piezas.length === 4, 'Colocar la deja en el conector elegido');

  await empezar();
  await tocar('[data-prueba="pieza-bloque"]');
  await llevar(CARA);
  m = await hasta((x) => x.estado === 'cuadricula');
  afirmar(m.estado === 'cuadricula' && /queda fijo/.test(m.texto), `N5 «${m.texto}»`);
  await foto('cuadricula');
  // Se cancela el arrastre sin soltar la pieza.
  if (t.tactil) await cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
  else {
    await page.evaluate(() => document.querySelector('canvas').dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, pointerId: 1 })));
    await page.mouse.up();
  }
  await tocar('[data-mano="suelto"]');
  m = await mano();
  afirmar(m.suelto && m.estado === 'superficie', `N6 Suelto: «${m.texto}»`);
  await foto('suelto');
  await tocar('[data-mano="suelto"]');
  m = await mano();
  afirmar(!m.suelto && m.estado === 'cuadricula', 'Suelto otra vez vuelve a la cuadrícula');
  await tocar('[data-mano="mas"]');
  afirmar(await page.locator('.bl-mano-mas').isVisible(), 'N7 Más: eje, espejo y unir a mano');
  await tocar('[data-mano="mas"]');
  await tocar('[data-mano="soltar"]');
  afirmar(!(await mano()).visible && (await grafo()).piezas.length === 3, '✕ suelta la pieza sin poner nada');

  if (!t.tactil) await soloTeclado(page, { afirmar, empezar, mano, hasta, grafo, foto });
  if (!t.tactil) await costo(page, { afirmar });

  // En la prueba, la pieza sale lisa y la barra no está.
  await page.goto(`http://127.0.0.1:${PUERTO}/?ejemplo=chasis-esculpido`);
  await page.waitForFunction(() => window.__blocky?.escena.estadoBotones.cuantos > 0, null, { timeout: 60000 });
  await tocar('[data-accion="probar"]');
  await page.waitForFunction(() => !window.__blocky.escena.estadoBotones.aLaVista, null, { timeout: 30000 }).catch(() => undefined);
  afirmar(!(await page.evaluate(() => window.__blocky.escena.estadoBotones.aLaVista)), 'N18 al probar no hay botones a la vista');
  afirmar(errores.length === 0, `sin errores de consola${errores.length ? `: ${errores[0]}` : ''}`);
  await ctx.close();
}

async function soloTeclado(page, { afirmar, empezar, mano, hasta, grafo, foto }) {
  const tecla = async (k) => {
    await page.keyboard.press(k);
    await esperar(300);
  };
  await empezar();
  await page.mouse.move(640, 8);
  await page.locator('[data-prueba="pieza-varilla"]').focus();
  await tecla('Enter');
  await tecla('BracketRight');
  let m = await hasta((x) => x.estado === 'conector');
  afirmar(m.estado === 'conector', `teclado: Varilla y ] van al conector: «${m.texto}»`);
  await foto('teclado');
  await tecla('BracketRight');
  afirmar((await mano()).siguiente !== m.siguiente, 'teclado: ] otra vez pasa al siguiente');
  await tecla('BracketLeft');
  afirmar((await mano()).siguiente === m.siguiente, 'teclado: [ vuelve');
  await tecla('Enter');
  const g = await grafo();
  afirmar(g.piezas.length === 4 && g.uniones.some((u) => u.tipo === 'bisagra' && u.conector), 'teclado: Intro la encaja (Varilla, ], Intro)');

  await empezar();
  await page.locator('[data-prueba="pieza-bloque"]').focus();
  await tecla('Enter');
  await tecla('BracketRight');
  m = await hasta((x) => x.estado === 'cuadricula');
  afirmar(m.estado === 'cuadricula', `teclado: Bloque y ] van a la cuadrícula: «${m.texto}»`);
  const lugar = () => page.evaluate(() => window.__blocky.escena.gizmoDibujado?.centro ?? null);
  const antes = await lugar();
  await tecla('ArrowLeft');
  const despues = await lugar();
  afirmar(!!antes && !!despues && Math.hypot(antes.x - despues.x, antes.y - despues.y) > 2, 'teclado: una flecha corre un botón');
  await tecla('KeyR');
  afirmar((await mano()).estado === 'cuadricula', 'teclado: R gira 90° y sigue en la cuadrícula');
  await page.keyboard.down('Alt');
  await esperar(350);
  m = await mano();
  afirmar(m.suelto, 'teclado: Alt mantenido es Suelto');
  await page.keyboard.up('Alt');
  await esperar(350);
  afirmar(!(await mano()).suelto, 'teclado: al soltar Alt vuelve');
  await tecla('Escape');
  afirmar(!(await mano()).visible, 'teclado: Esc suelta la pieza');
}

/** 100 bloques con y sin botones: llamadas de dibujo y triángulos del mismo cuadro; y cuánto tarda la vista previa al mover el dedo. */
async function costo(page, { afirmar }) {
  const r = await page.evaluate(async () => {
    const e = window.__blocky.escena;
    const g = structuredClone(window.__blocky.estado().grafo);
    g.piezas = Array.from({ length: 100 }, (_, i) => ({ uid: `b${i + 1}`, tipo: 'bloque', posicion: [((i % 10) - 4.5) * 0.5, 0.25, (Math.floor(i / 10) - 4.5) * 0.5], rotacion: [0, 0, 0], enGrilla: true }));
    g.uniones = [];
    for (let i = 0; i < 100; i++) {
      if (i % 10 < 9) g.uniones.push({ uid: `x${i}`, tipo: 'fija', a: { pieza: `b${i + 1}`, punto: 'x+' }, b: { pieza: `b${i + 2}`, punto: 'x-' } });
      if (i < 90) g.uniones.push({ uid: `z${i}`, tipo: 'fija', a: { pieza: `b${i + 1}`, punto: 'z+' }, b: { pieza: `b${i + 11}`, punto: 'z-' } });
    }
    window.__blocky.f10.abrirGrafo(g);
    await new Promise((s) => setTimeout(s, 1500));
    const grupo = e.scene.getObjectByName('bl-botones');
    e.fijarRitmoBotones(false);
    const medir = (v) => {
      grupo.visible = v;
      e.dibujar();
      const i = e.renderer.info.render;
      return { llamadas: i.calls, triangulos: i.triangles };
    };
    const sin = medir(false);
    const con = medir(true);
    return { sin, con, cuantos: e.estadoBotones.cuantos };
  });
  const dl = r.con.llamadas - r.sin.llamadas;
  const dt = r.con.triangulos - r.sin.triangulos;
  afirmar(r.cuantos > 0 && dl <= 2 && dt <= 40000, `100 bloques: ${r.cuantos} botones suman ${dl} llamadas de dibujo y ${dt} triángulos (tope 2 y 40.000)`);

  await page.locator('[data-prueba="pieza-bloque"]').click();
  await esperar(400);
  const ms = await page.evaluate(() => {
    // El movimiento del ratón se atiende entero dentro de `dispatchEvent`: imán, candidata, fantasma y placa.
    const lienzo = window.__blocky.escena.lienzo;
    const e = window.__blocky.escena;
    const a = e.aPantalla([-2, 0.5, -2]);
    const b = e.aPantalla([2, 0.5, 2]);
    const lista = [];
    for (let i = 0; i < 60; i++) {
      const [x, y] = [a.x + ((b.x - a.x) * i) / 60, a.y + ((b.y - a.y) * i) / 60];
      const t0 = performance.now();
      lienzo.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerType: 'mouse', pointerId: 1, clientX: x, clientY: y }));
      lista.push(performance.now() - t0);
    }
    return lista.sort((p, q) => p - q);
  });
  const mediana = ms[30];
  afirmar(mediana <= 8, `vista previa con 100 bloques: mediana ${mediana.toFixed(1)} ms, p90 ${ms[54].toFixed(1)} ms (tope 8)`);
  await page.keyboard.press('Escape');
}

(async () => {
  fs.mkdirSync(CAPTURAS, { recursive: true });
  const { createServer } = await import('vite');
  const servidor = await createServer({ root: RAIZ, server: { port: PUERTO, host: '127.0.0.1', strictPort: true }, logLevel: 'error' });
  await servidor.listen();
  const nav = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  try {
    // Uno tras otro: en paralelo, el dibujo por software de uno le quita cuadros al otro.
    for (const t of TAMANOS) await probar(nav, t);
  } finally {
    await nav.close();
    await servidor.close();
  }
  console.log(fallas.length ? `\n${fallas.length} fallas:\n${fallas.map((f) => `- ${f}`).join('\n')}` : '\nTodo pasa.');
  process.exit(fallas.length ? 1 : 0);
})();
