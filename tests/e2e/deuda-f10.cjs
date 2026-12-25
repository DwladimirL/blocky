// BL-T11-DEUDA (criterios 4 y 5 de F11): la cola de F10 de punta a punta en Chromium (Playwright), sobre `?ejemplo=chasis-esculpido`.
// S12  la caja marca con contorno lo que toca mientras se arrastra (Mayús + arrastrar con ratón; mantener 0,6 s y arrastrar con el dedo) y la placa cuenta.
// ES3  la pieza recién colocada queda elegida (en el suelo, con encaje sobre una cara y con el espejo) y la barra muestra sus acciones; un paso de deshacer.
// SM6  «Volteado» se apaga antes, con su motivo, si la pieza cruza X = 0 o la copia chocaría.
// S17  «Guardar como pieza» con la silueta de 64 × 48; en el iPad la escena queda ≥ 60 %.
// ES5  colocar con el teclado (1280): [ pone el fantasma en la cara, flechas lo deslizan 0,125 m, R y Mayús + R lo giran 15°, anillo «⟲N», Intro coloca.
// Teléfono (390 × 844 y 844 × 390), solo «no se rompe»: «Más» y el modo técnico dejan ver parte de la escena; «Guardar como pieza» y el interruptor técnico
// se alcanzan.
// Criterio 5: costo del raycast del encaje con 40 piezas esculpidas, en este Chromium (sin la memoria de mallas = como antes, y con ella).
// Tamaños: 1280 × 800 ratón y teclado; 1024 × 1366 y 1366 × 1024 (iPad Air 13") con toque; 390 × 844 y 844 × 390. Capturas en tests/capturas/deuda-f10/.
// Uso: npm run deuda-f10   (levanta Vite en modo dev; no corre en el CI)
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..');
const CAPTURAS = path.join(RAIZ, 'tests', 'capturas', 'deuda-f10');
const PUERTO = 4251;
const BASE = `http://127.0.0.1:${PUERTO}/?ejemplo=chasis-esculpido`;
const fallas = [];
const errores = [];
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

function afirmar(cond, msg) {
  if (!cond) fallas.push(msg);
  console.log(`  ${cond ? '✓' : '✗'} ${msg}`);
}

const TAMANOS = [
  { id: 'laptop-1280x800', w: 1280, h: 800, tactil: false },
  { id: 'ipad-1024x1366', w: 1024, h: 1366, tactil: true, ipad: true },
  { id: 'ipad-1366x1024', w: 1366, h: 1024, tactil: true, ipad: true },
  { id: 'telefono-390x844', w: 390, h: 844, tactil: true, telefono: true },
  { id: 'telefono-844x390', w: 844, h: 390, tactil: true, telefono: true },
].filter((t) => !process.env.SOLO || t.id.startsWith(process.env.SOLO));

/** Escena libre en % (rejilla de 48 × 48 donde lo de arriba es el lienzo o el gizmo), como BL-F10-VIVO y cierre-t10. */
function escenaLibre() {
  let libre = 0;
  let total = 0;
  for (let x = 4; x < innerWidth; x += innerWidth / 48)
    for (let y = 4; y < innerHeight; y += innerHeight / 48) {
      total++;
      const e = document.elementFromPoint(x, y);
      if (e && (e.id === 'bl-lienzo' || e.closest('.bl-gizmo'))) libre++;
    }
  return Math.round((1000 * libre) / total) / 10;
}

/** ¿Se alcanza el elemento? (lo trae a la vista si su hoja se desplaza, y mira que el centro sea suyo). */
function alcanzable(sel) {
  const e = [...document.querySelectorAll(sel)].find((x) => x.getBoundingClientRect().width > 0);
  if (!e) return false;
  e.scrollIntoView({ block: 'nearest' });
  const r = e.getBoundingClientRect();
  if (r.top < 0 || r.left < 0 || r.bottom > innerHeight || r.right > innerWidth) return false;
  const c = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return !!c && (c === e || e.contains(c));
}

async function recorrido(nav, t) {
  console.log(`\n— ${t.id} (${t.tactil ? 'toque' : 'ratón y teclado'}) —`);
  const ctx = await nav.newContext({ viewport: { width: t.w, height: t.h }, hasTouch: t.tactil, isMobile: t.tactil, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  page.on('pageerror', (e) => errores.push(`${t.id}: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && errores.push(`${t.id} consola: ${m.text()}`));
  let n = 0;
  const captura = async (paso) => {
    n++;
    await esperar(200);
    await page.screenshot({ path: path.join(CAPTURAS, `${t.id}-${String(n).padStart(2, '0')}-${paso}.png`) });
  };
  const estado = () => page.evaluate(() => window.__blocky.estado());
  const aPant = (p) => page.evaluate((q) => window.__blocky.escena.aPantalla(q), p);
  const visible = (sel) => page.locator(`${sel} >> visible=true`).count();
  const tocar = async (sel) => {
    const l = page.locator(`${sel} >> visible=true`).first();
    if (t.tactil) await l.tap({ timeout: 5000 });
    else await l.click({ timeout: 5000 });
    await esperar(350);
  };
  const tocarEn = async (q) => {
    if (t.tactil) await page.touchscreen.tap(q.x, q.y);
    else {
      await page.mouse.move(q.x - 3, q.y);
      await page.mouse.move(q.x, q.y);
      await esperar(150);
      await page.mouse.click(q.x, q.y);
    }
    await esperar(400);
  };
  /** Pone la pieza en la mano donde se toca: con el dedo, el toque apunta y «Colocar» la pone. */
  const poner = async (q) => {
    await tocarEn(q);
    if (t.tactil) await tocar('[data-prueba="confirmar"]');
    await esperar(300);
  };
  const soltar = async () => {
    await page.evaluate(() => document.activeElement?.blur());
    for (let i = 0; i < 3; i++) (await page.keyboard.press('Escape'), await esperar(80));
    await esperar(250);
  };
  const abrir = async (g) => {
    await page.evaluate((g) => window.__blocky.f10.abrirGrafo(g), g);
    await esperar(500);
    await soltar();
  };
  const vacio = () => ({ nombre: 'Prueba', piezas: [], uniones: [], cables: [], controles: [] });
  const bloque = (uid, x, y = 0.25, z = 0) => ({ uid, tipo: 'bloque', posicion: [x, y, z], rotacion: [0, 0, 0], enGrilla: true });
  /** Toca la pieza donde esté libre en pantalla; true si quedó elegida. */
  const elegir = async (uid) => {
    const p = (await estado()).grafo.piezas.find((q) => q.uid === uid);
    const [x, y, z] = p.posicion;
    for (const c of [[x, y + 0.2, z], p.posicion, [x, y, z + 0.2], [x, y, z - 0.2]]) {
      const s = await aPant(c);
      if (!s || s.x < 0 || s.y < 0 || s.x > t.w || s.y > t.h) continue;
      if (!(await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.id === 'bl-lienzo', [s.x, s.y]))) continue;
      await tocarEn(s);
      const sel = (await estado()).seleccion.seleccion;
      if (sel.pieza === uid) return true;
      await soltar();
    }
    return false;
  };

  await page.goto(BASE);
  await page.waitForFunction(() => !!window.__blocky?.f10, null, { timeout: 90000 });
  await esperar(1200);
  await page.evaluate(() => window.__blocky.tecnico.panel.fijarEncendido(false));

  if (t.telefono) {
    // — Teléfono: solo «no se rompe» —
    afirmar(await elegir('b5'), 'elegir el Bloque 5');
    await tocar('.bl-ctx [data-accion="mas"]');
    const escMas = await page.evaluate(escenaLibre);
    afirmar(escMas >= 30, `con «Más» se ve parte de la escena (${escMas} %)`);
    afirmar(await page.evaluate(alcanzable, '.bl-mas [data-accion="guardarComoPieza"]'), '«Guardar como pieza» se alcanza en «Más»');
    afirmar(await page.evaluate(alcanzable, '[data-prueba="modo-tecnico"]'), 'el interruptor del modo técnico se alcanza en «Más»');
    await captura('mas');
    await tocar('[data-prueba="modo-tecnico"]');
    await esperar(300);
    const escTec = await page.evaluate(escenaLibre);
    afirmar((await visible('.bl-tecnico')) === 1 && escTec >= 30, `con la hoja técnica se ve parte de la escena (${escTec} %)`);
    await captura('tecnico');
    await page.evaluate(() => window.__blocky.tecnico.panel.fijarEncendido(false));
    await esperar(300);
    await page.evaluate(() => document.dispatchEvent(new CustomEvent('bl:guardar-como-pieza', { detail: { piezas: ['b5'] } })));
    await esperar(700);
    afirmar(await page.evaluate(alcanzable, '.bl-guardar [data-mia="guardar"]'), '«Guardar» de la hoja se alcanza');
    await captura('guardar');
    await ctx.close();
    return;
  }

  // — S12 · la caja marca lo que toca —
  await soltar();
  const r1 = await aPant([0.9, 0.6, 0.9]);
  const r2 = await aPant([-0.9, 0, -0.2]);
  const desde = { x: Math.max(8, Math.min(r1.x, r2.x)), y: Math.max(80, Math.min(r1.y, r2.y)) };
  const hasta = { x: Math.max(r1.x, r2.x), y: Math.max(r1.y, r2.y) };
  let durante = null;
  const leerMarcas = () =>
    page.evaluate(() => {
      const s = document.querySelector('[data-prueba="caja-marcas"]');
      return { marcadas: Number(s?.dataset.marcadas ?? 0), poligonos: s?.querySelectorAll('polygon').length ?? 0, visible: !!s && s.style.display !== 'none', placa: document.querySelector('[data-prueba="caja-placa"]')?.textContent ?? '' };
    });
  if (t.tactil) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: desde.x, y: desde.y, id: 1 }] });
    await esperar(800);
    for (let i = 1; i <= 10; i++) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: desde.x + ((hasta.x - desde.x) * i) / 10, y: desde.y + ((hasta.y - desde.y) * i) / 10, id: 1 }] });
      await esperar(30);
    }
    durante = await leerMarcas();
    await captura('S12-caja-arrastrando');
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } else {
    await page.mouse.move(desde.x, desde.y);
    await page.keyboard.down('Shift');
    await page.mouse.down();
    for (let i = 1; i <= 10; i++) await page.mouse.move(desde.x + ((hasta.x - desde.x) * i) / 10, desde.y + ((hasta.y - desde.y) * i) / 10);
    durante = await leerMarcas();
    await captura('S12-caja-arrastrando');
    await page.mouse.up();
    await page.keyboard.up('Shift');
  }
  await esperar(400);
  const trasCaja = (await estado()).seleccion.seleccion;
  const elegidas = trasCaja.piezas?.length ?? (trasCaja.tipo === 'pieza' ? 1 : 0);
  afirmar(durante.visible && durante.marcadas > 0 && durante.poligonos === durante.marcadas, `mientras se arrastra, ${durante.marcadas} piezas marcadas con contorno (${durante.poligonos} polígonos)`);
  afirmar(durante.placa === `Caja · ${durante.marcadas} pieza${durante.marcadas === 1 ? '' : 's'}`, `la placa cuenta lo marcado («${durante.placa}»)`);
  afirmar(elegidas === durante.marcadas, `al soltar quedan elegidas las marcadas (${elegidas})`);
  afirmar(!(await leerMarcas()).visible, 'al soltar se quitan las marcas');

  // — SM6 · Volteado apagado antes —
  await abrir({ ...vacio(), piezas: [bloque('b1', 0), bloque('b2', 1), bloque('b3', -1, 0.25, 1.5), bloque('b4', 1, 0.25, 1.5)] });
  afirmar(await elegir('b1'), 'elegir el Bloque que cruza X = 0');
  // F18: «Volteado» está en «Más».
  await tocar('[data-prueba="ctx-mas"]');
  const v1 = await page.evaluate(() => {
    const b = [...document.querySelectorAll('[data-accion="volteado"]')].find((x) => x.getBoundingClientRect().width > 0);
    return b ? { apagado: b.getAttribute('aria-disabled') === 'true', title: b.title, motivo: b.dataset.motivo } : null;
  });
  afirmar(!!v1?.apagado && /cruza el plano/i.test(v1.title), `«Volteado» apagado con su motivo en el title: «${v1?.title}»`);
  await captura('SM6-cruza');
  await soltar();
  afirmar(await elegir('b4'), 'elegir el Bloque cuya copia chocaría (otro en el lugar del otro lado)');
  await tocar('[data-prueba="ctx-mas"]');
  const v2 = await page.evaluate(() => {
    const b = [...document.querySelectorAll('[data-accion="volteado"]')].find((x) => x.getBoundingClientRect().width > 0);
    return b ? { apagado: b.getAttribute('aria-disabled') === 'true', title: b.title } : null;
  });
  afirmar(!!v2?.apagado, `«Volteado» apagado antes de tocarlo cuando la copia chocaría: «${v2?.title}»`);
  const nAntes = (await estado()).grafo.piezas.length;
  // Un botón con aria-disabled no se puede tocar para Playwright: se toca igual (force) para ver que no hace nada y dice el motivo.
  if (v2) {
    const l = page.locator('[data-accion="volteado"] >> visible=true').first();
    if (t.tactil) await l.tap({ force: true });
    else await l.click({ force: true });
    await esperar(350);
  }
  const motivo = await page.locator('[data-prueba="ctx-motivo"]').first().innerText().catch(() => '');
  afirmar((await estado()).grafo.piezas.length === nAntes && /chocar/.test(motivo), `tocarlo no cambia nada y dice por qué («${motivo}»)`);
  await soltar();
  afirmar(await elegir('b2'), 'elegir el Bloque con lugar libre del otro lado');
  await tocar('[data-prueba="ctx-mas"]');
  const v3 = await page.evaluate(() => [...document.querySelectorAll('[data-accion="volteado"]')].find((x) => x.getBoundingClientRect().width > 0)?.getAttribute('aria-disabled'));
  afirmar(v3 !== 'true', '«Volteado» encendido cuando sí se puede');

  // — ES3 · la pieza recién colocada queda elegida —
  await abrir(vacio());
  await tocar('[data-prueba="pieza-bloque"]');
  await esperar(500);
  await poner(await aPant([0.25, 0, 0.25]));
  let e = await estado();
  const puesta = e.grafo.piezas[0]?.uid;
  afirmar(!!puesta && e.seleccion.seleccion.tipo === 'pieza' && e.seleccion.seleccion.pieza === puesta, `en el suelo: queda elegida ${puesta} (${JSON.stringify(e.seleccion.seleccion)})`);
  afirmar((await visible('.bl-ctx [data-accion="quitar"]')) === 1, 'la barra muestra sus acciones (Quitar)');
  await captura('ES3-suelo');
  // Con el encaje, sobre la cara de arriba del Bloque: una Aleta.
  if (t.tactil) await tocar('[data-prueba="pieza-bloque"]');
  else await page.keyboard.press('Escape');
  await esperar(300);
  await tocar('[data-prueba="pieza-aleta"]');
  await esperar(500);
  const b = (await estado()).grafo.piezas[0];
  await poner(await aPant([b.posicion[0] + 0.1, b.posicion[1] + 0.25, b.posicion[2] + 0.1]));
  e = await estado();
  const aleta = e.grafo.piezas.find((p) => p.tipo === 'aleta');
  afirmar(!!aleta && e.seleccion.seleccion.pieza === aleta.uid, `con encaje sobre la cara: queda elegida la Aleta (${aleta?.uid})`);
  await captura('ES3-encaje');
  const nConAleta = e.grafo.piezas.length;
  await page.evaluate(() => window.__blocky.modelo?.deshacer?.());
  await page.keyboard.press('Control+z');
  await esperar(400);
  e = await estado();
  afirmar(e.grafo.piezas.length === nConAleta - 1 && !e.grafo.piezas.some((p) => p.tipo === 'aleta'), 'un paso de deshacer quita la Aleta (elegirla no fue un paso)');
  // Con el espejo: se elige la puesta, no su gemela (sobre la cara de atrás de un Bloque de la izquierda; su gemela va a la derecha).
  await abrir({ ...vacio(), piezas: [bloque('b1', 0.5)] });
  await page.evaluate(() => window.__blocky.f10.ponerEspejo(true));
  await tocar('[data-prueba="pieza-bloque"]');
  await esperar(400);
  await poner(await aPant([0.5, 0.25, -0.251]));
  e = await estado();
  const nueva = e.grafo.piezas.filter((p) => p.tipo === 'bloque' && p.posicion[2] < -0.25);
  const sel = e.seleccion.seleccion;
  afirmar(nueva.length === 2 && sel.tipo === 'pieza' && nueva.some((p) => p.uid === sel.pieza && p.posicion[0] > 0), `con el espejo: cae con su gemela y queda elegida la que se puso (${sel.pieza}; ${nueva.map((p) => p.uid + '@' + p.posicion.join(',')).join(' ')})`);
  await captura('ES3-espejo');
  await soltar();
  await page.evaluate(() => window.__blocky.f10.ponerEspejo(false));

  // — ES5 · colocar con el teclado (1280) —
  if (!t.tactil) {
    await abrir({ ...vacio(), piezas: [bloque('b1', 0.5)] });
    await tocar('[data-prueba="pieza-aleta"]');
    await page.evaluate(() => document.activeElement?.blur());
    await page.mouse.move(2, t.h - 2);
    await esperar(200);
    await page.keyboard.press('BracketRight');
    await esperar(300);
    let c = (await estado()).candidata;
    const enCara = !!c?.encaje;
    afirmar(enCara, `[ pone el fantasma sobre la cara de un punto (${c?.encaje?.superficie?.pieza ?? 'sin encaje'})`);
    afirmar(await page.evaluate(() => window.__blocky.f10.anilloNormalVisible()), 'el anillo «⟲N» del fantasma se dibuja');
    const p0 = c?.pieza.posicion;
    // Hasta encontrar una flecha que deslice (según la cara elegida y la vista, alguna se sale del borde).
    let movio = 0;
    for (const k of ['ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown']) {
      await page.keyboard.press(k);
      await esperar(200);
      const q = (await estado()).candidata?.pieza.posicion;
      if (q && p0) movio = Math.hypot(q[0] - p0[0], q[1] - p0[1], q[2] - p0[2]);
      if (movio > 0.01) break;
    }
    afirmar(Math.abs(movio - 0.125) < 0.01, `una flecha desliza el fantasma ${movio.toFixed(3)} m por la cara (0,125 m)`);
    const g0 = (await estado()).candidata?.pieza.rotacion;
    await page.keyboard.press('KeyR');
    await esperar(200);
    const g1 = (await estado()).candidata?.pieza.rotacion;
    await page.keyboard.press('Shift+KeyR');
    await esperar(200);
    const g2 = (await estado()).candidata?.pieza.rotacion;
    const igual = (a, b) => !!a && !!b && a.every((x, i) => Math.abs(x - b[i]) < 0.01);
    afirmar(!igual(g0, g1) && igual(g0, g2), `R gira 15° sobre la normal y Mayús + R vuelve (${JSON.stringify(g0)} → ${JSON.stringify(g1)} → ${JSON.stringify(g2)})`);
    await captura('ES5-teclado');
    await page.keyboard.press('Enter');
    await esperar(400);
    e = await estado();
    const puestaTeclado = e.grafo.piezas.find((p) => p.tipo === 'aleta');
    afirmar(!!puestaTeclado && e.seleccion.seleccion.pieza === puestaTeclado.uid, 'Intro la coloca y queda elegida');
    await soltar();
  }

  // — S17 · Guardar como pieza —
  await page.goto(BASE);
  await page.waitForFunction(() => !!window.__blocky?.f10, null, { timeout: 90000 });
  await esperar(1200);
  await page.evaluate(() => window.__blocky.tecnico.panel.fijarEncendido(false));
  afirmar(await elegir('b5'), 'elegir el Bloque 5 para guardarlo');
  if ((await visible('.bl-ctx [data-accion="guardarComoPieza"]')) === 0) await tocar('.bl-ctx [data-accion="mas"]');
  await tocar('[data-accion="guardarComoPieza"]');
  await esperar(600);
  const sil = await page.evaluate(() => {
    const s = document.querySelector('.bl-guardar [data-prueba="guardar-silueta"]');
    const r = s?.getBoundingClientRect();
    return s ? { w: Math.round(r.width), h: Math.round(r.height), poligonos: (decodeURIComponent(s.getAttribute('src') ?? '').match(/<polygon /g) ?? []).length } : null;
  });
  afirmar(!!sil && sil.w === 64 && sil.h === 48 && sil.poligonos >= 1, `la hoja lleva la silueta de 64 × 48 (${JSON.stringify(sil)})`);
  const escG = await page.evaluate(escenaLibre);
  if (t.ipad) afirmar(escG >= 60, `con «Guardar como pieza» abierta la escena queda en ${escG} % (≥ 60 % en el iPad)`);
  else console.log(`    escena con «Guardar como pieza»: ${escG} %`);
  await captura('S17-guardar');

  // — Criterio 5 · costo del encaje (una vez, en 1280) —
  if (!t.tactil) {
    const costo = await page.evaluate(async () => {
      const { superficieBajoRayo } = await import('/src/editor/encaje-superficie.ts');
      const { cargarCatalogo } = await import('/src/catalogo/index.ts');
      const { vehiculoDe40Esculpidas, rayosDePrueba } = await import('/tests/unit/deuda-f11/vehiculo-40.ts');
      const def = cargarCatalogo().obtener;
      const g = vehiculoDe40Esculpidas();
      const rayos = rayosDePrueba();
      // Sin memoria (como antes del arreglo): piezas nuevas en cada vuelta, la malla se rehace en cada consulta.
      let t0 = performance.now();
      for (const r of rayos.slice(0, 50)) superficieBajoRayo(structuredClone(g), def, r);
      const frio = (performance.now() - t0) / 50;
      for (const r of rayos) superficieBajoRayo(g, def, r);
      t0 = performance.now();
      for (let k = 0; k < 3; k++) for (const r of rayos) superficieBajoRayo(g, def, r);
      const tibio = (performance.now() - t0) / (3 * rayos.length);
      return { frio, tibio };
    });
    console.log(`    encaje en Chromium: ${costo.frio.toFixed(2)} ms sin memoria (como antes) · ${costo.tibio.toFixed(3)} ms con la memoria y la esfera`);
    afirmar(costo.tibio < 2, `una consulta del encaje con 40 esculpidas tarda ${costo.tibio.toFixed(3)} ms (< 2 ms)`);
    fs.writeFileSync(path.join(CAPTURAS, 'costo-encaje.json'), JSON.stringify(costo, null, 2));
  }
  await ctx.close();
}

(async () => {
  fs.mkdirSync(CAPTURAS, { recursive: true });
  const { createServer } = await import('vite');
  const servidor = await createServer({ root: RAIZ, logLevel: 'error', server: { port: PUERTO, strictPort: true, host: '127.0.0.1' } });
  await servidor.listen();
  const nav = await chromium.launch();
  try {
    for (const t of TAMANOS) await recorrido(nav, t);
  } catch (e) {
    fallas.push(`se cortó: ${e.message.split('\n')[0]}`);
    console.log('  ✗ se cortó: ' + e.message.split('\n')[0]);
  }
  await nav.close();
  await servidor.close();
  afirmar(errores.length === 0, `sin errores en la consola (${errores.slice(0, 3).join(' | ')})`);
  console.log(fallas.length ? `\n${fallas.length} fallas` : '\nTodo en verde');
  process.exit(fallas.length ? 1 : 0);
})();
