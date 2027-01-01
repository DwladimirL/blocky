// BL-T24-SONIDO · los motores propios sobre un contexto de audio de verdad, en Chromium y con el código empaquetado: el sintetizador monta sin errores de consola, el cambio de motor no deja
// hueco, y en pausa, roto y al salir queda en silencio. Lo que se juzga a oído no lo dice esto.
// Uso: node tests/unit/sonido-f24/en-chromium.cjs
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');

const RAIZ = path.resolve(__dirname, '..', '..', '..');

(async () => {
  const { build, preview } = await import('vite');
  const sale = fs.mkdtempSync(path.join(os.tmpdir(), 'sonido-f24-'));
  const comun = { root: RAIZ, configFile: false, logLevel: 'warn' };
  await build({ ...comun, worker: { format: 'es' }, build: { outDir: sale, emptyOutDir: true, rollupOptions: { input: path.join(__dirname, 'pagina.html') } } });
  const servidor = await preview({ ...comun, build: { outDir: sale }, preview: { port: 4297, host: '127.0.0.1' } });
  const navegador = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const fallas = [];
  try {
    const page = await navegador.newPage();
    page.on('console', (m) => ['error', 'warning'].includes(m.type()) && fallas.push(`consola: ${m.text()}`));
    page.on('pageerror', (e) => fallas.push(`página: ${e.message}`));
    await page.goto('http://127.0.0.1:4297/tests/unit/sonido-f24/pagina.html');
    await page.waitForFunction(() => window.correr);
    const r = await page.evaluate(() => window.correr());
    console.log(JSON.stringify(r));
    const afirmar = (si, que) => {
      console.log(`  ${si ? '✓' : '✗'} ${que}`);
      if (!si) fallas.push(que);
    };
    afirmar(r.entero > 0.02, 'el motor completo suena');
    afirmar(r.cambioMin > 0.1 * r.entero, 'al cambiar de motor no hay hueco');
    afirmar(r.pausa < 0.002, 'en pausa no suena');
    afirmar(r.vuelveMax < 1.5 * r.segundoMax, 'al volver no suena más fuerte que antes de la pausa');
    afirmar(r.trasRoto < 0.002, 'roto, calla');
    afirmar(r.trasSalir < 0.002, 'al salir queda en silencio');
  } finally {
    await navegador.close();
    await servidor.close();
    fs.rmSync(sale, { recursive: true, force: true });
  }
  for (const f of fallas) console.log(`FALLA ${f}`);
  console.log(fallas.length ? 'CON FALLAS' : 'PASA');
  process.exit(fallas.length ? 1 : 0);
})();
