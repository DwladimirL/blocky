// BL-T6-T2-CIERRE de punta a punta en Chromium (Playwright), en 1280 × 800 con ratón y 390 × 844 con toque:
// 1. `?escenario=banco&ejemplo=primer-reloj`: «Probar» en el banco y la telemetría trae el período del escape (> 0).
// 2. Taller: dos bloques, «Mover», se eligen los dos, «Guardar como ensamble»; en otra creación (un bloque), Planos → «Ensambles» → «Montar»
//    y se monta en un punto libre: el vehículo suma las piezas del ensamble y un deshacer las quita.
// 3. La herramienta elegida en la paleta («Unir») se lee con contraste de 4,5:1 o más.
// Uso: node tests/e2e/cierre-f6-t2.cjs [carpeta de capturas]. Las capturas no se suben al repo. Sale con código 1 si algo falla.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const { abrirHoja, elegirPieza } = require('./f9-hojas.cjs');

const RAIZ = path.resolve(__dirname, '..', '..');
const CAPTURAS = path.resolve(process.argv[2] || path.join(RAIZ, 'tests', 'capturas', 'cierre-f6-t2'));
const PUERTO = 4251;
const BASE = `http://127.0.0.1:${PUERTO}/`;
const errores = [];
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
function afirmar(cond, msg) {
  if (!cond) throw new Error('FALLA: ' + msg);
  console.log('  ✓ ' + msg);
}

async function correr(browser, nombre, opciones, tactil) {
  console.log(`\n== ${nombre} ==`);
  const ctx = await browser.newContext(opciones);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errores.push(`${nombre}: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && errores.push(`${nombre} consola: ${m.text()}`));
  let n = 0;
  const captura = async (paso) => {
    await esperar(300);
    const archivo = `${nombre}-${String(++n).padStart(2, '0')}-${paso}.jpg`;
    await page.screenshot({ path: path.join(CAPTURAS, archivo), type: 'jpeg', quality: 80 });
    console.log('  📷 ' + archivo);
  };
  const tocar = async (sel) => {
    await (tactil ? page.tap(sel) : page.click(sel));
    await esperar(250);
  };
  /** Un toque o un clic en la escena; después se espera más que el «clic fantasma» que ignoran los paneles (450 ms). */
  const tocarEn = async (p) => {
    if (tactil) await page.touchscreen.tap(p.x, p.y);
    else await page.mouse.click(p.x, p.y);
    await esperar(600);
  };
  const estado = () => page.evaluate(() => { const e = window.__blocky.estado(); return { modo: e.modo, piezas: e.grafo.piezas.map((p) => ({ uid: p.uid, tipo: p.tipo })), telemetria: e.telemetria }; });
  const enPantalla = (uid, punto) => page.evaluate(([u, p]) => window.__blocky.enPantalla(u, p), [uid, punto]);
  const abrir = async (url) => {
    await page.goto(url);
    await page.waitForFunction(() => window.__blocky, null, { timeout: 60000 });
    await esperar(500);
  };
  /** Pone un bloque: en el suelo (creación vacía) o en el punto `punto` de `sobre`. Con toque, el segundo toque en lo mismo confirma. */
  const ponerBloque = async (sobre, punto) => {
    const antes = (await estado()).piezas.length;
    await tocar('[data-prueba="pieza-bloque"]');
    const vp = page.viewportSize();
    const donde = sobre ? await enPantalla(sobre, punto) : { x: vp.width / 2, y: vp.height * 0.55 };
    await tocarEn(donde);
    if (tactil) await tocarEn(donde);
    const despues = (await estado()).piezas;
    afirmar(despues.length === antes + 1, `bloque puesto ${sobre ? `sobre ${sobre} (${punto})` : 'en el suelo'}: ${despues.length} piezas`);
    await tocar('[data-prueba="pieza-bloque"]'); // suelta la herramienta
    return despues[despues.length - 1].uid;
  };

  // — 1 · El reloj en el banco —
  await abrir(`${BASE}?escenario=banco&ejemplo=primer-reloj`);
  afirmar((await estado()).piezas.length === 21, '`?ejemplo=primer-reloj` abre el reloj (21 piezas)');
  await tocar('[data-prueba="probar"]');
  await esperar(4500);
  const t = (await estado()).telemetria;
  const esc = t && t.escapesBanco && t.escapesBanco[0];
  afirmar((await estado()).modo === 'manejo', '«Probar» entra al banco con el reloj (no dice «sin motor ni control»)');
  afirmar(esc && esc.periodoS > 0, `la telemetría del banco trae el período del escape: ${esc && esc.periodoS.toFixed(4)} s, ${esc && esc.dientesAvanzados} dientes`);
  await captura('reloj-banco');

  // — 2 · Guardar dos piezas como ensamble —
  await abrir(BASE);
  const b1 = await ponerBloque(null);
  const b2 = await ponerBloque(b1, 'y+');
  // F9: se elige b1 y se suma b2 («＋ Elegir» con toque, Mayús con ratón); «Guardar» de la barra contextual (antes Mover · grupo-ensamble).
  await elegirPieza(page, tactil, b1);
  await elegirPieza(page, tactil, b2, { sumar: true });
  const sel = await page.evaluate(() => window.__blocky.estado().seleccion);
  const nElegidas = sel?.seleccion?.tipo === 'varias' ? sel.seleccion.piezas.length : 0;
  afirmar(nElegidas === 2, `se eligen las 2 piezas: ${JSON.stringify(sel)}`);
  await tocar('[data-prueba="ctx-guardar"]');
  await page.waitForSelector('.bl-ensamble-guardar:not([hidden]) [data-ens="nombre"]', { timeout: 5000 });
  await page.fill('.bl-ensamble-guardar [data-ens="nombre"]', 'Torre de prueba');
  await esperar(400);
  await captura('guardar-ensamble');
  afirmar(await page.isEnabled('.bl-ensamble-guardar [data-ens="guardar"]'), '«Guardar» activo con 2 piezas, un nombre libre y un punto de montaje');
  await tocar('.bl-ensamble-guardar [data-ens="guardar"]');
  await esperar(500);
  afirmar(await page.isHidden('.bl-ensamble-guardar'), 'la hoja se cierra al guardar');
  const enPaleta = await page.locator('.bl-ens-lista [data-ensamble]').count();
  afirmar(enPaleta === 1, `la pestaña «Ensambles» de la paleta lo lista (${enPaleta})`);

  // — 2b · Montarlo en otra creación —
  await abrir(BASE);
  const base = await ponerBloque(null);
  await tocar('[data-prueba="planos"]');
  await tocar('.bl-ens-pestanas--planos [data-pestana-boton="ensambles"]');
  await page.waitForSelector('.bl-ens-biblio[data-state="normal"] [data-ens="montar"]', { timeout: 5000 });
  await captura('biblioteca');
  await tocar('.bl-ens-biblio [data-ens="montar"]');
  afirmar(await page.isHidden('[data-prueba="modal-planos"]'), '«Montar» de la biblioteca cierra Planos y entra a montar');
  const punto = await enPantalla(base, 'y+');
  if (tactil) await tocarEn(punto);
  else {
    await page.mouse.move(punto.x, punto.y);
    await esperar(400);
  }
  await page.waitForSelector('.bl-hoja--ok:not([hidden]) [data-ens="montar"]:not([disabled])', { timeout: 5000 });
  await captura('montar-fantasma');
  if (tactil) await tocar('.bl-hoja--ok [data-ens="montar"]');
  else await tocarEn(punto);
  const tras = (await estado()).piezas;
  afirmar(tras.length === 3, `montado sobre el bloque: la creación pasa de 1 a ${tras.length} piezas`);
  await captura('montado');
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+Z' : 'Control+Z');
  await esperar(400);
  afirmar((await estado()).piezas.length === 1, 'un deshacer quita el ensamble montado (un solo paso)');

  // — 3 · Contraste de la herramienta elegida (vuelta a la pestaña «Piezas» de la paleta) —
  // F9: la herramienta elegida es la pestaña activa de la hoja (Conectar · Unir), ya no un botón de la paleta.
  await abrirHoja(page, tactil, 'unir', null);
  const contraste = await page.evaluate(() => {
    const b = document.querySelector('[data-prueba="hoja-pestana-unir"]');
    const cs = getComputedStyle(b);
    const rgb = (t) => t.match(/[\d.]+/g).slice(0, 3).map(Number);
    const lum = ([r, g, bl]) => {
      const c = [r, g, bl].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
      return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    };
    const a = lum(rgb(cs.color));
    const f = lum(rgb(cs.backgroundColor));
    return { color: cs.color, fondo: cs.backgroundColor, razon: (Math.max(a, f) + 0.05) / (Math.min(a, f) + 0.05), activa: b.classList.contains('bl-herramienta--activa') };
  });
  afirmar(contraste.activa && contraste.razon >= 4.5, `«Unir» elegido: ${contraste.color} sobre ${contraste.fondo}, ${contraste.razon.toFixed(2)}:1 (≥ 4,5:1)`);
  await captura('unir-elegido');
  await ctx.close();
}

(async () => {
  fs.mkdirSync(CAPTURAS, { recursive: true });
  const { createServer } = await import('vite');
  const servidor = await createServer({ root: RAIZ, logLevel: 'error', server: { port: PUERTO, strictPort: true, host: '127.0.0.1' } });
  await servidor.listen();
  const browser = await chromium.launch();
  try {
    await correr(browser, 'laptop', { viewport: { width: 1280, height: 800 } }, false);
    await correr(browser, 'telefono', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 }, true);
    afirmar(errores.length === 0, `sin errores de consola (${errores.length})`);
  } catch (e) {
    console.error(e.message, errores);
    process.exitCode = 1;
  } finally {
    await browser.close();
    await servidor.close();
  }
})();
