// F10 (BL-T10-SIMETRIA) de punta a punta en Chromium (Playwright): simetría en X = 0 y «Duplicar volteado» (D-92, BL-P8 `Simetria.md`).
// Se ponen dos ruedas de un lado (el carro de ejemplo sin las de −X), se enciende el espejo (plano X = 0), se hace «Duplicar volteado» de las dos y se
// mueve una: su gemela se mueve reflejada. Se dibuja con la escena real de la app (`__blocky.escena`) y se calcula con `src/editor/simetria.ts`.
// Hasta que el cierre de la tanda enganche el botón y la tecla M (pedido en la entrega), las acciones se llaman por su función, no por la barra.
// Comprueba en pantalla: las cuatro ruedas, las gemelas a uno y otro lado del centro, la malla de la gemela con escala −1 en X, el plano a la vista.
// Tamaños: 1280 × 800 (laptop, teclado y ratón) y 1024 × 1366 (iPad Air 13" vertical, con toque). Capturas en tests/capturas/simetria/.
// Uso: node tests/e2e/simetria.cjs   (sirve con `vite` en modo dev para importar los módulos; no corre en el CI)
const { chromium } = require('playwright');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..');
const CAPTURAS = path.join(RAIZ, 'tests', 'capturas', 'simetria');
const PUERTO = 4237;
const URL_JUEGO = `http://localhost:${PUERTO}/`;
const fallas = [];
const errores = [];
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

function afirmar(cond, msg) {
  if (!cond) {
    fallas.push(msg);
    console.log('  ✗ ' + msg);
  } else console.log('  ✓ ' + msg);
}

const TAMANOS = [
  { id: 'laptop-1280x800', w: 1280, h: 800, tactil: false },
  { id: 'ipad-1024x1366', w: 1024, h: 1366, tactil: true },
];

async function servir() {
  const p = spawn(process.execPath, [path.join(RAIZ, 'node_modules', 'vite', 'bin', 'vite.js'), '--port', String(PUERTO), '--strictPort'], { cwd: RAIZ, stdio: 'pipe' });
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(URL_JUEGO)).ok) return p;
    } catch {}
    await esperar(200);
  }
  throw new Error('vite no arrancó');
}

/** Arma el estado en la página: módulos, el carro con dos ruedas de un lado, y lo dibuja. Guarda todo en `window.__simetria`. */
async function preparar(page) {
  await page.evaluate(async () => {
    const sim = await import('/src/editor/simetria.ts');
    const grupo = await import('/src/editor/grupo.ts');
    const { cargarCatalogo } = await import('/src/catalogo/index.ts');
    const { CARRO_EJEMPLO } = await import('/src/contratos/ejemplos/index.ts');
    const { cajaVehiculo } = await import('/src/vehiculo/geometria.ts');
    const def = cargarCatalogo().obtener;
    const fuera = new Set(['r2', 'r4']);
    const g = structuredClone(CARRO_EJEMPLO);
    g.piezas = g.piezas.filter((p) => !fuera.has(p.uid));
    g.uniones = g.uniones.filter((u) => !fuera.has(u.a.pieza) && !fuera.has(u.b.pieza));
    g.controles = g.controles.filter((c) => !fuera.has(c.pieza));
    const escena = window.__blocky.escena;
    const dibujar = (grafo) => {
      window.__simetria.grafo = grafo;
      escena.construirTaller(grafo, def);
    };
    window.__simetria = { sim, grupo, def, escena, dibujar, grafo: g };
    dibujar(g);
    escena.enfocar(cajaVehiculo(g, def), true, 0);
  });
}

/** Lo que se ve de una pieza: su centro en pantalla y la escala X de su malla en la escena. */
const enPantalla = (page, uid) =>
  page.evaluate((u) => {
    const s = window.__simetria;
    const p = s.grafo.piezas.find((x) => x.uid === u);
    const m = s.escena.mallas.get(u);
    return p ? { ...s.escena.aPantalla(p.posicion), posicion: p.posicion.slice(), escalaX: m ? m.scale.x : null, espejada: !!p.espejada, gemela: p.gemela ?? null } : null;
  }, uid);

async function recorrido(page, t) {
  const foto = (n) => page.screenshot({ path: path.join(CAPTURAS, `${t.id}-${n}.png`) });
  await preparar(page);
  await esperar(400);
  const ruedas = () => page.evaluate(() => window.__simetria.grafo.piezas.filter((p) => p.tipo === 'rueda').map((p) => p.uid));
  afirmar((await ruedas()).length === 2, 'dos ruedas de un lado');
  await foto('1-dos-ruedas');

  // Espejo encendido: el plano X = 0 se ve.
  await page.evaluate(() => window.__simetria.escena.mostrarPlanoEspejo(true));
  await esperar(200);
  afirmar(await page.evaluate(() => window.__simetria.escena.planoEspejoVisible), 'el plano X = 0 se ve con el espejo encendido');
  await foto('2-espejo');

  // Duplicar volteado de las dos ruedas.
  const r = await page.evaluate(() => {
    const s = window.__simetria;
    const r = s.sim.duplicarVolteado(s.grafo, s.def, ['r1', 'r3']);
    if (r.ok) s.dibujar(r.grafo);
    return { ok: r.ok, motivo: r.motivo, piezas: r.piezas, avisos: r.avisos };
  });
  afirmar(r.ok, `Volteado se hace (${r.motivo ?? r.avisos.join(' · ')})`);
  await esperar(300);
  afirmar((await ruedas()).length === 4, 'quedan cuatro ruedas');
  const centro = await page.evaluate(() => window.__simetria.escena.aPantalla([0, 0.25, 0]));
  const original = await enPantalla(page, 'r1');
  const gemela = await enPantalla(page, original.gemela);
  afirmar(gemela && gemela.espejada && gemela.gemela === 'r1', 'la copia es la gemela espejada de r1');
  afirmar(gemela && gemela.escalaX === -1 && original.escalaX === 1, `la gemela se dibuja con escala −1 en X (${gemela?.escalaX})`);
  afirmar(gemela && Math.sign(original.x - centro.x) !== Math.sign(gemela.x - centro.x), 'original y gemela, a uno y otro lado del centro en pantalla');
  await foto('3-volteado');

  // Mover una: la gemela sigue, reflejada, en el mismo paso.
  const m = await page.evaluate(() => {
    const s = window.__simetria;
    const antes = s.grafo;
    const movido = s.grupo.moverGrupo(antes, s.def, ['r1'], [0, 0, 0.25]);
    if (!movido.ok) return { ok: false, motivo: movido.motivo };
    const r = s.sim.aplicarEspejo(antes, movido.grafo, s.def);
    if (r.ok) s.dibujar(r.grafo);
    return { ok: r.ok, motivo: r.motivo };
  });
  afirmar(m.ok, `mover con el espejo se hace (${m.motivo ?? ''})`);
  await esperar(300);
  const o2 = await enPantalla(page, 'r1');
  const g2 = await enPantalla(page, o2.gemela);
  afirmar(o2.posicion[2] === 0.75 && g2.posicion[2] === 0.75 && g2.posicion[0] === -o2.posicion[0], `la gemela se movió reflejada (${o2.posicion} · ${g2.posicion})`);
  afirmar(Math.abs(o2.y - original.y) > 0.5 || Math.abs(o2.x - original.x) > 0.5, 'la original se movió en pantalla');
  afirmar(Math.abs(g2.y - gemela.y) > 0.5 || Math.abs(g2.x - gemela.x) > 0.5, 'la gemela se movió en pantalla');
  await foto('4-movida');

  // Con teclado (laptop) o con el dedo (iPad), la cámara se puede girar y el dibujo sigue: se gira la vista y se fotografía de frente.
  if (t.tactil) {
    const box = await page.locator('canvas').first().boundingBox();
    await page.touchscreen.tap(box.x + box.width / 2, box.y + 20);
  } else await page.keyboard.press('Escape');
  await page.evaluate(() => window.__simetria.escena.girarOrbita(1, 0, 0.6));
  await esperar(300);
  await foto('5-otra-vista');

  await page.evaluate(() => window.__simetria.escena.mostrarPlanoEspejo(false));
  afirmar(!(await page.evaluate(() => window.__simetria.escena.planoEspejoVisible)), 'el plano se va al apagar el espejo');
}

(async () => {
  fs.mkdirSync(CAPTURAS, { recursive: true });
  for (const f of fs.readdirSync(CAPTURAS)) if (f.endsWith('.png')) fs.unlinkSync(path.join(CAPTURAS, f));
  const servidor = await servir();
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  try {
    for (const t of TAMANOS) {
      console.log(`\n== ${t.id} ==`);
      const ctx = await browser.newContext({ viewport: { width: t.w, height: t.h }, deviceScaleFactor: 1, hasTouch: t.tactil, isMobile: false });
      const page = await ctx.newPage();
      page.on('pageerror', (e) => errores.push(`${t.id}: ${e.message}`));
      page.on('console', (m) => m.type() === 'error' && errores.push(`${t.id} consola: ${m.text()}`));
      await page.goto(URL_JUEGO);
      await page.waitForFunction(() => window.__blocky, null, { timeout: 60000 });
      await esperar(800);
      try {
        await recorrido(page, t);
      } catch (e) {
        fallas.push(`${t.id}: ${e.message}`);
        console.log('  ✗ ' + e.message);
        await page.screenshot({ path: path.join(CAPTURAS, `${t.id}-FALLA.png`) }).catch(() => {});
      }
      await ctx.close();
    }
  } finally {
    await browser.close();
    servidor.kill();
  }
  for (const e of errores) console.log('  ! ' + e);
  console.log(`\n${fallas.length + errores.length === 0 ? 'VERDE' : 'ROJO'} · ${fallas.length} fallas, ${errores.length} errores`);
  fs.writeFileSync(path.join(CAPTURAS, 'resultados.json'), JSON.stringify({ fallas, errores }, null, 2));
  process.exit(fallas.length + errores.length ? 1 : 0);
})();
