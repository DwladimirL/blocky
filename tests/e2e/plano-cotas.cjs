// BL-VR-13 (pedido de BL-MJ-15): el plano con cotas de punta a punta en Chromium sobre dist/, en 1280 × 800 con ratón y teclado.
//   1) el botón «Plano con cotas» viene en el HTML del panel de Planos, justo debajo de «Guardar», uno solo aunque se abra el panel varias veces;
//   2) abrir: Intro sobre el botón abre la hoja; la previa trae las vistas frente, lado y arriba con cotas en mm;
//   3) descargar: «Descargar SVG» baja un .svg con su cabecera XML y las tres vistas;
//   4) imprimir: «Imprimir» llama a window.print() (cambiado por un contador) y marca el body para imprimir; `afterprint` lo desmarca; Esc cierra;
//   5) importar dos veces: se guarda un plano, se exporta y se importa dos veces: las dos copias quedan en Planos como «… (2)» y «… (3)».
// Uso: npx vite build && node tests/e2e/plano-cotas.cjs   (o npm run plano-cotas; capturas en tests/capturas/plano-cotas/ si falla)
const { chromium } = require('playwright');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..');
const CAPTURAS = path.join(RAIZ, 'tests', 'capturas', 'plano-cotas');
const PUERTO = 4315;
const BASE = `http://127.0.0.1:${PUERTO}/`;
const fallas = [];
const errores = [];
const afirmar = (c, m) => (console.log(`  ${c ? '✓' : '✗'} ${m}`), c || fallas.push(m), c);

(async () => {
  const { preview } = await import('vite');
  const servidor = await preview({ root: RAIZ, logLevel: 'error', preview: { port: PUERTO, strictPort: true, host: '127.0.0.1' } });
  const navegador = await chromium.launch();
  let page;
  try {
    const ctx = await navegador.newContext({ viewport: { width: 1280, height: 800 }, acceptDownloads: true, serviceWorkers: 'block' });
    await ctx.addInitScript(() => {
      window.__impresiones = 0;
      window.print = () => void window.__impresiones++;
    });
    page = await ctx.newPage();
    page.on('console', (m) => m.type() === 'error' && errores.push(`consola: ${m.text()}`));
    page.on('pageerror', (e) => errores.push(`página: ${e.message}`));
    await page.goto(BASE + '?ejemplo=chasis-esculpido');
    await page.waitForFunction(() => window.__blocky && window.__blocky.estado, null, { timeout: 60000 });
    await page.waitForTimeout(800);
    // Si sale la hoja «Seguir con lo de la última vez», se cierra (el perfil es nuevo: no debería).
    await page.keyboard.press('Escape');

    console.log('1) El botón está en el panel de Planos');
    const enHtml = await page.evaluate(() => {
      const b = document.querySelector('[data-prueba="modal-planos"] [data-prueba="abrir-dibujo"]');
      return { hay: !!b, tras: b?.previousElementSibling?.className ?? null };
    });
    afirmar(enHtml.hay, 'el panel trae «Plano con cotas» antes de abrirse (viene en su HTML)');
    afirmar(enHtml.tras === 'bl-planos__guardar', `va justo debajo de «Guardar» (antes: ${enHtml.tras})`);
    for (let i = 0; i < 2; i++) {
      await page.click('[data-prueba="planos"]');
      await page.waitForSelector('[data-prueba="modal-planos"]:not([hidden])');
      await page.click('[data-accion="cerrar-planos"]');
    }
    await page.click('[data-prueba="planos"]');
    await page.waitForSelector('[data-prueba="modal-planos"]:not([hidden])');
    afirmar((await page.locator('[data-prueba="abrir-dibujo"]').count()) === 1, 'uno solo tras abrir el panel tres veces');

    console.log('2) Abrir con Intro');
    await page.focus('[data-prueba="abrir-dibujo"]');
    await page.keyboard.press('Enter');
    const abierta = await page.waitForSelector('[data-prueba="dibujo-tecnico"]:not([hidden])', { timeout: 5000 }).then(() => true, () => false);
    afirmar(abierta, 'Intro sobre «Plano con cotas» abre la hoja (el diálogo de Planos atiende Intro)');
    if (!abierta) await page.click('[data-prueba="abrir-dibujo"]');
    const previa = await page.evaluate(() => {
      const p = document.querySelector('[data-prueba="dt-previa"]');
      return { vistas: [...p.querySelectorAll('[data-vista]')].map((g) => g.getAttribute('data-vista')), mm: (p.textContent.match(/\d+ mm/g) || []).length };
    });
    afirmar(['frente', 'lado', 'arriba'].every((v) => previa.vistas.includes(v)), `la previa trae frente, lado y arriba (${previa.vistas.join(', ')})`);
    afirmar(previa.mm >= 3, `con cotas en mm (${previa.mm})`);

    console.log('3) Descargar SVG');
    const [bajada] = await Promise.all([page.waitForEvent('download', { timeout: 10000 }), page.click('[data-prueba="dt-descargar"]')]);
    const svgRuta = path.join(os.tmpdir(), `plano-cotas-${Date.now()}.svg`);
    await bajada.saveAs(svgRuta);
    const svg = fs.readFileSync(svgRuta, 'utf8');
    afirmar(/\.svg$/.test(bajada.suggestedFilename()), `baja un .svg (${bajada.suggestedFilename()})`);
    afirmar(svg.startsWith('<?xml') && svg.includes('<svg') && ['frente', 'lado', 'arriba'].every((v) => svg.includes(`data-vista="${v}"`)), `el archivo es un SVG con las tres vistas (${svg.length} B)`);

    console.log('4) Imprimir');
    await page.click('[data-prueba="dt-imprimir"]');
    const imp = await page.evaluate(() => ({ n: window.__impresiones, marca: document.body.classList.contains('bl-dt-imprimiendo') }));
    afirmar(imp.n === 1 && imp.marca, `«Imprimir» llama a window.print() y marca el body (${JSON.stringify(imp)})`);
    await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
    afirmar(!(await page.evaluate(() => document.body.classList.contains('bl-dt-imprimiendo'))), 'afterprint quita la marca');
    await page.keyboard.press('Escape');
    afirmar(await page.isHidden('[data-prueba="dibujo-tecnico"]'), 'Esc cierra la hoja');

    console.log('5) Importar dos veces');
    if (await page.isHidden('[data-prueba="modal-planos"]')) await page.click('[data-prueba="planos"]');
    await page.fill('[data-prueba="nombre-plano"]', 'Carro de cotas');
    await page.click('[data-prueba="guardar-plano"]');
    await page.waitForFunction(() => [...document.querySelectorAll('[data-prueba="plano"] strong')].some((s) => s.textContent === 'Carro de cotas'));
    const [exportado] = await Promise.all([page.waitForEvent('download', { timeout: 10000 }), page.click('[data-prueba="plano"] [data-accion="exportar"]')]);
    const jsonRuta = path.join(os.tmpdir(), `plano-cotas-${Date.now()}.blocky.json`);
    await exportado.saveAs(jsonRuta);
    for (const esperado of ['Carro de cotas (2)', 'Carro de cotas (3)']) {
      if (await page.isHidden('[data-prueba="modal-planos"]')) await page.click('[data-prueba="planos"]');
      await page.setInputFiles('.bl-planos__importar input', jsonRuta);
      const ok = await page
        .waitForFunction((n) => [...document.querySelectorAll('.bl-avisos *')].some((a) => a.textContent.includes(`«${n}»`)), esperado, { timeout: 10000 })
        .then(() => true, () => false);
      afirmar(ok, `importar avisa «Guardado en Planos como «${esperado}»»`);
    }
    if (await page.isHidden('[data-prueba="modal-planos"]')) await page.click('[data-prueba="planos"]');
    await page.waitForTimeout(300);
    const nombres = await page.$$eval('[data-prueba="plano"] strong', (ss) => ss.map((s) => s.textContent));
    afirmar(['Carro de cotas', 'Carro de cotas (2)', 'Carro de cotas (3)'].every((n) => nombres.includes(n)), `Planos tiene el original y las dos copias (${nombres.join(' · ')})`);
    afirmar(errores.length === 0, `sin errores de consola (${errores.slice(0, 3).join(' | ')})`);
    if (fallas.length) {
      fs.mkdirSync(CAPTURAS, { recursive: true });
      await page.screenshot({ path: path.join(CAPTURAS, 'falla.png') });
    }
  } finally {
    await navegador.close();
    await servidor.close();
  }
  console.log(fallas.length ? `FALLA (${fallas.length})` : 'PASA');
  process.exit(fallas.length ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
