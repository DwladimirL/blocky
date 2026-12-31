// BL-T3-PANEL de punta a punta en Chromium (Playwright), en laptop (1280 × 800, ratón) y en teléfono (390 × 844, toque emulado):
//   A · Taller: colocar un motor de cilindros, armarlo de 4 cilindros con la herramienta «Ajustar», cambiar un diámetro viendo ▲▼ antes de aplicar,
//       elegir acero, deshacer y rehacer todo, guardar el plano y cargarlo de nuevo.
//   B · Vuelo: importar el cohete de referencia, lanzarlo hasta vaciar la batería y mirar el HUD (aviso «Quedan N s» → «Batería vacía»,
//       empuje/peso escondido con 0 Wh, inclinación, altitud alcanzada junto a la estimada «si vuela recto», alto del HUD que no cambia con 3 cifras).
// Capturas en tests/capturas/panel/. Uso: node tests/e2e/panel.cjs   (no hace falta construir: levanta Vite en modo desarrollo).
//
// `PIEZA_MOTOR_CILINDROS` todavía no está en `CATALOGO_BASE` (lo suma BL-T3-TREN): un plugin de Vite la agrega al catálogo del navegador solo si falta, y
// baja la capacidad de las baterías a 25 Wh para que el cohete las vacíe en unos segundos. Nada de esto toca el código del juego.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const hojasF9 = require('./f9-hojas.cjs');
const { cerrarHoja } = hojasF9;

const RAIZ = path.resolve(__dirname, '..', '..');
const CAPTURAS = path.join(RAIZ, 'tests', 'capturas', 'panel');
const PUERTO = 4183;
const URL_TALLER = `http://127.0.0.1:${PUERTO}/`;
const URL_PLATAFORMA = `http://127.0.0.1:${PUERTO}/?escenario=plataforma-lanzamiento`;
const BATERIA_WH = 25;
const ALTITUD_OBJETIVO_M = 25;
const LIMITE_MS = 120000;
const resultados = { laptop: {}, telefono: {}, errores: [] };

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

function afirmar(cond, msg) {
  if (!cond) throw new Error('FALLA: ' + msg);
  console.log('  ✓ ' + msg);
}

/** Suma el motor de cilindros al catálogo si todavía no está, y baja las baterías (solo en el navegador de esta prueba). */
function pluginCatalogo() {
  return {
    name: 'panel-catalogo-de-prueba',
    enforce: 'pre',
    transform(codigo, id) {
      if (!id.replace(/\\/g, '/').endsWith('/src/catalogo/piezas-base.ts')) return null;
      const anexo = `
import { PIEZA_MOTOR_CILINDROS as __MOTOR } from './motor/pieza';
CATALOGO_BASE.piezas = [
  ...CATALOGO_BASE.piezas.map((p) => (p.id === 'bateria' ? { ...p, stats: p.stats.map((s) => (s.clave === 'capacidad' ? { ...s, valor: ${BATERIA_WH} } : s)), energia: { ...p.energia, capacidadWh: ${BATERIA_WH} } } : p)),
  ...(CATALOGO_BASE.piezas.some((p) => p.id === __MOTOR.id) ? [] : [__MOTOR]),
];
`;
      return { code: codigo + anexo, map: null };
    },
  };
}

/** Vite en modo desarrollo y el cohete de referencia ya serializado. */
async function servir() {
  const { createServer } = await import('vite');
  const servidor = await createServer({ root: RAIZ, logLevel: 'error', plugins: [pluginCatalogo()], server: { port: PUERTO, strictPort: true, host: '127.0.0.1' } });
  await servidor.listen();
  const serial = await servidor.ssrLoadModule('/src/vehiculo/serializacion.ts');
  const ayudas = await servidor.ssrLoadModule('/tests/unit/cohete/ayudas.ts');
  const grafo = ayudas.cohete();
  return { servidor, cohetesJson: JSON.stringify(serial.serializarGrafo({ ...grafo, nombre: 'Cohete de prueba' })), piezas: grafo.piezas.length };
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
      // Chromium sin GPU deja un rectángulo gris sobre el lienzo cuando una hoja con scroll cambia de alto: sin scroll durante la captura, sale completo.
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
      if (tactil && (await paletaALaVista(page, sel))) return;
      if (tactil) await page.tap(sel);
      else await page.click(sel);
      await esperar(180);
    },
    async tocarEn(p) {
      if (tactil) await page.touchscreen.tap(p.x, p.y);
      else await page.mouse.click(p.x, p.y);
      await esperar(250);
    },
    texto: (sel) => page.locator(sel).first().innerText(),
  };
}

const motorDe = (e) => e.grafo.piezas.find((p) => p.tipo === 'motor-cilindros');

/** Mueve un deslizador del panel como lo hace el dedo o el ratón: `input` mientras arrastra (vista previa) y `change` al soltar (aplicar). */
async function deslizar(page, campo, valor, soltar) {
  await page.evaluate(
    ([c, v, s]) => {
      const r = document.querySelector(`[data-prueba="motor-${c}"] input`);
      r.value = String(v);
      r.dispatchEvent(new Event('input', { bubbles: true }));
      if (s) r.dispatchEvent(new Event('change', { bubbles: true }));
    },
    [campo, valor, soltar],
  );
  await esperar(200);
}

async function taller(kit, page, tactil, res) {
  // 1 · El motor en la paleta, con su ícono, y el tanque con el suyo (en vez del rombo de «sin ícono»).
  const iconos = await page.evaluate(() => ({
    motor: document.querySelector('[data-prueba="pieza-motor-cilindros"] span')?.textContent ?? null,
    tanque: document.querySelector('[data-prueba="pieza-tanque-combustible"] span')?.textContent ?? null,
  }));
  afirmar(iconos.motor && iconos.motor !== '◆', `el motor de cilindros tiene ícono propio («${iconos.motor}»)`);
  afirmar(iconos.tanque && iconos.tanque !== '◆' && iconos.tanque.includes('⛽'), `el tanque tiene ícono propio («${iconos.tanque}»), no el rombo de sin ícono`);
  await kit.captura('paleta-con-motor');

  // 2 · Un bloque de base y, encima, el motor de cilindros (su punto «base» se une a la cara de arriba del bloque).
  const colocar = async (idPieza, apuntar) => {
    await kit.tocar(`[data-prueba="pieza-${idPieza}"]`);
    const p = await apuntar();
    if (tactil) {
      await kit.tocarEn(p);
      await page.tap('[data-prueba="confirmar"]');
      await esperar(250);
    } else {
      await page.mouse.move(p.x, p.y, { steps: 3 });
      await esperar(200);
      await page.mouse.click(p.x, p.y);
      await esperar(250);
    }
    await kit.tocar(`[data-prueba="pieza-${idPieza}"]`);
  };
  await colocar('bloque', () => kit.suelo(-0.25, 0.25));
  let e = await kit.estado();
  const uidBloque = e.grafo.piezas[0].uid;
  await colocar('motor-cilindros', () => kit.enPantalla(uidBloque, 'y+'));
  e = await kit.estado();
  afirmar(e.grafo.piezas.length === 2 && !!motorDe(e), 'un bloque de base y un motor de cilindros encima');
  afirmar(e.grafo.uniones.length === 1, 'unidos por un punto de unión');
  const uid = motorDe(e).uid;
  const masa0 = e.hoja.masa.valor;

  // 3 · La herramienta «Ajustar»: elegir el motor abre el panel con sus cilindros.
  await abrirHoja(page, tactil, 'ajustar', uid);
  afirmar(await page.locator('[data-prueba="panel-motor"]').isVisible(), 'el panel del motor se abre al elegir el motor');
  const n0 = await kit.texto('[data-prueba="n-cilindros"]');
  afirmar(/^4 de /.test(n0), `el motor base trae 4 cilindros («${n0}»)`);
  // Zona de toque de cada control del panel: al menos --bl-toque-min (44 px).
  const chicos = await page.evaluate(() => {
    const min = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--bl-toque-min')) || 44;
    const botones = [...document.querySelectorAll('[data-prueba="panel-motor"] button, [data-prueba="panel-motor"] input[type=range]')].filter((b) => b.offsetParent);
    return { min, n: botones.length, malos: botones.filter((b) => b.getBoundingClientRect().height < min - 0.5 || b.getBoundingClientRect().width < min - 0.5).map((b) => `${b.dataset.prueba ?? b.getAttribute('aria-label')} ${Math.round(b.getBoundingClientRect().width)}×${Math.round(b.getBoundingClientRect().height)}`) };
  });
  afirmar(chicos.n >= 8 && chicos.malos.length === 0, `los ${chicos.n} controles del panel miden al menos ${chicos.min} px (${chicos.malos.join(', ') || 'ninguno chico'})`);
  await kit.captura('panel-motor');

  // 4 · Armar un motor de 4 cilindros: quitar dos y volver a sumarlos (cada paso se puede deshacer).
  await kit.tocar('[data-prueba="menos-cilindros"]');
  await kit.tocar('[data-prueba="menos-cilindros"]');
  e = await kit.estado();
  afirmar(motorDe(e).motor?.cilindros.length === 2, 'con dos «−», el motor tiene 2 cilindros');
  await kit.tocar('[data-prueba="mas-cilindros"]');
  await kit.tocar('[data-prueba="mas-cilindros"]');
  e = await kit.estado();
  afirmar(motorDe(e).motor?.cilindros.length === 4, `con dos «+», otra vez 4 cilindros (posiciones ${motorDe(e).motor.cilindros.map((c) => c.posicionMm).join(', ')} mm)`);
  const vistaAntes = await kit.texto('[data-prueba="motor-vista"]');
  afirmar(/cm³/.test(vistaAntes) && /N·m/.test(vistaAntes) && /kW/.test(vistaAntes) && /rpm/.test(vistaAntes) && /L\/h/.test(vistaAntes) && /kg/.test(vistaAntes), 'la vista previa trae cilindrada, par, potencia, rpm, consumo y masa, cada una con su unidad');
  const filas = await page.evaluate(() => [...document.querySelectorAll('[data-prueba="motor-vista"] .bl-motor__fila')].map((f) => ({ clave: f.dataset.clave, mueve: f.dataset.mueve })));
  afirmar(filas.length === 6 && filas.every((f) => f.mueve && f.mueve.length > 20), `las 6 filas dicen qué las sube o las baja (${filas.map((f) => f.clave).join(', ')})`);
  const masaMotor4 = e.hoja.masa.valor;

  // 5 · Cambiar el diámetro del primer cilindro: se ve ▲▼ ANTES de aplicar y el grafo no cambia hasta soltar.
  // Con dos «+» queda elegido el cilindro 4; se vuelve al 1 con su botón numerado.
  await kit.tocar('[data-prueba="cilindro-0"]');
  const d0 = motorDe(e).motor.cilindros[0].diametroMm;
  const objetivo = d0 + 10;
  const grafoAntes = JSON.stringify(e.grafo);
  await deslizar(page, 'diametroMm', objetivo, false);
  const previa = await kit.texto('[data-prueba="motor-vista"]');
  afirmar(/[▲▼]/.test(previa), `arrastrando el diámetro a ${objetivo} mm ya se ven las flechas ▲▼ de la vista previa`);
  afirmar(JSON.stringify((await kit.estado()).grafo) === grafoAntes, 'y el vehículo todavía no cambió (solo es vista previa)');
  await kit.captura('diametro-vista-previa');
  await deslizar(page, 'diametroMm', objetivo, true);
  e = await kit.estado();
  afirmar(motorDe(e).motor.cilindros[0].diametroMm === objetivo, `al soltar se aplica: diámetro del cilindro 1 = ${objetivo} mm (antes ${d0} mm)`);
  const masaGordo = e.hoja.masa.valor;
  afirmar(masaGordo > masaMotor4, `un cilindro más ancho pesa más: ${masaMotor4.toFixed(1)} → ${masaGordo.toFixed(1)} kg`);
  // El mismo cambio con el botón «+» (también con teclado): un paso del campo.
  await kit.tocar('[data-prueba="motor-diametroMm"] .bl-forma__mas');
  e = await kit.estado();
  afirmar(motorDe(e).motor.cilindros[0].diametroMm > objetivo, `el botón «+» sube un paso más: ${motorDe(e).motor.cilindros[0].diametroMm} mm`);
  await kit.captura('diametro-aplicado');

  // 6 · Un material para la pieza: acero (más denso, más fuerte). Con ratón se mira al pasar y se aplica al hacer clic; con el dedo, el primer toque mira y «Aplicar» aplica.
  const masaAntesAcero = e.hoja.masa.valor;
  const materialAntes = motorDe(e).material ?? motorDe(e).motor?.material ?? 'de fábrica';
  const chip = '[data-prueba="material-acero"]';
  if (tactil) {
    await page.tap(chip);
    await esperar(250);
    afirmar(await page.locator('[data-prueba="aplicar-material"]').isVisible(), 'con el dedo, el primer toque en «Acero» solo lo mira y ofrece «Aplicar acero»');
    afirmar((await kit.estado()).grafo.piezas.find((p) => p.uid === uid).material !== 'acero', 'y todavía no lo aplicó');
    await kit.captura('material-vista-previa');
    await page.tap('[data-prueba="aplicar-material"]');
  } else {
    await page.hover(chip);
    await esperar(250);
    afirmar(/kg/.test(await kit.texto('[data-prueba="motor-vista"]')), 'con el ratón encima de «Acero» la vista previa ya muestra la masa y lo que aguanta');
    afirmar((await kit.estado()).grafo.piezas.find((p) => p.uid === uid).material !== 'acero', 'y todavía no lo aplicó');
    await kit.captura('material-vista-previa');
    await page.click(chip);
  }
  await esperar(250);
  e = await kit.estado();
  afirmar(e.grafo.piezas.find((p) => p.uid === uid).material === 'acero', `el material elegido es acero (antes: ${materialAntes})`);
  afirmar(e.hoja.masa.valor !== masaAntesAcero, `la masa cambió con el material: ${masaAntesAcero.toFixed(1)} → ${e.hoja.masa.valor.toFixed(1)} kg`);
  await kit.captura('acero-aplicado');
  const final = JSON.stringify(e.grafo);
  const masaFinal = e.hoja.masa.valor;

  // 7 · Deshacer y rehacer cubren todo: vuelven al taller vacío y de nuevo al mismo motor, con el mismo acero.
  let pasos = 0;
  for (let i = 0; i < 20; i++) {
    if (await page.locator('[data-prueba="deshacer"]').isDisabled()) break;
    await kit.tocar('[data-prueba="deshacer"]');
    pasos++;
  }
  e = await kit.estado();
  afirmar(e.grafo.piezas.length === 0, `deshacer ${pasos} veces (2 piezas + los ajustes) vuelve al taller vacío`);
  for (let i = 0; i < pasos; i++) await kit.tocar('[data-prueba="rehacer"]');
  e = await kit.estado();
  afirmar(JSON.stringify(e.grafo) === final, 'rehacer devuelve exactamente el mismo vehículo (4 cilindros, diámetro nuevo y acero)');
  afirmar(Math.abs(e.hoja.masa.valor - masaFinal) < 1e-9, `con la misma masa: ${masaFinal.toFixed(1)} kg`);
  await kit.captura('rehecho');
  res.pasosDeshacer = pasos;

  // 8 · Guardar el plano, recargar la página y cargarlo: el motor y el acero vuelven iguales.
  await kit.tocar('[data-prueba="planos"]');
  await page.fill('[data-prueba="nombre-plano"]', 'Motor de prueba');
  await kit.tocar('[data-prueba="guardar-plano"]');
  await page.waitForSelector('[data-prueba="plano"]');
  await kit.tocar('[data-accion="cerrar-planos"]');
  const guardado = JSON.stringify((await kit.estado()).grafo);
  afirmar(guardado.includes('"motor"') && guardado.includes('"acero"'), 'el plano guardado trae los cilindros y el material');
  await page.reload();
  await page.waitForFunction(() => window.__blocky);
  await responderRecuperar(page, tactil);
  await kit.tocar('[data-prueba="planos"]');
  await page.waitForSelector('[data-prueba="plano"]');
  await kit.tocar('[data-prueba="cargar-plano"]');
  await esperar(500);
  e = await kit.estado();
  afirmar(JSON.stringify(e.grafo.piezas) === JSON.stringify(JSON.parse(guardado).piezas), 'el plano cargado, tras recargar la página, tiene el mismo motor y el mismo acero');
  afirmar(Math.abs(e.hoja.masa.valor - masaFinal) < 1e-9, `y la misma masa (${e.hoja.masa.valor.toFixed(1)} kg)`);
  await kit.captura('plano-cargado');
  res.masaFabricaKg = Math.round(masa0 * 10) / 10;
  res.masaFinalKg = Math.round(masaFinal * 10) / 10;
  res.cilindros = motorDe(e).motor.cilindros.length;
  res.diametroCilindro1Mm = motorDe(e).motor.cilindros[0].diametroMm;
  res.material = motorDe(e).material;
}

/** Espera (sin pasarse del tiempo) a que `cond(estado)` sea verdad; llama a `cada(estado)` en cada vuelta. */
async function esperarA(kit, cond, cada) {
  const t0 = Date.now();
  while (Date.now() - t0 < LIMITE_MS) {
    const e = await kit.estado();
    if (e.telemetria && cada) await cada(e);
    if (e.telemetria && cond(e)) return e;
    await esperar(100);
  }
  throw new Error('FALLA: se acabó el tiempo esperando');
}

const hud = (page) =>
  page.evaluate(() => {
    const v = document.querySelector('[data-prueba="hud-vuelo"]');
    const r = v.getBoundingClientRect();
    const t = (s) => v.querySelector(s)?.textContent?.replace(/\s+/g, ' ').trim() ?? null;
    return {
      visible: !v.hidden,
      alto: r.height,
      cifras: t('[data-prueba="cifras-vuelo"]'),
      apogeo: t('[data-prueba="apogeo-vuelo"]'),
      alcanzada: t('.bl-vuelo__alcanzada'),
      estimada: t('.bl-vuelo__estimada'),
      aviso: t('[data-prueba="aviso-energia"]'),
      tipoAviso: v.querySelector('[data-prueba="aviso-energia"]')?.dataset.tipo ?? null,
    };
  });

async function vuelo(kit, page, tactil, res, datos) {
  // Importar el cohete de referencia desde un archivo de planos.
  await (tactil ? page.tap('[data-prueba="planos"]') : page.click('[data-prueba="planos"]'));
  await page.setInputFiles('.bl-planos__importar input', { name: 'cohete-prueba.json', mimeType: 'application/json', buffer: Buffer.from(datos.cohetesJson) });
  await page.waitForFunction((n) => window.__blocky.estado().grafo.piezas.length === n, datos.piezas, { timeout: 10000 });
  afirmar((await kit.estado()).grafo.piezas.length === datos.piezas, `cohete importado desde archivo (${datos.piezas} piezas)`);
  await page.waitForSelector('[data-prueba="planos"]', { state: 'visible' });
  const cerrar = page.locator('[data-accion="cerrar-planos"]');
  if (await cerrar.isVisible()) await kit.tocar('[data-accion="cerrar-planos"]');
  await (tactil ? page.tap('[data-prueba="probar"]') : page.click('[data-prueba="probar"]'));
  await esperar(700);
  afirmar((await kit.estado()).modo === 'manejo', 'modo manejo en la plataforma de lanzamiento');
  const wh0 = (await kit.estado()).balance.cargaTotalWh;
  afirmar(Math.abs(wh0 - 2 * BATERIA_WH) < 1, `baterías llenas: ${wh0.toFixed(0)} Wh`);

  // El mando: teclado en el laptop, joystick con el dedo en el teléfono.
  let mando;
  if (!tactil) {
    let w = false;
    mando = async (empuje) => {
      if (empuje && !w) await page.keyboard.down('KeyW');
      if (!empuje && w) await page.keyboard.up('KeyW');
      w = empuje;
    };
  } else {
    const j = await page.locator('[data-prueba="joystick"]').boundingBox();
    const dedo = { x: j.x + j.width / 2, y: j.y + j.height / 2 - (j.width / 2) * 0.9, id: 7 };
    const cdp = await page.context().newCDPSession(page);
    let abierto = false;
    mando = async (empuje) => {
      if (!empuje) {
        if (abierto) await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        abierto = false;
        return;
      }
      await cdp.send('Input.dispatchTouchEvent', { type: abierto ? 'touchMove' : 'touchStart', touchPoints: [dedo] });
      abierto = true;
    };
  }

  // Antes de despegar: la barra dice cuánto empuje a pleno queda, y el empuje/peso se ve.
  let h = await hud(page);
  afirmar(h.visible && /Quedan \d+ (min|s)/.test(h.aviso ?? ''), `con la batería llena la barra dice «${h.aviso}»`);
  afirmar(/Empuje/.test(h.cifras ?? ''), 'con energía se ve el empuje / peso');
  afirmar(/Inclinación/.test(h.cifras ?? '') && /°/.test(h.cifras ?? ''), `la inclinación sale en grados («${h.cifras}»)`);
  const altos = [h.alto];
  await kit.captura('hud-en-la-plataforma');

  // Despegar y subir.
  let maxAlt = 0;
  const vistoQuedan = new Set();
  const seguir = async (e) => {
    maxAlt = Math.max(maxAlt, e.telemetria.altitudM);
    const hh = await hud(page);
    altos.push(hh.alto);
    if (hh.tipoAviso === 'quedan' && hh.aviso) vistoQuedan.add(hh.aviso);
  };
  await mando(true);
  await esperarA(kit, (e) => e.telemetria.altitudM > ALTITUD_OBJETIVO_M, seguir);
  h = await hud(page);
  afirmar(/Alcanzada/.test(h.alcanzada ?? '') && /Si vuela recto/.test(h.estimada ?? ''), `el HUD muestra «${h.alcanzada}» junto a «${h.estimada}»`);
  afirmar(/≈/.test(h.estimada ?? '') && !/≈/.test(h.alcanzada ?? ''), 'la estimada lleva «≈» y la alcanzada, medida, no');
  await kit.captura('hud-subiendo');

  // Seguir empujando hasta vaciar la batería.
  const vacio = await esperarA(kit, (e) => e.balance.cargaTotalWh <= 0.05, seguir);
  await esperar(400);
  h = await hud(page);
  await kit.captura('hud-bateria-vacia');
  afirmar(h.tipoAviso === 'vacia' && /Batería vacía/.test(h.aviso ?? ''), `con 0 Wh la barra dice «${h.aviso}»`);
  afirmar(vistoQuedan.size > 0, `antes se vio «${[...vistoQuedan][0]}» bajar (${vistoQuedan.size} valores distintos)`);
  afirmar(!/Empuje/.test(h.cifras ?? ''), 'con 0 Wh se esconde el empuje / peso');
  afirmar(!/Tiempo de empuje/.test(h.cifras ?? ''), 'y no aparece el tiempo de empuje');
  await mando(false);
  // Sigue subiendo por inercia, llega al punto más alto y cae: la altitud alcanzada se queda ahí y la estimada sigue a la vista para compararlas.
  let techo = maxAlt;
  const cae = await esperarA(
    kit,
    (e) => e.telemetria.altitudM < techo - 3,
    async (e) => {
      techo = Math.max(techo, e.telemetria.altitudM);
      await seguir(e);
    },
  );
  await esperar(400);
  h = await hud(page);
  const alcanzada = Number((h.alcanzada ?? '').replace(/[^0-9]/g, ''));
  afirmar(cae.telemetria.altitudM < techo - 3, `el cohete ya cae (${cae.telemetria.altitudM.toFixed(0)} m, techo ${techo.toFixed(0)} m)`);
  afirmar(alcanzada >= Math.floor(techo) - 2 && alcanzada <= techo + 25, `la altitud alcanzada se queda en el punto más alto (HUD ${alcanzada} m; techo visto ${techo.toFixed(0)} m)`);
  await kit.captura('hud-cayendo');

  // El alto del HUD no cambia con la velocidad o la altitud de tres, cuatro o cinco cifras (en vuelo y con lecturas puestas a propósito).
  const variacionVuelo = Math.max(...altos) - Math.min(...altos);
  const sintetico = await page.evaluate(async () => {
    const m = await import('/src/ui/hud-vuelo.ts');
    const hoja = window.__blocky.estado().hoja;
    const caja = document.querySelector('[data-prueba="hud-vuelo"]');
    const clon = caja.cloneNode(false);
    clon.removeAttribute('data-prueba');
    clon.hidden = false;
    clon.style.visibility = 'hidden';
    caja.after(clon);
    const altos = [];
    for (const [alt, vv] of [[9, 9.9], [99, 99.9], [100, 100.2], [999, -99.9], [18731, -150.3]]) {
      clon.innerHTML = m.htmlHudVuelo(m.datosVuelo({ telemetria: { altitudM: alt, inclinacionGrados: 12 }, velocidadVerticalMs: vv, altitudMaxM: alt, balance: { cargaTotalWh: 30, capacidadTotalWh: 50 }, hoja }));
      altos.push({ alt, vv, alto: clon.getBoundingClientRect().height });
    }
    clon.remove();
    return altos;
  });
  const variacionCifras = Math.max(...sintetico.map((s) => s.alto)) - Math.min(...sintetico.map((s) => s.alto));
  console.log(`  alto del HUD: en vuelo ${Math.min(...altos).toFixed(1)}–${Math.max(...altos).toFixed(1)} px; con lecturas de 1 a 5 cifras ${sintetico.map((s) => s.alto.toFixed(1)).join(' / ')} px`);
  afirmar(variacionCifras <= 1, `con velocidad de 1, 2 y 3 cifras y altitud de hasta 5 cifras el alto del HUD varía ${variacionCifras.toFixed(1)} px (máximo 1 px)`);
  afirmar(variacionVuelo <= 24, `durante todo el vuelo el alto del HUD varió ${variacionVuelo.toFixed(1)} px (el aviso de batería vacía reemplaza al de «Quedan», no suma una línea)`);
  res.altoHudVueloPx = [Math.round(Math.min(...altos)), Math.round(Math.max(...altos))];
  res.altoHudCifrasPx = Math.round(sintetico[0].alto);
  res.altitudMaxVistaM = Math.round(techo);
  res.altitudAlcanzadaHudM = alcanzada;
  res.estimadaHud = h.estimada;
  res.avisoFinal = h.aviso;
  res.energiaInicialWh = Math.round(wh0);
  res.energiaAlVaciarWh = Math.round(vacio.balance.cargaTotalWh * 100) / 100;
}

async function correr(browser, nombre, opciones, tactil, datos) {
  console.log(`\n== ${nombre} ==`);
  const res = resultados[nombre];
  const ctx = await browser.newContext(opciones);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => resultados.errores.push(`${nombre}: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') resultados.errores.push(`${nombre} consola: ${m.text()}`);
  });
  try {
    console.log('— A · taller: motor y material —');
    await page.goto(URL_TALLER);
    await page.waitForFunction(() => window.__blocky, null, { timeout: 60000 });
    const kit = crearKit(page, nombre, tactil);
    await kit.captura('taller-vacio');
    await taller(kit, page, tactil, res);
    console.log('— B · vuelo: HUD con la batería vacía —');
    await page.goto(URL_PLATAFORMA);
    await page.waitForFunction(() => window.__blocky, null, { timeout: 60000 });
    await vuelo(kit, page, tactil, res, datos);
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
  const datos = await servir();
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  let ok = true;
  try {
    const solo = process.env.SOLO;
    if (!solo || solo === 'laptop') await correr(browser, 'laptop', { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 }, false, datos);
    if (!solo || solo === 'telefono') await correr(browser, 'telefono', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, true, datos);
  } catch (e) {
    ok = false;
  } finally {
    await browser.close();
    await datos.servidor.close();
  }
  console.log('\nResultados:', JSON.stringify(resultados, null, 2));
  fs.writeFileSync(path.join(CAPTURAS, 'resultados.json'), JSON.stringify(resultados, null, 2));
  if (!ok || resultados.errores.length) process.exit(1);
})();
