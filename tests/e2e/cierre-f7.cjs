// BL-T7-CIERRE: los arreglos de la revisión en vivo de F7 y «Atrasa N s por minuto» (BL-T7-PULIR), en Chromium, en 1280 × 800 (ratón) y 390 × 844 (toque).
// (1) el escape de «Mi primer reloj» dice cuánto atrasa o adelanta, con qué lo mueve, y cambia al ajustar; (2) el carro del contrato con el cálculo real:
// esfuerzo azul con «N piezas sin carga» y el aviso de los motores eléctricos; aire sin centro de presión pero con su arrastre en N; (3) las etiquetas de la
// escena tienen 44 px de toque; «112 % !» es texto grande. Capturas en tests/capturas/cierre-f7/. Uso: node tests/e2e/cierre-f7.cjs. Sale con 1 si algo falla.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const { tocarYAjustar } = require('./f9-hojas.cjs');

const RAIZ = path.resolve(__dirname, '..', '..');
const CAPTURAS = path.join(RAIZ, 'tests', 'capturas', 'cierre-f7');
const PUERTO = 4264;
const BASE = `http://127.0.0.1:${PUERTO}/?ejemplo=`;
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const fallas = [];
const afirmar = (ok, msg) => {
  console.log(`  ${ok ? '✓' : '✗'} ${msg}`);
  if (!ok) fallas.push(msg);
};

async function correr(browser, nombre, opciones, tactil) {
  console.log(`\n== ${nombre} ==`);
  const ctx = await browser.newContext(opciones);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => fallas.push(`${nombre}: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && fallas.push(`${nombre} consola: ${m.text()}`));
  const tocar = (sel) => (tactil ? page.tap(sel) : page.click(sel));
  const abrir = async (q) => {
    await page.goto(BASE + q);
    await page.waitForFunction(() => window.__blocky && document.querySelector('.bl-capas'), null, { timeout: 120000 });
    await esperar(500);
  };
  const leyenda = () => page.evaluate(() => document.querySelector('.bl-leyenda')?.innerText ?? '');

  // (1) el escape
  await abrir('primer-reloj');
  const p = await page.evaluate(() => window.__blocky.enPantalla('x1'));
  await tocarYAjustar(page, tactil, p); // F9: tocar la pieza la elige y «Ajustar» sale en su barra
  await page.waitForSelector('[data-prueba="ajustes-marcha"]:not([hidden])', { timeout: 5000 });
  const m0 = await page.textContent('[data-prueba="ajustes-marcha"]');
  afirmar(/^(Atrasa|Adelanta) \d+,\d s por minuto|^En hora/.test(m0) && /Lo mueven el largo del péndulo y los dientes de la rueda/.test(m0) && /En hora con \d,\d\d m|cambia los dientes/.test(m0), `marcha: «${m0}»`);
  for (let i = 0; i < 20; i++) await tocar('[data-ajuste="largoPenduloM"] .bl-forma__mas');
  await esperar(300);
  const m1 = await page.textContent('[data-prueba="ajustes-marcha"]');
  afirmar(m1 !== m0 && /Atrasa/.test(m1), `más largo, atrasa más: «${m1.split('Lo mueven')[0]}»`);
  await page.screenshot({ path: path.join(CAPTURAS, `escape-${nombre}.png`) });

  // (2) el carro del contrato con el cálculo real
  await abrir('capas-carro&calculo=real&capas=esfuerzo');
  let l = await leyenda();
  afirmar(/piezas? sin carga/.test(l), `esfuerzo: la leyenda cuenta las piezas sin carga («${l.replace(/\s+/g, ' ').slice(0, 140)}»)`);
  afirmar(/motores eléctricos/.test(l), 'esfuerzo: avisa que el taller no estima los motores eléctricos');
  await page.screenshot({ path: path.join(CAPTURAS, `esfuerzo-real-${nombre}.png`) });
  await page.keyboard.press('KeyG');
  await page.keyboard.press('KeyH');
  await esperar(500);
  l = await leyenda();
  afirmar(/Arrastre\s+[\d\s ]+\s*N/.test(l) && /Sin centro de presión/.test(l), `aire sin aletas: arrastre en N y sin centro de presión («${l.replace(/\s+/g, ' ').slice(0, 160)}»)`);
  await page.screenshot({ path: path.join(CAPTURAS, `aire-sin-aletas-${nombre}.png`) });

  // (3) las etiquetas: 44 px de toque; «112 % !» texto grande
  await abrir('capas-carro-pasado&capas=esfuerzo');
  const et = await page.evaluate(() => {
    const e = [...document.querySelectorAll('.bl-capa-etiqueta--pasado')].find((x) => !x.hidden);
    if (!e) return null;
    const r = e.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const arriba = document.elementFromPoint(cx, r.top + r.height / 2 - 21);
    const abajo = document.elementFromPoint(cx, r.top + r.height / 2 + 21);
    const cs = getComputedStyle(e);
    return { alto: r.height, toque: arriba === e && abajo === e, letra: parseFloat(cs.fontSize), peso: Number(cs.fontWeight), texto: e.textContent };
  });
  afirmar(!!et && et.toque, `la etiqueta ${et?.texto} responde a ±21 px del centro (placa de ${et?.alto} px)`);
  afirmar(!!et && et.letra >= 18.66 && et.peso >= 700, `«112 % !» es texto grande (${et?.letra} px, ${et?.peso})`);
  await ctx.close();
}

(async () => {
  fs.mkdirSync(CAPTURAS, { recursive: true });
  const { createServer } = await import('vite');
  const servidor = await createServer({ root: RAIZ, logLevel: 'error', server: { port: PUERTO, strictPort: true, host: '127.0.0.1' } });
  await servidor.listen();
  const browser = await chromium.launch();
  try {
    await correr(browser, 'laptop', { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 }, false);
    await correr(browser, 'iphone-v', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 }, true);
  } catch (e) {
    afirmar(false, `script: ${e.message.split('\n')[0]}`);
  } finally {
    await browser.close();
    await servidor.close();
  }
  console.log(`\n${fallas.length ? fallas.length + ' fallas:\n' + fallas.join('\n') : 'todo en verde'}`);
  process.exit(fallas.length ? 1 : 0);
})();
