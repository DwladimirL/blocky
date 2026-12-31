// F16 · «Dibujar» en las caras (BL-T16-DIBUJAR, `DibujarEnCara.md`). La tarea N (hundir 5 cm un círculo en una cara del Bloque elegido) con ratón, con toque y solo
// con teclado: 3 pasos, tope 4. Además, en 1280 × 800: un trazo a mano (y uno que se cruza y uno que no cierra), un sello, volver a cambiar un hoyo, deshacer un
// contorno, el enlace de ida y vuelta y la prueba del vehículo. En 1024 × 1366: las cinco pestañas en una fila y el segundo dedo que devuelve la vista. Mide la vista
// previa por cuadro y el rehacer al soltar. Capturas en tests/capturas/dibujar-f16/. No corre en el CI.
// `ritmo-laptop` y `ritmo-vertical` (BL-T16-RITMO) juzgan cada gesto aparte: p90 de 8 ms o menos por cuadro, dentro de la cara, en el borde y con cinco dibujos, sin
// contar los cuadros en que solo se corre el piso (el molde). `primer-laptop` y `primer-vertical` repiten diez veces, con la página recién abierta, el único cuadro
// caro del primer jalón con cinco dibujos. Se miden con la máquina sola.
// Uso: node tests/e2e/dibujar-f16.cjs   (levanta Vite en modo dev; con DIST=<carpeta>, sirve ese build). SOLO=raton, carro, toque, teclado, laptop, vertical,
// horizontal, ritmo-laptop, ritmo-vertical, primer-laptop o primer-vertical para uno.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..');
const CAPTURAS = path.join(RAIZ, 'tests', 'capturas', 'dibujar-f16');
const PUERTO = Number(process.env.PUERTO ?? 4263);
const TOPE_N = 4;
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const fallas = [];
let corridas = 0;
function afirmar(cond, msg) {
  if (!cond) fallas.push(msg);
  console.log(`  ${cond ? '✓' : '✗'} ${msg}`);
}

async function abrir(nav, id, o, ejemplo = '') {
  console.log(`\n— ${id} —`);
  const ctx = await nav.newContext({ deviceScaleFactor: 1, ...o });
  const page = await ctx.newPage();
  await require('./en-piezas.cjs')(page); // F20: la paleta a la vista
  const cdp = await ctx.newCDPSession(page);
  const errores = [];
  page.on('pageerror', (e) => errores.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errores.push(m.text()));
  await page.addInitScript(() => {
    // `entera`: de las vistas previas, las que no salieron del molde. `alcance`: cuánto llevaba el dedo en ese sitio cuando la malla rehecha se vio.
    window.__medidas = { previa: [], rehacer: [], alcance: [], entera: [] };
    new PerformanceObserver((l) =>
      l.getEntries().forEach((e) => {
        if (!e.name.startsWith('bl:dibujar-')) return;
        window.__medidas[e.name.slice(11)].push(e.duration);
        if (e.name === 'bl:dibujar-previa' && !e.detail?.molde) window.__medidas.entera.push(e.duration);
      }),
    ).observe({ entryTypes: ['measure'] });
  });
  await page.goto(`http://127.0.0.1:${PUERTO}/${ejemplo}`);
  await page.waitForFunction(() => !!window.__blocky?.f10, null, { timeout: 90000 });
  await page.waitForFunction(() => window.__blocky.todoCargado(), null, { timeout: 90000 });
  await esperar(1000);
  if (!ejemplo) await page.evaluate(() => {
    const g = structuredClone(window.__blocky.estado().grafo);
    g.piezas = [{ uid: 'bloque', tipo: 'bloque', posicion: [0, 0.25, 0], rotacion: [0, 0, 0], enGrilla: true }];
    g.uniones = [];
    g.controles = [];
    window.__blocky.f10.abrirGrafo(g);
    window.__blocky.f10.ponerEspejo(false);
  });
  await esperar(1000);
  await page.keyboard.press('Escape');
  await esperar(300);
  const tactil = !!o.hasTouch;
  const t = {
    page,
    cdp,
    ctx,
    errores,
    tactil,
    /** Los botones de conector que se dibujan ahora en el taller. */
    botones: () => page.evaluate(() => window.__blocky.escena.estadoBotones.cuantos),
    piezas: () => page.evaluate(() => window.__blocky.estado().grafo.piezas),
    aP: (q) => page.evaluate((q) => window.__blocky.escena.aPantalla(q), q),
    foto: (n) => page.screenshot({ path: path.join(CAPTURAS, `${id}-${n}.png`) }),
    hay: (s) => page.locator(`${s} >> visible=true`).count(),
    texto: async (s) => ((await page.locator(s).count()) ? ((await page.locator(s).first().textContent()) ?? '').trim() : null),
    centro: async (s) => {
      const b = await page.locator(s).first().boundingBox();
      return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    },
    async tocar(s) {
      const l = page.locator(`${s} >> visible=true`).first();
      if (tactil) await l.tap({ timeout: 5000 });
      else await l.click({ timeout: 5000 });
      await esperar(250);
    },
    async tocarEn(q) {
      if (tactil) await page.touchscreen.tap(q.x, q.y);
      else await page.mouse.click(q.x, q.y);
      await esperar(350);
    },
    /** Arrastra por esos puntos; `antesDeSoltar` mira la pantalla con el dedo o el botón todavía puesto. */
    async arrastrar(puntos, antesDeSoltar) {
      const [a, ...resto] = puntos;
      const mover = async (q) => (tactil ? cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ ...q, id: 1 }] }) : page.mouse.move(q.x, q.y));
      if (tactil) await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...a, id: 1 }] });
      else (await page.mouse.move(a.x, a.y), await page.mouse.down());
      let de = a;
      for (const b of resto) {
        const n = resto.length > 6 ? 1 : 12;
        for (let i = 1; i <= n; i++) (await mover({ x: de.x + ((b.x - de.x) * i) / n, y: de.y + ((b.y - de.y) * i) / n }), await esperar(16));
        de = b;
      }
      await esperar(120);
      if (antesDeSoltar) await antesDeSoltar();
      if (tactil) await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      else await page.mouse.up();
      await esperar(300);
    },
  };
  // La cara de costado que más mira a la cámara: ahí se dibuja.
  t.cara = await page.evaluate(() => {
    const c = window.__blocky.escena.camaraTaller.position;
    return Math.abs(c.z) >= Math.abs(c.x) ? { eje: 2, s: Math.sign(c.z) } : { eje: 0, s: Math.sign(c.x) };
  });
  /** Un punto de esa cara: `a` a lo ancho y `b` hacia arriba, en mm desde su centro. */
  t.en = (a, b) => t.aP(t.cara.eje === 2 ? [a / 1000, 0.25 + b / 1000, 0.25 * t.cara.s] : [0.25 * t.cara.s, 0.25 + b / 1000, a / 1000]);
  return t;
}

const hondoDe = async (t, i = 0) => (await t.piezas()).find((p) => p.uid === 'bloque')?.rasgos?.lista[i]?.hondoMm;
const cerrar = async (t) => {
  afirmar(t.errores.length === 0, `sin errores de la página${t.errores.length ? ': ' + t.errores[0] : ''}`);
  await t.ctx.close();
};

/** 1 · Dibujar; 2 · arrastrar en la cara; 3 · jalar el asa hasta 50 mm. */
async function tareaN(t, extra = async () => {}) {
  await t.tocarEn(await t.en(0, 0));
  const botones = await t.botones();
  let pasos = 0;
  await t.tocar('[data-prueba="ctx-dibujar"]');
  pasos++;
  afirmar((await t.hay('.bl-dibujar[data-estado="elegir"]')) === 1, 'DC1: «Dibujar» abre y pide una cara');
  afirmar((await t.hay('.bl-ctx-caja')) === 0, 'la barra de la pieza se esconde');
  afirmar(botones > 0 && (await t.botones()) === 0, `H1: sus botones se esconden mientras se dibuja (${botones} → ${await t.botones()})`);
  await t.foto('1-elegir');
  const antes = JSON.stringify(await t.piezas());
  await t.arrastrar([await t.en(0, 0), await t.en(100, 0)], async () => {
    afirmar((await t.hay('.bl-dibujar[data-estado="dibujando"]')) === 1, 'DC2: dibujando');
    afirmar((await t.texto('.bl-medida')) === 'Ø 200 mm', `la medida se ve al dibujar (${await t.texto('.bl-medida')})`);
    await t.foto('2-dibujando');
  });
  pasos++;
  afirmar((await t.hay('.bl-dibujar[data-estado="contorno"]')) === 1, 'DC2b: al soltar queda solo el contorno');
  afirmar(JSON.stringify(await t.piezas()) === antes, 'el contorno sin hondo no cambia la pieza');
  afirmar((await t.page.inputValue('[data-prueba="dib-campo-hondo"]')) === '0', 'Hondo dice 0 mm');
  await t.foto('3-contorno');
  await extra();
  // Jalar hacia adentro por la normal: del asa, tantos px como 50 mm se ven sobre ella.
  const n = t.cara.eje === 2 ? (h) => t.aP([0, 0.25, (0.25 - h / 1000) * t.cara.s]) : (h) => t.aP([(0.25 - h / 1000) * t.cara.s, 0.25, 0]);
  const [p0, p1] = [await n(0), await n(50)];
  const asa = await t.centro('[data-asa="hondo"]');
  await t.arrastrar([asa, { x: asa.x + p1.x - p0.x, y: asa.y + p1.y - p0.y }], async () => {
    afirmar(/^Hondo \d+ mm$/.test((await t.texto('.bl-medida')) ?? ''), `DC13: la medida del hondo se ve al jalar (${await t.texto('.bl-medida')})`);
    await t.foto('4-jalando');
  });
  pasos++;
  const h = await hondoDe(t);
  afirmar(h === 50, `el círculo quedó hundido 5 cm (${h} mm)`);
  afirmar(pasos <= TOPE_N, `tarea N en ${pasos} pasos (tope ${TOPE_N})`);
  await t.foto('5-hundido');
  return pasos;
}

async function raton(nav) {
  const t = await abrir(nav, 'raton-1280x800', { viewport: { width: 1280, height: 800 } });
  const pasos = await tareaN(t);
  const { page } = t;

  // Deshacer y rehacer: un solo paso con su nombre; el contorno vuelve a esperar.
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press('Control+z');
  await esperar(400);
  afirmar((await hondoDe(t)) === undefined && (await t.hay('.bl-dibujar')) === 1, 'Deshacer quita el hondo de una vez');
  await page.keyboard.press('Control+y');
  await esperar(400);
  afirmar((await hondoDe(t)) === 50, 'Rehacer lo devuelve');

  // Volver a cambiar un hoyo: cerrar, tocarlo dos veces (elegir la pieza y abrir su dibujo), y su diámetro.
  await t.tocar('[data-prueba="dib-cerrar"]');
  afirmar((await t.botones()) > 0, 'H1: al cerrar «Dibujar» los botones vuelven');
  await t.tocarEn(await t.en(0, 0));
  // F23 (PasosPieza.md): el primer toque elige su paso, con su diámetro ya a mano en el panel; el segundo abre el dibujo.
  afirmar((await t.page.locator('.bl-pasos .bl-paso[aria-selected="true"]').count()) === 1 && (await t.page.locator('[data-prueba="paso-ancho"]').count()) === 1, 'F23: tocar un dibujo hecho elige su paso, con su diámetro en el panel');
  await t.tocarEn(await t.en(0, 0));
  afirmar((await t.hay('.bl-dibujar[data-rasgo]')) === 1, 'DC21: tocarlo otra vez lo abre con sus asas');
  await page.fill('[data-prueba="dib-campo-ancho"]', '150');
  await page.keyboard.press('Enter');
  await esperar(400);
  afirmar((await t.piezas())[0].rasgos.lista[0].forma.radioMm === 75, 'su diámetro pasa a 150 mm');
  await page.fill('[data-prueba="dib-campo-hondo"]', '900');
  await page.keyboard.press('Enter');
  await esperar(400);
  afirmar((await hondoDe(t)) === 50 && (await t.hay('.bl-dibujar [data-motivo="no-cabe"], .bl-dibujar [data-motivo="pared"]')) === 1, 'un hondo que no cabe dice por qué y deja todo como estaba');
  await t.foto('6-no-cabe');
  // Un diámetro de 0 se rechaza con su motivo.
  await page.fill('[data-prueba="dib-campo-ancho"]', '0');
  await page.keyboard.press('Enter');
  await esperar(300);
  afirmar((await t.piezas())[0].rasgos.lista[0].forma.radioMm === 75 && /0 mm no se puede: lo más cerca es 2 mm/.test((await t.texto('[data-prueba="dib-motivo"]')) ?? ''), `un diámetro de 0 dice por qué no (${await t.texto('[data-prueba="dib-motivo"]')})`);
  // Mover con su asa: el contorno de antes queda a rayas.
  const m = await t.centro('[data-asa="mover"]');
  const [q0, q1] = [await t.en(0, 0), await t.en(-125, 100)];
  await t.arrastrar([m, { x: m.x + q1.x - q0.x, y: m.y + q1.y - q0.y }], () => t.foto('7-moviendo'));
  const c = (await t.piezas())[0].rasgos.lista[0].centroMm;
  afirmar(Math.abs(c[0]) === 125 && Math.abs(c[1]) === 100, `el hoyo se movió con el asa del centro (${c})`);

  // La cara se ve chica: se ofrece mirarla de frente, y la cámara solo se mueve si se toca.
  await t.tocar('[data-accion="de-frente"]');
  await esperar(500);
  afirmar((await t.hay('[data-accion="de-frente"]')) === 0, 'DC4: «Mirarla de frente» acerca la cara y deja de ofrecerse');
  await t.foto('8-de-frente');
  // De frente también se jala: subir el dedo la saca, bajarlo la hunde.
  const asa = await t.centro('[data-asa="hondo"]');
  await t.arrastrar([asa, { x: asa.x, y: asa.y + 40 }]);
  const mas = await hondoDe(t);
  afirmar(mas > 50, `de frente, bajar el asa hunde más (${mas} mm)`);

  // A mano: una gota; después uno que se cruza y uno que no cierra.
  await t.tocar('[data-prueba="dib-forma-mano"]');
  const gota = [];
  for (let i = 0; i <= 28; i++) gota.push(await t.en(130 + 70 * Math.cos((i * 2 * Math.PI) / 28), -130 + 50 * Math.sin((i * 2 * Math.PI) / 28)));
  await t.arrastrar(gota, () => t.foto('8b-a-mano'));
  afirmar((await t.hay('.bl-dibujar[data-estado="contorno"]')) === 1, 'un trazo a mano que vuelve al inicio se cierra');
  await t.tocar('[data-prueba="dib-levantar"]');
  afirmar((await hondoDe(t, 1)) === -20, 'Levantar sin hondo pone 20 mm');
  await t.foto('9-levantado');
  await t.tocar('[data-prueba="dib-forma-mano"]');
  const ocho = [];
  for (let i = 0; i <= 36; i++) ocho.push(await t.en(-110 + 90 * Math.sin((i * 2 * Math.PI) / 36), -120 + 60 * Math.sin((i * 4 * Math.PI) / 36)));
  await t.arrastrar(ocho);
  afirmar((await t.hay('.bl-dibujar [data-motivo="cruza"]')) === 1 && (await t.hay('.bl-dibujar-marca')) === 1, 'DC11: un trazo que se cruza lo dice y marca dónde');
  await t.foto('10-cruza');
  await t.tocar('[data-prueba="dib-de-nuevo"]');
  await t.arrastrar([await t.en(-200, -60), await t.en(-120, -40), await t.en(-60, -120)]);
  afirmar((await t.hay('.bl-dibujar [data-motivo="abierto"]')) === 1, 'DC10: un trazo abierto lo dice');
  await t.foto('11-abierto');
  await t.tocar('[data-prueba="dib-dejar-linea"]');
  await t.tocar('[data-prueba="dib-hundir"]');
  afirmar((await t.piezas())[0].rasgos.lista[2]?.forma.tipo === 'trazo', '«Dejar como línea» la graba');

  // Un sello en la tapa: un toque y Hundir.
  await t.tocar('[data-prueba="dib-forma-letra"]');
  await t.tocarEn(await t.aP([0.05, 0.5, 0.05]));
  await t.tocar('[data-prueba="dib-hundir"]');
  const lista = (await t.piezas())[0].rasgos.lista;
  afirmar(lista.length === 4 && lista[3].forma.sello === 'letra', 'un sello de un toque en otra cara');
  await t.foto('12-sello');

  // Un contorno nuevo se queda en su cara al cerrar, y Deshacer lo quita sin tocar lo demás.
  await t.tocar('[data-prueba="dib-forma-circulo"]');
  await t.arrastrar([await t.en(125, 125), await t.en(175, 125)]);
  await t.tocar('[data-prueba="dib-listo"]');
  await t.foto('13-contorno-esperando');
  const antes = JSON.stringify(await t.piezas());
  await page.keyboard.press('Control+z');
  await esperar(300);
  afirmar(JSON.stringify(await t.piezas()) === antes, 'Deshacer quita primero el contorno que esperaba');

  // Las otras pestañas de Modelar, de ida y vuelta.
  await t.tocarEn(await t.en(-200, 0));
  await t.tocar('[data-prueba="ctx-dibujar"]');
  await t.tocar('.bl-dibujar [data-hoja-pestana="malla"]');
  afirmar((await t.hay('.bl-dibujar')) === 0 && (await t.hay('[data-prueba="mod-clase-cara"]')) === 1, 'de Dibujar a Malla');
  await t.tocar('[data-hoja-pestana="forma"]');
  await t.tocar('[data-hoja-pestana="dibujar"]');
  afirmar((await t.hay('.bl-dibujar')) === 1, 'y de Forma a Dibujar');
  await t.tocar('[data-prueba="dib-listo"], [data-prueba="dib-cerrar"]');

  // Boceto, en Piezas: dibuja en una cara y sale una pieza nueva.
  await t.tocar('[data-prueba="pieza-boceto"]');
  afirmar((await t.hay('.bl-dibujar[data-destino="nueva"]')) === 1, 'DC20: Boceto abre «Dibujar» para una pieza nueva');
  await t.arrastrar([await t.en(-150, 150), await t.en(-100, 150)]);
  await t.foto('14-pieza-nueva');
  await t.tocar('[data-prueba="dib-levantar"]');
  afirmar((await t.piezas()).length === 2, 'y sale otra pieza');
  await t.foto('15-pieza-nueva-hecha');

  // Lo que tardó.
  const medidas = await page.evaluate(() => window.__medidas);
  const resumen = (l) => [...l].sort((a, b) => a - b);
  for (const [k, l, tope] of [['vista previa por cuadro', resumen(medidas.previa), 8], ['rehacer al soltar, sin choque', resumen(medidas.rehacer), 100]]) {
    const mediana = l[Math.floor(l.length / 2)];
    afirmar(mediana <= tope, `${k}: mediana ${mediana?.toFixed(1)} ms, máximo ${l.at(-1)?.toFixed(1)} ms, ${l.length} medidas (tope ${tope} ms; Chromium sin GPU)`);
  }
  await cerrar(t);
  return pasos;
}

/** Lo que halló la revisión en vivo: los avisos que se borraban solos (H3), la vista previa de un gesto grande (H4), Deshacer cortado (H5) y E donde no se dibuja (H6). */
async function arreglos(nav, id, o) {
  const t = await abrir(nav, `arreglos-${id}`, o);
  const { page } = t;
  const nuevo = async (tipo = 'bloque') => {
    if (await t.hay('.bl-dibujar')) await t.tocar('[data-prueba="dib-cerrar"]');
    await page.evaluate((tipo) => {
      const g = structuredClone(window.__blocky.estado().grafo);
      g.piezas = [{ uid: `p${(window.__n = (window.__n ?? 0) + 1)}`, tipo, posicion: [0, 0.25, 0], rotacion: [0, 0, 0], enGrilla: true }];
      g.uniones = [];
      window.__blocky.f10.abrirGrafo(g);
    }, tipo);
    await esperar(600);
    await page.keyboard.press('Escape');
    // Sin GPU, el primer cuadro tras abrir puede tardar y el toque cuenta como uno largo: se repite.
    for (let i = 0; i < 3 && !(await t.hay('.bl-ctx-caja')); i++) await t.tocarEn(await t.en(0, 0));
  };
  const listo = () => page.waitForFunction(() => document.querySelector('.bl-dibujar').dataset.choque === 'listo', null, { timeout: 20000 });
  const hacia = (h) => t.aP(t.cara.eje === 2 ? [0, 0.25, (0.25 - h / 1000) * t.cara.s] : [(0.25 - h / 1000) * t.cara.s, 0.25, 0]);
  /** Jala el asa del hondo tantos mm, en muchos pasos: como un dedo que no para. */
  const jalarHondo = async (mm, pasos = 30) => {
    const asa = await t.centro('[data-asa="hondo"]');
    const [p0, p1] = [await hacia(0), await hacia(mm)];
    await t.arrastrar(Array.from({ length: pasos + 1 }, (_, i) => ({ x: asa.x + ((p1.x - p0.x) * i) / pasos, y: asa.y + ((p1.y - p0.y) * i) / pasos })));
  };
  // H3: la pared, con Atravesar; se espera a que termine el choque y un poco más.
  await nuevo();
  await t.tocar('[data-prueba="ctx-dibujar"]');
  await t.arrastrar([await t.en(0, 0), await t.en(100, 0)]);
  await jalarHondo(700);
  await listo();
  await esperar(1200);
  afirmar((await t.hay('[data-prueba="dib-nota"][data-motivo="pared"]')) === 1 && (await t.hay('[data-prueba="dib-atravesar-placa"]')) === 1, 'H3: «Hasta aquí…» y Atravesar siguen cuando termina el choque');
  await t.foto('1-pared');
  await t.tocar('[data-prueba="dib-quitar-nota"]');
  afirmar((await t.hay('[data-prueba="dib-nota"]')) === 0, 'H3: la ✕ quita el aviso');
  await jalarHondo(-440);
  await listo();
  const m = await t.centro('[data-asa="mover"]');
  const [q0, q1] = [await t.en(0, 0), await t.en(200, 0)];
  await t.arrastrar([m, { x: m.x + q1.x - q0.x, y: m.y + q1.y - q0.y }]);
  await listo();
  await esperar(1200);
  afirmar((await t.hay('[data-prueba="dib-nota"][data-motivo="borde"]')) === 1, 'H3: «Se sale de la cara…» sigue cuando termina el choque');

  // H4: el gesto grande de la revisión: un círculo de 250 mm que se sale de la cara, jalado seguido.
  await nuevo();
  await t.tocar('[data-prueba="ctx-dibujar"]');
  const s = await t.en(-150, 100);
  const f = await t.en(-30, 140);
  await t.arrastrar([s, f]);
  await page.evaluate(() => (window.__medidas.previa = []));
  for (const mm of [60, 30, 80]) await jalarHondo(mm);
  const l = (await page.evaluate(() => window.__medidas.previa)).sort((a, b) => a - b);
  const mediana = l[Math.floor(l.length / 2)];
  afirmar(mediana <= 8, `H4: vista previa del gesto grande: mediana ${mediana?.toFixed(1)} ms, p90 ${l[Math.floor(l.length * 0.9)]?.toFixed(1)} ms, máximo ${l.at(-1)?.toFixed(1)} ms, ${l.length} medidas (tope 8 ms; Chromium sin GPU)`);

  // H5: esculpir encima junta los dibujos. Desde F23 (PasosPieza.md, PP7) se avisa antes, no después: los dos botones se leen enteros, seguir no cambia nada y,
  // al juntar, el pincel pinta y Deshacer devuelve los dibujos.
  const pasosDe = async () => JSON.stringify((({ pasos, rasgos }) => (pasos ?? rasgos)?.lista ?? [])((await t.piezas())[0]));
  await nuevo();
  await t.tocar('[data-prueba="ctx-dibujar"]');
  for (const x of [-100, 100]) {
    await t.tocar('[data-prueba="dib-forma-circulo"]');
    await t.arrastrar([await t.en(x, 0), await t.en(x + 60, 0)]);
    await t.tocar('[data-prueba="dib-hundir"]');
  }
  await listo();
  const antesDeJuntar = await pasosDe();
  await t.tocar('.bl-dibujar [data-hoja-pestana="pincel"]');
  await page.waitForFunction(() => document.querySelector('.bl-juntar[open]')?.checkVisibility(), null, { timeout: 5000 });
  const enteros = await page.evaluate(() =>
    [...document.querySelectorAll('.bl-juntar[open] button')].map((b) => {
      const q = b.getBoundingClientRect();
      return b.scrollWidth <= b.clientWidth + 1 && q.left >= 0 && q.top >= 0 && q.right <= innerWidth && q.bottom <= innerHeight;
    }));
  await t.foto('2-juntar');
  afirmar(enteros.length === 2 && enteros.every(Boolean), 'H5: el aviso de juntar sale antes y sus dos botones se leen enteros');
  await t.tocar('[data-prueba="juntar-no"]');
  afirmar((await pasosDe()) === antesDeJuntar && JSON.parse(antesDeJuntar).length === 2, 'H5: «Seguir con los pasos» deja los dos dibujos');
  await t.tocar('[data-hoja-pestana="pincel"]:visible');
  await t.tocar('[data-prueba="juntar-si"]');
  await esperar(500);
  await t.arrastrar([await t.en(-150, 150), await t.en(-50, 170), await t.en(60, 150)]);
  await esperar(400);
  afirmar((await pasosDe()) === '[]' && !(await t.hay('.bl-juntar[open]')), 'H5: tras juntar, el pincel pinta sin volver a preguntar');
  await page.keyboard.press('Escape');
  await esperar(400);
  await t.foto('3-juntado');
  // La junta va con el trazo: un solo Deshacer.
  await page.keyboard.press('Control+z');
  await esperar(400);
  afirmar((await pasosDe()) === antesDeJuntar, 'H5: Deshacer devuelve los dos dibujos');

  // H6: E sobre una pieza que no se moldea.
  if (!t.tactil) {
    await nuevo('motor-electrico');
    await page.keyboard.press('e');
    await esperar(300);
    const dice = await page.evaluate(() => [...document.querySelectorAll('[role="status"], [role="alert"], .bl-aviso')].filter((x) => x.checkVisibility()).map((x) => x.textContent).join(' '));
    afirmar(/no se dibuja: es una pieza que funciona/.test(dice) && (await t.hay('.bl-dibujar')) === 0, 'H6: E en un motor dice por qué no se dibuja');
    await t.foto('4-motor');
  }
  await cerrar(t);
  return 0;
}

const cuantil = (l, p) => [...l].sort((a, b) => a - b)[Math.min(l.length - 1, Math.floor(l.length * p))];
const ms = (x) => (x === undefined ? '—' : x.toFixed(1));
const TOPE_CUADRO_MS = 8;
const TOPE_ALCANCE_MS = 150;

/** La vista de las medidas de ritmo, y un punto de la cara de adelante (mm desde su centro) en la pantalla. */
async function vistaDeRitmo(t) {
  const c = 0.25;
  // En vertical, más lejos y corrida: el asa del ancho de un dibujo en el borde no queda bajo la hoja.
  await t.page.evaluate(([mira, pos]) => {
    const e = window.__blocky.escena;
    e.verVistaLibre?.();
    e.orbita.target.set(...mira);
    e.orbita.object.position.set(...pos);
    e.orbita.update();
  }, t.tactil ? [[0.15, 0.1, 0], [0.85, 0.7, 2.8]] : [[0, 0.25, 0], [0.7, 0.8, 2]]);
  await esperar(300);
  return (a, b, hondo = 0) => t.aP([a / 1000, c + b / 1000, c - hondo / 1000]);
}

const VECES_PRIMER = 10;
/** Criterio 13, el cuadro que recibe la malla y su molde: jalar por primera vez con cinco dibujos en la cara. Es un cuadro por gesto, así que se repite con la página recién abierta. */
async function primerJalon(nav, id, o) {
  const entera = [];
  for (let i = 1; i <= VECES_PRIMER; i++) {
    const t = await abrir(nav, `primer-${id} (${i} de ${VECES_PRIMER})`, o);
    const en = await vistaDeRitmo(t);
    await t.tocarEn(await en(0, 0));
    await t.tocar('[data-prueba="ctx-dibujar"]');
    for (const [u, v] of [[-160, 160], [160, 160], [-160, -160], [160, -160], [0, 0]]) {
      await t.tocar('[data-prueba="dib-forma-circulo"]');
      await t.arrastrar([await en(u, v), await en(u + (u ? 45 : 70), v)]);
      if (u) await t.tocar('[data-prueba="dib-hundir"]');
    }
    const p = await t.centro('[data-asa="hondo"]');
    const [q0, q1] = [await en(0, 0, 0), await en(0, 0, 90)];
    await t.page.evaluate(() => Object.assign(window.__medidas, { previa: [], alcance: [], entera: [] }));
    let m;
    await t.arrastrar(Array.from({ length: 25 }, (_, k) => ({ x: p.x + ((q1.x - q0.x) * k) / 24, y: p.y + ((q1.y - q0.y) * k) / 24 })), async () => (m = await t.page.evaluate(() => structuredClone(window.__medidas))));
    if (!m.entera.length || (await t.piezas())[0].rasgos?.lista.length !== 5) afirmar(false, `la vez ${i} rehízo la malla con cinco dibujos`);
    console.log(`  · cuadros con la malla rehecha: ${m.entera.map(ms).join(', ')} ms`);
    entera.push(...m.entera);
    await cerrar(t);
  }
  const p90 = cuantil(entera, 0.9);
  afirmar(entera.length >= VECES_PRIMER && p90 <= TOPE_CUADRO_MS, `primer jalón con cinco dibujos, ${id}: mediana ${ms(cuantil(entera, 0.5))}, p90 ${ms(p90)}, máximo ${ms(cuantil(entera, 1))} ms en ${entera.length} cuadros (tope ${TOPE_CUADRO_MS})`);
  return 0;
}

/** Criterio 13: cada gesto por separado, sin imán para que la medida cambie en cada cuadro, de ida y vuelta. */
async function ritmo(nav, id, o) {
  const t = await abrir(nav, `ritmo-${id}`, o);
  const { page } = t;
  const en = await vistaDeRitmo(t);
  const tabla = [];
  const alcances = [];
  let sinIman = false;
  /** Lleva un asa de `de` a `a` (mm) y vuelve casi hasta el comienzo, y juzga sus cuadros. */
  const gesto = async (nombre, asa, de, a) => {
    const p = await t.centro(`[data-asa="${asa}"]`);
    const [q0, q1] = [await en(...de), await en(...a)];
    const pasos = 24;
    const camino = Array.from({ length: pasos + 1 }, (_, i) => {
      const k = i <= pasos / 2 ? i / (pasos / 2) : 1 - ((i - pasos / 2) / (pasos / 2)) * 0.8;
      return { x: p.x + (q1.x - q0.x) * k, y: p.y + (q1.y - q0.y) * k };
    });
    await page.evaluate(() => Object.assign(window.__medidas, { previa: [], alcance: [], entera: [] }));
    let m;
    await t.arrastrar(camino, async () => (m = await page.evaluate(() => structuredClone(window.__medidas))));
    const p90 = cuantil(m.entera, 0.9);
    const alcance = cuantil(m.alcance, 0.5);
    tabla.push([nombre, m.previa.length - m.entera.length, m.entera.length, ms(cuantil(m.entera, 0.5)), ms(p90), ms(cuantil(m.entera, 1)), ms(alcance)]);
    // Jalar el hondo puede salir entero del molde: entonces no hay nada que rehacer.
    const vacio = m.entera.length === 0;
    afirmar(m.previa.length > 0 && (vacio ? asa === 'hondo' : p90 <= TOPE_CUADRO_MS), `${nombre}: p90 ${ms(p90)} ms por cuadro, máximo ${ms(cuantil(m.entera, 1))} (tope ${TOPE_CUADRO_MS}); ${m.entera.length} cuadros, y ${m.previa.length - m.entera.length} del molde`);
    alcances.push(...m.alcance);
    // Con una sola malla (la que arma el molde) no hay mediana que juzgar: sale en la tabla y cuenta en la de todos los gestos.
    if (m.alcance.length >= 5) afirmar(alcance <= TOPE_ALCANCE_MS, `${nombre}: la malla alcanza al dedo en ${ms(alcance)} ms de mediana (tope ${TOPE_ALCANCE_MS})`);
    await page.waitForFunction(() => document.querySelector('.bl-dibujar').dataset.choque === 'listo', null, { timeout: 20000 });
    await esperar(300);
  };
  const dibujar = async (forma, a, b) => {
    await t.tocar(`[data-prueba="dib-forma-${forma}"]`);
    await t.arrastrar([await en(...a), await en(...b)]);
  };
  const CENTRO = { circulo: [[0, 0], [70, 0]], rectangulo: [[-70, -50], [70, 50]] };
  for (const [lugar, otros, x] of [['dentro', [], 0], ['en el borde', [], 200], ['con cinco dibujos', [[-160, 160], [160, 160], [-160, -160], [160, -160]], 0], ['con cinco, en el borde', [[-160, 160], [160, 160], [-160, -160], [160, -160]], 220]]) {
    for (const forma of otros.length && x ? ['circulo'] : ['circulo', 'rectangulo']) {
      if (await t.hay('.bl-dibujar')) await t.tocar('[data-prueba="dib-cerrar"]');
      await page.evaluate(() => {
        const g = structuredClone(window.__blocky.estado().grafo);
        g.piezas = [{ uid: `r${(window.__n = (window.__n ?? 0) + 1)}`, tipo: 'bloque', posicion: [0, 0.25, 0], rotacion: [0, 0, 0], enGrilla: true }];
        g.uniones = [];
        window.__blocky.f10.abrirGrafo(g);
      });
      await esperar(500);
      await page.keyboard.press('Escape');
      for (let i = 0; i < 3 && !(await t.hay('.bl-ctx-caja')); i++) await t.tocarEn(await en(0, 0));
      await t.tocar('[data-prueba="ctx-dibujar"]');
      if (!sinIman) (await t.tocar('.bl-dibujar [data-prueba="hoja-mas"]'), await t.tocar('[data-prueba="dib-iman-0"]'), (sinIman = true));
      for (const [u, v] of otros) (await dibujar('circulo', [u, v], [u + 45, v]), await t.tocar('[data-prueba="dib-hundir"]'));
      const [a, b] = CENTRO[forma];
      await dibujar(forma, [a[0], a[1]], [b[0], b[1]]);
      if (x) {
        // El contorno se lleva al borde antes de darle hondo: mover un contorno solo no rehace nada.
        const p = await t.centro('[data-asa="mover"]');
        const [q0, q1] = [await en(0, 0), await en(x, 0)];
        await t.arrastrar([p, { x: p.x + q1.x - q0.x, y: p.y + q1.y - q0.y }]);
      }
      const n = `${lugar}, ${forma}`;
      if (forma === 'circulo') {
        await gesto(`${n}: jalar por primera vez`, 'hondo', [x, 0, 0], [x, 0, 90]);
        await gesto(`${n}: jalar otra vez`, 'hondo', [x, 0, 0], [x, 0, 60]);
        await gesto(`${n}: mover`, 'mover', [x, 0], [x + 40, 60]);
        await gesto(`${n}: agrandar`, 'ancho', [x, 0], [x + 25, 0]);
      } else {
        await t.tocar('[data-prueba="dib-hundir"]');
        await gesto(`${n}: girar`, 'giro', [x, 0], [x + 60, -60]);
      }
      if ((await t.piezas())[0].rasgos?.lista.length !== otros.length + 1) afirmar(false, `${n}: el dibujo quedó en la pieza`);
    }
  }
  afirmar(cuantil(alcances, 0.5) <= TOPE_ALCANCE_MS, `en todos los gestos, la malla alcanza al dedo en ${ms(cuantil(alcances, 0.5))} ms de mediana (tope ${TOPE_ALCANCE_MS}), ${alcances.length} medidas`);
  console.log(`\n  gesto | cuadros del molde | cuadros con la malla rehecha | mediana | p90 | máximo | alcanza al dedo (ms)\n${tabla.map((f) => '  ' + f.join(' | ')).join('\n')}`);
  await cerrar(t);
  return 0;
}

/** El carro de ejemplo con un dibujo en su asiento o su bloque: se guarda en Planos, se abre, se prueba y anda; volver no cambia nada. */
async function carro(nav) {
  const t = await abrir(nav, 'carro-1280x800', { viewport: { width: 1280, height: 800 } }, '?ejemplo=carro');
  const { page } = t;
  // Un punto de la pantalla donde se ve una pieza que se moldea.
  const donde = await page.evaluate(() => {
    const { grafo } = window.__blocky.estado();
    for (const p of grafo.piezas.filter((q) => ['bloque', 'cuna', 'viga'].includes(q.tipo))) {
      const c = window.__blocky.enPantalla(p.uid);
      for (let y = c.y - 100; y <= c.y + 100; y += 10) for (let x = c.x - 160; x <= c.x + 160; x += 10) if (window.__blocky.escena.raycastPiezas(x, y)?.pieza === p.uid) return { uid: p.uid, x, y };
    }
    return null;
  });
  afirmar(donde !== null, `el carro tiene una pieza donde dibujar (${donde?.uid})`);
  const { uid } = donde;
  await t.tocarEn(donde);
  await page.keyboard.press('e');
  await esperar(250);
  await page.keyboard.press('Enter');
  await esperar(250);
  await page.keyboard.type('20');
  await page.keyboard.press('Enter');
  await esperar(500);
  const pieza = async () => (await t.piezas()).find((p) => p.uid === uid);
  afirmar((await pieza()).rasgos?.lista[0]?.hondoMm === 20, 'el dibujo queda en la pieza del carro');
  await page.locator('[data-prueba="probar"] >> visible=true').first().click();
  await page.waitForFunction(() => window.__blocky.estado().modo === 'manejo', null, { timeout: 20000 });
  await page.keyboard.down('w');
  await esperar(4000);
  await page.keyboard.up('w');
  await t.foto('1-prueba');
  afirmar((await t.hay('.bl-dibujar, .bl-dibujar-placa')) === 0, 'la prueba no muestra «Dibujar»');
  const vel = await page.evaluate(() => window.__blocky.estado().telemetria?.velocidadKmh ?? null);
  afirmar(vel !== null && vel > 1, `el carro con dibujos anda (${vel === null ? 'sin dato' : vel.toFixed(1) + ' km/h'})`);
  const antes = JSON.stringify(await pieza());
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.__blocky.estado().modo === 'taller', null, { timeout: 10000 });
  afirmar(JSON.stringify((await pieza()).rasgos) === JSON.stringify(JSON.parse(antes).rasgos), 'volver al taller deja los dibujos como estaban');
  await cerrar(t);
  return 0;
}

async function toque(nav) {
  const t = await abrir(nav, 'toque-1024x1366', { viewport: { width: 1024, height: 1366 }, hasTouch: true, isMobile: true });
  const pasos = await tareaN(t, async () => {
    const ys = await t.page.$$eval('.bl-dibujar .bl-hoja__pestana', (bs) => bs.map((b) => { const r = b.getBoundingClientRect(); return { y: Math.round(r.y), alto: r.height, cabe: b.scrollWidth <= b.clientWidth + 1 }; }));
    afirmar(ys.length === 5 && new Set(ys.map((r) => r.y)).size === 1 && ys.every((r) => r.alto >= 44 && r.cabe), 'las cinco pestañas caben en una fila de 44 px');
    const h = await t.page.$eval('.bl-dibujar', (x) => ({ alto: x.clientHeight, todo: x.scrollHeight, r: x.getBoundingClientRect().toJSON() }));
    console.log(`  · hoja ${h.alto} px de alto, contenido ${h.todo} px`);
  });
  // A mano con el dedo: la lupa.
  await t.tocar('[data-prueba="dib-forma-mano"]');
  const gota = [];
  for (let i = 0; i <= 24; i++) gota.push(await t.en(150 + 60 * Math.cos((i * 2 * Math.PI) / 24), 150 + 60 * Math.sin((i * 2 * Math.PI) / 24)));
  await t.arrastrar(gota.slice(0, 18), async () => {
    afirmar((await t.hay('.bl-lupa')) === 1, 'DC9: la lupa sale con el dedo');
    await t.foto('6-lupa');
  });
  afirmar((await t.hay('[data-prueba="dib-teclas"]')) === 0, 'con el dedo no sale la línea de teclas');
  await t.tocar('[data-prueba="dib-descartar"]');
  // Un segundo dedo deja de dibujar y mueve la vista.
  const cam = () => t.page.evaluate(() => window.__blocky.escena.camaraTaller.position.toArray());
  const c0 = await cam();
  const [a, b] = [await t.en(-100, 0), await t.en(100, 0)];
  const dedos = (type, ps) => t.cdp.send('Input.dispatchTouchEvent', { type, touchPoints: ps.map((p, i) => ({ ...p, id: i + 1 })) });
  await dedos('touchStart', [a]);
  await dedos('touchMove', [{ x: a.x + 20, y: a.y }]);
  await dedos('touchStart', [{ x: a.x + 20, y: a.y }, b]);
  for (let i = 1; i <= 10; i++) (await dedos('touchMove', [{ x: a.x + 20 - i * 6, y: a.y }, { x: b.x + i * 6, y: b.y }]), await esperar(16));
  await dedos('touchEnd', []);
  await esperar(400);
  const c1 = await cam();
  afirmar(Math.hypot(...c0.map((x, i) => x - c1[i])) > 0.02, 'dos dedos mueven la vista');
  afirmar((await t.hay('.bl-dibujar[data-estado="elegir"]')) === 1, 'y lo que se empezaba a dibujar se descarta');
  await cerrar(t);
  return pasos;
}

async function teclado(nav) {
  const t = await abrir(nav, 'teclado-1280x800', { viewport: { width: 1280, height: 800 } });
  await t.tocarEn(await t.en(0, 0));
  const k = t.page.keyboard;
  let pasos = 0;
  await k.press('e');
  await esperar(300);
  pasos++;
  await k.press('Enter');
  await esperar(300);
  pasos++;
  const foco = await t.page.evaluate(() => document.activeElement?.dataset.asa ?? null);
  afirmar(foco === 'hondo', `DC7: tras Intro el foco está en el asa del hondo (${foco})`);
  afirmar(/hondo.*borra.*termina/.test((await t.texto('[data-prueba="dib-teclas"]')) ?? '') && (await t.hay('[data-prueba="dib-teclas"]')) === 1, 'DC7: la línea de teclas se ve');
  await t.foto('1-foco');
  await k.type('50');
  pasos++;
  await k.press('Enter');
  await esperar(400);
  pasos++;
  afirmar((await hondoDe(t)) === 50, `E, Intro, 50, Intro hunde 5 cm (${await hondoDe(t)} mm)`);
  afirmar(pasos <= TOPE_N, `tarea N solo con teclado en ${pasos} pasos (tope ${TOPE_N})`);
  const rasgo = async () => (await t.piezas())[0].rasgos.lista[0];
  await k.press('ArrowRight');
  await esperar(250);
  afirmar(Math.hypot(...(await rasgo()).centroMm) === 25, 'una flecha lo mueve 25 mm');
  await k.press('Shift+ArrowUp');
  await esperar(250);
  afirmar((await rasgo()).centroMm.some((x) => Math.abs(x) === 125), 'con Mayús, 125 mm');
  await k.press(']');
  await esperar(250);
  afirmar((await rasgo()).hondoMm === 60, ']: 10 mm más');
  await k.press('r');
  await esperar(250);
  afirmar((await rasgo()).giroGrados === 15, 'R: 15°');
  await k.press('i');
  await esperar(250);
  afirmar((await rasgo()).hondoMm === -60, 'I: pasa a levantar');
  await k.press('Delete');
  await esperar(300);
  afirmar(!(await t.piezas())[0].rasgos?.lista.length && (await t.hay('.bl-dibujar-borrado')) === 1, 'DC24: Supr lo borra y ofrece Deshacer');
  await t.tocar('[data-prueba="dib-deshacer"]');
  await esperar(300);
  afirmar((await rasgo())?.hondoMm === -60, 'Deshacer lo devuelve');
  await t.page.evaluate(() => document.activeElement?.blur());
  await k.press('Escape');
  await esperar(300);
  afirmar((await t.hay('.bl-dibujar')) === 0, 'Esc cierra «Dibujar»');
  await cerrar(t);
  return pasos;
}

(async () => {
  fs.mkdirSync(CAPTURAS, { recursive: true });
  const { createServer, preview } = await import('vite');
  const donde = { port: PUERTO, strictPort: true, host: '127.0.0.1' };
  const sv = process.env.DIST
    ? await preview({ root: RAIZ, logLevel: 'error', build: { outDir: path.resolve(process.env.DIST) }, preview: donde })
    : await createServer({ root: RAIZ, logLevel: 'error', server: donde }).then((x) => x.listen());
  const nav = await chromium.launch();
  const r = {};
  for (const [id, f] of Object.entries({
    raton,
    carro,
    toque,
    teclado,
    laptop: (n) => arreglos(n, '1280x800', { viewport: { width: 1280, height: 800 } }),
    vertical: (n) => arreglos(n, '1024x1366', { viewport: { width: 1024, height: 1366 }, hasTouch: true, isMobile: true }),
    horizontal: (n) => arreglos(n, '1366x1024', { viewport: { width: 1366, height: 1024 }, hasTouch: true, isMobile: true }),
    'ritmo-laptop': (n) => ritmo(n, '1280x800', { viewport: { width: 1280, height: 800 } }),
    'ritmo-vertical': (n) => ritmo(n, '1024x1366', { viewport: { width: 1024, height: 1366 }, hasTouch: true, isMobile: true }),
    'primer-laptop': (n) => primerJalon(n, '1280x800', { viewport: { width: 1280, height: 800 } }),
    'primer-vertical': (n) => primerJalon(n, '1024x1366', { viewport: { width: 1024, height: 1366 }, hasTouch: true, isMobile: true }),
  })) {
    if (process.env.SOLO && process.env.SOLO !== id) continue;
    corridas++;
    try {
      r[id] = await f(nav);
    } catch (e) {
      fallas.push(`${id} se cortó: ${e.message.split('\n')[0]}`);
      console.log(`  ✗ se cortó: ${e.stack.split('\n').slice(0, 4).join(' | ')}`);
    }
  }
  // Un SOLO mal escrito no corre nada: eso no es verde.
  if (!corridas) fallas.push(`SOLO=${process.env.SOLO} no nombra ninguna parte (mira «Uso» arriba)`);
  await nav.close();
  await sv.close();
  console.log(`\nTarea N: ${Object.entries(r).filter(([, v]) => v).map(([k, v]) => `${k} ${v}`).join(' · ')}`);
  console.log(fallas.length ? `${fallas.length} fallas` : '✓ dibujar-f16: todo en verde');
  process.exit(fallas.length ? 1 : 0);
})();
