// «Falta fuerza» (D-36) de punta a punta en Chromium (Playwright): importa el camión de referencia y lo prueba en `?escenario=carga`
// (cuesta de 14°). Con UN motor, a fondo, el camión se detiene en la cuesta y el HUD dice «Falta fuerza: necesitas X N·m, tienes Y N·m»;
// con DOS sube a la meseta y el aviso no sale. Teclado (W) en 1280 × 800 y toque (joystick) en 390 × 844. Capturas en tests/capturas/falta-fuerza/.
// Necesita que `src/main.ts` pase el eje `acelerar` al seguidor del HUD (`vuelo.leer(..., acelerador)`): sin eso el aviso no sale y la prueba falla.
// Uso: node tests/e2e/falta-fuerza.cjs   (no hace falta construir: levanta Vite en modo desarrollo)
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..');
const CAPTURAS = path.join(RAIZ, 'tests', 'capturas', 'falta-fuerza');
const PUERTO = 4187;
const URL_JUEGO = `http://localhost:${PUERTO}/?escenario=carga`;
const resultados = { laptop: {}, telefono: {}, errores: [] };
const ALTURA_MESETA_M = 6.5;
const LIMITE_MS = 150000;
const TIEMPO_UN_MOTOR_MS = 30000;
const AVISO = '[data-prueba="aviso-falta-fuerza"]';

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

function afirmar(cond, msg) {
  if (!cond) throw new Error('FALLA: ' + msg);
  console.log('  ✓ ' + msg);
}

/** Vite en modo desarrollo y los dos camiones de referencia ya serializados. */
async function servir() {
  const { createServer } = await import('vite');
  const servidor = await createServer({ root: RAIZ, logLevel: 'error', server: { port: PUERTO, strictPort: true, host: '127.0.0.1' } });
  await servidor.listen();
  const serial = await servidor.ssrLoadModule('/src/vehiculo/serializacion.ts');
  const camion = await servidor.ssrLoadModule('/src/mundo/camion-referencia.ts');
  const hacer = (motores) => {
    const g = camion.camionDeReferencia({ motores });
    return { json: JSON.stringify(serial.serializarGrafo(g)), piezas: g.piezas.length };
  };
  return { servidor, camiones: { 1: hacer(1), 2: hacer(2) } };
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

/** Abre el panel de planos, importa el camión como archivo y comprueba que quedó en el taller. */
async function cargarCamion(page, kit, tactil, camion, nombre) {
  await (tactil ? page.tap('[data-prueba="planos"]') : page.click('[data-prueba="planos"]'));
  await page.setInputFiles('.bl-planos__importar input', { name: `${nombre}.json`, mimeType: 'application/json', buffer: Buffer.from(camion.json) });
  await page.waitForFunction((n) => window.__blocky.estado().grafo.piezas.length === n, camion.piezas, { timeout: 10000 });
  afirmar((await kit.estado()).grafo.piezas.length === camion.piezas, `${nombre} importado desde archivo (${camion.piezas} piezas)`);
}

/**
 * Conduce a fondo: `mando(gas)` pone o quita el acelerador (tecla W o joystick arriba). Con `hasta`, para al llegar a esa altura;
 * si no, sigue `duracionMs`. Guarda lo que mide por el camino.
 */
/**
 * Lee el aviso «Falta fuerza» de la prueba, si está a la vista: su texto y sus dos cifras. Desde BL-T4-INTERFAZ sale UNA vez, en la banda del diagnóstico
 * («Falta fuerza: necesitas X N·m, tienes Y N·m en las ruedas»); el aviso rojo del HUD ya no se repite. Si alguna vez saliera también en el HUD, `dosVeces` lo dice.
 */
async function leerAviso(page) {
  return page.evaluate((sel) => {
    const visible = (el) => el && el.getClientRects().length > 0;
    const hud = document.querySelector(sel);
    const banda = document.querySelector('[data-prueba="diagnostico"]');
    const resumen = banda && banda.querySelector('[data-campo="resumen"]');
    const enBanda = visible(banda) && resumen && /^Falta fuerza/.test(resumen.textContent.trim());
    if (!enBanda) return visible(hud) ? { texto: hud.textContent, pedidoNm: Number(hud.dataset.pedidoNm), disponibleNm: Number(hud.dataset.disponibleNm), mueve: hud.dataset.mueve, dosVeces: false, fuente: 'hud' } : null;
    const m = /necesitas ([\d.]+) N·m, tienes ([\d.]+) N·m/.exec(resumen.textContent);
    const n = (s) => Number(s.replace(/\./g, ''));
    return { texto: resumen.textContent.trim().replace(/ \((≈ )?[\d.]+ %\)$/, '').replace(/ en las ruedas$/, ''), pedidoNm: m ? n(m[1]) : NaN, disponibleNm: m ? n(m[2]) : NaN, mueve: banda.dataset.mueve, dosVeces: !!visible(hud), fuente: 'banda' };
  }, AVISO);
}

/**
 * Conduce a fondo: `mando(gas)` pone o quita el acelerador (tecla W o joystick arriba). Con `hasta`, para al llegar a esa altura;
 * con `hastaAviso`, al ver el aviso «Falta fuerza» en la banda del diagnóstico (y lo captura); si no, sigue `duracionMs`.
 * BL-F10-DIAG: el HUD puede pintar el aviso un instante antes que la banda (que luego lo quita del HUD); con `hastaAviso` se espera a la banda,
 * para que las afirmaciones miren siempre el aviso que queda a la vista, sin depender de quién pinta primero.
 */
async function conducir(page, kit, mando, { hasta, hastaAviso, duracionMs }, res) {
  const t0 = Date.now();
  let altMax = -Infinity;
  let aviso = null;
  let lecturas = 0;
  while (Date.now() - t0 < (hasta === undefined ? duracionMs : LIMITE_MS)) {
    const e = await kit.estado();
    altMax = Math.max(altMax, e.telemetria.altitudM);
    const a = await leerAviso(page);
    if (a) {
      lecturas++;
      if (hastaAviso && a.fuente !== 'banda') {
        await mando(1);
        await esperar(80);
        continue;
      }
      aviso ??= { ...a, alturaM: Math.round(e.telemetria.altitudM * 100) / 100, velocidadKmh: Math.round(e.telemetria.velocidadKmh * 10) / 10, relojS: Math.round((Date.now() - t0) / 100) / 10 };
      if (hastaAviso) {
        await kit.captura('aviso-falta-fuerza');
        break;
      }
    }
    if (hasta !== undefined && e.telemetria.altitudM >= hasta) break;
    await mando(1);
    await esperar(80);
  }
  res.alturaMaxM = Math.round(altMax * 100) / 100;
  res.relojS = Math.round((Date.now() - t0) / 100) / 10;
  res.aviso = aviso;
  res.lecturasConAviso = lecturas;
  return { altMax, aviso };
}

async function correr(browser, nombre, opciones, tactil, motores, datos) {
  const etiqueta = `${nombre}-${motores}motor${motores === 2 ? 'es' : ''}`;
  console.log(`\n== ${etiqueta} ==`);
  const ctx = await browser.newContext(opciones);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => resultados.errores.push(`${etiqueta}: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') resultados.errores.push(`${etiqueta} consola: ${m.text()}`);
  });
  await page.goto(URL_JUEGO);
  await page.waitForFunction(() => window.__blocky, null, { timeout: 60000 });
  const kit = crearKit(page, etiqueta);
  const res = (resultados[nombre][`${motores}Motor`] = {});
  await cargarCamion(page, kit, tactil, datos.camiones[motores], `camion-${motores}-motor`);
  const hoja = (await kit.estado()).hoja;
  res.masaKg = Math.round(hoja.masa.valor);
  res.parRuedaNm = Math.round(hoja.parRueda.valor);
  await (tactil ? page.tap('[data-prueba="probar"]') : page.click('[data-prueba="probar"]'));
  await esperar(600);
  afirmar((await kit.estado()).modo === 'manejo', 'modo manejo en el escenario de carga');

  let mando;
  let cdp = null;
  if (!tactil) {
    let w = false;
    mando = async (gas) => {
      if (gas > 0 && !w) {
        await page.keyboard.down('KeyW');
        w = true;
      } else if (gas === 0 && w) {
        await page.keyboard.up('KeyW');
        w = false;
      }
    };
  } else {
    const j = await page.locator('[data-prueba="joystick"]').boundingBox();
    const c = { x: j.x + j.width / 2, y: j.y + j.height / 2 };
    const radio = j.width / 2;
    cdp = await page.context().newCDPSession(page);
    let abierto = false;
    mando = async (gas) => {
      if (gas === 0) {
        if (abierto) await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        abierto = false;
        return;
      }
      const punto = { x: c.x, y: c.y - gas * radio * 0.9, id: 7 };
      await cdp.send('Input.dispatchTouchEvent', { type: abierto ? 'touchMove' : 'touchStart', touchPoints: [punto] });
      abierto = true;
    };
  }

  if (motores === 2) {
    const { altMax, aviso } = await conducir(page, kit, mando, { hasta: ALTURA_MESETA_M }, res);
    await mando(0);
    afirmar(altMax >= ALTURA_MESETA_M, `con dos motores sube a la meseta: altura máx. ${res.alturaMaxM} m en ${res.relojS} s de reloj`);
    afirmar(aviso === null, 'con dos motores no sale «Falta fuerza»');
    await kit.captura('en-la-meseta-sin-aviso');
  } else {
    const { altMax, aviso } = await conducir(page, kit, mando, { hastaAviso: true, duracionMs: TIEMPO_UN_MOTOR_MS }, res);
    afirmar(aviso !== null, aviso ? `con un motor sale el aviso: «${aviso.texto}» a ${aviso.alturaM} m y ${aviso.velocidadKmh} km/h` : 'con un motor sale el aviso (no salió: ¿src/main.ts pasa el acelerador al seguidor y src/ui/interfaz.ts muestra el HUD con «Falta fuerza»?)');
    afirmar(altMax < 5, `con un motor no llega a la meseta: altura máx. ${res.alturaMaxM} m`);
    const m = /^Falta fuerza: necesitas ([\d.]+) N·m, tienes ([\d.]+) N·m$/.exec(aviso.texto);
    afirmar(!!m, 'el texto es «Falta fuerza: necesitas X N·m, tienes Y N·m»');
    const x = Number(m[1].replace(/\./g, ''));
    const y = Number(m[2].replace(/\./g, ''));
    afirmar(aviso.fuente === 'banda', 'el aviso sale en la banda del diagnóstico');
    afirmar(aviso.dosVeces === false, 'sale UNA sola vez: el HUD no repite el aviso de la banda');
    afirmar(x === aviso.pedidoNm && y === aviso.disponibleNm, `las cifras del texto son las del aviso: X = ${x} N·m, Y = ${y} N·m`);
    afirmar(x > 800 && x < 845, `X está donde lo pone la fórmula para 14° (≈ 822 a 838 N·m): ${x} N·m`);
    afirmar(y === Math.round(res.parRuedaNm), `Y es el par en rueda de la hoja con un motor: ${y} N·m`);
    afirmar(!!aviso.mueve && aviso.mueve.includes('Sube con la pendiente'), 'el aviso dice qué lo sube y qué lo baja');
    // Soltar el acelerador: el aviso se va.
    await mando(0);
    await esperar(400);
    afirmar((await leerAviso(page)) === null, 'al soltar el acelerador el aviso se va');
    await kit.captura('soltando-sin-aviso');
  }
  if (cdp) await cdp.detach();
  await ctx.close();
}

(async () => {
  fs.mkdirSync(CAPTURAS, { recursive: true });
  for (const f of fs.readdirSync(CAPTURAS)) if (f.endsWith('.jpg')) fs.unlinkSync(path.join(CAPTURAS, f));
  const datos = await servir();
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  let ok = true;
  try {
    for (const motores of [1, 2]) {
      await correr(browser, 'laptop', { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 }, false, motores, datos);
      await correr(browser, 'telefono', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, true, motores, datos);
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
