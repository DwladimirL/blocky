// F19 (BL-T19-PIEZAS, `Transmision.md`, D-173 a D-175): las piezas de la transmisión en el taller, de punta a punta, con ratón, con el dedo y con teclado.
// Recorre los estados T1 a T21 sobre el chasis de escalera de la galería y cuenta los pasos 1 a 9 de la tarea W (del chasis con motor a probar): tope 10 desde F20, que abre en «Árbol» (la tarea entera sigue en 14; `marchas-f19.cjs`); con teclado, 8.
// T20 (rota) usa una unión marcada como rota y una causa de ejemplo: quien la escribe al volver de la prueba es el bloque FUERZA.
// Tamaños: 1280 × 800 con ratón y teclado; 1024 × 1366 y 1366 × 1024 (iPad Air 13") con toque. Capturas en tests/capturas/transmision-f19/ (o en CAPTURAS). OSCURO=1, en oscuro.
// Uso: node tests/e2e/transmision-f19.cjs   (levanta Vite en modo dev; no corre en el CI). SOLO=laptop deja un tamaño, PARTE=estados, tarea, rota o ritmo una parte y PUERTO=<n> permite correrlos a la vez.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..');
const CAPTURAS = process.env.CAPTURAS ?? path.join(RAIZ, 'tests', 'capturas', 'transmision-f19');
const PUERTO = Number(process.env.PUERTO ?? 4293);
const PARTE = process.env.PARTE ?? '';
const TAMANOS = [
  { id: 'laptop-1280x800', w: 1280, h: 800, tactil: false },
  { id: 'ipad-1024x1366', w: 1024, h: 1366, tactil: true },
  { id: 'ipad-1366x1024', w: 1366, h: 1024, tactil: true },
].filter((t) => !process.env.SOLO || t.id.includes(process.env.SOLO));
const TOPE = { tareaW: 10, tareaWTeclado: 8, msCuadro: 8, msCambio: 100, toque: 44 };
const fallas = [];

async function probar(nav, t) {
  console.log(`\n— ${t.id} (${t.tactil ? 'toque' : 'ratón y teclado'}) —`);
  const afirmar = (cond, msg) => {
    if (!cond) fallas.push(`${t.id}: ${msg}`);
    console.log(`  ${cond ? '✓' : '✗'} ${msg}`);
  };
  const ctx = await nav.newContext({ viewport: { width: t.w, height: t.h }, hasTouch: t.tactil, isMobile: t.tactil, deviceScaleFactor: 1, colorScheme: process.env.OSCURO ? 'dark' : 'light' });
  const page = await ctx.newPage();
  const errores = [];
  page.on('pageerror', (e) => errores.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errores.push(m.text()));

  const esperar = (ms) => page.waitForTimeout(ms);
  const foto = (n) => page.screenshot({ path: path.join(CAPTURAS, `${t.id}${process.env.OSCURO ? '-oscuro' : ''}-${n}.png`) });
  const grafo = () => page.evaluate(() => window.__blocky.estado().grafo);
  const camino = () => page.evaluate(() => window.__blockyTransmision.camino());
  const leer = (s) => page.evaluate((x) => [...document.querySelectorAll(x)].find((e) => e.checkVisibility())?.textContent.replace(/\s+/g, ' ').trim() ?? null, s);
  const ve = (s) => page.evaluate((x) => [...document.querySelectorAll(x)].some((e) => e.checkVisibility()), s);
  const hasta = (s) => page.waitForFunction((x) => [...document.querySelectorAll(x)].some((e) => e.checkVisibility()), s, { timeout: 6000 }).then(() => true, () => false);
  const tecla = async (k) => {
    await page.keyboard.press(k);
    await esperar(200);
  };
  const tocarEn = async ({ x, y }) => {
    if (t.tactil) await page.touchscreen.tap(x, y);
    else await page.mouse.click(x, y);
    await esperar(300);
  };
  const tocar = async (s) => {
    const l = page.locator(`${s} >> visible=true`).first();
    if (t.tactil) await l.tap({ timeout: 6000 });
    else await l.click({ timeout: 6000 });
    await esperar(300);
  };
  const enMundo = (p) => page.evaluate((q) => window.__blocky.escena.aPantalla(q), p);
  /** La ficha de la paleta, llevada a la vista. */
  const ficha = async (tipo) => {
    if (await ve('[data-izq="piezas"]')) await tocar('[data-izq="piezas"]'); // F20: el chasis abre en «Árbol»
    await tocar(`.bl-paleta [data-pieza="${tipo}"]`);
  };
  const silueta = async () => {
    await page.waitForFunction(() => window.__blockyTransmision.silueta(), null, { timeout: 6000 });
    await tocarEn(await page.evaluate(() => window.__blockyTransmision.silueta()));
  };
  const elegirFila = (papel) => tocar(`.bl-camino [data-pieza="${papel}"]`);
  const ajustar = async (papel) => {
    await tocar('[data-datos="camino"]');
    await elegirFila(papel);
    await tocar('[data-accion="ajustar"]');
    return hasta(`.bl-ajustar[data-pieza="${papel}"]`);
  };
  const soltar = async () => {
    for (let i = 0; i < 3; i++) await tecla('Escape');
  };
  const abrir = async (g) => {
    await soltar();
    await page.evaluate((x) => window.__blocky.f10.abrirGrafo(x), g);
    await esperar(500);
  };
  /** Lo que se toca con el dedo mide 44 px o más y no se sale. */
  const chicos = (s) =>
    page.evaluate(
      ([x, min]) => [...document.querySelectorAll(x)].filter((e) => e.checkVisibility()).map((e) => [e.textContent.trim().slice(0, 24), e.getBoundingClientRect()]).filter(([, r]) => r.height < min || r.left < 0 || r.right > innerWidth).map(([n, r]) => `${n} ${Math.round(r.width)}×${Math.round(r.height)}`),
      [s, TOPE.toque],
    );
  const cargar = async () => {
    await page.goto(`http://127.0.0.1:${PUERTO}/favicon.svg`);
    await page.evaluate(async () => {
      localStorage.clear();
      for (const { name } of await indexedDB.databases()) indexedDB.deleteDatabase(name);
    });
    await page.goto(`http://127.0.0.1:${PUERTO}/?ejemplo=chasis-escalera`);
    await page.waitForFunction(() => !!window.__blockyTransmision && !!window.__blocky?.autoguardado, null, { timeout: 90000 });
    await esperar(1200);
  };
  const enManejo = () => page.waitForFunction(() => document.querySelector('#bl-app').dataset.modo === 'manejo', null, { timeout: 20000 }).then(() => true, () => false);

  // — La tarea W, pasos 1 a 9 —
  if (!PARTE || PARTE === 'tarea') {
    await cargar();
    let pasos = 0;
    const paso = async (f) => {
      pasos++;
      await f();
    };
    // F20 (D-188): el chasis abre en «Árbol»; ir a «Piezas» es un paso y se cuenta.
    await paso(() => tocar('[data-izq="piezas"]'));
    for (const tipo of ['acople', 'caja-marchas', 'diferencial', 'cardan']) {
      await paso(() => ficha(tipo));
      const donde = await page.evaluate(() => {
        const m = window.__blocky.estado().candidata;
        return m && window.__blocky.escena.aPantalla(m.pieza?.posicion ?? m.posicion);
      });
      await paso(() => tocarEn(donde));
    }
    afirmar(await ve('.bl-camino[data-completo]'), `tarea W: las cuatro, cada una con su silueta, y el camino queda completo (${await leer('.bl-camino-lista')})`);
    await paso(() => tocar('[data-accion="probar"]'));
    afirmar((await enManejo()) && pasos <= TOPE.tareaW, `tarea W, pasos 1 a 9: ${pasos} ${t.tactil ? 'con el dedo' : 'con ratón'} (tope ${TOPE.tareaW})`);
    if (!t.tactil) {
      await cargar();
      let n = 0;
      const k = async (x) => (n++, tecla(x));
      await k('Control+KeyF');
      n++;
      await page.keyboard.type('aco');
      await esperar(300);
      await k('Enter');
      await k('Enter');
      afirmar(await hasta('.bl-camino[data-falta="caja"]'), 'teclado: Ctrl + F, «aco», Intro, Intro pone el acople');
      for (let i = 0; i < 3; i++) await k('KeyQ');
      afirmar(await ve('.bl-camino[data-completo]'), 'teclado: Q × 3 completa el camino');
      await k('KeyP');
      afirmar((await enManejo()) && n <= TOPE.tareaWTeclado, `tarea W con teclado, hasta probar: ${n} (tope ${TOPE.tareaWTeclado})`);
    }
  }

  // — Los estados —
  if (!PARTE || PARTE === 'estados') {
    await cargar();
    const BASE = await grafo();
    afirmar(!(await ve('.bl-datos-pestanas')), 'sin piezas de transmisión no hay pestañas');
    await ficha('acople');
    afirmar(await hasta('[data-mano][data-pieza="acople"]'), `T1: el acople sale en la brida del motor (${await leer('.bl-mano-texto')})`);
    await foto('T1');
    await tocar('[data-mano="colocar"]');
    afirmar(await hasta('.bl-camino [data-pieza="acople"][data-e="ok"]'), `T2: unido (${await leer('.bl-avisos, .bl-aviso')})`);
    await esperar(500);
    await foto('T2-T9');
    afirmar(await ve('.bl-camino[data-falta="caja"]'), `T9: «${await leer('.bl-camino-ahora h3')}» y sus botones (${await leer('.bl-camino-ahora')})`);
    afirmar((await page.evaluate(() => document.querySelectorAll('.bl-camino-marcas [data-e="falta"]').length)) === 3, 'T9: tres siluetas con su disco +');
    afirmar(await ve('[data-camino="completar"]'), 'T9: «Poner todo lo que falta»');
    afirmar((await leer('[data-camino-teclas]')) === (t.tactil ? null : 'Q pone la pieza que falta · Mayús + Q las pone todas · P prueba'), 'T13: la línea de teclas, solo con teclado');
    if (t.tactil) afirmar((await chicos('.bl-datos-pestanas button, .bl-camino button')).length === 0, `lo que se toca mide ${TOPE.toque} px o más ${await chicos('.bl-datos-pestanas button, .bl-camino button')}`);
    await silueta();
    afirmar(await hasta('.bl-camino [data-pieza="caja"][data-e="ok"]'), 'tocar la silueta de puntos pone la que sigue');
    afirmar((await leer('.bl-camino-ahora'))?.includes('Primero el diferencial') ?? false, 'con cardán y diferencial por poner, primero el diferencial');
    const SIN_DIF = await grafo();

    await ficha('diferencial');
    afirmar(await hasta('[data-mano][data-semiejes="2"]'), `T3: el diferencial con sus dos ejes (${await leer('.bl-mano-texto')})`);
    await foto('T3');
    // T4: lejos de las ruedas.
    const lejos = await enMundo([0, 0.5, 0]);
    await tocarEn(lejos);
    afirmar(await hasta('[data-mano-motivo="sin-ruedas"]'), `T4: ${await leer('.bl-mano-texto')}`);
    await foto('T4');
    await soltar();
    await abrir(SIN_DIF);
    await tecla('KeyQ');
    const SIN_CARDAN = await grafo();
    afirmar(await ve('.bl-camino[data-falta="cardan"]'), `T10: ${await leer('.bl-camino [data-pieza="cardan"]')}; ruedas ${await leer('.bl-camino [data-pieza="ruedas"]')}`);
    await foto('T10');
    await tocar('[data-datos="marchas"]');
    const celdas = await page.evaluate(() => [...document.querySelectorAll('.bl-marchas-tabla[data-sin] td')].map((e) => e.textContent.trim()));
    afirmar(celdas.length > 0 && celdas.every((c) => c === '—'), `T19: «—» en las ${celdas.length} celdas y «${await leer('.bl-marchas-sin')}»`);
    await foto('T19');
    await tocar('[data-datos="camino"]');
    await ficha('cardan');
    afirmar(await hasta('[data-mano][data-pieza="cardan"]'), `T5: ${await leer('.bl-mano-texto')}`);
    await foto('T5');
    const bajar = (m) => ({ ...SIN_CARDAN, piezas: SIN_CARDAN.piezas.map((p) => (p.tipo === 'diferencial' ? { ...p, posicion: [p.posicion[0], p.posicion[1] - m, p.posicion[2]] } : p)) });
    await abrir(bajar(0.1));
    await ficha('cardan');
    afirmar((await hasta('[data-mano-motivo="angulo-avisa"]')) && !(await ve('[data-mano="colocar"][aria-disabled="true"]')), `T6: ${await leer('.bl-mano-texto')}`);
    afirmar((await leer('.bl-camino-marcas b')) === '22°', 'T6: los grados, junto a la pieza');
    await foto('T6');
    await abrir(bajar(0.25));
    await ficha('cardan');
    afirmar((await hasta('[data-mano-motivo="angulo-no"]')) && (await ve('[data-mano="colocar"][aria-disabled="true"]')), `T7: ${await leer('.bl-mano-texto')}; Colocar apagado`);
    await foto('T7');

    // T8: el acople sobre la reductora.
    await abrir({ ...BASE, piezas: [...BASE.piezas, { uid: 'x1', tipo: 'caja-cambios', posicion: [0, 1.3, -0.3], rotacion: [0, 0, 0], enGrilla: false }] });
    await ficha('acople');
    const reductora = await enMundo([0, 1.3, -0.3]);
    await tocarEn(reductora);
    afirmar(await hasta('[data-mano-motivo="brida"]'), `T8: ${await leer('.bl-mano-texto')}`);
    await foto('T8');

    // T11 y T21.
    await abrir(SIN_CARDAN);
    await tocar('[data-camino="poner"]');
    const COMPLETO = await grafo();
    const marcas = await page.evaluate(() => [...document.querySelectorAll('.bl-camino-lista [data-e]')].map((e) => e.dataset.e));
    afirmar((await ve('.bl-camino[data-completo]')) && marcas.length === 6 && marcas.every((e) => e === 'ok'), `T11: seis ✓ (${marcas.join(' ')})`);
    await esperar(300);
    await foto('T11');
    await tocar('[data-prueba="irrompible"]');
    afirmar((await ve('[data-irrompible="true"]')) && (await grafo()).irrompible === true, `T21: ${await leer('.bl-irrompible p')}`);
    await foto('T21');
    await tocar('[data-prueba="irrompible"]');
    await tocar('[data-datos="marchas"]');
    afirmar((await ve('.bl-marchas-tabla:not([data-sin])')) && (await ve('.bl-limita')), `T18: ${await leer('.bl-marchas-tabla tbody')} · ${await leer('.bl-limita')}`);
    await foto('T18');
    await tocar('[data-datos="vehiculo"]');
    afirmar(await ve('.bl-en-las-ruedas'), `Vehículo: ${await leer('.bl-en-las-ruedas')}`);
    await foto('vehiculo');

    await tocar('[data-datos="camino"]');
    await ficha('cardan');
    afirmar(await hasta('[data-mano-motivo="ciclo"]'), `T12: ${await leer('.bl-mano-texto')}`);
    await foto('T12');
    await soltar();

    // — Ajustar —
    afirmar(await ajustar('acople'), 'T14: Ajustar abre en el acople');
    afirmar(!(await ve('[data-al-arrancar]')), 'T14: el embrague no multiplica al arrancar');
    await tocar('[data-prueba="t-convertidor"]');
    afirmar((await leer('[data-al-arrancar]'))?.includes('× 2,2') ?? false, `T14: ${await leer('[data-al-arrancar]')}`);
    await foto('T14');
    if (t.tactil) afirmar((await chicos('.bl-ajustar button')).length === 0, `Ajustar: lo que se toca mide ${TOPE.toque} px o más ${await chicos('.bl-ajustar button')}`);
    await soltar();

    afirmar((await ajustar('caja')) && (await ve('.bl-marchas-lista')), `T15: ${await leer('.bl-marchas-lista')}`);
    await foto('T15');
    const largo = async () => (await grafo()).piezas.find((p) => p.tipo === 'cardan').transmision?.cardanLargoM ?? (await leer('.bl-camino [data-pieza="cardan"] small'));
    await tocar('[data-paso="marchas"] [data-mas="-1"]');
    afirmar((await grafo()).piezas.find((p) => p.tipo === 'caja-marchas').transmision?.marchas?.length === 4 && !!(await camino()).completo, `T15: con 4 marchas la caja se acorta y el camino sigue completo (${await largo()})`);
    await soltar();

    afirmar(await ajustar('cardan'), 'T16: Ajustar abre en el cardán');
    await tocar('[data-medida="a-mano"]');
    afirmar(await ve('.bl-medida[data-mano]'), `T16: ${await leer('.bl-medida[data-mano] h4')}`);
    for (let i = 0; i < 12 && !(await ve('.bl-medida-aviso')); i++) await tocar('[data-paso^="medida:"] [data-mas="-1"]');
    afirmar(await ve('.bl-medida-aviso'), `T16: ${await leer('.bl-medida-aviso')}`);
    await foto('T16');
    await soltar();
    await tocar('[data-datos="camino"]');
    afirmar(await ve('.bl-camino [data-e="avisa"]'), `camino: ${await leer('.bl-camino [data-e="avisa"]')}`);
    await foto('avisa');

    afirmar((await ajustar('diferencial')) && (await page.evaluate(() => document.querySelectorAll('.bl-ajustar [role="radio"]').length)) === 3, 'T17: tres tipos de diferencial, cada uno con su frase');
    await foto('T17');

    // T20: el cardán volvió roto, con una causa de ejemplo.
    const cardan = COMPLETO.piezas.find((p) => p.tipo === 'cardan').uid;
    const roto = structuredClone(COMPLETO);
    const caja = COMPLETO.piezas.find((p) => p.tipo === 'caja-marchas').uid;
    // El tramo que se corta es el que le llega: de la caja al cardán.
    const tramo = roto.uniones.find((u) => [u.a.pieza, u.b.pieza].includes(cardan) && [u.a.pieza, u.b.pieza].includes(caja));
    tramo.rota = true;
    await soltar();
    await page.evaluate(([c, uid]) => (window.__blocky.escena.transmision.rotas = [{ pieza: c, papel: 'cardan', llega: 7300, aguanta: 6980, unidad: 'rpm', uso: 7300 / 6980, tramo: { por: 'union', uid } }]), [cardan, tramo.uid]);
    await abrir(roto);
    afirmar(await ve('.bl-camino [data-e="rota"]'), `T20: ${await leer('.bl-camino-ahora')}`);
    await foto('T20');
    const pieza = await page.evaluate(() => window.__blockyTransmision.camino().filas.find((f) => f.e === 'rota')?.uid);
    await page.evaluate((u) => document.querySelector(`.bl-camino [data-uid="${u}"]`)?.click(), pieza);
    await esperar(400);
    afirmar(await ve('.bl-contextual [data-accion="reparar"], [data-accion="reparar"]'), 'T20: elegida, la barra trae Reparar');
    await tocar('.bl-camino-ahora [data-camino="reparar"]');
    afirmar((await ve('.bl-camino[data-completo]')) && !(await grafo()).uniones.some((u) => u.rota), 'T20: Reparar la deja entera');
    await page.evaluate(() => (window.__blocky.escena.transmision.rotas = []));

    // — Un paso de Deshacer para todo lo que falta —
    await abrir(SIN_DIF);
    await tecla('Shift+KeyQ');
    afirmar(await ve('.bl-camino[data-completo]'), 'Mayús + Q las pone todas');
    await tecla('Control+KeyZ');
    afirmar(JSON.stringify(await grafo()) === JSON.stringify(SIN_DIF), 'y un solo Deshacer las quita todas');
  }

  // — De verdad: un cardán flaco puesto a mano se rompe en la prueba y vuelve roto —
  if (!PARTE || PARTE === 'rota') {
    await cargar();
    await ficha('acople');
    await tocar('[data-mano="colocar"]');
    await tocar('[data-camino="completar"]');
    const g = await grafo();
    await abrir({ ...g, piezas: g.piezas.map((p) => (p.tipo === 'cardan' ? { ...p, transmision: { cardanMaterial: 'aluminio', cardanDiametroMm: 25, cardanParedMm: 1 } } : p)) });
    afirmar(await ve('.bl-camino [data-pieza="cardan"][data-e="avisa"]'), `antes de probar avisa: ${await leer('.bl-camino [data-pieza="cardan"]')}`);
    await tocar('[data-accion="probar"]');
    await enManejo();
    await page.keyboard.down('KeyW');
    const rompio = await page.waitForFunction(() => window.__blocky.estado().telemetria?.transmisiones?.some((x) => x.rotas.length), null, { timeout: 30000 }).then(() => true, () => false);
    await page.keyboard.up('KeyW');
    afirmar(rompio, 'en la prueba el cardán flaco se rompe');
    await esperar(400);
    await foto('manejo-rota');
    await tocar('[data-accion="volver"]');
    await esperar(900);
    afirmar((await ve('.bl-camino [data-pieza="cardan"][data-e="rota"]')) && /(Le llegaron|Giró a)/.test((await leer('.bl-camino-ahora')) ?? ''), `vuelve roto y dice la causa de la prueba: ${await leer('.bl-camino-ahora')}`);
    await foto('volvio-rota');
    await tocar('[data-camino="a-la-medida"]');
    afirmar((await ve('.bl-camino[data-completo]')) && !(await grafo()).piezas.find((p) => p.tipo === 'cardan').transmision?.cardanDiametroMm, '«Hacerlo a la medida» la repara y vuelve a seguir al motor');
  }

  // — Ritmo con 100 piezas —
  if (!PARTE || PARTE === 'ritmo') {
    await cargar();
    await ficha('acople');
    await tocar('[data-mano="colocar"]');
    await tocar('[data-camino="completar"]');
    const g = await grafo();
    const faltan = 100 - g.piezas.length;
    const piezas = Array.from({ length: faltan }, (_, i) => ({ uid: `q${i}`, tipo: 'bloque', posicion: [((i % 10) - 4.5) * 0.5, 1.8 + Math.floor(i / 10) * 0.5, 1.5], rotacion: [0, 0, 0], enGrilla: true }));
    const uniones = piezas.map((p, i) => ({ uid: `qu${i}`, tipo: 'fija', a: i % 10 ? { pieza: `q${i - 1}`, punto: 'x+' } : i ? { pieza: `q${i - 10}`, punto: 'y+' } : { pieza: 'm1', punto: 'libre' }, b: { pieza: p.uid, punto: i % 10 ? 'x-' : 'y-' } })).slice(1);
    const cien = { ...g, piezas: [...g.piezas, ...piezas], uniones: [...g.uniones, ...uniones] };
    const p90 = (x) => [...x].sort((a, b) => a - b)[Math.floor(x.length * 0.9)];
    const dice = (que, ms, tope) => afirmar(ms <= tope, `ritmo, 100 piezas: ${que}, ${ms.toFixed(1)} ms (tope ${tope})`);
    const sinCardan = { ...cien, piezas: cien.piezas.filter((p) => p.tipo !== 'cardan') };
    const c = cien.piezas.find((p) => p.tipo === 'cardan').uid;
    sinCardan.uniones = cien.uniones.filter((u) => ![u.a.pieza, u.b.pieza].includes(c));
    sinCardan.giros = cien.giros.filter((u) => ![u.a.pieza, u.b.pieza].includes(c));
    await abrir(sinCardan);
    afirmar((await grafo()).piezas.length === 99 && (await ve('.bl-camino[data-falta="cardan"]')), 'ritmo: 99 piezas y el cardán por poner');
    await ficha('cardan');
    // Un toque en el suelo la suelta de la guía: desde ahí sigue al ratón.
    await tocarEn(await enMundo([1.2, 0.02, -1.2]));
    const mover = await page.evaluate(() => {
      const e = window.__blocky.escena;
      const [a, b] = [e.aPantalla([1.2, 0, -1.6]), e.aPantalla([-0.4, 0.4, 0.4])];
      return Array.from({ length: 80 }, (_, i) => {
        const [x, y] = [a.x + ((b.x - a.x) * i) / 80, a.y + ((b.y - a.y) * i) / 80];
        const t0 = performance.now();
        e.lienzo.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerType: 'mouse', pointerId: 1, clientX: x, clientY: y }));
        return performance.now() - t0;
      });
    });
    dice('mover una pieza en la mano, p90', p90(mover), TOPE.msCuadro);
    await soltar();
    /** Cuánto ocupa la página un cambio: lo que tarda el toque más el cuadro que lo pinta, sin contar el dibujo por software. */
    const cambio = (s) =>
      page.evaluate((x) => {
        const b = [...document.querySelectorAll(x)].find((q) => q.checkVisibility());
        const t0 = performance.now();
        b.click();
        return performance.now() - t0;
      }, s);
    dice('poner el cardán, ya hecho', await cambio('[data-camino="poner"]'), TOPE.msCambio);
    await esperar(400);
    await ajustar('diferencial');
    const pasos = [];
    for (let i = 0; i < 12; i++) {
      pasos.push(await cambio(`[data-paso="numero:relacionFinal"] [data-mas="${i % 2 ? -1 : 1}"]`));
      await esperar(60);
    }
    dice('un ajuste ya hecho, el peor de 12', Math.max(...pasos), TOPE.msCambio);
    console.log(`    llamadas de dibujo que suma: ${await page.evaluate(() => window.__blockyTransmision.llamadas())}`);
  }

  afirmar(errores.length === 0, `sin errores en la consola ${[...new Set(errores)].slice(0, 3).join(' | ')}`);
  await ctx.close();
}

(async () => {
  fs.mkdirSync(CAPTURAS, { recursive: true });
  const { createServer } = await import('vite');
  const servidor = await createServer({ root: RAIZ, logLevel: 'error', cacheDir: process.env.PUERTO ? path.join(RAIZ, 'node_modules', `.vite-${PUERTO}`) : undefined, server: { port: PUERTO, host: '127.0.0.1', strictPort: true } });
  await servidor.listen();
  const nav = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  try {
    for (const t of TAMANOS) await probar(nav, t).catch((e) => (fallas.push(`${t.id}: se cortó: ${e.message.split('\n')[0]}`), console.log(e.stack)));
  } finally {
    await nav.close();
    await servidor.close();
  }
  console.log(fallas.length ? `\n${fallas.length} fallas:\n${fallas.map((f) => `- ${f}`).join('\n')}` : '\nTodo pasa.');
  process.exit(fallas.length ? 1 : 0);
})();
