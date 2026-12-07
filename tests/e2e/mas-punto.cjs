// «+ Punto» al guardar un ensamble (EG4 de BibliotecaEnsambles.md), de punta a punta en Chromium (Playwright).
// La revisión en vivo de F6 lo marcó dudoso: tocar un punto no lo sumaba. Aquí: elegir el motor y su tanque con Mover → «Todo»,
// «Guardar como ensamble», «+ Punto» y tocar un punto de unión libre de una pieza elegida; la lista de puntos de montaje crece en uno.
// En 1280 × 800 con ratón y en 390 × 844 con toque. Uso: node tests/e2e/mas-punto.cjs. Sale con código 1 si algo falla.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const { elegirTodo } = require('./f9-hojas.cjs');

const RAIZ = path.resolve(__dirname, '..', '..');
const CAPTURAS = path.join(RAIZ, 'tests', 'capturas', 'mas-punto');
const PUERTO = 4272;
const BASE = `http://127.0.0.1:${PUERTO}/`;
const errores = [];
const fallas = [];
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
function afirmar(cond, msg) {
  console.log(`  ${cond ? '✓' : '✗'} ${msg}`);
  if (!cond) fallas.push(msg);
}
const TAM = [
  { id: 'laptop', w: 1280, h: 800, tactil: false },
  { id: 'iphone-v', w: 390, h: 844, tactil: true },
];

async function probar(browser, t, plano) {
  console.log(`\n== «+ Punto» · ${t.id} ==`);
  const ctx = await browser.newContext({ viewport: { width: t.w, height: t.h }, isMobile: t.tactil, hasTouch: t.tactil, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errores.push(`${t.id}: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && errores.push(`${t.id} consola: ${m.text()}`));
  await page.goto(BASE);
  await page.waitForFunction(() => window.__blocky, null, { timeout: 120000 });
  await esperar(500);
  const tocar = async (sel) => {
    const l = page.locator(`${sel} >> visible=true`).first();
    if (t.tactil) await l.tap({ timeout: 6000 });
    else await l.click({ timeout: 6000 });
    await esperar(250);
  };
  const tocarEn = async (p) => {
    if (t.tactil) await page.touchscreen.tap(p.x, p.y);
    else await page.mouse.click(p.x, p.y);
    await esperar(400);
  };
  await tocar('[data-prueba="planos"]');
  await page.setInputFiles('.bl-planos__importar input', { name: 'Motor y tanque.json', mimeType: 'application/json', buffer: Buffer.from(plano.json) });
  await page.waitForFunction((n) => window.__blocky.estado().grafo.piezas.length === n, plano.piezas, { timeout: 20000 });
  await esperar(400);
  if (await page.locator('[data-prueba="modal-planos"]').isVisible()) await page.click('[data-accion="cerrar-planos"]').catch(() => {});
  // F9: «Elegir lo unido»; F10 (cierre de la tanda 6, D-94): la barra lleva «Guardar como pieza» y «Guardar como ensamble» está en «Más».
  await elegirTodo(page, t.tactil);
  await tocar('[data-prueba="ctx-mas"]');
  await tocar('.bl-ctx-menu [data-prueba="ctx-guardar"]');
  await page.waitForSelector('.bl-ensamble-guardar:not([hidden])', { timeout: 5000 });
  await esperar(300);
  const contar = () => page.$$eval('.bl-ensamble-guardar [data-ens="quitar-punto"]', (b) => b.length);
  const antes = await contar();
  await tocar('.bl-ensamble-guardar [data-ens="sumar-punto"]');
  afirmar(await page.locator('[data-ens="listo-punto"] >> visible=true').count() > 0, 'sale la franja «Toca un punto…» con «Listo»');
  // Puntos de las piezas elegidas que se ven en el lienzo y que el raycast da como esa pieza.
  const candidatos = await page.evaluate(() => {
    const b = window.__blocky;
    const r = [];
    for (const pz of b.estado().grafo.piezas) {
      for (const punto of ['x+', 'x-', 'y+', 'y-', 'z+', 'z-']) {
        const q = b.enPantalla(pz.uid, punto);
        const e = q && document.elementFromPoint(q.x, q.y);
        const hit = q && e && e.tagName === 'CANVAS' ? b.escena.raycastPiezas(q.x, q.y) : null;
        if (hit && hit.pieza === pz.uid) r.push({ uid: pz.uid, punto, x: q.x, y: q.y });
      }
    }
    return r;
  });
  console.log(`  ${candidatos.length} puntos tocables: ${candidatos.map((c) => `${c.uid}:${c.punto}`).join(' ')}`);
  let despues = antes;
  const intentos = [];
  for (const c of candidatos) {
    if (!(await page.locator('[data-ens="listo-punto"] >> visible=true').count())) await tocar('.bl-ensamble-guardar [data-ens="sumar-punto"]');
    await tocarEn(c);
    despues = await contar().catch(() => despues);
    const aviso = (await page.textContent('.bl-avisos').catch(() => '') || '').replace(/\s+/g, ' ').trim().slice(-120);
    intentos.push(`${c.uid}:${c.punto} → ${despues}${aviso ? ` («${aviso}»)` : ''}`);
    if (despues > antes) break;
  }
  intentos.forEach((i) => console.log(`    ${i}`));
  await page.screenshot({ path: path.join(CAPTURAS, `${t.id}-mas-punto.png`) });
  afirmar(despues === antes + 1, `«+ Punto» suma un punto de montaje (${antes} → ${despues})`);
  await ctx.close();
}

(async () => {
  fs.mkdirSync(CAPTURAS, { recursive: true });
  const { createServer } = await import(path.join(RAIZ, 'node_modules', 'vite', 'dist', 'node', 'index.js'));
  const servidor = await createServer({ root: RAIZ, logLevel: 'error', server: { port: PUERTO, strictPort: true, host: '127.0.0.1' } });
  await servidor.listen();
  const serial = await servidor.ssrLoadModule('/src/vehiculo/serializacion.ts');
  const mot = await servidor.ssrLoadModule('/src/editor/motor.ts');
  const suelto = mot.motorEnBanco();
  delete suelto.anclaBanco;
  const plano = { json: JSON.stringify(serial.serializarGrafo(suelto)), piezas: suelto.piezas.length };
  const browser = await chromium.launch();
  try {
    for (const t of TAM) await probar(browser, t, plano);
  } catch (e) {
    fallas.push(`se cortó: ${e.message.split('\n')[0]}`);
    console.log('  ✗ se cortó: ' + e.message.split('\n')[0]);
  }
  await browser.close();
  await servidor.close();
  afirmar(errores.length === 0, `sin errores de consola (${errores.length})${errores.length ? ' — ' + errores.slice(0, 3).join(' | ') : ''}`);
  console.log(fallas.length ? `\n${fallas.length} falla(s)` : '\nTodo en verde');
  process.exit(fallas.length ? 1 : 0);
})();
