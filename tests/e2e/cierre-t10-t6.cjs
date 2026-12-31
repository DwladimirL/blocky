// F10 (cierre de la tanda 6) de punta a punta en Chromium (Playwright), sobre la app entera: la selección amplia y «Mis piezas» enganchadas.
// 1. Por caja, las dos ruedas delanteras del carro de ejemplo; la barra lleva «Guardar como pieza» (D-94; «Guardar como ensamble» quedó en «Más»).
//    Se guardan como «Mis ruedas» (nombre con teclado o con el dedo); al guardar se suelta lo elegido (S19) y la paleta muestra «Mis piezas».
// 2. Elegir todo (Ctrl + A o el menú del vacío) y duplicar; Deshacer vuelve.
// 3. Se recarga la página: «Mis ruedas» sigue en «Mis piezas». Sobre el carro con el chasis esculpido (`?ejemplo=chasis-esculpido`) sin las ruedas de
//    atrás, se ponen «Mis ruedas» en el punto amarillo de atrás: las dos con su bisagra y un solo Deshacer las quita. Al probar avanza y nada se suelta.
// 4. El foco de la rampa se guarda como «Mi foco», se quita y se pone otra vez tocando la cara esculpida de la cuña (encaje a la superficie, no un punto amarillo).
// Tamaños: 1280 × 800 con ratón y teclado; 1024 × 1366 (iPad Air 13" vertical) con el dedo. Capturas en tests/capturas/cierre-t10-t6/.
// Uso: npm run cierre-t10-t6   (levanta Vite en modo dev; no corre en el CI)
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..');
const CAPTURAS = path.join(RAIZ, 'tests', 'capturas', 'cierre-t10-t6');
const PUERTO = 4246;
const BASE = `http://127.0.0.1:${PUERTO}/`;
const fallas = [];
const errores = [];
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

function afirmar(cond, msg) {
  if (!cond) {
    fallas.push(msg);
    console.log('  ✗ ' + msg);
  } else console.log('  ✓ ' + msg);
  return cond;
}

const TAMANOS = [
  { id: 'laptop-1280x800', w: 1280, h: 800, tactil: false },
  { id: 'ipad-1024x1366', w: 1024, h: 1366, tactil: true },
];

const esRueda = (p) => p.tipo === 'rueda';
const unionesDe = (g, uid) => g.uniones.filter((u) => u.a.pieza === uid || u.b.pieza === uid);
const bisagraBien = (g, uid) => unionesDe(g, uid).some((u) => u.tipo === 'bisagra');

async function servir() {
  const { createServer } = await import('vite');
  const servidor = await createServer({ root: RAIZ, logLevel: 'error', server: { port: PUERTO, strictPort: true, host: '127.0.0.1' } });
  await servidor.listen();
  const ej = await servidor.ssrLoadModule('/src/contratos/ejemplos/index.ts');
  // El carro del chasis esculpido sin las ruedas de atrás (z < 0): ahí van «Mis ruedas». Se anota dónde iba la rueda de atrás de la derecha (x < 0).
  const base = ej.CARRO_CHASIS_ESCULPIDO_F10;
  const atras = base.piezas.filter((p) => esRueda(p) && p.posicion[2] < 0).map((p) => p.uid);
  const der = base.piezas.find((p) => atras.includes(p.uid) && p.posicion[0] < 0);
  const uDer = base.uniones.find((u) => u.a.pieza === der.uid || u.b.pieza === der.uid);
  const chasis = uDer.a.pieza === der.uid ? uDer.b : uDer.a;
  const sinTraseras = {
    ...structuredClone(base),
    piezas: base.piezas.filter((p) => !atras.includes(p.uid)).map((p) => structuredClone(p)),
    uniones: base.uniones.filter((u) => !atras.includes(u.a.pieza) && !atras.includes(u.b.pieza)).map((u) => structuredClone(u)),
    controles: base.controles.filter((c) => !atras.includes(c.pieza)).map((c) => ({ ...c })),
  };
  return { servidor, carro: structuredClone(ej.CARRO_EJEMPLO), sinTraseras, chasis: { pieza: chasis.pieza, punto: chasis.punto } };
}

async function recorrido(navegador, t, datos) {
  console.log(`\n— ${t.id} (${t.tactil ? 'dedo' : 'ratón y teclado'}) —`);
  const ctx = await navegador.newContext({ viewport: { width: t.w, height: t.h }, hasTouch: t.tactil, isMobile: t.tactil, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  await require('./en-piezas.cjs')(page); // F20: la paleta a la vista
  page.on('pageerror', (e) => errores.push(`${t.id}: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && errores.push(`${t.id} consola: ${m.text()}`));
  let n = 0;
  const captura = async (paso) => {
    n++;
    await esperar(250);
    const archivo = `${t.id}-${String(n).padStart(2, '0')}-${paso}.png`;
    await page.screenshot({ path: path.join(CAPTURAS, archivo) });
    console.log('  📷 ' + archivo);
  };
  const estado = () => page.evaluate(() => window.__blocky.estado());
  const elegidas = async () => {
    const s = (await estado()).seleccion.seleccion;
    return s.tipo === 'nada' ? [] : s.tipo === 'pieza' ? [s.pieza] : s.piezas;
  };
  const pos = (u, punto) => page.evaluate(([x, p]) => window.__blocky.enPantalla(x, p), [u, punto]);
  const centro = () => page.evaluate(() => window.__blocky.escena.aPantalla([0, 0.25, 0]));
  const vacio = (x, y) => page.evaluate(([x, y]) => window.__blocky.escena.raycastPiezas(x, y) === null, [x, y]);
  const cdp = t.tactil ? await ctx.newCDPSession(page) : null;
  const dedo = async (tipo, x, y) => cdp.send('Input.dispatchTouchEvent', { type: tipo, touchPoints: tipo === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
  const tocar = async (sel) => {
    const l = page.locator(`${sel} >> visible=true`).first();
    if (t.tactil) await l.tap();
    else await l.click();
    await esperar(300);
  };
  const tecla = async (k) => {
    await page.evaluate(() => document.activeElement?.blur());
    await page.keyboard.press(k);
    await esperar(300);
  };
  const abrir = async (q = '') => {
    await page.goto(BASE + q);
    await page.waitForFunction(() => !!window.__blocky?.f10, null, { timeout: 60000 });
    await esperar(500);
  };
  const abrirGrafo = (g) => page.evaluate((g) => window.__blocky.f10.abrirGrafo(g), g);
  /** Una caja que toca la pieza por su lado de afuera, sin encerrarla (como `seleccion-amplia.cjs`). */
  const afuera = async (u, d) => {
    const c0 = await pos(u);
    const c1 = await centro();
    const lado = c0.x >= c1.x ? 1 : -1;
    return { p: { x: c0.x + lado * 20, y: c0.y + 6 }, q: { x: c0.x + lado * d, y: c0.y - 6 } };
  };
  const arrastrar = async (q, p, op = {}) => {
    if (t.tactil) {
      await dedo('touchStart', q.x, q.y);
      if (op.mantener) await esperar(600);
      for (let i = 1; i <= 8; i++) {
        await dedo('touchMove', q.x + ((p.x - q.x) * i) / 8, q.y + ((p.y - q.y) * i) / 8);
        await esperar(16);
      }
      await dedo('touchEnd');
    } else {
      await page.keyboard.down('Shift');
      await page.mouse.move(q.x, q.y);
      await page.mouse.down();
      for (let i = 1; i <= 8; i++) await page.mouse.move(q.x + ((p.x - q.x) * i) / 8, q.y + ((p.y - q.y) * i) / 8);
      await page.mouse.up();
      await page.keyboard.up('Shift');
    }
    await esperar(350);
  };
  const HOJA = '[data-prueba="guardar-pieza"]';
  const CAMPO = `${HOJA} [data-mia="nombre"]`;
  /** Escribe el nombre en la hoja «Guardar como pieza» y guarda (teclado: Ctrl + A, escribir, Enter; dedo: tocar el campo, escribir, «Guardar»). */
  const guardarConNombre = async (nombre) => {
    if (!afirmar(await page.waitForSelector(`${HOJA}:not([hidden])`, { timeout: 5000 }).then(() => true, () => false), 'se abre la hoja «Guardar como pieza»')) return false;
    if (t.tactil) {
      await page.locator(CAMPO).tap();
      await page.fill(CAMPO, nombre);
      await tocar(`${HOJA} [data-mia="guardar"]`);
    } else {
      await page.locator(CAMPO).focus();
      await page.keyboard.press('Control+A');
      await page.keyboard.type(nombre);
      await page.keyboard.press('Enter');
    }
    await esperar(600);
    return afirmar(await page.isHidden(HOJA), `«${nombre}» guardada: la hoja se cierra`);
  };
  /**
   * Pone la de «Mis piezas» con ese nombre: apunta a `dondeF()` (px, medido después de elegirla: la cámara puede moverse) y espera que encaje.
   * Devuelve el punto, o null si no encajó.
   */
  const ponerMia = async (nombre, dondeF) => {
    await tocar('[data-prueba="pestana-mis-piezas"]');
    await page.waitForSelector('.bl-ens-lista [data-ensamble] >> visible=true', { timeout: 5000 });
    const i = await page.evaluate((nm) => [...document.querySelectorAll('.bl-ens-lista [data-ensamble]')].findIndex((b) => b.querySelector('.bl-ens-pieza__nombre')?.textContent === nm), nombre);
    if (!afirmar(i >= 0, `«${nombre}» está en «Mis piezas»`)) return false;
    await page.locator('.bl-ens-lista [data-ensamble]').nth(i)[t.tactil ? 'tap' : 'click']();
    await esperar(1200);
    const donde = await dondeF();
    if (t.tactil) await page.touchscreen.tap(donde.x, donde.y);
    else {
      await page.mouse.move(donde.x - 3, donde.y);
      await page.mouse.move(donde.x, donde.y);
    }
    const ok = await page.waitForSelector('.bl-hoja--ok:not([hidden]) [data-ens="montar"]:not([disabled])', { timeout: 5000 }).then(() => true, () => false);
    if (!ok) {
      const motivo = await page.evaluate(() => document.querySelector('aside[aria-label="Montar ensamble"]:not([hidden])')?.textContent ?? 'sin hoja');
      console.log('    motivo: ' + motivo.replace(/\s+/g, ' ').slice(0, 200));
      await captura('no-encaja');
      await tocar('aside[aria-label="Montar ensamble"] [data-ens="cancelar"]');
      return null;
    }
    return donde;
  };
  const montar = async (donde) => {
    if (t.tactil) await tocar('.bl-hoja--ok [data-ens="montar"]');
    else await page.mouse.click(donde.x, donde.y);
    await esperar(500);
  };

  // — 1 · Por caja las dos ruedas delanteras y «Guardar como pieza» desde la barra —
  await abrir();
  await abrirGrafo(datos.carro);
  await esperar(400);
  await tecla('Home');
  await esperar(600);
  await tecla('Digit5');
  await esperar(1500);
  {
    // F20: las columnas miden más y el vehículo queda centrado entre las dos: a 120 px el arrastre empezaba encima del panel.
    const { p, q } = await afuera('r1', t.tactil ? 160 : 100);
    await arrastrar(q, p, { mantener: true });
    if (t.tactil) {
      await tocar('[data-prueba="ctx-elegirMas"]');
      await tocar('[data-prueba="ctx-elegirCaja"]');
    }
    const b = await afuera('r2', t.tactil ? 160 : 100);
    await arrastrar(b.q, b.p);
    if (t.tactil) await tocar('[data-prueba="ctx-elegirMas"]');
  }
  const e1 = await elegidas();
  afirmar(e1.length === 2 && e1.includes('r1') && e1.includes('r2'), `por caja, las dos ruedas delanteras: ${e1.join(', ')}`);
  const barra = await page.evaluate(() => ({
    enBarra: [...document.querySelectorAll('[data-prueba="barra-contextual"] [data-prueba^="ctx-"]')].map((b) => b.dataset.prueba),
    enMas: [...document.querySelectorAll('[data-prueba="ctx-menu"] [data-prueba^="ctx-"]')].map((b) => `${b.dataset.prueba}|${b.textContent.trim()}`),
  }));
  afirmar(barra.enBarra.includes('ctx-guardarComoPieza') && !barra.enBarra.includes('ctx-guardar'), `la barra lleva «Guardar como pieza» en lugar de «Guardar» (${barra.enBarra.join(' ')})`);
  afirmar(barra.enMas.some((x) => /^ctx-guardar\|.*Guardar como ensamble/.test(x)), '«Guardar como ensamble» está en «Más»');
  await captura('dos-ruedas-barra');
  await tocar('[data-prueba="barra-contextual"] [data-prueba="ctx-guardarComoPieza"]');
  if (!(await guardarConNombre('Mis ruedas'))) return void (await ctx.close());
  afirmar((await elegidas()).length === 0, 'guardada la pieza, se suelta lo elegido (S19)');
  const pestana = await page.evaluate(() => document.querySelector('.bl-paleta').dataset.pestanaPaleta);
  afirmar(pestana === 'ensambles', 'la paleta muestra «Mis piezas»');
  await captura('guardada');

  // — 2 · Elegir todo y duplicar; Deshacer vuelve —
  {
    const total = (await estado()).grafo.piezas.length;
    if (t.tactil) {
      const c = await centro();
      let punto = null;
      for (const cand of [{ x: c.x, y: 220 }, { x: 120, y: t.h - 260 }, { x: c.x - 380, y: c.y + 300 }]) if (!punto && (await vacio(cand.x, cand.y))) punto = cand;
      await dedo('touchStart', punto.x, punto.y);
      await esperar(600);
      await dedo('touchEnd');
      await esperar(300);
      await tocar('[data-prueba="menu-vacio-elegirTodo"]');
    } else await tecla('Control+KeyA');
    afirmar((await elegidas()).length === total, `elegir todo: ${(await elegidas()).length} de ${total}`);
    if (t.tactil) await tocar('[data-prueba="ctx-duplicar"]');
    else await tecla('Control+KeyD');
    afirmar((await estado()).grafo.piezas.length === total * 2, `duplicar todo: ${total} → ${(await estado()).grafo.piezas.length}`);
    await captura('todo-duplicado');
    await tecla('Control+KeyZ');
    afirmar((await estado()).grafo.piezas.length === total, 'Deshacer quita el duplicado');
  }

  // — 3 · Recargar; «Mis ruedas» sobre el chasis esculpido, en el punto de atrás —
  await abrir('?ejemplo=chasis-esculpido');
  await abrirGrafo(datos.sinTraseras);
  await esperar(400);
  // Vista derecha (4): el costado x− con el punto amarillo de atrás a la vista (a la izquierda de la pantalla, lejos de la hoja de stats).
  await tecla('Digit4');
  await esperar(1500);
  const antes = (await estado()).grafo;
  const donde = await ponerMia('Mis ruedas', () => pos(datos.chasis.pieza, datos.chasis.punto));
  if (afirmar(!!donde, `«Mis ruedas» encaja en el punto de atrás (${datos.chasis.pieza} ${datos.chasis.punto})`)) {
    await captura('ruedas-fantasma');
    await montar(donde);
    const g = (await estado()).grafo;
    const nuevas = g.piezas.filter((p) => !antes.piezas.some((x) => x.uid === p.uid));
    afirmar(nuevas.length === 2 && nuevas.every(esRueda), `puestas 2 ruedas (${antes.piezas.length} → ${g.piezas.length})`);
    afirmar(nuevas.every((p) => bisagraBien(g, p.uid)), `las dos con su bisagra: ${nuevas.map((p) => `${p.uid} ${unionesDe(g, p.uid).map((u) => u.tipo).join('+') || 'suelta'}`).join(', ')}`);
    afirmar(g.piezas.filter(esRueda).every((p) => bisagraBien(g, p.uid)), 'las 4 ruedas del carro con su bisagra');
    await captura('ruedas-puestas');
    // Probar: avanza y nada se suelta.
    const grafoAntes = JSON.stringify(g);
    await page.evaluate(() => document.querySelector('[data-prueba="probar"]').click());
    await esperar(1200);
    if (t.tactil) await page.evaluate(() => window.__blocky.entrada.fijarEje('acelerar', 1, 'toque'));
    else {
      await page.evaluate(() => document.activeElement?.blur());
      await page.keyboard.down('KeyW');
    }
    let vMax = 0;
    let inclMax = 0;
    for (let i = 0; i < 20; i++) {
      await esperar(200);
      const e = await estado();
      if (!e.telemetria) continue;
      vMax = Math.max(vMax, e.telemetria.velocidadKmh);
      inclMax = Math.max(inclMax, Math.abs(e.telemetria.inclinacionGrados));
    }
    await captura('probando');
    if (t.tactil) await page.evaluate(() => window.__blocky.entrada.fijarEje('acelerar', 0, 'toque'));
    else await page.keyboard.up('KeyW');
    afirmar(vMax > 10, `al probar avanza (${vMax.toFixed(1)} km/h máximo)`);
    afirmar(inclMax < 15, `nada se suelta ni vuelca (inclinación máxima ${inclMax.toFixed(1)}°)`);
    await page.evaluate(() => document.querySelector('[data-accion="subirNivel"]')?.click());
    await esperar(800);
    afirmar(JSON.stringify((await estado()).grafo) === grafoAntes, 'probar no cambió el grafo (D-11)');
    await tecla('Control+KeyZ');
    afirmar((await estado()).grafo.piezas.length === antes.piezas.length, 'un solo Deshacer quita «Mis ruedas»');
  }

  // — 4 · Una pieza sin ruedas se apoya en la cara tocada de la cuña esculpida —
  {
    // Vista de arriba (5): el foco y la rampa a la vista, sin ruedas delante.
    await tecla('Digit5');
    await esperar(1500);
    // El foco que está sobre la rampa (f1, una pieza: «Guardar como pieza» va en «Más»), guardado como «Mi foco» y quitado; después se pone otra vez
    // tocando la rampa: una cara esculpida, sin punto amarillo (encaje a la superficie, D-90).
    const b = await pos('f1');
    if (t.tactil) await page.touchscreen.tap(b.x, b.y);
    else await page.mouse.click(b.x, b.y);
    await esperar(300);
    afirmar(JSON.stringify(await elegidas()) === '["f1"]', `elegido el foco de la rampa (${(await elegidas()).join(', ')})`);
    await tocar('[data-prueba="ctx-mas"]');
    await tocar('[data-prueba="ctx-menu"] [data-prueba="ctx-guardarComoPieza"]');
    await guardarConNombre('Mi foco');
    const f = await pos('f1');
    if (t.tactil) await page.touchscreen.tap(f.x, f.y);
    else await page.mouse.click(f.x, f.y);
    await esperar(300);
    if (t.tactil) await tocar('[data-prueba="ctx-quitar"]');
    else await tecla('Delete');
    const g0 = (await estado()).grafo;
    afirmar(!g0.piezas.some((p) => p.uid === 'f1'), 'quitado el foco de la rampa');
    // El centro de la rampa de la cuña (b1, ANCLA_RAMPA_F10).
    const rampa = await ponerMia('Mi foco', () => page.evaluate(() => window.__blocky.escena.aPantalla([0.25, 0.4, 0.5])));
    if (afirmar(!!rampa, '«Mi foco» encaja sobre la rampa esculpida')) {
      await captura('foco-rampa');
      await montar(rampa);
      const g = (await estado()).grafo;
      const nueva = g.piezas.find((p) => !g0.piezas.some((x) => x.uid === p.uid));
      const u = nueva && unionesDe(g, nueva.uid)[0];
      afirmar(!!nueva && nueva.posicion[1] > 0.4 && nueva.enGrilla === false, `puesto encima de la rampa, fuera de la grilla (Y ${nueva?.posicion[1].toFixed(2)} m)`);
      afirmar(!!u && [u.a.pieza, u.b.pieza].includes('b1') && u.tipo === 'fija' && u.conector?.a.clase === 'boton' && u.conector?.b.clase === 'boton', `unido a la cuña por los botones de las dos caras (F16, D-138: el conector gana al punto libre) (${u ? `${u.a.pieza}:${u.a.punto} · ${u.b.pieza}:${u.b.punto}` : 'sin unión'})`);
      await captura('foco-puesto');
      await tecla('Control+KeyZ');
      afirmar((await estado()).grafo.piezas.length === g0.piezas.length, 'un solo Deshacer lo quita');
    }
  }
  await ctx.close();
}

(async () => {
  fs.mkdirSync(CAPTURAS, { recursive: true });
  const { servidor, ...datos } = await servir();
  const navegador = await chromium.launch();
  try {
    for (const t of TAMANOS) await recorrido(navegador, t, datos);
  } catch (e) {
    fallas.push(`excepción: ${e && e.stack ? e.stack : e}`);
    console.log(e);
  } finally {
    await navegador.close();
    await servidor.close();
  }
  const ruido = errores.filter((e) => !/favicon|WebGL|GPU stall|Failed to load resource/i.test(e));
  for (const e of ruido) fallas.push(`error en la página: ${e}`);
  console.log(`\n${fallas.length ? `✗ ${fallas.length} falla(s)` : '✓ todo en verde'} · capturas en ${path.relative(RAIZ, CAPTURAS)}`);
  process.exit(fallas.length ? 1 : 0);
})();
