// BL-T5-CIERRE (F5): los dos defectos de la revisión en vivo de F5, en Chromium.
//  · Defecto 1: al cargar otro plano, el editor de lógica no debe volver en Texto con el borrador (ni los errores) del vehículo anterior. Se prueba en
//    1280 × 800 con teclado y 390 × 844 con toque: brazo → editor → Texto → se escribe un borrador con error → se cierra → se carga el alerón → el editor
//    abre en Botones, y al pasar a Texto el área muestra la lógica del alerón.
//  · Defecto 2: en el teléfono vertical (390 × 844 y 430 × 932) con el monitor abierto, el vehículo alto (el brazo con el pistón extendido) se ve entero:
//    el borde de arriba de su pieza más alta queda bajo el monitor y dentro de la pantalla.
// Uso: node tests/e2e/cierre-f5.cjs   (levanta Vite en modo desarrollo; capturas en tests/capturas/cierre-f5/)
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..');
const CAPTURAS = path.join(RAIZ, 'tests', 'capturas', 'cierre-f5');
const PUERTO = 4198;
const BASE = `http://localhost:${PUERTO}/`;
const errores = [];
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
function afirmar(cond, msg) {
  if (!cond) throw new Error('FALLA: ' + msg);
  console.log('  ✓ ' + msg);
}
async function captura(page, nombre) {
  await esperar(250);
  await page.screenshot({ path: path.join(CAPTURAS, `${nombre}.jpg`), type: 'jpeg', quality: 80 });
  console.log('  📷 ' + nombre);
}

async function servir() {
  const { createServer } = await import('vite');
  const servidor = await createServer({ root: RAIZ, logLevel: 'error', server: { port: PUERTO, strictPort: true, host: '127.0.0.1' } });
  await servidor.listen();
  const serial = await servidor.ssrLoadModule('/src/vehiculo/serializacion.ts');
  const ej = await servidor.ssrLoadModule('/src/contratos/ejemplos/index.ts');
  const hacer = (g) => ({ json: JSON.stringify(serial.serializarGrafo(g)), piezas: g.piezas.length, nb: g.logica?.bloques?.length ?? 0 });
  const aleron = structuredClone(ej.VEHICULO_CON_ALETA_EJEMPLO);
  aleron.logica = structuredClone(ej.LOGICA_DOS_MODOS_EJEMPLO);
  const brazo = structuredClone(ej.BRAZO_EJEMPLO);
  brazo.logica = structuredClone(ej.LOGICA_BRAZO_EJEMPLO);
  return { servidor, v: { aleron: hacer(aleron), brazo: hacer(brazo) } };
}

async function abrir(browser, etiqueta, opc) {
  const ctx = await browser.newContext({ deviceScaleFactor: 1, ...opc });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errores.push(`${etiqueta}: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && errores.push(`${etiqueta} consola: ${m.text()}`));
  await page.goto(BASE);
  await page.waitForFunction(() => window.__blocky, null, { timeout: 90000 });
  const tactil = !!opc.hasTouch;
  const kit = { tactil, tocar: (sel) => (tactil ? page.tap(sel) : page.click(sel)) };
  return { ctx, page, kit };
}

async function cargar(page, kit, v) {
  if (await page.isVisible('.bl-logica:not([hidden])')) await kit.tocar('.bl-logica__volver');
  await kit.tocar('[data-prueba="planos"]');
  await page.setInputFiles('.bl-planos__importar input', { name: 'v.json', mimeType: 'application/json', buffer: Buffer.from(v.json) });
  await page.waitForFunction(([n, nb]) => { const g = window.__blocky.estado().grafo; return g.piezas.length === n && (g.logica?.bloques?.length ?? 0) === nb; }, [v.piezas, v.nb], { timeout: 10000 });
  await page.keyboard.press('Escape');
  await page.evaluate(() => (document.querySelector('.bl-modal').hidden = true));
  await esperar(200);
}

async function defecto1(browser, datos, et, opc) {
  console.log(`\n== Defecto 1 · ${et} ==`);
  const { ctx, page, kit } = await abrir(browser, et, opc);
  try {
    await cargar(page, kit, datos.v.brazo);
    await kit.tocar('[data-prueba="logica"]');
    await page.waitForSelector('.bl-logica:not([hidden])');
    await kit.tocar('[data-prueba="logica-texto"]');
    await page.waitForSelector('[data-prueba="texto-area"]');
    const textoBrazo = await page.inputValue('[data-prueba="texto-area"]');
    afirmar(/Tornamesa/.test(textoBrazo), 'el brazo en Texto nombra la Tornamesa');
    // Un borrador sin aplicar y con un error: una pieza que no existe.
    await page.fill('[data-prueba="texto-area"]', textoBrazo + '\ncuando tecla 7 entonces mover Pieza_que_no_existe a 10°\n');
    await esperar(400);
    await kit.tocar('.bl-logica__volver');
    await esperar(200);
    await cargar(page, kit, datos.v.aleron);
    await kit.tocar('[data-prueba="logica"]');
    await page.waitForSelector('.bl-logica:not([hidden])');
    await esperar(300);
    const modo = await page.evaluate(() => document.querySelector('.bl-logica').dataset.modo);
    await captura(page, `defecto1-tras-cargar-${et}`);
    afirmar(modo === 'botones', `tras cargar otro plano el editor abre en Botones (abrió en «${modo}»)`);
    afirmar(!(await page.isVisible('[data-prueba="texto-area"]')), 'el área de Texto no está a la vista');
    await kit.tocar('[data-prueba="logica-texto"]');
    await page.waitForSelector('[data-prueba="texto-area"]');
    const textoAleron = await page.inputValue('[data-prueba="texto-area"]');
    afirmar(!/Tornamesa|Pieza_que_no_existe/.test(textoAleron), 'el área ya no trae el borrador del brazo');
    afirmar(/Alerón|Aleron|Aleta/i.test(textoAleron), 'el área muestra la lógica del vehículo cargado');
    const errs = await page.evaluate(() => document.querySelectorAll('.bl-texto__error, [data-prueba="texto-error"]').length);
    afirmar(errs === 0, `sin errores del borrador anterior (${errs})`);
    await captura(page, `defecto1-texto-nuevo-${et}`);
  } finally {
    await ctx.close();
  }
}

/** El borde de arriba y de abajo (px de pantalla) de las piezas del vehículo en la prueba, con la cámara de manejo. */
async function bordesVehiculo(page) {
  return page.evaluate(() => {
    const esc = window.__blocky.escena;
    const cam = esc.camaraManejo;
    const alto = innerHeight;
    let arriba = Infinity;
    let abajo = -Infinity;
    let masAlta = null;
    for (const [uid, e] of esc.piezasManejo) {
      const m = e.malla;
      m.updateMatrixWorld(true);
      if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
      const b = m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld);
      for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) {
        const v = b.min.clone().set(x, y, z).project(cam);
        const py = ((1 - v.y) / 2) * alto;
        if (py < arriba) { arriba = py; masAlta = uid; }
        abajo = Math.max(abajo, py);
      }
    }
    const mon = document.querySelector('.bl-monitor');
    const r = mon && !mon.hidden ? mon.getBoundingClientRect() : null;
    return { arriba: Math.round(arriba), abajo: Math.round(abajo), masAlta, monitorAbajo: r ? Math.round(r.bottom) : null, alto };
  });
}

async function defecto2(browser, datos, et, opc) {
  console.log(`\n== Defecto 2 · ${et} ==`);
  const { ctx, page, kit } = await abrir(browser, et, opc);
  try {
    await cargar(page, kit, datos.v.brazo);
    await kit.tocar('[data-prueba="probar"]');
    await page.waitForFunction(() => window.__blocky.estado().modo === 'manejo', null, { timeout: 15000 });
    await page.waitForFunction(() => window.__blocky.estado().logica !== null, null, { timeout: 8000 });
    await esperar(800);
    await kit.tocar('[data-prueba="hud-monitor"]');
    await page.waitForSelector('.bl-monitor:not([hidden])');
    await page.tap('[data-prueba="accion-grupo-5"]');
    let peor = null;
    for (let i = 0; i < 8; i++) {
      await esperar(500);
      const b = await bordesVehiculo(page);
      if (!peor || b.arriba < peor.arriba) peor = b;
    }
    await captura(page, `defecto2-monitor-brazo-${et}`);
    console.log('  ·', JSON.stringify(peor));
    afirmar(peor.monitorAbajo !== null, 'el monitor está abierto');
    afirmar(peor.arriba >= peor.monitorAbajo, `la pieza más alta (${peor.masAlta}) empieza bajo el monitor: ${peor.arriba} px ≥ ${peor.monitorAbajo} px`);
    afirmar(peor.abajo <= peor.alto, `el vehículo no se sale por abajo: ${peor.abajo} px ≤ ${peor.alto} px`);
  } finally {
    await ctx.close();
  }
}

(async () => {
  fs.mkdirSync(CAPTURAS, { recursive: true });
  const datos = await servir();
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  let ok = true;
  try {
    const solo = process.env.SOLO;
    if (!solo || solo === '1') {
      await defecto1(browser, datos, 'A-1280x800', { viewport: { width: 1280, height: 800 } });
      await defecto1(browser, datos, 'CV-390x844', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    }
    if (!solo || solo === '2') {
      await defecto2(browser, datos, 'CV-390x844', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      await defecto2(browser, datos, 'CV-430x932', { viewport: { width: 430, height: 932 }, isMobile: true, hasTouch: true });
    }
  } catch (e) {
    ok = false;
    console.error('\n' + e.message);
  } finally {
    await browser.close();
    await datos.servidor.close();
  }
  if (errores.length) {
    ok = false;
    console.error('Errores de página:\n' + errores.join('\n'));
  }
  console.log(ok ? '\ncierre-f5: todo en verde' : '\ncierre-f5: FALLA');
  process.exit(ok ? 0 : 1);
})();
