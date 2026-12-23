// BL-T15-REPETICION (F15, D-132, `Repeticion.md` v2): la pantalla de la repetición de punta a punta en Chromium, sobre dist/.
// 1280 × 800 con teclado: chocar, Mayús + P, ↓ ↓ (¼×) en 3 pasos, ver el choque, cámaras, volver con la prueba en pausa y seguir; y desde el taller.
// 1024 × 1366 con el dedo: «Repetición» y ¼× en 2 toques, arrastrar la barra, el dedo que cruza de la barra a la escena y al revés, y abrirla en «Más».
// También: el grafo no cambia (D-11), lo grabado se suelta al cambiar el terreno y al abrir Mundo, y en 390 × 844 no se sale nada de la pantalla.
// Uso: npx vite build && node tests/e2e/repeticion.cjs   (capturas en tests/capturas/repeticion/)
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..');
const CAPTURAS = path.join(RAIZ, 'tests', 'capturas', 'repeticion');
const PUERTO = Number(process.env.PUERTO ?? 4317);
const BASE = `http://127.0.0.1:${PUERTO}/?guia=0`;
const fallas = [];
const errores = [];
function afirmar(cond, msg) {
  console.log(`  ${cond ? '✓' : '✗'} ${msg}`);
  if (!cond) fallas.push(msg);
}

const pieza = (uid, tipo, posicion, extra = {}) => ({ uid, tipo, posicion, rotacion: [0, 0, 0], enGrilla: true, ...extra });
const fija = (uid, a, pa, b, pb) => ({ uid, tipo: 'fija', a: { pieza: a, punto: pa }, b: { pieza: b, punto: pb } });
/** El carro de ejemplo con un frente de madera (lo que se suelta al chocar, como en `f13-dano.cjs`) y una pieza cámara sobre el bloque delantero. */
function carroConFrente() {
  const bloques = [['b1', 0.25, 0.5], ['b2', -0.25, 0.5], ['b3', 0.25, 0], ['b4', -0.25, 0], ['b5', 0.25, -0.5], ['b6', -0.25, -0.5]];
  const ruedas = [['r1', 'b1', 0.5, 1], ['r2', 'b2', 0.5, -1], ['r3', 'b5', -0.5, 1], ['r4', 'b6', -0.5, -1]];
  const controles = (p, acciones) => acciones.map((accion) => ({ pieza: p, accion, invertir: false }));
  return {
    nombre: 'Carro con frente',
    piezas: [
      ...bloques.map(([uid, x, z]) => pieza(uid, 'bloque', [x, 0.25, z])),
      pieza('f1', 'bloque', [0.25, 0.25, 1], { nombre: 'Frente' }),
      ...ruedas.map(([uid, , z, lado]) => pieza(uid, 'rueda', [0.625 * lado, 0.25, z], { rotacion: [0, lado > 0 ? 180 : 0, 0] })),
      pieza('m1', 'motor-electrico', [-0.25, 0.65, 0]),
      pieza('e1', 'bateria', [0.25, 0.625, 0]),
      pieza('c', 'camara', [0.25, 0.6, 0.5]),
    ],
    uniones: [
      fija('u1', 'b1', 'x-', 'b2', 'x+'), fija('u2', 'b3', 'x-', 'b4', 'x+'), fija('u3', 'b5', 'x-', 'b6', 'x+'),
      fija('u4', 'b1', 'z-', 'b3', 'z+'), fija('u5', 'b3', 'z-', 'b5', 'z+'), fija('u6', 'b2', 'z-', 'b4', 'z+'), fija('u7', 'b4', 'z-', 'b6', 'z+'),
      ...ruedas.map(([uid, bloque, , lado]) => ({ ...fija(`u-${uid}`, bloque, lado > 0 ? 'x+' : 'x-', uid, 'eje'), tipo: 'bisagra' })),
      fija('u12', 'b4', 'y+', 'm1', 'base'), fija('u13', 'b3', 'y+', 'e1', 'base'), fija('u14', 'f1', 'z-', 'b1', 'z+'), fija('u15', 'b1', 'y+', 'c', 'base'),
    ],
    cables: [{ uid: 'c1', desde: 'e1', hasta: 'm1' }],
    controles: [...controles('m1', ['acelerar']), ...ruedas.flatMap(([r]) => controles(r, ['acelerar', 'girar', 'frenar']))],
  };
}


async function abrirJuego(navegador, etiqueta, opciones) {
  const ctx = await navegador.newContext(opciones);
  const page = await ctx.newPage();
  page.on('console', (m) => m.type() === 'error' && errores.push(`${etiqueta} · consola: ${m.text()}`));
  page.on('pageerror', (e) => errores.push(`${etiqueta} · página: ${e.message}`));
  await page.goto(BASE);
  await page.waitForFunction(() => window.__blocky && window.__blocky.estado, null, { timeout: 60000 });
  await page.evaluate((g) => window.__blockyF13.cargar(g), carroConFrente());
  return page;
}
const capturar = (page, nombre) => page.screenshot({ path: path.join(CAPTURAS, `${nombre}.png`) });
const p = (page, id) => page.locator(`[data-prueba="${id}"]`);
const grafo = (page) => page.evaluate(() => JSON.stringify(window.__blocky.estado().grafo));
const enModo = (page, modo) => page.waitForFunction((m) => window.__blocky.estado().modo === m, modo, { timeout: 20000 });
/** El instante que marca la barra, en s. */
const instante = async (page) => Number(await p(page, 'repeticion-tiempo').getAttribute('aria-valuenow'));
const estado = (page) => page.locator('.bl-repeticion').getAttribute('data-estado');
const velocidad = (page) => page.locator('[data-velocidad][aria-pressed="true"]').textContent();
const camara = (page) => page.locator('[data-camara][aria-pressed="true"]').getAttribute('data-camara');
const simS = (page) => page.evaluate(() => window.__blockyF13.prueba()?.tiempoS ?? null);
/** Desde dónde mira la cámara respecto al vehículo: cambia al girarla o acercarla, no porque el vehículo avance. */
const mirada = (page) =>
  page.evaluate(() => {
    const e = window.__blocky.escena;
    return e.camaraManejo.position.clone().sub(e.piezasManejo.get('b3').grupo.position).toArray();
  });
const lejos = (a, b) => Math.hypot(...a.map((x, i) => x - b[i]));
/** El toque sintético llega como clic un poco después: se le da un respiro antes de esperar dos cuadros del juego. */
const dosCuadros = async (page) => {
  await page.waitForTimeout(100);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
};

async function chocar(page) {
  await page.waitForTimeout(1200);
  await page.evaluate(() => {
    window.__blockyDano.muro(6);
    window.__blockyDano.velocidad(22);
  });
  await page.waitForFunction(() => window.__blockyDano.cortes() > 0, null, { timeout: 15000 });
  await page.waitForTimeout(700);
}

/** Todo lo tocable de la repetición mide 44 × 44 px y cabe en la pantalla. */
async function medir(page, etiqueta) {
  const mal = await page.evaluate(() =>
    [...document.querySelectorAll('.bl-repeticion button, .bl-repeticion-tiempo')]
      .map((b) => ({ t: b.getAttribute('aria-label') || b.textContent, r: b.getBoundingClientRect() }))
      .filter(({ r }) => r.width > 0 && (r.width < 43.9 || r.height < 43.9 || r.left < -0.5 || r.right > innerWidth + 0.5 || r.top < -0.5 || r.bottom > innerHeight + 0.5))
      .map(({ t, r }) => `${t} ${Math.round(r.width)}×${Math.round(r.height)} en ${Math.round(r.left)},${Math.round(r.top)}`),
  );
  afirmar(mal.length === 0, `${etiqueta}: todo lo tocable mide 44 px o más y cabe${mal.length ? `: ${mal.join(' · ')}` : ''}`);
}

async function teclado(navegador) {
  console.log('1280 × 800, teclado:');
  const page = await abrirJuego(navegador, 'teclado', { viewport: { width: 1280, height: 800 } });
  const lienzo = page.locator('#bl-lienzo');
  await lienzo.focus();
  await page.keyboard.press('Shift+KeyP');
  afirmar((await p(page, 'repeticion-motivo').textContent()).startsWith('Prueba el vehículo primero'), 'en el taller sin probar, Mayús + P dice por qué no');
  await p(page, 'repeticion-motivo').waitFor({ state: 'visible' });
  await page.keyboard.press('KeyP');
  await enModo(page, 'manejo');
  await p(page, 'repeticion-abrir').waitFor({ state: 'visible' });
  const [boton, graficas] = [await p(page, 'repeticion-abrir').boundingBox(), await page.locator('.bl-telemetria--prueba .bl-telemetria__boton').boundingBox()];
  afirmar(boton.height >= 44 && graficas.y >= boton.y + boton.height && Math.abs(graficas.x - boton.x) < 2, `«Repetición» va encima de «Gráficas» sin pisarla (${Math.round(boton.y)} y ${Math.round(graficas.y)} px)`);
  await chocar(page);
  const antes = await grafo(page);
  await capturar(page, 'teclado-prueba');
  // Tarea L: 3 pasos.
  await page.keyboard.press('Shift+KeyP');
  await page.keyboard.press('ArrowDown');
  // En una máquina lenta la barra tarda en decir ½×: el segundo ↓ espera a leerlo.
  await page.waitForFunction(() => document.querySelector('[data-velocidad][aria-pressed="true"]')?.textContent.trim() === '½×', null, { timeout: 10000 });
  await page.keyboard.press('ArrowDown');
  await dosCuadros(page);
  afirmar((await velocidad(page)) === '¼×' && (await estado(page)) === 'marcha', 'Mayús + P, ↓, ↓: la repetición corre a ¼× (3 pasos)');
  const enSim = await simS(page);
  const t0 = await instante(page);
  await page.waitForTimeout(1200);
  const avance = (await instante(page)) - t0;
  afirmar(avance > 0.1 && avance < 0.6, `a ¼× avanza ${avance.toFixed(1)} s en 1,2 s`);
  afirmar((await simS(page)) === enSim, 'la física no avanza mientras tanto');
  const marcas = await page.locator('.bl-repeticion-marca').evaluateAll((m) => m.map((x) => x.title));
  afirmar(marcas.some((m) => m.includes('Se soltó el Frente')), `hay marcas: ${marcas.join(' · ')}`);
  await page.locator('.bl-repeticion-marca').first().click();
  await page.keyboard.press('Space');
  await dosCuadros(page);
  afirmar((await estado(page)) === 'pausa', 'Espacio la pausa, también tras tocar una marca con el ratón');
  const alTocar = await instante(page);
  await page.keyboard.press('ArrowRight');
  await dosCuadros(page);
  afirmar(Math.abs((await instante(page)) - alTocar - 0.5) < 0.11, '→ adelanta 0,5 s');
  afirmar(/^\d,\d s · Se (soltó|abolló)/.test((await p(page, 'repeticion-suceso').innerText()).trim()), `la placa dice qué pasó: «${(await p(page, 'repeticion-suceso').innerText()).trim()}»`);
  await capturar(page, 'teclado-pausa');
  await medir(page, '1280 × 800');
  // Cámaras.
  const c0 = await mirada(page);
  await page.keyboard.down('KeyD');
  await page.waitForTimeout(400);
  await page.keyboard.up('KeyD');
  await dosCuadros(page);
  const c1 = await mirada(page);
  afirmar((await camara(page)) === 'libre' && lejos(c0, c1) > 0.2, `D pasa a Libre y gira (${lejos(c0, c1).toFixed(2)} m)`);
  await page.keyboard.down('Equal');
  await page.waitForTimeout(400);
  await page.keyboard.up('Equal');
  await dosCuadros(page);
  const c2 = await mirada(page);
  afirmar(Math.hypot(...c2) < Math.hypot(...c1) - 0.2, `+ la acerca (${Math.hypot(...c1).toFixed(1)} → ${Math.hypot(...c2).toFixed(1)} m)`);
  await page.keyboard.press('KeyC');
  await page.keyboard.press('KeyC');
  await dosCuadros(page);
  afirmar(['persecucion', 'pieza'].includes(await camara(page)), 'C pasa a otra cámara');
  await page.locator('[data-camara="persecucion"]').click();
  await dosCuadros(page);
  await page.mouse.click(640, 400);
  await dosCuadros(page);
  afirmar((await camara(page)) === 'persecucion', 'un clic en la escena sin arrastrar no cambia la cámara');
  await page.mouse.move(640, 400);
  await page.mouse.down();
  await page.mouse.move(760, 420, { steps: 6 });
  await page.mouse.up();
  await dosCuadros(page);
  afirmar((await camara(page)) === 'libre', 'arrastrar la escena en Persecución pasa a Libre');
  await page.keyboard.press('Shift+Slash');
  await page.waitForTimeout(200);
  afirmar(await page.locator('.bl-ayuda').first().isVisible() && (await page.locator('.bl-ayuda').first().innerText()).includes('Un cuadro atrás'), '«?» abre la hoja con las teclas de la repetición');
  const anchoHoja = await page.locator('.bl-ayuda__hoja').evaluate((e) => ({ hoja: e.getBoundingClientRect().width, fondo: e.parentElement.getBoundingClientRect().width, toque: getComputedStyle(e).pointerEvents }));
  afirmar(anchoHoja.fondo === 1280 && anchoHoja.hoja > 500 && anchoHoja.toque !== 'none', `la hoja «?» no sale como una columna cortada (${Math.round(anchoHoja.hoja)} px)`);
  await capturar(page, 'teclado-ayuda');
  await page.keyboard.press('Escape');
  await dosCuadros(page);
  afirmar(await page.locator('.bl-repeticion-tablero').isVisible(), 'Esc cierra la hoja y no la repetición');
  await lienzo.focus();
  await page.keyboard.press('Escape');
  await dosCuadros(page);
  // La prueba en pausa.
  afirmar((await page.locator('.bl-repeticion-tablero').isHidden()) && (await p(page, 'prueba-pausa').isVisible()), 'Esc vuelve a la prueba, en pausa');
  const pausada = await simS(page);
  await page.waitForTimeout(500);
  afirmar(pausada === enSim && (await simS(page)) === enSim, 'en pausa la física sigue donde estaba');
  await capturar(page, 'teclado-prueba-en-pausa');
  await page.keyboard.press('Shift+KeyP');
  await dosCuadros(page);
  afirmar(await page.locator('.bl-repeticion-tablero').isVisible(), 'en pausa se puede volver a abrir');
  await page.keyboard.press('Escape');
  await dosCuadros(page);
  await page.keyboard.press('KeyR');
  await page.waitForTimeout(300);
  const trasR = await simS(page);
  afirmar((await p(page, 'prueba-pausa').isVisible()) && trasR - enSim < 0.05, 'R reaparece y sigue en pausa');
  await page.keyboard.press('Space');
  await page.waitForTimeout(500);
  afirmar((await p(page, 'prueba-pausa').isHidden()) && (await simS(page)) > trasR + 0.1, 'Espacio sigue la prueba');
  afirmar((await grafo(page)) === antes, 'el grafo no cambió (D-11)');
  // Desde el taller.
  await page.keyboard.press('Escape');
  await enModo(page, 'taller');
  const enTaller = await grafo(page);
  await lienzo.focus();
  await page.keyboard.press('Shift+KeyP');
  await dosCuadros(page);
  afirmar((await page.evaluate(() => document.body.dataset.repeticion)) === 'taller', 'Mayús + P la abre desde el taller');
  await page.waitForTimeout(500);
  await capturar(page, 'teclado-desde-taller');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  afirmar((await page.evaluate(() => window.__blocky.estado().modo)) === 'taller' && (await p(page, 'prueba-pausa').isHidden()), 'Esc vuelve al taller');
  afirmar((await grafo(page)) === enTaller, 'el grafo del taller es el mismo');
  await capturar(page, 'teclado-taller-despues');
  // Un enlace pegado con la repetición abierta desde el taller la cierra: se ve el vehículo que llegó, no lo grabado.
  await lienzo.focus();
  await page.keyboard.press('Shift+KeyP');
  await dosCuadros(page);
  await page.evaluate(async () => {
    const g = { ...window.__blocky.estado().grafo, nombre: 'Por enlace' };
    const s = new Blob([JSON.stringify({ formato: 'blocky.vehiculo', version: 1, grafo: g })]).stream().pipeThrough(new CompressionStream('deflate-raw'));
    const bytes = new Uint8Array(await new Response(s).arrayBuffer());
    location.hash = `plano=1.${btoa(Array.from(bytes, (x) => String.fromCharCode(x)).join('')).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`;
  });
  const llego = await page.waitForFunction(() => window.__blocky.estado().grafo.nombre.startsWith('Por enlace'), null, { timeout: 8000 }).then(() => true, () => false);
  await dosCuadros(page);
  afirmar(llego && (await page.evaluate(() => document.body.dataset.repeticion)) === undefined && !(await page.locator('.bl-repeticion-tablero').isVisible()), 'un enlace pegado cierra la repetición y abre el vehículo');
  // Abrir Mundo suelta lo grabado.
  await p(page, 'primeros-mas').click();
  await p(page, 'boton-via').first().click();
  await page.waitForTimeout(300);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  await lienzo.focus();
  await page.keyboard.press('Shift+KeyP');
  await dosCuadros(page);
  afirmar(/Ya no está: se borró al abrir (Mundo|Vía)/.test(await p(page, 'repeticion-motivo').textContent()), `tras abrir Mundo dice que ya no está: «${await p(page, 'repeticion-motivo').textContent()}»`);
  // Cambiar el terreno en la prueba empieza otra: la de antes no se ve.
  await page.keyboard.press('KeyP');
  await enModo(page, 'manejo');
  await page.waitForTimeout(1500);
  await page.keyboard.press('KeyN');
  await page.locator('.bl-hoja-clima [data-tab="terreno"], .bl-hoja-clima [role="tab"]:has-text("Terreno")').first().click();
  await page.locator('.bl-hoja-clima [data-terreno][aria-pressed="false"]').first().click();
  await page.waitForTimeout(100);
  afirmar(((await simS(page)) ?? 9) < 1 && (await p(page, 'repeticion-abrir').getAttribute('aria-disabled')) === 'true', 'al cambiar el terreno la grabación empieza de cero');
  await page.context().close();
}

/** El dedo por el protocolo de Chromium: llega como `pointerType: 'touch'`, como en el iPad. */
async function dedoPor(cdp, puntos) {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [puntos[0]] });
  for (const q of puntos.slice(1)) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [q] });
  // Se para antes de levantar: si no, Chromium lo toma por un lanzamiento y se come el clic del toque siguiente.
  await new Promise((r) => setTimeout(r, 150));
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [puntos[puntos.length - 1]] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}
const camino = (a, b, n = 8) => Array.from({ length: n + 1 }, (_, i) => ({ x: a.x + ((b.x - a.x) * i) / n, y: a.y + ((b.y - a.y) * i) / n }));

async function dedo(navegador) {
  console.log('1024 × 1366, dedo:');
  const page = await abrirJuego(navegador, 'dedo', { viewport: { width: 1024, height: 1366 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
  const cdp = await page.context().newCDPSession(page);
  await page.locator('[data-prueba="probar"] >> visible=true').first().tap();
  await enModo(page, 'manejo');
  await chocar(page);
  await capturar(page, 'dedo-prueba');
  // Tarea L: 2 toques.
  await p(page, 'repeticion-abrir').tap();
  await page.locator('[data-velocidad="0.25"]').tap();
  await dosCuadros(page);
  afirmar((await velocidad(page)) === '¼×' && (await estado(page)) === 'marcha', '«Repetición» y ¼×: el choque a ¼× en 2 toques');
  await medir(page, '1024 × 1366');
  await capturar(page, 'dedo-marcha');
  const guia = await page.locator('.bl-repeticion-guia').isVisible();
  afirmar(!guia, 'con el dedo no sale la guía de teclas');
  const r = await page.locator('.bl-repeticion-tiempo .bl-repeticion-eje').boundingBox();
  const y = r.y + 14;
  // Arrastre dentro de la barra: se detiene, sale la burbuja y al soltar sigue.
  const ida = camino({ x: r.x + 5, y }, { x: r.x + r.width * 0.12, y });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [ida[0]] });
  for (const q of ida.slice(1)) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [q] });
  await dosCuadros(page);
  afirmar((await estado(page)) === 'pausa' && (await page.locator('.bl-repeticion-burbuja').isVisible()) && Math.abs((await instante(page)) - 1.2) < 0.11, `arrastrar la barra lleva a ${await page.locator('.bl-repeticion-burbuja').textContent()} y la detiene`);
  await capturar(page, 'dedo-arrastre');
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await dosCuadros(page);
  afirmar((await estado(page)) === 'marcha', 'al soltar sigue corriendo');
  await page.locator('[data-boton="repeticionMarcha"]').tap();
  await page.locator('[data-camara="libre"]').tap();
  await dosCuadros(page);
  // De la barra a la escena: tiempo, no cámara.
  const antesM = await mirada(page);
  const camaraAntes = await page.evaluate(() => window.__blocky.escena.camaraManejo.quaternion.toArray());
  await dedoPor(cdp, camino({ x: r.x + 10, y }, { x: r.x + r.width * 0.1, y: 500 }));
  await dosCuadros(page);
  const giro = lejos(camaraAntes, await page.evaluate(() => window.__blocky.escena.camaraManejo.quaternion.toArray()));
  afirmar(giro < 1e-6 && Math.abs((await instante(page)) - 1) < 0.11, `el dedo que empieza en la barra y cruza a la escena mueve el tiempo (${await instante(page)} s) y no la cámara (${giro.toExponential(1)})`);
  // De la escena a la barra: cámara, no tiempo.
  const t1 = await instante(page);
  await dedoPor(cdp, camino({ x: 300, y: 600 }, { x: r.x + r.width * 0.8, y }));
  await dosCuadros(page);
  afirmar((await instante(page)) === t1 && lejos(antesM, await mirada(page)) > 0.2, 'el dedo que empieza en la escena y cruza a la barra gira la cámara y no el tiempo');
  await page.locator('[data-camara="pieza"]').tap();
  await dosCuadros(page);
  afirmar((await camara(page)) === 'pieza', 'tocar «Pieza» mira desde a bordo');
  await capturar(page, 'dedo-pieza');
  await dedoPor(cdp, camino({ x: 300, y: 600 }, { x: 420, y: 620 }));
  await dosCuadros(page);
  afirmar((await camara(page)) === 'libre', 'arrastrar la escena en Pieza pasa a Libre');
  await p(page, 'repeticion-salir').tap();
  await dosCuadros(page);
  afirmar(await p(page, 'prueba-pausa').isVisible(), '«◀ Volver a la prueba» la deja en pausa');
  await capturar(page, 'dedo-prueba-en-pausa');
  const t2 = await simS(page);
  await p(page, 'seguir').tap();
  await page.waitForTimeout(500);
  afirmar((await simS(page)) > t2 + 0.1, '«▶ Seguir» la sigue');
  await page.locator('[data-prueba="volver"] >> visible=true').first().tap();
  await enModo(page, 'taller');
  const g = await grafo(page);
  await p(page, 'primeros-mas').tap();
  await p(page, 'mas-repeticion').waitFor({ state: 'visible' });
  const fila = await p(page, 'mas-repeticion').boundingBox();
  afirmar(fila.height >= 44 && (await p(page, 'mas-repeticion').getAttribute('aria-disabled')) === 'false', '«Más» tiene «Repetición» en su primera fila');
  await capturar(page, 'dedo-mas');
  await p(page, 'mas-repeticion').tap();
  await dosCuadros(page);
  afirmar(await page.locator('.bl-repeticion-tablero').isVisible(), 'y la abre desde el taller');
  await page.waitForTimeout(500);
  await capturar(page, 'dedo-desde-taller');
  await p(page, 'repeticion-salir').tap();
  await page.waitForTimeout(200);
  afirmar((await grafo(page)) === g, 'el grafo del taller es el mismo');
  await page.context().close();
}

/** Los otros tamaños: que nada se salga ni quede chico, con el tema oscuro. */
async function tamano(navegador, etiqueta, opciones) {
  const page = await abrirJuego(navegador, etiqueta, { ...opciones, colorScheme: 'dark' });
  await page.evaluate(() => (document.documentElement.dataset.tema = 'oscuro'));
  await page.locator('[data-prueba="probar"] >> visible=true').first().click();
  await enModo(page, 'manejo');
  await chocar(page);
  await capturar(page, `${etiqueta}-prueba`);
  await p(page, 'repeticion-abrir').click();
  await dosCuadros(page);
  await medir(page, etiqueta);
  await capturar(page, etiqueta);
  await page.context().close();
}

(async () => {
  fs.mkdirSync(CAPTURAS, { recursive: true });
  const { preview } = await import('vite');
  const servidor = await preview({ root: RAIZ, logLevel: 'error', preview: { port: PUERTO, strictPort: true, host: '127.0.0.1' } });
  const navegador = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const partes = {
    teclado: () => teclado(navegador),
    dedo: () => dedo(navegador),
    tamanos: async () => {
      console.log('Otros tamaños:');
      await tamano(navegador, '1366x1024', { viewport: { width: 1366, height: 1024 }, hasTouch: true, isMobile: true });
      await tamano(navegador, '390x844', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    },
  };
  try {
    for (const n of process.env.PARTE ? [process.env.PARTE] : Object.keys(partes)) await partes[n]();
  } catch (e) {
    fallas.push(String(e));
    console.error(e);
  } finally {
    await navegador.close();
    await servidor.close();
  }
  afirmar(errores.length === 0, `sin errores de consola${errores.length ? `: ${errores.join(' | ')}` : ''}`);
  console.log(fallas.length ? `✗ ${fallas.length} fallas` : '✓ todo pasa');
  process.exit(fallas.length ? 1 : 0);
})();
