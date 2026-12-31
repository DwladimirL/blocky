// BL-T5-EDITOR (F5, D-37, D-38) de punta a punta en Chromium (Playwright): el editor de reglas, el nombre de las piezas, el modo (tecla M y botón) y el monitor.
//  · 1280 × 800 con teclado y ratón: un alerón armado a mano («cuando la tecla 2 está encendida, el alerón va a 70°»), el nombre de la pieza en «Ajustar», elegir la
//    salida tocando la pieza, modos «normal» y «sport», tecla M, deshacer con Ctrl+Z, probar sin cambiar el grafo (D-11) y el monitor con un `EstadoLogica` de ejemplo.
//  · 390 × 844 con toque: lo mismo con el dedo (el editor a pantalla entera con «◀ Taller», el botón de modo, la tecla 2 como botón en pantalla).
//  · Los 7 tamaños de BL-P2 (CV 390 × 844 y 430 × 932; CH 844 × 390 y 932 × 430; M 810 × 1080; A 1080 × 810 y 1280 × 800): editor, regla abierta, elegir pieza y monitor,
//    con zonas de toque ≥ 44 px, el centro de cada control libre (`elementFromPoint`), sin desborde y sin que nada tape el vehículo. Capturas en tests/capturas/editor-logica/.
// Con el intérprete ya integrado (cierre de la tanda 2), un estado puesto con `window.__blockyLogica.mostrar(estado)` queda fijo hasta `mostrar(null)` o hasta salir de la prueba; la aleta movida por el intérprete real la comprueba tests/e2e/cierre-t5-t2.cjs.
// Uso: node tests/e2e/editor-logica.cjs   (no hace falta construir: levanta Vite en modo desarrollo)
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const { abrirHoja, cerrarHoja, elegirPieza } = require('./f9-hojas.cjs');

const RAIZ = path.resolve(__dirname, '..', '..');
const CAPTURAS = path.join(RAIZ, 'tests', 'capturas', 'editor-logica');
const PUERTO = 4192;
const BASE = `http://localhost:${PUERTO}/`;
const resultados = { laptop: {}, telefono: {}, tamanos: {}, errores: [] };

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
function afirmar(cond, msg) {
  if (!cond) throw new Error('FALLA: ' + msg);
  console.log('  ✓ ' + msg);
}

/** Vite en modo desarrollo y los vehículos de prueba ya serializados. */
async function servir() {
  const { createServer } = await import('vite');
  const servidor = await createServer({ root: RAIZ, logLevel: 'error', server: { port: PUERTO, strictPort: true, host: '127.0.0.1' } });
  await servidor.listen();
  const serial = await servidor.ssrLoadModule('/src/vehiculo/serializacion.ts');
  const ejemplos = await servidor.ssrLoadModule('/src/contratos/ejemplos/index.ts');
  const hacer = (g) => ({ json: JSON.stringify(serial.serializarGrafo(g)), piezas: g.piezas.length, grafo: g });

  // El alerón de actuadores.cjs, pero con la bisagra SIN tecla: solo una regla puede moverlo.
  const aleron = structuredClone(ejemplos.PUERTA_EJEMPLO);
  aleron.nombre = 'Carro con alerón';
  aleron.piezas = aleron.piezas.filter((p) => p.uid !== 'b7');
  const bisagra = aleron.piezas.find((p) => p.uid === 'a1');
  bisagra.rotacion = [0, 0, -90];
  bisagra.actuador = { grupo: null, modo: 'alternar', reposo: 0, activo: 80 };
  aleron.piezas.push({ uid: 'f1', tipo: 'aleta', posicion: [-0.25, 0.625, -0.875], rotacion: [90, 0, 90], enGrilla: true });
  aleron.uniones = aleron.uniones.filter((u) => u.uid !== 'u15');
  aleron.uniones.push({ uid: 'u17', tipo: 'fija', a: { pieza: 'a1', punto: 'salida' }, b: { pieza: 'f1', punto: 'x-' } });

  // Sin el cable a la bisagra (E4) y con un bloque de acero que la bisagra no levanta (E3).
  const sinEnergia = structuredClone(aleron);
  sinEnergia.cables = sinEnergia.cables.filter((c) => c.hasta !== 'a1');
  const pesada = structuredClone(ejemplos.PUERTA_EJEMPLO);
  pesada.piezas.find((p) => p.uid === 'a1').rotacion = [0, 0, -90];
  pesada.piezas.find((p) => p.uid === 'b7').material = 'acero';

  // La aleta de ejemplo del contrato, con su lógica de dos modos («normal» y «sport»): la lámina de los 7 tamaños.
  const conLogica = structuredClone(ejemplos.VEHICULO_CON_ALETA_EJEMPLO);
  conLogica.logica = structuredClone(ejemplos.LOGICA_DOS_MODOS_EJEMPLO);
  // Una regla sin pieza, para ver el borde discontinuo y el aviso de «no corre».
  const conError = structuredClone(conLogica);
  conError.logica.bloques.push({ id: 'x1', tipo: 'tecla', parametros: { grupo: 5, modo: 'pulsada' }, entradas: [] });
  conError.logica.bloques.push({ id: 'x2', tipo: 'mover-actuador', parametros: { objetivo: 30 }, entradas: ['x1'] });
  return { servidor, vehiculos: { aleron: hacer(aleron), sinEnergia: hacer(sinEnergia), pesada: hacer(pesada), conLogica: hacer(conLogica), conError: hacer(conError) } };
}

const nombreCaptura = (etiqueta, paso) => `${etiqueta}-${paso}.jpg`;
async function captura(page, etiqueta, paso) {
  await esperar(300);
  await page.screenshot({ path: path.join(CAPTURAS, nombreCaptura(etiqueta, paso)), type: 'jpeg', quality: 82 });
  console.log('  📷 ' + nombreCaptura(etiqueta, paso));
}

async function abrir(browser, etiqueta, opciones, vehiculo, tactil) {
  const ctx = await browser.newContext(opciones);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => resultados.errores.push(`${etiqueta}: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') resultados.errores.push(`${etiqueta} consola: ${m.text()}`);
  });
  await page.goto(BASE);
  await page.waitForFunction(() => window.__blocky, null, { timeout: 60000 });
  const kit = {
    tactil,
    tocar: async (sel) => (tactil ? page.tap(sel) : page.click(sel)),
    estado: () => page.evaluate(() => window.__blocky.estado()),
    grafo: async () => (await page.evaluate(() => window.__blocky.estado())).grafo,
    enPantalla: (uid) => page.evaluate((u) => window.__blocky.enPantalla(u), uid),
    tocarEn: async (p) => (tactil ? page.touchscreen.tap(p.x, p.y) : page.mouse.click(p.x, p.y)),
  };
  await cargar(page, kit, vehiculo);
  return { ctx, page, kit };
}

async function cargar(page, kit, vehiculo) {
  await kit.tocar('[data-prueba="planos"]');
  await page.setInputFiles('.bl-planos__importar input', { name: 'v.json', mimeType: 'application/json', buffer: Buffer.from(vehiculo.json) });
  await page.waitForFunction((n) => window.__blocky.estado().grafo.piezas.length === n, vehiculo.piezas, { timeout: 10000 });
  await page.keyboard.press('Escape');
  await page.evaluate(() => (document.querySelector('.bl-modal').hidden = true));
}

const LOGICA = '.bl-logica:not([hidden])';

/** Mide lo que se puede tocar dentro de `selector`: ≥ 44 px, centro libre (`elementFromPoint`) y sin desborde horizontal. */
async function medir(page, selector, etiqueta) {
  const r = await page.evaluate((sel) => {
    const raiz = document.querySelector(sel);
    const falla = { chicos: [], tapados: [], desborde: false, total: 0 };
    if (!raiz) return { ...falla, ausente: true };
    const vis = raiz.getBoundingClientRect();
    const recorta = (el) => {
      // La parte visible del control: dentro de la caja visible de cada contenedor con desplazamiento.
      let r = el.getBoundingClientRect();
      for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
        const o = getComputedStyle(p).overflowY;
        if (o === 'auto' || o === 'scroll') {
          const c = p.getBoundingClientRect();
          r = { left: Math.max(r.left, c.left), right: Math.min(r.right, c.right), top: Math.max(r.top, c.top), bottom: Math.min(r.bottom, c.bottom), width: 0, height: 0 };
        }
        // BL-T9-CIERRE: un pie fijo (`position: sticky`, como «Listo» de la regla abierta) tapa lo que pasa por debajo al desplazar: la parte visible
        // del control termina donde empieza el pie.
        for (const f of p.children) {
          if (f === el || f.contains(el) || getComputedStyle(f).position !== 'sticky') continue;
          const fr = f.getBoundingClientRect();
          if (fr.bottom <= r.top || fr.top >= r.bottom) continue;
          // Tapa la parte de abajo del control (o todo, si el control queda entero debajo del pie).
          r = { left: r.left, right: r.right, top: r.top, bottom: Math.max(r.top, Math.min(r.bottom, fr.top)), width: 0, height: 0 };
        }
      }
      return r;
    };
    for (const el of raiz.querySelectorAll('button, input, [role="radio"], [role="switch"], select, textarea')) {
      if (el.disabled || el.closest('[hidden]')) continue;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      const r0 = el.getBoundingClientRect();
      if (r0.width < 1 || r0.height < 1) continue;
      const v = recorta(el);
      if (v.bottom - v.top < 4 || v.right - v.left < 4) continue; // fuera de la parte visible (se desplaza)
      falla.total++;
      const lado = el.type === 'range' ? r0.height : Math.min(r0.width, r0.height);
      if (lado < 43.5 || (el.type !== 'range' && Math.max(r0.width, r0.height) < 43.5)) falla.chicos.push(`${el.dataset.a || el.dataset.prueba || el.className}: ${Math.round(r0.width)}×${Math.round(r0.height)}`);
      const cx = Math.min(Math.max((v.left + v.right) / 2, 0), window.innerWidth - 1);
      const cy = Math.min(Math.max((v.top + v.bottom) / 2, 0), window.innerHeight - 1);
      const top = document.elementFromPoint(cx, cy);
      if (top && top !== el && !el.contains(top) && !top.contains(el) && !(el.closest('label') && el.closest('label').contains(top))) falla.tapados.push(`${el.dataset.a || el.dataset.prueba || el.className} bajo ${top.className || top.tagName}`);
    }
    falla.desborde = raiz.scrollWidth > raiz.clientWidth + 1 || vis.right > window.innerWidth + 1 || vis.left < -1;
    return falla;
  }, selector);
  const ok = !r.ausente && r.chicos.length === 0 && r.tapados.length === 0 && !r.desborde;
  console.log(`  ${ok ? '✓' : '✗'} ${etiqueta}: ${r.total} controles; <44 px: ${r.chicos.length}; centro tapado: ${r.tapados.length}; desborde: ${r.desborde}`);
  if (!ok) console.log('    ', JSON.stringify(r));
  return { ...r, ok };
}

/** Ningún punto de pieza del vehículo cae bajo `selector` (el editor o el monitor no tapan el vehículo). */
async function nadaTapaElVehiculo(page, kit, selector, uids) {
  const caja = await page.evaluate((sel) => {
    const e = document.querySelector(sel);
    if (!e || e.hidden) return null;
    const r = e.getBoundingClientRect();
    return { l: r.left, t: r.top, r: r.right, b: r.bottom };
  }, selector);
  if (!caja) return true;
  for (const uid of uids) {
    const p = await kit.enPantalla(uid);
    if (p && p.x > caja.l && p.x < caja.r && p.y > caja.t && p.y < caja.b) return false;
  }
  return true;
}

/** El `EstadoLogica` de ejemplo para el monitor, armado con los `id` de la lógica que hay en el grafo (modo sport, la regla 2 gana a la 1). */
function estadoDeEjemplo(grafo, modo) {
  const l = grafo.logica;
  const salidas = l.bloques.filter((b) => ['mover-actuador', 'mandar-pieza', 'cambiar-modo'].includes(b.tipo));
  const sensor = l.bloques.find((b) => b.tipo === 'sensor');
  return {
    paso: 120,
    modo,
    salidas: salidas.map((b, i) => ({ bloque: b.id, activa: i < 2, pieza: b.parametros.pieza, valor: b.parametros.objetivo, decididaPor: sensor ? [sensor.id] : [] })),
    lecturas: sensor ? [{ bloque: sensor.id, valor: 212, unidad: 'km/h' }] : [],
    cortada: false,
    bloquesEvaluados: 18,
    mandos: salidas.length >= 2 && salidas[0].parametros.pieza === salidas[1].parametros.pieza ? [{ pieza: salidas[1].parametros.pieza, gana: salidas[1].id, pierde: salidas[0].id }] : [],
  };
}

// ——— Recorrido a mano ———

async function nombrarPieza(page, kit, uid, texto) {
  // F20 (BL-T20-BARRA): el nombre se cambia en la cabecera del panel (toca el nombre); la placa de la barra ya no lo repite. Intro guarda.
  await cerrarHoja(page, kit.tactil);
  await elegirPieza(page, kit.tactil, uid);
  await kit.tocar('[data-prueba="panel-nombre"] button');
  await page.fill('[data-prueba="panel-renombrar"]', texto);
  await page.press('[data-prueba="panel-renombrar"]', 'Enter');
  await esperar(200);
}

async function recorridoAMano(browser, nombre, opciones, tactil, datos) {
  const res = (resultados[nombre] = {});
  console.log(`\n== ${nombre}: el alerón armado a mano ==`);
  const { ctx, page, kit } = await abrir(browser, nombre, opciones, datos.vehiculos.aleron, tactil);

  // 1. Nombres de pieza (laptop): vacío y repetido se rechazan con su motivo.
  if (!tactil) {
    await nombrarPieza(page, kit, 'a1', 'aleta');
    afirmar((await kit.grafo()).piezas.find((p) => p.uid === 'a1').nombre === 'aleta', 'la bisagra a1 se llama «aleta»');
    await nombrarPieza(page, kit, 'f1', 'aleta');
    const dup = await page.evaluate(() => [...document.querySelectorAll('.bl-insp-motivo')].map((e) => e.textContent).join(' · '));
    await page.press('[data-prueba="panel-renombrar"]', 'Escape');
    afirmar(/Ya hay una pieza llamada «aleta»/.test(dup ?? ''), `un nombre repetido se rechaza con su motivo («${dup}»)`);
    afirmar(!(await kit.grafo()).piezas.find((p) => p.uid === 'f1').nombre, 'con el nombre repetido la aleta f1 no cambia de nombre');
    afirmar(!/aleta/.test((await page.textContent('[data-prueba="panel-nombre"]')) ?? ''), 'y la cabecera sigue con su nombre de antes');
    await captura(page, nombre, '01-nombre-repetido');
    res.nombreRepetido = dup;
    // F9 (BL-T9-EDITOR): el nombre vacío ya no se rechaza, vuelve al nombre del catálogo.
    await nombrarPieza(page, kit, 'f1', 'ala');
    await nombrarPieza(page, kit, 'f1', '');
    afirmar(!(await kit.grafo()).piezas.find((p) => p.uid === 'f1').nombre, 'con el nombre vacío la pieza vuelve al nombre del catálogo');
    await cerrarHoja(page, false); // suelta lo elegido
  }

  // 2. Abrir el editor: vacío, con la frase que explica una regla.
  await kit.tocar('[data-prueba="logica"]');
  await page.waitForSelector(LOGICA);
  afirmar(await page.isVisible('.bl-logica[data-modo="botones"] [data-state="vacio"]'), 'el editor abre vacío: «Sin reglas todavía»');
  afirmar((await page.getAttribute('[data-prueba="logica"]', 'aria-pressed')) === 'true', 'el botón «Lógica» de la barra queda pulsado');
  await captura(page, nombre, '02-vacio');
  await medir(page, LOGICA, `${nombre}: editor vacío`).then((m) => (res.medidaVacio = m.ok));

  // 3. «+ Primera regla» → tecla 2 → la pieza → 70°.
  await kit.tocar('[data-state="vacio"] [data-a="regla-nueva"]');
  await page.waitForSelector('.bl-regla--abierta');
  if (tactil) await page.tap('[data-a="grupo"][data-v="2"]');
  else {
    await page.focus('[data-a="grupo"][data-v="2"]'); // con teclado: el foco al chip y la barra espaciadora
    await page.keyboard.press('Space');
  }
  await kit.tocar('[data-a="modoTecla"][data-v="alternada"]');
  const hint = await page.textContent('[data-bloque="entonces"]');
  afirmar(/Elige la pieza|Mover pieza/.test(hint ?? ''), 'ENTONCES pide la pieza (borde de regla que no corre hasta elegirla)');
  afirmar(await page.isVisible('.bl-regla--mal'), 'sin pieza la regla se marca «no corre» (.bl-regla--mal) con su motivo');
  await captura(page, nombre, '03-regla-sin-pieza');
  // Elegir la pieza TOCÁNDOLA en la escena (⌖).
  await kit.tocar('[data-prueba="tocar-pieza"]');
  await page.waitForSelector('.bl-elegir');
  await captura(page, nombre, '04-elegir-pieza');
  const libreStr = await page.evaluate(() => document.getElementById('bl-app').dataset.zonaLibre);
  const [arr, aba] = libreStr.split(',').map(Number);
  const alto = (await page.viewportSize()).height;
  res.escenaLibreAlto = Math.round(((alto - arr - aba) / alto) * 100);
  afirmar(res.escenaLibreAlto >= 55 || !tactil, `al elegir la pieza la escena libre mide ${res.escenaLibreAlto} % del alto`);
  await kit.tocarEn(await kit.enPantalla('a1'));
  await esperar(250);
  let g = await kit.grafo();
  const mover = g.logica?.bloques.find((b) => b.tipo === 'mover-actuador');
  afirmar(mover?.parametros.pieza === 'a1', 'tocar la pieza en la escena la elige como salida (mover-actuador → a1)');
  // El objetivo: botones + hasta 70° (o la barra con las flechas del teclado).
  const cifra = () => page.textContent('[data-bloque="entonces"] [data-campo="cifra"]');
  for (let i = 0; i < 100 && (await cifra()) !== '70°'; i++) await kit.tocar('[data-a="paso"][data-c="objetivo"][data-v="1"]');
  afirmar((await cifra()) === '70°', `el objetivo llega a 70° con el botón + (dice ${await cifra()})`);
  const lee = await page.textContent('[data-prueba="regla-lee"]');
  afirmar(/70°/.test(lee ?? '') && /tecla 2/.test(lee ?? ''), `«Se lee:» dice la regla con su unidad («${lee?.trim()}»)`);
  res.seLee = lee?.trim();
  await captura(page, nombre, '05-regla-abierta');
  await medir(page, LOGICA, `${nombre}: regla abierta`).then((m) => (res.medidaRegla = m.ok));
  await kit.tocar('[data-prueba="regla-listo"]');
  g = await kit.grafo();
  const tecla = g.logica.bloques.find((b) => b.tipo === 'tecla');
  afirmar(tecla.parametros.grupo === 2 && tecla.parametros.modo === 'alternada', 'el bloque tecla guardó la 2, alternada');
  afirmar(g.logica.bloques.find((b) => b.tipo === 'mover-actuador').parametros.objetivo === 70, 'el bloque mover-actuador guardó 70°');
  afirmar(!(await page.isVisible('.bl-regla--mal')), 'con la pieza la regla corre (sin «no corre»)');
  afirmar((await page.textContent('[data-prueba="logica-estado"]')).includes('1 regla'), 'la línea de estado cuenta «1 regla»');

  // 4. Modos: «normal» y «sport».
  for (const m of ['normal', 'sport']) {
    await kit.tocar('[data-a="modo-nuevo"]');
    await page.fill('[data-a="nombre-modo"]', m);
    if (tactil) await page.tap('[data-a="modo-guardar"]');
    else await page.press('[data-a="nombre-modo"]', 'Enter');
    await esperar(150);
  }
  g = await kit.grafo();
  afirmar(JSON.stringify(g.logica.modos) === '["normal","sport"]', 'se crearon los modos «normal» y «sport» (el primero arranca)');
  await kit.tocar('[data-a="modo-nuevo"]');
  await page.fill('[data-a="nombre-modo"]', 'SPORT');
  await kit.tocar('[data-a="modo-guardar"]');
  afirmar(/Ya hay un modo llamado/.test((await page.textContent('.bl-logica__modo-menu .bl-actuador__error')) ?? ''), 'un modo repetido (ignorando mayúsculas) se rechaza con su motivo');
  await kit.tocar('[data-a="modo-cerrar"]');

  // 5. Deshacer y rehacer (un cambio, un paso).
  const antes = JSON.stringify((await kit.grafo()).logica);
  await kit.tocar('[data-a="deshacer"]');
  afirmar(JSON.stringify((await kit.grafo()).logica) !== antes, 'deshacer quita el último cambio de la lógica');
  await kit.tocar('[data-a="rehacer"]');
  afirmar(JSON.stringify((await kit.grafo()).logica) === antes, 'rehacer lo vuelve');
  if (!tactil) {
    await page.focus('[data-a="deshacer"]');
    await page.keyboard.press('Control+z');
    await esperar(150);
    afirmar(JSON.stringify((await kit.grafo()).logica) !== antes, 'Ctrl+Z (la entrada de siempre) también deshace');
    await page.keyboard.press('Control+y');
    await esperar(150);
  }
  await captura(page, nombre, '06-modos');

  // 6. Probar desde el editor: el grafo no cambia (D-11); la tecla 2 es un botón en pantalla; M y el botón de modo avisan `modoSiguiente`.
  const grafoAntes = JSON.stringify((await kit.grafo()));
  await kit.tocar('[data-a="probar"]');
  await page.waitForFunction(() => window.__blocky.estado().modo === 'manejo', null, { timeout: 10000 });
  await esperar(500);
  await page.evaluate(() => {
    window.__registro = [];
    const e = window.__blocky.entrada;
    // La entrada entrega `pulsados` en cada cuadro (flanco de subida): se anota cada vez que viene `modoSiguiente`.
    const leer = e.leer.bind(e);
    e.leer = (c) => {
      const a = leer(c);
      if (a.pulsados.modoSiguiente) window.__registro.push('modoSiguiente');
      return a;
    };
  });
  afirmar(await page.isVisible('[data-prueba="hud-logica"]'), 'al probar, el HUD muestra la fila de lógica');
  afirmar(!(await page.isVisible('[data-prueba="monitor-logica"]')), 'el monitor empieza plegado');
  const modoPlaca = (await page.textContent('[data-prueba="hud-modo"]')).trim();
  res.placaModoAlEmpezar = modoPlaca;
  if (tactil) {
    afirmar(await page.isVisible('[data-prueba="accion-modo"]'), 'el botón de modo está entre los botones en pantalla');
    afirmar(await page.isVisible('[data-prueba="accion-grupo-2"]'), 'la tecla 2 que cita la regla es un botón en pantalla (sin pieza con ese grupo)');
    const orden = await page.evaluate(() => [...document.querySelectorAll('.bl-acciones > button')].map((b) => b.dataset.prueba));
    afirmar(orden[0] === 'accion-modo', `el botón de modo va primero (${orden.join(', ')})`);
    await page.tap('[data-prueba="accion-modo"]');
  } else {
    await page.keyboard.press('KeyM');
  }
  await esperar(300);
  const reg = await page.evaluate(() => window.__registro);
  afirmar(reg.includes('modoSiguiente'), `${tactil ? 'el botón de modo' : 'la tecla M'} manda «modoSiguiente» a la entrada`);
  res.modoSiguiente = true;

  // 7. El monitor, con un estado de ejemplo en modo sport.
  const gProbado = await kit.grafo();
  await page.evaluate((e) => window.__blockyLogica.mostrar(e), estadoDeEjemplo(gProbado, 'sport'));
  await esperar(200);
  afirmar((await page.textContent('[data-prueba="hud-modo"]')).includes('sport'), 'la placa del HUD dice «Modo sport» en el mismo cuadro');
  if (tactil) afirmar((await page.textContent('[data-prueba="accion-modo"]')).includes('sport'), 'el botón de modo dice «sport»');
  await captura(page, nombre, '07-hud-plegado');
  await kit.tocar('[data-prueba="hud-monitor"]');
  await page.waitForSelector('.bl-monitor:not([hidden])');
  const textoMonitor = await page.textContent('.bl-monitor');
  afirmar(/encendida/.test(textoMonitor) && /apagada|encendida/.test(textoMonitor), 'el monitor dice «encendida» o «apagada» con palabras (no solo el color)');
  await captura(page, nombre, '08-monitor');
  await medir(page, '.bl-monitor', `${nombre}: monitor`).then((m) => (res.medidaMonitor = m.ok));
  // Una lógica cortada.
  await page.evaluate((e) => window.__blockyLogica.mostrar(e), { ...estadoDeEjemplo(gProbado, 'sport'), cortada: true, bloquesEvaluados: 512 });
  await esperar(200);
  afirmar(await page.isVisible('.bl-monitor [role="alert"]'), 'una lógica cortada se avisa con role=alert («Lógica cortada…»)');
  res.avisoCortada = (await page.textContent('.bl-monitor [role="alert"]')).trim();
  await captura(page, nombre, '09-logica-cortada');

  // 8. Volver al taller: el grafo es el mismo (D-11) y la tecla M ya no hace nada del editor.
  await kit.tocar('[data-accion="volver"]');
  await page.waitForFunction(() => window.__blocky.estado().modo === 'taller', null, { timeout: 10000 });
  afirmar(JSON.stringify(await kit.grafo()) === grafoAntes, 'probar y volver no cambia el grafo del vehículo (D-11)');
  res.d11 = true;
  await ctx.close();
}

async function avisosDelActuador(browser, nombre, opciones, tactil, datos) {
  console.log(`\n== ${nombre}: avisos E3 y E4 del actuador ==`);
  for (const [clave, uid, patron, etiqueta] of [
    ['sinEnergia', 'a1', /Sin energía: cablea una batería/, 'E4'],
    ['pesada', 'a1', /Falta fuerza: necesitas ≈ [\d\s.,]+ N·m, tienes 200 N·m\. Se queda donde llega/, 'E3'],
  ]) {
    const { ctx, page, kit } = await abrir(browser, `${nombre}-${clave}`, opciones, datos.vehiculos[clave], tactil);
    // F9: se elige la bisagra en un punto que el rayo toca (sin el «!» del diagnóstico ni un asa encima) y se abre «Ajustar» de la barra.
    await abrirHoja(page, tactil, 'ajustar', uid);
    await page.waitForSelector('[data-prueba="aviso-actuador"]:not([hidden])', { timeout: 5000 }).catch(async (e) => {
      await captura(page, `${nombre}-${clave}`, 'sin-aviso');
      throw e;
    });
    const t = (await page.textContent('[data-prueba="aviso-actuador"]')).replace(/\s+/g, ' ').trim();
    afirmar(patron.test(t), `${etiqueta}: el panel del actuador dice «${t}»`);
    resultados[nombre][`aviso${etiqueta}`] = t;
    await captura(page, `${nombre}-${etiqueta}`, 'panel-actuador');
    await ctx.close();
  }
}

// ——— Los siete tamaños ———

const TAMANOS = [
  ['CV-390x844', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, 'CV'],
  ['CV-430x932', { viewport: { width: 430, height: 932 }, isMobile: true, hasTouch: true }, 'CV'],
  ['CH-844x390', { viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true }, 'CH'],
  ['CH-932x430', { viewport: { width: 932, height: 430 }, isMobile: true, hasTouch: true }, 'CH'],
  ['M-810x1080', { viewport: { width: 810, height: 1080 }, isMobile: true, hasTouch: true }, 'M'],
  ['A-1080x810', { viewport: { width: 1080, height: 810 }, isMobile: true, hasTouch: true }, 'A'],
  ['A-1280x800', { viewport: { width: 1280, height: 800 } }, 'A'],
];

async function porTamano(browser, [etiqueta, ctxOpc, clase], datos) {
  console.log(`\n== ${etiqueta} (clase ${clase}) ==`);
  const tactil = !!ctxOpc.hasTouch;
  const res = (resultados.tamanos[etiqueta] = { clase });
  const uids = datos.vehiculos.conLogica.grafo.piezas.map((p) => p.uid);
  const { ctx, page, kit } = await abrir(browser, etiqueta, { ...ctxOpc, deviceScaleFactor: 2 }, datos.vehiculos.conError, tactil);
  afirmar((await page.evaluate(() => document.body.dataset.clase)) === clase, `la clase de tamaño es ${clase}`);

  await kit.tocar('[data-prueba="logica"]');
  await page.waitForSelector(LOGICA);
  const cajaEditor = await page.evaluate(() => {
    const r = document.querySelector('.bl-logica').getBoundingClientRect();
    return { ancho: Math.round(r.width), alto: Math.round(r.height), izq: Math.round(r.left), arr: Math.round(r.top) };
  });
  res.editor = cajaEditor;
  if (clase === 'CV') afirmar(cajaEditor.ancho >= (await page.viewportSize()).width - 1 && cajaEditor.alto >= (await page.viewportSize()).height - 1, 'CV: el editor ocupa la pantalla entera (con «◀ Taller»)');
  else if (clase === 'CH') afirmar(Math.abs(cajaEditor.ancho - 440) <= 2 && cajaEditor.arr === 0, `CH: columna de 440 px de arriba abajo (${cajaEditor.ancho} × ${cajaEditor.alto})`);
  else afirmar(Math.abs(cajaEditor.ancho - 400) <= 2, `${clase}: columna de 400 px a la derecha (${cajaEditor.ancho} × ${cajaEditor.alto})`);
  afirmar(await page.isVisible('.bl-logica .bl-logica__volver'), 'el editor tiene «◀ Taller»');
  afirmar(await page.isVisible('.bl-regla--mal'), 'la regla sin pieza se ve con su borde de «no corre» (.bl-regla--mal)');
  afirmar(!(await page.evaluate(() => [...document.querySelectorAll('.bl-paleta, .bl-stats')].some((e) => e.offsetParent !== null || getComputedStyle(e).display !== 'none'))), 'con el editor abierto la paleta y los stats se esconden (una sola hoja)');
  await captura(page, etiqueta, '1-editor');
  res.medidaEditor = (await medir(page, LOGICA, `${etiqueta}: editor`)).ok;
  if (clase !== 'CV') {
    res.vehiculoLibre = await nadaTapaElVehiculo(page, kit, '.bl-logica', uids);
    afirmar(res.vehiculoLibre, 'el editor no tapa ninguna pieza del vehículo');
  }

  // La regla 2 abierta.
  await kit.tocar('.bl-regla:nth-of-type(2) .bl-regla__fila');
  await page.waitForSelector('.bl-regla--abierta');
  await captura(page, etiqueta, '2-regla-abierta');
  res.medidaRegla = (await medir(page, LOGICA, `${etiqueta}: regla abierta`)).ok;
  await page.evaluate(() => document.querySelector('.bl-regla--abierta [data-bloque="entonces"]')?.scrollIntoView({ block: 'center' }));
  res.medidaReglaDesplazada = (await medir(page, LOGICA, `${etiqueta}: regla abierta (desplazada a ENTONCES)`)).ok;

  // Elegir la pieza tocando la escena.
  await kit.tocar('[data-prueba="tocar-pieza"]');
  await page.waitForSelector('.bl-elegir');
  await esperar(250);
  const libre = (await page.evaluate(() => document.getElementById('bl-app').dataset.zonaLibre)).split(',').map(Number);
  const vp = await page.viewportSize();
  res.escenaAlto = Math.round(((vp.height - libre[0] - libre[1]) / vp.height) * 100);
  res.escenaArea = Math.round((((vp.height - libre[0] - libre[1]) * (vp.width - libre[2] - libre[3])) / (vp.width * vp.height)) * 100);
  afirmar(clase !== 'CV' || res.escenaAlto >= 55, `${etiqueta}: al elegir la pieza la escena libre mide ${res.escenaAlto} % del alto y ${res.escenaArea} % del área`);
  await captura(page, etiqueta, '3-elegir-pieza');
  res.medidaElegir = (await medir(page, LOGICA, `${etiqueta}: elegir pieza`)).ok;
  res.vehiculoLibreElegir = await nadaTapaElVehiculo(page, kit, '.bl-logica', uids);
  afirmar(res.vehiculoLibreElegir, 'al elegir la pieza nada tapa el vehículo');
  await kit.tocar('[data-a="cancelar-elegir"]');

  // Volver al taller, probar y ver el monitor.
  await kit.tocar('.bl-logica__volver');
  await page.waitForFunction(() => document.querySelector('.bl-logica').hidden);
  afirmar(!(await page.isVisible(LOGICA)), '«◀ Taller» cierra el editor');
  afirmar(!!(await page.evaluate(() => document.querySelector('.bl-paleta').offsetParent)), 'la paleta del taller vuelve');
  await kit.tocar('[data-prueba="probar"]');
  await page.waitForFunction(() => window.__blocky.estado().modo === 'manejo', null, { timeout: 10000 });
  await esperar(500);
  const g = await kit.grafo();
  await page.evaluate((e) => window.__blockyLogica.mostrar(e), estadoDeEjemplo(g, 'sport'));
  await esperar(250);
  await captura(page, etiqueta, '4-hud-plegado');
  res.medidaPlaca = (await medir(page, '.bl-hud__logica', `${etiqueta}: placa de lógica`)).ok;
  await kit.tocar('[data-prueba="hud-monitor"]');
  await page.waitForSelector('.bl-monitor:not([hidden])');
  await esperar(250);
  await captura(page, etiqueta, '5-monitor');
  res.medidaMonitor = (await medir(page, '.bl-monitor', `${etiqueta}: monitor`)).ok;
  const lm = (await page.evaluate(() => document.getElementById('bl-app').dataset.zonaLibre)).split(',').map(Number);
  res.escenaConMonitorAlto = Math.round(((vp.height - lm[0] - lm[1]) / vp.height) * 100);
  res.escenaConMonitorArea = Math.round((((vp.height - lm[0] - lm[1]) * (vp.width - lm[2] - lm[3])) / (vp.width * vp.height)) * 100);
  const mon = await page.evaluate(() => { const r = document.querySelector('.bl-monitor').getBoundingClientRect(); return { izq: r.left, aba: r.bottom }; });
  afirmar(clase === 'CV' ? lm[0] >= mon.aba - 1 : lm[3] >= vp.width - mon.izq - 1, `${etiqueta}: con el monitor abierto la cámara reserva su sitio (escena libre ${res.escenaConMonitorAlto} % del alto, ${res.escenaConMonitorArea} % del área)`);
  res.monitorAlto = await page.evaluate(() => Math.round(document.querySelector('.bl-monitor').getBoundingClientRect().height));
  await ctx.close();
}

(async () => {
  fs.mkdirSync(CAPTURAS, { recursive: true });
  for (const f of fs.readdirSync(CAPTURAS)) if (f.endsWith('.jpg')) fs.unlinkSync(path.join(CAPTURAS, f));
  const datos = await servir();
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  let ok = true;
  try {
    await recorridoAMano(browser, 'laptop', { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 }, false, datos);
    await avisosDelActuador(browser, 'laptop', { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 }, false, datos);
    await recorridoAMano(browser, 'telefono', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, true, datos);
    for (const t of TAMANOS) await porTamano(browser, t, datos);
    const malas = Object.entries(resultados.tamanos).flatMap(([k, v]) => Object.entries(v).filter(([c, x]) => /^(medida|vehiculoLibre)/.test(c) && x === false).map(([c]) => `${k}.${c}`));
    if (malas.length) throw new Error('FALLA: mediciones con problemas: ' + malas.join(', '));
    if (resultados.errores.length) throw new Error('FALLA: errores de página: ' + resultados.errores.join(' | '));
  } catch (e) {
    ok = false;
    console.error(String(e.stack ?? e));
  } finally {
    await browser.close();
    await datos.servidor.close();
  }
  fs.writeFileSync(path.join(CAPTURAS, 'resultados.json'), JSON.stringify(resultados, null, 2));
  console.log(ok ? '\nTODO BIEN' : '\nCON FALLAS');
  process.exit(ok ? 0 : 1);
})();
