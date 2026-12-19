// BL-MJ-11: la hoja «Vista» en Chromium sobre dist/ (no corre en el CI; se corre a mano tras `npx vite build`):
//   1) con teclado: Tab hasta ◐, Enter abre, flechas cambian tema, contraste, texto, movimiento y calidad, Esc cierra y el foco vuelve a ◐;
//   2) se recuerda: al recargar, los atributos de <html> están puestos antes de que la interfaz exista y la hoja marca lo elegido;
//   3) con toque (390 × 844, hasTouch): abrir, tocar «Claro», «Alto», «150 %», «Menos movimiento» y «Baja»; se aplica al instante;
//   4) calidad: elegir despacha `bl:fijar-calidad` y la nota dice el escalón que contesta la escena (`bl:calidad-cambio`).
// BL-VR-15: «Vista (Aa)» está en «Más» de arriba (BL-VR-11): `abrirMas` lo abre antes.
// Uso: npx vite build && node tests/unit/vista/vista-navegador.cjs   (capturas en $CAPTURAS_VISTA o en la carpeta temporal, blocky-vista/)
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..', '..');
const CAPTURAS = process.env.CAPTURAS_VISTA || path.join(require('node:os').tmpdir(), 'blocky-vista');
const PUERTO = 4297;
const BASE = `http://127.0.0.1:${PUERTO}/`;
const fallas = [];
const errores = [];
const afirmar = (c, m) => (console.log(`  ${c ? '✓' : '✗'} ${m}`), c || fallas.push(m), c);
const atributos = (page) => page.evaluate(() => Object.fromEntries([...document.documentElement.attributes].filter((a) => a.name.startsWith('data-')).map((a) => [a.name, a.value])));

/** BL-VR-15: «Vista (Aa)» vive en el menú «Más» de arriba desde BL-VR-11; se abre antes si ◐ no se ve (con teclado, foco y Enter; con toque, un toque). */
async function abrirMas(page, como) {
  if (await page.isVisible('[data-prueba="vista"]')) return;
  const mas = '[data-prueba="primeros-mas"] >> visible=true';
  if (como === 'teclado') {
    await page.focus('[data-prueba="primeros-mas"]');
    await page.keyboard.press('Enter');
  } else if (como === 'toque') await page.tap(mas);
  else await page.click(mas);
  await page.waitForSelector('[data-prueba="vista"]', { state: 'visible', timeout: 3000 }).catch(() => undefined);
}

async function abrir(ctx, etiqueta) {
  const page = await ctx.newPage();
  page.on('console', (m) => m.type() === 'error' && errores.push(`${etiqueta}: ${m.text()}`));
  page.on('pageerror', (e) => errores.push(`${etiqueta}: ${e.message}`));
  // Antes de cualquier script de la página: anota los atributos de <html> en el momento en que aparece la barra.
  await page.addInitScript(() => {
    new MutationObserver((_, o) => {
      if (document.querySelector('.bl-barra')) {
        window.__attrsAlArmar = Object.fromEntries([...document.documentElement.attributes].map((a) => [a.name, a.value]));
        o.disconnect();
      }
    }).observe(document, { childList: true, subtree: true });
  });
  await page.goto(BASE);
  await page.waitForFunction(() => window.__blocky && window.__blocky.estado, null, { timeout: 60000 });
  return page;
}

(async () => {
  fs.mkdirSync(CAPTURAS, { recursive: true });
  const { preview } = await import('vite');
  const servidor = await preview({ root: RAIZ, logLevel: 'error', preview: { port: PUERTO, strictPort: true, host: '127.0.0.1' } });
  const navegador = await chromium.launch();
  try {
    console.log('1) Teclado (1280 × 800)');
    const ctx = await navegador.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
    let page = await abrir(ctx, 'teclado');
    const calidadPedida = [];
    await page.exposeFunction('__anotarCalidad', (d) => calidadPedida.push(d));
    await page.evaluate(() => document.addEventListener('bl:fijar-calidad', (e) => window.__anotarCalidad(e.detail)));
    await abrirMas(page, 'teclado');
    await page.focus('[data-prueba="vista"]');
    await page.keyboard.press('Enter');
    afirmar(await page.isVisible('[data-prueba="hoja-vista"]'), 'Enter sobre ◐ abre la hoja «Vista»');
    afirmar(await page.evaluate(() => document.activeElement?.closest('[data-grupo="tema"]') !== null), 'el foco entra al primer grupo (Tema)');
    await page.screenshot({ path: path.join(CAPTURAS, 'teclado-abierta.png') });
    // Tema: «Como el sistema» elegido → flecha derecha da la vuelta a «Claro»; otra, «Oscuro».
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    afirmar((await atributos(page))['data-tema'] === 'oscuro', 'flechas en Tema: data-tema="oscuro" al instante');
    await page.keyboard.press('Tab');
    await page.keyboard.press('ArrowRight');
    afirmar((await atributos(page))['data-contraste'] === 'alto', 'Tab + flecha en Contraste: data-contraste="alto"');
    await page.keyboard.press('Tab');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    afirmar((await atributos(page))['data-texto'] === '150', 'Tab + flechas en Texto: data-texto="150"');
    await page.keyboard.press('Tab');
    const movAntes = (await atributos(page))['data-movimiento'];
    await page.keyboard.press(movAntes === 'reducido' ? 'ArrowLeft' : 'ArrowRight');
    afirmar((await atributos(page))['data-movimiento'] === 'reducido', 'Tab + flecha en Movimiento: data-movimiento="reducido"');
    await page.keyboard.press('Tab');
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(200);
    afirmar(calidadPedida.at(-1) === 'alta', `Tab + flecha en Calidad despacha bl:fijar-calidad «alta» (${JSON.stringify(calidadPedida)})`);
    const nota = await page.textContent('[data-prueba="vista-calidad-ahora"]');
    afirmar(/Calidad ahora: Alta/.test(nota ?? ''), `la nota dice el escalón vigente: «${nota}»`);
    const tamanoTexto = await page.evaluate(() => {
      const r = document.querySelector('.bl-barra [data-accion="probar"]').getBoundingClientRect();
      return { alto: r.height, zoom: getComputedStyle(document.querySelector('.bl-barra')).zoom };
    });
    afirmar(Number(tamanoTexto.zoom) === 1.5 && tamanoTexto.alto >= 44 * 1.5 - 1, `150 %: la barra crece (zoom ${tamanoTexto.zoom}, botón ${tamanoTexto.alto.toFixed(0)} px)`);
    const fondo = await page.evaluate(() => getComputedStyle(document.querySelector('.bl-vista-hoja')).backgroundColor);
    afirmar(fondo === 'rgb(20, 26, 32)', `oscuro + alto: el panel toma --surface-raised del alto contraste oscuro (${fondo})`);
    const transicion = await page.evaluate(() => getComputedStyle(document.querySelector('.bl-boton')).transitionDuration);
    afirmar(/^1e-05s|0\.00001s|0s$/.test(transicion) || parseFloat(transicion) < 0.001, `menos movimiento: transition-duration ${transicion}`);
    await page.screenshot({ path: path.join(CAPTURAS, 'teclado-oscuro-alto-150.png') });
    await page.keyboard.press('Escape');
    afirmar(!(await page.isVisible('[data-prueba="hoja-vista"]')), 'Esc cierra la hoja');
    // ◐ vive en «Más» de arriba, que se cierra al elegir: el foco vuelve a ◐ si se ve y, si no, al botón «Más» que lo abrió (no al <body>).
    const foco = await page.evaluate(() => document.activeElement?.dataset.prueba ?? document.activeElement?.tagName);
    afirmar(foco === 'vista' || foco === 'primeros-mas', `el foco vuelve a ◐ o a «Más» (${foco})`);
    afirmar((await page.evaluate(() => window.__blocky.estado?.modo ?? 'taller')) !== 'manejo', 'Esc no sacó al juego del taller');

    console.log('2) Se recuerda al recargar');
    await page.close();
    page = await abrir(ctx, 'recarga');
    const alArmar = await page.evaluate(() => window.__attrsAlArmar);
    afirmar(alArmar && alArmar['data-tema'] === 'oscuro' && alArmar['data-contraste'] === 'alto' && alArmar['data-texto'] === '150' && alArmar['data-movimiento'] === 'reducido', `atributos puestos antes de armar la interfaz: ${JSON.stringify(alArmar)}`);
    afirmar((await page.evaluate(() => localStorage.getItem('blocky.calidad'))) === 'alta', 'la calidad elegida quedó guardada (blocky.calidad = alta)');
    await abrirMas(page, 'raton');
    await page.click('[data-prueba="vista"]');
    const marcados = await page.$$eval('.bl-vista-hoja input:checked', (l) => l.map((i) => i.value));
    afirmar(JSON.stringify(marcados) === JSON.stringify(['oscuro', 'alto', '150', 'reducido', 'alta']), `la hoja marca lo guardado: ${marcados.join(', ')}`);
    await page.screenshot({ path: path.join(CAPTURAS, 'recarga.png') });
    await ctx.close();

    console.log('3) Toque (390 × 844)');
    const tctx = await navegador.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1, serviceWorkers: 'block' });
    const tp = await abrir(tctx, 'toque');
    await abrirMas(tp, 'toque');
    await tp.tap('[data-prueba="vista"]');
    afirmar(await tp.isVisible('[data-prueba="hoja-vista"]'), 'tocar ◐ abre la hoja');
    for (const [prueba, attr, valor] of [['vista-tema-claro', 'data-tema', 'claro'], ['vista-contraste-alto', 'data-contraste', 'alto'], ['vista-texto-125', 'data-texto', '125'], ['vista-movimiento-reducido', 'data-movimiento', 'reducido']]) {
      await tp.tap(`[data-prueba="${prueba}"]`);
      afirmar((await atributos(tp))[attr] === valor, `tocar ${prueba}: ${attr}="${valor}"`);
    }
    await tp.tap('[data-prueba="vista-calidad-baja"]');
    await tp.waitForTimeout(200);
    afirmar(/Baja/.test((await tp.textContent('[data-prueba="vista-calidad-ahora"]')) ?? ''), 'tocar «Baja»: la nota dice Baja');
    const caja = await tp.evaluate(() => {
      const r = document.querySelector('.bl-vista-hoja').getBoundingClientRect();
      return { izq: r.left, der: r.right, arriba: r.top, abajo: r.bottom };
    });
    afirmar(caja.izq >= 0 && caja.der <= 390 && caja.arriba >= 0 && caja.abajo <= 844, `la hoja cabe en el teléfono a 125 % (${JSON.stringify(caja)})`);
    await tp.screenshot({ path: path.join(CAPTURAS, 'toque-claro-alto-125.png') });
    await tp.tap('[data-prueba="vista-tema-sistema"]');
    await tp.tap('[data-prueba="vista-contraste-normal"]');
    await tp.tap('[data-prueba="vista-texto-100"]');
    await tp.tap('[data-prueba="vista-movimiento-normal"]');
    await tp.tap('[data-prueba="vista-calidad-automatica"]');
    await tp.waitForTimeout(200);
    const notaAuto = await tp.textContent('[data-prueba="vista-calidad-ahora"]');
    afirmar(/Automática · ahora (alta|media|baja)/.test(notaAuto ?? ''), `automática dice el escalón de ahora: «${notaAuto}»`);
    afirmar((await tp.evaluate(() => localStorage.getItem('blocky.vista'))) !== null, 'movimiento «Normal» elegido a mano queda guardado (gana al sistema)');
    await tctx.close();
  } finally {
    await navegador.close();
    await new Promise((r) => servidor.httpServer.close(r));
  }
  afirmar(errores.length === 0, `sin errores de consola ni de página${errores.length ? ': ' + errores.join(' | ') : ''}`);
  console.log(fallas.length ? `\nFALLA: ${fallas.length}` : '\nPASA');
  process.exit(fallas.length ? 1 : 0);
})();
