// Primeros pasos de punta a punta en Chromium (Playwright, BL-MJ-4): la guía de 5 pasos y la galería «Ejemplos».
//   · 1280 × 800 con ratón y teclado: la guía se abre sola la primera vez; se completa (bloque, 2 ruedas, motor, Probar, volver) y la placa se maneja
//     con el teclado (Enter en el control resaltado, Tab, Esc); no vuelve sola al recargar; «Más» la reabre y Esc la salta. Luego se abren 3 ejemplos
//     desde «Más · Ejemplos» con el teclado (carro, cohete guardando antes como plano, reloj), con la pregunta antes de reemplazar.
//   · 1024 × 1366 con el dedo (`?guia=1`): la guía se completa con toques y se abren 3 ejemplos con toques (tren, brazo y el escenario con cinta,
//     que abre «Mundo · Objetos» sin recargar: F12 encendida por defecto).
// Uso: npx vite build && node tests/e2e/primeros-pasos.cjs   (sirve dist/ con `vite preview`; capturas en tests/capturas/primeros-pasos/)
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..');
const DIST = path.join(RAIZ, 'dist');
const CAPTURAS = path.join(RAIZ, 'tests', 'capturas', 'primeros-pasos');
const PUERTO = 4293;
const BASE = `http://127.0.0.1:${PUERTO}/`;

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

function kit(page, tactil, etiqueta) {
  page.on('console', (m) => {
    if (m.type() === 'error') errores.push(`${etiqueta} · consola: ${m.text()}`);
  });
  page.on('pageerror', (e) => errores.push(`${etiqueta} · página: ${e.message}`));
  const est = () => page.evaluate(() => window.__blocky.estado());
  const aP = (q) => page.evaluate((q) => window.__blocky.escena.aPantalla(q), q);
  const foto = async (n) => {
    fs.mkdirSync(CAPTURAS, { recursive: true });
    await page.screenshot({ path: path.join(CAPTURAS, `${etiqueta}-${n}.png`) }).catch(() => {});
  };
  const visible = (s) => page.locator(`${s} >> visible=true`).first();
  const tocar = async (s) => {
    if (tactil) await visible(s).tap({ timeout: 5000 });
    else await visible(s).click({ timeout: 5000 });
    await esperar(350);
  };
  /** Enter sobre un control (con el foco puesto en él, como al llegar con Tab). */
  const enter = async (s) => {
    await visible(s).focus();
    await page.keyboard.press('Enter');
    await esperar(350);
  };
  const espacio = async (s) => {
    await visible(s).focus();
    await page.keyboard.press('Space');
    await esperar(350);
  };
  /**
   * Apunta a `q` (m, marco del vehículo) y coloca. Con el dedo el toque solo apunta (la pieza fantasma sale un poco arriba del dedo) y «Colocar» la
   * pone: si el fantasma no queda válido, se prueba unos px más abajo y a los lados antes de colocar.
   */
  const enEscena = async (q) => {
    const p = await aP(q);
    if (!tactil) {
      await page.mouse.move(p.x - 3, p.y);
      await page.mouse.move(p.x, p.y);
      await esperar(200);
      await page.mouse.click(p.x, p.y);
      await esperar(400);
      return;
    }
    for (const [dx, dy] of [[0, 0], [0, 30], [0, 60], [-20, 30], [20, 30], [0, -30]]) {
      await page.touchscreen.tap(p.x + dx, p.y + dy);
      await esperar(400);
      const c = (await est()).candidata;
      if (c && c.valida) break;
    }
    if (await page.locator('[data-prueba="confirmar"]:not([disabled]) >> visible=true').count()) await tocar('[data-prueba="confirmar"]');
  };
  /** Toma una pieza de la paleta y la pone donde apunta `q`; suelta la pieza de la mano después (Esc o tocarla otra vez). */
  const poner = async (pieza, q) => {
    await tocar(`[data-prueba="pieza-${pieza}"]`);
    await enEscena(q);
  };
  const soltarMano = async (pieza) => {
    if (tactil) {
      // Tocar otra vez la pieza activa de la paleta la suelta de la mano.
      if (await page.locator(`[data-prueba="pieza-${pieza}"].bl-herramienta--activa >> visible=true`).count()) await tocar(`[data-prueba="pieza-${pieza}"]`);
      if (await page.locator('[data-prueba="ctx-soltar"] >> visible=true').count()) await tocar('[data-prueba="ctx-soltar"]');
    } else {
      await page.evaluate(() => document.activeElement?.blur());
      await page.keyboard.press('Escape');
      await esperar(250);
    }
  };
  const guia = () =>
    page.evaluate(() => {
      const p = document.querySelector('[data-prueba="guia"]');
      const r = document.querySelector('[data-prueba="guia-resalte"]');
      if (!p || p.hidden) return null;
      const rr = r && !r.hidden ? r.getBoundingClientRect() : null;
      return { paso: p.querySelector('[data-prueba="guia-paso"]').textContent, titulo: p.querySelector('[data-prueba="guia-titulo"]').textContent, resalte: rr && { x: rr.x, y: rr.y, w: rr.width, h: rr.height } };
    });
  /** Que el contorno rodee el control `s`. */
  const resaltaA = async (s) => {
    const g = await guia();
    const b = await visible(s).boundingBox().catch(() => null);
    if (!g || !g.resalte || !b) return false;
    return g.resalte.x <= b.x && g.resalte.y <= b.y && g.resalte.x + g.resalte.w >= b.x + b.width && g.resalte.y + g.resalte.h >= b.y + b.height;
  };
  /** Una vista exacta de la cámara del taller por su botón («3D» → la vista; la hoja se cierra si quedó abierta). */
  const vista = async (id) => {
    await tocar('[data-prueba="vistas"]');
    await tocar(`[data-prueba="vista-${id}"]`);
    if (await page.locator('[data-prueba="hoja-vistas"] >> visible=true').count()) await tocar('[data-prueba="vistas"]');
    await esperar(300);
  };
  const piezas = async (tipo) => (await est()).grafo.piezas.filter((p) => !tipo || p.tipo === tipo).length;
  return { est, foto, tocar, vista, enter, espacio, poner, soltarMano, guia, resaltaA, piezas, visible };
}

async function arrancar(page, ruta) {
  await page.goto(BASE + ruta);
  await page.waitForFunction(() => (window.__blocky && window.__blocky.estado) || document.querySelector('.bl-error'), null, { timeout: 60000 });
  await esperar(800);
}

/** Los 5 pasos: bloque, dos ruedas, motor, Probar y volver. `k.tactil` decide toques o ratón/teclado para Probar y volver. */
async function completarGuia(page, k, tactil) {
  let g = await k.guia();
  afirmar(g && g.paso === 'Paso 1 de 5', `paso 1 abierto («${g && g.titulo}»)`);
  afirmar(await k.resaltaA('[data-prueba="pieza-bloque"]'), 'el contorno rodea «Bloque» en la paleta');
  await k.foto('1-bloque');
  await k.poner('bloque', [-0.25, 0, 0.5]);
  await k.soltarMano('bloque');
  g = await k.guia();
  if (!afirmar(g && g.paso === 'Paso 2 de 5', `con un bloque puesto pasa sola al paso 2 (${await k.piezas('bloque')} bloque)`)) await k.foto('fallo-2');
  afirmar(await k.resaltaA('[data-prueba="pieza-rueda"]'), 'el contorno rodea «Rueda»');
  await k.foto('2-ruedas');
  // El bloque queda en x −0,5…0 m, z 0…0,5 m. Una rueda en la cara +X (la que ve la cámara de inicio). Con ratón, la otra en la −X desde la vista
  // «Derecha»; con el dedo, la vista exacta acerca la cámara a lo elegido y el toque cae en la rueda puesta: se sigue con «Siguiente» (la guía no obliga).
  const [bx, , bz] = (await k.est()).grafo.piezas.find((p) => p.tipo === 'bloque').posicion;
  await k.poner('rueda', [bx + 0.25, 0.3, bz + 0.05]);
  await k.soltarMano('rueda');
  if (!tactil) {
    await k.vista('derecha');
    await k.poner('rueda', [bx - 0.25, 0.3, bz]);
    await k.soltarMano('rueda');
    await k.vista('libre');
  }
  g = await k.guia();
  const ruedas = await k.piezas('rueda');
  if (!(g && g.paso === 'Paso 3 de 5')) {
    // Si alguna rueda no encajó con el apunte, «Siguiente» sigue (la guía no obliga): se anota y se sigue.
    console.log(`    (ruedas puestas: ${ruedas}; se sigue con «Siguiente»)`);
    if (tactil) await k.tocar('[data-prueba="guia-siguiente"]');
    else await k.enter('[data-prueba="guia-siguiente"]');
  } else afirmar(true, `con dos ruedas pasa sola al paso 3 (${ruedas} ruedas)`);
  if (!tactil) afirmar(ruedas === 2, `con ratón se ponen las dos ruedas (${ruedas})`);
  g = await k.guia();
  afirmar(g && g.paso === 'Paso 3 de 5', 'paso 3: motor');
  afirmar(await k.resaltaA('[data-prueba="pieza-motor-electrico"]'), 'el contorno rodea «Motor eléctrico»');
  await k.foto('3-motor');
  // Con ratón, desde arriba (tras la vista «Derecha», las ruedas tapan la cara de arriba del bloque); con el dedo, desde la cámara de inicio.
  if (!tactil) await k.vista('arriba');
  await k.poner('motor-electrico', [bx, 0.5, bz]);
  await k.soltarMano('motor-electrico');
  if (!tactil) await k.vista('libre');
  g = await k.guia();
  if (!afirmar(g && g.paso === 'Paso 4 de 5', `con el motor puesto pasa sola al paso 4 (${await k.piezas('motor-electrico')} motor)`)) await k.foto('fallo-4');
  afirmar(await k.resaltaA('[data-prueba="probar"]'), 'el contorno rodea «Probar ▶»');
  await k.foto('4-probar');
  // Con el teclado, Espacio sobre «Probar ▶» (Intro es «colocar» en el taller y el juego se lo quita al botón: ver la entrega).
  if (tactil) await k.tocar('[data-prueba="probar"]');
  else await k.espacio('[data-prueba="probar"]');
  await page.waitForFunction(() => window.__blocky.estado().modo === 'manejo', null, { timeout: 15000 }).catch(() => {});
  await esperar(500);
  g = await k.guia();
  afirmar((await k.est()).modo === 'manejo' && g && g.paso === 'Paso 5 de 5', `al probar pasa sola al paso 5 (modo «${(await k.est()).modo}»)`);
  afirmar(await k.resaltaA('[data-prueba="volver"]'), 'el contorno rodea «◀ Taller» del HUD');
  await k.foto('5-volver');
  if (tactil) await k.tocar('[data-prueba="volver"]');
  else await k.enter('[data-prueba="volver"]');
  await esperar(800);
  g = await k.guia();
  afirmar((await k.est()).modo === 'taller' && g === null, 'al volver al taller la guía termina y se cierra');
  const marca = await page.evaluate(() => localStorage.getItem('blocky.primeros-pasos.guia-vista'));
  afirmar(marca === 'terminada', `queda anotada como vista («${marca}»)`);
}

/** Abre «Más · Ejemplos» y elige un ejemplo; si hay piezas, contesta la pregunta con `respuesta` (`guardar-y-abrir` o `abrir-sin-guardar`). */
async function abrirEjemplo(page, k, tactil, id, respuesta) {
  const accion = tactil ? (s) => k.tocar(s) : (s) => k.enter(s);
  await accion('[data-prueba="primeros-mas"]');
  await accion('[data-prueba="abrir-ejemplos"]');
  const tarjetas = await page.locator('[data-prueba="hoja-ejemplos"] [data-ejemplo]').count();
  afirmar(tarjetas === 7, `la hoja «Ejemplos» muestra ${tarjetas} ejemplos con su línea de qué enseña`);
  const piezasAntes = await k.piezas();
  await accion(`[data-prueba="ejemplo-${id}"]`);
  if (piezasAntes > 0) {
    const pregunta = await page.locator('[data-prueba="pregunta-reemplazar"] >> visible=true').count();
    afirmar(pregunta === 1, `con ${piezasAntes} piezas en el taller pregunta antes de reemplazar`);
    await accion(`[data-prueba="${respuesta}"]`);
  }
  await esperar(900);
}

async function laptop(nav) {
  console.log('\n— 1280 × 800 · ratón y teclado —');
  const ctx = await nav.newContext({ viewport: { width: 1280, height: 800 } });
  // Como un navegador de verdad (sin `navigator.webdriver`): así se ve que la guía se abre sola la primera vez.
  await ctx.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }));
  const page = await ctx.newPage();
  const k = kit(page, false, 'laptop');
  await arrancar(page, '');
  const g0 = await k.guia();
  afirmar(g0 !== null, 'la primera vez la guía se abre sola');
  afirmar(await page.evaluate(() => document.activeElement?.dataset?.prueba === 'guia-siguiente'), 'el foco está en «Siguiente» de la placa (Enter avanza)');
  await completarGuia(page, k, false);

  await page.reload();
  await page.waitForFunction(() => window.__blocky && window.__blocky.estado, null, { timeout: 60000 });
  await esperar(800);
  afirmar((await k.guia()) === null, 'al recargar no vuelve sola');
  // «Más» con el teclado: Enter abre el menú con el foco en su primera fila («Repetición», F15) y dos Tab llegan a «Guía de primeros pasos»; Tab llega a «Siguiente» y Esc la salta.
  await k.enter('[data-prueba="primeros-mas"]');
  afirmar(await page.evaluate(() => document.activeElement?.dataset?.accion === 'repeticion'), 'Enter en «Más» abre el menú con el foco en «Repetición»');
  await page.keyboard.press('Tab');
  afirmar(await page.evaluate(() => document.activeElement?.dataset?.prueba === 'abrir-ejemplos'), 'Tab pasa a «Kits y ejemplos» (F18: va antes de la guía)');
  await page.keyboard.press('Tab');
  afirmar(await page.evaluate(() => document.activeElement?.dataset?.prueba === 'abrir-guia'), 'Tab pasa a «Guía de primeros pasos»');
  await page.keyboard.press('Enter');
  await esperar(400);
  let g = await k.guia();
  afirmar(g && g.paso === 'Paso 1 de 5', '«Más · Guía de primeros pasos» la vuelve a abrir en el paso 1');
  await page.keyboard.press('Shift+Tab');
  afirmar(await page.evaluate(() => document.activeElement?.dataset?.prueba === 'guia-saltar'), 'Mayús + Tab pasa a «Saltar»');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await esperar(300);
  g = await k.guia();
  afirmar(g && g.paso === 'Paso 2 de 5', 'Enter en «Siguiente» pasa de paso sin hacerlo');
  await page.keyboard.press('Escape');
  await esperar(300);
  afirmar((await k.guia()) === null && (await k.est()).modo === 'taller', 'Esc la salta (y no sale del taller)');
  afirmar((await page.evaluate(() => localStorage.getItem('blocky.primeros-pasos.guia-vista'))) === 'saltada', 'queda anotada como saltada');

  // Tres ejemplos con el teclado.
  await abrirEjemplo(page, k, false, 'carro', 'abrir-sin-guardar');
  let e = await k.est();
  afirmar(e.grafo.nombre === 'Carro de ejemplo' && e.grafo.piezas.length === 12, `«Carro» abre el carro de ejemplo (${e.grafo.piezas.length} piezas)`);
  await k.foto('ejemplo-carro');
  await abrirEjemplo(page, k, false, 'cohete', 'guardar-y-abrir');
  e = await k.est();
  afirmar(e.grafo.piezas.some((p) => p.tipo === 'propulsor') && e.grafo.piezas.length === 13, `«Cohete» abre el cohete (${e.grafo.piezas.length} piezas, con propulsor)`);
  const planos = await page.evaluate(() => [...document.querySelectorAll('[data-prueba="plano"]')].map((li) => li.textContent).join(' | '));
  afirmar(/Antes de «Cohete»/.test(planos), 'antes de abrirlo, el carro quedó guardado como plano «Antes de «Cohete» …»');
  await k.foto('ejemplo-cohete');
  await abrirEjemplo(page, k, false, 'primer-reloj', 'abrir-sin-guardar');
  e = await k.est();
  afirmar(e.grafo.piezas.length > 0 && !e.grafo.piezas.some((p) => p.tipo === 'propulsor'), `«Reloj» abre «Mi primer reloj» (${e.grafo.piezas.length} piezas)`);
  await k.foto('ejemplo-reloj');
  // Esc cierra la hoja sin abrir nada.
  await k.enter('[data-prueba="primeros-mas"]');
  await page.keyboard.press('ArrowDown');
  await k.enter('[data-prueba="abrir-ejemplos"]');
  await page.keyboard.press('Escape');
  await esperar(300);
  afirmar((await page.locator('[data-prueba="hoja-ejemplos"] >> visible=true').count()) === 0 && (await k.est()).modo === 'taller', 'Esc cierra la hoja «Ejemplos» sin salir del taller');
  await ctx.close();
}

async function tableta(nav) {
  console.log('\n— 1024 × 1366 · dedo —');
  const ctx = await nav.newContext({ viewport: { width: 1024, height: 1366 }, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  const k = kit(page, true, 'tableta');
  await arrancar(page, '?guia=1');
  await completarGuia(page, k, true);
  await abrirEjemplo(page, k, true, 'locomotora', 'abrir-sin-guardar');
  let e = await k.est();
  afirmar(e.grafo.piezas.some((p) => p.tipo === 'rueda-tren'), `«Tren» abre la locomotora (${e.grafo.piezas.length} piezas, ruedas de tren)`);
  await k.foto('ejemplo-tren');
  await abrirEjemplo(page, k, true, 'brazo', 'abrir-sin-guardar');
  e = await k.est();
  afirmar(e.grafo.nombre === 'Carro con brazo de ejemplo' && !!e.grafo.logica, `«Brazo» abre el brazo con su regla de Lógica (${e.grafo.piezas.length} piezas)`);
  await k.foto('ejemplo-brazo');
  // El escenario con cinta: con F12 encendida por defecto (BL-T12-BANDERA) se abre directo, sin recargar; abre el carro y «Mundo · Objetos» con caja,
  // empujador y cinta.
  await page.evaluate(() => { window.__sinRecarga = true; });
  await abrirEjemplo(page, k, true, 'escenario-cinta', 'abrir-sin-guardar');
  await page.waitForFunction(() => window.__blockyF12 && window.__blockyF12.abierto(), null, { timeout: 20000 }).catch(() => {});
  await esperar(800);
  const f12 = await page.evaluate(() => (window.__blockyF12 ? { abierto: window.__blockyF12.abierto(), tipos: window.__blockyF12.elementos().map((x) => x.tipo) } : null));
  afirmar(!!f12 && f12.abierto && f12.tipos.length === 3, `«Escenario con cinta» abre «Mundo · Objetos» con ${f12 ? f12.tipos.join(', ') : 'nada'}`);
  afirmar(await page.evaluate(() => window.__sinRecarga === true && !location.search.includes('f12')), 'se abrió sin recargar y sin `?f12` en la dirección');
  afirmar((await k.guia()) === null, 'la guía ya vista no vuelve a abrirse');
  await k.foto('ejemplo-escenario');
  await ctx.close();
}

async function main() {
  if (!fs.existsSync(path.join(DIST, 'index.html'))) {
    console.error('Falta dist/: corre antes «npx vite build».');
    process.exit(2);
  }
  const t0 = Date.now();
  const { preview } = await import('vite');
  const servidor = await preview({ root: RAIZ, logLevel: 'error', preview: { port: PUERTO, strictPort: true, host: '127.0.0.1' } });
  const nav = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  try {
    await laptop(nav);
    await tableta(nav);
  } finally {
    await nav.close();
    await servidor.close();
  }
  afirmar(errores.length === 0, `sin errores de consola ni de página (${errores.length})`);
  for (const e of errores) console.log('    ' + e);
  console.log(`\n${fallas.length === 0 ? 'PASA' : `FALLA (${fallas.length})`} · ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  process.exit(fallas.length === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
