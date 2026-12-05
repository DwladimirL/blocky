// Cierre de la tanda 4 de F8: el convoy montado en `src/main.ts`, en la app real (Chromium). Abre `?ejemplo=locomotora&via=ovalo&convoy=2`, entra al modo Vía (V),
// abre «Vagones» (hoja «Poner en la vía»), toca «Probar en la vía», acelera 6 s y lee los enganches, la placa, los chips y las barras de la escena, en 1280 × 800
// con teclado y ratón y en 390 × 844 con toque. Capturas en tests/capturas/convoy-main/. Uso: node tests/e2e/convoy-main.cjs (no corre en el CI).
const { chromium } = require('playwright');
const path = require('node:path');
const RAIZ = path.resolve(__dirname, '..', '..');
let falla = false;
const afirmar = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) falla = true; };
(async () => {
  const { createServer } = await import('vite');
  const srv = await createServer({ root: RAIZ, logLevel: 'error', server: { port: 4199, strictPort: true, host: '127.0.0.1' } });
  await srv.listen();
  const b = await chromium.launch();
  const out = path.join(RAIZ, 'tests', 'capturas', 'convoy-main') + '/';
  for (const [nombre, w, h, touch] of [['laptop', 1280, 800, false], ['telefono', 390, 844, true]]) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, hasTouch: touch, isMobile: touch });
    const page = await ctx.newPage();
    const errs = []; page.on('pageerror', (e) => errs.push(String(e)));
    await page.goto('http://127.0.0.1:4199/?ejemplo=locomotora&via=ovalo&convoy=2');
    await page.waitForFunction(() => !!window.__blocky, null, { timeout: 60000 });
    await page.waitForTimeout(1500);
    // Modo Vía y hoja de vagones
    await page.keyboard.press('v');
    await page.waitForTimeout(500);
    const vag = page.locator('[data-prueba="via-vagones"]');
    console.log(nombre, 'vagones visible', await vag.isVisible());
    if (touch) await vag.tap(); else await vag.click();
    await page.waitForTimeout(800);
    console.log(nombre, 'hoja visible', await page.locator('.bl-hoja--convoy').isVisible(), (await page.locator('.bl-hoja--convoy').innerText()).replace(/\n/g,' | ').slice(0,300));
    await page.screenshot({ path: out + nombre + '-1-hoja.png' });
    const probar = page.locator('[data-prueba="via-probar"]');
    if (touch) await probar.tap(); else await probar.click();
    await page.waitForTimeout(500);
    const st = await page.evaluate(() => window.__blocky.estado());
    console.log(nombre, 'modo', st.modo, 'convoy', JSON.stringify(st.convoy), 'errores', st.erroresConvoy);
    if (!touch) { await page.keyboard.down('w'); await page.waitForTimeout(6000); await page.keyboard.up('w'); }
    else { await page.evaluate(() => window.__blocky.entrada.fijarEje('acelerar', 1, 'tactil')); await page.waitForTimeout(6000); }
    const st2 = await page.evaluate(() => window.__blocky.estado());
    console.log(nombre, 'enganches', JSON.stringify(st2.telemetria?.enganches), 'tren', JSON.stringify(st2.telemetria?.tren), 'vel', st2.telemetria?.velocidadKmh);
    console.log(nombre, 'placa', await page.locator('.bl-placa-tren').isVisible() && await page.locator('.bl-placa-tren').innerText(), 'chips', (await page.locator('.bl-chips-enganche').innerText()).replace(/\n/g,' '));
    const barras = await page.evaluate(() => { const g = window.__blocky.escena.scene.getObjectByName('enganches'); return g ? g.children.filter(c=>c.visible).length : -1; });
    console.log(nombre, 'barras visibles', barras);
    afirmar(st.convoy && st.convoy.creaciones.length === 3, `${nombre}: la prueba arma el convoy de 3 creaciones`);
    afirmar((st2.telemetria?.enganches ?? []).every((e) => e.estado === 'enganchado') && (st2.telemetria?.enganches ?? []).length === 2, `${nombre}: los 2 enganches siguen enganchados`);
    afirmar(st2.telemetria?.tren?.masaTotalKg === 1050, `${nombre}: masa del tren 1050 kg (locomotora lastrada, BL-T8-CIERRE)`);
    afirmar(barras === 2, `${nombre}: 2 barras de enganche en la escena`);
    afirmar(errs.length === 0, `${nombre}: sin errores en la página`);
    await page.screenshot({ path: out + nombre + '-2-prueba.png' });
    await page.keyboard.press('Escape').catch(()=>{});
    console.log(nombre, 'errores pagina', errs);
    await ctx.close();
  }
  await b.close(); await srv.close();
  console.log(falla ? 'FALLA' : 'Todo bien');
  process.exit(falla ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
