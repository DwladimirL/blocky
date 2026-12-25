// F10 (cierre de la tanda 5) de punta a punta en Chromium (Playwright), sobre la app entera: encaje a la superficie, espejo, Volteado y modo técnico
// enganchados en el taller (`src/main.ts`).
// - Encaje: la hoja de colocar con «Superficie | Grilla» (ES1/ES2), el disco de apoyo, y Alt mantenido vuelve a la grilla (teclado).
// - Criterio 20 de punta a punta: sobre `?ejemplo=chasis-esculpido` sin ruedas, dos ruedas con encaje en el costado izquierdo, las dos elegidas y «Volteado»:
//   4 ruedas. Se cuentan los pasos (meta ≤ 11 con teclado, ≤ 14 con el dedo). Al probar, avanza y ninguna rueda se suelta.
// - Espejo en vivo: M (o «⇋ Espejo») enciende el plano y la placa; mover una rueda con su gemela mueve la gemela en espejo, un solo Deshacer.
// - Modo técnico desde «Más»: la rueda 150 mm más atrás (sigue sobre el chasis y conserva la bisagra) y a X = 812 mm.
// Tamaños: 1280 × 800 con ratón y teclado; 1024 × 1366 (iPad Air 13" vertical) con toque. Capturas en tests/capturas/cierre-t10-t5/.
// Uso: npm run cierre-t10-t5   (levanta Vite en modo dev; no corre en el CI)
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..');
const CAPTURAS = path.join(RAIZ, 'tests', 'capturas', 'cierre-t10-t5');
const PUERTO = 4241;
const BASE = `http://127.0.0.1:${PUERTO}/`;
const fallas = [];
const errores = [];
const pasos = {};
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

async function servir() {
  const { createServer } = await import('vite');
  const servidor = await createServer({ root: RAIZ, logLevel: 'error', server: { port: PUERTO, strictPort: true, host: '127.0.0.1' } });
  await servidor.listen();
  const ej = await servidor.ssrLoadModule('/src/contratos/ejemplos/index.ts');
  // El carro con el chasis esculpido, sin ruedas: lo que arma el criterio 20.
  const base = ej.CARRO_CHASIS_ESCULPIDO_F10;
  const sinRuedas = {
    ...structuredClone(base),
    piezas: base.piezas.filter((p) => p.tipo !== 'rueda').map((p) => structuredClone(p)),
    uniones: base.uniones.filter((u) => !/^r\d$/.test(u.a.pieza) && !/^r\d$/.test(u.b.pieza)).map((u) => structuredClone(u)),
    controles: base.controles.filter((c) => !/^r\d$/.test(c.pieza)).map((c) => ({ ...c })),
  };
  return { servidor, sinRuedas };
}

const esRueda = (p) => p.tipo === 'rueda';
const unionDe = (g, uid) => g.uniones.find((u) => u.a.pieza === uid || u.b.pieza === uid);
const bisagraBien = (g, uid) => {
  const u = unionDe(g, uid);
  return !!u && u.tipo === 'bisagra';
};

async function recorrido(navegador, t, datos) {
  console.log(`\n— ${t.id} (${t.tactil ? 'toque' : 'ratón y teclado'}) —`);
  const ctx = await navegador.newContext({ viewport: { width: t.w, height: t.h }, hasTouch: t.tactil, isMobile: t.tactil, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errores.push(`${t.id}: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && errores.push(`${t.id} consola: ${m.text()}`));
  let n = 0;
  let cuenta = 0;
  let registro = [];
  const captura = async (paso) => {
    n++;
    await esperar(250);
    const archivo = `${t.id}-${String(n).padStart(2, '0')}-${paso}.png`;
    await page.screenshot({ path: path.join(CAPTURAS, archivo) });
    console.log('  📷 ' + archivo);
  };
  const estado = () => page.evaluate(() => window.__blocky.estado());
  const f10 = (k, ...a) => page.evaluate(([k, a]) => window.__blocky.f10[k](...a), [k, a]);
  const tocar = async (sel) => {
    const l = page.locator(`${sel} >> visible=true`).first();
    if (t.tactil) await l.tap();
    else await l.click();
    cuenta++;
    registro.push(sel);
    await esperar(250);
  };
  const tecla = async (k) => {
    await page.evaluate(() => document.activeElement?.blur());
    await page.keyboard.press(k);
    cuenta++;
    registro.push(k);
    await esperar(250);
  };
  const enPantalla = (p) => page.evaluate((q) => window.__blocky.escena.aPantalla(q), p);
  const piezaEnPantalla = (uid) => page.evaluate((u) => window.__blocky.enPantalla(u), uid);
  /** Toca un punto de la pantalla (un paso). */
  const tocarEn = async (s) => {
    if (t.tactil) await page.touchscreen.tap(s.x, s.y);
    else {
      await page.mouse.move(s.x - 3, s.y);
      await page.mouse.move(s.x, s.y);
      await esperar(120);
      await page.mouse.click(s.x, s.y);
    }
    cuenta++;
    registro.push('toque en la escena');
    await esperar(300);
  };
  /** Apunta y coloca: con el ratón un clic; con el dedo un toque y «Colocar» (dos pasos). */
  const colocarEn = async (p) => {
    const s = await enPantalla(p);
    if (t.tactil) {
      await tocarEn(s);
      const c = (await estado()).candidata;
      await tocar('[data-prueba="confirmar"]');
      return c;
    }
    await page.mouse.move(s.x - 3, s.y);
    await page.mouse.move(s.x, s.y);
    await esperar(150);
    const c = (await estado()).candidata;
    await page.mouse.click(s.x, s.y);
    cuenta++;
    registro.push('clic en la escena');
    await esperar(300);
    return c;
  };
  const vista = async (lado) => {
    if (!t.tactil) return tecla(lado === 'izquierda' ? 'Digit3' : 'Digit4');
    await tocar('[data-prueba="vistas"]');
    await tocar(`[data-prueba="vista-${lado}"]`);
    if (await page.locator('[data-prueba="hoja-vistas"] >> visible=true').count()) await tocar('[data-prueba="vistas"]');
    await esperar(300);
  };
  const soltarTodo = async () => {
    await page.evaluate(() => document.activeElement?.blur());
    for (let i = 0; i < 3; i++) {
      await page.keyboard.press('Escape');
      await esperar(80);
    }
  };

  await page.goto(`${BASE}?ejemplo=chasis-esculpido`);
  await page.waitForFunction(() => !!window.__blocky?.f10, null, { timeout: 60000 });
  await esperar(1200);
  afirmar((await estado()).grafo.nombre === 'Carro con chasis esculpido', '`?ejemplo=chasis-esculpido` abre el carro con el chasis en cuña');

  // — Encaje: «Suelto» en la barra de la mano (F16, D-140, reemplaza «Superficie | Grilla»), disco de apoyo y Alt —
  await soltarTodo();
  await tocar('[data-prueba="pieza-bloque"]');
  await tocar('[data-prueba="mano-suelto"]');
  afirmar(await page.locator('[data-prueba="mano-suelto"][aria-pressed=true] >> visible=true').count() === 1, 'ES2: «Suelto» encendido: la pieza va sobre la superficie');
  const sR = await enPantalla([0.25, 0.36, 0.6]);
  if (t.tactil) await page.touchscreen.tap(sR.x, sR.y);
  else {
    await page.mouse.move(sR.x - 3, sR.y);
    await page.mouse.move(sR.x, sR.y);
  }
  await esperar(300);
  afirmar(await f10('apoyoVisible'), 'ES2: el fantasma lleva el disco de apoyo y la normal de la cara');
  await captura('encaje-superficie');
  await tocar('[data-prueba="mano-suelto"]');
  afirmar(await page.locator('[data-prueba="mano-suelto"][aria-pressed=false] >> visible=true').count() === 1, 'ES1: tocar «Suelto» otra vez vuelve a los conectores y la cuadrícula');
  await captura('encaje-grilla');
  if (!t.tactil) {
    await page.evaluate(() => document.activeElement?.blur());
    await page.keyboard.down('AltLeft');
    await esperar(250);
    afirmar((await f10('modoEncaje')) === 'superficie', 'Alt mantenido va a la superficie');
    afirmar(await page.locator('[data-prueba="mano-suelto"][aria-pressed=true] >> visible=true').count() === 1, 'con Alt la barra dice «Suelto»');
    await page.keyboard.up('AltLeft');
    await esperar(250);
    afirmar(await page.locator('[data-prueba="mano-suelto"][aria-pressed=false] >> visible=true').count() === 1, 'al soltar Alt vuelve a la cuadrícula');
  }
  await tocar('[data-prueba="mano-suelto"]');
  afirmar((await f10('modoEncaje')) === 'superficie', '«Suelto» lo vuelve a encender');
  await soltarTodo();

  // — Criterio 20: el carro de 4 ruedas sobre el chasis esculpido con encaje y Volteado —
  await f10('abrirGrafo', datos.sinRuedas);
  await esperar(500);
  await soltarTodo();
  afirmar((await estado()).grafo.piezas.filter(esRueda).length === 0, 'el chasis esculpido sin ruedas, listo');
  cuenta = 0;
  registro = [];
  await vista('izquierda');
  await tocar('[data-prueba="pieza-rueda"]');
  const puestas = [];
  for (const z of [0.4, -0.4]) {
    const antes = (await estado()).grafo;
    const c = await colocarEn([0.49, 0.25, z]);
    const g = (await estado()).grafo;
    const nueva = g.piezas.find((p) => !antes.piezas.some((q) => q.uid === p.uid));
    afirmar(!!c && c.valida && !!nueva && esRueda(nueva), `rueda en el costado izquierdo z = ${z}${c && !c.valida ? ` (${c.motivo})` : ''}`);
    const u = nueva && unionDe(g, nueva.uid);
    afirmar(!!u && u.tipo === 'bisagra' && (u.a.punto === 'libre' || u.b.punto === 'libre'), `unida en un punto libre (${u ? `${u.tipo} ${u.a.punto}` : 'sin unión'})`);
    if (nueva) puestas.push(nueva.uid);
  }
  await captura('dos-ruedas');
  // Soltar la rueda de la mano: Esc con teclado; con el dedo, tocar otra vez la pieza de la paleta.
  if (t.tactil) await tocar('[data-prueba="pieza-rueda"]');
  else await tecla('Escape');
  if (t.tactil && (await estado()).candidata) await tocar('[data-prueba="pieza-rueda"]');
  await tocarEn(await piezaEnPantalla(puestas[0]));
  await tocar('[data-prueba="ctx-elegirMas"]');
  await tocarEn(await piezaEnPantalla(puestas[1]));
  const sel = (await estado()).seleccion.seleccion;
  afirmar(sel.tipo === 'varias' && sel.piezas.length === 2, `las dos ruedas elegidas (${sel.tipo})`);
  // F18: Separar tomó el primer lugar de la barra; «Volteado» y «Espejo» están en «Más», a un toque.
  await tocar('[data-prueba="ctx-mas"]');
  afirmar(await page.locator('[data-accion=volteado]:not([aria-disabled]) >> visible=true').count() === 1, 'SM5: «Volteado» está en «Más»');
  afirmar(await page.locator('[data-accion=espejo] >> visible=true').count() === 1, 'SM1: «⇋ Espejo» está en «Más»');
  if (t.tactil) await tocar('[data-accion=volteado]');
  else {
    // Con teclado se abrió solo para mirar: el atajo no pasa por «Más», y ese toque no es un paso de la tarea.
    cuenta--;
    registro.pop();
    await tecla('Control+Shift+KeyD');
  }
  let g = (await estado()).grafo;
  const ruedas = g.piezas.filter(esRueda);
  afirmar(ruedas.length === 4, `Volteado: 4 ruedas (${ruedas.length})`);
  afirmar(ruedas.filter((p) => p.espejada && p.gemela).length === 2 && ruedas.filter((p) => p.posicion[0] < 0).length === 2, 'las copias quedan del otro lado, espejadas y atadas a su gemela');
  afirmar(ruedas.every((p) => bisagraBien(g, p.uid)), 'las 4 ruedas tienen su bisagra');
  const meta = t.tactil ? 14 : 11;
  // Probar cuenta como un paso más (el que cierra la tarea H).
  pasos[t.id] = { pasos: cuenta + 1, cuales: [...registro, 'Probar ▶'] };
  afirmar(cuenta + 1 <= meta, `criterio 20: ${cuenta + 1} pasos (meta ≤ ${meta} ${t.tactil ? 'con el dedo' : 'con teclado'})`);
  // Mirar el otro lado no cuenta: es para la captura.
  await vista('derecha');
  await captura('volteado');

  // — Espejo en vivo: M (o el botón), plano y placa; mover una rueda con gemela mueve su gemela —
  await soltarTodo();
  if (t.tactil) {
    await tocarEn(await piezaEnPantalla(puestas[1]));
    await tocar('[data-prueba="ctx-mas"]');
    await tocar('[data-accion=espejo]');
  } else await tecla('KeyM');
  afirmar(await f10('espejo'), 'el espejo se enciende');
  afirmar(await f10('planoEspejoVisible'), 'SM2: se ve el plano X = 0');
  afirmar(await page.locator('.bl-taller[data-espejo] >> visible=true').count() === 1 && (await page.locator('[data-prueba="placa-espejo"] >> visible=true').count()) === 1, 'SM2: placa «⇋ Espejo en X = 0 · M ✕»');
  await captura('espejo');
  if (!t.tactil) await tocarEn(await piezaEnPantalla(puestas[1]));
  g = (await estado()).grafo;
  // La rueda que quedó elegida (en la vista derecha, la de adelante en pantalla puede ser la copia): la que se mueve es esa.
  const uidR = (await estado()).seleccion.seleccion.pieza ?? puestas[1];
  const rueda = g.piezas.find((p) => p.uid === uidR);
  const gemelaAntes = g.piezas.find((p) => p.uid === rueda.gemela);
  // La rueda de atrás 150 mm más atrás con el modo técnico (lo mismo con teclado y con el dedo): sigue sobre el costado, así conserva su bisagra
  // (antes del cierre la perdía), y con el espejo su gemela la sigue en espejo. El paso del gizmo de una pieza (0,5 m) la sacaría del chasis de 1,5 m:
  // mover con el gizmo lo comprueban las pruebas unitarias del cierre (`tests/unit/cierre-t10-t5/`).
  await tocar('[data-prueba="ctx-mas"]');
  await tocar('[data-prueba="modo-tecnico"]');
  afirmar(await page.locator('.bl-tecnico[data-prueba=tecnico] >> visible=true').count() === 1, 'T2: el interruptor de «Más» abre la hoja técnica');
  const zMm = Math.round(rueda.posicion[2] * 1000) - 150;
  await escribirCampo(page, t, 'posicionZ', String(zMm));
  g = (await estado()).grafo;
  const r2 = g.piezas.find((p) => p.uid === uidR);
  const gem2 = g.piezas.find((p) => p.uid === rueda.gemela);
  afirmar(Math.abs(r2.posicion[2] * 1000 - zMm) <= 1, `modo técnico: Z = ${zMm} mm (${Math.round(r2.posicion[2] * 1000)})`);
  afirmar(!!gem2 && Math.abs(gem2.posicion[2] - r2.posicion[2]) < 1e-3 && Math.abs(gem2.posicion[0] + r2.posicion[0]) < 1e-3, `con el espejo la gemela la sigue en espejo (z ${gemelaAntes.posicion[2]} → ${gem2?.posicion[2]})`);
  afirmar(bisagraBien(g, r2.uid) && bisagraBien(g, gem2.uid), 'las dos siguen con su bisagra');
  await captura('espejo-movida');
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press('Control+KeyZ');
  await esperar(300);
  g = (await estado()).grafo;
  afirmar(Math.abs(g.piezas.find((p) => p.uid === uidR).posicion[2] - rueda.posicion[2]) < 1e-6 && Math.abs(g.piezas.find((p) => p.uid === rueda.gemela).posicion[2] - gemelaAntes.posicion[2]) < 1e-6, 'un solo Deshacer devuelve las dos');
  await page.locator('[data-prueba="espejo-apagar"]').first().click();
  await esperar(250);
  afirmar(!(await f10('espejo')) && !(await f10('planoEspejoVisible')), 'el ✕ de la placa apaga el espejo');

  // — Modo técnico: X = 812 mm del lado de la rueda (se aleja del chasis: queda suelta y lo avisa) —
  const lado = Math.sign(r2.posicion[0]) < 0 ? '-' : '';
  await escribirCampo(page, t, 'posicionX', `${lado}812`);
  g = (await estado()).grafo;
  const r3 = g.piezas.find((p) => p.uid === uidR);
  afirmar(Math.abs(Math.abs(r3.posicion[0]) * 1000 - 812) <= 1, `modo técnico: la rueda a X = ${lado}812 mm (${Math.round(r3.posicion[0] * 1000)})`);
  afirmar(!bisagraBien(g, uidR), 'a 812 mm su eje queda a 19 cm del costado: la rueda se suelta (como debe), no se queda colgando del aire');
  await captura('tecnico-812');
  if (Math.abs(Math.abs(r3.posicion[0]) * 1000 - 812) <= 1) {
    await page.evaluate(() => document.activeElement?.blur());
    await page.keyboard.press('Control+KeyZ');
    await esperar(300);
  }
  // Apagar el modo técnico (la preferencia se recuerda: la siguiente vuelta empieza apagada).
  await page.locator('.bl-tecnico [data-tec=cerrar]').first().click().catch(() => {});
  await page.evaluate(() => window.__blocky.tecnico.panel.fijarEncendido(false));

  // — Probar: avanza y ninguna rueda se suelta —
  await soltarTodo();
  g = (await estado()).grafo;
  afirmar(g.piezas.filter(esRueda).length === 4 && g.piezas.filter(esRueda).every((p) => bisagraBien(g, p.uid)), 'antes de probar, las 4 ruedas con su bisagra');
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
  afirmar(inclMax < 15, `ninguna rueda se suelta ni vuelca (inclinación máxima ${inclMax.toFixed(1)}°)`);
  await page.evaluate(() => document.querySelector('[data-accion="subirNivel"]')?.click());
  await esperar(800);
  afirmar(JSON.stringify((await estado()).grafo) === grafoAntes, 'probar no cambió el grafo (D-11)');
  await ctx.close();
}

/** Escribe un valor en un campo de la hoja técnica y lo aplica (teclado: escribir e Intro; dedo: teclado numérico propio y «Aplicar»). */
async function escribirCampo(page, t, campo, valor) {
  const sel = `.bl-tecnico input[data-campo="${campo}"]`;
  const l = page.locator(`${sel} >> visible=true`).first();
  if (t.tactil) {
    await l.tap();
    await esperar(150);
    for (let i = 0; i < 6; i++) await page.locator('[data-tecla="borrar"] >> visible=true').first().tap();
    for (const k of valor.replace('-', '')) await page.locator(`[data-tecla="${k}"] >> visible=true`).first().tap();
    if (valor.startsWith('-')) await page.locator('[data-tecla="signo"] >> visible=true').first().tap();
    await page.locator('[data-tecla="aplicar"] >> visible=true').first().tap();
  } else {
    await l.click();
    await page.keyboard.press('Control+KeyA');
    await page.keyboard.type(valor);
    await page.keyboard.press('Enter');
  }
  await esperar(350);
}

(async () => {
  fs.mkdirSync(CAPTURAS, { recursive: true });
  for (const f of fs.readdirSync(CAPTURAS)) if (f.endsWith('.png')) fs.unlinkSync(path.join(CAPTURAS, f));
  const datos = await servir();
  const navegador = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  try {
    for (const t of TAMANOS.filter((x) => !process.env.SOLO || x.id.startsWith(process.env.SOLO))) {
      try {
        await recorrido(navegador, t, datos);
      } catch (e) {
        fallas.push(`${t.id}: ${e.message}`);
        console.log('  ✗ ' + e.message);
      }
    }
  } finally {
    await navegador.close();
    await datos.servidor.close();
  }
  if (errores.length) console.log('\nErrores de la página:\n' + errores.join('\n'));
  console.log(`\nPasos del criterio 20: ${JSON.stringify(pasos)}`);
  fs.writeFileSync(path.join(CAPTURAS, 'resultados.json'), JSON.stringify({ fallas, errores, pasos }, null, 2));
  console.log(fallas.length || errores.length ? `\n✗ ${fallas.length} fallas, ${errores.length} errores` : '\n✓ cierre-t10-t5: todo en verde');
  process.exit(fallas.length || errores.length ? 1 : 0);
})();
