// F17 (BL-T17-MESA, `MesaDetalle.md` v2, D-148): la mesa de piezas chicas de punta a punta, con ratón, con el dedo y con teclado. Recorre los estados M1–M11 y F1–F4, arma un motor
// de un cilindro solo encajando y lo monta sin «Unir», y mide lo que cuesta mover una pieza en un conjunto de 40 dentro de un vehículo de 100.
// Tamaños: 1366 × 1024 y 1024 × 1366 (iPad Air 13") con toque; 1280 × 800 con ratón y teclado. Capturas en tests/capturas/mesa-f17/ (o en CAPTURAS).
// Uso: node tests/e2e/mesa-f17.cjs   (levanta Vite en modo dev; no corre en el CI). SOLO=laptop deja un tamaño y PUERTO=<n> permite correr los tres a la vez.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..');
const CAPTURAS = process.env.CAPTURAS ?? path.join(RAIZ, 'tests', 'capturas', 'mesa-f17');
const PUERTO = Number(process.env.PUERTO ?? 4271);
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const TAMANOS = [
  { id: 'laptop-1280x800', w: 1280, h: 800, tactil: false },
  { id: 'ipad-1024x1366', w: 1024, h: 1366, tactil: true },
  { id: 'ipad-1366x1024', w: 1366, h: 1024, tactil: true },
].filter((t) => !process.env.SOLO || t.id.includes(process.env.SOLO));
/** Lo que pide el encargo. */
const TOPE = { taller: 12, mesa: 11, escenaLibre: 0.6, previaMs: 8, sobreElDedoPx: 64 };
const CHICAS = ['motor-bloque', 'motor-ciguenal', 'motor-biela', 'motor-piston', 'motor-culata', 'motor-volante', 'viga-chica', 'eje-chico', 'pasador', 'casquillo', 'engranaje-chico', 'collarin', 'brida-chica'];
const fallas = [];
const cifras = [];

const BLOQUE = (uid, x) => ({ uid, tipo: 'bloque', posicion: [x, 0.25, 0], rotacion: [0, 0, 0], enGrilla: true });
const CHASIS = {
  piezas: [BLOQUE('b1', -0.25), BLOQUE('b2', 0.25)],
  uniones: [{ uid: 'u1', tipo: 'fija', a: { pieza: 'b1', punto: 'x+' }, b: { pieza: 'b2', punto: 'x-' } }],
  controles: [],
  cables: [],
};

/** Dos vigas con un engranaje en un eje, corrido 6 mm: otro engranaje en la cuadrícula de 25 mm no lo alcanza. */
const chica = (uid, tipo, posicion, rotacion = [0, 0, 0]) => ({ uid, tipo, posicion, rotacion, enGrilla: false, conjunto: 'conjunto-1' });
const FALTAN_6_MM = {
  piezas: [chica('v1', 'viga-chica', [0, 0.025, 0]), chica('v2', 'viga-chica', [0, 0.075, 0]), chica('e1', 'eje-chico', [-0.075, 0.025, 0], [0, 90, 0]), chica('g1', 'engranaje-chico', [-0.081, 0.025, -0.025])],
  uniones: [
    { uid: 'u1', tipo: 'fija', a: { pieza: 'v1', punto: 'y+' }, b: { pieza: 'v2', punto: 'y-' } },
    { uid: 'u2', tipo: 'fija', a: { pieza: 'v1', punto: 'libre' }, b: { pieza: 'e1', punto: 'x+' }, ancla: [-0.075, 0.025, 0] },
    { uid: 'u3', tipo: 'fija', a: { pieza: 'e1', punto: 'libre' }, b: { pieza: 'g1', punto: 'z+' }, ancla: [-0.075, 0.025, -0.02] },
  ],
  controles: [],
  cables: [],
  conjuntos: [{ id: 'conjunto-1', nombre: 'Tren', posicion: [0, 0, 0], rotacion: [0, 0, 0] }],
};

/** Los puntos de entrada de primer nivel a la vista: los controles que no son piezas (la regla de `taller-f9.cjs`). */
function primerNivel() {
  const ve = (e) => {
    const r = e.getBoundingClientRect();
    const s = getComputedStyle(e);
    return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && !e.closest('[hidden]');
  };
  return [...document.querySelectorAll('button, [role=button], [role=tab], input, select, textarea, a[href]')]
    .filter((e) => ve(e) && !e.closest('[data-pieza], [data-mot], [data-motor], [data-ensamble], .bl-arbol, .bl-insp-sec, #bl-pestana-ensambles'))
    .map((e) => ({ que: e.dataset.prueba || e.dataset.accion || e.getAttribute('aria-label') || e.textContent.trim(), w: Math.round(e.getBoundingClientRect().width), h: Math.round(e.getBoundingClientRect().height) }));
}

async function probar(nav, t) {
  console.log(`\n— ${t.id} (${t.tactil ? 'toque' : 'ratón y teclado'}) —`);
  const afirmar = (cond, msg) => {
    if (!cond) fallas.push(`${t.id}: ${msg}`);
    console.log(`  ${cond ? '✓' : '✗'} ${msg}`);
  };
  const ctx = await nav.newContext({ viewport: { width: t.w, height: t.h }, hasTouch: t.tactil, isMobile: t.tactil, deviceScaleFactor: process.env.CAPTURAS ? 2 : 1 });
  const page = await ctx.newPage();
  await require('./en-piezas.cjs')(page); // F20: la paleta a la vista
  const cdp = await ctx.newCDPSession(page);
  const errores = [];
  page.on('pageerror', (e) => errores.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errores.push(m.text()));

  const grafo = () => page.evaluate(() => window.__blocky.estado().grafo);
  const texto = (g) => JSON.stringify(g);
  const aP = (q) => page.evaluate((p) => window.__blocky.escena.aPantalla(p), q);
  const ve = (s) => page.evaluate((x) => [...document.querySelectorAll(x)].some((e) => e.checkVisibility()), s);
  const leer = (s) => page.evaluate((x) => [...document.querySelectorAll(x)].find((e) => e.checkVisibility())?.textContent.replace(/\s+/g, ' ').trim() ?? null, s);
  const mano = () => leer('.bl-mano-texto');
  const foto = (n) => page.screenshot({ path: path.join(CAPTURAS, `${t.id}-${n}.png`) });
  const tecla = async (k) => {
    await page.keyboard.press(k);
    await esperar(200);
  };
  const tocar = async (s) => {
    const l = page.locator(`${s} >> visible=true`).first();
    if (t.tactil) await l.tap({ timeout: 6000 });
    else await l.click({ timeout: 6000 });
    await esperar(250);
  };
  const tomar = (id) => tocar(`[data-pieza="${id}"]`);
  const abrirGrafo = async (g) => {
    await page.evaluate((p) => window.__blocky.f10.abrirGrafo({ ...structuredClone(window.__blocky.estado().grafo), conjuntos: undefined, ...p }), g);
    await esperar(600);
  };
  /** Lleva la pieza hasta el punto `q` del mundo; con el dedo, la yema va 64 px por debajo. Sin soltar. */
  const llevar = async (q, desde) => {
    // Con el dedo se empieza sobre una pieza (en el vacío gira la cámara).
    const a = await aP(desde ?? q);
    const b = await aP(q);
    if (t.tactil) b.y += TOPE.sobreElDedoPx;
    const camino = Array.from({ length: 8 }, (_, i) => ({ x: b.x + (14 * (7 - i)) / 7, y: b.y + (24 * (7 - i)) / 7 }));
    if (t.tactil) await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...a, id: 1 }] });
    for (const p of camino) {
      if (t.tactil) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ ...p, id: 1 }] });
      else await page.mouse.move(p.x, p.y);
      await esperar(20);
    }
    await esperar(250);
    return b;
  };
  const soltar = async (en) => {
    if (t.tactil) await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    else await page.mouse.click(en.x, en.y);
    await esperar(400);
  };
  /** «Siguiente» hasta que la placa diga `que`; devuelve cuántas veces. */
  const siguienteHasta = async (que) => {
    for (let i = 0; i < 9; i++) {
      if (que.test((await mano()) ?? '')) return i;
      await tocar('[data-mano="siguiente"]');
    }
    return -1;
  };

  await page.goto(`http://127.0.0.1:${PUERTO}/`);
  await page.waitForFunction(() => !!window.__blocky?.f10, null, { timeout: 90000 });
  await esperar(800);
  await abrirGrafo(CHASIS);

  // — M1: la paleta del taller —
  const enTaller = await page.evaluate(() => [...document.querySelectorAll('.bl-paleta:not([hidden]) [data-pieza]')].map((b) => b.dataset.pieza));
  afirmar(enTaller[0] === 'boceto' && enTaller.at(-1) === 'piezas-chicas', `M1: «Piezas chicas» es la última (F18, D-166) y Boceto la primera (${enTaller[0]} … ${enTaller.at(-1)})`);
  afirmar(!CHICAS.some((c) => enTaller.includes(c)), 'M1: las chicas no están en la paleta del taller');
  const n1 = await page.evaluate(primerNivel);
  afirmar(n1.length <= TOPE.taller, `primer nivel del taller: ${n1.length} (tope ${TOPE.taller})`);
  await foto('M1');

  // — M3: vacía. Salir sin poner nada no cambia el vehículo —
  const antes = texto(await grafo());
  await tomar('piezas-chicas');
  await esperar(500);
  afirmar(await ve('.bl-mesa[data-piezas="0"]'), 'M3: la mesa se abre vacía');
  afirmar(/Mesa Conjunto 1/.test((await leer('.bl-mesa-nombre')) ?? ''), 'M3: se llama «Conjunto 1»');
  const n3 = await page.evaluate(primerNivel);
  afirmar(n3.length <= TOPE.mesa, `M3: primer nivel de la mesa: ${n3.length} (tope ${TOPE.mesa})`);
  afirmar(n3.every((c) => c.w >= 44 && c.h >= 44), `M3: todo mide 44 px o más (${n3.filter((c) => c.w < 44 || c.h < 44).map((c) => `${c.que} ${c.w}×${c.h}`).join(', ') || 'todos'})`);
  const paleta = await page.evaluate(() => {
    const p = document.querySelector('.bl-mesa-paleta');
    const r = p.getBoundingClientRect();
    return [...p.querySelectorAll('[data-pieza]')].map((b) => ({ id: b.dataset.pieza, r: b.getBoundingClientRect() })).map(({ id, r: b }) => ({ id, entra: b.left >= r.left - 1 && b.right <= r.right + 1 && b.top >= r.top - 1 && b.bottom <= r.bottom + 1, toca: b.width >= 44 && b.height >= 44 }));
  });
  afirmar(paleta.length === CHICAS.length && paleta.every((b) => b.entra && b.toca && CHICAS.includes(b.id)), `M3: las ${CHICAS.length} piezas a la vista sin desplazar (${paleta.filter((b) => !b.entra || !b.toca).map((b) => b.id).join(', ') || 'todas'})`);
  const libre = await page.evaluate(() => {
    const z = window.__blocky.escena.zonaReservada;
    return ((innerWidth - z.izquierda - z.derecha) * (innerHeight - z.arriba - z.abajo)) / (innerWidth * innerHeight);
  });
  const tapado = await page.evaluate(() => {
    let [libres, todos] = [0, 0];
    for (let x = 8; x < innerWidth; x += 16)
      for (let y = 8; y < innerHeight; y += 16) {
        todos++;
        if (document.elementFromPoint(x, y)?.id === 'bl-lienzo') libres++;
      }
    return libres / todos;
  });
  cifras.push(`${t.id}: escena libre ${(tapado * 100).toFixed(1)} % (rectángulo ${(libre * 100).toFixed(1)} %)`);
  if (t.tactil) afirmar(tapado >= TOPE.escenaLibre, `M3: la escena libre es ${(tapado * 100).toFixed(1)} % (mínimo 60 %)`);
  await foto('M3');
  await tecla('Escape');
  afirmar(!(await ve('.bl-mesa')) && texto(await grafo()) === antes, 'salir de una mesa vacía no cambia el vehículo');
  await tecla('KeyK');
  afirmar(await ve('.bl-mesa'), 'K sin nada elegido abre una mesa vacía');
  await tecla('KeyK');
  afirmar(!(await ve('.bl-mesa')), 'K otra vez sale');

  // — M11: deshacer hasta antes del conjunto la cierra, y Rehacer la trae —
  await tomar('piezas-chicas');
  await tomar('viga-chica');
  await esperar(400);
  afirmar(await ve('.bl-mesa[data-piezas="1"]'), 'la primera pieza cae sola en el centro');
  await tocar('[data-accion="deshacer"]');
  await esperar(300);
  afirmar(await ve('[data-mesa-salida="deshizo"]'), `M11: «${await leer('.bl-mesa-aviso__texto')}»`);
  await foto('M11');
  await tocar('[data-prueba="mesa-aviso-boton"]');
  await esperar(400);
  afirmar(await ve('.bl-mesa[data-piezas="1"]'), 'M11: Rehacer abre la mesa con su pieza');

  // — F1 a F4: el encaje fino —
  const viga = (await grafo()).piezas.at(-1);
  const [vx, vy, vz] = viga.posicion;
  await tomar('viga-chica');
  const f1 = await siguienteHasta(/cara de arriba/);
  afirmar(f1 >= 0 && (await ve('.bl-mano[data-estado="cuadricula"]')) && /queda fija/.test(await mano()), `F1 «${await mano()}»`);
  await foto('F1');
  // M6: con teclado, una flecha corre 25 mm.
  if (!t.tactil) {
    const pos = () => page.evaluate(() => window.__blocky.estado().candidata?.pieza?.posicion ?? null);
    const a = await pos();
    await tecla('ArrowLeft');
    const b = await pos();
    const paso = a && b ? Math.hypot(...a.map((x, i) => x - b[i])) : 0;
    afirmar(Math.abs(paso - 0.025) < 1e-3, `M6: una flecha corre ${(paso * 1000).toFixed(0)} mm`);
    afirmar(await ve('.bl-mano-teclas'), 'M6: la línea de teclas está a la vista');
    await foto('M6');
  }
  await tecla('Escape');
  await tomar('casquillo');
  let b = await llevar([vx + 0.025, vy, vz - 0.0125], [vx, vy, vz]);
  afirmar(await ve('.bl-mano [data-motivo="grueso"], .bl-mano[data-motivo="grueso"]'), `F4 «${await mano()}»`);
  await foto('F4');
  if (t.tactil) await soltar(b);
  await tecla('Escape');
  await tomar('eje-chico');
  b = await llevar([vx + 0.025, vy, vz - 0.0125], [vx, vy, vz]);
  afirmar((await ve('.bl-mano[data-estado="conector"]')) && /agujero/.test(await mano()), `F2 «${await mano()}»`);
  if (t.tactil) {
    const guia = await page.evaluate(() => {
      const [l] = document.querySelector('.bl-mesa-dedo').children;
      return document.querySelector('.bl-mesa-dedo').checkVisibility() ? ['x1', 'y1', 'x2', 'y2'].map((k) => Number(l.getAttribute(k))) : null;
    });
    afirmar(!!guia && guia[1] - guia[3] > 30, `F2: la pieza va ${guia ? Math.round(guia[1] - guia[3]) : '—'} px por encima de la yema, con su guía`);
  }
  await foto('F2');
  await soltar(b);
  afirmar(await ve('.bl-mano[data-estado="encajada"]'), `F3 «${await mano()}»`);
  await foto('F3');
  const mm = await page.evaluate(([x, y, z]) => {
    const e = window.__blocky.escena;
    const [p, q] = [e.aPantalla([x, y, z]), e.aPantalla([x, y + 0.025, z])];
    return Math.hypot(p.x - q.x, p.y - q.y);
  }, viga.posicion);
  cifras.push(`${t.id}: 25 mm miden ${mm.toFixed(0)} px`);
  await foto('M4');
  afirmar(/Masa del conjunto.*kg.*Masa del vehículo.*kg/.test((await leer('.bl-mesa-panel')) ?? ''), 'M4: la masa del conjunto y la del vehículo');

  // — M5: el nombre —
  await tocar('[data-mesa="nombrar"]');
  afirmar(await page.evaluate(() => document.activeElement?.matches('.bl-mesa-nombre input')), 'M5: el campo toma el foco');
  await foto('M5');
  await page.keyboard.type('Eje de prueba');
  await tocar('[data-prueba="mesa-nombre-listo"]');
  afirmar(/Eje de prueba/.test((await leer('.bl-mesa-nombre')) ?? '') && (await grafo()).conjuntos?.[0]?.nombre === 'Eje de prueba', 'M5: «Listo» lo guarda');

  // — El engranaje al que le faltan 6 mm: «Siguiente» lo junta —
  await abrirVacio();
  await abrirGrafo(FALTAN_6_MM);
  await dosToques(await aP([0, 0.025, 0]));
  await esperar(600);
  await tomar('engranaje-chico');
  let faltan = null;
  if (t.tactil) await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...(await aP([0, 0.025, 0])), id: 1 }] });
  // F20: con la columna más ancha la mesa se encuadra un poco más lejos y el dedo (que va 64 px por debajo) barre otra fila de agujeros: si en la primera no sale, se prueban las de al lado.
  for (let i = 0; i < 180 && !faltan; i++) {
    const q = await aP([(i % 60) * 0.002, [0.025, 0.035, 0.015][Math.floor(i / 60)], -0.0125]);
    if (t.tactil) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: q.x, y: q.y + TOPE.sobreElDedoPx, id: 1 }] });
    else await page.mouse.move(q.x, q.y);
    await esperar(40);
    const dice = await mano();
    if (/Faltan \d+ mm/.test(dice ?? '')) faltan = dice;
  }
  if (t.tactil) await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await esperar(200);
  const alSoltar = await mano();
  if (t.tactil) await tocar('[data-mano="siguiente"]');
  else await tecla('BracketRight');
  afirmar(!!faltan && /Engranan · 1 : 1/.test((await mano()) ?? ''), `«${faltan}» · al soltar «${alSoltar}» · Siguiente: «${await mano()}»`);
  await foto('engranan');

  // — Motor de un cilindro solo encajando, y montarlo sin «Unir» —
  await abrirVacio();
  let pasos = 0;
  const paso = async (f) => {
    pasos++;
    await f();
  };
  await paso(() => tomar('piezas-chicas'));
  await paso(() => tomar('motor-bloque'));
  await esperar(500);
  for (const [id, donde] of [['motor-ciguenal', /apoyo/], ['motor-biela', /Cigüeñal/], ['motor-piston', /Biela/], ['motor-culata', /cara de arriba/]]) {
    await paso(() => tomar(id));
    // BL-T17-GUIA: la pieza que falta ya sale en su lugar; «Siguiente» la llevaría a otro.
    if (!/para dejarl[oa] ahí/.test((await mano()) ?? '')) {
      await tocar('[data-mano="siguiente"]');
      pasos++;
      const n = await siguienteHasta(donde);
      if (n < 0) afirmar(false, `${id}: Siguiente llega a su sitio (dice «${await mano()}»)`);
      pasos += Math.max(0, n);
    }
    await paso(() => tocar('[data-mano="colocar"]'));
  }
  const armado = await grafo();
  const suyas = armado.piezas.filter((p) => p.conjunto);
  afirmar(armado.controles.some((c) => c.accion === 'acelerar' && suyas.some((p) => p.uid === c.pieza)), 'el bloque que cayó solo trae su control de acelerar');
  afirmar(suyas.length === 5, `motor de ${suyas.length} piezas en la mesa`);
  await paso(() => tocar('[data-mesa="salir"]'));
  await esperar(500);
  afirmar(await ve('#bl-app[data-mesa-salida="mano"]'), `M8: el motor va entero en la mano: «${await mano()}»`);
  await paso(() => tocar('[data-mano="siguiente"]'));
  pasos += Math.max(0, await siguienteHasta(/cara de arriba/));
  await esperar(400);
  await foto('M8');

  // M9: acostado, la base no toca nada.
  await cancelarMano();
  afirmar(await ve('[data-conjunto="suelto"]'), `M10: «${await leer('.bl-mesa-aviso__texto')}»`);
  await foto('M10');
  await tocar('[data-prueba="mesa-aviso-boton"]');
  await esperar(300);
  await tocar('[data-mano="siguiente"]');
  await tocar('[data-mano="mas"]');
  await tocar('[data-mano-eje="z"]');
  await tocar('[data-mano="girar"]');
  b = await llevar([-0.2, 0.5, 0.05], [0, 0.4, 0]);
  afirmar(await ve('[data-motivo="base"]'), `M9: «${await mano()}»`);
  await foto('M9');
  if (t.tactil) await soltar(b);
  await cancelarMano();
  await tocar('[data-prueba="mesa-aviso-boton"]');
  await tocar('[data-mano="siguiente"]');
  await siguienteHasta(/cara de arriba/);
  await paso(() => tocar('[data-mano="colocar"]'));
  await esperar(300);
  const montado = await grafo();
  const del = new Set(montado.piezas.filter((p) => p.conjunto).map((p) => p.uid));
  const afuera = montado.uniones.filter((u) => del.has(u.a.pieza) !== del.has(u.b.pieza));
  afirmar(afuera.length >= 1 && afuera.every((u) => u.tipo === 'fija') && montado.uniones.length === armado.uniones.length + afuera.length, `montado con ${afuera.length} unión fija, sin «Unir»`);
  cifras.push(`${t.id}: armar un motor de un cilindro y montarlo, ${pasos} pasos con «Siguiente»`);

  // — M2, volver sin cambios, M7 —
  await tecla('Escape');
  await tocarConjunto();
  afirmar(await ve('[data-seleccion="conjunto"]'), `M2: «${await leer('.bl-ctx-nom')}»`);
  afirmar(/5 piezas · [\d,]+ kg · unido a/.test((await leer('.bl-ctx-nom')) ?? ''), 'M2: piezas, masa y a qué está unido');
  const primera = await page.evaluate(() => document.querySelector('.bl-ctx [data-accion]')?.dataset.accion);
  afirmar(primera === 'mesa', `M2: «Abrir en la mesa» es la primera (${primera})`);
  await foto('M2');
  const igual = texto(await grafo());
  await tocar('.bl-ctx [data-accion="mesa"]');
  await esperar(400);
  afirmar(await ve('.bl-mesa[data-piezas="5"]'), '«Abrir en la mesa» lo abre con sus 5 piezas');
  afirmar((await page.evaluate(() => window.__blocky.estado().diagnostico ?? null)) === null, 'adentro no hay marcas de falla del vehículo encima del motor');
  await foto('M4-motor');
  await tocar('[data-mesa="salir"]');
  await esperar(400);
  afirmar(texto(await grafo()) === igual, 'volver sin cambios deja el vehículo igual, byte por byte');
  afirmar(await ve('[data-mesa-salida="sitio"]'), `M7: «${await leer('.bl-mesa-aviso__texto')}»`);
  await foto('M7');
  await tocar('[data-prueba="mesa-aviso-boton"]');
  await esperar(300);
  afirmar(await ve('.bl-mesa'), 'M7: «Volver a la mesa» la abre otra vez');
  await tecla('Escape');
  await tecla('Escape');
  await esperar(300);
  afirmar(!(await ve('.bl-mesa')), 'Esc sale');
  await tecla('Escape');
  await esperar(400);
  const c = await centro();
  await dosToques(c);
  afirmar(await ve('.bl-mesa'), 'dos toques en el motor lo abren');
  await tecla('KeyK');

  // — Tarea P: cambiar una cosa del motor montado y volver. Sin el paso de la medida, que es de BL-T17-GUIA: aquí se quita una pieza —
  await tocarSiHaceFalta();
  let p = 1; // Elegir el motor.
  await tocar('.bl-ctx [data-accion="mesa"]');
  await esperar(500);
  const culata = (await grafo()).piezas.find((x) => x.conjunto && x.tipo === 'motor-culata');
  await pulsar(await aP(culata.posicion));
  await esperar(300);
  const antesDeP = (await grafo()).piezas.length;
  await tocar('.bl-ctx [data-accion="quitar"]');
  await tocar('[data-mesa="salir"]');
  p += 4; // Abrir, elegir la culata, cambiarla y salir.
  await esperar(400);
  afirmar((await grafo()).piezas.length === antesDeP - 1 && !(await ve('.bl-mesa')) && p <= 6, `tarea P: ${p} pasos (tope 6)`);
  cifras.push(`${t.id}: tarea P, ${p} pasos`);
  await tecla('Control+KeyZ');
  afirmar((await grafo()).piezas.length === antesDeP, 'afuera, Deshacer pasa por lo que se cambió en la mesa');
  await tecla('Escape');

  // — «Verlo girar»: del banco se vuelve a la mesa, con lo mismo a la vista y el mismo piso de Deshacer —
  await tocarSiHaceFalta();
  await tecla('KeyK');
  const camara = () => page.evaluate(() => window.__blocky.escena.camaraTaller.position.toArray().map((x) => x.toFixed(3)).join());
  await esperar(800);
  const [ojo, conMotor] = [await camara(), await grafo()];
  const verlo = await page.evaluate((id) => window.__blockyMotor.verGirar(id), conMotor.conjuntos[0].id);
  await page.waitForFunction(() => document.querySelector('#bl-app').dataset.modo === 'manejo', null, { timeout: 15000 }).catch(() => {});
  afirmar(verlo.ok && !(await ve('.bl-mesa')), `«Verlo girar» abre el banco${verlo.ok ? '' : ` (${verlo.motivo})`}`);
  await esperar(500);
  await tecla('Escape');
  await esperar(800);
  afirmar((await ve('.bl-mesa[data-piezas="5"]')) && (await camara()) === ojo, `Esc vuelve a la mesa, con la cámara donde estaba (${ojo} · ${await camara()})`);
  afirmar(texto(await grafo()) === texto(conMotor), 'ver girar no cambia el vehículo');
  afirmar(await page.evaluate(() => [...document.querySelectorAll('[data-accion="deshacer"], [data-accion="rehacer"]')].filter((b) => b.checkVisibility()).every((b) => b.disabled)), 'y Deshacer y Rehacer apagados, como al entrar');
  await foto('vuelta-banco');
  await tecla('Control+KeyZ');
  afirmar(texto(await grafo()) === texto(conMotor), 'Deshacer sigue sin pasar del paso con que se entró');
  await tecla('KeyK');
  await page.evaluate((id) => window.__blockyMotor.verGirar(id), conMotor.conjuntos[0].id);
  await page.waitForFunction(() => document.querySelector('#bl-app').dataset.modo === 'manejo', null, { timeout: 15000 }).catch(() => {});
  await tecla('Escape');
  await esperar(500);
  afirmar(!(await ve('.bl-mesa')), 'con la mesa cerrada, del banco se vuelve al taller');
  await tecla('Escape');

  // — Probar cierra la mesa antes —
  await tocarSiHaceFalta();
  await tecla('KeyK');
  afirmar(await ve('.bl-mesa'), 'K con el motor elegido lo abre');
  await tocar('[data-accion="probar"]');
  await page.waitForFunction(() => document.querySelector('#bl-app').dataset.modo === 'manejo', null, { timeout: 15000 }).catch(() => {});
  afirmar(!(await ve('.bl-mesa')) && (await page.evaluate(() => document.querySelector('#bl-app').dataset.modo)) === 'manejo', 'Probar cierra la mesa primero');
  await tocar('[data-accion="subirNivel"], [data-accion="volver"]');
  await esperar(800);
  afirmar((await page.evaluate(() => document.querySelector('#bl-app').dataset.modo)) === 'taller' && !(await ve('.bl-mesa')), 'al volver, el taller');
  await foto('vuelta');

  // — Desde afuera, una sola pieza: duplicar, mover y quitar —
  await tecla('Escape');
  await tocarConjunto();
  await tecla('Control+KeyD');
  await esperar(300);
  let g = await grafo();
  const ids = new Set(g.piezas.filter((p) => p.conjunto).map((p) => p.conjunto));
  afirmar(ids.size === 2 && g.piezas.length === 12, `duplicar da otro conjunto (${ids.size} conjuntos, ${g.piezas.length} piezas)`);
  await foto('copia');
  await tecla('Delete');
  g = await grafo();
  afirmar(g.piezas.length === 7 && g.conjuntos.length === 1, 'quitar se lleva la copia entera');

  afirmar(errores.length === 0, `sin errores de consola${errores.length ? `: ${errores.slice(0, 3).join(' | ')}` : ''}`);
  if (!t.tactil || process.env.SOLO) await costo(page, t, afirmar);
  await ctx.close();

  // — Ayudas que usan lo de arriba —
  async function abrirVacio() {
    await page.evaluate(() => document.activeElement?.blur());
    for (let i = 0; i < 4 && (await ve('.bl-mesa')); i++) await tecla('Escape');
    if (await mano()) await cancelarMano();
    await tecla('Escape');
    await abrirGrafo(CHASIS);
  }
  async function cancelarMano() {
    await tecla('Escape');
    await esperar(400);
  }
  async function centro() {
    const h = await grafo();
    return aP(h.piezas.find((p) => p.conjunto && p.tipo === 'motor-bloque').posicion);
  }
  async function pulsar(p) {
    if (t.tactil) await page.touchscreen.tap(p.x, p.y);
    else await page.mouse.click(p.x, p.y);
  }
  async function dosToques(p) {
    await pulsar(p);
    await esperar(80);
    await pulsar(p);
    await esperar(500);
  }
  async function tocarConjunto() {
    await esperar(500);
    await pulsar(await centro());
    await esperar(300);
  }
  async function tocarSiHaceFalta() {
    await esperar(400);
    if (!(await ve('[data-seleccion="conjunto"]'))) await tocarConjunto();
  }
}

/** Mover una pieza en un conjunto de 40 dentro de un vehículo de 100: solo el trabajo de cada movimiento, sin el dibujo. Abrir y cerrar, aparte. */
async function costo(page, t, afirmar) {
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  const abierto = await page.evaluate(async () => {
    const g = structuredClone(window.__blocky.estado().grafo);
    const uno = { a: { punto: 'libre' }, b: { punto: 'libre' } };
    g.piezas = Array.from({ length: 60 }, (_, i) => ({ uid: `b${i + 1}`, tipo: 'bloque', posicion: [((i % 10) - 4.5) * 0.5, 0.25, (Math.floor(i / 10) - 2.5) * 0.5], rotacion: [0, 0, 0], enGrilla: true }));
    g.uniones = [];
    for (let i = 0; i < 60; i++) {
      if (i % 10 < 9) g.uniones.push({ uid: `x${i}`, tipo: 'fija', a: { pieza: `b${i + 1}`, punto: 'x+' }, b: { pieza: `b${i + 2}`, punto: 'x-' } });
      if (i < 50) g.uniones.push({ uid: `z${i}`, tipo: 'fija', a: { pieza: `b${i + 1}`, punto: 'z+' }, b: { pieza: `b${i + 11}`, punto: 'z-' } });
    }
    // 40 vigas chicas en 4 columnas de 10, una sobre otra, apoyadas en el piso de bloques.
    for (let i = 0; i < 40; i++) {
      const [col, alto] = [i % 4, Math.floor(i / 4)];
      g.piezas.push({ uid: `v${i + 1}`, tipo: 'viga-chica', posicion: [0.1 + col * 0.2, 0.525 + alto * 0.05, 0], rotacion: [0, 0, 0], enGrilla: false, conjunto: 'conjunto-1' });
      const fija = (uid, de, a, puntos, ancla) => g.uniones.push({ ...uno, uid, tipo: 'fija', a: { pieza: de, punto: puntos[0] }, b: { pieza: a, punto: puntos[1] }, ...(ancla ? { ancla } : {}) });
      if (alto > 0) fija(`w${i}`, `v${i - 3}`, `v${i + 1}`, ['y+', 'y-']);
      else if (col > 0) fija(`w${i}`, `v${i}`, `v${i + 1}`, ['x+', 'x-']);
      else fija(`w${i}`, 'b36', 'v1', ['libre', 'libre'], [0.1, 0.5, 0]);
    }
    g.conjuntos = [{ id: 'conjunto-1', nombre: 'Pared', posicion: [0.4, 0.5, 0], rotacion: [0, 0, 0] }];
    window.__blocky.f10.abrirGrafo(g);
    await new Promise((s) => setTimeout(s, 1200));
    return g.piezas.length;
  });
  const q = await page.evaluate(() => window.__blocky.escena.aPantalla([0.4, 0.8, -0.0125]));
  if (t.tactil) await page.touchscreen.tap(q.x, q.y);
  else await page.mouse.click(q.x, q.y);
  await esperar(400);
  const abrir = await page.evaluate(() => {
    const b = document.querySelector('.bl-ctx [data-accion="mesa"]');
    const t0 = performance.now();
    b?.click();
    return b ? performance.now() - t0 : null;
  });
  await esperar(700);
  const dentro = await page.evaluate(() => document.querySelector('#bl-app').dataset.piezas);
  afirmar(abierto === 100 && dentro === '40', `ritmo: conjunto de ${dentro} piezas en un vehículo de ${abierto}`);
  const medir = async (id) => {
    await page.locator(`.bl-mesa-paleta [data-pieza="${id}"]`).click();
    await esperar(300);
    const ms = await page.evaluate(() => {
      const { lienzo } = window.__blocky.escena;
      const e = window.__blocky.escena;
      const [a, b] = [e.aPantalla([0, 1.05, 0]), e.aPantalla([0.8, 0.55, 0])];
      const lista = [];
      const placa = () => document.querySelector('.bl-mano-texto')?.textContent;
      let con = 0;
      for (let i = 0; i < 100; i++) {
        const [x, y] = [a.x + ((b.x - a.x) * i) / 100, a.y + ((b.y - a.y) * i) / 100];
        const t0 = performance.now();
        lienzo.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerType: 'mouse', pointerId: 1, clientX: x, clientY: y }));
        lista.push(performance.now() - t0);
        if (/Viga/.test(placa() ?? '')) con++;
      }
      return { lista: lista.sort((p, r) => p - r), con };
    });
    await page.keyboard.press('Escape');
    const p90 = ms.lista[89];
    cifras.push(`${t.id}: ${id} en la mano, mediana ${ms.lista[50].toFixed(1)} ms, p90 ${p90.toFixed(1)} ms en 100 movimientos`);
    afirmar(p90 <= TOPE.previaMs, `ritmo: ${id} en la mano, p90 ${p90.toFixed(1)} ms (tope ${TOPE.previaMs})`);
  };
  await medir('viga-chica');
  await medir('eje-chico');
  await medir('engranaje-chico');
  const cerrar = await page.evaluate(() => {
    const t0 = performance.now();
    document.querySelector('[data-mesa="salir"]').click();
    return performance.now() - t0;
  });
  cifras.push(`${t.id}: abrir la mesa ${abrir?.toFixed(0)} ms, cerrarla ${cerrar.toFixed(0)} ms (100 piezas, 40 en el conjunto)`);
}

(async () => {
  fs.mkdirSync(CAPTURAS, { recursive: true });
  const { createServer } = await import('vite');
  const servidor = await createServer({ root: RAIZ, cacheDir: process.env.PUERTO ? path.join(RAIZ, 'node_modules', `.vite-${PUERTO}`) : undefined, server: { port: PUERTO, host: '127.0.0.1', strictPort: true }, logLevel: 'error' });
  await servidor.listen();
  const nav = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  try {
    for (const t of TAMANOS) await probar(nav, t);
  } finally {
    await nav.close();
    await servidor.close();
  }
  console.log(`\n${cifras.map((c) => `· ${c}`).join('\n')}`);
  console.log(fallas.length ? `\n${fallas.length} fallas:\n${fallas.map((f) => `- ${f}`).join('\n')}` : '\nTodo pasa.');
  process.exit(fallas.length ? 1 : 0);
})();
