// BL-T4-INTERFAZ de punta a punta en Chromium (Playwright): el juego real, en los siete tamaños de `Distribucion.md` (BL-P2), taller y manejo.
// Con teclado y ratón en 1280 × 800 y con toque en los demás. Mide lo que BL-P2 midió en su lámina (`BL/diseno/capturas/BL-P2/medir.js`):
//   · escena libre ≥ 55 % del alto en el teléfono vertical con la hoja de colocar abierta (y el banco abierto);
//   · 0 grupos de botones partidos en dos filas · 0 zonas de toque bajo 44 px · 0 desbordes horizontales;
//   · la paleta entera se alcanza (cada pieza se puede traer a la vista y tocar);
//   · nada cruza el vehículo al manejar (el rectángulo se centra en la zona libre que reserva la escena);
//   · el medidor de FPS está a la vista, en el taller y en la prueba.
// Dos modos: «app» (abierto desde «Agregar a inicio»: áreas seguras puestas con las variables --sa-*) y «safari» (con el alto que le dejan las barras).
// Capturas en tests/capturas/interfaz/ y la tabla en tests/capturas/interfaz/medidas.json. Uso: node tests/e2e/interfaz.cjs   (levanta Vite en desarrollo)
// Opciones: --rapido (solo app) · --solo=<id de tamaño>
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const { abrirHoja, cerrarHoja } = require('./f9-hojas.cjs');

const RAIZ = path.resolve(__dirname, '..', '..');
const CAPTURAS = path.join(RAIZ, 'tests', 'capturas', 'interfaz');
const PUERTO = 4193;
const BASE = `http://localhost:${PUERTO}/`;
const errores = [];
const filas = [];
const fallas = [];
const ARGS = process.argv.slice(2);
const RAPIDO = ARGS.includes('--rapido');
const SOLO = (ARGS.find((a) => a.startsWith('--solo=')) || '').slice(7);

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

/** Los siete tamaños de `Distribucion.md`: CSS px, clase, áreas seguras en app y alto en Safari (sin medir, de BL-P2). */
const TAMANOS = [
  { id: 'iphone-v', w: 390, h: 844, clase: 'CV', tactil: true, app: { t: 47, b: 34, l: 0, r: 0 }, safari: 705 },
  { id: 'iphone-grande-v', w: 430, h: 932, clase: 'CV', tactil: true, app: { t: 59, b: 34, l: 0, r: 0 }, safari: 778 },
  { id: 'iphone-h', w: 844, h: 390, clase: 'CH', tactil: true, app: { t: 0, b: 21, l: 47, r: 47 }, safari: 292 },
  { id: 'iphone-grande-h', w: 932, h: 430, clase: 'CH', tactil: true, app: { t: 0, b: 21, l: 59, r: 59 }, safari: 322 },
  { id: 'ipad-v', w: 810, h: 1080, clase: 'M', tactil: true, app: { t: 20, b: 0, l: 0, r: 0 }, safari: 986 },
  { id: 'ipad-h', w: 1080, h: 810, clase: 'A', tactil: true, app: { t: 20, b: 0, l: 0, r: 0 }, safari: 716 },
  { id: 'laptop', w: 1280, h: 800, clase: 'A', tactil: false, app: { t: 0, b: 0, l: 0, r: 0 }, safari: 800 },
];

function afirmar(cond, msg) {
  if (!cond) {
    fallas.push(msg);
    console.log('  ✗ ' + msg);
  } else console.log('  ✓ ' + msg);
}

async function servir() {
  const { createServer } = await import('vite');
  const servidor = await createServer({ root: RAIZ, logLevel: 'error', server: { port: PUERTO, strictPort: true, host: '127.0.0.1' } });
  await servidor.listen();
  const serial = await servidor.ssrLoadModule('/src/vehiculo/serializacion.ts');
  const camion = await servidor.ssrLoadModule('/src/mundo/camion-referencia.ts');
  const ejemplos = await servidor.ssrLoadModule('/src/contratos/ejemplos/index.ts');
  const hacer = (g) => ({ json: JSON.stringify(serial.serializarGrafo(g)), piezas: g.piezas.length });
  const unMotor = camion.camionDeReferencia({ motores: 1 });
  unMotor.nombre = 'Camión de un motor';
  const carro = camion.camionDeReferencia({ motores: 2 });
  carro.nombre = 'Camión de prueba';
  const puerta = structuredClone(ejemplos.PUERTA_EJEMPLO);
  puerta.nombre = 'Carro con puerta';
  return { servidor, vehiculos: { carro: hacer(carro), puerta: hacer(puerta), unMotor: hacer(unMotor) } };
}

/** Lo que el navegador mide en el juego real (corre dentro de la página). */
function medirEnPagina(opciones) {
  const { modo, vehiculo } = opciones;
  const visible = (e) => {
    if (!e || e.hidden) return false;
    const cs = getComputedStyle(e);
    if (cs.display === 'none' || cs.visibility === 'hidden') return false;
    for (let p = e.parentElement; p; p = p.parentElement) if (p.hidden || getComputedStyle(p).display === 'none') return false;
    const r = e.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const rect = (e) => {
    const r = e.getBoundingClientRect();
    return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height };
  };
  const W = window.innerWidth;
  const H = window.innerHeight;
  /** El rectángulo que se ve de verdad: recortado por los padres con desplazamiento (lo que queda fuera de un panel que se desplaza no tapa nada). */
  const rectVisible = (e) => {
    let r = rect(e);
    for (let p = e.parentElement; p; p = p.parentElement) {
      const cs = getComputedStyle(p);
      if (cs.overflowY !== 'visible' || cs.overflowX !== 'visible') {
        const q = p.getBoundingClientRect();
        r = { l: Math.max(r.l, q.left), t: Math.max(r.t, q.top), r: Math.min(r.r, q.right), b: Math.min(r.b, q.bottom) };
      }
    }
    return r;
  };
  const sal = { tapados: [], toques: [], filas: [], desbordes: [], cruces: [], paleta: { total: 0, noAlcanzan: [] }, fps: null, libre: null, libreDom: null, vehiculo: null, textoCortado: [] };

  // — Zonas de toque —
  const interactivos = document.querySelectorAll('button, .bl-joystick, input[type="range"], label.bl-boton, [role="button"]');
  for (const e of interactivos) {
    if (!visible(e)) continue;
    if (e.closest('.bl-paleta__mas')) continue;
    const r = rect(e);
    if (r.w < 43.5 || r.h < 43.5) sal.toques.push(`${e.dataset.prueba || e.className.toString().slice(0, 40) || e.tagName}:${r.w.toFixed(0)}x${r.h.toFixed(0)}`);
  }

  // — Botones de grupo y de cámara: lo que hay encima de su centro tiene que ser el botón mismo (el HUD no los tapa; BL-F4-VIVO: en iPhone vertical el del grupo 1 quedaba bajo el HUD) —
  for (const e of document.querySelectorAll('[data-prueba^="accion-"]')) {
    if (!visible(e)) continue;
    const r = rect(e);
    const cx = r.l + r.w / 2;
    const cy = r.t + r.h / 2;
    if (cx < 0 || cy < 0 || cx > W || cy > H) continue;
    const arriba = document.elementFromPoint(cx, cy);
    if (arriba !== e && !(arriba && e.contains(arriba))) sal.tapados.push(`${e.dataset.prueba} (${cx.toFixed(0)},${cy.toFixed(0)}) tapado por ${arriba ? arriba.tagName + '.' + arriba.className.toString().slice(0, 30) : 'nada'}`);
  }

  // — Grupos de botones: en una sola fila (o una sola columna en el borde derecho del teléfono vertical) —
  const grupos = ['.bl-forma__ejes', '.bl-forma__giro', '.bl-vista__botones', '.bl-forma__botones', '.bl-barra', '.bl-stats__titulo'];
  // Los mandos del HUD (⟲ y ◀ Taller) van en la misma fila.
  {
    const mandos = [...document.querySelectorAll('.bl-hud [data-accion="reiniciar"], .bl-hud [data-accion="volver"]')].filter(visible);
    if (mandos.length === 2 && Math.abs(rect(mandos[0]).t - rect(mandos[1]).t) > 4) sal.filas.push('.bl-hud: ⟲ y ◀ Taller en filas distintas');
  }
  for (const sel of grupos) {
    for (const g of document.querySelectorAll(sel)) {
      if (!visible(g)) continue;
      const hijos = [...g.children].filter((c) => visible(c) && getComputedStyle(c).position !== 'absolute');
      const tops = new Set(hijos.map((c) => Math.round(rect(c).t / 4)));
      // Un hijo que contiene varias líneas de texto (cifras) no cuenta: solo los botones.
      const botones = hijos.filter((c) => c.matches('button, .bl-forma__ejes, .bl-boton'));
      const topsB = new Set(botones.map((c) => Math.round((rect(c).t + rect(c).b) / 2 / 8)));
      if (botones.length > 1 && topsB.size > 1 && sel !== '.bl-hud__fila') sal.filas.push(`${sel}: ${botones.length} botones en ${topsB.size} filas`);
      void tops;
    }
  }
  for (const g of document.querySelectorAll('.bl-acciones')) {
    if (!visible(g)) continue;
    const hijos = [...g.children].filter(visible);
    const vertical = getComputedStyle(g).flexDirection === 'column';
    const claves = new Set(hijos.map((c) => Math.round((vertical ? rect(c).l : rect(c).t) / 4)));
    if (claves.size > 1) sal.filas.push(`.bl-acciones: ${hijos.length} botones en ${claves.size} ${vertical ? 'columnas' : 'filas'}`);
  }

  // — Desbordes horizontales —
  if (document.documentElement.scrollWidth > W + 1) sal.desbordes.push(`documento ${document.documentElement.scrollWidth} > ${W}`);
  for (const e of document.querySelectorAll('.bl-barra, .bl-hud, .bl-vista, .bl-forma, .bl-stats, .bl-diag, .bl-vuelo, .bl-hojas, .bl-banco, .bl-modal__caja')) {
    if (!visible(e)) continue;
    const r = rect(e);
    if (r.l < -1 || r.r > W + 1) sal.desbordes.push(`${e.className.toString().split(' ')[0]} fuera de la pantalla (${r.l.toFixed(0)}..${r.r.toFixed(0)} de ${W})`);
    if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== 'auto' && getComputedStyle(e).overflowX !== 'scroll') sal.desbordes.push(`${e.className.toString().split(' ')[0]} ${e.scrollWidth} > ${e.clientWidth}`);
  }

  // — La paleta entera se alcanza —
  const paleta = document.querySelector('.bl-paleta');
  if (paleta && visible(paleta)) {
    const piezas = [...paleta.querySelectorAll('.bl-herramienta')].filter((b) => visible(b));
    sal.paleta.total = piezas.length;
    const pr = rect(paleta);
    for (const b of piezas) {
      b.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      const r = rect(b);
      const cx = Math.min(W - 1, Math.max(0, r.l + r.w / 2));
      const cy = Math.min(H - 1, Math.max(0, r.t + r.h / 2));
      const arriba = document.elementFromPoint(cx, cy);
      const dentro = r.l >= pr.l - 1 && r.r <= pr.r + 1 && r.t >= pr.t - 1 && r.b <= pr.b + 1;
      if (!dentro || !arriba || !(arriba === b || b.contains(arriba))) sal.paleta.noAlcanzan.push(`${b.dataset.prueba}${dentro ? ' (tapada por ' + (arriba && (arriba.className.toString().slice(0, 30) || arriba.tagName)) + ')' : ' (fuera de la paleta)'}`);
    }
    paleta.scrollTo(0, 0);
    sal.paleta.placa = paleta.dataset.mas ?? null;
  }

  // — Medidor de FPS —
  const fps = document.querySelector('.bl-fps');
  if (fps && visible(fps)) {
    const r = rect(fps);
    sal.fps = { texto: fps.textContent.trim(), dentro: r.l >= 0 && r.r <= W && r.t >= 0 && r.b <= H, w: Math.round(r.w) };
  }

  // — Escena libre —
  const reserva = window.__blocky.escena.zonaReservada;
  sal.libre = { arriba: reserva.arriba, abajo: reserva.abajo, izquierda: reserva.izquierda, derecha: reserva.derecha, fraccionAlto: (H - reserva.arriba - reserva.abajo) / H, fraccionAncho: (W - reserva.izquierda - reserva.derecha) / W, fraccionArea: ((H - reserva.arriba - reserva.abajo) * (W - reserva.izquierda - reserva.derecha)) / (W * H) };
  // Lo mismo, medido de los rectángulos reales que tapan (sin pasar por el cálculo del juego).
  let tope = H;
  let piso = 0;
  const barra = document.querySelector('.bl-barra');
  if (barra && visible(barra)) piso = Math.max(piso, rect(barra).b);
  for (const e of document.querySelectorAll('.bl-paleta, .bl-hojas > *')) if (visible(e) && rect(e).w > W * 0.5 && rect(e).b > H * 0.5) tope = Math.min(tope, rect(e).t);
  sal.libreDom = (tope - piso) / H;

  // — Texto cortado: el resumen del diagnóstico y las cifras no pierden su final —
  for (const e of document.querySelectorAll('.bl-diag__texto, .bl-stats__resumen, .bl-fps')) {
    if (!visible(e)) continue;
    // El aviso de diagnóstico general puede ser largo (se abre al tocar); lo que no puede perder su final es «Falta fuerza» con su cifra.
    if (e.classList.contains('bl-diag__texto') && !/^Falta fuerza/.test(e.textContent.trim())) continue;
    const cortado = e.scrollHeight > e.clientHeight + 1 || (e.scrollWidth > e.clientWidth + 1 && !e.classList.contains('bl-stats__resumen'));
    if (cortado) sal.textoCortado.push(`${e.className.toString().split(' ')[0]}: «${e.textContent.trim().slice(0, 50)}»`);
  }

  // — Nada cruza el vehículo (solo manejo): el rectángulo se centra en la zona libre, como en la lámina de BL-P2 —
  if (modo === 'manejo') {
    const zl = { l: reserva.izquierda, t: reserva.arriba, r: W - reserva.derecha, b: H - reserva.abajo };
    const w = Math.min((zl.r - zl.l) * 0.5, (zl.b - zl.t) * 0.55 * (200 / 120), 260);
    const h = (w * 120) / 200;
    const v = { l: zl.l + (zl.r - zl.l - w) / 2, t: zl.t + (zl.b - zl.t - h) / 2 };
    v.r = v.l + w;
    v.b = v.t + h;
    sal.vehiculo = { l: Math.round(v.l), t: Math.round(v.t), r: Math.round(v.r), b: Math.round(v.b) };
    const candidatos = ['.bl-hud', '.bl-hud__fila', '.bl-vuelo', '.bl-diag-caja', '.bl-camara-activa', '.bl-joystick', '.bl-boton--freno', '.bl-acciones', '.bl-boton--accion', '.bl-banco', '.bl-aviso', '.bl-barra'];
    for (const sel of candidatos) {
      for (const e of document.querySelectorAll(sel)) {
        if (!visible(e)) continue;
        const r = rectVisible(e);
        if (r.r > r.l && r.b > r.t && r.l < v.r && r.r > v.l && r.t < v.b && r.b > v.t) sal.cruces.push(`${sel} (${r.l.toFixed(0)},${r.t.toFixed(0)})-(${r.r.toFixed(0)},${r.b.toFixed(0)}) cruza el vehículo ${JSON.stringify(sal.vehiculo)}`);
      }
    }
  }
  void vehiculo;
  return sal;
}

async function correrTamano(browser, servido, t, modoNav) {
  const etiqueta = `${t.id}-${modoNav}`;
  console.log(`\n== ${etiqueta} · ${t.w} × ${modoNav === 'app' ? t.h : t.safari} · clase esperada ${t.clase} · ${t.tactil ? 'toque' : 'teclado y ratón'} ==`);
  const alto = modoNav === 'app' ? t.h : t.safari;
  const ctx = await browser.newContext({ viewport: { width: t.w, height: alto }, isMobile: t.tactil, hasTouch: t.tactil, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  await require('./en-piezas.cjs')(page); // F20: la paleta a la vista
  page.on('pageerror', (e) => errores.push(`${etiqueta}: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && errores.push(`${etiqueta} consola: ${m.text()}`));
  await page.goto(BASE);
  await page.waitForFunction(() => window.__blocky, null, { timeout: 90000 });
  const sa = modoNav === 'app' ? t.app : { t: 0, b: 0, l: 0, r: 0 };
  await page.addStyleTag({ content: `:root { --sa-t: ${sa.t}px; --sa-b: ${sa.b}px; --sa-l: ${sa.l}px; --sa-r: ${sa.r}px; }` });
  let n = 0;
  const captura = async (paso) => {
    await esperar(350);
    const f = `${etiqueta}-${String(++n).padStart(2, '0')}-${paso}.png`;
    await page.screenshot({ path: path.join(CAPTURAS, f) });
    return f;
  };
  const tocar = async (sel) => {
    if (t.tactil) await page.tap(sel);
    else await page.click(sel);
    await esperar(150);
  };
  const apuntar = async (p) => {
    if (t.tactil) await page.touchscreen.tap(p.x, p.y);
    else await page.mouse.move(p.x, p.y, { steps: 3 });
    await esperar(250);
  };
  const estado = () => page.evaluate(() => window.__blocky.estado());
  const registrar = async (nombre, modo, vehiculo) => {
    const m = await page.evaluate(medirEnPagina, { modo, vehiculo });
    const clase = await page.evaluate(() => document.body.dataset.clase);
    const f = await captura(nombre);
    const fila = { tamano: t.id, modoNav, estado: nombre, clase, ...m, captura: f };
    filas.push(fila);
    const pref = `${etiqueta} · ${nombre}`;
    afirmar(clase === t.clase, `${pref}: clase ${clase} (esperada ${t.clase})`);
    afirmar(m.tapados.length === 0, `${pref}: ningún botón de grupo ni de cámara queda tapado${m.tapados.length ? ' → ' + m.tapados.join(' | ') : ''}`);
    afirmar(m.toques.length === 0, `${pref}: 0 zonas de toque bajo 44 px${m.toques.length ? ' → ' + m.toques.slice(0, 6).join(', ') : ''}`);
    afirmar(m.filas.length === 0, `${pref}: 0 grupos de botones partidos${m.filas.length ? ' → ' + m.filas.join(' | ') : ''}`);
    afirmar(m.desbordes.length === 0, `${pref}: 0 desbordes horizontales${m.desbordes.length ? ' → ' + m.desbordes.slice(0, 4).join(' | ') : ''}`);
    afirmar(m.paleta.noAlcanzan.length === 0 || modo === 'manejo' || nombre === 'planos', `${pref}: paleta entera alcanzable (${m.paleta.total} herramientas)${m.paleta.noAlcanzan.length ? ' → ' + m.paleta.noAlcanzan.join(', ') : ''}`);
    afirmar(!!m.fps && m.fps.dentro, `${pref}: medidor de FPS a la vista («${m.fps?.texto}»)`);
    afirmar(m.cruces.length === 0, `${pref}: nada cruza el vehículo${m.cruces.length ? ' → ' + m.cruces.slice(0, 4).join(' | ') : ''}`);
    afirmar(m.textoCortado.length === 0, `${pref}: ningún texto clave cortado${m.textoCortado.length ? ' → ' + m.textoCortado.join(' | ') : ''}`);
    return m;
  };

  // — Taller —
  await registrar('taller-vacio', 'taller', 'ninguno');
  await tocar('[data-prueba="planos"]');
  await esperar(200);
  await registrar('planos', 'taller', 'ninguno');
  await page.setInputFiles('.bl-planos__importar input', { name: 'camion.json', mimeType: 'application/json', buffer: Buffer.from(servido.vehiculos.carro.json) });
  await page.waitForFunction((k) => window.__blocky.estado().grafo.piezas.length === k, servido.vehiculos.carro.piezas, { timeout: 15000 });
  await esperar(600);
  const m1 = await registrar('taller-normal', 'taller', 'carro');
  if (t.clase === 'CV') {
    afirmar(m1.libre.fraccionAlto >= 0.55, `${etiqueta} · taller-normal: escena libre ${(m1.libre.fraccionAlto * 100).toFixed(1)} % ≥ 55 % (hoja asomada)`);
  }

  // Hoja de colocar abierta: un bloque apuntado a la parte de arriba de una pieza del chasis.
  await tocar('[data-prueba="pieza-bloque"]');
  let punto = null;
  for (const id of ['y+', 'z+', 'x+']) {
    punto = await page.evaluate(([u, p]) => window.__blocky.enPantalla(u, p), ['b1i', id]);
    if (punto && punto.x > 0 && punto.y > 0 && punto.x < t.w && punto.y < alto) break;
  }
  if (punto) await apuntar(punto);
  // F16: la barra de la mano reemplaza la vista previa de colocar.
  const hayVista = await page.locator('[data-prueba="mano"]').isVisible();
  afirmar(hayVista, `${etiqueta} · la barra de la mano se abre al apuntar`);
  const m2 = await registrar('taller-colocar', 'taller', 'carro');
  if (t.clase === 'CV') {
    afirmar(m2.libre.fraccionAlto >= 0.55, `${etiqueta} · taller-colocar: escena libre ${(m2.libre.fraccionAlto * 100).toFixed(1)} % ≥ 55 % con la hoja de colocar abierta`);
    afirmar(m2.libreDom >= 0.55, `${etiqueta} · taller-colocar: lo mismo medido de los rectángulos del DOM, ${(m2.libreDom * 100).toFixed(1)} % ≥ 55 %`);
  }
  await tocar('[data-prueba="mano-soltar"]'); // F16: con la pieza en la mano, el teléfono esconde la bandeja; se suelta con ✕

  // Forma: elegir una pieza.
  // F9: Forma se abre desde lo elegido (barra contextual · Modelar).
  await abrirHoja(page, t.tactil, 'forma', 'b1i');
  const m3 = await registrar('taller-forma', 'taller', 'carro');
  if (t.clase === 'CV') afirmar(m3.libre.fraccionAlto >= 0.55, `${etiqueta} · taller-forma: escena libre ${(m3.libre.fraccionAlto * 100).toFixed(1)} % ≥ 55 %`);
  await cerrarHoja(page, t.tactil);

  // El ⓘ de «qué la mueve» (solo teléfono vertical): una a la vez.
  if (t.clase === 'CV') {
    // F9: con algo elegido el título de los stats se esconde a propósito (la barra contextual va en su lugar): se suelta todo antes de abrirlos.
    for (let i = 0; i < 3 && (await page.evaluate(() => window.__blocky.estado().seleccion.seleccion.tipo)) !== 'nada'; i++) {
      await page.keyboard.press('Escape');
      await esperar(200);
    }
    // Hay tres hojas de stats (la del taller y, escondidas, la de la vía y la del escenario): se toca el título de la del taller.
    const TITULO = '.bl-stats:not(.bl-stats--via):not(.bl-stats--escenario) .bl-stats__titulo';
    if (await page.locator('.bl-stats--plegado:not(.bl-stats--via):not(.bl-stats--escenario)').count()) await tocar(TITULO);
    await esperar(200);
    const infos = page.locator('.bl-stats .bl-cifra__info');
    const k = await infos.count();
    afirmar(k >= 3, `${etiqueta} · hay un ⓘ en cada cifra de la hoja (${k})`);
    if (k >= 2) {
      await infos.nth(0).scrollIntoViewIfNeeded();
      await tocar('.bl-stats .bl-cifra:nth-of-type(1) .bl-cifra__info');
      const abiertas1 = await page.locator('.bl-stats .bl-cifra--abierta').count();
      const visible1 = await page.evaluate(() => [...document.querySelectorAll('.bl-stats .bl-cifra--abierta .bl-cifra__mueve')].every((e) => e.getClientRects().length > 0 && getComputedStyle(e).display !== 'none'));
      await infos.nth(1).scrollIntoViewIfNeeded();
      await infos.nth(1).tap();
      await esperar(150);
      const abiertas2 = await page.locator('.bl-stats .bl-cifra--abierta').count();
      afirmar(abiertas1 === 1 && visible1, `${etiqueta} · ⓘ abre «qué la mueve» de una cifra (se ve)`);
      afirmar(abiertas2 === 1, `${etiqueta} · al abrir otra, la anterior se cierra (una a la vez)`);
      await captura('taller-stats-info');
    }
    await tocar(TITULO);
  } else {
    const visibles = await page.evaluate(() => [...document.querySelectorAll('.bl-stats .bl-cifra__mueve')].filter((e) => e.getClientRects().length > 0 && getComputedStyle(e).display !== 'none').length);
    if (t.clase !== 'CH') afirmar(visibles > 0, `${etiqueta} · «qué la mueve» sigue a la vista fuera del teléfono vertical (${visibles} cifras)`);
  }

  // — Manejo con el camión —
  await tocar('[data-prueba="probar"]');
  await esperar(900);
  const e = await estado();
  afirmar(e.modo === 'manejo', `${etiqueta} · entra al manejo`);
  await registrar('manejo-normal', 'manejo', 'carro');
  await tocar('[data-prueba="volver"]');
  await esperar(500);

  await ctx.close();
}

async function correrPuerta(browser, servido, t) {
  const etiqueta = `${t.id}-app-puerta`;
  console.log(`\n== ${etiqueta}: vehículo con actuador y banco ==`);
  const ctx = await browser.newContext({ viewport: { width: t.w, height: t.h }, isMobile: t.tactil, hasTouch: t.tactil, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  await require('./en-piezas.cjs')(page); // F20: la paleta a la vista
  page.on('pageerror', (e) => errores.push(`${etiqueta}: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && errores.push(`${etiqueta} consola: ${m.text()}`));
  await page.goto(BASE + '?escenario=banco');
  await page.waitForFunction(() => window.__blocky, null, { timeout: 90000 });
  await page.addStyleTag({ content: `:root { --sa-t: ${t.app.t}px; --sa-b: ${t.app.b}px; --sa-l: ${t.app.l}px; --sa-r: ${t.app.r}px; }` });
  let n = 0;
  const captura = async (paso) => {
    await esperar(350);
    const f = `${etiqueta}-${String(++n).padStart(2, '0')}-${paso}.png`;
    await page.screenshot({ path: path.join(CAPTURAS, f) });
    return f;
  };
  const tocar = async (sel) => {
    if (t.tactil) await page.tap(sel);
    else await page.click(sel);
    await esperar(150);
  };
  await tocar('[data-prueba="planos"]');
  await page.setInputFiles('.bl-planos__importar input', { name: 'puerta.json', mimeType: 'application/json', buffer: Buffer.from(servido.vehiculos.puerta.json) });
  await page.waitForFunction((k) => window.__blocky.estado().grafo.piezas.length === k, servido.vehiculos.puerta.piezas, { timeout: 15000 });
  await esperar(500);
  await tocar('[data-prueba="probar"]');
  await esperar(1200);
  const e = await page.evaluate(() => window.__blocky.estado());
  afirmar(e.modo === 'manejo', `${etiqueta} · entra al banco`);
  const m = await page.evaluate(medirEnPagina, { modo: 'manejo', vehiculo: 'puerta' });
  const f = await captura('banco');
  filas.push({ tamano: t.id, modoNav: 'app', estado: 'banco-actuador', clase: await page.evaluate(() => document.body.dataset.clase), ...m, captura: f });
  const pref = `${etiqueta} · banco`;
  afirmar(m.tapados.length === 0, `${pref}: ningún botón de grupo ni de cámara queda tapado${m.tapados.length ? ' → ' + m.tapados.join(' | ') : ''}`);
  afirmar(m.toques.length === 0, `${pref}: 0 zonas de toque bajo 44 px${m.toques.length ? ' → ' + m.toques.slice(0, 6).join(', ') : ''}`);
  afirmar(m.filas.length === 0, `${pref}: 0 grupos de botones partidos${m.filas.length ? ' → ' + m.filas.join(' | ') : ''}`);
  afirmar(m.desbordes.length === 0, `${pref}: 0 desbordes horizontales${m.desbordes.length ? ' → ' + m.desbordes.slice(0, 4).join(' | ') : ''}`);
  afirmar(m.cruces.length === 0, `${pref}: nada cruza el vehículo${m.cruces.length ? ' → ' + m.cruces.slice(0, 4).join(' | ') : ''}`);
  afirmar(!!m.fps && m.fps.dentro, `${pref}: medidor de FPS a la vista`);
  if (t.clase === 'CV') afirmar(m.libre.fraccionAlto >= 0.55, `${pref}: escena libre ${(m.libre.fraccionAlto * 100).toFixed(1)} % ≥ 55 %`);
  await ctx.close();
}

/** «Falta fuerza» con el camión de un motor en la cuesta: la banda del taller dice la cifra completa y es la única (sin un segundo aviso en el HUD). */
async function correrFaltaFuerza(browser, servido, t) {
  const etiqueta = `${t.id}-app-falta-fuerza`;
  console.log(`\n== ${etiqueta}: banda «Falta fuerza» sin cortar la cifra ==`);
  const ctx = await browser.newContext({ viewport: { width: t.w, height: t.h }, isMobile: t.tactil, hasTouch: t.tactil, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  await require('./en-piezas.cjs')(page); // F20: la paleta a la vista
  page.on('pageerror', (e) => errores.push(`${etiqueta}: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && errores.push(`${etiqueta} consola: ${m.text()}`));
  await page.goto(BASE + '?escenario=carga');
  await page.waitForFunction(() => window.__blocky, null, { timeout: 90000 });
  await page.addStyleTag({ content: `:root { --sa-t: ${t.app.t}px; --sa-b: ${t.app.b}px; --sa-l: ${t.app.l}px; --sa-r: ${t.app.r}px; }` });
  if (t.tactil) await page.tap('[data-prueba="planos"]');
  else await page.click('[data-prueba="planos"]');
  await page.setInputFiles('.bl-planos__importar input', { name: 'camion1.json', mimeType: 'application/json', buffer: Buffer.from(servido.vehiculos.unMotor.json) });
  await page.waitForFunction((k) => window.__blocky.estado().grafo.piezas.length === k, servido.vehiculos.unMotor.piezas, { timeout: 15000 });
  await esperar(900);
  const banda = await page.evaluate(() => {
    const e = document.querySelector('[data-prueba="diagnostico"] [data-campo="resumen"]');
    if (!e) return null;
    const r = e.getBoundingClientRect();
    return { texto: e.textContent.trim(), cortado: e.scrollHeight > e.clientHeight + 1, visible: r.width > 0 && r.bottom <= window.innerHeight && r.right <= window.innerWidth + 1, alto: Math.round(r.height) };
  });
  afirmar(!!banda && /^Falta fuerza: necesitas [\d.,]+ N·m, tienes [\d.,]+ N·m/.test(banda.texto), `${etiqueta} · la banda dice «${banda?.texto}»`);
  afirmar(!!banda && !banda.cortado && banda.visible, `${etiqueta} · la banda no corta la cifra ni el final (alto ${banda?.alto} px)`);
  await page.screenshot({ path: path.join(CAPTURAS, `${etiqueta}.png`) });
  const m = await page.evaluate(medirEnPagina, { modo: 'taller', vehiculo: 'unMotor' });
  filas.push({ tamano: t.id, modoNav: 'app', estado: 'taller-falta-fuerza', clase: await page.evaluate(() => document.body.dataset.clase), ...m, captura: `${etiqueta}.png` });
  afirmar(m.toques.length === 0 && m.desbordes.length === 0, `${etiqueta} · sin toques chicos ni desbordes${m.toques.length ? ' → ' + m.toques.join(',') : ''}${m.desbordes.length ? ' → ' + m.desbordes.join(' | ') : ''}`);
  await ctx.close();
}

(async () => {
  fs.mkdirSync(CAPTURAS, { recursive: true });
  for (const f of fs.readdirSync(CAPTURAS)) if (/\.(png|json)$/.test(f)) fs.unlinkSync(path.join(CAPTURAS, f));
  fs.mkdirSync(CAPTURAS, { recursive: true });
  const servido = await servir();
  const browser = await chromium.launch();
  try {
    for (const t of TAMANOS) {
      if (SOLO && t.id !== SOLO) continue;
      await correrTamano(browser, servido, t, 'app');
      if (!RAPIDO && t.clase !== 'A') await correrTamano(browser, servido, t, 'safari');
      if (t.id === 'iphone-v' || t.id === 'iphone-h' || t.id === 'ipad-v' || t.id === 'laptop') await correrPuerta(browser, servido, t);
      if (t.clase === 'CV' || t.clase === 'CH' || t.id === 'laptop') await correrFaltaFuerza(browser, servido, t);
    }
  } finally {
    await browser.close();
    await servido.servidor.close();
  }
  fs.writeFileSync(path.join(CAPTURAS, 'medidas.json'), JSON.stringify({ filas, errores, fallas }, null, 1));
  console.log(`\n${filas.length} marcos medidos · ${fallas.length} fallas · ${errores.length} errores de consola`);
  if (errores.length) console.log(errores.slice(0, 10).join('\n'));
  if (fallas.length) {
    console.log('\nFALLAS:\n' + fallas.join('\n'));
    process.exit(1);
  }
  console.log('Todo bien.');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
