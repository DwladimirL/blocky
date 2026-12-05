// F8 (BL-T8-EDITOR-VIA) de punta a punta en Chromium (Playwright): el modo «Vía» en el juego real.
// 1280 × 800 con teclado y ratón: arma el óvalo del contrato tramo a tramo (F, Intro, R), un tramo suelto sale marcado con su cifra, quitar y deshacer,
// guardar, recargar y ver la misma vía, y «Probar en la vía». 390 × 844 con toque: el mismo óvalo con toques en el suelo y en la hoja.
// Después, los estados de `ModoVia.md` en los siete tamaños, con medidas (escena libre, zonas de toque, desborde, paneles que se cruzan). Capturas en tests/capturas/via/.
// Uso: npm run via   (levanta Vite en desarrollo)
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..');
const CAPTURAS = path.join(RAIZ, 'tests', 'capturas', 'via');
const PUERTO = 4211;
const BASE = `http://localhost:${PUERTO}/`;
const fallas = [];
const errores = [];
const medidas = [];
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

function afirmar(cond, msg) {
  if (!cond) {
    fallas.push(msg);
    console.log('  ✗ ' + msg);
  } else console.log('  ✓ ' + msg);
}

let contrato = null;
async function servir() {
  const { createServer } = await import('vite');
  const servidor = await createServer({ root: RAIZ, logLevel: 'error', server: { port: PUERTO, strictPort: true, host: '127.0.0.1' } });
  await servidor.listen();
  const ej = await servidor.ssrLoadModule('/src/contratos/ejemplos/rieles.ts');
  contrato = { ovalo: ej.OVALO_EJEMPLO };
  return servidor;
}

const estadoVia = (page) => page.evaluate(() => window.__blocky.estado().via);
const foto = (page, nombre) => page.screenshot({ path: path.join(CAPTURAS, `${nombre}.png`) });
const poses = (v) => v.tramos.map((t) => ({ forma: t.forma, p: t.posicion.map((x) => Math.round(x * 1000) / 1000 + 0), r: ((Math.round(t.rumboGrados) % 360) + 360) % 360 }));
const porPose = (a, b) => a.posicion[2] - b.posicion[2] || a.posicion[0] - b.posicion[0] || a.posicion[1] - b.posicion[1];
const mismasPoses = (a, b) => JSON.stringify(poses(a)) === JSON.stringify(poses(b));

async function abrir(page, consulta = '') {
  await page.goto(BASE + consulta);
  await page.waitForFunction(() => !!window.__blocky && !!window.__blocky.via, null, { timeout: 30000 });
  await page.evaluate(() => window.__blocky.via.cargada());
  await esperar(300);
}

/** Un punto del suelo del mundo en la pantalla, y si ahí está el lienzo (no un panel). */
async function enPantalla(page, p) {
  return page.evaluate((q) => {
    const s = window.__blocky.via.aPantalla(q);
    const el = document.elementFromPoint(s.x, s.y);
    return { ...s, libre: !!el && el.id === 'bl-lienzo' };
  }, p);
}

// ——— Laptop: teclado y ratón ———
async function laptop(browser) {
  console.log('— laptop 1280 × 800 · teclado y ratón —');
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errores.push(`laptop: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && errores.push(`laptop: ${m.text()}`));
  await abrir(page);
  await page.focus('#bl-lienzo');
  await page.keyboard.press('KeyV');
  await page.waitForSelector('body[data-modo="via"][data-state="vacio"]', { timeout: 5000 });
  afirmar(await page.isVisible('.bl-modo--via'), 'V abre el modo «Vía»: placa «Vía» en la barra, estado vacío (V1)');
  afirmar((await page.textContent('[data-prueba="hoja-via"]')).includes('Arma la vía de tu tren'), 'la hoja vacía dice «Arma la vía de tu tren»');
  afirmar(await page.isHidden('[data-prueba="probar"]'), 'el «Probar ▶» del taller se esconde; va «Probar en la vía»');
  await foto(page, 'laptop-v1-vacio');

  // El óvalo con el teclado: F cambia la forma, Intro coloca; los −/+ de la hoja dan el desnivel que baja.
  const tecla = async (t, n = 1) => {
    for (let i = 0; i < n; i++) {
      await page.keyboard.press(t);
      await esperar(60);
    }
  };
  await tecla('KeyF', 3); // pendiente
  await page.waitForSelector('.bl-hoja[data-tramo="pendiente"]');
  await tecla('Enter');
  await tecla('KeyF'); // recto
  await tecla('Enter');
  await tecla('KeyF'); // curva
  await page.waitForSelector('.bl-hoja[data-tramo="curva"]');
  await foto(page, 'laptop-v2-colocando-curva');
  afirmar(await page.isVisible('[data-prueba="chip-encaja"]'), 'colocando (V2): chip «Encaja ✓» junto al fantasma');
  await tecla('Enter', 2);
  await tecla('KeyF', 2); // recto
  await tecla('Enter');
  await tecla('KeyF', 2); // pendiente
  for (let i = 0; i < 3; i++) await page.click('[data-via="desnivel-menos"]');
  await tecla('Enter');
  await tecla('KeyF', 2); // curva
  await tecla('Enter', 2);
  await page.click('[data-prueba="tramo-curva"]'); // soltar la herramienta
  await esperar(200);
  let v = await estadoVia(page);
  afirmar(v.via.tramos.length === 8 && mismasPoses(v.via, contrato.ovalo), `el óvalo armado con el teclado es el del contrato (${v.via.tramos.length} tramos)`);
  afirmar(v.cerrada && v.fallos.length === 0 && (await page.$('body[data-state="cerrada"]')) !== null, 'la vía queda cerrada y sin fallos (V6)');
  afirmar((await page.textContent('[data-prueba="resumen-via"]')).includes('cerrada ✓'), 'los stats dicen «… · cerrada ✓»');
  await foto(page, 'laptop-v6-cerrada');

  // Un tramo suelto: lejos de los extremos, sale marcado con su cifra.
  await page.click('[data-prueba="tramo-recto"]');
  const lejos = await enPantalla(page, [4, 0, 3]);
  await page.mouse.move(lejos.x, lejos.y);
  await esperar(250);
  afirmar(await page.isVisible('.bl-hoja--aviso'), 'apuntar lejos de la vía: hoja con aviso (V3)');
  const chip = await page.textContent('[data-prueba="chip-no-guia"]');
  afirmar(/^No conecta · [\d,]+ m$/.test(chip.trim()), `el chip dice el motivo y la cifra: «${chip.trim()}»`);
  await foto(page, 'laptop-v3-no-conecta');
  await page.mouse.click(lejos.x, lejos.y);
  await esperar(250);
  v = await estadoVia(page);
  const suelto = v.via.tramos[v.via.tramos.length - 1];
  const falla = v.fallos.find((f) => f.tramo === suelto.id);
  afirmar(v.via.tramos.length === 9 && falla && falla.tipo === 'no-conecta' && falla.cifra && falla.cifra.unidad === 'm', 'colocado igual: queda marcado «no conecta» con su cifra en m (criterio 9)');
  await page.keyboard.press('Control+KeyZ');
  await esperar(150);
  afirmar((await estadoVia(page)).via.tramos.length === 8, 'Ctrl+Z lo quita');

  // Quitar con el ratón: el tramo bajo el cursor se marca; el clic lo quita; Ctrl+Z lo devuelve.
  await page.click('[data-prueba="via-quitar"]');
  const b = await enPantalla(page, [0, 0.5, 5]);
  await page.mouse.move(b.x, b.y);
  await esperar(250);
  afirmar((await page.textContent('[data-prueba="hoja-via-titulo"]')).includes('abierta en 2 extremos'), 'quitar (V8): «Quitar Recto · la vía queda abierta en 2 extremos»');
  await foto(page, 'laptop-v8-quitar');
  await page.mouse.click(b.x, b.y);
  await esperar(200);
  afirmar((await estadoVia(page)).via.tramos.length === 7, 'el clic lo quita');
  await page.keyboard.press('Control+KeyZ');
  await esperar(200);
  v = await estadoVia(page);
  afirmar(v.via.tramos.length === 8 && v.cerrada, 'Ctrl+Z lo devuelve y la vía vuelve a cerrarse');
  await page.keyboard.press('Control+KeyY');
  await esperar(200);
  afirmar((await estadoVia(page)).via.tramos.length === 7, 'Ctrl+Y lo vuelve a quitar: la vía queda abierta');
  await page.click('[data-prueba="via-quitar"]');

  // Un tramo suelto en la vía abierta: aviso con «Encajar»; Encajar lo lleva al extremo libre y la vía se vuelve a cerrar.
  await page.click('[data-prueba="tramo-recto"]');
  const cerca = await enPantalla(page, [3, 0, 4]);
  await page.mouse.move(cerca.x, cerca.y);
  await esperar(250);
  afirmar(await page.isVisible('.bl-hoja--aviso') && (await page.isVisible('[data-prueba="via-encajar"]')), 'vía abierta y tramo suelto: la hoja con aviso suma «Encajar» (V3)');
  afirmar((await page.textContent('[data-prueba="via-aviso"]')).includes('del extremo libre'), `la línea de aviso dice cuánto falta: «${(await page.textContent('[data-prueba="via-aviso"]')).trim()}»`);
  await foto(page, 'laptop-v3-encajar');
  await page.click('[data-prueba="via-encajar"]');
  await esperar(200);
  afirmar(await page.isVisible('[data-prueba="chip-encaja"]'), 'Encajar: el fantasma encaja en el extremo libre («Encaja ✓»)');
  await page.keyboard.press('Enter');
  await esperar(200);
  v = await estadoVia(page);
  afirmar(v.via.tramos.length === 8 && v.cerrada && mismasPoses({ tramos: [...v.via.tramos].sort(porPose) }, { tramos: [...contrato.ovalo.tramos].sort(porPose) }), 'Intro lo coloca y la vía vuelve a ser el óvalo, cerrada');
  await page.click('[data-prueba="tramo-recto"]');

  // Guardar, recargar y ver la misma vía.
  await page.evaluate(() => window.__blocky.via.guardarYa());
  await page.reload();
  await page.waitForFunction(() => !!window.__blocky && !!window.__blocky.via, null, { timeout: 30000 });
  await page.evaluate(() => window.__blocky.via.cargada());
  await esperar(300);
  v = await estadoVia(page);
  afirmar(mismasPoses({ tramos: [...v.via.tramos].sort(porPose) }, { tramos: [...contrato.ovalo.tramos].sort(porPose) }) && v.cerrada, 'recargar la página da la misma vía (guardada en su base aparte)');
  const bases = await page.evaluate(async () => (await indexedDB.databases()).map((d) => d.name));
  afirmar(bases.includes('blocky-vias'), `la vía está en su propia base IndexedDB (${bases.join(', ')})`);

  // «Probar en la vía» con un carro de ejemplo (la prueba pide un vehículo): arranca con la vía en el escenario; V vuelve al modo «Vía».
  await page.goto(BASE + '?ejemplo=capas-carro&calculo=real');
  await page.waitForFunction(() => !!window.__blocky && !!window.__blocky.via, null, { timeout: 30000 });
  await page.evaluate(() => window.__blocky.via.cargada());
  afirmar((await estadoVia(page)).via.tramos.length === 8, 'la vía guardada también está con otro vehículo en el taller');
  await page.focus('#bl-lienzo');
  await page.keyboard.press('KeyV');
  await page.waitForSelector('body[data-modo="via"]');
  await page.click('[data-prueba="via-probar"]');
  await page.waitForFunction(() => window.__blocky.estado().modo === 'manejo', null, { timeout: 10000 });
  afirmar(true, '«Probar en la vía» arranca la prueba');
  await esperar(500);
  await foto(page, 'laptop-prueba-con-via');
  afirmar(await page.isVisible('[data-prueba="hud-via"]'), 'en la prueba, el HUD tiene el botón Vía');
  await page.focus('#bl-lienzo');
  await page.keyboard.press('KeyV');
  await page.waitForFunction(() => window.__blocky.estado().modo === 'via', null, { timeout: 5000 });
  afirmar(true, 'V desde la prueba vuelve al modo «Vía»');
  await page.click('[data-prueba="via-volver"]');
  await page.waitForFunction(() => window.__blocky.estado().modo === 'taller');
  afirmar(await page.isVisible('[data-prueba="probar"]') && (await page.$('body[data-modo]')) === null, '◀ vuelve al taller con su barra de siempre');
  const tri = await page.evaluate(() => window.__blocky.via.triangulos());
  afirmar(tri > 0, `la vía sigue dibujada en el taller y en la prueba (${tri} triángulos)`);
  await ctx.close();
}

// ——— Teléfono: toque ———
async function telefono(browser) {
  console.log('— teléfono 390 × 844 · toque —');
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errores.push(`teléfono: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && errores.push(`teléfono: ${m.text()}`));
  await abrir(page);
  await page.tap('[data-prueba="boton-via"]');
  await page.waitForSelector('body[data-modo="via"][data-state="vacio"]');
  afirmar(await page.isVisible('.bl-modo--via'), 'el botón Vía abre el modo; la placa «Vía» se ve también en el teléfono');
  await foto(page, 'telefono-v1-vacio');

  const elegir = async (t) => {
    const ya = await page.evaluate(() => window.__blocky.estado().via.herramienta);
    if (ya !== t) await page.tap(`[data-prueba="tramo-${t}"]`);
  };
  let tocados = 0;
  let porGancho = 0;
  /** Toca el suelo donde está el extremo libre (o el origen con la vía vacía) y luego «Colocar» en la hoja. */
  const tocarYColocar = async () => {
    const v = await estadoVia(page);
    let objetivo = [0, 0, 0];
    if (v.via.tramos.length) {
      const ext = await page.evaluate(() => window.__blocky.via.extremosEnPantalla());
      const ultimo = v.via.tramos[v.via.tramos.length - 1].id;
      const e = ext.find((x) => x.tramo === ultimo && x.lado === 'fin') || ext[0];
      const s = await page.evaluate((q) => {
        const el = document.elementFromPoint(q.x, q.y);
        return { libre: !!el && el.id === 'bl-lienzo' };
      }, e);
      if (s.libre) {
        await page.touchscreen.tap(e.x, e.y);
        tocados++;
      } else {
        // El extremo cae bajo un panel: el toque va por el gancho de pruebas (el mismo camino que un dedo en el suelo, `ModoVia.tocar`).
        await page.evaluate((q) => window.__blocky.via.tocarSuelo(q), e.posicion);
        porGancho++;
      }
    } else {
      const s = await enPantalla(page, objetivo);
      if (s.libre) {
        await page.touchscreen.tap(s.x, s.y);
        tocados++;
      } else {
        await page.evaluate((q) => window.__blocky.via.tocarSuelo(q), objetivo);
        porGancho++;
      }
    }
    await esperar(150);
    await page.tap('[data-prueba="via-colocar"]');
    await esperar(150);
  };
  await elegir('pendiente');
  await tocarYColocar();
  await elegir('recto');
  await tocarYColocar();
  await elegir('curva');
  await foto(page, 'telefono-v2-colocando');
  await tocarYColocar();
  await tocarYColocar();
  await elegir('recto');
  await tocarYColocar();
  await elegir('pendiente');
  for (let i = 0; i < 3; i++) await page.tap('[data-via="desnivel-menos"]');
  await tocarYColocar();
  await elegir('curva');
  await tocarYColocar();
  await tocarYColocar();
  await page.tap('[data-prueba="tramo-curva"]');
  await esperar(200);
  const v = await estadoVia(page);
  afirmar(v.via.tramos.length === 8 && mismasPoses(v.via, contrato.ovalo) && v.cerrada, `el óvalo armado con toques es el del contrato y queda cerrado (${tocados} toques en el suelo, ${porGancho} por el gancho porque el extremo quedaba bajo un panel)`);
  await foto(page, 'telefono-v6-cerrada');

  // Quitar con toque: el primer toque marca, el segundo quita; deshacer lo devuelve.
  await page.tap('[data-prueba="via-quitar"]');
  await page.evaluate(() => window.__blocky.via.tocarSuelo([0, 0.5, 5]));
  await esperar(150);
  afirmar((await estadoVia(page)).via.tramos.length === 8 && (await page.isVisible('[data-prueba="via-quitar-confirmar"]')), 'con el dedo, el primer toque solo marca el tramo (V8)');
  await foto(page, 'telefono-v8-quitar');
  await page.tap('[data-prueba="via-quitar-confirmar"]');
  await esperar(150);
  afirmar((await estadoVia(page)).via.tramos.length === 7, '«Quitar» en la hoja lo quita');
  await page.tap('[data-prueba="via-deshacer"]');
  await esperar(150);
  afirmar((await estadoVia(page)).cerrada, '↶ Deshacer lo devuelve');
  await ctx.close();
}

// ——— Siete tamaños: estados y medidas ———
const TAMANOS = [
  { n: 'iphone-v', w: 390, h: 844, t: true },
  { n: 'iphone-grande-v', w: 430, h: 932, t: true },
  { n: 'iphone-h', w: 844, h: 390, t: true },
  { n: 'iphone-grande-h', w: 932, h: 430, t: true },
  { n: 'ipad-v', w: 810, h: 1080, t: true },
  { n: 'ipad-h', w: 1080, h: 810, t: true },
  { n: 'laptop', w: 1280, h: 800, t: false },
];

async function medir(page) {
  return page.evaluate(() => {
    const visibles = (sel) => [...document.querySelectorAll(sel)].filter((e) => e.offsetParent !== null || getComputedStyle(e).position === 'fixed').map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0 && r.height > 0);
    const tactil = document.body.dataset.tactil === 'si';
    const botones = [...document.querySelectorAll('.bl-paleta--via button, .bl-hoja--via button, .bl-barra button, .bl-stats--via button')].filter((e) => e.offsetParent !== null);
    const chicos = tactil ? botones.filter((b) => {
      const r = b.getBoundingClientRect();
      return r.width < 43.5 || r.height < 43.5;
    }).map((b) => `${b.dataset.prueba || b.dataset.via || b.textContent.trim()} ${Math.round(b.getBoundingClientRect().width)}×${Math.round(b.getBoundingClientRect().height)}`) : [];
    // La barra de la clase A es una franja sin fondo (la columna de cámara del taller ya vive bajo ella): cuentan sus botones y placas, no la franja.
    const nombres = ['.bl-barra > :not(.bl-separador)', '.bl-paleta--via', '.bl-hoja--via', '.bl-stats--via', '.bl-camara-taller__columna'];
    const paneles = nombres.flatMap((n) => visibles(n).map((r) => Object.assign(r, { n })));
    const cruces = [];
    for (let i = 0; i < paneles.length; i++)
      for (let j = i + 1; j < paneles.length; j++) {
        const a = paneles[i];
        const b = paneles[j];
        const x = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (x > 1 && y > 1) cruces.push(`${a.n} × ${b.n}`);
      }
    // Escena libre en vertical: lo que queda entre la barra y lo más alto de la paleta y la hoja.
    const barra = document.querySelector('.bl-barra').getBoundingClientRect();
    const abajo = visibles('.bl-paleta--via, .bl-hoja--via, .bl-stats--via').reduce((m, r) => Math.min(m, r.top), innerHeight);
    return {
      clase: document.body.dataset.clase,
      escenaLibrePct: Math.round(((abajo - barra.bottom) / innerHeight) * 1000) / 10,
      chicos,
      cruces,
      desborde: document.documentElement.scrollWidth > innerWidth + 1,
    };
  });
}

async function tamanos(browser) {
  console.log('— siete tamaños —');
  for (const t of TAMANOS) {
    const ctx = await browser.newContext({ viewport: { width: t.w, height: t.h }, deviceScaleFactor: 1, hasTouch: t.t, isMobile: t.t });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errores.push(`${t.n}: ${e.message}`));
    page.on('console', (m) => m.type() === 'error' && errores.push(`${t.n}: ${m.text()}`));
    const estados = {};
    // V1: sin vía guardada (contexto nuevo), el modo abre vacío.
    await abrir(page);
    await page.click('[data-prueba="boton-via"]');
    await page.waitForSelector('body[data-modo="via"][data-state="vacio"]');
    await esperar(300);
    await foto(page, `${t.n}-v1-vacio`);
    estados.vacio = await medir(page);
    await abrir(page, '?via=ovalo');
    await page.click('[data-prueba="boton-via"]');
    await page.waitForSelector('body[data-modo="via"][data-state="cerrada"]');
    await esperar(400);
    const tocar = (p) => page.evaluate((q) => window.__blocky.via.tocarSuelo(q), p);
    await foto(page, `${t.n}-v6-cerrada`);
    estados.cerrada = await medir(page);
    // V8: Quitar marca el recto «b»; con «Quitar» en la hoja sale y la vía queda abierta.
    await page.click('[data-prueba="via-quitar"]');
    await tocar([0, 0.5, 5]);
    await esperar(250);
    await foto(page, `${t.n}-v8-quitar`);
    estados.quitar = await medir(page);
    await page.click('[data-prueba="via-quitar-confirmar"]');
    // V2: la curva apuntada al extremo libre que dejó «b».
    await page.click('[data-prueba="tramo-curva"]');
    await tocar([0, 0.5, 4]);
    await esperar(250);
    afirmar(await page.isVisible('[data-prueba="chip-encaja"]'), `${t.n}: V2 con «Encaja ✓»`);
    await foto(page, `${t.n}-v2-colocando`);
    estados.colocando = await medir(page);
    // V3: un recto suelto dentro del óvalo: aviso con su cifra y «Encajar».
    await page.click('[data-prueba="tramo-recto"]');
    await tocar([3, 0, 4]);
    await esperar(250);
    afirmar((await page.isVisible('.bl-hoja--aviso')) && (await page.isVisible('[data-prueba="via-encajar"]')), `${t.n}: V3 con aviso y «Encajar»`);
    await foto(page, `${t.n}-v3-no-conecta`);
    estados.aviso = await medir(page);
    for (const [e, m] of Object.entries(estados)) {
      medidas.push({ tamano: t.n, estado: e, ...m });
      afirmar(!m.desborde, `${t.n} ${e}: sin desborde horizontal`);
      afirmar(m.chicos.length === 0, `${t.n} ${e}: zonas de toque ≥ 44 px${m.chicos.length ? ` (chicas: ${m.chicos.join(', ')})` : ''}`);
      afirmar(m.cruces.length === 0, `${t.n} ${e}: paneles sin cruzarse${m.cruces.length ? ` (${m.cruces.join(', ')})` : ''}`);
      if (m.clase === 'CV') afirmar(m.escenaLibrePct >= 55, `${t.n} ${e}: escena libre ${m.escenaLibrePct} % (≥ 55 %)`);
    }
    await ctx.close();
  }
}

(async () => {
  fs.mkdirSync(CAPTURAS, { recursive: true });
  const servidor = await servir();
  const browser = await chromium.launch();
  try {
    await laptop(browser);
    await telefono(browser);
    await tamanos(browser);
  } catch (e) {
    fallas.push(`se cortó: ${e.message}`);
    console.log(e);
  } finally {
    await browser.close();
    await servidor.close();
  }
  fs.writeFileSync(path.join(CAPTURAS, 'medidas.json'), JSON.stringify(medidas, null, 2));
  const propios = errores.filter((e) => !/fonts\.googleapis|ERR_|net::/.test(e));
  if (propios.length) console.log('Errores de consola:\n  ' + propios.join('\n  '));
  console.log(fallas.length || propios.length ? `\n${fallas.length} fallas, ${propios.length} errores de consola` : '\nTodo bien');
  process.exit(fallas.length || propios.length ? 1 : 0);
})();
