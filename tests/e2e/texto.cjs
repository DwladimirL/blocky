// BL-T5-TEXTO (F5, D-37, D-38): el modo Texto del editor de lógica, en Chromium, contra el intérprete real.
//  · 1280 × 800 con teclado y 390 × 844 con toque: escribir a mano el alerón de RD-20 (dos reglas y dos modos) con un nombre mal escrito; ver el error en su
//    línea con «Usar «Alerón»», aplicarlo, «Aplicar»; la lógica que corre no cambia mientras hay errores; ida y vuelta Botones ⇄ Texto; probar con la tecla 2
//    (o el botón «2») y ver el alerón llegar a 30° con el intérprete; volver deja el grafo igual (D-11). En el teléfono, la fila de símbolos sobre el teclado
//    (simulado bajando el alto de la ventana) escribe «°» y el editor no queda tapado.
//  · Los siete tamaños de BL-P2: L6 (texto), L8 (error), L9 (ayuda), L10 (teclado, en los táctiles) y L11 (cambiar con errores).
// Uso: node tests/e2e/texto.cjs   (levanta Vite en modo desarrollo; capturas en tests/capturas/texto/)
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..');
const CAPTURAS = path.join(RAIZ, 'tests', 'capturas', 'texto');
const PUERTO = 4197;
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
  const ejemplos = await servidor.ssrLoadModule('/src/contratos/ejemplos/index.ts');
  const hacer = (g) => ({ json: JSON.stringify(serial.serializarGrafo(g)), piezas: g.piezas.length });
  // El alerón de editor-logica.cjs: la bisagra sin tecla de grupo, solo las reglas la mueven. Sin lógica: se escribe a mano.
  const g = structuredClone(ejemplos.PUERTA_EJEMPLO);
  g.nombre = 'Carro con alerón para escribir';
  g.piezas = g.piezas.filter((p) => p.uid !== 'b7');
  const bisagra = g.piezas.find((p) => p.uid === 'a1');
  bisagra.rotacion = [0, 0, -90];
  bisagra.nombre = 'Alerón';
  bisagra.actuador = { grupo: null, modo: 'alternar', reposo: 0, activo: 80 };
  g.piezas.push({ uid: 'f1', tipo: 'aleta', posicion: [-0.25, 0.625, -0.875], rotacion: [90, 0, 90], enGrilla: true });
  g.uniones = g.uniones.filter((u) => u.uid !== 'u15');
  g.uniones.push({ uid: 'u17', tipo: 'fija', a: { pieza: 'a1', punto: 'salida' }, b: { pieza: 'f1', punto: 'x-' } });
  // La aleta de ejemplo con su lógica de dos modos: la lámina de los siete tamaños.
  const conLogica = structuredClone(ejemplos.VEHICULO_CON_ALETA_EJEMPLO);
  conLogica.logica = structuredClone(ejemplos.LOGICA_DOS_MODOS_EJEMPLO);
  return { servidor, aleron: hacer(g), conLogica: hacer(conLogica) };
}

async function abrir(browser, nombre, opciones, vehiculo, tactil) {
  const ctx = await browser.newContext(opciones);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errores.push(`${nombre}: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && errores.push(`${nombre} consola: ${m.text()}`));
  await page.goto(BASE);
  await page.waitForFunction(() => window.__blocky, null, { timeout: 60000 });
  const tocar = (sel) => (tactil ? page.tap(sel) : page.click(sel));
  const estado = () => page.evaluate(() => window.__blocky.estado());
  await tocar('[data-prueba="planos"]');
  await page.setInputFiles('.bl-planos__importar input', { name: 'v.json', mimeType: 'application/json', buffer: Buffer.from(vehiculo.json) });
  await page.waitForFunction((n) => window.__blocky.estado().grafo.piezas.length === n, vehiculo.piezas, { timeout: 10000 });
  await page.keyboard.press('Escape');
  await page.evaluate(() => (document.querySelector('.bl-modal').hidden = true));
  return { ctx, page, tocar, estado };
}

const AREA = '[data-prueba="texto-area"]';
const estadoTexto = (page) => page.textContent('.bl-logica [data-prueba="logica-estado"]');

async function recorrido(browser, datos, nombre, opciones, tactil) {
  console.log(`— ${nombre}`);
  const { ctx, page, tocar, estado } = await abrir(browser, nombre, opciones, datos.aleron, tactil);
  const angulo = async () => (await estado()).telemetria?.actuadores?.find((a) => a.uid === 'a1')?.posicion ?? null;

  await tocar('[data-prueba="logica"]');
  await page.waitForSelector('.bl-logica:not([hidden])');
  await tocar('[data-prueba="logica-texto"]');
  await page.waitForSelector(AREA);
  afirmar((await page.getAttribute('.bl-logica', 'data-modo')) === 'texto', 'el interruptor «Texto» pasa el editor a modo texto');
  afirmar((await estadoTexto(page)).includes('Sin reglas · nada corre'), 'sin lógica: «Sin reglas · nada corre» y el área vacía (L7)');
  afirmar(await page.evaluate(() => document.querySelector('.bl-texto').hasAttribute('data-vacio')), 'el área vacía lleva data-vacio con el comentario de ayuda');
  await captura(page, `${nombre}-01-vacio`);

  // Escribir a mano (en el teléfono: tocar el área y teclear con el teclado en pantalla, que es el mismo teclado de la página).
  const grafoAntes = JSON.stringify((await estado()).grafo);
  await tocar(AREA);
  if (tactil) {
    await page.waitForSelector('[data-prueba="texto-accesorio"]:not([hidden])');
    afirmar(true, 'al tocar el área aparece la fila de símbolos sobre el teclado');
    // El teclado del sistema: la ventana visible baja ~336 px (sin medir en el aparato).
    await page.setViewportSize({ width: 390, height: 844 - 336 });
    await esperar(300);
    const r = await page.evaluate(() => {
      const acc = document.querySelector('[data-prueba="texto-accesorio"]').getBoundingClientRect();
      const ed = document.querySelector('.bl-logica').getBoundingClientRect();
      const area = document.querySelector('.bl-texto').getBoundingClientRect();
      const teclas = [...document.querySelectorAll('.bl-texto__accesorio button')].map((b) => b.getBoundingClientRect()).filter((x) => x.right > 0 && x.left < innerWidth);
      return { accArr: acc.top, accAba: acc.bottom, edAba: ed.bottom, areaArr: area.top, alto: innerHeight, minTecla: Math.min(...teclas.map((t) => Math.min(t.width, t.height))) };
    });
    afirmar(Math.abs(r.accAba - r.alto) < 2 && r.edAba <= r.accArr + 1, `con el teclado abierto el editor termina donde empieza la fila (${Math.round(r.edAba)} ≤ ${Math.round(r.accArr)})`);
    afirmar(r.areaArr < r.accArr - 48, 'el área de texto queda a la vista sobre la fila (no la tapa el teclado)');
    afirmar(r.minTecla >= 44, `las teclas de la fila miden ${Math.round(r.minTecla)} px o más (≥ 44)`);
  }
  await page.keyboard.type('modos: normal, sport\ncuando tecla 2 o modo sport: Alron a 30');
  if (tactil) await page.tap('.bl-texto__accesorio [data-inserta="°"]');
  else await page.keyboard.type('°');
  await page.keyboard.type('\ncuando velocidad > 200 km/h, hasta bajar de 190 km/h: Alerón a 70°');
  const escrito = await page.inputValue(AREA);
  afirmar(escrito.includes('Alron a 30°') && escrito.includes('tecla 2'), 'lo escrito queda en el área, «°» incluido' + (tactil ? ' (desde la fila de símbolos)' : ''));
  afirmar(JSON.stringify((await estado()).grafo) === grafoAntes, 'escribir no dispara ninguna tecla del taller ni cambia el vehículo (las teclas no llegan a src/entrada/)');
  if (tactil) await captura(page, `${nombre}-02-teclado`);

  // El error: en su línea, con su mensaje y la sugerencia; la lógica que corre no cambia.
  await page.waitForSelector('[data-prueba="texto-error"]');
  const errs = await page.$$eval('[data-prueba="texto-error"]', (xs) => xs.map((x) => x.textContent));
  afirmar(errs.length === 1 && /Línea 2, columna \d+\./.test(errs[0]) && errs[0].includes('«Alron»') && errs[0].includes('Alerón'), `un error, con línea y columna: «${errs[0].slice(0, 90)}…»`);
  afirmar(await page.isVisible('.bl-texto__linea--mal .bl-c--mal'), 'la línea va marcada y la palabra subrayada');
  afirmar((await estadoTexto(page)).startsWith('! 1 error'), `el estado lo dice: «${await estadoTexto(page)}»`);
  afirmar(await page.isDisabled('[data-prueba="texto-aplicar"]'), 'con errores, «Aplicar» no se puede tocar');
  afirmar((await estado()).grafo.logica === undefined, 'la lógica que corre no cambia (el vehículo sigue sin lógica)');
  if (tactil) await page.setViewportSize({ width: 390, height: 844 });
  if (tactil) await page.evaluate(() => document.activeElement.blur());
  await captura(page, `${nombre}-03-error`);

  // «Usar «Alerón»» cambia solo ese trozo; «Aplicar» guarda.
  const usar = await page.textContent('[data-prueba="texto-usar"]');
  afirmar(usar === 'Usar «Alerón»', `el botón de la sugerencia dice «${usar}»`);
  await tocar('[data-prueba="texto-usar"]');
  await page.waitForFunction(() => !document.querySelector('[data-prueba="texto-error"]'));
  afirmar((await page.inputValue(AREA)).includes('Alerón a 30°'), 'la sugerencia cambia solo el nombre');
  afirmar((await estadoTexto(page)).startsWith('Sin aplicar'), `sin errores, el estado dice «${await estadoTexto(page)}»`);
  // Con el teclado abierto (la sugerencia deja el cursor en el área) «Aplicar» está en la fila de símbolos; sin él, en el pie.
  await tocar((await page.isVisible('[data-prueba="texto-aplicar"]')) ? '[data-prueba="texto-aplicar"]' : '[data-prueba="texto-aplicar-acc"]');
  await page.waitForFunction(() => (window.__blocky.estado().grafo.logica?.bloques ?? []).filter((b) => b.tipo === 'mover-actuador').length === 2);
  afirmar((await estadoTexto(page)).includes('✓ 2 reglas · corre esta versión'), '«Aplicar» guarda la lógica: «✓ 2 reglas · corre esta versión»');
  const logica = (await estado()).grafo.logica;
  afirmar(JSON.stringify(logica.modos) === '["normal","sport"]', 'los modos «normal» y «sport» quedan en la lógica');
  if (tactil) await page.evaluate(() => document.activeElement.blur());
  await captura(page, `${nombre}-04-aplicado`);

  // Ida y vuelta en pantalla.
  const textoAplicado = await page.inputValue(AREA);
  await tocar('[data-prueba="logica-botones"]');
  await page.waitForSelector('[data-prueba="regla"]');
  afirmar((await page.$$('[data-prueba="regla"]')).length === 2, 'en Botones se ven las dos reglas');
  await tocar('[data-prueba="logica-texto"]');
  await page.waitForSelector(AREA);
  afirmar((await page.inputValue(AREA)) === textoAplicado, 'Botones → Texto da el mismo texto');
  afirmar(JSON.stringify((await estado()).grafo.logica) === JSON.stringify(logica), 'ir y volver no cambia la lógica');

  // Probar con la tecla 2: el intérprete real lleva el alerón a 30°.
  const grafoTaller = JSON.stringify((await estado()).grafo);
  await tocar('.bl-logica [data-prueba="logica-probar"]');
  await page.waitForFunction(() => window.__blocky.estado().modo === 'manejo', null, { timeout: 10000 });
  await page.waitForFunction(() => window.__blocky.estado().logica !== null, null, { timeout: 5000 });
  await esperar(600);
  if (tactil) await page.tap('[data-prueba="accion-grupo-2"]');
  else await page.keyboard.press('Digit2');
  await page.waitForFunction(() => Math.abs((window.__blocky.estado().telemetria?.actuadores?.find((a) => a.uid === 'a1')?.posicion ?? 0) - 30) < 3, null, { timeout: 8000 });
  afirmar(true, `${tactil ? 'el botón «2»' : 'la tecla 2'} enciende la regla escrita y el alerón llega a 30° con el intérprete real (${(await angulo()).toFixed(1)}°)`);
  await captura(page, `${nombre}-05-probar`);
  await tocar('[data-accion="volver"]');
  await page.waitForFunction(() => window.__blocky.estado().modo === 'taller', null, { timeout: 10000 });
  afirmar(JSON.stringify((await estado()).grafo) === grafoTaller, 'probar y volver no cambia el grafo ni su lógica (D-11)');
  await ctx.close();
}

const TAMANOS = [
  ['CV-390x844', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, 'CV', 336],
  ['CV-430x932', { viewport: { width: 430, height: 932 }, isMobile: true, hasTouch: true }, 'CV', 346],
  ['CH-844x390', { viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true }, 'CH', 209],
  ['CH-932x430', { viewport: { width: 932, height: 430 }, isMobile: true, hasTouch: true }, 'CH', 219],
  ['M-810x1080', { viewport: { width: 810, height: 1080 }, isMobile: true, hasTouch: true }, 'M', 313],
  ['A-1080x810', { viewport: { width: 1080, height: 810 }, isMobile: true, hasTouch: true }, 'A', 398],
  ['A-1280x800', { viewport: { width: 1280, height: 800 } }, 'A', 0],
];

async function porTamano(browser, datos, [etiqueta, opc, clase, teclado]) {
  console.log(`— ${etiqueta} (clase ${clase})`);
  const tactil = !!opc.hasTouch;
  const { ctx, page, tocar } = await abrir(browser, etiqueta, { ...opc, deviceScaleFactor: 2 }, datos.conLogica, tactil);
  afirmar((await page.evaluate(() => document.body.dataset.clase)) === clase, `la clase de tamaño es ${clase}`);
  await tocar('[data-prueba="logica"]');
  await page.waitForSelector('.bl-logica:not([hidden])');
  await tocar('[data-prueba="logica-texto"]');
  await page.waitForSelector(AREA);
  const sinDesborde = await page.evaluate(() => {
    const a = document.querySelector('.bl-texto__area');
    return a.scrollWidth <= a.clientWidth + 1 && document.querySelector('.bl-texto__espejo').scrollWidth <= document.querySelector('.bl-texto__espejo').clientWidth + 1;
  });
  afirmar(sinDesborde, 'L6: el texto se ajusta a la línea, sin desplazamiento horizontal');
  afirmar((await estadoTexto(page)).includes('✓ 2 reglas · corre esta versión'), 'L6: «✓ 2 reglas · corre esta versión»');
  await captura(page, `${etiqueta}-L6-texto`);

  // L8: un nombre que no existe y un número sin unidad.
  await page.evaluate(() => {
    const a = document.querySelector('.bl-texto__area');
    a.value += '\ncuando tecla 4: Alta a 200';
    a.dispatchEvent(new Event('input'));
  });
  await page.waitForSelector('[data-prueba="texto-error"]');
  const n = (await page.$$('[data-prueba="texto-error"]')).length;
  afirmar(n === 1, `L8: el error se ve en su línea (${n})`);
  await page.evaluate(() => document.querySelector('[data-prueba="texto-error"]').scrollIntoView({ block: 'center' }));
  await captura(page, `${etiqueta}-L8-error`);

  // L11: cambiar a Botones con el error.
  await tocar('[data-prueba="logica-botones"]');
  await page.waitForSelector('[data-prueba="texto-dialogo"]');
  afirmar((await page.getAttribute('[data-prueba="texto-dialogo"]', 'role')) === 'alertdialog', 'L11: el diálogo «cambiar con errores» (role=alertdialog)');
  await captura(page, `${etiqueta}-L11-cambiar`);
  await tocar('[data-prueba="texto-seguir"]');
  await page.waitForSelector('[data-prueba="texto-dialogo"]', { state: 'detached' });
  afirmar((await page.evaluate(() => document.activeElement?.dataset.prueba)) === 'texto-area', 'L11: «Seguir en Texto» vuelve al área con el texto intacto');
  await page.evaluate(() => document.activeElement.blur());

  // L9: la ayuda con ejemplos.
  await tocar('[data-prueba="texto-ejemplos"]');
  await page.waitForSelector('[data-prueba="texto-ayuda"]:not([hidden])');
  await page.evaluate(() => document.querySelector('[data-prueba="texto-ayuda"]').scrollIntoView({ block: 'start' }));
  afirmar((await page.$$('.bl-ejemplo--texto')).length === 3, 'L9: tres ejemplos con «Insertar»');
  await captura(page, `${etiqueta}-L9-ayuda`);

  // L10: el teclado del sistema (solo en los táctiles).
  if (tactil) {
    await page.evaluate(() => document.querySelector('.bl-texto').scrollIntoView({ block: 'start' }));
    await tocar(AREA);
    await page.waitForSelector('[data-prueba="texto-accesorio"]:not([hidden])');
    await page.setViewportSize({ width: opc.viewport.width, height: opc.viewport.height - teclado });
    await esperar(300);
    const r = await page.evaluate(() => ({ ed: document.querySelector('.bl-logica').getBoundingClientRect().bottom, acc: document.querySelector('.bl-texto__accesorio').getBoundingClientRect().top }));
    afirmar(r.ed <= r.acc + 1, `L10: el editor termina donde empieza la fila de símbolos (${Math.round(r.ed)} ≤ ${Math.round(r.acc)})`);
    await captura(page, `${etiqueta}-L10-teclado`);
  } else {
    afirmar(!(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)), 'L10: en el laptop no hay fila de símbolos (puntero fino)');
  }
  await ctx.close();
}

(async () => {
  fs.mkdirSync(CAPTURAS, { recursive: true });
  for (const f of fs.readdirSync(CAPTURAS)) if (f.endsWith('.jpg')) fs.unlinkSync(path.join(CAPTURAS, f));
  const datos = await servir();
  const browser = await chromium.launch();
  let fallo = null;
  try {
    await recorrido(browser, datos, 'laptop', { viewport: { width: 1280, height: 800 } }, false);
    await recorrido(browser, datos, 'telefono', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, true);
    for (const t of TAMANOS) await porTamano(browser, datos, t);
  } catch (e) {
    fallo = e;
  }
  await browser.close();
  await datos.servidor.close();
  if (errores.length) console.log('Errores de consola:\n  ' + errores.join('\n  '));
  if (fallo) {
    console.error(fallo.message);
    process.exit(1);
  }
  if (errores.length) process.exit(1);
  console.log('texto: todo bien, 0 errores de consola');
})();
