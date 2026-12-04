// Ruedas técnicas y diagnóstico (BL-T4-RUEDAS, D-43, D-35) de punta a punta en Chromium (Playwright).
// 1) El carro de ejemplo con ruedas de 0,35 m y de 0,6 m: se importa como archivo (con `rueda` en cada pieza), se maneja con el teclado (W) a 1280 × 800
//    y con el joystick a 390 × 844, y se mide lo que la hoja y la física dicen de cada medida (frecuencia, hundimiento, masa, velocidad tras 5 s).
// 2) El camión de un motor en `?escenario=carga`: a fondo en la cuesta de 14°, el diagnóstico de la prueba nombra al motor con el déficit de par.
// La pantalla aún no muestra el diagnóstico (lo engancha el cierre): se lee con `diagnosticarPrueba` sobre la telemetría y el grafo que da `__blocky.estado()`.
// Capturas en tests/capturas/ruedas/. Uso: node tests/e2e/ruedas.cjs   (no hace falta construir: levanta Vite en modo desarrollo)
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..');
const CAPTURAS = path.join(RAIZ, 'tests', 'capturas', 'ruedas');
const PUERTO = 4189;
const URL_BASE = `http://localhost:${PUERTO}/`;
const resultados = { laptop: {}, telefono: {}, errores: [] };
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

function afirmar(cond, msg) {
  if (!cond) throw new Error('FALLA: ' + msg);
  console.log('  ✓ ' + msg);
}

/** Vite en modo desarrollo, los grafos ya serializados y las funciones de diagnóstico para leer lo que la pantalla aún no muestra. */
async function servir() {
  const { createServer } = await import('vite');
  const servidor = await createServer({ root: RAIZ, logLevel: 'error', server: { port: PUERTO, strictPort: true, host: '127.0.0.1' } });
  await servidor.listen();
  const serial = await servidor.ssrLoadModule('/src/vehiculo/serializacion.ts');
  const camion = await servidor.ssrLoadModule('/src/mundo/camion-referencia.ts');
  const ejemplos = await servidor.ssrLoadModule('/src/contratos/ejemplos/index.ts');
  const catalogo = await servidor.ssrLoadModule('/src/catalogo/index.ts');
  const diag = await servidor.ssrLoadModule('/src/diagnostico/diagnostico.ts');
  const def = catalogo.cargarCatalogo().obtener;
  const carro = (radioM) => {
    const g = structuredClone(ejemplos.CARRO_EJEMPLO);
    if (radioM !== undefined) for (const p of g.piezas) if (p.tipo === 'rueda') p.rueda = { radioM, anchoM: radioM > 0.5 ? 0.4 : 0.25 };
    return { json: JSON.stringify(serial.serializarGrafo(g)), piezas: g.piezas.length };
  };
  const unMotor = camion.camionDeReferencia({ motores: 1 });
  return {
    servidor,
    def,
    diag,
    grafos: { carro035: carro(0.35), carro06: carro(0.6), camion1: { json: JSON.stringify(serial.serializarGrafo(unMotor)), piezas: unMotor.piezas.length } },
  };
}

function crearKit(page, nombre) {
  let n = 0;
  return {
    async captura(paso) {
      n++;
      const archivo = `${nombre}-${String(n).padStart(2, '0')}-${paso}.jpg`;
      await esperar(250);
      await page.screenshot({ path: path.join(CAPTURAS, archivo), type: 'jpeg', quality: 82 });
      console.log('  📷 ' + archivo);
    },
    estado: () => page.evaluate(() => window.__blocky.estado()),
  };
}

async function importar(page, kit, tactil, grafo, nombre) {
  await (tactil ? page.tap('[data-prueba="planos"]') : page.click('[data-prueba="planos"]'));
  await page.setInputFiles('.bl-planos__importar input', { name: `${nombre}.json`, mimeType: 'application/json', buffer: Buffer.from(grafo.json) });
  await page.waitForFunction((n) => window.__blocky.estado().grafo.piezas.length === n, grafo.piezas, { timeout: 10000 });
  afirmar((await kit.estado()).grafo.piezas.length === grafo.piezas, `${nombre} importado desde archivo (${grafo.piezas} piezas)`);
}

/** El acelerador: tecla W (teclado) o joystick arriba (toque). Devuelve `mando(gas)`; `soltar()` deja el toque. */
async function crearMando(page, tactil) {
  if (!tactil) {
    let w = false;
    return {
      mando: async (gas) => {
        if (gas > 0 && !w) {
          await page.keyboard.down('KeyW');
          w = true;
        } else if (gas === 0 && w) {
          await page.keyboard.up('KeyW');
          w = false;
        }
      },
      cerrar: async () => {},
    };
  }
  const j = await page.locator('[data-prueba="joystick"]').boundingBox();
  const c = { x: j.x + j.width / 2, y: j.y + j.height / 2 };
  const radio = j.width / 2;
  const cdp = await page.context().newCDPSession(page);
  let abierto = false;
  return {
    mando: async (gas) => {
      if (gas === 0) {
        if (abierto) await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        abierto = false;
        return;
      }
      await cdp.send('Input.dispatchTouchEvent', { type: abierto ? 'touchMove' : 'touchStart', touchPoints: [{ x: c.x, y: c.y - gas * radio * 0.9, id: 7 }] });
      abierto = true;
    },
    cerrar: () => cdp.detach(),
  };
}

async function abrirPagina(browser, opciones, etiqueta, escenario) {
  const ctx = await browser.newContext(opciones);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => resultados.errores.push(`${etiqueta}: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') resultados.errores.push(`${etiqueta} consola: ${m.text()}`);
  });
  await page.goto(URL_BASE + (escenario ? `?escenario=${escenario}` : ''));
  await page.waitForFunction(() => window.__blocky, null, { timeout: 60000 });
  return { ctx, page };
}

/** El carro con una medida de rueda: lo que dice la hoja y lo que mide la física a 5 s a fondo. */
async function correrCarro(browser, nombre, opciones, tactil, datos, clave, radioM) {
  const etiqueta = `${nombre}-carro-${clave}`;
  console.log(`\n== ${etiqueta} ==`);
  const { ctx, page } = await abrirPagina(browser, opciones, etiqueta);
  const kit = crearKit(page, etiqueta);
  const res = (resultados[nombre][clave] = {});
  await importar(page, kit, tactil, datos.grafos[clave], `carro-${radioM}`);
  const e0 = await kit.estado();
  const radiosGrafo = e0.grafo.piezas.filter((p) => p.tipo === 'rueda').map((p) => p.rueda?.radioM);
  afirmar(radiosGrafo.every((r) => r === radioM), `las cuatro ruedas del plano traen su medida: radio ${radioM} m`);
  const h = e0.hoja;
  Object.assign(res, {
    masaKg: Math.round(h.masa.valor * 10) / 10,
    frecuenciaHz: Math.round(h.frecuenciaSuspension.valor * 100) / 100,
    hundimientoCm: Math.round(h.hundimientoSuspension.valor * 100) / 100,
    velocidadMaxKmh: Math.round(h.velocidadMax.valor * 10) / 10,
    distanciaFrenadoM: Math.round(h.distanciaFrenado.valor * 10) / 10,
  });
  afirmar(h.frecuenciaSuspension.valor > 1 && h.frecuenciaSuspension.unidad === 'Hz' && !h.frecuenciaSuspension.motivo, `la hoja da frecuencia de suspensión: ${res.frecuenciaHz} Hz`);
  afirmar(h.hundimientoSuspension.valor > 0 && h.hundimientoSuspension.unidad === 'cm', `la hoja da hundimiento: ${res.hundimientoCm} cm`);

  await (tactil ? page.tap('[data-prueba="probar"]') : page.click('[data-prueba="probar"]'));
  await esperar(600);
  afirmar((await kit.estado()).modo === 'manejo', 'modo manejo');
  const { mando, cerrar } = await crearMando(page, tactil);
  await esperar(1200);
  // Quieto sobre el suelo: la altura del centro del chasis la fija el radio de las ruedas (el rayo de la suspensión).
  const alturaM = (await kit.estado()).telemetria.altitudM;
  const t0 = Date.now();
  let vMax = 0;
  let diag = null;
  let grafoEstable = null;
  while (Date.now() - t0 < 6000) {
    await mando(1);
    await esperar(100);
    const e = await kit.estado();
    vMax = Math.max(vMax, e.telemetria.velocidadKmh);
    grafoEstable ??= e.grafo;
    diag = datos.diag.diagnosticarPrueba({ grafo: grafoEstable, def: datos.def, telemetria: e.telemetria, hoja: e.hoja, acelerador: 1, tiempoMs: Date.now() - t0 });
  }
  await kit.captura('a-fondo');
  await mando(0);
  res.velocidadMaxMedidaKmh = Math.round(vMax * 10) / 10;
  res.alturaCentroM = Math.round(alturaM * 100) / 100;
  res.diagnostico = { marcadas: diag.marcadas.map((m) => `${m.uid}:${m.nivel}:${Math.round(m.uso * 100)}%`), causantes: diag.causantes.map((c) => c.uid ?? c.deficit?.recurso), sinCifra: diag.sinCifra };
  afirmar(vMax > 5, `el carro se mueve a fondo: ${res.velocidadMaxMedidaKmh} km/h en 6 s`);
  afirmar(alturaM > radioM * 0.9, `quieto, el centro del chasis queda a ${res.alturaCentroM} m del suelo: el radio de la rueda lo levanta`);
  afirmar(JSON.stringify(diag).indexOf('NaN') < 0, 'el diagnóstico de la prueba no trae NaN');
  await cerrar();
  await ctx.close();
}

/** El camión de un motor a fondo en la cuesta: el diagnóstico de la prueba nombra al motor con el déficit de par. */
async function correrCamion(browser, nombre, opciones, tactil, datos) {
  const etiqueta = `${nombre}-camion-1-motor`;
  console.log(`\n== ${etiqueta} ==`);
  const { ctx, page } = await abrirPagina(browser, opciones, etiqueta, 'carga');
  const kit = crearKit(page, etiqueta);
  const res = (resultados[nombre].camion1 = {});
  await importar(page, kit, tactil, datos.grafos.camion1, 'camion-1-motor');
  const e0 = await kit.estado();
  const taller = datos.diag.diagnosticarTaller(e0.grafo, datos.def, e0.hoja);
  res.tallerCausante = taller.causantes[0]?.uid;
  afirmar(taller.causantes.length === 1 && taller.causantes[0].uid === 'motor-a', `el taller ya estima al motor como causante: «${taller.causantes[0]?.motivo}»`);
  await (tactil ? page.tap('[data-prueba="probar"]') : page.click('[data-prueba="probar"]'));
  await esperar(600);
  const { mando, cerrar } = await crearMando(page, tactil);
  const t0 = Date.now();
  let hallado = null;
  let grafoEstable = null;
  while (Date.now() - t0 < 60000 && !hallado) {
    await mando(1);
    await esperar(100);
    const e = await kit.estado();
    grafoEstable ??= e.grafo;
    const d = datos.diag.diagnosticarPrueba({ grafo: grafoEstable, def: datos.def, telemetria: e.telemetria, hoja: e.hoja, acelerador: 1, tiempoMs: Date.now() - t0 });
    if (d.causantes.length) hallado = { d, relojS: Math.round((Date.now() - t0) / 100) / 10, alturaM: Math.round(e.telemetria.altitudM * 100) / 100, inclinacion: Math.round(e.telemetria.inclinacionGrados * 10) / 10 };
  }
  afirmar(!!hallado, 'el diagnóstico de la prueba da un causante con el motor a fondo en la cuesta');
  const c = hallado.d.causantes[0];
  Object.assign(res, { causante: c.uid, recurso: c.deficit?.recurso, pedidoNm: Math.round(c.deficit.pedido), disponibleNm: Math.round(c.deficit.disponible), relojS: hallado.relojS, alturaM: hallado.alturaM });
  afirmar(c.uid === 'motor-a' && c.deficit.recurso === 'par', `el causante es el motor con el déficit de par: ${res.pedidoNm} N·m pedidos, ${res.disponibleNm} N·m disponibles (a ${hallado.alturaM} m, ${hallado.inclinacion}° de inclinación)`);
  afirmar(c.deficit.pedido > 780 && c.deficit.pedido < 880 && Math.round(c.deficit.disponible) === Math.round(e0.hoja.parRueda.valor), 'las cifras son las de D-36: pide ≈ 838 N·m, hay lo que dice la hoja');
  afirmar(hallado.d.marcadas.some((m) => m.uid === 'motor-a' && m.nivel === 'rojo'), 'el motor va en rojo');
  await kit.captura('causante-par');
  await mando(0);
  await cerrar();
  await ctx.close();
}

(async () => {
  fs.mkdirSync(CAPTURAS, { recursive: true });
  for (const f of fs.readdirSync(CAPTURAS)) if (f.endsWith('.jpg')) fs.unlinkSync(path.join(CAPTURAS, f));
  const datos = await servir();
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const laptop = { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 };
  const telefono = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
  let ok = true;
  try {
    for (const [nombre, opciones, tactil] of [['laptop', laptop, false], ['telefono', telefono, true]]) {
      await correrCarro(browser, nombre, opciones, tactil, datos, 'carro035', 0.35);
      await correrCarro(browser, nombre, opciones, tactil, datos, 'carro06', 0.6);
      await correrCamion(browser, nombre, opciones, tactil, datos);
    }
    for (const nombre of ['laptop', 'telefono']) {
      const a = resultados[nombre].carro035;
      const b = resultados[nombre].carro06;
      afirmar(b.frecuenciaHz < a.frecuenciaHz && b.hundimientoCm > a.hundimientoCm && b.masaKg > a.masaKg, `${nombre}: con ruedas de 0,6 m el carro pesa más (${b.masaKg} contra ${a.masaKg} kg), rebota más lento (${b.frecuenciaHz} contra ${a.frecuenciaHz} Hz) y se hunde más (${b.hundimientoCm} contra ${a.hundimientoCm} cm)`);
      afirmar(b.alturaCentroM > a.alturaCentroM + 0.15, `${nombre}: el chasis queda más alto con las ruedas grandes (${b.alturaCentroM} contra ${a.alturaCentroM} m)`);
    }
  } catch (e) {
    ok = false;
    console.error(e);
  } finally {
    await browser.close();
    await datos.servidor.close();
  }
  console.log('\nResultados:', JSON.stringify(resultados, null, 2));
  fs.writeFileSync(path.join(CAPTURAS, 'resultados.json'), JSON.stringify(resultados, null, 2));
  if (!ok || resultados.errores.length) process.exit(1);
})();
