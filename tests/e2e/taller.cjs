// Herramientas del taller de punta a punta en Chromium (Playwright): colocar una caja, escalarla, ahusarla, girarla 45°,
// colocar libre, soldar dos piezas, deshacer y rehacer, guardar y cargar el plano. En laptop (1280 × 800, ratón y teclado)
// y en teléfono (390 × 844, toque emulado). Capturas en tests/capturas/taller/. Uso: node tests/e2e/taller.cjs
const { chromium } = require('playwright');
const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const hojasF9 = require('./f9-hojas.cjs');
const { elegirPieza } = hojasF9;

const RAIZ = path.resolve(__dirname, '..', '..');
const CAPTURAS = path.join(RAIZ, 'tests', 'capturas', 'taller');
const PUERTO = 4181;
/** F9: el deslizador de antes → el campo de Modelar · Forma y su valor (escala × 0,5 m del bloque; ahusado en %). */
const CAMPO_F9 = { escalaX: ['medidaX', (v) => v * 0.5], escalaY: ['medidaY', (v) => v * 0.5], escalaZ: ['medidaZ', (v) => v * 0.5], ahusado: ['ahusado', (v) => Math.round(v * 100)] };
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
  const kit = {
    async captura(paso) {
      n++;
      const archivo = `${nombre}-${String(n).padStart(2, '0')}-${paso}.jpg`;
      await esperar(300);
      await page.screenshot({ path: path.join(CAPTURAS, archivo), type: 'jpeg', quality: 82 });
      console.log('  📷 ' + archivo);
    },
    estado: () => page.evaluate(() => window.__blocky.estado()),
    enPantalla: (uid, punto) => page.evaluate(([u, p]) => window.__blocky.enPantalla(u, p), [uid, punto]),
    suelo: (x, z) => page.evaluate(([a, b]) => window.__blocky.escena.aPantalla([a, 0, b]), [x, z]),
    async tocar(sel) {
      if (tactil && (await paletaALaVista(page, sel))) return;
      if (tactil) await page.tap(sel);
      else await page.click(sel);
      await esperar(120);
    },
    async apuntar(p) {
      if (tactil) await page.touchscreen.tap(p.x, p.y);
      else await page.mouse.move(p.x, p.y, { steps: 3 });
      await esperar(150);
    },
    async aplicar(p) {
      if (tactil) {
        // «Colocar» está en la barra de la mano y, con «Colocar libre», en la hoja: se toca el que se ve.
        const colocar = page.locator('[data-prueba="confirmar"] >> visible=true').first();
        if (await colocar.count()) await colocar.tap();
      } else {
        await page.mouse.click(p.x, p.y);
      }
      await esperar(200);
    },
    /** Elegir una pieza con la herramienta de forma o de soldar: un toque o un clic. */
    async elegir(p) {
      if (tactil) await page.touchscreen.tap(p.x, p.y);
      else await page.mouse.click(p.x, p.y);
      await esperar(200);
    },
    /** Mueve un deslizador: `soloPrevia` deja el dedo puesto (evento input) y `soltar` lo suelta (evento change). */
    // F9 (BL-T9-CIERRE): Modelar · Forma ya no tiene deslizadores de escala: las medidas X·Y·Z (m, bloque de 0,5 m) y el ahusado (%) se escriben en
    // sus campos (`data-campo-forma`); escribir es la vista previa (input) y salir del campo aplica (change), como el deslizador de antes.
    async deslizar(clave, valor, { soloPrevia = false } = {}) {
      const [campo, v] = CAMPO_F9[clave] ? [CAMPO_F9[clave][0], CAMPO_F9[clave][1](valor)] : [clave, valor];
      await page.evaluate(
        ([c, v, previa]) => {
          const r = document.querySelector(`[data-campo-forma="${c}"]`) ?? document.querySelector(`[data-clave="${c}"] input`);
          r.value = String(v);
          r.dispatchEvent(new Event('input', { bubbles: true }));
          if (!previa) r.dispatchEvent(new Event('change', { bubbles: true }));
        },
        [campo, v, soloPrevia],
      );
      await esperar(200);
    },
    async soltar(clave) {
      const campo = CAMPO_F9[clave]?.[0] ?? clave;
      await page.evaluate((c) => (document.querySelector(`[data-campo-forma="${c}"]`) ?? document.querySelector(`[data-clave="${c}"] input`)).dispatchEvent(new Event('change', { bubbles: true })), campo);
      await esperar(200);
    },
    texto: (sel) => page.locator(sel).first().innerText(),
    avisos: () => page.evaluate(() => [...document.querySelectorAll('.bl-aviso')].map((a) => a.textContent)),
    async arrastrar(desde, hasta, pasos = 12) {
      if (!tactil) {
        await page.mouse.move(desde.x, desde.y);
        await page.mouse.down();
        for (let i = 1; i <= pasos; i++) await page.mouse.move(desde.x + ((hasta.x - desde.x) * i) / pasos, desde.y + ((hasta.y - desde.y) * i) / pasos);
        await page.mouse.up();
        return;
      }
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: desde.x, y: desde.y, id: 1 }] });
      for (let i = 1; i <= pasos; i++) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: desde.x + ((hasta.x - desde.x) * i) / pasos, y: desde.y + ((hasta.y - desde.y) * i) / pasos, id: 1 }] });
        await esperar(16);
      }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await cdp.detach();
    },
  };
  return kit;
}

/** Una tecla que dura más de un cuadro: con render por CPU (~10 FPS) un toque muy corto se pierde. */
async function tecla(page, codigo) {
  await page.keyboard.down(codigo);
  await esperar(450);
  await page.keyboard.up(codigo);
  await esperar(150);
}

const pieza = (e, uid) => e.grafo.piezas.find((p) => p.uid === uid);

async function recorrido(kit, page, tactil, res) {
  // 1 · Colocar dos cajas en la grilla.
  await kit.tocar('[data-prueba="pieza-bloque"]');
  const p0 = await kit.suelo(-0.25, 0.25);
  await kit.apuntar(p0);
  await kit.aplicar(p0);
  let e = await kit.estado();
  afirmar(e.grafo.piezas.length === 1 && e.grafo.piezas[0].enGrilla === true, 'primera caja en la grilla');
  const x1 = await kit.enPantalla('b1', 'x+');
  await kit.apuntar(x1);
  await kit.aplicar(x1);
  e = await kit.estado();
  afirmar(e.grafo.piezas.length === 2 && e.grafo.uniones.length === 1, 'segunda caja unida a la primera');
  const masaInicial = e.hoja.masa.valor;
  afirmar(Math.abs(masaInicial - 50) < 1e-6, `dos cajas de fábrica: ${masaInicial} kg (2 × 0,5³ m³ × 200 kg/m³)`);
  await kit.tocar('[data-prueba="pieza-bloque"]');
  await kit.captura('dos-cajas');

  // 1b · Colocar libre sobre b2: fuera de la grilla, con giro de 15° en 15°; después se deshace para seguir con las dos cajas.
  await kit.tocar('[data-prueba="pieza-bloque"]');
  // F16: «Colocar libre» se enciende en «Más» de la barra de la mano.
  await kit.tocar('[data-prueba="mano-mas-boton"]');
  await kit.tocar('[data-prueba="mano-libre"]');
  afirmar((await page.locator('[data-prueba="libre"]').getAttribute('aria-pressed')) === 'true', 'modo libre activado');
  await kit.tocar('[data-prueba="eje-z"]');
  const sobre = await kit.enPantalla('b2', 'y+');
  await kit.apuntar(sobre);
  if (tactil) await esperar(500); // el panel ignora un toque dentro de 450 ms del último en la escena (clic fantasma)
  for (let i = 0; i < 3; i++) await kit.tocar('[data-prueba="girar-mas"]');
  e = await kit.estado();
  afirmar(JSON.stringify(e.candidata.pieza.rotacion) === '[0,0,45]', `la candidata libre se gira en pasos de 15°: ${JSON.stringify(e.candidata.pieza.rotacion)}`);
  await kit.captura('libre-girada-45');
  for (let i = 0; i < 3; i++) await kit.tocar('[data-prueba="girar-menos"]');
  e = await kit.estado();
  afirmar(e.candidata && e.candidata.pieza.enGrilla === false && e.candidata.valida === true, `candidata libre válida (enGrilla: false, ${e.candidata.uniones.length} unión)`);
  await kit.captura('libre-candidata');
  await kit.aplicar(sobre);
  e = await kit.estado();
  afirmar(e.grafo.piezas.length === 3 && e.grafo.piezas[2].enGrilla === false, 'una pieza colocada libre queda con enGrilla: false');
  await kit.tocar('[data-prueba="libre"]');
  await kit.tocar('[data-prueba="deshacer"]');
  afirmar((await kit.estado()).grafo.piezas.length === 2, 'deshacer quita la pieza libre');
  await kit.tocar('[data-prueba="pieza-bloque"]');

  // 2 · Forma: elegir la segunda caja, escalar en X con vista previa antes de soltar.
  // F9: Modelar · Forma se abre desde lo elegido (barra contextual).
  await abrirHoja(page, tactil, 'forma', 'b2');
  afirmar(await page.locator('[data-prueba="panel-forma"]').isVisible(), 'el panel de forma se abre al elegir una pieza');
  await kit.captura('panel-forma');
  await kit.deslizar('escalaX', 2, { soloPrevia: true });
  afirmar(await page.locator('[data-prueba="vista-previa"]').isVisible(), 'la vista previa se ve mientras se arrastra (antes de soltar)');
  const previa = await page.evaluate(() => {
    const f = document.querySelector('.bl-vista [data-clave="masa"]');
    return { clase: f.className, texto: f.textContent.replace(/\s+/g, ' ').trim() };
  });
  afirmar(/bl-peor/.test(previa.clase) && previa.texto.includes('▲') && previa.texto.includes('kg'), `vista previa: masa ▲ en rojo con unidad («${previa.texto}»)`);
  e = await kit.estado();
  afirmar(Math.abs(e.hoja.masa.valor - masaInicial) < 1e-6 && !pieza(e, 'b2').parametros, 'antes de soltar el vehículo no cambia');
  await kit.captura('forma-escala-previa');
  await kit.soltar('escalaX');
  e = await kit.estado();
  afirmar(pieza(e, 'b2').parametros.escala[0] === 2, 'al soltar, b2 queda con escala X = 2');
  afirmar(Math.abs(e.hoja.masa.valor - 75) < 1e-6, `masa 25 + 50 = ${e.hoja.masa.valor} kg: los stats siguen a la forma`);
  afirmar(Math.abs(pieza(e, 'b1').posicion[0] - -0.5) < 1e-6, `b1 se corre 0,25 m (de −0,25 a ${pieza(e, 'b1').posicion[0]}) para seguir pegada a b2`);

  // 3 · Ahusado: la masa baja (verde).
  await kit.deslizar('ahusado', 0.4, { soloPrevia: true });
  const previa2 = await page.evaluate(() => document.querySelector('.bl-vista [data-clave="masa"]').className);
  afirmar(/bl-mejor/.test(previa2), 'vista previa: al ahusar la masa baja ▼ en verde');
  await kit.soltar('ahusado');
  e = await kit.estado();
  afirmar(pieza(e, 'b2').parametros.ahusado === 0.4, 'b2 ahusada al 40 %');
  afirmar(e.hoja.masa.valor < 75, `la masa bajó a ${e.hoja.masa.valor.toFixed(1)} kg`);
  await kit.captura('forma-ahusada');

  // Toda cifra nueva en pantalla lleva unidad y qué la mueve.
  const sinUnidad = await page.evaluate(() => {
    const filas = [...document.querySelectorAll('.bl-forma [data-clave]')].filter((c) => c.offsetParent);
    // En el teléfono (compacto) el resumen de masa y volumen se esconde a propósito (forma.css): se miran las cifras de la hoja abierta aunque no se vean.
    const hoja = [...document.querySelectorAll('.bl-forma')].find((h) => !h.hidden);
    const cifras = [...(hoja?.querySelectorAll('.bl-cifra') ?? [])];
    const malas = filas.filter((f) => !f.querySelector('.bl-forma__unidad')?.textContent?.trim() || !f.getAttribute('title')).length;
    // Las tarjetas de Fricción y Rebote dicen qué las mueve a la vista (`.bl-cifra__mueve`), no en el atributo.
    const mueve = (c) => c.getAttribute('data-mueve') || c.querySelector('.bl-cifra__mueve')?.textContent?.trim();
    const malas2 = cifras.filter((c) => !c.querySelector('.bl-cifra__unidad')?.textContent?.trim() || !mueve(c)).length;
    return { filas: filas.length, cifras: cifras.length, malas: malas + malas2 };
  });
  console.log('  cifras del panel:', JSON.stringify(sinUnidad));
  afirmar(sinUnidad.malas === 0 && sinUnidad.filas + sinUnidad.cifras > 0, 'toda cifra del panel de forma tiene unidad y «qué la mueve»');

  // 4 · Fuera de rango: se recorta al límite y se avisa.
  // F9: sin el botón + del deslizador, se escribe una medida Y más allá del máximo (escala 5 = 2,5 m; el máximo es 4 = 2 m).
  await kit.deslizar('escalaY', 5);
  e = await kit.estado();
  afirmar(pieza(e, 'b2').parametros.escala[1] === 4, 'la escala Y se queda en su máximo (4)');
  const av = (await kit.avisos()).join(' | ');
  afirmar(/recortad[oa]/.test(av), `aviso de recorte: «${av}»`);
  await kit.deslizar('escalaY', 1);
  await kit.captura('forma-recorte');

  // 5 · Girar 45° en pasos de 15° (eje X: sobre la unión con b1; girar sobre Y metería la caja en b1).
  // Con teclado, la acción abstracta rotarX (tecla X) gira +15° sobre X sin elegir el eje antes; con toque, eje X y ↻ +15°.
  // F9 (BL-T9-CIERRE): Forma ya no tiene eje y ↻; gira el gizmo de lo elegido. Se cierra Modelar (Esc: b2 sigue elegida) y la acción abstracta
  // rotarX (tecla X) gira +15° sobre X con el gizmo, en los dos tamaños (el dedo lo hace con el anillo X; la prueba del anillo es `cierre-f9-t3.cjs`).
  await page.focus('#bl-lienzo').catch(() => undefined);
  await page.keyboard.press('Escape');
  await esperar(200);
  for (let i = 0; i < 3; i++) {
    await tecla(page, 'KeyX');
    await esperar(150);
  }
  e = await kit.estado();
  afirmar(JSON.stringify(pieza(e, 'b2').rotacion) === '[45,0,0]', `b2 girada 45° en X: ${JSON.stringify(pieza(e, 'b2').rotacion)} (3 pasos de 15°)`);
  await kit.captura('girada-45');

  // 6 · Soldar: elegir b1 y b2, ver la vista previa, soldar.
  // F9: Conectar · Soldar desde b1; la hoja espera los toques de siempre.
  await abrirHoja(page, tactil, 'soldar', 'b1');
  // Abierta desde b1, b1 ya está elegida (tocarla otra vez la soltaría): se toca b2.
  const ya = (await kit.estado()).seleccion;
  if (!JSON.stringify(ya ?? '').includes('b1')) await kit.elegir(await kit.enPantalla('b1'));
  await kit.elegir(await kit.enPantalla('b2'));
  afirmar(/Soldar 2 piezas/.test(await kit.texto('[data-prueba="vista-previa"]')), 'vista previa «Soldar 2 piezas»');
  await kit.captura('soldar-previa');
  const masaAntes = (await kit.estado()).hoja.masa.valor;
  await kit.tocar('[data-prueba="soldar"]');
  e = await kit.estado();
  afirmar(e.grafo.piezas.every((p) => p.soldadura === 's1'), 'b1 y b2 quedan en la soldadura s1');
  afirmar(Math.abs(e.hoja.masa.valor - masaAntes) < 1e-6, 'soldar no cambia la masa: es la suma de las partes');
  await kit.captura('soldadas');

  // 7 · Deshacer y rehacer cubren todo lo nuevo.
  const final = JSON.stringify((await kit.estado()).grafo);
  const pasos = [];
  for (let i = 0; i < 12; i++) {
    if (await page.locator('[data-prueba="deshacer"]').isDisabled()) break;
    await kit.tocar('[data-prueba="deshacer"]');
    pasos.push(JSON.stringify((await kit.estado()).grafo));
  }
  e = await kit.estado();
  afirmar(e.grafo.piezas.length === 0, `deshacer ${pasos.length} veces vuelve al taller vacío`);
  afirmar(pasos.some((p) => !p.includes('"soldadura"')) && pasos.some((p) => !p.includes('parametros')), 'en el camino se deshizo la soldadura y la forma');
  for (let i = 0; i < pasos.length; i++) {
    if (await page.locator('[data-prueba="rehacer"]').isDisabled()) break;
    await kit.tocar('[data-prueba="rehacer"]');
  }
  afirmar(JSON.stringify((await kit.estado()).grafo) === final, 'rehacer devuelve exactamente la versión soldada');

  // 8 · Colocar libre: con b2 girada y soldada, apoyar un bloque sobre b1 se mete en ella (fantasma rojo).
  await kit.tocar('[data-prueba="pieza-bloque"]');
  // F16: «Colocar libre» se enciende en «Más» de la barra de la mano; si sigue encendido desde el paso 1b, está la hoja y no la barra.
  if ((await page.locator('[data-prueba="libre"]').getAttribute('aria-pressed')) !== 'true') {
    await kit.tocar('[data-prueba="mano-mas-boton"]');
    await kit.tocar('[data-prueba="mano-libre"]');
  }
  afirmar((await page.locator('[data-prueba="libre"]').getAttribute('aria-pressed')) === 'true', 'modo libre activado');
  // Fantasma rojo: apoyado sobre b1 y corrido 0,035 m hacia b2, la caja se mete en b2 (que está girada).
  const arriba = await kit.enPantalla('b1', 'y+');
  await kit.apuntar(arriba);
  e = await kit.estado();
  afirmar(e.candidata && e.candidata.pieza.enGrilla === false && e.candidata.valida === false, `fantasma rojo (enGrilla: false): «${e.candidata && e.candidata.motivo}»`);
  afirmar(await page.locator('.bl-vista--invalida').isVisible(), 'la vista previa se pone en rojo y dice por qué');
  await kit.captura('libre-fantasma-rojo');
  await kit.tocar('[data-prueba="pieza-bloque"]');

  // 9 · Guardar y cargar: el plano conserva parámetros, giro y soldadura.
  await kit.tocar('[data-prueba="planos"]');
  await page.fill('[data-prueba="nombre-plano"]', 'Taller T1');
  await kit.tocar('[data-prueba="guardar-plano"]');
  await page.waitForSelector('[data-prueba="plano"]');
  await kit.tocar('[data-accion="cerrar-planos"]');
  const guardado = JSON.stringify((await kit.estado()).grafo);
  // F9: Quitar es una acción de la barra de lo elegido.
  await elegirPieza(page, tactil, 'b1');
  await kit.tocar('[data-prueba="ctx-quitar"]');
  afirmar(JSON.stringify((await kit.estado()).grafo) !== guardado, 'se cambió el vehículo después de guardar');
  await page.reload();
  await page.waitForFunction(() => window.__blocky);
  await responderRecuperar(page, tactil);
  await kit.tocar('[data-prueba="planos"]');
  await page.waitForSelector('[data-prueba="plano"]');
  await kit.tocar('[data-prueba="cargar-plano"]');
  await esperar(400);
  e = await kit.estado();
  afirmar(JSON.stringify(e.grafo) === guardado, 'el plano cargado, tras recargar la página, es igual al guardado');
  afirmar(e.grafo.piezas.some((p) => p.parametros) && e.grafo.piezas.some((p) => p.soldadura), 'conserva parámetros y soldadura');
  await kit.captura('plano-cargado');

  res.piezas = e.grafo.piezas.length;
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
