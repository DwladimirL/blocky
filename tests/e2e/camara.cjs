// BL-VR-4 de punta a punta en Chromium (Playwright): cámara del taller, vistas exactas, copiar/pegar y frente del vehículo, en el juego real.
// 1280 × 800 con teclado y ratón; 390 × 844 con toque (los botones en pantalla). Capturas en tests/capturas/camara/.
// Uso: node tests/e2e/camara.cjs   (levanta Vite en desarrollo)
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..');
const CAPTURAS = path.join(RAIZ, 'tests', 'capturas', 'camara');
const PUERTO = 4197;
const BASE = `http://localhost:${PUERTO}/`;
const fallas = [];
const errores = [];
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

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
  const g = camion.camionDeReferencia({ motores: 2 });
  g.nombre = 'Camión de prueba';
  return { servidor, json: JSON.stringify(serial.serializarGrafo(g)), piezas: g.piezas.length };
}

async function cargar(page, s) {
  await page.goto(BASE);
  await page.waitForFunction(() => !!window.__blocky, null, { timeout: 30000 });
  await page.evaluate(() => document.querySelector('[data-prueba="planos"]').click());
  await page.setInputFiles('.bl-planos__importar input', { name: 'camion.json', mimeType: 'application/json', buffer: Buffer.from(s.json) });
  await page.waitForFunction((k) => window.__blocky.estado().grafo.piezas.length === k, s.piezas, { timeout: 15000 });
  await esperar(700);
}

const centroOrbita = (page) => page.evaluate(() => window.__blocky.escena.centroOrbita.toArray());
const vista = (page) => page.evaluate(() => window.__blocky.escena.vistaActual);
const foto = (page, nombre) => page.screenshot({ path: path.join(CAPTURAS, `${nombre}.png`) });

async function laptop(browser, s) {
  console.log('— laptop 1280 × 800 · teclado y ratón —');
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errores.push(`laptop: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && errores.push(`laptop: ${m.text()}`));
  await cargar(page, s);
  await foto(page, 'laptop-01-taller');

  // Elegir una pieza con Forma: el centro de la órbita se corre a ella.
  await page.click('[data-prueba="herramienta-forma"]');
  const uid = await page.evaluate(() => window.__blocky.estado().grafo.piezas.find((p) => p.tipo === 'bloque' && p.posicion[0] > 0.2).uid);
  const antes = await centroOrbita(page);
  const pt = await page.evaluate((u) => window.__blocky.enPantalla(u), uid);
  // La pieza que de verdad queda bajo el clic (otra puede taparla desde este ángulo).
  const tocada = await page.evaluate((p) => window.__blocky.escena.raycastPiezas(p.x, p.y).pieza, pt);
  const pieza = await page.evaluate((u) => window.__blocky.estado().grafo.piezas.find((p) => p.uid === u).posicion, tocada);
  await page.mouse.click(pt.x, pt.y);
  await esperar(500);
  const despues = await centroOrbita(page);
  const dist = Math.hypot(despues[0] - pieza[0], despues[2] - pieza[2]);
  afirmar(Math.hypot(antes[0] - pieza[0], antes[2] - pieza[2]) > 0.2 ? dist < 0.15 : true, `al elegir ${tocada} el centro de la vista va a la pieza (a ${dist.toFixed(2)} m de su centro en planta)`);
  await foto(page, 'laptop-02-pivote-en-seleccion');

  // F: acerca a la pieza.
  const lejos = await page.evaluate(() => window.__blocky.escena.camaraTaller.position.distanceTo(window.__blocky.escena.centroOrbita));
  await page.keyboard.press('KeyF');
  await esperar(500);
  const cerca = await page.evaluate(() => window.__blocky.escena.camaraTaller.position.distanceTo(window.__blocky.escena.centroOrbita));
  afirmar(cerca < lejos, `F acerca la cámara a la pieza elegida (${lejos.toFixed(2)} → ${cerca.toFixed(2)} m)`);
  await foto(page, 'laptop-03-enfocar');

  // Vistas exactas con 1 a 6, sin pieza elegida (todo el vehículo).
  await page.keyboard.press('Escape');
  await page.click('[data-prueba="herramienta-forma"]');
  const ids = ['frente', 'atras', 'izquierda', 'derecha', 'arriba', 'abajo'];
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press(`Digit${i + 1}`);
    await esperar(250);
    const v = await vista(page);
    afirmar(v === ids[i], `tecla ${i + 1} → vista ${ids[i]} (${v})`);
    const orto = await page.evaluate(() => window.__blocky.escena.camaraTaller.isOrthographicCamera === true);
    afirmar(orto, `la vista ${ids[i]} es ortográfica`);
    await foto(page, `laptop-04-vista-${i + 1}-${ids[i]}`);
  }
  await page.keyboard.press('Digit0');
  await esperar(250);
  afirmar((await vista(page)) === null, '0 vuelve a la vista libre en perspectiva');

  // Copiar y pegar: Ctrl+C sobre la pieza bajo el cursor, Ctrl+V la deja como candidata.
  await page.click('[data-prueba="herramienta-forma"]'); // suelta Forma
  await page.keyboard.press('Home');
  await esperar(500);
  const total = await page.evaluate(() => window.__blocky.estado().grafo.piezas.length);
  const sobre = await page.evaluate((u) => window.__blocky.enPantalla(u), uid);
  await page.mouse.move(sobre.x, sobre.y);
  await page.keyboard.press('Control+KeyC');
  await esperar(100);
  const aviso = await page.evaluate(() => [...document.querySelectorAll('.bl-aviso')].map((p) => p.textContent).join(' | '));
  afirmar(/copiad/.test(aviso), `Ctrl+C avisa la copia («${aviso.slice(0, 80)}»)`);
  await page.keyboard.press('Control+KeyV');
  await esperar(100);
  // Apuntar a un punto libre de arriba de alguna pieza para engancharla.
  const libres = await page.evaluate(() => {
    const g = window.__blocky.estado().grafo;
    const r = [];
    for (const p of g.piezas) for (const id of ['y+', 'x+', 'x-', 'z+', 'z-']) {
      const e = window.__blocky.enPantalla(p.uid, id);
      if (e) r.push(e);
    }
    return r;
  });
  let pegada = false;
  for (const e of libres) {
    await page.mouse.move(e.x, e.y);
    await esperar(30);
    const c = await page.evaluate(() => window.__blocky.estado().candidata);
    if (c && c.valida) {
      await page.mouse.click(e.x, e.y);
      await esperar(150);
      pegada = true;
      break;
    }
  }
  const ahora = await page.evaluate(() => window.__blocky.estado().grafo.piezas.length);
  afirmar(pegada && ahora === total + 1, `Ctrl+V y clic pegan la copia (${total} → ${ahora} piezas)`);
  await foto(page, 'laptop-05-pegada');

  // Frente: girar con el botón de la hoja de vistas; Ctrl+Z lo deshace.
  await page.keyboard.press('Escape');
  const g0 = await page.evaluate(() => JSON.stringify(window.__blocky.estado().grafo.piezas.map((p) => p.posicion)));
  await page.click('[data-prueba="vistas"]');
  await foto(page, 'laptop-06-hoja-vistas');
  await page.click('[data-prueba="frente-izquierda"]');
  await esperar(300);
  const g1 = await page.evaluate(() => JSON.stringify(window.__blocky.estado().grafo.piezas.map((p) => p.posicion)));
  afirmar(g0 !== g1, '«Izquierda al frente» gira el vehículo');
  await foto(page, 'laptop-07-frente-girado');
  await page.keyboard.press('Control+KeyZ');
  await esperar(200);
  const g2 = await page.evaluate(() => JSON.stringify(window.__blocky.estado().grafo.piezas.map((p) => p.posicion)));
  afirmar(g2 === g0, 'Ctrl+Z deshace el giro del frente');
  await ctx.close();
}

async function telefono(browser, s) {
  console.log('— iPhone 390 × 844 · toque —');
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errores.push(`teléfono: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && errores.push(`teléfono: ${m.text()}`));
  await cargar(page, s);
  await foto(page, 'iphone-01-taller');
  const chicos = await page.evaluate(() =>
    [...document.querySelectorAll('.bl-camara-taller button')]
      .filter((b) => b.offsetParent !== null)
      .map((b) => b.getBoundingClientRect())
      .filter((r) => r.width < 44 || r.height < 44).length,
  );
  afirmar(chicos === 0, `columna de la cámara: 0 botones bajo 44 px (${chicos})`);
  await page.tap('[data-prueba="vistas"]');
  await esperar(150);
  const hoja = await page.evaluate(() => {
    const r = document.querySelector('[data-prueba="hoja-vistas"]').getBoundingClientRect();
    const chicos = [...document.querySelectorAll('[data-prueba="hoja-vistas"] button')].map((b) => b.getBoundingClientRect()).filter((x) => x.width < 44 || x.height < 44).length;
    return { derecha: r.right, chicos };
  });
  afirmar(hoja.derecha <= 390, `la hoja de vistas cabe en el ancho (borde derecho ${Math.round(hoja.derecha)} px)`);
  afirmar(hoja.chicos === 0, `hoja de vistas: 0 botones bajo 44 px (${hoja.chicos})`);
  await foto(page, 'iphone-02-hoja-vistas');
  await page.tap('[data-prueba="vista-arriba"]');
  await esperar(300);
  afirmar((await vista(page)) === 'arriba', 'tocar «Arriba» pone la vista de arriba');
  afirmar(await page.locator('[data-prueba="hoja-vistas"]').isHidden(), 'en el teléfono la hoja se cierra al elegir una vista (no tapa escena)');
  await foto(page, 'iphone-03-vista-arriba');
  await page.tap('[data-prueba="vistas"]');
  await page.tap('[data-prueba="vista-izquierda"]');
  await esperar(300);
  await foto(page, 'iphone-04-vista-izquierda');
  await page.tap('[data-prueba="ver-todo"]');
  await esperar(200);
  await page.tap('[data-prueba="vistas"]');
  await page.tap('[data-prueba="vista-libre"]');
  await esperar(300);
  afirmar((await vista(page)) === null, 'tocar «3D libre» vuelve a la perspectiva');
  // Al probar, la columna se esconde y el mundo vuelve.
  await page.tap('[data-prueba="probar"]');
  await esperar(600);
  afirmar(await page.locator('[data-prueba="camara-taller"]').isHidden(), 'al probar, los botones de la cámara del taller se esconden');
  await foto(page, 'iphone-05-probar');
  await ctx.close();
}

(async () => {
  fs.mkdirSync(CAPTURAS, { recursive: true });
  const s = await servir();
  const browser = await chromium.launch();
  try {
    await laptop(browser, s);
    await telefono(browser, s);
  } finally {
    await browser.close();
    await s.servidor.close();
  }
  afirmar(errores.length === 0, `0 errores en la consola${errores.length ? ' → ' + errores.slice(0, 4).join(' | ') : ''}`);
  console.log(fallas.length ? `\n${fallas.length} falla(s)` : '\nTodo en orden');
  process.exit(fallas.length ? 1 : 0);
})();
