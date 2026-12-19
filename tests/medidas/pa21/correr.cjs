// Medida de `PA-21` en Chromium (BL-T11-MALLA). Levanta Vite en modo desarrollo, abre tests/medidas/pa21/medir.html y escribe el resultado en
// tests/medidas/pa21/resultado.json. Uso: node tests/medidas/pa21/correr.cjs   (Playwright ya instalado en la máquina; no corre en el CI)
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..', '..');
const PUERTO = 4191;

(async () => {
  const { createServer } = await import('vite');
  const servidor = await createServer({ root: RAIZ, logLevel: 'error', server: { port: PUERTO, strictPort: true, host: '127.0.0.1' } });
  await servidor.listen();
  const navegador = await chromium.launch();
  try {
    const pagina = await navegador.newPage();
    pagina.on('pageerror', (e) => console.error('error de la página:', e.message));
    await pagina.goto(`http://127.0.0.1:${PUERTO}/tests/medidas/pa21/medir.html`);
    await pagina.waitForFunction(() => window.__PA21 || window.__PA21_ERROR, null, { timeout: 600000 });
    const error = await pagina.evaluate(() => window.__PA21_ERROR);
    if (error) throw new Error(error);
    const r = await pagina.evaluate(() => window.__PA21);
    r.fecha = new Date().toISOString();
    r.chromium = navegador.version();
    fs.writeFileSync(path.join(__dirname, 'resultado.json'), JSON.stringify(r, null, 2) + '\n');
    console.log(`Chromium ${r.chromium} · ${r.nucleos} núcleos`);
    console.table(
      r.filas.map((f) => ({
        pieza: f.nombre,
        tri: f.triangulos,
        validarMs: f.validarMs,
        conv32: f.convexos32,
        conv32Ms: f.convexos32Ms,
        conv64: f.convexos64,
        conv64Ms: f.convexos64Ms,
        pincel100: f.pincel100mm ? `${f.pincel100mm.cuadroMedianaMs} / p95 ${f.pincel100mm.cuadroP95Ms} ms (${f.pincel100mm.verticesTocadosMax} v)` : '',
        pincel200: f.pincel200mm ? `${f.pincel200mm.cuadroMedianaMs} / p95 ${f.pincel200mm.cuadroP95Ms} ms (${f.pincel200mm.verticesTocadosMax} v)` : '',
      })),
    );
  } finally {
    await navegador.close();
    await servidor.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
