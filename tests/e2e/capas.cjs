// F7 · BL-T7-CAPAS: las capas de análisis de punta a punta en Chromium, en 1280 × 800 (teclado y ratón) y en 390 × 844 (toque).
// Comprueba: (1) cada capa se enciende y se apaga con su tecla (G, H, J) y con el menú «Capas» (toque o clic); (2) el túnel sube y baja con + y − (teclas y botones),
// se detiene en 0 y lo dice; (3) cada leyenda dice su unidad (%, N, km/h, W, L/h) y el aviso de aproximación; (4) apagar todo deja la escena sin objetos de capa
// ni piezas pintadas ni etiquetas (criterio 7); (5) el grafo no cambia (criterio 8); (6) en el teléfono vertical la escena conserva ≥ 55 % del alto;
// (7) en la prueba el botón y la leyenda están donde dice `Distribucion.md`; (8) al perder el foco nada queda pulsado; (9) el detalle al tocar; (10) 0 errores de consola.
// Capturas en tests/capturas/capas/. Uso: npm run capas [-- carpeta] [--solo=laptop|iphone-v]. Sale con código 1 si algo falla.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..');
const SALIDA = path.resolve(process.argv.find((a, i) => i >= 2 && !a.startsWith('--')) || path.join(RAIZ, 'tests', 'capturas', 'capas'));
const SOLO = (process.argv.find((a) => a.startsWith('--solo=')) || '').slice(7);
const PUERTO = 4262;
const BASE = `http://127.0.0.1:${PUERTO}/`;
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

const TAMANOS = [
  { id: 'laptop', w: 1280, h: 800, clase: 'A', tactil: false },
  { id: 'iphone-v', w: 390, h: 844, clase: 'CV', tactil: true },
  // BL-T7-CIERRE: el iPhone horizontal, donde la leyenda de la prueba tapaba el botón (hallazgo 1 de BL-F7-VIVO).
  { id: 'iphone-h', w: 844, h: 390, clase: 'CH', tactil: true },
];
const TECLA = { esfuerzo: 'KeyG', aire: 'KeyH', flujo: 'KeyJ' };

const fallas = [];
const comprobar = (t, ok, texto) => {
  console.log(`  ${ok ? '✓' : '✗'} ${texto}`);
  if (!ok) fallas.push(`${t.id}: ${texto}`);
};

async function abrir(browser, t, consulta) {
  const ctx = await browser.newContext({ viewport: { width: t.w, height: t.h }, isMobile: t.tactil, hasTouch: t.tactil, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => fallas.push(`${t.id}: error de página ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && fallas.push(`${t.id}: consola ${m.text()}`));
  await page.goto(BASE + consulta);
  await page.waitForFunction(() => window.__blocky && document.querySelector('.bl-capas'), null, { timeout: 120000 });
  await page.waitForFunction(() => window.__blocky.todoCargado(), null, { timeout: 90000 });
  await esperar(600);
  const tocar = async (sel) => {
    if (t.tactil) await page.tap(sel);
    else await page.click(sel);
    await esperar(350);
  };
  const tecla = async (k) => {
    await page.keyboard.press(k);
    await esperar(350);
  };
  const capas = () => page.evaluate(() => {
    const r = window.__blocky.capas();
    return { encendidas: r.encendidas, vientoKmh: r.vientoKmh, objetos: r.objetos, pintadas: r.pintadas, etiquetas: r.etiquetas };
  });
  const leyenda = () => page.evaluate(() => {
    const l = document.querySelector('.bl-leyenda');
    return l && !l.hidden ? { capa: l.dataset.capa, lugar: l.dataset.lugar, texto: l.innerText } : null;
  });
  return { ctx, page, tocar, tecla, capas, leyenda };
}

/** Enciende y apaga una capa con su tecla y con el menú; vuelve con todo apagado. */
async function alternarCadaCapa(t, s, capa) {
  await s.tecla(TECLA[capa]);
  let c = await s.capas();
  comprobar(t, c.encendidas.includes(capa), `${capa}: se enciende con la tecla ${TECLA[capa].slice(3)}`);
  const l = await s.leyenda();
  comprobar(t, l?.capa === capa, `${capa}: su leyenda a la vista (${l ? l.lugar : 'sin leyenda'})`);
  comprobar(t, (await s.page.getAttribute('.bl-capas', 'aria-pressed')) === 'true', `${capa}: el botón «Capas» marca que hay una encendida`);
  await s.tecla(TECLA[capa]);
  c = await s.capas();
  comprobar(t, !c.encendidas.includes(capa), `${capa}: se apaga con la tecla ${TECLA[capa].slice(3)}`);
  // Con el menú: tocar «Capas», tocar el interruptor de la capa, y otra vez para apagarla.
  await s.tocar('[data-prueba="capas"]');
  comprobar(t, await s.page.isVisible('.bl-capas__menu'), `${capa}: el menú «Capas» se abre ${t.tactil ? 'al tocar' : 'con un clic'}`);
  await s.tocar(`[data-prueba="capa-${capa}"]`);
  c = await s.capas();
  comprobar(t, c.encendidas.includes(capa) && (await s.page.getAttribute(`[data-prueba="capa-${capa}"]`, 'aria-checked')) === 'true', `${capa}: se enciende ${t.tactil ? 'con toque' : 'con clic'} en su interruptor`);
  await s.tocar(`[data-prueba="capa-${capa}"]`);
  c = await s.capas();
  comprobar(t, !c.encendidas.includes(capa), `${capa}: se apaga ${t.tactil ? 'con toque' : 'con clic'}`);
  await s.page.keyboard.press('Escape');
  await esperar(200);
  comprobar(t, !(await s.page.isVisible('.bl-capas__menu')), `${capa}: Esc cierra el menú`);
}

async function taller(browser, t) {
  // — El carro: esfuerzo (eje 95 %, una pieza sin dato) —
  const s = await abrir(browser, t, '?ejemplo=capas-carro');
  try {
    const grafoAntes = await s.page.evaluate(() => JSON.stringify(window.__blocky.estado().grafo));
    let c = await s.capas();
    comprobar(t, c.encendidas.length === 0 && c.objetos === 0 && c.pintadas === 0 && (await s.page.getAttribute('.bl-capas', 'aria-pressed')) === 'false', 'C1: capas apagadas, sin objetos ni piezas pintadas');
    for (const capa of ['esfuerzo', 'aire', 'flujo']) await alternarCadaCapa(t, s, capa);
    await s.tecla('KeyG');
    c = await s.capas();
    const l = await s.leyenda();
    comprobar(t, c.pintadas > 0, `ES1: piezas pintadas por tramo (${c.pintadas})`);
    comprobar(t, (await s.page.locator('.bl-capa-etiqueta', { hasText: '95 %' }).count()) === 1, 'ES1: el eje dice «95 %» sobre la escena');
    comprobar(t, (await s.page.locator('.bl-capa-etiqueta--sindato').count()) === 1, 'ES1: la pieza sin capacidad dice «— motivo»');
    comprobar(t, !!l && /%/.test(l.texto) && /sin dato/.test(l.texto), 'ES1: la leyenda dice la unidad (%) y «sin dato»');
    comprobar(t, !!l && /≈ (A|a)proximación/.test(l.texto), 'la leyenda lleva el aviso de aproximación');
    if (t.clase === 'CV') {
      const m = await s.page.evaluate(() => {
        const barra = document.querySelector('.bl-barra').getBoundingClientRect();
        const ley = document.querySelector('.bl-leyenda').getBoundingClientRect();
        const col = document.querySelector('.bl-camara-taller__columna .bl-capas');
        return { libre: (ley.top - barra.bottom) / innerHeight, enColumna: !!col };
      });
      comprobar(t, m.libre >= 0.55, `CV: la escena conserva ${(m.libre * 100).toFixed(1)} % del alto (≥ 55 %)`);
      comprobar(t, m.enColumna, 'CV: el botón es el 5.º de la columna de vista');
      comprobar(t, !(await s.page.isVisible('.bl-stats')), 'CV: la leyenda ocupa el sitio de la hoja asomada (stats ocultas)');
    }
    // Detalle al tocar la etiqueta del eje.
    await s.tocar('.bl-capa-etiqueta >> text=95 %');
    const det = await s.page.evaluate(() => {
      const d = document.querySelector('.bl-capa-detalle');
      return d && !d.hidden ? d.innerText : null;
    });
    comprobar(t, !!det && /Uso/.test(det) && /95/.test(det) && /%/.test(det), `ES4: el detalle del eje con su uso en % (${det ? det.split('\n')[0] : 'no abrió'})`);
    await s.page.screenshot({ path: path.join(SALIDA, `taller-esfuerzo-detalle-${t.id}.png`) });
    await s.tocar('.bl-capa-detalle [data-cerrar]');
    await s.page.screenshot({ path: path.join(SALIDA, `taller-esfuerzo-${t.id}.png`) });
    // Perder el foco con una tecla abajo: nada queda pulsado.
    await s.page.keyboard.down('KeyH');
    await esperar(200);
    await s.page.evaluate(() => window.dispatchEvent(new Event('blur')));
    const suelto = await s.page.evaluate(() => {
      const a = window.__blocky.entrada.leer(999999);
      return !a.botones.alternarCapaAire;
    });
    await s.page.keyboard.up('KeyH');
    comprobar(t, suelto, 'al perder el foco, la tecla H no queda pulsada');
    // Apagar todo.
    c = await s.capas();
    for (const capa of c.encendidas) await s.tecla(TECLA[capa]);
    c = await s.capas();
    comprobar(t, c.encendidas.length === 0 && c.objetos === 0 && c.pintadas === 0 && c.etiquetas === 0, `apagar todo: 0 objetos de capa, 0 piezas pintadas, 0 etiquetas (${JSON.stringify(c)})`);
    comprobar(t, (await s.page.evaluate(() => JSON.stringify(window.__blocky.estado().grafo))) === grafoAntes, 'criterio 8: ver las capas no cambió el grafo');
  } finally {
    await s.ctx.close();
  }

  // — El avión: aire y túnel —
  const a = await abrir(browser, t, '?ejemplo=capas-avion');
  try {
    await a.tecla('KeyH');
    let c = await a.capas();
    const kmh = () => a.page.getAttribute('.bl-tunel', 'data-kmh');
    comprobar(t, c.objetos > 0 && (await kmh()) === '100', `AI1/TV1: líneas, centro de presión y túnel a 100 km/h (${c.objetos} objetos)`);
    let l = await a.leyenda();
    comprobar(t, !!l && /Sustentación\s+118\s*N/.test(l.texto) && /Arrastre\s+69\s*N/.test(l.texto) && /km\/h/.test(l.texto), 'AI1: la leyenda dice Sustentación 118 N, Arrastre 69 N y km/h');
    comprobar(t, (await a.page.locator('.bl-capa-etiqueta', { hasText: 'Túnel 100 km/h' }).count()) === 1, 'TV1: ficha «Túnel 100 km/h →» en la escena');
    await a.page.screenshot({ path: path.join(SALIDA, `taller-aire-${t.id}.png`) });
    await a.tecla('Equal');
    comprobar(t, (await kmh()) === '110', 'el túnel sube con la tecla + (110 km/h)');
    await a.tocar('.bl-tunel__mas');
    comprobar(t, (await kmh()) === '120', `el túnel sube con el botón + (${t.tactil ? 'toque' : 'clic'}, 120 km/h)`);
    l = await a.leyenda();
    comprobar(t, !!l && /Sustentación\s+170\s*N/.test(l.texto), 'a 120 km/h las fuerzas crecen con v² (170 N)');
    await a.tocar('.bl-tunel__menos');
    comprobar(t, (await kmh()) === '110', 'el túnel baja con el botón −');
    await a.tecla('Minus');
    comprobar(t, (await kmh()) === '100', 'el túnel baja con la tecla − (100 km/h)');
    // Una pulsación por cuadro, como una persona: dos pulsaciones dentro del mismo cuadro cuentan una (la entrada lee bordes).
    for (let i = 0; i < 10; i++) await a.tecla('Minus');
    await esperar(400);
    c = await a.capas();
    l = await a.leyenda();
    comprobar(t, (await kmh()) === '0' && (await a.page.isDisabled('.bl-tunel__menos')), 'TV3: en 0 km/h el − queda desactivado');
    comprobar(t, !!l && /Sin viento: sube la velocidad del túnel/.test(l.texto) && /—\s*N/.test(l.texto), 'TV3: sin líneas ni centro de presión, «— N» con su motivo');
    await a.page.screenshot({ path: path.join(SALIDA, `taller-aire-sin-viento-${t.id}.png`) });
    await a.tecla('KeyH');
    c = await a.capas();
    comprobar(t, c.objetos === 0, 'apagar Aire quita sus objetos de la escena');
  } finally {
    await a.ctx.close();
  }

  // — La red: flujo, y las tres a la vez —
  const r = await abrir(browser, t, '?ejemplo=capas-red');
  try {
    await r.tecla('KeyJ');
    const l = await r.leyenda();
    comprobar(t, !!l && /W/.test(l.texto) && /L\/h/.test(l.texto) && /10\s000\s*W/.test(l.texto), 'FL1: la leyenda dice W y L/h (Batería da 10 000 W)');
    comprobar(t, (await r.page.locator('.bl-capa-etiqueta', { hasText: /5\s000\sW/ }).count()) === 2, 'FL1: «5 000 W» sobre cada cable de la batería');
    comprobar(t, (await r.page.locator('.bl-capa-etiqueta', { hasText: /12\sL\/h/ }).count()) >= 1, 'FL1: «12 L/h» sobre el cable del tanque');
    await r.page.screenshot({ path: path.join(SALIDA, `taller-flujo-${t.id}.png`) });
    await r.tecla('KeyG');
    await r.tecla('KeyH');
    comprobar(t, (await r.page.locator('.bl-leyenda [role=tablist]').count()) === 1 && (await r.page.textContent('.bl-capas__insignia')) === '3', 'C4: las tres, insignia «3» y pestañas en la leyenda');
    await r.page.screenshot({ path: path.join(SALIDA, `taller-tres-${t.id}.png`) });
    for (const k of ['KeyG', 'KeyH', 'KeyJ']) await r.tecla(k);
    const c = await r.capas();
    comprobar(t, c.objetos === 0 && c.pintadas === 0 && c.etiquetas === 0 && !(await r.page.evaluate(() => 'capas' in document.body.dataset)), 'apagar las tres deja la escena sin nada de las capas');
  } finally {
    await r.ctx.close();
  }
}

async function prueba(browser, t) {
  const s = await abrir(browser, t, '?ejemplo=capas-carro');
  try {
    await s.tocar('[data-prueba="probar"]');
    await esperar(800);
    comprobar(t, (await s.page.evaluate(() => window.__blocky.estado().modo)) === 'manejo', 'prueba: entra a manejar');
    const lugar = await s.page.evaluate(() => {
      const b = document.querySelector('.bl-capas');
      return { enHud: !!b.closest('.bl-hud'), enFila: !!b.closest('.bl-capas-fila') };
    });
    comprobar(t, lugar.enHud && (t.clase === 'CV' ? lugar.enFila : !lugar.enFila), `prueba: el botón «Capas» ${t.clase === 'CV' ? 'bajo el HUD, en la fila de la leyenda' : 'en el HUD'}`);
    if (t.tactil) {
      await s.tocar('[data-prueba="capas"]');
      await s.tocar('[data-prueba="capa-esfuerzo"]');
      await s.page.keyboard.press('Escape');
    } else await s.tecla('KeyG');
    let c = await s.capas();
    const l = await s.leyenda();
    comprobar(t, c.encendidas.includes('esfuerzo') && c.pintadas > 0, `prueba: Esfuerzo encendida ${t.tactil ? 'con toque' : 'con G'}`);
    comprobar(t, !!l && l.lugar === (t.clase === 'CV' ? 'fila' : t.clase === 'CH' ? 'lado' : 'tarjeta') && /%/.test(l.texto), `prueba: leyenda en su sitio (${l ? l.lugar : '—'}) con su unidad`);
    // Hallazgo 1 de BL-F7-VIVO: con la leyenda abierta el botón «Capas» sigue a la vista y se puede tocar (criterio 6).
    const libreBoton = await s.page.evaluate(() => {
      const b = document.querySelector('.bl-capas').getBoundingClientRect();
      const l = document.querySelector('.bl-leyenda').getBoundingClientRect();
      const encima = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
      return { tocable: !!encima?.closest('.bl-capas'), solapa: !(l.top >= b.bottom || l.bottom <= b.top || l.left >= b.right || l.right <= b.left) };
    });
    comprobar(t, libreBoton.tocable && !libreBoton.solapa, `prueba: la leyenda no tapa el botón «Capas» (${JSON.stringify(libreBoton)})`);
    if (t.tactil) {
      await s.tocar('[data-prueba="capas"]');
      comprobar(t, await s.page.isVisible('.bl-capas__menu'), 'prueba: con la leyenda abierta, el menú se abre con toque');
      await s.page.keyboard.press('Escape');
      await esperar(200);
    }
    if (t.clase === 'CV') {
      const libre = await s.page.evaluate(() => (innerHeight - document.querySelector('.bl-hud').getBoundingClientRect().bottom) / innerHeight);
      comprobar(t, libre >= 0.55, `CV prueba: la escena conserva ${(libre * 100).toFixed(1)} % del alto (≥ 55 %)`);
    }
    await s.tecla('KeyH');
    await s.page.screenshot({ path: path.join(SALIDA, `prueba-${t.id}.png`) });
    for (const k of ['KeyG', 'KeyH']) await s.tecla(k);
    c = await s.capas();
    comprobar(t, c.encendidas.length === 0 && c.objetos === 0 && c.pintadas === 0, 'prueba: apagar todo deja la escena sin nada de las capas');
    await s.tocar('[data-prueba="volver"]');
    comprobar(t, (await s.page.evaluate(() => window.__blocky.estado().modo)) === 'taller', 'vuelve al taller');
  } finally {
    await s.ctx.close();
  }
}

(async () => {
  fs.mkdirSync(SALIDA, { recursive: true });
  const { createServer } = await import('vite');
  const servidor = await createServer({ root: RAIZ, logLevel: 'error', server: { port: PUERTO, strictPort: true, host: '127.0.0.1' } });
  await servidor.listen();
  const browser = await chromium.launch();
  try {
    for (const t of TAMANOS.filter((x) => !SOLO || x.id === SOLO)) {
      console.log(`\n== ${t.id} · ${t.w} × ${t.h} · ${t.clase}${t.tactil ? ' · toque' : ''} ==`);
      try {
        await taller(browser, t);
        await prueba(browser, t);
      } catch (e) {
        comprobar(t, false, `script: ${e.message.split('\n')[0]}`);
      }
    }
  } finally {
    await browser.close();
    await servidor.close();
  }
  console.log(`\n${fallas.length ? fallas.length + ' fallas:\n' + fallas.join('\n') : 'todo en verde'}`);
  process.exit(fallas.length ? 1 : 0);
})();
