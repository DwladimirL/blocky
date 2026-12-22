// BL-VIVO: revisión en vivo de lo que entró a develop después de main 829ccca (cámara y vistas, BL-MEC, BL-MOD) en los siete tamaños de
// Distribucion.md, modo «app» (áreas seguras con --sa-*). Estados por tamaño: T1 taller · V1 hoja de vistas · MV mover · ES esculpir · BO boceto ·
// RU rueda paramétrica · UN «Lo que armaste» (primera biela) · UP banco girando (FPS). En laptop, además, conflictos de teclas (K1–K5).
// Mide: zonas de toque < 44 px, desbordes, contraste de texto (DOM), FPS visible, errores de consola. Reusa medir() de vivo-f4.cjs.
// Uso: node tests/e2e/vivo-develop.cjs <carpeta de salida> [--solo=<id de tamaño>]
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const { abrirHoja, cerrarHoja, elegirTodo } = require('./f9-hojas.cjs');

const RAIZ = path.resolve(__dirname, '..', '..');
const SALIDA = path.resolve(process.argv[2] || path.join(RAIZ, 'tests', 'capturas', 'vivo-develop'));
const SOLO = (process.argv.find((a) => a.startsWith('--solo=')) || '').slice(7);
const PUERTO = 4241;
const BASE = `http://127.0.0.1:${PUERTO}/`;
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const errores = [];
const filas = [];

const TAMANOS = [
  { id: 'iphone-v', w: 390, h: 844, clase: 'CV', tactil: true, app: { t: 47, b: 34, l: 0, r: 0 } },
  { id: 'iphone-grande-v', w: 430, h: 932, clase: 'CV', tactil: true, app: { t: 59, b: 34, l: 0, r: 0 } },
  { id: 'iphone-h', w: 844, h: 390, clase: 'CH', tactil: true, app: { t: 0, b: 21, l: 47, r: 47 } },
  { id: 'iphone-grande-h', w: 932, h: 430, clase: 'CH', tactil: true, app: { t: 0, b: 21, l: 59, r: 59 } },
  { id: 'ipad-v', w: 810, h: 1080, clase: 'M', tactil: true, app: { t: 20, b: 0, l: 0, r: 0 } },
  { id: 'ipad-h', w: 1080, h: 810, clase: 'A', tactil: true, app: { t: 20, b: 0, l: 0, r: 0 } },
  { id: 'laptop', w: 1280, h: 800, clase: 'A', tactil: false, app: { t: 0, b: 0, l: 0, r: 0 } },
];

const f4 = fs.readFileSync(path.join(__dirname, 'vivo-f4.cjs'), 'utf8');
// medir() se copia tal cual de vivo-f4.cjs (corre dentro de la página).
const medir = new Function(`return (${f4.slice(f4.indexOf('function medir()'), f4.indexOf('\nasync function abrir'))})`)();

async function servir() {
  const { createServer } = await import('vite');
  const servidor = await createServer({ root: RAIZ, logLevel: 'error', server: { port: PUERTO, strictPort: true, host: '127.0.0.1' } });
  await servidor.listen();
  const serial = await servidor.ssrLoadModule('/src/vehiculo/serializacion.ts');
  const ejemplos = await servidor.ssrLoadModule('/src/contratos/ejemplos/index.ts');
  const c = structuredClone(ejemplos.CARRO_EJEMPLO);
  c.nombre = 'Carro';
  return { servidor, carro: { json: JSON.stringify(serial.serializarGrafo(c)), piezas: c.piezas.length } };
}

async function abrir(browser, t, consulta) {
  const ctx = await browser.newContext({ viewport: { width: t.w, height: t.h }, isMobile: t.tactil, hasTouch: t.tactil, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errores.push(`${t.id}: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && errores.push(`${t.id} consola: ${m.text()}`));
  await page.goto(BASE + (consulta || ''));
  await page.waitForFunction(() => window.__blocky, null, { timeout: 120000 });
  await page.addStyleTag({ content: `:root { --sa-t: ${t.app.t}px; --sa-b: ${t.app.b}px; --sa-l: ${t.app.l}px; --sa-r: ${t.app.r}px; }` });
  await esperar(400);
  return { ctx, page };
}

function kit(page, t) {
  const tocar = async (sel) => {
    if (t.tactil) await page.tap(sel);
    else await page.click(sel);
    await esperar(250);
  };
  const tocarEn = async (p) => {
    if (t.tactil) await page.touchscreen.tap(p.x, p.y);
    else await page.mouse.click(p.x, p.y);
    await esperar(320);
  };
  const importar = async (v) => {
    await tocar('[data-prueba="planos"]');
    await page.setInputFiles('.bl-planos__importar input', { name: 'v.json', mimeType: 'application/json', buffer: Buffer.from(v.json) });
    await page.waitForFunction((n) => window.__blocky.estado().grafo.piezas.length === n, v.piezas, { timeout: 20000 });
    await esperar(500);
    if (await page.locator('[data-prueba="modal-planos"]').isVisible()) await page.click('[data-accion="cerrar-planos"]').catch(() => {});
    await esperar(300);
  };
  /** Toca la primera pieza de `tipo` que de verdad queda bajo el dedo. */
  const tocarPieza = async (filtro) => {
    const p = await page.evaluate((f) => {
      const b = window.__blocky;
      for (const pz of b.estado().grafo.piezas.filter((x) => new RegExp(f).test(x.tipo))) {
        for (const punto of [undefined, 'y+', 'eje', 'x+', 'z+']) {
          const q = b.enPantalla(pz.uid, punto);
          const hit = q && b.escena.raycastPiezas(q.x, q.y);
          if (hit && hit.pieza === pz.uid) return q;
        }
      }
      return null;
    }, filtro);
    if (p) await tocarEn(p);
    return !!p;
  };
  return { tocar, tocarEn, importar, tocarPieza, estado: () => page.evaluate(() => window.__blocky.estado()) };
}

const visible = (page, sel) => page.locator(sel).first().isVisible().catch(() => false);

async function registrar(page, t, id, nombre, extra = {}) {
  await esperar(450);
  const m = await page.evaluate(medir);
  const clase = await page.evaluate(() => document.body.dataset.clase);
  const captura = `${id}-${t.id}.png`;
  await page.screenshot({ path: path.join(SALIDA, 'capturas', captura), clip: { x: 0, y: 0, width: t.w, height: t.h } });
  filas.push({ id, nombre, tamano: t.id, clase, claseEsperada: t.clase, captura, ...m, extra });
  console.log(`  ${id} ${t.id}: clase ${clase}${clase === t.clase ? '' : ' ✗(' + t.clase + ')'} · toques ${m.toques.length}${m.toques.length ? ' ' + m.toques.join(' ') : ''} · desbordes ${m.desbordes.length} · contraste bajo ${m.contraste.bajos.length}/${m.contraste.medidos} · fuera ${m.fueraDePantalla.length} · fps ${m.fps?.dentro ? m.fps.texto : 'NO'} ${JSON.stringify(extra)}`);
  return m;
}

async function correr(browser, s, t) {
  console.log(`\n== ${t.id} · ${t.w} × ${t.h} · ${t.clase} · ${t.tactil ? 'toque' : 'teclado y ratón'} ==`);
  // — Carro: taller, vistas, mover, esculpir, boceto, rueda —
  {
    const { ctx, page } = await abrir(browser, t, '');
    const k = kit(page, t);
    await k.importar(s.carro);
    await registrar(page, t, 'T1', 'Taller con el carro (barra, paleta, stats, botones de cámara)');
    await k.tocar('[data-prueba="vistas"]');
    await registrar(page, t, 'V1', 'Hoja de vistas abierta', { hoja: await visible(page, '[data-prueba="hoja-vistas"]') });
    await k.tocar('[data-prueba="vista-frente"]').catch(() => {});
    await esperar(300);
    const v = await page.evaluate(() => window.__blocky.escena.vistaActual);
    if (await visible(page, '[data-prueba="hoja-vistas"]')) await k.tocar('[data-prueba="vistas"]');
    await registrar(page, t, 'V2', 'Vista Frente elegida con el botón', { vista: v });
    await k.tocar('[data-prueba="vista-libre"]').catch(async () => {
      await k.tocar('[data-prueba="vistas"]');
      await k.tocar('[data-prueba="vista-libre"]');
    });
    if (await visible(page, '[data-prueba="hoja-vistas"]')) await k.tocar('[data-prueba="vistas"]');
    // F9 (taller unificado): «Mover» es el gizmo de lo elegido; Esculpir es Modelar · Puntos; Boceto es la primera pieza de la paleta;
    // Ajustar sale en la barra contextual de la pieza elegida (tests/e2e/f9-hojas.cjs).
    await elegirTodo(page, t.tactil);
    await registrar(page, t, 'MV', 'Todo el vehículo elegido (gizmo y barra contextual)', { seleccion: (await k.estado()).seleccion?.seleccion?.tipo ?? null });
    const bloque = (await k.estado()).grafo.piezas.find((p) => /^bloque/.test(p.tipo))?.uid ?? null;
    let okE = true;
    await abrirHoja(page, t.tactil, 'esculpir', bloque).catch(() => (okE = false));
    await registrar(page, t, 'ES', 'Modelar · Puntos de un bloque (puntos, sumar punto, vecinas quietas)', { elegido: okE, panel: await visible(page, '.bl-esculpir') });
    await cerrarHoja(page, t.tactil);
    await abrirHoja(page, t.tactil, 'boceto');
    // F16 (DC20): Boceto abre «Dibujar»; el plano de siempre está en «En una vista exacta».
    await k.tocar('[data-prueba="dib-vista-exacta"]').catch(() => {});
    await k.tocar('[data-prueba="boceto-vista-arriba"]').catch(() => {});
    await registrar(page, t, 'BO', 'Boceto en la vista de arriba', { vista: await page.evaluate(() => window.__blocky.escena.vistaActual) });
    await cerrarHoja(page, t.tactil);
    const okR = await k.tocarPieza('rueda');
    if (await visible(page, '[data-prueba="ctx-ajustar"]')) await k.tocar('[data-prueba="ctx-ajustar"]');
    await registrar(page, t, 'RU', 'Rueda paramétrica en «Ajustar» (radio, ancho, llanta)', { elegida: okR, llanta: await visible(page, '[data-prueba="rueda-llantaPct"]') });
    await ctx.close();
  }
  // — Primera biela: «Lo que armaste» y el banco girando —
  {
    const { ctx, page } = await abrir(browser, t, '?escenario=banco&ejemplo=primera-biela');
    const k = kit(page, t);
    await abrirHoja(page, t.tactil, 'unir', null);
    const rec = (await page.locator('[data-prueba="unir-reconocidos"]').first().innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 160);
    const mueveVisible = await page.evaluate(() => [...document.querySelectorAll('.bl-unir [data-prueba="cifra-mecanismo"] + .bl-forma__mueve')].filter((e) => getComputedStyle(e).display !== 'none').length);
    await registrar(page, t, 'UN', 'Panel «Unir» con «Lo que armaste» (primera biela)', { reconocido: rec, queLaMueveVisibles: mueveVisible });
    await k.tocar('[data-prueba="guia-biela"] summary').catch(() => {});
    await registrar(page, t, 'UG', 'Guía «Mi primera biela» abierta', { guia: await visible(page, '[data-prueba="guia-cargar"]') });
    await cerrarHoja(page, t.tactil);
    await k.tocar('[data-prueba="probar"]');
    await esperar(1000);
    if (t.tactil) await page.tap('[data-prueba="accion-grupo-1"]').catch(() => {});
    else await page.keyboard.press('Digit1');
    await esperar(5000);
    const a = await page.evaluate(() => window.__blocky.estado().telemetria?.actuadores?.find((x) => x.uid === 'm1')?.posicion ?? null);
    const fps = await page.locator('[data-prueba="fps"]').first().innerText().catch(() => '');
    await registrar(page, t, 'UP', 'Banco: la manivela gira con el grupo 1', { manivelaGrados: a == null ? null : Math.round(a), fps: fps.replace(/\s+/g, ' ') });
    await ctx.close();
  }
  if (t.tactil) return;
  // — Conflictos de teclas (laptop) —
  {
    const { ctx, page } = await abrir(browser, t, '?escenario=banco&ejemplo=primera-biela');
    const vista = () => page.evaluate(() => window.__blocky.escena.vistaActual);
    const orto = () => page.evaluate(() => window.__blocky.escena.camaraTaller.isOrthographicCamera === true);
    await page.mouse.click(t.w / 2, 120).catch(() => {});
    await page.keyboard.press('Escape');
    await page.keyboard.press('Digit1');
    await esperar(300);
    const k1 = { vista: await vista(), orto: await orto() };
    await registrar(page, t, 'K1', 'Taller: la tecla 1 pone la vista Frente', k1);
    // K2: con la vista Frente, Probar; en manejo 1 es el grupo 1 y la cámara no queda ortográfica.
    await page.click('[data-prueba="probar"]');
    await esperar(1200);
    const camAntes = await page.locator('[data-prueba="camara-activa"]').first().innerText().catch(() => '');
    await page.keyboard.press('Digit1');
    await esperar(3000);
    const pos = await page.evaluate(() => window.__blocky.estado().telemetria?.actuadores?.find((x) => x.uid === 'm1')?.posicion ?? null);
    const k2 = { modo: (await page.evaluate(() => window.__blocky.estado().modo)), manivelaGrados: pos == null ? null : Math.round(pos), vista: await vista(), camara: camAntes.replace(/\s+/g, ' ') };
    await registrar(page, t, 'K2', 'Manejo después de la vista Frente: la tecla 1 mueve el grupo 1', k2);
    // K3: 3 y 5 en manejo no cambian la vista del taller.
    await page.keyboard.press('Digit5');
    await esperar(300);
    const k3 = { vista: await vista() };
    // K4: volver al taller; la vista que había.
    await page.click('[data-prueba="volver"]');
    await esperar(800);
    const k4 = { vista: await vista(), orto: await orto(), modo: await page.evaluate(() => window.__blocky.estado().modo) };
    await registrar(page, t, 'K4', 'De vuelta en el taller (tras 1 y 5 en manejo)', { ...k3 && { vistaEnManejoTras5: k3.vista }, ...k4 });
    // K5: escribir «1» en el modo Texto de la lógica no cambia la vista.
    await page.keyboard.press('Digit0');
    await esperar(200);
    let k5 = { abierto: false };
    if (await visible(page, '[data-prueba="logica"]')) {
      await page.click('[data-prueba="logica"]');
      await esperar(300);
      await page.click('[data-prueba="logica-texto"]').catch(() => {});
      await esperar(300);
      if (await visible(page, '[data-prueba="texto-area"]')) {
        await page.click('[data-prueba="texto-area"]');
        await page.keyboard.type('123456');
        await esperar(300);
        k5 = { abierto: true, vista: await vista(), orto: await orto() };
      }
    }
    await registrar(page, t, 'K5', 'Escribir «123456» en el modo Texto de la lógica', k5);
    await page.keyboard.press('Escape');
        await ctx.close();
  }
}

(async () => {
  fs.mkdirSync(path.join(SALIDA, 'capturas'), { recursive: true });
  const s = await servir();
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const t0 = Date.now();
  try {
    for (const t of TAMANOS) {
      if (SOLO && t.id !== SOLO) continue;
      try {
        await correr(browser, s, t);
      } catch (e) {
        console.log(`  ✗ ${t.id}: ${e.message.split('\n')[0]}`);
        errores.push(`${t.id} (script): ${e.message.split('\n')[0]}`);
      }
      fs.writeFileSync(path.join(SALIDA, `resultados${SOLO ? '-' + SOLO : ''}.json`), JSON.stringify({ filas, errores }, null, 1));
    }
  } finally {
    await browser.close();
    await s.servidor.close();
  }
  console.log(`\n${filas.length} marcos · ${errores.length} errores · ${Math.round((Date.now() - t0) / 1000)} s`);
  if (errores.length) console.log(errores.slice(0, 15).join('\n'));
})();
