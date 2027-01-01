// BL-T24-DIBUJO: el motor fundido contra el del taller de motores, en Chromium. Mide cuánto se aparta la silueta, qué gasta un cuadro y qué queda vivo tras poner y quitar 50 veces.
// Uso: node tests/unit/dibujo-f24/siluetas.cjs [--fotos carpeta] [--motores id,id]
const { chromium } = require('playwright');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const opcion = (n) => (process.argv.includes(n) ? process.argv[process.argv.indexOf(n) + 1] : null);
const MOTORES = (opcion('--motores') ?? 'v8-cruzado,rotativo,radial,v24,triangulo,giratoria').split(',');
const FOTOS = opcion('--fotos');
/** Lo más que puede no coincidir la silueta, y a cuántos mm de ella puede quedar un punto. */
const [DISTINTO_MAX, LEJOS_MAX_MM] = [0.02, 15];

(async () => {
  const { build } = await import('vite');
  const sale = fs.mkdtempSync(path.join(os.tmpdir(), 'siluetas-'));
  await build({ configFile: false, logLevel: 'error', root: __dirname, build: { outDir: sale, emptyOutDir: true, minify: false, lib: { entry: path.join(__dirname, 'siluetas-pagina.ts'), formats: ['iife'], name: 'S', fileName: () => 's.js', cssFileName: 's' } } });
  const navegador = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const fallas = [];
  try {
    const page = await navegador.newPage();
    page.on('console', (m) => ['error', 'warning'].includes(m.type()) && !/GPU stall|swiftshader/i.test(m.text()) && fallas.push(`consola: ${m.text()}`));
    page.on('pageerror', (e) => fallas.push(`página: ${e.message}`));
    await page.setContent('<!doctype html><html lang="es"><body></body></html>');
    await page.addStyleTag({ path: path.join(sale, 's.css') });
    await page.addScriptTag({ path: path.join(sale, 's.js') });
    for (const id of MOTORES) {
      const r = await page.evaluate((x) => window.comparar(x, 333), id);
      const peor = r.vistas.reduce((a, v) => ({ distinto: Math.max(a.distinto, v.distinto), mm: Math.max(a.mm, v.lejosPx * v.mmPorPx) }), { distinto: 0, mm: 0 });
      const bien = peor.distinto <= DISTINTO_MAX && peor.mm <= LEJOS_MAX_MM && r.conSombra.llamadas <= 12 && r.conSombra.triangulos <= 35000;
      console.log(`${bien ? '✓' : '✗'} ${id}: silueta distinta ${r.vistas.map((v) => `${v.nombre} ${(v.distinto * 100).toFixed(2)} %`).join(' · ')}; lo más lejos ${peor.mm.toFixed(1)} mm (1 px = ${r.vistas[0].mmPorPx.toFixed(1)}) · ${r.conSombra.llamadas} llamadas y ${r.conSombra.triangulos} triángulos con sombra · detalle quitado ${r.errorMm} mm`);
      if (!bien) fallas.push(id);
      if (FOTOS) {
        fs.mkdirSync(FOTOS, { recursive: true });
        for (const [n, u] of Object.entries(r.fotos)) fs.writeFileSync(path.join(FOTOS, `${id}-${n}.png`), Buffer.from(u.split(',')[1], 'base64'));
      }
    }
    const m = await page.evaluate(() => window.ponerYQuitar(50));
    const limpio = JSON.stringify(m.antes) === JSON.stringify(m.despues);
    console.log(`${limpio ? '✓' : '✗'} poner y quitar 50 veces: antes ${JSON.stringify(m.antes)} · con un motor ${JSON.stringify(m.lleno)} · al final ${JSON.stringify(m.despues)}`);
    if (!limpio) fallas.push('memoria');
  } finally {
    await navegador.close();
    fs.rmSync(sale, { recursive: true, force: true });
  }
  if (fallas.length) {
    console.log(`Fallas: ${fallas.join(' | ')}`);
    process.exitCode = 1;
  }
})();
