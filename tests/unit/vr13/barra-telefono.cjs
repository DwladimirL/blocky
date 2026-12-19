// BL-VR-13: la barra de arriba en el teléfono vertical (390 × 844, toque) y el tema sin parpadeo, en Chromium sobre dist/.
//   1) con texto al 100, 125 y 150 %, en el taller y en la prueba, ningún control de la barra sale de la pantalla ni pisa a otro (FPS incluido);
//   2) «?» y «Aa» no están en la barra: viven en «Más» de arriba;
//   3) sin parpadeo: con `blocky.vista` guardado, <html> ya trae data-tema/data-contraste/data-texto/data-movimiento cuando aparece <body>
//      (antes de que cargue el CSS del juego y de que corra src/main.ts).
// No corre en el CI (Playwright no está en el trabajo `verificar`). Uso: npx vite build && node tests/unit/vr13/barra-telefono.cjs
const { chromium } = require('playwright');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..', '..');
const PUERTO = 4313;
const BASE = `http://127.0.0.1:${PUERTO}/`;
const fallas = [];
const errores = [];
const afirmar = (c, m) => (console.log(`  ${c ? '✓' : '✗'} ${m}`), c || fallas.push(m), c);

/** Cajas de los hijos visibles de la barra (solapes de más de 1 px y salidas de la pantalla). */
const medirBarra = (page) =>
  page.evaluate(() => {
    const barra = document.querySelector('.bl-barra');
    const cajas = [...barra.children]
      .filter((e) => e.offsetParent !== null && getComputedStyle(e).visibility !== 'hidden' && !e.classList.contains('bl-separador'))
      .map((e) => {
        const r = e.getBoundingClientRect();
        return { id: e.dataset.prueba || e.dataset.accion || e.className, izq: r.left, der: r.right, ancho: r.width, desborda: e.scrollWidth - e.clientWidth };
      })
      .filter((c) => c.ancho > 0);
    const fuera = cajas.filter((c) => c.izq < -0.5 || c.der > innerWidth + 0.5).map((c) => `${c.id} ${c.izq.toFixed(0)}–${c.der.toFixed(0)}`);
    const pisan = cajas.filter((c) => c.desborda > 1).map((c) => `${c.id} se sale de su caja ${c.desborda} px`);
    for (let i = 1; i < cajas.length; i++) if (cajas[i].izq < cajas[i - 1].der - 1) pisan.push(`${cajas[i - 1].id} / ${cajas[i].id} (${(cajas[i - 1].der - cajas[i].izq).toFixed(0)} px)`);
    const sueltos = ['ayuda', 'vista'].filter((p) => {
      const b = barra.querySelector(`:scope > [data-prueba="${p}"]`);
      return b && b.offsetParent !== null;
    });
    return { clase: document.body.dataset.clase, fuera, pisan, sueltos, ids: cajas.map((c) => c.id), ancho: innerWidth };
  });

(async () => {
  const { preview } = await import('vite');
  const servidor = await preview({ root: RAIZ, logLevel: 'error', preview: { port: PUERTO, strictPort: true, host: '127.0.0.1' } });
  const navegador = await chromium.launch();
  try {
    for (const texto of [100, 125, 150]) {
      console.log(`1) 390 × 844 con toque, texto ${texto} %`);
      const ctx = await navegador.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, serviceWorkers: 'block' });
      await ctx.addInitScript((t) => {
        localStorage.setItem('blocky.vista', JSON.stringify({ tamanoTexto: t, tema: 'oscuro', contraste: 'alto', movimientoReducido: true }));
        // Atributos de <html> en el momento en que aparece <body> (el script en línea de index.html corre antes).
        new MutationObserver((_, o) => {
          if (document.body) {
            window.__attrsAlBody = Object.fromEntries([...document.documentElement.attributes].map((a) => [a.name, a.value]));
            o.disconnect();
          }
        }).observe(document, { childList: true, subtree: true });
      }, texto);
      const page = await ctx.newPage();
      page.on('console', (m) => m.type() === 'error' && errores.push(`${texto}: ${m.text()}`));
      page.on('pageerror', (e) => errores.push(`${texto}: ${e.message}`));
      await page.goto(BASE + '?ejemplo=chasis-esculpido');
      await page.waitForFunction(() => window.__blocky && window.__blocky.estado, null, { timeout: 60000 });
      await page.waitForTimeout(800);
      if (texto === 100) {
        const a = await page.evaluate(() => window.__attrsAlBody ?? {});
        afirmar(a['data-tema'] === 'oscuro' && a['data-contraste'] === 'alto' && a['data-movimiento'] === 'reducido', `sin parpadeo: <html> trae los atributos al aparecer <body> (${JSON.stringify(a)})`);
      } else {
        const a = await page.evaluate(() => window.__attrsAlBody ?? {});
        afirmar(a['data-texto'] === String(texto), `sin parpadeo: data-texto="${texto}" al aparecer <body>`);
      }
      let m = await medirBarra(page);
      afirmar(m.clase === 'CV', `clase de tamaño CV (${m.clase})`);
      afirmar(m.fuera.length === 0, `taller: nada sale de los ${m.ancho} px (${m.fuera.join(', ') || m.ids.join(' · ')})`);
      afirmar(m.pisan.length === 0, `taller: ningún control pisa a otro (${m.pisan.join(', ') || 'ok'})`);
      afirmar(m.sueltos.length === 0, `«?» y «Aa» no están sueltos en la barra (${m.sueltos.join(', ') || 'en «Más»'})`);
      await page.click('[data-prueba="probar"]');
      await page.waitForTimeout(1200);
      m = await medirBarra(page);
      afirmar(m.fuera.length === 0 && m.pisan.length === 0, `prueba: la barra cabe (${[...m.fuera, ...m.pisan].join(', ') || m.ids.join(' · ') || 'oculta'})`);
      await ctx.close();
    }
  } finally {
    await navegador.close();
    await servidor.close();
  }
  afirmar(errores.length === 0, `sin errores de consola (${errores.slice(0, 3).join(' | ')})`);
  console.log(fallas.length ? `FALLA (${fallas.length})` : 'PASA');
  process.exit(fallas.length ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
