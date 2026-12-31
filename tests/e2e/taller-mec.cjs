// BL-T4-TALLER de punta a punta en Chromium (Playwright), en laptop (1280 × 800, ratón y teclado) y en teléfono (390 × 844, toque emulado):
//   · Taller: una puerta sobre una bisagra con motor y una cámara; la bisagra se ajusta en el panel (grupo 1, ▲▼ antes de aplicar, reposo visible en el taller,
//     deshacer y rehacer) y se ancla al banco. El medidor de FPS se ve siempre.
//   · Manejo: tecla 1 y botones en pantalla (un botón por grupo usado y uno de cámara), tecla C y botón para cambiar de cámara, el HUD dice cuál está activa.
//   · HUD de mecanismos y panel del banco con datos puestos a mano (ver abajo).
// Capturas en tests/capturas/taller-mec/. Uso: node tests/e2e/taller-mec.cjs   (no hace falta construir: levanta Vite en modo desarrollo).
//
// Lo que NO es real todavía: la física de los actuadores llega con BL-T4-ACTUADORES, así que la puerta no se mueve al probar y la telemetría no trae
// `actuadores` ni `ejesBanco`. Un plugin de Vite (solo en el navegador de esta prueba) deja que la página ponga `window.__telemetriaFalsa` y la mezcla en lo que lee el HUD:
// así se ve el HUD de mecanismos y el panel del banco con las cifras de cada contrato. Cuando la física entregue esos datos, el plugin se puede quitar.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const { abrirHoja, abrirMas, cerrarHoja } = require('./f9-hojas.cjs');

const RAIZ = path.resolve(__dirname, '..', '..');
const CAPTURAS = path.join(RAIZ, 'tests', 'capturas', 'taller-mec');
const PUERTO = 4187;
const URL_TALLER = `http://127.0.0.1:${PUERTO}/`;
const resultados = { laptop: {}, telefono: {}, errores: [] };

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

function afirmar(cond, msg) {
  if (!cond) throw new Error('FALLA: ' + msg);
  console.log('  ✓ ' + msg);
}

/** Deja que la página ponga `window.__telemetriaFalsa` (actuadores y ejesBanco) en lo que lee el HUD. Solo para esta prueba. */
function pluginTelemetria() {
  return {
    name: 'taller-mec-telemetria-de-prueba',
    enforce: 'pre',
    transform(codigo, id) {
      if (!id.replace(/\\/g, '/').endsWith('/src/ui/hud-vuelo.ts')) return null;
      const anexo = `
const __leerReal = SeguidorVuelo.prototype.leer;
SeguidorVuelo.prototype.leer = function (t, ...resto) {
  const f = typeof window !== 'undefined' ? window.__telemetriaFalsa : undefined;
  return __leerReal.call(this, f ? { ...t, ...f } : t, ...resto);
};
`;
      return { code: codigo + anexo, map: null };
    },
  };
}

async function servir() {
  const { createServer } = await import('vite');
  const servidor = await createServer({ root: RAIZ, logLevel: 'error', plugins: [pluginTelemetria()], server: { port: PUERTO, strictPort: true, host: '127.0.0.1' } });
  await servidor.listen();
  // El carro con puerta de los ejemplos (motor, ruedas, bisagra con motor en el grupo 1 y una cámara), para probarlo en manejo.
  const serial = await servidor.ssrLoadModule('/src/vehiculo/serializacion.ts');
  const ejemplos = await servidor.ssrLoadModule('/src/contratos/ejemplos/index.ts');
  servidor.puertaJson = JSON.stringify(serial.serializarGrafo({ ...ejemplos.PUERTA_EJEMPLO, nombre: 'Carro con puerta' }));
  servidor.puertaPiezas = ejemplos.PUERTA_EJEMPLO.piezas.length;
  return servidor;
}

function crearKit(page, nombre, tactil) {
  let n = 0;
  return {
    async captura(paso) {
      n++;
      const archivo = `${nombre}-${String(n).padStart(2, '0')}-${paso}.jpg`;
      await esperar(400);
      await page.evaluate(() => document.querySelectorAll('.bl-forma').forEach((f) => (f.style.overflowY = 'hidden')));
      await esperar(150);
      const v = page.viewportSize();
      await page.screenshot({ path: path.join(CAPTURAS, archivo), type: 'jpeg', quality: 82, clip: { x: 0, y: 0, width: v.width, height: v.height } });
      await page.evaluate(() => document.querySelectorAll('.bl-forma').forEach((f) => (f.style.overflowY = '')));
      console.log('  📷 ' + archivo);
    },
    estado: () => page.evaluate(() => window.__blocky.estado()),
    enPantalla: (uid, punto) => page.evaluate(([u, p]) => window.__blocky.enPantalla(u, p), [uid, punto]),
    suelo: (x, z) => page.evaluate(([a, b]) => window.__blocky.escena.aPantalla([a, 0, b]), [x, z]),
    async tocar(sel) {
      if (tactil) await page.tap(sel);
      else await page.click(sel);
      await esperar(200);
    },
    async tocarEn(p) {
      if (tactil) await page.touchscreen.tap(p.x, p.y);
      else await page.mouse.click(p.x, p.y);
      await esperar(280);
    },
    texto: (sel) => page.locator(sel).first().innerText(),
  };
}

const delTipo = (e, tipo) => e.grafo.piezas.filter((p) => p.tipo === tipo);

/** Mueve un deslizador de posición como el dedo o el ratón: `input` mientras arrastra (vista previa) y `change` al soltar (aplicar). */
async function deslizar(page, campo, valor, soltar) {
  await page.evaluate(
    ([c, v, s]) => {
      const r = document.querySelector(`[data-prueba="posicion-${c}"] input`);
      r.value = String(v);
      r.dispatchEvent(new Event('input', { bubbles: true }));
      if (s) r.dispatchEvent(new Event('change', { bubbles: true }));
    },
    [campo, valor, soltar],
  );
  await esperar(220);
}

const rect = (page, sel) =>
  page.evaluate((s) => {
    const e = document.querySelector(s);
    if (!e || e.hidden || !e.offsetParent) return null;
    const r = e.getBoundingClientRect();
    return { x: r.left, y: r.top, w: r.width, h: r.height, r: r.right, b: r.bottom };
  }, sel);

async function taller(kit, page, tactil, res) {
  // 0 · El medidor de FPS se ve en la barra desde el taller, con un número y su unidad.
  await esperar(1200);
  const fps0 = await page.evaluate(() => {
    const e = document.querySelector('[data-prueba="fps"]');
    const r = e.getBoundingClientRect();
    return { texto: e.textContent.replace(/\s+/g, ' ').trim(), visible: !!e.offsetParent && r.width > 0 && r.right <= window.innerWidth && r.left >= 0, n: Number(e.dataset.fps) };
  });
  afirmar(fps0.visible && /FPS/.test(fps0.texto), `el medidor de FPS está a la vista en el taller («${fps0.texto}»)`);
  afirmar(fps0.n > 0, `y mide cuadros reales (${fps0.n} FPS en Chromium sin GPU)`);
  res.fpsTaller = fps0.n;
  await kit.captura('taller-vacio');

  // 1 · Un bloque de base, la bisagra con motor encima, la puerta (otro bloque) en su salida y una cámara sobre la puerta.
  const colocar = async (idPieza, apuntar) => {
    await kit.tocar(`[data-prueba="pieza-${idPieza}"]`);
    const p = await apuntar();
    if (tactil) {
      await kit.tocarEn(p);
      await page.tap('[data-prueba="confirmar"]');
      await esperar(280);
    } else {
      await page.mouse.move(p.x, p.y, { steps: 3 });
      await esperar(200);
      await page.mouse.click(p.x, p.y);
      await esperar(280);
    }
    await kit.tocar(`[data-prueba="pieza-${idPieza}"]`);
  };
  await colocar('bloque', () => kit.suelo(-0.25, 0.25));
  let e = await kit.estado();
  const base = e.grafo.piezas[0].uid;
  await colocar('bisagra-motor', () => kit.enPantalla(base, 'y+'));
  e = await kit.estado();
  afirmar(delTipo(e, 'bisagra-motor').length === 1, 'la bisagra con motor entró al vehículo');
  const bisagra = delTipo(e, 'bisagra-motor')[0].uid;
  afirmar(
    JSON.stringify(delTipo(e, 'bisagra-motor')[0].actuador) === JSON.stringify({ grupo: null, modo: 'alternar', reposo: 0, activo: 90 }),
    'recién colocada arranca sin grupo, en «alternar», con reposo 0° y activo 90°',
  );
  await colocar('bloque', () => kit.enPantalla(bisagra, 'salida'));
  e = await kit.estado();
  const puerta = e.grafo.piezas.filter((p) => p.tipo === 'bloque' && p.uid !== base)[0].uid;
  afirmar(!!puerta, 'la puerta se une a la salida de la bisagra');
  await colocar('camara', () => kit.enPantalla(puerta, 'y+'));
  e = await kit.estado();
  afirmar(delTipo(e, 'camara').length === 1, 'y una cámara encima de la puerta');
  await kit.captura('puerta-bisagra-camara');

  // 2 · Con «Ajustar», elegir la bisagra abre el panel con su sección de mecanismo.
  // F9: se elige la bisagra en un punto que el rayo toca (entre los dos bloques) y se abre «Ajustar» de la barra.
  await abrirHoja(page, tactil, 'ajustar', bisagra);
  const elegida = /Bisagra/.test(await page.locator('[data-prueba="panel-motor"]').innerText().catch(() => ''));
  afirmar(elegida && (await page.locator('[data-prueba="panel-motor"]').isVisible()), 'el panel «Ajustar» se abre al elegir la bisagra');
  afirmar(await page.locator('[data-prueba="seccion-actuador"]').isVisible(), 'con su sección de mecanismo (grupo, modo, reposo y activo)');
  const panel = await rect(page, '[data-prueba="panel-motor"]');
  const paleta = await rect(page, '.bl-paleta');
  const vp = page.viewportSize();
  if (!tactil) {
    afirmar(panel.x >= paleta.r - 0.5, `el panel (x ${Math.round(panel.x)} px) no tapa la paleta (termina en x ${Math.round(paleta.r)} px)`);
  } else {
    afirmar(panel.y >= vp.height * 0.5, `en el teléfono el panel deja libre ${Math.round((panel.y / vp.height) * 100)} % de la altura para ver el vehículo (mínimo 50 %, con la sección de mecanismo plegada; el contrato apunta a 55 %)`);
  }
  res.panel = { x: Math.round(panel.x), y: Math.round(panel.y), w: Math.round(panel.w), h: Math.round(panel.h), paletaDerecha: Math.round(paleta.r) };
  // Con el ratón encima de una fila de posición, el panel dice qué la mueve (esto fallaba: la fila no era de un cilindro).
  if (!tactil) {
    await page.hover('[data-prueba="posicion-activo"]');
    await esperar(150);
    afirmar((await kit.texto('[data-prueba="mecanismo-mueve"]')).length > 20, 'con el ratón sobre «Activo» el panel dice qué lo mueve');
  }
  await kit.captura('panel-mecanismo');
  if (tactil) {
    if ((await page.locator('[data-prueba="plegar-mecanismo"]').getAttribute('aria-expanded')) === 'false') await kit.tocar('[data-prueba="plegar-mecanismo"]');
    await kit.captura('panel-mecanismo-abierto');
  }
  // Toda zona de toque mide al menos 44 px.
  const chicos = await page.evaluate(() => {
    const min = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--touch-min')) || 44;
    const todos = [...document.querySelectorAll('[data-prueba="panel-motor"] button, [data-prueba="panel-motor"] input[type=range]')].filter((b) => b.offsetParent);
    return { min, n: todos.length, malos: todos.filter((b) => b.getBoundingClientRect().height < min - 0.5 || b.getBoundingClientRect().width < min - 0.5).map((b) => `${b.dataset.prueba ?? b.getAttribute('aria-label')} ${Math.round(b.getBoundingClientRect().width)}×${Math.round(b.getBoundingClientRect().height)}`) };
  });
  afirmar(chicos.n >= 8 && chicos.malos.length === 0, `los ${chicos.n} controles del panel miden al menos ${chicos.min} px (${chicos.malos.join(', ') || 'ninguno chico'})`);

  // 3 · Grupo 1, modo «mantener», y ▲▼ antes de aplicar el activo.
  // Ajustar v2 (BL-T9-CIERRE): los grupos 1–9 salen del botón «Tecla: — ▾».
  await kit.tocar('[data-prueba="tecla-mecanismo"]');
  await kit.tocar('[data-prueba="grupo-1"]');
  afirmar(/Tecla: 1/.test(await kit.texto('[data-prueba="tecla-mecanismo"]')), 'el botón dice «Tecla: 1» y el menú se cierra');
  e = await kit.estado();
  afirmar(delTipo(e, 'bisagra-motor')[0].actuador.grupo === 1, 'el grupo 1 queda guardado en la bisagra');
  await kit.tocar('[data-prueba="modo-mantener"]');
  e = await kit.estado();
  afirmar(delTipo(e, 'bisagra-motor')[0].actuador.modo === 'mantener', 'el modo «mantener» queda guardado');
  const antes = JSON.stringify(e.grafo);
  await deslizar(page, 'activo', 45, false);
  const vista = await kit.texto('[data-prueba="motor-vista"]');
  afirmar(/[▲▼]/.test(vista), 'arrastrando el activo a 45° ya se ven las flechas ▲▼ de la vista previa');
  afirmar(/Tiempo de despliegue/.test(vista) && /\bs\b/.test(vista) && /Recorrido/.test(vista) && /N·m/.test(vista), 'con recorrido (°), par máximo (N·m) y tiempo de despliegue (s)');
  afirmar(JSON.stringify((await kit.estado()).grafo) === antes, 'y el vehículo todavía no cambió (solo es vista previa)');
  const filas = await page.evaluate(() => [...document.querySelectorAll('[data-prueba="motor-vista"] [data-mueve]')].map((f) => f.dataset.mueve));
  afirmar(filas.length >= 3 && filas.every((m) => m.length > 20), 'cada fila dice qué la sube o la baja');
  await kit.captura('vista-previa-activo');
  await deslizar(page, 'activo', 45, true);
  e = await kit.estado();
  afirmar(delTipo(e, 'bisagra-motor')[0].actuador.activo === 45, 'al soltar se aplica: activo = 45°');
  afirmar(e.hoja.tiempoDespliegue && e.hoja.tiempoDespliegue.valor !== null, `la hoja del taller trae el tiempo de despliegue (${e.hoja.tiempoDespliegue.valor.toFixed(1)} s)`);
  // El botón «+» da un paso (1°).
  await kit.tocar('[data-prueba="posicion-activo"] .bl-forma__mas');
  e = await kit.estado();
  afirmar(delTipo(e, 'bisagra-motor')[0].actuador.activo === 46, 'el botón «+» sube un paso de 1° (46°)');

  // 4 · El reposo se ve en el taller: la puerta gira a su reposo (30°) y vuelve al deshacer.
  // Dónde está dibujada la puerta (la malla de la escena, no el grafo): antes en su sitio y con el reposo de 30° girada alrededor del pasador.
  const dibujada = (uid) =>
    page.evaluate((u) => {
      let hallada = null;
      window.__blocky.escena.scene.traverse((o) => {
        if (o.userData && o.userData.uid === u && o.isMesh && !hallada) hallada = o;
      });
      if (!hallada) return null;
      hallada.updateWorldMatrix(true, false);
      const m = hallada.matrixWorld.elements;
      return [m[12], m[13], m[14], m[0], m[1], m[2]];
    }, uid);
  const antesDeGirar = await dibujada(puerta);
  const piezaPuerta = (await kit.estado()).grafo.piezas.find((p) => p.uid === puerta).posicion;
  const piezaBisagra = (await kit.estado()).grafo.piezas.find((p) => p.uid === bisagra).posicion;
  afirmar(antesDeGirar && antesDeGirar.slice(0, 3).every((v, i) => Math.abs(v - piezaPuerta[i]) < 1e-3), `con el reposo en 0° la puerta se dibuja donde está en el grafo (${antesDeGirar?.slice(0, 3).map((v) => v.toFixed(2)).join(', ')})`);
  await deslizar(page, 'reposo', 30, true);
  e = await kit.estado();
  afirmar(delTipo(e, 'bisagra-motor')[0].actuador.reposo === 30, 'reposo = 30° aplicado');
  const girada = await dibujada(puerta);
  // La bisagra gira alrededor de su eje Y (de la base a la salida), como la unión revoluta de la física: la puerta encima del eje no se desplaza, gira 30°
  // a derechas alrededor de +Y; su eje X local pasa a (cos 30°, 0, −sen 30°). Prueba unitaria del mismo eje contra la física: tests/unit/cierre-f4/bisagra-alineada.test.ts.
  const r = [piezaPuerta[0] - piezaBisagra[0], piezaPuerta[2] - piezaBisagra[2]];
  const c = Math.cos(Math.PI / 6), s30 = Math.sin(Math.PI / 6);
  const esperada = [piezaBisagra[0] + r[0] * c + r[1] * s30, piezaPuerta[1], piezaBisagra[2] - r[0] * s30 + r[1] * c, c, 0, -s30];
  afirmar(girada && girada.every((v, i) => Math.abs(v - esperada[i]) < 0.02), `con el reposo en 30° la puerta se dibuja girada alrededor del eje de la bisagra: (${girada?.map((v) => v.toFixed(2)).join(', ')}) y se esperaba (${esperada.map((v) => v.toFixed(2)).join(', ')})`);
  afirmar(JSON.stringify(e.grafo.piezas.find((p) => p.uid === puerta).posicion) === JSON.stringify(piezaPuerta), 'el grafo no mueve la puerta de sitio (solo el dibujo la muestra en su reposo)');
  res.puertaDibujada = { reposo0: antesDeGirar.map((v) => Math.round(v * 100) / 100), reposo30: girada.map((v) => Math.round(v * 100) / 100) };
  await kit.captura('puerta-en-reposo-30');

  // 5 · Anclar al banco: se escribe `anclaBanco` y el panel lo muestra marcado.
  afirmar(e.grafo.anclaBanco === undefined, 'el vehículo empieza sin ancla al banco');
  await abrirMas(page, tactil); // Ajustar v2: el banco va en «Más» (BL-T9-CIERRE)
  await kit.tocar('[data-prueba="anclar-banco"]');
  e = await kit.estado();
  afirmar(e.grafo.anclaBanco === bisagra, '«Anclar al banco» escribe anclaBanco con la pieza elegida');
  afirmar(/anclada/.test(await kit.texto('[data-prueba="banco-estado"]')), 'y el panel dice «anclada a la mesa»');
  await kit.captura('anclado-al-banco');
  await kit.tocar('[data-prueba="anclar-banco"]');
  afirmar((await kit.estado()).grafo.anclaBanco === undefined, 'el mismo botón la suelta («Quitar del banco»)');
  await kit.tocar('[data-prueba="anclar-banco"]');
  afirmar((await kit.estado()).grafo.anclaBanco === bisagra, 'y se vuelve a anclar');

  // 6 · Deshacer lo deshace todo, paso a paso, y rehacer lo devuelve igual.
  const final = JSON.stringify((await kit.estado()).grafo);
  let pasos = 0;
  for (let i = 0; i < 30; i++) {
    if (await page.locator('[data-prueba="deshacer"]').isDisabled()) break;
    await kit.tocar('[data-prueba="deshacer"]');
    pasos++;
  }
  e = await kit.estado();
  afirmar(e.grafo.piezas.length === 0, `deshacer ${pasos} veces vuelve al taller vacío (ajustes incluidos)`);
  for (let i = 0; i < pasos; i++) await kit.tocar('[data-prueba="rehacer"]');
  afirmar(JSON.stringify((await kit.estado()).grafo) === final, 'rehacer devuelve exactamente el mismo vehículo (grupo, modo, posiciones y ancla)');
  res.pasosDeshacer = pasos;
  res.uid = { bisagra, puerta };
  return { bisagra, puerta };
}

async function manejo(kit, page, tactil, res, servidor) {
  await page.evaluate(() => {
    window.__teclas = [];
    window.addEventListener('keydown', (ev) => window.__teclas.push({ code: ev.code, prevenida: ev.defaultPrevented }));
  });
  // Un vehículo de solo puerta y bisagra (sin motor) entra en manejo si el actuador tiene grupo: `puedeManejarse` lo acepta desde ACTUADORES (BL-T4-T2-CIERRE).
  await kit.tocar('[data-prueba="probar"]');
  await page.waitForFunction(() => window.__blocky.estado().modo === 'manejo', null, { timeout: 15000 });
  afirmar((await kit.estado()).modo === 'manejo', 'un vehículo de solo bisagra y puerta, con su grupo, entra en manejo para probar el mecanismo');
  await kit.tocar('[data-prueba="volver"]');
  await page.waitForFunction(() => window.__blocky.estado().modo === 'taller', null, { timeout: 10000 });
  res.soloMecanismoEntraEnManejo = true;
  // Se importa el carro con puerta de los ejemplos (con motor, ruedas, bisagra en el grupo 1 y una cámara).
  await kit.tocar('[data-prueba="planos"]');
  await page.setInputFiles('.bl-planos__importar input', { name: 'carro-con-puerta.json', mimeType: 'application/json', buffer: Buffer.from(servidor.puertaJson) });
  await page.waitForFunction((n) => window.__blocky.estado().grafo.piezas.length === n, servidor.puertaPiezas, { timeout: 10000 });
  const cerrar = page.locator('[data-accion="cerrar-planos"]');
  if (await cerrar.isVisible()) await kit.tocar('[data-accion="cerrar-planos"]');
  await kit.tocar('[data-prueba="probar"]');
  await page.waitForFunction(() => window.__blocky.estado().modo === 'manejo', null, { timeout: 15000 });
  await esperar(800);
  afirmar((await kit.estado()).modo === 'manejo', 'con el carro con puerta, modo manejo');
  afirmar(!(await page.locator('[data-prueba="panel-motor"]').isVisible()), 'al probar, el panel «Ajustar» se cierra y no tapa los controles (esto fallaba: quedaba encima del freno)');
  res.uidPuerta = (await kit.estado()).grafo.piezas.find((p) => p.tipo === 'bisagra-motor').uid;

  const fps = await page.evaluate(() => {
    const e = document.querySelector('[data-prueba="fps"]');
    return { visible: !!e.offsetParent, n: Number(e.dataset.fps), texto: e.textContent.replace(/\s+/g, ' ').trim() };
  });
  afirmar(fps.visible && fps.n > 0, `el medidor de FPS sigue a la vista al probar («${fps.texto}»)`);
  const hud = await page.locator('[data-prueba="camara-activa"]');
  afirmar(await hud.isVisible(), 'el HUD dice qué cámara está activa');
  afirmar(/Persecución \(1 de 2\)/.test(await hud.innerText()), `y empieza en la de persecución («${(await hud.innerText()).trim()}»)`);

  // Teclado (laptop) o botones en pantalla (teléfono).
  if (!tactil) {
    await page.keyboard.down('Digit1');
    await page.keyboard.up('Digit1');
    await page.keyboard.press('Numpad1');
    const teclas = await page.evaluate(() => window.__teclas);
    afirmar(teclas.filter((t) => t.code === 'Digit1' || t.code === 'Numpad1').every((t) => t.prevenida), 'las teclas 1 (fila superior y numérico) se atienden como acción del grupo 1, no como teclas de la página');
    await page.keyboard.press('KeyC');
    await esperar(250);
    const t1 = (await hud.innerText()).trim();
    afirmar(/Cámara 1 \(2 de 2\)/.test(t1), `C pasa a la cámara de la pieza («${t1}»)`);
    await kit.captura('camara-de-la-pieza');
    await page.keyboard.press('KeyC');
    await esperar(250);
    afirmar(/Persecución \(1 de 2\)/.test((await hud.innerText()).trim()), 'otra C da la vuelta a la persecución');
    res.teclasRecibidas = (await page.evaluate(() => window.__teclas)).map((t) => `${t.code}${t.prevenida ? '' : '*'}`).join(' ');
  } else {
    const acciones = await page.locator('[data-prueba="acciones"]');
    afirmar(await acciones.isVisible(), 'aparecen los botones de acción en pantalla');
    const botones = await page.evaluate(() => [...document.querySelectorAll('[data-prueba="acciones"] button')].map((b) => ({ id: b.dataset.prueba, w: b.getBoundingClientRect().width, h: b.getBoundingClientRect().height, texto: b.textContent })));
    afirmar(JSON.stringify(botones.map((b) => b.id)) === JSON.stringify(['accion-grupo-1', 'accion-camara']), `un botón por grupo usado y uno de cámara (${botones.map((b) => b.id).join(', ')})`);
    afirmar(botones.every((b) => b.w >= 43.5 && b.h >= 43.5), `de al menos 44 px (${botones.map((b) => `${Math.round(b.w)}×${Math.round(b.h)}`).join(', ')})`);
    // Que no tapen el joystick ni el botón de freno.
    const solapa = await page.evaluate(() => {
      const r = (s) => document.querySelector(s)?.getBoundingClientRect();
      const a = r('[data-prueba="acciones"]');
      const otros = ['.bl-joystick:not(.bl-joystick--vuelo)', '[data-prueba="freno"]'].map((s) => [s, r(s)]).filter(([, b]) => b && b.width > 0);
      return otros.filter(([, b]) => !(a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom)).map(([s]) => s);
    });
    afirmar(solapa.length === 0, `los botones de acción no tapan el joystick ni el freno (${solapa.join(', ') || 'sin choques'})`);
    await kit.captura('botones-de-accion');
    // El dedo sobre «1» mantiene el grupo; al levantarlo vuelve a 0.
    const cdp = await page.context().newCDPSession(page);
    const caja = await page.locator('[data-prueba="accion-grupo-1"]').boundingBox();
    const punto = { x: caja.x + caja.width / 2, y: caja.y + caja.height / 2, id: 3 };
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [punto] });
    await esperar(150);
    afirmar((await page.locator('[data-prueba="accion-grupo-1"]').getAttribute('aria-pressed')) === 'true', 'con el dedo encima, el botón del grupo 1 queda presionado');
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await esperar(150);
    afirmar((await page.locator('[data-prueba="accion-grupo-1"]').getAttribute('aria-pressed')) === 'false', 'al levantar el dedo vuelve a 0');
    // Un dedo que sale del botón también suelta.
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [punto] });
    await esperar(100);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
    await esperar(150);
    afirmar((await page.locator('[data-prueba="accion-grupo-1"]').getAttribute('aria-pressed')) === 'false', 'si el toque se cancela, el grupo vuelve a 0');
    await kit.tocar('[data-prueba="accion-camara"]');
    await esperar(300);
    const t1 = (await hud.innerText()).trim();
    afirmar(/Cámara 1 \(2 de 2\)/.test(t1), `el botón «Cám.» pasa a la cámara de la pieza («${t1}»)`);
    await kit.captura('camara-de-la-pieza');
    await kit.tocar('[data-prueba="accion-camara"]');
    await esperar(300);
    afirmar(/Persecución \(1 de 2\)/.test((await hud.innerText()).trim()), 'otro toque da la vuelta a la persecución');
  }
}

async function hudMecanismos(kit, page, res, bisagra) {
  // Sin la física de los actuadores, la telemetría trae lo que la página pone: un actuador que avanza y luego se atasca, y un eje del banco.
  await page.evaluate((uid) => {
    window.__telemetriaFalsa = {
      actuadores: [{ uid, unidad: 'grados', posicion: 37.4, objetivo: 90, velocidad: 40, esfuerzo: 120, esfuerzoMax: 200, llego: false }],
      ejesBanco: [{ uid, rpm: 3200, parNm: 142.5, potenciaKW: 47.75 }],
    };
  }, bisagra);
  await esperar(500);
  const linea = await page.evaluate(() => {
    const l = document.querySelector('[data-prueba="linea-actuador"]');
    return l ? { texto: l.textContent.replace(/\s+/g, ' ').trim(), grupo: l.dataset.grupo, llego: l.dataset.llego, mueve: l.dataset.mueve } : null;
  });
  afirmar(!!linea && /37/.test(linea.texto) && /°/.test(linea.texto) && /90/.test(linea.texto), `el HUD muestra la posición del actuador en ° y adónde va («${linea?.texto}»)`);
  afirmar(linea.grupo === '1' && linea.llego === 'false' && /en camino/.test(linea.texto) && linea.mueve.length > 20, 'con su grupo, «en camino» y qué lo mueve');
  const banco = await page.evaluate(() => {
    const t = document.querySelector('[data-prueba="panel-banco"]');
    return t ? { texto: t.textContent.replace(/\s+/g, ' ').trim(), campos: [...t.querySelectorAll('[data-campo]')].map((c) => c.dataset.campo), mueve: [...t.querySelectorAll('[data-mueve]')].length } : null;
  });
  afirmar(!!banco && /3\.?200/.test(banco.texto) && /rpm/.test(banco.texto) && /N·m/.test(banco.texto) && /kW/.test(banco.texto), `el panel del banco muestra rpm, N·m y kW («${banco?.texto}»)`);
  afirmar(banco.campos.length === 3 && banco.mueve === 3, 'cada medida dice qué la sube o la baja');
  await kit.captura('hud-mecanismos-y-banco');

  // Atascado: sin fuerza (rojo) tras 400 ms, con su cifra, y la pieza resaltada (evento al dibujo).
  await page.evaluate((uid) => {
    window.__resaltos = [];
    document.addEventListener('bl:resaltar-piezas', (e) => window.__resaltos.push(JSON.stringify(e.detail.piezas)));
    window.__telemetriaFalsa = { actuadores: [{ uid, unidad: 'grados', posicion: 38, objetivo: 90, velocidad: 0, esfuerzo: 200, esfuerzoMax: 200, esfuerzoPedido: 248, llego: false }] };
  }, bisagra);
  await esperar(900);
  const aviso = await page.evaluate(() => {
    const a = document.querySelector('[data-prueba="aviso-mecanismo"][data-tipo="sin-fuerza"]');
    return a ? { texto: a.textContent.trim(), rojo: a.classList.contains('bl-alerta--rojo'), mueve: a.dataset.mueve } : null;
  });
  afirmar(!!aviso && aviso.rojo && /Falta fuerza en/.test(aviso.texto) && /necesitas 248 N·m/.test(aviso.texto) && /tienes 200 N·m/.test(aviso.texto), `el aviso «sin fuerza» sale en rojo con sus cifras («${aviso?.texto}»)`);
  afirmar(aviso.mueve.length > 20, 'y dice qué lo sube o lo baja');
  const resaltos = await page.evaluate(() => window.__resaltos);
  afirmar(resaltos.some((r) => r.includes(bisagra) && r.includes('rojo')), 'la pieza se resalta en rojo en el visor');
  await kit.captura('aviso-sin-fuerza');
  // Sin energía (amarillo) y objetivo recortado.
  await page.evaluate((uid) => {
    window.__telemetriaFalsa = { actuadores: [{ uid, unidad: 'grados', posicion: 12, objetivo: 90, velocidad: 0, esfuerzo: 0, esfuerzoMax: 200, llego: false }] };
  }, bisagra);
  await esperar(1100);
  const sinEnergia = await page.evaluate(() => document.querySelector('[data-prueba="aviso-mecanismo"][data-tipo="sin-energia"]')?.textContent.trim() ?? null);
  afirmar(/no recibe energía/.test(sinEnergia ?? ''), `el aviso «sin energía» sale cuando está quieto sin empujar («${sinEnergia}»)`);
  // Se apaga solo al volver a moverse.
  await page.evaluate((uid) => {
    window.__telemetriaFalsa = { actuadores: [{ uid, unidad: 'grados', posicion: 60, objetivo: 90, velocidad: 45, esfuerzo: 60, esfuerzoMax: 200, llego: false }] };
  }, bisagra);
  await esperar(500);
  afirmar((await page.locator('[data-prueba="aviso-mecanismo"]').count()) === 0, 'los avisos se apagan cuando el mecanismo vuelve a moverse');
  await page.evaluate(() => (window.__telemetriaFalsa = undefined));
}

async function correr(browser, nombre, opciones, tactil, servidor) {
  console.log(`\n== ${nombre} ==`);
  const res = resultados[nombre];
  const ctx = await browser.newContext(opciones);
  const page = await ctx.newPage();
  await require('./en-piezas.cjs')(page); // F20: la paleta a la vista
  page.on('pageerror', (e) => resultados.errores.push(`${nombre}: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') resultados.errores.push(`${nombre} consola: ${m.text()}`);
  });
  try {
    await page.goto(URL_TALLER);
    await page.waitForFunction(() => window.__blocky, null, { timeout: 60000 });
    const kit = crearKit(page, nombre, tactil);
    console.log('— A · taller —');
    await taller(kit, page, tactil, res);
    console.log('— B · manejo: teclas, botones y cámaras —');
    await manejo(kit, page, tactil, res, servidor);
    console.log('— C · HUD de mecanismos y banco (telemetría puesta a mano) —');
    await hudMecanismos(kit, page, res, res.uidPuerta);
  } catch (err) {
    console.error(err);
    await page.screenshot({ path: path.join(CAPTURAS, `${nombre}-FALLA.jpg`), type: 'jpeg', quality: 70 }).catch(() => {});
    throw err;
  } finally {
    await ctx.close();
  }
}

(async () => {
  fs.mkdirSync(CAPTURAS, { recursive: true });
  for (const f of fs.readdirSync(CAPTURAS)) if (f.endsWith('.jpg')) fs.unlinkSync(path.join(CAPTURAS, f));
  const servidor = await servir();
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  let ok = true;
  try {
    const solo = process.env.SOLO;
    if (!solo || solo === 'laptop') await correr(browser, 'laptop', { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 }, false, servidor);
    if (!solo || solo === 'telefono') await correr(browser, 'telefono', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, true, servidor);
  } catch (e) {
    ok = false;
  } finally {
    await browser.close();
    await servidor.close();
  }
  console.log('\nResultados:', JSON.stringify(resultados, null, 2));
  fs.writeFileSync(path.join(CAPTURAS, 'resultados.json'), JSON.stringify(resultados, null, 2));
  if (!ok || resultados.errores.length) process.exit(1);
})();
