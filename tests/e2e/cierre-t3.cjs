// Cierre de la tanda 3 de F4 (BL-T4-T3-CIERRE): el diagnóstico enganchado en src/main.ts, de punta a punta en Chromium, SIN leerlo aparte.
// El camión de un motor en `?escenario=carga`: en el taller la banda «Falta fuerza» y el motor en rojo (estimado); en la prueba, a fondo en la cuesta, lo mismo en vivo.
// Capturas en tests/capturas/cierre-t3/. Uso: node tests/e2e/cierre-t3.cjs   (levanta Vite en modo desarrollo)
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..');
const CAPTURAS = path.join(RAIZ, 'tests', 'capturas', 'cierre-t3');
const PUERTO = 4191;
const URL_BASE = `http://localhost:${PUERTO}/`;
const errores = [];
const resultados = {};
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
function afirmar(cond, msg) {
  if (!cond) throw new Error('FALLA: ' + msg);
  console.log('  ✓ ' + msg);
}

async function servir() {
  const { createServer } = await import('vite');
  const servidor = await createServer({ root: RAIZ, logLevel: 'error', server: { port: PUERTO, strictPort: true, host: '127.0.0.1' } });
  await servidor.listen();
  const serial = await servidor.ssrLoadModule('/src/vehiculo/serializacion.ts');
  const camion = await servidor.ssrLoadModule('/src/mundo/camion-referencia.ts');
  const g = camion.camionDeReferencia({ motores: 1 });
  return { servidor, json: JSON.stringify(serial.serializarGrafo(g)), piezas: g.piezas.length };
}

async function correr(browser, nombre, opciones, tactil, datos) {
  console.log(`\n== ${nombre} ==`);
  const ctx = await browser.newContext(opciones);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errores.push(`${nombre}: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && errores.push(`${nombre} consola: ${m.text()}`));
  await page.goto(URL_BASE + '?escenario=carga');
  await page.waitForFunction(() => window.__blocky, null, { timeout: 60000 });
  let n = 0;
  const captura = async (paso) => {
    await esperar(300);
    const f = `${nombre}-${String(++n).padStart(2, '0')}-${paso}.jpg`;
    await page.screenshot({ path: path.join(CAPTURAS, f), type: 'jpeg', quality: 82 });
    console.log('  📷 ' + f);
  };
  const click = (sel) => (tactil ? page.tap(sel) : page.click(sel));
  const estado = () => page.evaluate(() => window.__blocky.estado());
  const marcas = () => page.evaluate(() => [...window.__blocky.escena.marcasDeDiagnostico.entries()].map(([uid, m]) => ({ uid, nivel: m.nivel, causante: !!m.causante })));
  const res = (resultados[nombre] = {});

  await click('[data-prueba="planos"]');
  await page.setInputFiles('.bl-planos__importar input', { name: 'camion.json', mimeType: 'application/json', buffer: Buffer.from(datos.json) });
  await page.waitForFunction((k) => window.__blocky.estado().grafo.piezas.length === k, datos.piezas, { timeout: 10000 });
  // Cierra la hoja de planos si el teléfono la deja abierta.
  await page.keyboard.press('Escape').catch(() => {});
  await esperar(500);

  // — Taller: estimado sin simular, por el enganche de main.ts —
  const dT = (await estado()).diagnostico;
  afirmar(!!dT && dT.causantes.length === 1 && dT.causantes[0].uid === 'motor-a', `__blocky.estado().diagnostico trae al motor como causante (taller): ${dT?.causantes[0]?.motivo}`);
  const banda = await page.locator('[data-prueba="diagnostico"] [data-campo="resumen"]').first().innerText();
  res.bandaTaller = banda;
  afirmar(/Falta fuerza/.test(banda), `la banda del taller dice «${banda}»`);
  afirmar(await page.locator('[data-prueba="diagnostico"][data-estimado]').count() === 1, 'la banda del taller está marcada «estimado sin simular»');
  const mT = await marcas();
  afirmar(mT.some((m) => m.uid === 'motor-a' && m.nivel === 'rojo' && m.causante), 'la escena pinta el motor en rojo con la insignia «!» (taller)');
  await captura('taller-motor-rojo');

  // — Prueba: en vivo —
  await click('[data-prueba="probar"]');
  await esperar(600);
  afirmar((await estado()).modo === 'manejo', 'modo manejo');
  const mando = await (async () => {
    if (!tactil) {
      return { sube: () => page.keyboard.down('KeyW'), baja: () => page.keyboard.up('KeyW') };
    }
    const j = await page.locator('[data-prueba="joystick"]').boundingBox();
    const c = { x: j.x + j.width / 2, y: j.y + j.height / 2 };
    const cdp = await page.context().newCDPSession(page);
    let abierto = false;
    return {
      sube: async () => {
        await cdp.send('Input.dispatchTouchEvent', { type: abierto ? 'touchMove' : 'touchStart', touchPoints: [{ x: c.x, y: c.y - (j.width / 2) * 0.9, id: 7 }] });
        abierto = true;
      },
      baja: async () => {
        if (abierto) await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        abierto = false;
      },
    };
  })();
  const t0 = Date.now();
  let hallado = null;
  while (Date.now() - t0 < 70000 && !hallado) {
    await mando.sube();
    await esperar(150);
    const e = await estado();
    const d = e.diagnostico;
    if (d?.causantes?.length && e.modo === 'manejo') hallado = { d, e };
  }
  afirmar(!!hallado, 'estado().diagnostico da un causante en la prueba, a fondo en la cuesta (sin lectura aparte)');
  const c = hallado.d.causantes[0];
  res.prueba = { causante: c.uid, recurso: c.deficit?.recurso, pedidoNm: Math.round(c.deficit.pedido), disponibleNm: Math.round(c.deficit.disponible), inclinacion: Math.round(hallado.e.telemetria.inclinacionGrados * 10) / 10 };
  afirmar(c.uid === 'motor-a' && c.deficit.recurso === 'par', `el causante es el motor por par: pide ${res.prueba.pedidoNm} N·m, hay ${res.prueba.disponibleNm} N·m`);
  await esperar(400);
  const bandaV = await page.locator('[data-prueba="diagnostico"] [data-campo="resumen"]').first().innerText();
  res.bandaPrueba = bandaV;
  afirmar(/Falta fuerza/.test(bandaV), `la banda de la prueba dice «${bandaV}»`);
  afirmar(await page.locator('[data-prueba="diagnostico"][data-estimado]').count() === 0, 'en la prueba la banda es en vivo (sin «estimado»)');
  const mV = await marcas();
  afirmar(mV.some((m) => m.uid === 'motor-a' && m.nivel === 'rojo' && m.causante), 'la escena pinta el motor en rojo con la insignia «!» (prueba)');
  await captura('prueba-falta-fuerza');
  await mando.baja();

  // — Volver al taller: el diagnóstico vuelve a ser el estimado —
  await click('[data-prueba="volver"]').catch(() => {});
  await esperar(600);
  const eF = await estado();
  afirmar(eF.modo === 'taller' && eF.diagnostico?.causantes?.[0]?.uid === 'motor-a', 'al volver al taller el diagnóstico es otra vez el estimado');
  await ctx.close();
}

(async () => {
  fs.mkdirSync(CAPTURAS, { recursive: true });
  for (const f of fs.readdirSync(CAPTURAS)) if (f.endsWith('.jpg')) fs.unlinkSync(path.join(CAPTURAS, f));
  const datos = await servir();
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  let ok = true;
  try {
    await correr(browser, 'laptop', { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 }, false, datos);
    await correr(browser, 'telefono', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, true, datos);
    afirmar(errores.length === 0, `sin errores de consola (${errores.length})`);
  } catch (e) {
    ok = false;
    console.error(e.message, errores);
  }
  fs.writeFileSync(path.join(CAPTURAS, 'resultados.json'), JSON.stringify({ resultados, errores }, null, 2));
  await browser.close();
  await datos.servidor.close();
  process.exit(ok ? 0 : 1);
})();
