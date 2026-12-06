// BL-VR-5: el banco de pruebas en los siete tamaños de Distribucion.md, con la primera biela (un mecanismo sin ruedas ni motores).
// Comprueba: (1) en táctil, sin joystick ni freno en el banco (D8) y los botones de grupo a la vista; (2) el HUD del banco muestra «Giro máx.»,
// «Par máx.» y «Potencia» con su unidad, y no «Frenado» ni «Giro» de carro; con el grupo 1 apretado, «Giro máx.» deja el «—»;
// (3) en «Mover», los pasos (0,01 m … 0,50 m) y los giros van en una fila, cada botón en una sola línea y dentro del panel.
// Uso: node tests/e2e/banco-telefono.cjs [carpeta de capturas] [--solo=<id de tamaño>]. Sale con código 1 si algo falla.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const { cerrarHoja, elegirTodo } = require('./f9-hojas.cjs');

const RAIZ = path.resolve(__dirname, '..', '..');
const SALIDA = path.resolve(process.argv.find((a, i) => i >= 2 && !a.startsWith('--')) || path.join(RAIZ, 'tests', 'capturas', 'banco-telefono'));
const SOLO = (process.argv.find((a) => a.startsWith('--solo=')) || '').slice(7);
const PUERTO = 4243;
const BASE = `http://127.0.0.1:${PUERTO}/`;
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

const TAMANOS = [
  { id: 'iphone-v', w: 390, h: 844, clase: 'CV', tactil: true },
  { id: 'iphone-grande-v', w: 430, h: 932, clase: 'CV', tactil: true },
  { id: 'iphone-h', w: 844, h: 390, clase: 'CH', tactil: true },
  { id: 'iphone-grande-h', w: 932, h: 430, clase: 'CH', tactil: true },
  { id: 'ipad-v', w: 810, h: 1080, clase: 'M', tactil: true },
  { id: 'ipad-h', w: 1080, h: 810, clase: 'A', tactil: true },
  { id: 'laptop', w: 1280, h: 800, clase: 'A', tactil: false },
];

const fallas = [];
const comprobar = (t, ok, texto) => {
  console.log(`  ${ok ? '✓' : '✗'} ${texto}`);
  if (!ok) fallas.push(`${t.id}: ${texto}`);
};

async function abrir(browser, t) {
  const ctx = await browser.newContext({ viewport: { width: t.w, height: t.h }, isMobile: t.tactil, hasTouch: t.tactil, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => fallas.push(`${t.id}: error de página ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && fallas.push(`${t.id}: consola ${m.text()}`));
  await page.goto(BASE + '?escenario=banco&ejemplo=primera-biela');
  await page.waitForFunction(() => window.__blocky, null, { timeout: 120000 });
  await esperar(500);
  const tocar = async (sel) => {
    if (t.tactil) await page.tap(sel);
    else await page.click(sel);
    await esperar(300);
  };
  return { ctx, page, tocar };
}

const visible = (page, sel) => page.locator(sel).first().isVisible().catch(() => false);

// F9: «Mover» ya no es una hoja con pasos y giros (BL-P7): es el gizmo de lo elegido y la barra contextual. Se comprueba lo mismo
// en la barra: una sola fila, cada botón en una línea, dentro de la pantalla y con zonas de toque de al menos 44 px.
async function mover(page, t, tocar) {
  await elegirTodo(page, t.tactil);
  await esperar(300);
  const filas = await page.evaluate(() => {
    const barra = document.querySelector('[data-prueba="barra-contextual"]');
    if (!barra || !barra.offsetParent) return null;
    const botones = [...barra.querySelectorAll('button')].filter((b) => b.offsetParent).map((b) => {
      const r = b.getBoundingClientRect();
      const rango = document.createRange();
      // El nombre bajo el icono es el diseño de la barra (BL-P7): lo que no debe partirse es el nombre.
      rango.selectNodeContents(b.querySelector('[class$="-nombre"]') ?? b);
      const lineas = new Set([...rango.getClientRects()].map((x) => Math.round(x.top))).size;
      return { texto: b.textContent.trim(), top: Math.round(r.top), izq: r.left, der: r.right, alto: r.height, ancho: r.width, lineas };
    });
    return [{ nombre: 'barra contextual', botones, panelIzq: 0, panelDer: innerWidth }];
  });
  comprobar(t, !!filas && filas.length === 1 && filas[0].botones.length > 0, 'barra contextual a la vista con lo elegido');
  for (const f of filas || []) {
    const tops = new Set(f.botones.map((b) => b.top));
    // En CH la barra va de pie en el borde izquierdo, en el sitio de la tira de piezas (Seleccion.md § Dónde va la barra): una sola columna.
    if (t.clase === 'CH') {
      const izqs = new Set(f.botones.map((b) => Math.round(b.izq)));
      comprobar(t, izqs.size === 1, `${f.nombre}: una sola columna en el borde (${f.botones.length} botones)`);
    } else comprobar(t, tops.size === 1, `${f.nombre}: una sola fila (${f.botones.length} botones)`);
    const partidos = f.botones.filter((b) => b.lineas > 1).map((b) => b.texto);
    comprobar(t, partidos.length === 0, `${f.nombre}: cada botón en una línea${partidos.length ? ' (partidos: ' + partidos.join(', ') + ')' : ''}`);
    const fuera = f.botones.filter((b) => b.izq < f.panelIzq - 0.5 || b.der > f.panelDer + 0.5).map((b) => b.texto);
    comprobar(t, fuera.length === 0, `${f.nombre}: dentro de la pantalla${fuera.length ? ' (fuera: ' + fuera.join(', ') + ')' : ''}`);
    const chicos = f.botones.filter((b) => b.alto < 44 || b.ancho < 44).map((b) => `${b.texto} ${Math.round(b.ancho)}×${Math.round(b.alto)}`);
    comprobar(t, chicos.length === 0, `${f.nombre}: zonas de toque ≥ 44 px${chicos.length ? ' (' + chicos.join(', ') + ')' : ''}`);
  }
  await page.screenshot({ path: path.join(SALIDA, `mover-${t.id}.png`) });
  await cerrarHoja(page, t.tactil);
}

async function banco(page, t, tocar) {
  await tocar('[data-prueba="probar"]');
  await esperar(1200);
  const hud = async () => (await page.locator('.bl-hud__cifras').first().innerText().catch(() => '')).replace(/\s+/g, ' ');
  let texto = await hud();
  comprobar(t, !/Frenado|Distancia de frenado|Radio de giro/.test(texto), `HUD sin «Frenado» ni «Giro» de carro: «${texto.slice(0, 120)}»`);
  comprobar(t, /Giro máx\./.test(texto) && /Par máx\./.test(texto) && /Potencia/.test(texto), 'HUD con «Giro máx.», «Par máx.» y «Potencia»');
  comprobar(t, !/Velocidad/.test(texto), 'HUD sin «Velocidad» (el banco está anclado)');
  if (t.tactil) {
    comprobar(t, !(await visible(page, '[data-prueba="joystick"]')), 'sin joystick en el banco');
    comprobar(t, !(await visible(page, '[data-prueba="freno"]')), 'sin freno en el banco');
    comprobar(t, await visible(page, '[data-prueba="accion-grupo-1"]'), 'botón del grupo 1 a la vista');
    await page.tap('[data-prueba="accion-grupo-1"]').catch(() => {});
  } else {
    await page.keyboard.press('Digit1');
  }
  await esperar(3000);
  texto = await hud();
  const giro = texto.match(/Giro máx\.\s*([—\d.,]+)\s*rpm/);
  comprobar(t, !!giro && giro[1] !== '—', `con el grupo 1, «Giro máx.» mide (${giro ? giro[1] + ' rpm' : 'sin cifra'})`);
  await page.screenshot({ path: path.join(SALIDA, `banco-${t.id}.png`) });
}

(async () => {
  fs.mkdirSync(SALIDA, { recursive: true });
  const { createServer } = await import('vite');
  const servidor = await createServer({ root: RAIZ, logLevel: 'error', server: { port: PUERTO, strictPort: true, host: '127.0.0.1' } });
  await servidor.listen();
  const browser = await chromium.launch();
  try {
    for (const t of TAMANOS.filter((x) => !SOLO || x.id === SOLO)) {
      console.log(`\n== ${t.id} · ${t.w} × ${t.h} · ${t.clase} ==`);
      const { ctx, page, tocar } = await abrir(browser, t);
      try {
        comprobar(t, (await page.evaluate(() => document.body.dataset.clase)) === t.clase, `clase de tamaño ${t.clase}`);
        await mover(page, t, tocar);
        await banco(page, t, tocar);
      } catch (e) {
        comprobar(t, false, `script: ${e.message.split('\n')[0]}`);
      } finally {
        await ctx.close();
      }
    }
  } finally {
    await browser.close();
    await servidor.close();
  }
  console.log(`\n${fallas.length ? fallas.length + ' fallas:\n' + fallas.join('\n') : 'todo en verde'}`);
  process.exit(fallas.length ? 1 : 0);
})();
