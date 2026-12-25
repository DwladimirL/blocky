// Arreglos de la revisión en vivo de F12 (BL-T12-ARREGLOS sobre BL-F12-VIVO), de punta a punta en Chromium sobre dist/:
//   en 1280 × 800 (ratón) y 1366 × 1024 (dedo, clase A), sin bandera (F12 encendida por defecto desde BL-T12-BANDERA):
//   - la tarjeta «Escenario» no queda en la prueba (3) y la banda de avisos va bajo el HUD (2);
//   - A1 «La cinta no arrastra» sale con caja y lona de fricción 0 (5), con la insignia «!» sobre la caja (10);
//   - tocar una caja en la prueba abre su placa (10); la leyenda sale en la primera prueba con objetos (10);
//   - en «Mundo · Objetos», la columna de cámara no tapa el botón del escenario (4);
//   con `?f12=0`: un plano con Cinta la abre como Cinta (no «?») y la prueba dice A6 (6).
// Uso: npx vite build && node tests/e2e/arreglos-f12.cjs
const { chromium } = require('playwright');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..');
const PUERTO = 4294;
const BASE = `http://127.0.0.1:${PUERTO}/`;
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const fallas = [];
const errores = [];
function afirmar(cond, msg) {
  console.log(`  ${cond ? '✓' : '✗'} ${msg}`);
  if (!cond) fallas.push(msg);
  return cond;
}

const ESCENARIO = JSON.stringify({
  formato: 'blocky.escenario',
  version: 1,
  id: 'arreglos',
  nombre: 'Arreglos',
  base: 'suelo-con-rampa',
  creado: '2026-12-18T10:00:00Z',
  actualizado: '2026-12-18T10:00:00Z',
  elementos: [
    { id: 'c1', tipo: 'suelto', posicion: [3, 0.5, 6], medidas: [0.5, 0.5, 0.5], rotacion: [0, 0, 0], friccion: 0.6, masaKg: 20 },
    { id: 'k1', tipo: 'cinta', posicion: [6, 0.1, 8], medidas: [1, 0.2, 6], rotacion: [0, 0, 0], friccion: 0, cinta: { velocidadMs: 2 } },
    { id: 'c2', tipo: 'suelto', posicion: [6, 0.5, 6], medidas: [0.5, 0.5, 0.5], rotacion: [0, 0, 0], friccion: 0, masaKg: 10 },
  ],
});

async function abrir(ctx, ruta, etiqueta) {
  const page = await ctx.newPage();
  page.on('console', (m) => m.type() === 'error' && errores.push(`${etiqueta} · consola: ${m.text()}`));
  page.on('pageerror', (e) => errores.push(`${etiqueta} · página: ${e.message}`));
  await page.goto(BASE + ruta);
  await page.waitForFunction(() => window.__blocky && window.__blocky.estado, null, { timeout: 60000 });
  await esperar(500);
  return page;
}

async function pulsar(page, t, sel) {
  const l = page.locator(`${sel} >> visible=true`).first();
  if (t.tactil) await l.tap({ timeout: 5000 });
  else await l.click({ timeout: 5000 });
  await esperar(250);
}

const caja = (page, sel) => page.evaluate((s) => {
  const e = [...document.querySelectorAll(s)].find((x) => x.offsetParent);
  if (!e) return null;
  const r = e.getBoundingClientRect();
  return { l: r.left, t: r.top, r: r.right, b: r.bottom };
}, sel);
const cruzan = (a, b) => !!a && !!b && a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;

async function conF12(ctx, t) {
  console.log(`F12 encendida · ${t.id}`);
  const page = await abrir(ctx, '?ejemplo=chasis-esculpido', t.id);
  // BL-VR-11: «Vía/Mundo» está en «Más» de la barra superior.
  if ((await page.locator('[data-prueba="boton-via"] >> visible=true').count()) === 0) await pulsar(page, t, '[data-prueba="primeros-mas"]');
  await pulsar(page, t, '[data-prueba="boton-via"]');
  await pulsar(page, t, '[data-pestana-mundo="objetos"]');
  await page.waitForFunction(() => window.__blockyF12.abierto(), null, { timeout: 5000 });
  await page.evaluate(async (texto) => {
    const m = window.__blockyF12.modo();
    await m.listo;
    await m.importar(texto);
    await m.guardarAhora();
  }, ESCENARIO);
  await esperar(400);
  afirmar((await page.evaluate(() => window.__blocky.estado().modo)) === 'mundo', 'estado().modo es «mundo» con Objetos abierto (pedido del cierre)');
  const nombre = await caja(page, '[data-esc-barra="escenarios"]');
  const camara = await caja(page, '[data-prueba="camara-taller"] .bl-camara-taller__columna');
  afirmar(!cruzan(nombre, camara), 'la columna de cámara no tapa el botón del escenario abierto (4)');
  await pulsar(page, t, '[data-prueba="esc-probar"]');
  await page.waitForFunction(() => window.__blocky.estado().modo === 'manejo', null, { timeout: 8000 });
  await esperar(600);
  afirmar(!(await caja(page, '[data-prueba="stats-escenario"]')), 'la tarjeta «Escenario» no queda en la prueba (3)');
  afirmar(((await page.evaluate(() => window.__blockyF12.placa())) || '').startsWith('Café con flejes'), 'la leyenda sale en la primera prueba con objetos (10)');
  // A1: caja c2 de fricción 0 sobre la lona de fricción 0 a 2 m/s.
  await page.waitForFunction(() => window.__blockyF12.banda().some((a) => a.tipo === 'cinta-no-arrastra'), null, { timeout: 8000 }).catch(() => {});
  const banda = await page.evaluate(() => window.__blockyF12.banda().map((a) => a.tipo));
  afirmar(banda.includes('cinta-no-arrastra'), `A1 «La cinta no arrastra» sale (5) — banda: ${banda.join(', ') || 'vacía'}`);
  await esperar(300);
  const hud = await caja(page, '[data-prueba="hud"]');
  const aviso = await caja(page, '[data-prueba="aviso12"]');
  afirmar(!!aviso && !!hud && aviso.t >= hud.b - 1, 'la banda va bajo el HUD, sin tapar sus cifras (2)');
  afirmar(await page.evaluate(() => window.__blockyF12.insignia()), 'la insignia «!» sale sobre la caja que resbala (10)');
  // Tocar la caja c1 en la prueba.
  const p = await page.evaluate(() => {
    const q = window.__blockyF12.poses().find((x) => x.id === 'c1');
    return q ? window.__blockyF12.enPantallaPrueba(q.posicion) : null;
  });
  if (afirmar(!!p, 'la caja c1 está en pantalla en la prueba')) {
    const r = await page.evaluate(({ x, y }) => window.__blockyF12.tocarEnPrueba(x, y), p);
    await esperar(200);
    const placa = await page.evaluate(() => window.__blockyF12.placa());
    afirmar(r && r.id === 'c1' && /Caja suelta · 20 kg/.test(placa || ''), `tocar la caja abre su placa (10) — «${placa}»`);
  }
  await page.close();
}

/** BL-T12-ARREGLOS 1 (M1–M5): Modelar · Forma con fricción y rebote; la hoja «Material · Bloque» con teclado o con el dedo. */
async function formaF12(ctx, t) {
  console.log(`Forma con F12 · ${t.id}`);
  const page = await abrir(ctx, '?ejemplo=chasis-esculpido', `forma-${t.id}`);
  const uids = await page.evaluate(() => window.__blocky.estado().grafo.piezas.map((p) => p.uid));
  let uid = null;
  for (const u of uids) {
    const p = await page.evaluate((u) => {
      const b = window.__blocky;
      const c = b.enPantalla(u);
      if (!c) return null;
      for (let r = 0; r < 160; r += 4)
        for (let a = 0; a < 6.28; a += 0.3) {
          const x = c.x + r * Math.cos(a), y = c.y + r * Math.sin(a);
          const h = b.escena.raycastPiezas(x, y);
          if (h && h.pieza === u && !b.escena.asaBajo(x, y) && document.elementFromPoint(x, y)?.id === 'bl-lienzo') return { x, y };
        }
      return null;
    }, u);
    if (!p) continue;
    if (t.tactil) await page.touchscreen.tap(p.x, p.y);
    else await page.mouse.click(p.x, p.y);
    await esperar(700);
    if (!(await page.isVisible('[data-prueba="ctx-modelar"]'))) continue;
    await pulsar(page, t, '[data-prueba="ctx-modelar"]');
    if (await page.locator('[data-prueba="forma-material"][data-material-abrir] >> visible=true').count()) { uid = u; break; }
    await page.keyboard.press('Escape');
    await esperar(200);
  }
  if (!afirmar(!!uid, 'hay una pieza con material para elegir en Forma')) return page.close();
  const fr = await page.locator('[data-cifra="friccion"] >> visible=true').first().innerText();
  const rb = await page.locator('[data-cifra="rebote"] >> visible=true').first().innerText();
  afirmar(/Fricción\s+0,\d\d/.test(fr) && /Sube con/.test(fr), `M1 Fricción con cifra y qué la mueve — «${fr.slice(0, 60)}»`);
  afirmar(/Rebote\s+0,\d\d/.test(rb), `M1 Rebote con cifra — «${rb.slice(0, 40)}»`);
  const nMas = await page.evaluate(() => {
    const h = [...document.querySelectorAll('.bl-forma')].find((x) => !x.hidden);
    return h ? h.querySelectorAll('[data-avanzado] button, [data-avanzado] input, [data-avanzado] select').length : -1;
  });
  afirmar(nMas === 3, `M3 «Más» trae 3 controles (densidad, restablecer, comparar) — ${nMas}`);
  const antes = await page.evaluate((u) => window.__blocky.estado().grafo.piezas.find((p) => p.uid === u).material ?? null, uid);
  if (t.tactil) {
    await pulsar(page, t, '[data-prueba="forma-material"]');
    afirmar(await page.isVisible('.bl-hoja[data-herr="material"]'), 'M2 la hoja «Material · Bloque» se abre con el dedo');
    await pulsar(page, t, '[data-prueba="material-acero"]');
    const pie = await page.locator('[data-prueba="material-usar"] >> visible=true').innerText();
    afirmar(pie === 'Usar Acero', `M2 pie «${pie}»`);
    await pulsar(page, t, '[data-prueba="material-usar"]');
  } else {
    await page.focus('[data-prueba="forma-material"]');
    await page.keyboard.press('Enter');
    await esperar(250);
    afirmar(await page.evaluate(() => !!document.activeElement?.closest('[role=listbox]')), 'M5 Intro abre la lista con el foco en ella');
    for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowUp');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await esperar(150);
    const marcada = await page.evaluate(() => document.querySelector('.bl-material[aria-selected="true"]')?.dataset.material);
    afirmar(marcada === 'acero', `M5 ↓↓ desde Madera marca Acero — ${marcada}`);
    await page.keyboard.press('Enter');
  }
  await esperar(400);
  const despues = await page.evaluate((u) => window.__blocky.estado().grafo.piezas.find((p) => p.uid === u).material ?? null, uid);
  afirmar(despues === 'acero' && despues !== antes, `usar Acero cambia el material de la pieza (${antes} → ${despues})`);
  afirmar(!(await page.isVisible('.bl-hoja[data-herr="material"]')), 'tras usar, vuelve a Forma');
  const fr2 = await page.locator('[data-cifra="friccion"] >> visible=true').first().innerText();
  afirmar(/0,57/.test(fr2), `Forma dice la fricción del Acero — «${fr2.slice(0, 30)}»`);
  await page.close();
}

async function sinF12(ctx) {
  console.log('Con ?f12=0 · plano con Cinta');
  const page = await abrir(ctx, '?f12=0&ejemplo=chasis-esculpido', 'f12-0');
  await page.evaluate(() => {
    const g = structuredClone(window.__blocky.estado().grafo);
    g.piezas.push({ uid: 'k9', tipo: 'cinta', posicion: [0, 0.625, -1.25], rotacion: [0, 0, 0], enGrilla: false, cinta: { velocidadMs: 1 } });
    window.__blocky.f10.abrirGrafo(g);
  });
  await esperar(400);
  afirmar((await page.locator('[data-prueba="pieza-cinta"] >> visible=true').count()) === 0, 'con ?f12=0 la Cinta no está en la paleta');
  await page.locator('[data-accion="probar"] >> visible=true').first().click();
  // La Cinta va sin unir a propósito: desde F18 se avisa antes de entrar.
  await page.click('[data-prueba="aviso-probar-igual"]');
  await page.waitForFunction(() => window.__blocky.estado().modo === 'manejo', null, { timeout: 8000 });
  await esperar(500);
  const aviso = await page.evaluate(() => document.querySelector('[data-prueba="aviso12"]:not([hidden])')?.dataset.tipo ?? null);
  afirmar(aviso === 'cinta-quieta', `la prueba dice A6 «La cinta está quieta» (6) — ${aviso}`);
  await page.close();
}

(async () => {
  const { preview } = await import('vite');
  const srv = await preview({ root: RAIZ, logLevel: 'error', preview: { port: PUERTO, strictPort: true, host: '127.0.0.1' } });
  try {
    const nav = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
    for (const t of [
      { id: 'laptop-1280x800', w: 1280, h: 800, tactil: false },
      { id: 'ipad-h-1366x1024', w: 1366, h: 1024, tactil: true },
    ]) {
      const ctx = await nav.newContext({ viewport: { width: t.w, height: t.h }, hasTouch: t.tactil, isMobile: false });
      await conF12(ctx, t);
      await formaF12(ctx, t);
      await ctx.close();
    }
    const ctx = await nav.newContext({ viewport: { width: 1280, height: 800 } });
    await sinF12(ctx);
    await ctx.close();
    await nav.close();
  } finally {
    await srv.close();
  }
  const graves = errores.filter((e) => !/IndexedDB|favicon/.test(e));
  for (const e of graves) console.log(`  ! ${e}`);
  console.log(fallas.length || graves.length ? `FALLA: ${fallas.length} afirmaciones, ${graves.length} errores` : 'PASA');
  process.exit(fallas.length || graves.length ? 1 : 0);
})();
