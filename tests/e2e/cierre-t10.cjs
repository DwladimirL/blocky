// Cierre de F10 (BL-T10-CIERRE) de punta a punta en Chromium (Playwright): los arreglos de la revisión en vivo (BL-F10-VIVO), sobre `?ejemplo=chasis-esculpido`.
// 1. «Más» es una hoja (`.bl-mas`, `Seleccion.md` v3 S8) en el sitio de las hojas de herramienta, no un menú junto a la barra; ✕ y Esc la cierran.
// 2. Encender «Modo técnico» cierra «Más»: queda la hoja técnica sola y la escena ≥ 60 % en el iPad.
// 3. En el iPad vertical con la hoja técnica, la barra es corta (sin Copiar ni Volteado) y no queda debajo de la hoja.
// 4. La hoja de colocar lleva «⇋ Espejo»: con el dedo se enciende antes de la primera pieza y cae con su gemela.
// 5. Mientras se coloca, la pista general («Toca una pieza…») no está.
// 7. Copiar dice «copiada · Pegar la pone donde toques» en la placa; pegar varias deja una placa fija «Pegar · 2 piezas · Toca dónde van» con ✕.
// 9. La placa «%» de Escala (técnico con lo unido) con contraste ≥ 4,5:1.
// Tamaños: 1280 × 800 ratón y teclado; 1024 × 1366 y 1366 × 1024 (iPad Air 13") con toque. Capturas en tests/capturas/cierre-t10/.
// Uso: npm run cierre-t10   (levanta Vite en modo dev; no corre en el CI)
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..');
const CAPTURAS = path.join(RAIZ, 'tests', 'capturas', 'cierre-t10');
const PUERTO = 4247;
const BASE = `http://127.0.0.1:${PUERTO}/?ejemplo=chasis-esculpido`;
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
  { id: 'ipad-1366x1024', w: 1366, h: 1024, tactil: true },
];

/** Escena libre en % (puntos de una rejilla de 48 × 48 donde lo de arriba es el lienzo o el gizmo), como BL-F10-VIVO. */
function escenaLibre() {
  let libre = 0;
  let total = 0;
  const vw = innerWidth;
  const vh = innerHeight;
  for (let x = 4; x < vw; x += vw / 48)
    for (let y = 4; y < vh; y += vh / 48) {
      total++;
      const e = document.elementFromPoint(x, y);
      if (e && (e.id === 'bl-lienzo' || e.closest('.bl-gizmo'))) libre++;
    }
  return Math.round((1000 * libre) / total) / 10;
}

/** Contraste de un elemento con texto sobre su fondo opaco (WCAG). */
function contraste(sel) {
  const el = document.querySelector(sel);
  if (!el) return null;
  const rgb = (c) => (c.match(/[\d.]+/g) || []).map(Number);
  const L = ([r, g, b]) => {
    const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  let bg = null;
  for (let p = el; p && !bg; p = p.parentElement) {
    const c = rgb(getComputedStyle(p).backgroundColor);
    if (c.length >= 3 && (c[3] === undefined || c[3] >= 0.99)) bg = c;
  }
  const fg = rgb(getComputedStyle(el).color);
  const a = L(fg);
  const b = L(bg);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

async function recorrido(nav, t) {
  console.log(`\n— ${t.id} (${t.tactil ? 'toque' : 'ratón y teclado'}) —`);
  const ctx = await nav.newContext({ viewport: { width: t.w, height: t.h }, hasTouch: t.tactil, isMobile: t.tactil, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errores.push(`${t.id}: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && errores.push(`${t.id} consola: ${m.text()}`));
  let n = 0;
  const captura = async (paso) => {
    n++;
    await esperar(250);
    const archivo = `${t.id}-${String(n).padStart(2, '0')}-${paso}.png`;
    await page.screenshot({ path: path.join(CAPTURAS, archivo) });
    console.log('  📷 ' + archivo);
  };
  const estado = () => page.evaluate(() => window.__blocky.estado());
  const visible = (sel) => page.locator(`${sel} >> visible=true`).count();
  const tocar = async (sel) => {
    const l = page.locator(`${sel} >> visible=true`).first();
    if (t.tactil) await l.tap({ timeout: 5000 });
    else await l.click({ timeout: 5000 });
    await esperar(350);
  };
  const tocarEn = async (q) => {
    if (t.tactil) await page.touchscreen.tap(q.x, q.y);
    else {
      await page.mouse.move(q.x - 3, q.y);
      await page.mouse.move(q.x, q.y);
      await esperar(120);
      await page.mouse.click(q.x, q.y);
    }
    await esperar(400);
  };
  const aPant = (p) => page.evaluate((q) => window.__blocky.escena.aPantalla(q), p);
  const soltar = async () => {
    await page.evaluate(() => document.activeElement?.blur());
    for (let i = 0; i < 3; i++) {
      await page.keyboard.press('Escape');
      await esperar(80);
    }
    await esperar(250);
  };
  /** Toca la pieza en un punto de su caja que esté libre en pantalla; true si quedó elegida. */
  const elegir = async (uid, sumar = false) => {
    const p = (await estado()).grafo.piezas.find((q) => q.uid === uid);
    const [x, y, z] = p.posicion;
    for (const c of [p.posicion, [x, y + 0.2, z], [x + 0.2 * Math.sign(x || 1), y, z], [x, y, z + 0.2], [x, y, z - 0.2]]) {
      const s = await aPant(c);
      if (!s || s.x < 0 || s.y < 0 || s.x > t.w || s.y > t.h) continue;
      const libre = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.id === 'bl-lienzo', [s.x, s.y]);
      if (!libre) continue;
      await tocarEn(s);
      const sel = (await estado()).seleccion.seleccion;
      if (sel.pieza === uid || (sel.piezas || []).includes(uid)) return true;
      if (!sumar) await soltar();
    }
    return false;
  };
  const rect = (sel) => page.evaluate((s) => {
    const e = [...document.querySelectorAll(s)].find((x) => x.getBoundingClientRect().width > 0);
    if (!e) return null;
    const r = e.getBoundingClientRect();
    return { l: r.left, t: r.top, r: r.right, b: r.bottom };
  }, sel);
  const cruzan = (a, b) => !!a && !!b && a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;
  const esIpad = t.tactil;

  await page.goto(BASE);
  await page.waitForFunction(() => !!window.__blocky?.f10, null, { timeout: 90000 });
  await esperar(1200);
  await page.evaluate(() => window.__blocky.tecnico.panel.fijarEncendido(false));

  // — 1. «Más» como hoja —
  afirmar(await elegir('b5'), 'elegir el Bloque 5 tocándolo');
  await tocar('.bl-ctx [data-accion="mas"]');
  const mas = await page.evaluate(() => {
    const h = document.querySelector('.bl-mas');
    return { hoja: !!h && !h.hidden, enHojas: !!h?.parentElement?.matches('.bl-hojas'), titulo: h?.querySelector('.bl-hoja__titulo')?.textContent, enCaja: !!document.querySelector('.bl-ctx-caja .bl-ctx-menu') };
  });
  afirmar(mas.hoja && mas.enHojas && !mas.enCaja, `«Más» abre una hoja en el sitio de las hojas (S8 v3), no un menú junto a la barra (${JSON.stringify(mas)})`);
  afirmar(/^Más · /.test(mas.titulo ?? ''), `la hoja dice «${mas.titulo}» (T1: «Más · Bloque»)`);
  afirmar(cruzan(await rect('.bl-mas'), await rect('.bl-ctx')) === false, '«Más» no tapa la barra');
  const escMas = await page.evaluate(escenaLibre);
  if (esIpad) afirmar(escMas >= 60, `con «Más» abierta la escena queda en ${escMas} % (≥ 60 % en el iPad)`);
  else console.log(`    escena con «Más»: ${escMas} %`);
  await captura('mas-hoja');
  await tocar('[data-prueba="mas-cerrar"]');
  afirmar((await visible('.bl-mas')) === 0, '✕ cierra «Más»');
  await tocar('.bl-ctx [data-accion="mas"]');
  await page.keyboard.press('Escape');
  await esperar(250);
  afirmar((await visible('.bl-mas')) === 0, 'Esc cierra «Más»');

  // — 2 y 3. Modo técnico desde «Más» —
  if ((await visible('.bl-ctx [data-accion="mas"]')) === 0) await elegir('b5');
  await tocar('.bl-ctx [data-accion="mas"]');
  await tocar('[data-prueba="modo-tecnico"]');
  await esperar(400);
  afirmar((await visible('.bl-tecnico')) === 1, 'el interruptor abre la hoja técnica');
  afirmar((await visible('.bl-mas')) === 0, 'al encender el técnico, «Más» se cierra (no queda detrás tapando la pieza)');
  const escTec = await page.evaluate(escenaLibre);
  if (esIpad) afirmar(escTec >= 60, `con la hoja técnica la escena queda en ${escTec} % (≥ 60 % en el iPad)`);
  else console.log(`    escena con la hoja técnica: ${escTec} %`);
  const barraTec = await page.evaluate(() => [...document.querySelectorAll('.bl-ctx [data-accion]')].map((b) => b.dataset.accion));
  const tapa = cruzan(await rect('.bl-tecnico'), await rect('.bl-ctx'));
  afirmar(!tapa, `la hoja técnica no tapa la barra (${barraTec.join(' · ')})`);
  if (t.w === 1024) afirmar(!barraTec.includes('copiar') && !barraTec.includes('volteado'), 'iPad vertical con hoja: barra corta (Copiar y Volteado pasan a «Más»)');
  await captura('tecnico');

  // — 9. «%» de Escala con lo unido —
  await soltar();
  if (await elegir('b5')) {
    await page.keyboard.press('Escape').catch(() => {});
  }
  await page.evaluate(() => window.__blocky.f10.elegirLoUnido?.());
  if ((await estado()).seleccion.seleccion.tipo !== 'grupo') {
    await elegir('b5');
    await tocar('.bl-ctx [data-accion="mas"]');
    await tocar('.bl-mas [data-accion="elegirLoUnido"]');
  }
  await esperar(400);
  const c = await page.evaluate(contraste, '.bl-tecnico__fila[data-fila="escala"] .bl-tecnico__letra');
  afirmar(c !== null && c >= 4.5, `la placa «%» de Escala a ${c?.toFixed(2)}:1 (≥ 4,5:1)`);
  await captura('tecnico-unido');
  await page.evaluate(() => window.__blocky.tecnico.panel.fijarEncendido(false));
  await soltar();

  // — 4 y 5. Espejo en la hoja de colocar; sin pista general al colocar —
  await page.evaluate(() => {
    const g = structuredClone(window.__blocky.estado().grafo);
    g.piezas = [];
    g.uniones = [];
    g.controles = [];
    window.__blocky.f10.abrirGrafo(g);
  });
  await esperar(500);
  await soltar();
  afirmar((await page.evaluate(() => window.__blocky.f10.espejo())) === false, 'el espejo empieza apagado');
  await tocar('[data-prueba="pieza-bloque"]');
  // F16: la barra de la mano reemplaza la hoja de colocar; el espejo está en su «Más».
  await tocar('[data-prueba="mano-mas-boton"]');
  afirmar((await visible('.bl-mano [data-prueba="colocar-espejo"]')) === 1, 'la barra de la mano lleva «⇋ Espejo» (SM2)');
  afirmar((await visible('[data-prueba="pista-taller"]')) === 0, 'mientras se coloca no está la pista general');
  await tocar('[data-prueba="colocar-espejo"]');
  afirmar((await page.evaluate(() => window.__blocky.f10.espejo())) === true, '«⇋ Espejo» de la hoja enciende el espejo sin nada elegido');
  const suelo = await aPant([0.75, 0, 0]);
  if (t.tactil) await tocarEn(suelo);
  else await page.mouse.move(suelo.x, suelo.y);
  await esperar(300);
  afirmar(/gemel[ao]/.test((await page.locator('.bl-mano .bl-mano-texto').innerText()) ?? ''), 'la placa dice que también va su gemela (SM3)');
  if (!t.tactil) await tocarEn(suelo);
  if (t.tactil) await tocar('[data-prueba="confirmar"]');
  await esperar(300);
  const bloques = (await estado()).grafo.piezas.filter((p) => p.tipo === 'bloque');
  afirmar(bloques.length === 2 && Math.abs(bloques[0].posicion[0] + bloques[1].posicion[0]) < 1e-6, `el primer Bloque cae con su gemela (${bloques.map((b) => b.posicion.join(',')).join(' | ')})`);
  await captura('colocar-espejo');
  await soltar();
  await page.evaluate(() => window.__blocky.f10.ponerEspejo(false));

  // — 7. Copiar y pegar varias —
  await page.goto(BASE);
  await page.waitForFunction(() => !!window.__blocky?.f10, null, { timeout: 90000 });
  await esperar(1200);
  afirmar(await elegir('r1'), 'elegir la rueda r1');
  if (t.tactil) await tocar('[data-prueba="ctx-elegirMas"]');
  else await page.keyboard.down('Shift');
  await elegir('r2', true);
  if (!t.tactil) await page.keyboard.up('Shift');
  if (t.tactil) await tocar('[data-prueba="ctx-elegirMas"]');
  const varias = (await estado()).seleccion.seleccion;
  if (varias.tipo !== 'varias') console.log(`    (no se eligieron las dos ruedas: ${JSON.stringify(varias)})`);
  if (varias.tipo === 'varias') {
    if ((await visible('.bl-ctx [data-accion="copiar"]')) === 0) {
      await tocar('.bl-ctx [data-accion="mas"]');
      await tocar('.bl-mas [data-accion="copiar"]');
    } else await tocar('.bl-ctx [data-accion="copiar"]');
    const placa = await page.locator('[data-prueba="ctx-placa"]').innerText();
    afirmar(/copiadas · Pegar la pone donde toques/.test(placa), `la placa dice «${placa.replace(/\s+/g, ' ')}» (S15)`);
    await captura('copiado');
    await tocar('.bl-ctx [data-accion="pegar"], .bl-mas [data-accion="pegar"]');
    const placaPegar = await page.locator('[data-prueba="placa-pegar"] >> visible=true').innerText().catch(() => '');
    afirmar(/Pegar · \d+ piezas · Toca dónde van/.test(placaPegar), `placa fija al pegar: «${placaPegar.replace(/\s+/g, ' ')}» (S16)`);
    afirmar((await visible('.bl-ctx')) === 0, 'mientras se pega, la barra se aparta (no tapa dónde tocar)');
    await captura('pegando');
    const antes = (await estado()).grafo.piezas.length;
    await tocar('[data-prueba="pegar-cancelar"]');
    afirmar((await visible('[data-prueba="placa-pegar"]')) === 0 && (await estado()).grafo.piezas.length === antes, '✕ de la placa cancela sin cambiar nada');
  } else afirmar(false, 'elegir las dos ruedas delanteras para copiar');

  await ctx.close();
}

(async () => {
  fs.mkdirSync(CAPTURAS, { recursive: true });
  const { createServer } = await import('vite');
  const servidor = await createServer({ root: RAIZ, logLevel: 'error', server: { port: PUERTO, strictPort: true, host: '127.0.0.1' } });
  await servidor.listen();
  const nav = await chromium.launch();
  try {
    for (const t of TAMANOS) await recorrido(nav, t);
  } catch (e) {
    fallas.push(`se cortó: ${e.message.split('\n')[0]}`);
    console.log('  ✗ se cortó: ' + e.message.split('\n')[0]);
  }
  await nav.close();
  await servidor.close();
  if (errores.length) console.log('\nErrores de la página:\n  ' + errores.join('\n  '));
  console.log(fallas.length || errores.length ? `\n${fallas.length} fallas, ${errores.length} errores` : '\n✓ cierre-t10: todo en verde');
  process.exit(fallas.length || errores.length ? 1 : 0);
})();
