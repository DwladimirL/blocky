// Esculpir una pieza de punta a punta en Chromium (Playwright): colocar un bloque, esculpirlo (mover dos puntos de control, sumar uno en una arista,
// abrir un hueco de cilindro), ver la masa subir y bajar con ▲▼, deshacer y rehacer, guardar el plano y cargarlo de nuevo.
// En laptop (1280 × 800, ratón) y en teléfono (390 × 844, toque emulado). Capturas en tests/capturas/forma/. Uso: node tests/e2e/forma.cjs
const { chromium } = require('playwright');
const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const hojasF9 = require('./f9-hojas.cjs');
const { abrirMas } = hojasF9;

const RAIZ = path.resolve(__dirname, '..', '..');
const CAPTURAS = path.join(RAIZ, 'tests', 'capturas', 'forma');
const PUERTO = 4182;
const URL_JUEGO = `http://localhost:${PUERTO}/`;
const resultados = { laptop: {}, telefono: {}, errores: [] };

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

function afirmar(cond, msg) {
  if (!cond) throw new Error('FALLA: ' + msg);
  console.log('  ✓ ' + msg);
}

function construir() {
  const r = spawnSync(process.execPath, [path.join(RAIZ, 'node_modules', 'vite', 'bin', 'vite.js'), 'build'], { cwd: RAIZ, stdio: 'pipe' });
  if (r.status !== 0) throw new Error('vite build falló:\n' + r.stdout + r.stderr);
}

async function servir() {
  const p = spawn(process.execPath, [path.join(RAIZ, 'node_modules', 'vite', 'bin', 'vite.js'), 'preview', '--port', String(PUERTO), '--strictPort'], { cwd: RAIZ, stdio: 'pipe' });
  for (let i = 0; i < 50; i++) {
    try {
      if ((await fetch(URL_JUEGO)).ok) return p;
    } catch {}
    await esperar(200);
  }
  throw new Error('vite preview no arrancó');
}

/**
 * BL-MJ-16: en el teléfono vertical (clase CV) la paleta se esconde mientras hay algo elegido (barra-contextual.css), y desde
 * BL-T11-DEUDA (ES3) la pieza recién colocada queda elegida. Antes de tocar un botón de la paleta se suelta lo elegido como lo haría el
 * jugador: con la «✕» de la placa o del panel (F20: sale una sola vez) cuando se ve. Devuelve true si ya no hace falta tocar el botón. Con la hoja «Colocar pieza» abierta en CV la placa no se ve y no hay otro control
 * táctil para soltar (defecto anotado en la entrega de BL-MJ-16): ahí se usa Esc para que el resto del recorrido siga comprobando lo suyo.
 */
let avisoSinSoltar = false;
async function paletaALaVista(page, sel) {
  const boton = page.locator(sel).first();
  const enPaleta = await boton.evaluate((el) => !!el.closest('.bl-paleta'), null, { timeout: 2000 }).catch(() => false);
  if (!enPaleta) return false;
  const enLaMano = (await boton.getAttribute('aria-pressed', { timeout: 500 }).catch(() => null)) === 'true';
  for (let i = 0; i < 4 && !(await boton.isVisible()); i++) {
    if (await page.isVisible(':is([data-prueba="ctx-soltar"], [data-prueba="panel-soltar"]):visible').catch(() => false)) await page.tap(':is([data-prueba="ctx-soltar"], [data-prueba="panel-soltar"]):visible');
    else {
      if (!avisoSinSoltar) console.log('  ⚠ defecto (teléfono vertical): con la hoja «Colocar pieza» abierta no hay control táctil para soltar lo elegido; se usa Esc');
      avisoSinSoltar = true;
      await page.focus('#bl-lienzo').catch(() => undefined);
      await page.keyboard.press('Escape');
    }
    await esperar(200);
  }
  // Esc suelta también la pieza de la mano: si se iba a tocar su botón para soltarla, ya está suelta y no se toca (se volvería a tomar).
  return enLaMano && (await boton.getAttribute('aria-pressed', { timeout: 500 }).catch(() => null)) !== 'true';
}

/** Con una pieza del catálogo en la mano y la paleta escondida (teléfono vertical), soltarla antes de abrir una hoja (BL-MJ-16). */
async function abrirHoja(page, tactil, ...resto) {
  if (tactil && (await page.locator('.bl-paleta .bl-herramienta--activa').count())) {
    await paletaALaVista(page, '.bl-paleta .bl-herramienta--activa');
    if (await page.isVisible('.bl-paleta .bl-herramienta--activa')) await page.tap('.bl-paleta .bl-herramienta--activa');
    await esperar(200);
  }
  return hojasF9.abrirHoja(page, tactil, ...resto);
}

/**
 * BL-MJ-2: al recargar con algo autoguardado sale la hoja «Seguir con lo de la última vez · Empezar de cero». En el teléfono tapa la
 * lista de Planos, así que se responde como el jugador: «Seguir» (el foco ya está ahí). Después se carga el plano, que la reemplaza igual.
 */
async function responderRecuperar(page, tactil) {
  const hoja = page.locator('[data-prueba="recuperar"]');
  try {
    await hoja.waitFor({ state: 'visible', timeout: 3000 });
  } catch {
    return;
  }
  const seguir = page.locator('[data-accion="recuperar-seguir"]');
  if (tactil) await seguir.tap();
  else await seguir.click();
  await hoja.waitFor({ state: 'hidden', timeout: 3000 });
  console.log('  ✓ hoja «Seguir con lo de la última vez» respondida con «Seguir»');
}

function crearKit(page, nombre, tactil) {
  let n = 0;
  return {
    async captura(paso) {
      n++;
      const archivo = `${nombre}-${String(n).padStart(2, '0')}-${paso}.jpg`;
      await esperar(350);
      // Chromium sin GPU (la máquina de pruebas) deja un rectángulo gris sobre el lienzo cuando la hoja con scroll cambia de alto; el vehículo sí se dibuja
      // (con un recorte parcial se ve). Sin scroll en la hoja durante la captura el lienzo sale completo.
      await page.evaluate(() => document.querySelectorAll('.bl-forma').forEach((f) => (f.style.overflowY = 'hidden')));
      await esperar(150);
      // Con `clip` (toda la ventana) Chromium sin GPU pinta el lienzo WebGL completo; sin él, a veces deja un rectángulo gris en el teléfono.
      const v = page.viewportSize();
      await page.screenshot({ path: path.join(CAPTURAS, archivo), type: 'jpeg', quality: 82, clip: { x: 0, y: 0, width: v.width, height: v.height } });
      await page.evaluate(() => document.querySelectorAll('.bl-forma').forEach((f) => (f.style.overflowY = '')));
      console.log('  📷 ' + archivo);
    },
    estado: () => page.evaluate(() => window.__blocky.estado()),
    enPantalla: (uid, punto) => page.evaluate(([u, p]) => window.__blocky.enPantalla(u, p), [uid, punto]),
    suelo: (x, z) => page.evaluate(([a, b]) => window.__blocky.escena.aPantalla([a, 0, b]), [x, z]),
    /** Dónde está en pantalla un punto de la pieza (marco local → marco del vehículo, sin giro) o el medio de dos puntos. */
    puntoPantalla: (uid, ids) =>
      page.evaluate(
        ([u, lista]) => {
          const e = window.__blocky.estado();
          const p = e.grafo.piezas.find((x) => x.uid === u);
          const base = (id) => {
            const i = Number(id.slice(1));
            return [(i & 2 ? 1 : -1) * 0.25, (i & 4 ? 1 : -1) * 0.25, (i & 1 ? 1 : -1) * 0.25];
          };
          const pos = (id) => (p.esculpido ? p.esculpido.puntos.find((q) => q.id === id).posicion : base(id));
          const m = lista.map(pos).reduce((a, b) => a.map((v, k) => v + b[k] / lista.length), [0, 0, 0]);
          return window.__blocky.escena.aPantalla([p.posicion[0] + m[0], p.posicion[1] + m[1], p.posicion[2] + m[2]]);
        },
        [uid, Array.isArray(ids) ? ids : [ids]],
      ),
    async tocar(sel) {
      if (tactil && (await paletaALaVista(page, sel))) return;
      if (tactil) await page.tap(sel);
      else await page.click(sel);
      await esperar(150);
    },
    async tocarEn(p) {
      if (tactil) await page.touchscreen.tap(p.x, p.y);
      else await page.mouse.click(p.x, p.y);
      await esperar(250);
    },
    async arrastrar(desde, hasta, pasos = 10) {
      if (!tactil) {
        await page.mouse.move(desde.x, desde.y);
        await page.mouse.down();
        for (let i = 1; i <= pasos; i++) await page.mouse.move(desde.x + ((hasta.x - desde.x) * i) / pasos, desde.y + ((hasta.y - desde.y) * i) / pasos);
        await esperar(150);
        await page.mouse.up();
        await esperar(250);
        return;
      }
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: desde.x, y: desde.y, id: 1 }] });
      for (let i = 1; i <= pasos; i++) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: desde.x + ((hasta.x - desde.x) * i) / pasos, y: desde.y + ((hasta.y - desde.y) * i) / pasos, id: 1 }] });
        await esperar(30);
      }
      await esperar(150);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await cdp.detach();
      await esperar(250);
    },
    texto: (sel) => page.locator(sel).first().innerText(),
    avisos: () => page.evaluate(() => [...document.querySelectorAll('.bl-aviso')].map((a) => a.textContent)),
  };
}

const pieza = (e, uid) => e.grafo.piezas.find((p) => p.uid === uid);
const punto = (e, uid, id) => pieza(e, uid).esculpido.puntos.find((p) => p.id === id);

async function recorrido(kit, page, tactil, res) {
  // 1 · Un bloque de fábrica: 0,5³ m³ × 200 kg/m³ = 25 kg.
  await kit.tocar('[data-prueba="pieza-bloque"]');
  const p0 = await kit.suelo(-0.25, 0.25);
  if (tactil) {
    await kit.tocarEn(p0);
    await page.tap('[data-prueba="confirmar"]');
    await esperar(250);
  } else {
    await page.mouse.move(p0.x, p0.y, { steps: 3 });
    await esperar(150);
    await page.mouse.click(p0.x, p0.y);
    await esperar(200);
  }
  await kit.tocar('[data-prueba="pieza-bloque"]');
  let e = await kit.estado();
  afirmar(e.grafo.piezas.length === 1 && !e.grafo.piezas[0].esculpido, 'un bloque de fábrica, sin esculpir');
  const masa0 = e.hoja.masa.valor;
  afirmar(Math.abs(masa0 - 25) < 1e-6, `masa de fábrica ${masa0} kg (0,5³ m³ × 200 kg/m³)`);
  const uid = e.grafo.piezas[0].uid;

  // 2 · La herramienta de esculpir: elegir el bloque abre el panel con la masa y el volumen.
  // F9: Modelar · Puntos se abre desde lo elegido (barra contextual).
  await abrirHoja(page, tactil, 'esculpir', uid);
  afirmar(await page.locator('[data-prueba="panel-esculpir"]').isVisible(), 'el panel de esculpir se abre al elegir el bloque');
  const cifras = await page.evaluate(() => {
    const filas = [...document.querySelectorAll('.bl-esculpir .bl-cifra')].filter((c) => c.offsetParent);
    return { n: filas.length, malas: filas.filter((c) => !c.querySelector('.bl-cifra__unidad')?.textContent?.trim() || !c.getAttribute('data-mueve')).length };
  });
  afirmar(cifras.n === 2 && cifras.malas === 0, 'masa y volumen con unidad y «qué las mueve»');
  await kit.captura('panel-esculpir');

  // 3 · Mover un punto de control con el ratón o el dedo: la esquina de arriba (v7) hacia afuera.
  const v7 = await kit.puntoPantalla(uid, 'v7');
  // En el teléfono el bloque se ve más chico: el mismo gesto es una distancia menor.
  await kit.arrastrar(v7, tactil ? { x: v7.x + 26, y: v7.y - 14 } : { x: v7.x + 46, y: v7.y - 40 });
  e = await kit.estado();
  afirmar(!!pieza(e, uid).esculpido, 'al soltar, la pieza queda con forma esculpida');
  const moved = punto(e, uid, 'v7').posicion;
  afirmar(JSON.stringify(moved) !== JSON.stringify([0.25, 0.25, 0.25]), `el punto v7 se movió a ${JSON.stringify(moved)} (paso de la grilla de 0,125 m)`);
  const masa1 = e.hoja.masa.valor;
  console.log(`  masa tras mover v7: ${masa1.toFixed(2)} kg`);
  afirmar(masa1 !== masa0, 'la masa cambió con el punto');
  const delta = await page.locator('[data-prueba="delta-masa"]').first().innerText();
  afirmar(/[▲▼]/.test(delta) && /kg/.test(delta), `el panel muestra el cambio de la masa con ▲▼ y unidad («${delta.replace(/\s+/g, ' ')}»)`);
  afirmar(/[▲▼]/.test(await page.locator('[data-prueba="delta-volumen"]').first().innerText()), 'y el del volumen');
  await kit.captura('punto-movido');

  // 4 · Otro punto, con los botones − y + (también sirven con teclado): v0 (esquina de abajo) 0,125 m hacia adentro en X.
  await abrirMas(page, tactil); // F9 (BL-T9-INTERFAZ): los chips de punto van en «Más ▾»
  await kit.tocar('[data-prueba="punto-v0"]');
  await kit.tocar('[data-prueba="mas-punto0"]');
  e = await kit.estado();
  afirmar(Math.abs(punto(e, uid, 'v0').posicion[0] - -0.125) < 1e-9, `v0 en X = ${punto(e, uid, 'v0').posicion[0]} m (−0,25 + 0,125)`);
  afirmar(e.hoja.masa.valor < masa1, `meter el punto baja la masa: ${e.hoja.masa.valor.toFixed(2)} kg < ${masa1.toFixed(2)} kg`);
  afirmar(/▼/.test(await page.locator('[data-prueba="delta-masa"]').first().innerText()), 'el panel dice ▼ en la masa');
  const masa2 = e.hoja.masa.valor;

  // 5 · Sumar un punto en una arista: el medio de la arista v4–v5 (arriba, a la izquierda).
  await kit.tocar('[data-prueba="sumar-punto"]');
  await kit.captura('sumar-punto');
  await kit.tocarEn(await kit.puntoPantalla(uid, ['v4', 'v5']));
  e = await kit.estado();
  afirmar(pieza(e, uid).esculpido.puntos.length === 9, 'se sumó un punto de control en la arista');
  const nuevo = pieza(e, uid).esculpido.puntos.find((p) => p.arista);
  afirmar([...nuevo.arista].sort().join() === 'v4,v5', `el punto ${nuevo.id} queda sobre la arista ${nuevo.arista.join('–')}`);
  const masa3 = e.hoja.masa.valor;
  afirmar(Math.abs(masa3 - masa2) < 1e-6, 'un punto sumado en el medio de la arista no cambia la forma ni la masa');
  // Se levanta 0,125 m: el volumen sube.
  await kit.tocar('[data-prueba="mas-punto1"]');
  e = await kit.estado();
  afirmar(e.hoja.masa.valor > masa3, `el punto sumado, levantado, sube la masa: ${e.hoja.masa.valor.toFixed(2)} kg`);
  const masa4 = e.hoja.masa.valor;
  await kit.captura('punto-sumado');

  // 6 · Un hueco: la masa baja. F11 (BL-P9): Huecos ya no es pestaña de Modelar; el hueco es Malla · Hueco (ciego, 100 mm, en la cara de arriba).
  await kit.tocar('[data-prueba="hoja-pestana-malla"]');
  await kit.tocar('[data-prueba="mod-abrir-hueco"]');
  // La pieza esculpida tiene caras torcidas: el hueco va en la primera cara plana donde cabe (la hoja dice el motivo de las otras).
  for (const nombre of ['Cara de arriba', 'Cara de abajo', 'Cara de atrás', 'Cara de adelante', 'Cara derecha', 'Cara izquierda']) {
    const motivo = page.locator('[data-prueba="mod-op-motivo"] >> visible=true');
    if (!(await motivo.count())) break;
    console.log(`    hueco: ${(await motivo.first().innerText()).replace(/\s+/g, ' ')} → pruebo «${nombre}»`);
    const chip = page.locator(`[data-prueba^="mod-objetivo-cara:"]:text-is("${nombre}") >> visible=true`).first();
    if (await chip.count()) {
      if (tactil) await chip.tap();
      else await chip.click();
      await esperar(300);
    }
  }
  const previa = await kit.texto('[data-prueba="mod-delta-masa"]');
  afirmar(/▼/.test(previa) && /kg/.test(previa), `la vista previa dice cuánto baja la masa («${previa.replace(/\s+/g, ' ')}»)`);
  await kit.tocar('[data-prueba="mod-aplicar"]');
  e = await kit.estado();
  afirmar(!!pieza(e, uid).malla, 'la pieza pasa a malla con el hueco');
  const bajo = masa4 - e.hoja.masa.valor;
  afirmar(bajo > 0.2 && bajo < 4, `el hueco quita ${bajo.toFixed(2)} kg`);
  const aviso = await kit.texto('[data-prueba="mod-aviso"]');
  afirmar(/pasa a malla/.test(aviso), `la hoja avisa una vez que pasó a malla («${aviso.slice(0, 50)}…»)`);
  await kit.captura('hueco');
  const masaFinal = e.hoja.masa.valor;

  // 7 · Deshacer y rehacer cubren todo: cinco cambios (arrastrar, +, sumar, +, hueco).
  const final = JSON.stringify(e.grafo);
  let pasos = 0;
  for (let i = 0; i < 12; i++) {
    if (await page.locator('[data-prueba="deshacer"]').isDisabled()) break;
    await kit.tocar('[data-prueba="deshacer"]');
    pasos++;
  }
  e = await kit.estado();
  afirmar(pasos === 6, `deshacer ${pasos} veces (colocar + 5 cambios de forma) vuelve al taller vacío`);
  afirmar(e.grafo.piezas.length === 0, 'el taller queda vacío');
  for (let i = 0; i < pasos; i++) await kit.tocar('[data-prueba="rehacer"]');
  e = await kit.estado();
  afirmar(JSON.stringify(e.grafo) === final, 'rehacer devuelve exactamente la forma esculpida');
  afirmar(Math.abs(e.hoja.masa.valor - masaFinal) < 1e-9, `con la misma masa: ${masaFinal.toFixed(2)} kg`);
  await kit.captura('rehecho');

  // 8 · Guardar el plano, recargar la página y cargarlo: la forma esculpida vuelve igual.
  await kit.tocar('[data-prueba="planos"]');
  await page.fill('[data-prueba="nombre-plano"]', 'Bloque esculpido');
  await kit.tocar('[data-prueba="guardar-plano"]');
  await page.waitForSelector('[data-prueba="plano"]');
  await kit.tocar('[data-accion="cerrar-planos"]');
  const guardado = JSON.stringify((await kit.estado()).grafo);
  afirmar(guardado.includes('"malla"'), 'el plano guardado trae la malla (con el hueco)');
  await page.reload();
  await page.waitForFunction(() => window.__blocky);
  await responderRecuperar(page, tactil);
  await kit.tocar('[data-prueba="planos"]');
  await page.waitForSelector('[data-prueba="plano"]');
  await kit.tocar('[data-prueba="cargar-plano"]');
  await esperar(500);
  e = await kit.estado();
  afirmar(JSON.stringify(e.grafo.piezas) === JSON.stringify(JSON.parse(guardado).piezas), 'el plano cargado, tras recargar la página, tiene la misma forma esculpida');
  afirmar(Math.abs(e.hoja.masa.valor - masaFinal) < 1e-9, `y la misma masa (${e.hoja.masa.valor.toFixed(2)} kg)`);
  await kit.captura('plano-cargado');

  res.masaFabrica = masa0;
  res.masaFinal = masaFinal;
  res.vertices = pieza(e, uid).malla?.vertices.length ?? 0;
  res.caras = pieza(e, uid).malla?.caras.length ?? 0;
}

async function correr(browser, nombre, opciones, tactil) {
  console.log(`\n== ${nombre} ==`);
  const ctx = await browser.newContext(opciones);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => resultados.errores.push(`${nombre}: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') resultados.errores.push(`${nombre} consola: ${m.text()}`);
  });
  await page.goto(URL_JUEGO);
  await page.waitForFunction(() => window.__blocky, null, { timeout: 30000 });
  const kit = crearKit(page, nombre, tactil);
  await kit.captura('taller-vacio');
  try {
    await recorrido(kit, page, tactil, resultados[nombre]);
  } catch (err) {
    await kit.captura('FALLA').catch(() => {});
    throw err;
  } finally {
    await ctx.close();
  }
}

(async () => {
  fs.mkdirSync(CAPTURAS, { recursive: true });
  for (const f of fs.readdirSync(CAPTURAS)) if (f.endsWith('.jpg')) fs.unlinkSync(path.join(CAPTURAS, f));
  construir();
  const servidor = await servir();
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  let ok = true;
  try {
    const solo = process.env.SOLO;
    if (!solo || solo === 'laptop') await correr(browser, 'laptop', { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 }, false);
    if (!solo || solo === 'telefono') await correr(browser, 'telefono', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, true);
  } catch (e) {
    ok = false;
    console.error(e);
  } finally {
    await browser.close();
    servidor.kill();
  }
  console.log('\nResultados:', JSON.stringify(resultados, null, 2));
  fs.writeFileSync(path.join(CAPTURAS, 'resultados.json'), JSON.stringify(resultados, null, 2));
  if (!ok || resultados.errores.length) process.exit(1);
})();
