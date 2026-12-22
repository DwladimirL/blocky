// F10 (BL-T10-ENCAJE, D-90) de punta a punta en Chromium (Playwright): encaje a la superficie real y unión en un punto libre (criterios 13 y 14).
// Importa un chasis con los dos bloques delanteros esculpidos en cuña y sin ruedas, pone las 4 ruedas en puntos libres de los costados (lejos de los
// puntos fijos) con la vista exacta Izquierda o Derecha, comprueba que cada una queda unida en un punto libre (bisagra con `ancla`), apoya un bloque en
// la rampa esculpida (inclinado como la cara), lo gira con R sobre la normal y lo deshace en un paso, y prueba el carro: avanza sin soltarse.
// Tamaños: 1280 × 800 con ratón y teclado; 1024 × 1366 (iPad Air 13" vertical) con toque. Capturas en tests/capturas/encaje/.
// Uso: node tests/e2e/encaje.cjs   (levanta Vite en modo dev; no corre en el CI)
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..');
const CAPTURAS = path.join(RAIZ, 'tests', 'capturas', 'encaje');
const PUERTO = 4233;
const BASE = `http://127.0.0.1:${PUERTO}/`;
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

/** Las 4 ruedas: lado del costado (+1 = x+, la izquierda del vehículo), z del punto (±0,4: a 0,1 m del punto fijo del centro de la cara) y la vista que ve ese costado. */
const RUEDAS = [
  { lado: 1, z: 0.4 },
  { lado: 1, z: -0.4 },
  { lado: -1, z: 0.4 },
  { lado: -1, z: -0.4 },
];

async function servir() {
  const { createServer } = await import('vite');
  const servidor = await createServer({ root: RAIZ, logLevel: 'error', server: { port: PUERTO, strictPort: true, host: '127.0.0.1' } });
  await servidor.listen();
  const serial = await servidor.ssrLoadModule('/src/vehiculo/serializacion.ts');
  const ej = await servidor.ssrLoadModule('/src/contratos/ejemplos/index.ts');
  const cuna = (p) => ({ ...structuredClone(ej.CHASIS_CUNA_ESCULPIDO_F10), uid: p.uid, posicion: [...p.posicion] });
  const base = ej.CARRO_EJEMPLO;
  const chasis = {
    ...structuredClone(base),
    nombre: 'Chasis en cuña',
    piezas: base.piezas.filter((p) => p.tipo !== 'rueda').map((p) => (p.uid === 'b1' || p.uid === 'b2' ? cuna(p) : structuredClone(p))),
    uniones: base.uniones.filter((u) => u.tipo !== 'bisagra').map((u) => structuredClone(u)),
    controles: base.controles.filter((c) => c.pieza === 'm1').map((c) => ({ ...c })),
  };
  return { servidor, json: JSON.stringify(serial.serializarGrafo(chasis)), piezas: chasis.piezas.length };
}

async function recorrido(navegador, t, datos) {
  console.log(`\n— ${t.id} (${t.tactil ? 'toque' : 'ratón y teclado'}) —`);
  const ctx = await navegador.newContext({ viewport: { width: t.w, height: t.h }, hasTouch: t.tactil, isMobile: t.tactil, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errores.push(`${t.id}: ${e.message}`));
  let n = 0;
  const captura = async (paso) => {
    n++;
    await esperar(250);
    const archivo = `${t.id}-${String(n).padStart(2, '0')}-${paso}.png`;
    await page.screenshot({ path: path.join(CAPTURAS, archivo) });
    console.log('  📷 ' + archivo);
  };
  const estado = () => page.evaluate(() => window.__blocky.estado());
  const tocar = async (sel) => {
    const l = page.locator(`${sel} >> visible=true`).first();
    if (t.tactil) await l.tap();
    else await l.click();
    await esperar(250);
  };
  const enPantalla = (p) => page.evaluate((q) => window.__blocky.escena.aPantalla(q), p);
  /** Apunta a un punto del vehículo y lo coloca: clic (ratón) o toque y «Colocar» (dedo). Devuelve la candidata que se vio. */
  const colocarEn = async (p) => {
    const s = await enPantalla(p);
    if (t.tactil) {
      await page.touchscreen.tap(s.x, s.y);
      await esperar(300);
      const c = (await estado()).candidata;
      await tocar('[data-prueba="confirmar"]');
      return c;
    }
    await page.mouse.move(s.x - 3, s.y);
    await page.mouse.move(s.x, s.y);
    await esperar(150);
    const c = (await estado()).candidata;
    await page.mouse.click(s.x, s.y);
    await esperar(250);
    return c;
  };
  const vista = async (id) => {
    await tocar('[data-prueba="vistas"]');
    await tocar(`[data-prueba="vista-${id}"]`);
    // Cierra la hoja de vistas si sigue abierta (no tapa la escena).
    if (await page.locator('[data-prueba="hoja-vistas"] >> visible=true').count()) await tocar('[data-prueba="vistas"]');
    await esperar(400);
  };

  /** F16: «Suelto» en la barra de la mano deja la pieza sobre la superficie, sin conectores ni cuadrícula (el encaje de F10). */
  const suelto = async () => {
    if ((await page.locator('[data-prueba="mano-suelto"]').getAttribute('aria-pressed')) !== 'true') await tocar('[data-prueba="mano-suelto"]');
  };

  /** Esc hasta soltar lo elegido y la herramienta (tocar otra vez la pieza elegida la cerraría). */
  const soltarTodo = async () => {
    await page.evaluate(() => document.activeElement?.blur());
    for (let i = 0; i < 3; i++) {
      await page.keyboard.press('Escape');
      await esperar(80);
    }
  };

  await page.goto(BASE);
  await page.waitForFunction(() => !!window.__blocky, null, { timeout: 60000 });
  await esperar(1000);
  // El chasis en cuña, importado como archivo.
  await tocar('[data-prueba="planos"]');
  await page.setInputFiles('.bl-planos__importar input', { name: 'chasis-cuna.json', mimeType: 'application/json', buffer: Buffer.from(datos.json) });
  await page.waitForFunction((k) => window.__blocky.estado().grafo.piezas.length === k, datos.piezas, { timeout: 10000 });
  await page.keyboard.press('Escape');
  await esperar(300);
  if (await page.locator('.bl-planos >> visible=true').count()) await tocar('[data-prueba="planos"]');
  afirmar((await estado()).grafo.piezas.length === datos.piezas, `chasis en cuña importado (${datos.piezas} piezas, b1 y b2 esculpidas)`);
  await captura('chasis');

  // Las 4 ruedas en puntos libres de los costados.
  for (const r of RUEDAS) {
    await vista(r.lado > 0 ? 'izquierda' : 'derecha');
    await soltarTodo();
    await tocar('[data-prueba="pieza-rueda"]');
    await suelto();
    const antes = (await estado()).grafo;
    const c = await colocarEn([r.lado * 0.49, 0.25, r.z]);
    const despues = (await estado()).grafo;
    const nueva = despues.piezas.find((p) => !antes.piezas.some((q) => q.uid === p.uid));
    const u = nueva && despues.uniones.find((x) => x.b.pieza === nueva.uid || x.a.pieza === nueva.uid);
    afirmar(!!c && c.valida, `fantasma válido en el costado ${r.lado > 0 ? 'izquierdo' : 'derecho'} z = ${r.z}${c && !c.valida ? ` (${c.motivo})` : ''}`);
    afirmar(
      !!nueva && nueva.tipo === 'rueda' && !!u && u.tipo === 'bisagra' && (u.a.punto === 'libre' || u.b.punto === 'libre') && Array.isArray(u.ancla) && Math.abs(u.ancla[2] - r.z) < 0.01,
      `rueda unida en un punto libre (${u ? `${u.tipo} ${u.a.pieza}/${u.a.punto} → ${u.b.pieza}/${u.b.punto}, ancla ${u.ancla?.map((x) => x.toFixed(3)).join(', ')}` : 'sin unión'})`,
    );
    await captura(`rueda-${r.lado > 0 ? 'izq' : 'der'}-${r.z > 0 ? 'delante' : 'atras'}`);
  }
  afirmar((await estado()).grafo.piezas.filter((p) => p.tipo === 'rueda').length === 4, '4 ruedas puestas');

  // Un bloque en la rampa esculpida de b1: inclinado como la cara; R lo gira sobre la normal; deshacer en un paso.
  await vista('arriba');
  await soltarTodo();
  await tocar('[data-prueba="pieza-bloque"]');
  await suelto();
  // El teclado va al juego, no al botón que quedó con el foco.
  await page.evaluate(() => document.activeElement?.blur());
  const nPiezas = (await estado()).grafo.piezas.length;
  const s = await enPantalla([0.25, 0.36, 0.6]);
  if (t.tactil) await page.touchscreen.tap(s.x, s.y);
  else {
    await page.mouse.move(s.x - 3, s.y);
    await page.mouse.move(s.x, s.y);
  }
  await esperar(300);
  const c0 = (await estado()).candidata;
  const incl = c0 ? Math.abs(c0.pieza.rotacion[0]) : NaN;
  afirmar(!!c0 && c0.valida && c0.objetivo?.pieza === 'b1' && Math.abs(incl - 21.8) < 1, `fantasma sobre la rampa de b1, inclinado ${incl.toFixed(1)}° como la cara (21,8°)`);
  const nota = await page.locator('.bl-mano-texto >> visible=true').first().textContent().catch(() => '');
  afirmar(/Sobre .*\(esculpida\)/.test(nota ?? ''), `la placa dice dónde se apoya («${nota}»)`);
  await captura('bloque-rampa');
  if (t.tactil) await tocar('[data-prueba="confirmar"]');
  else await page.keyboard.press('Enter');
  await esperar(300);
  const tras = (await estado()).grafo;
  const bloque = tras.piezas.length === nPiezas + 1 ? tras.piezas[tras.piezas.length - 1] : null;
  const ub = bloque && tras.uniones.find((u) => u.b.pieza === bloque.uid);
  afirmar(!!ub && ub.tipo === 'fija' && ub.a.pieza === 'b1' && ub.a.punto === 'libre', `bloque colocado con ${t.tactil ? '«Colocar»' : 'Intro'}, unido a b1 en un punto libre`);
  await captura('bloque-puesto');
  await soltarTodo();
  await page.keyboard.press('Control+KeyZ');
  await esperar(300);
  afirmar((await estado()).grafo.piezas.length === nPiezas, 'Ctrl + Z lo deshace en un paso');

  // R gira la candidata 15° sobre la normal sin mover el punto de apoyo (arriba de b5, en un punto libre).
  await tocar('[data-prueba="pieza-bloque"]');
  await suelto();
  await page.evaluate(() => document.activeElement?.blur());
  const s5 = await enPantalla([0.1, 0.5, -0.65]);
  if (t.tactil) await page.touchscreen.tap(s5.x, s5.y);
  else {
    await page.mouse.move(s5.x - 3, s5.y);
    await page.mouse.move(s5.x, s5.y);
  }
  await esperar(300);
  const c5 = (await estado()).candidata;
  await page.keyboard.press('KeyR');
  await esperar(250);
  const c6 = (await estado()).candidata;
  const giroY = (c) => (c ? c.pieza.rotacion[1] : NaN);
  afirmar(
    !!c5 && !!c6 && c5.valida && c6.valida && Math.abs(Math.abs(giroY(c6) - giroY(c5)) - 15) < 0.01 && JSON.stringify(c6.uniones[0]?.ancla) === JSON.stringify(c5.uniones[0]?.ancla) && c6.uniones[0]?.a.punto === 'libre',
    `R gira 15° sobre la normal sin mover el punto de apoyo (${giroY(c5)}° → ${giroY(c6)}°)`,
  );
  await captura('girada-r');
  await soltarTodo();

  // Probar: el carro avanza sin soltarse.
  const grafoAntes = JSON.stringify((await estado()).grafo);
  await page.evaluate(() => document.querySelector('[data-prueba="probar"]').click());
  await esperar(1200);
  if (t.tactil) await page.evaluate(() => window.__blocky.entrada.fijarEje('acelerar', 1, 'toque'));
  else await page.keyboard.down('KeyW');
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
  afirmar(inclMax < 15, `no vuelca ni se suelta nada (inclinación máxima ${inclMax.toFixed(1)}°)`);
  await page.evaluate(() => document.querySelector('[data-accion="subirNivel"]')?.click());
  await esperar(800);
  afirmar(JSON.stringify((await estado()).grafo) === grafoAntes, 'probar no cambió el grafo (D-11)');
  await ctx.close();
}

(async () => {
  fs.mkdirSync(CAPTURAS, { recursive: true });
  const datos = await servir();
  const navegador = await chromium.launch();
  try {
    for (const t of TAMANOS) await recorrido(navegador, t, datos);
  } finally {
    await navegador.close();
    await datos.servidor.close();
  }
  if (errores.length) console.log('\nErrores de la página:\n' + errores.join('\n'));
  console.log(fallas.length || errores.length ? `\n✗ ${fallas.length} fallas, ${errores.length} errores` : '\n✓ encaje: todo en verde');
  process.exit(fallas.length || errores.length ? 1 : 0);
})();
