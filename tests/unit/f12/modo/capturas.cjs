// Recorrido de BL-T12-MODO en Chromium (Playwright): monta el modo «Escenario» sin el arranque (pagina.html) y recorre los estados de
// `ModoEscenario.md` (ES0–ES14) y la banda de avisos, con capturas en 1280 × 800 (ratón y teclado) y 1024 × 1366 (toque).
// Uso: node tests/unit/f12/modo/capturas.cjs   (levanta `vite` en un puerto propio; capturas en tests/unit/f12/modo/capturas/). No corre en el CI.
const { chromium } = require('playwright');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..', '..', '..');
const CAPTURAS = path.join(__dirname, 'capturas');
const PUERTO = 4297;
const BASE = `http://127.0.0.1:${PUERTO}/tests/unit/f12/modo/pagina.html`;
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const fallas = [];
const errores = [];

function afirmar(cond, msg) {
  console.log(`  ${cond ? '✓' : '✗'} ${msg}`);
  if (!cond) fallas.push(msg);
  return cond;
}

async function levantar() {
  const vite = spawn(process.execPath, [path.join(RAIZ, 'node_modules', 'vite', 'bin', 'vite.js'), '--port', String(PUERTO), '--strictPort', '--host', '127.0.0.1'], { cwd: RAIZ, stdio: 'pipe' });
  for (let i = 0; i < 120; i++) {
    try {
      const r = await fetch(BASE);
      if (r.ok) return vite;
    } catch {
      /* aún no */
    }
    await esperar(250);
  }
  vite.kill();
  throw new Error('vite no levantó');
}

async function abrir(ctx, busca, etiqueta) {
  const page = await ctx.newPage();
  page.on('console', (m) => m.type() === 'error' && errores.push(`${etiqueta} · consola: ${m.text()}`));
  page.on('pageerror', (e) => errores.push(`${etiqueta} · página: ${e.message}`));
  await page.goto(BASE + busca);
  await page.waitForFunction(() => window.__modo, null, { timeout: 60000 });
  await page.evaluate(() => window.__modo.escenario.listo);
  return page;
}

const visible = (page, sel) => page.locator(`${sel} >> visible=true`).first();
const foto = (page, ancho, nombre) => page.screenshot({ path: path.join(CAPTURAS, `${ancho}-${nombre}.png`) });

/** Toca o hace clic en un punto del suelo (m). Con toque: toca y pulsa «Colocar» si hay ficha. */
async function enSuelo(page, p, tactil) {
  const s = await page.evaluate((q) => window.__modo.aPantalla(q), p);
  if (tactil) await page.touchscreen.tap(s.x, s.y);
  else {
    await page.mouse.move(s.x - 2, s.y);
    await page.mouse.move(s.x, s.y);
    await esperar(80);
    await page.mouse.click(s.x, s.y);
  }
  await esperar(150);
  return s;
}

async function recorrido(browser, ancho, alto, tactil) {
  const tag = `${ancho}x${alto}`;
  console.log(`\n${tag} (${tactil ? 'toque' : 'ratón y teclado'})`);
  const ctx = await browser.newContext({ viewport: { width: ancho, height: alto }, hasTouch: tactil, deviceScaleFactor: 1 });
  // ES0: sin f12, el botón es «Vía» y no hay pestaña Objetos.
  let page = await abrir(ctx, '?f12=0', 'ES0');
  afirmar((await page.locator('[data-modo-boton="via"]').count()) === 1, 'ES0: sin f12 el botón es «Vía» (data-modo-boton=via)');
  afirmar((await page.locator('[data-modo-boton="via"] .bl-boton__texto').textContent()) === 'Vía', 'ES0: dice «Vía»');
  await visible(page, '[data-prueba="boton-via"]').click();
  afirmar((await page.locator('[data-pestana-mundo] >> visible=true').count()) === 0, 'ES0: el modo Vía no tiene pestañas a la vista');
  await foto(page, tag, 'ES0-via-sin-f12');
  await page.close();

  page = await abrir(ctx, '?f12', 'f12');
  afirmar((await page.locator('[data-modo-boton="mundo"] .bl-boton__texto').textContent()) === 'Mundo', 'con f12 el botón se llama «Mundo»');
  await visible(page, '[data-prueba="boton-via"]').click();
  await esperar(200);
  afirmar((await page.locator('.bl-modo').textContent()) === 'Mundo', 'la placa de la barra dice «Mundo»');
  afirmar(await page.locator('[data-pestana-mundo="via"][aria-selected="true"]').isVisible(), 'entra en la pestaña Vía');
  await foto(page, tag, 'mundo-via');
  await visible(page, '[data-pestana-mundo="objetos"]').click();
  await esperar(250);
  afirmar((await page.locator('body[data-modo="mundo"][data-pestana="objetos"][data-state="vacio"]').count()) === 1, 'ES1: Mundo · Objetos vacío');
  afirmar((await page.locator('[data-prueba="esc-pista"]').textContent()).includes('Elige un objeto'), 'ES1: la pista del vacío');
  await foto(page, tag, 'ES1-vacio');

  // ES3: colocar una caja suelta
  await visible(page, '[data-prueba="ficha-caja"]').click();
  if (tactil) await enSuelo(page, [0, 0, 0], true);
  else {
    const s = await page.evaluate(() => window.__modo.aPantalla([0, 0, 0]));
    await page.mouse.move(s.x - 2, s.y);
    await page.mouse.move(s.x, s.y);
    await esperar(150);
  }
  afirmar(await page.locator('.bl-hoja[data-objeto="suelto"]').isVisible(), 'ES3: hoja de colocar con Sueltos y Masa suelta');
  await foto(page, tag, 'ES3-colocando');
  if (tactil) await visible(page, '[data-prueba="objeto-colocar"]').click();
  else await enSuelo(page, [0, 0, 0], false);
  await esperar(150);
  // Más objetos: pelota, cinta, empujador
  const poner = async (ficha, p) => {
    await visible(page, `[data-prueba="ficha-${ficha}"]`).click();
    await enSuelo(page, p, tactil);
    if (tactil) await visible(page, '[data-prueba="objeto-colocar"]').click();
    await esperar(120);
  };
  await poner('pelota', [2, 0, 0]);
  await poner('cinta', [-3, 0, 0]);
  await poner('empujador', [3, 0, -4]);
  await visible(page, '[data-prueba="ficha-empujador"]').click(); // suelta la ficha
  const n = await page.evaluate(() => window.__modo.escenario.editor.elementos.length);
  afirmar(n === 4, `coloca 4 objetos (${n})`);
  await esperar(200);
  afirmar((await page.locator('body[data-state="lleno"]').count()) === 1, 'ES2: lleno');
  await foto(page, tag, 'ES2-lleno');

  // ES4–ES7: elegir cada uno y Ajustar
  const ajustar = async (p, sel, nombre) => {
    await enSuelo(page, p, tactil);
    if (!(await page.locator('[data-prueba="barra-objeto"]').isVisible())) return afirmar(false, `${nombre}: se elige al tocarlo`);
    if (!(await page.locator('.bl-hoja--objetos[data-herr="ajustar"]').isVisible())) await visible(page, '[data-prueba="objeto-ajustar"]').click();
    await esperar(150);
    afirmar((await page.locator(sel).count()) >= 1 && (await page.locator('.bl-hoja--objetos').isVisible()), `${nombre}: hoja Ajustar`);
    await foto(page, tag, nombre);
  };
  await ajustar([0, 0.25, 0], '[data-herr="ajustar"][data-objeto="suelto"]', 'ES4-ajustar-caja');
  await ajustar([2, 0.2, 0], '[data-objeto="suelto"][data-forma="esfera"]', 'ES5-ajustar-pelota');
  await ajustar([3, 0.5, -4], '[data-objeto="cinematico"]', 'ES6-ajustar-empujador');
  afirmar((await page.locator('[data-prueba="esc-punto"]').count()) === 2, 'ES6: puntos A y B sobre la escena');
  await ajustar([-3, 0.1, 0], '[data-objeto="cinta"]', 'ES7-ajustar-cinta');
  // Una barra cambia la fricción
  const r = visible(page, '[data-esc-rango="friccion"]');
  await r.fill('1.5');
  await esperar(100);
  const fr = await page.evaluate(() => window.__modo.escenario.editor.elegidoElemento.friccion);
  afirmar(fr === 1.5, `la barra Fricción llega a 1,5 (0–2) (${fr})`);

  if (!tactil) {
    // ES14: teclado — ] pasa de objeto, R gira, Ctrl+Z deshace
    await page.locator('#bl-lienzo').focus();
    await page.keyboard.press('BracketRight');
    await esperar(120);
    const e1 = await page.evaluate(() => window.__modo.escenario.editor.elegido);
    afirmar(!!e1, `] elige un objeto (${e1})`);
    afirmar(await page.locator('.bl-lectura--teclas').isVisible(), 'ES14: la línea de teclas');
    await page.keyboard.press('KeyR');
    await esperar(120);
    const giro = await page.evaluate(() => window.__modo.escenario.editor.elegidoElemento.rotacion[1]);
    afirmar(giro === 15, `R gira 15° (${giro})`);
    await foto(page, tag, 'ES14-teclado');
    await page.keyboard.press('Control+KeyZ');
    await esperar(120);
    afirmar((await page.evaluate(() => window.__modo.escenario.editor.elegidoElemento?.rotacion[1] ?? 0)) === 0, 'Ctrl+Z deshace el giro');
  }

  // ES8: Mis escenarios lleno (con 3: el abierto y dos nuevos)
  await page.evaluate(() => window.__modo.escenario.guardarAhora());
  await visible(page, '[data-prueba="esc-nombre"]').click();
  await page.waitForSelector('.bl-hoja[data-herr="escenarios"][data-state]:not([data-state="carga"])', { timeout: 5000 });
  for (let i = 0; i < 2; i++) {
    await visible(page, '[data-prueba="esc-nuevo"]').click();
    await esperar(200);
    await visible(page, '[data-prueba="esc-nombre"]').click();
    await esperar(250);
  }
  const filas = await page.locator('.bl-esc-fila').count();
  afirmar(filas === 3, `ES8: 3 filas en Mis escenarios (${filas})`);
  afirmar((await page.locator('.bl-esc-fila--abierta').count()) === 1, 'ES8: la abierta marcada');
  await foto(page, tag, 'ES8-mis-escenarios');
  // ES12: confirmar borrar
  await visible(page, '.bl-esc-fila >> nth=0 >> [data-esc="menu"]').click();
  await visible(page, '[data-prueba="esc-borrar"]').click();
  afirmar(await page.locator('[role="alertdialog"]').isVisible(), 'ES12: confirmar borrar en la hoja');
  await foto(page, tag, 'ES12-confirmar-borrar');
  await visible(page, '[data-prueba="esc-borrar-si"]').click();
  await esperar(300);
  afirmar((await page.locator('.bl-esc-fila').count()) === 2, 'borrar deja 2 filas');
  // ES11: importar un .json con 2 objetos mal armados
  const bueno = (i) => ({ id: `c${i}`, tipo: 'suelto', posicion: [i, 0.25, 2], medidas: [0.5, 0.5, 0.5], rotacion: [0, 0, 0], friccion: 0.4, masaKg: 10 });
  const archivo = {
    formato: 'blocky.escenario', version: 1, id: 'importado', nombre: 'Rampa larga', base: 'suelo-con-rampa', creado: '2026-12-18T10:00:00Z', actualizado: '2026-12-18T10:00:00Z',
    elementos: [bueno(0), bueno(1), { ...bueno(2), masaKg: -4 }, bueno(3), { ...bueno(4), forma: 'cubo' }, bueno(5), bueno(6)],
  };
  await page.locator('[data-esc-archivo]').setInputFiles({ name: 'rampa-larga.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(archivo)) });
  await esperar(500);
  const aviso = (await page.locator('[data-prueba="esc-aviso"]').textContent().catch(() => '')) ?? '';
  afirmar(aviso.includes('5 de 7') && aviso.includes('masa no positiva'), `ES11: dice 5 de 7 y los motivos («${aviso.slice(0, 80)}…»)`);
  afirmar((await page.locator('.bl-hoja--aviso[data-herr="escenarios"]').count()) === 1, 'ES11: hoja con aviso');
  await foto(page, tag, 'ES11-importar-mal-armado');
  // Probar ▶ manda una copia de los objetos del abierto
  await page.keyboard.press('Escape').catch(() => {});
  await visible(page, '[data-prueba="esc-nombre"]').click();
  await esperar(150);
  await visible(page, '[data-prueba="esc-probar"]').click();
  const probados = await page.evaluate(() => (window.__probados ?? []).length);
  afirmar(probados === 5, `Probar ▶ lleva los 5 objetos del importado (${probados})`);
  // Banda de avisos
  await page.evaluate(() => {
    window.__modo.aviso('cayo-fuera', 'c0');
    window.__modo.aviso('subido', 'c1');
  });
  await visible(page, '.bl-aviso12 [data-aviso12="abrir"]').click();
  afirmar((await page.locator('.bl-aviso12[data-tipo="cayo-fuera"].bl-aviso12--abierto').count()) === 1, 'banda A5 abierta con «Qué hacer» y +1');
  await foto(page, tag, 'banda-avisos');
  await page.close();

  // ES9: terreno sin escenarios
  page = await abrir(ctx, '?f12&escenario=lomas-y-tramo', 'ES9');
  await visible(page, '[data-prueba="boton-via"]').click();
  await visible(page, '[data-pestana-mundo="objetos"]').click();
  await visible(page, '[data-prueba="esc-nombre"]').click();
  await page.waitForSelector('.bl-hoja[data-herr="escenarios"][data-state="vacio"]', { timeout: 5000 }).catch(() => {});
  afirmar((await page.locator('[data-state="vacio"] [data-prueba="esc-vacio"]').count()) === 1, 'ES9: Mis escenarios vacío');
  await foto(page, tag, 'ES9-mis-vacio');
  await page.close();

  // ES13: sin IndexedDB
  page = await abrir(ctx, '?f12&sin-idb', 'ES13');
  await visible(page, '[data-prueba="boton-via"]').click();
  await visible(page, '[data-pestana-mundo="objetos"]').click();
  afirmar(await page.locator('[data-prueba="chip-sin-guardar"]').isVisible(), 'ES13: chip «sin guardar» en la barra');
  await visible(page, '[data-prueba="esc-nombre"]').click();
  await esperar(250);
  afirmar(await page.locator('.bl-hoja--escenarios [data-sin-guardar]').isVisible(), 'ES13: la línea «Este navegador no deja guardar.»');
  await foto(page, tag, 'ES13-sin-indexeddb');
  await page.close();
  await ctx.close();
}

(async () => {
  fs.mkdirSync(CAPTURAS, { recursive: true });
  const vite = await levantar();
  const browser = await chromium.launch();
  try {
    await recorrido(browser, 1280, 800, false);
    await recorrido(browser, 1024, 1366, true);
  } catch (e) {
    fallas.push(`se cortó: ${e.message}`);
    console.log(e);
  } finally {
    await browser.close();
    vite.kill();
  }
  const errs = errores.filter((e) => !/favicon|fonts\.g/.test(e));
  afirmar(errs.length === 0, `sin errores de consola ni de página${errs.length ? `: ${errs.slice(0, 3).join(' | ')}` : ''}`);
  console.log(`\n${fallas.length ? `✗ ${fallas.length} fallas` : '✓ todo pasa'}`);
  process.exit(fallas.length ? 1 : 0);
})();
