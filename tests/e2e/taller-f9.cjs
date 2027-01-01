// F9 (BL-T9-INTERFAZ) de punta a punta en Chromium (Playwright): el taller unificado en los tres tamaños de referencia (`Distribucion.md` v1.6).
// 1) La app real (`?ejemplo=primera-biela`): clase de tamaño, pista sin nada elegido y la cuenta de primer nivel con la regla del inventario
//    (`informes/F9-inventario.md` § 1: controles a la vista en el taller en reposo; las piezas del catálogo, Boceto incluido, no cuentan). Meta: ≤ 12.
// 2) Un arnés propio (sin `main.ts`, que engancha el cierre): la barra contextual de `Seleccion.md` en S2–S5 y S8 con el contrato `accionesPara`
//    sobre la biela de ejemplo y el carro de capas; toques ≥ 44 px, filas del menú ≥ 48 px, barra fuera de la caja del gizmo, renombrar y «Más».
// Tamaños: 1280 × 800 (laptop, ratón), 1024 × 1366 (iPad Air 13" vertical, toque) y 1366 × 1024 (horizontal, toque). Capturas en tests/capturas/taller-f9/.
// Uso: node tests/e2e/taller-f9.cjs   (levanta Vite en desarrollo; no corre en el CI)
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..');
const CAPTURAS = path.join(RAIZ, 'tests', 'capturas', 'taller-f9');
const PUERTO = 4219;
const BASE = `http://localhost:${PUERTO}/`;
const META_PRIMER_NIVEL = 12;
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
  { id: 'laptop-1280x800', w: 1280, h: 800, tactil: false, clase: 'A' },
  { id: 'ipad-1024x1366', w: 1024, h: 1366, tactil: true, clase: 'M' },
  { id: 'ipad-1366x1024', w: 1366, h: 1024, tactil: true, clase: 'A' },
];

/** La lista de controles a la vista, como el `listar()` del inventario (`F9-inventario/datos/barrer.cjs`). */
function listarPrimerNivel() {
  const vis = (el) => {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && el.closest('[hidden]') === null;
  };
  const out = [];
  for (const el of document.querySelectorAll('button, [role=button], [role=tab], input, select, textarea, a[href]')) {
    if (!vis(el)) continue;
    // Las piezas del catálogo son contenido, no puntos de entrada (Boceto es una pieza más: `data-pieza="boceto"`).
    if (el.closest('.bl-paleta [data-pieza], .bl-paleta [data-mot], .bl-paleta [data-motor]') || el.matches('[data-pieza]')) continue;
    // Las piezas de la pestaña «Ensambles» tampoco (no se ven en reposo, por si acaso).
    if (el.closest('.bl-paleta [data-ensamble]')) continue;
    // F20 (D-188, D-192): ni las filas del árbol, ni la fila «Mis piezas» de la lista de Piezas, ni las secciones y cifras de dentro del panel derecho.
    if (el.closest('.bl-arbol, .bl-insp-sec') || el.id === 'bl-pestana-ensambles') continue;
    const r = el.getBoundingClientRect();
    out.push({ txt: (el.getAttribute('aria-label') || el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 40), prueba: el.dataset.prueba || el.dataset.accion || '', w: Math.round(r.width), h: Math.round(r.height) });
  }
  return out;
}

/** El arnés: la barra contextual sola, con el catálogo real y los grafos de ejemplo, servida por Vite en el mismo origen. */
const ARNES = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Arnés F9</title></head>
<body><div id="bl-app" data-modo="taller"></div>
<script type="module">
import '/src/ui/estilos.css';
import '/src/ui/distribucion.css';
import { iniciarClaseTamano } from '/src/ui/clase-tamano.ts';
import { BarraContextual, datosDeBarra, EVENTO_ACCION_SELECCION, EVENTO_RENOMBRAR_PIEZA } from '/src/ui/barra-contextual.ts';
import { cargarCatalogo } from '/src/catalogo/index.ts';
import { bielaManivela } from '/src/editor/ejemplos-mecanismos.ts';
import * as E from '/src/contratos/ejemplos/index.ts';
iniciarClaseTamano();
const catalogo = cargarCatalogo();
const def = catalogo.obtener;
const biela = bielaManivela(def);
const raiz = document.getElementById('bl-app');
const barra = new BarraContextual(raiz);
const emitidos = [];
document.addEventListener(EVENTO_ACCION_SELECCION, (e) => emitidos.push({ tipo: 'accion', ...e.detail }));
document.addEventListener(EVENTO_RENOMBRAR_PIEZA, (e) => emitidos.push({ tipo: 'renombrar', ...e.detail }));
const casos = {
  S2: [E.SELECCION_BIELA_BLOQUE, biela, '20 kg'],
  'S2-bisagra': [E.SELECCION_BIELA_BISAGRA, biela, ''],
  S3: [E.SELECCION_BIELA_PUNTO, biela, '0,25 · 0,50 · 0,50 m'],
  S4: [E.SELECCION_CARRO_GRUPO, E.CARRO_ESFUERZO_EJEMPLO, ''],
  S5: [E.SELECCION_BIELA_VARIAS_UNIR, biela, ''],
};
window.__arnes = {
  mostrar(caso, radioPx) {
    const [sel, grafo, detalle] = casos[caso];
    const ancla = { x: Math.round(innerWidth / 2), y: Math.round(innerHeight * 0.4), radioPx };
    barra.mostrar(datosDeBarra(sel, grafo, def, {}, { detalle, ancla }));
    barra.colocar({ arriba: 60, abajo: 0, izquierda: 0, derecha: 0 });
    return ancla;
  },
  emitidos,
  clase: () => document.body.dataset.clase,
};
document.body.dataset.listo = 'si';
</script></body></html>`;

async function servir() {
  const { createServer } = await import('vite');
  const servidor = await createServer({ root: RAIZ, logLevel: 'error', server: { port: PUERTO, strictPort: true, host: '127.0.0.1' } });
  await servidor.listen();
  return servidor;
}

async function appReal(navegador, t) {
  console.log(`\n— App real · ${t.id} —`);
  const ctx = await navegador.newContext({ viewport: { width: t.w, height: t.h }, hasTouch: t.tactil, isMobile: t.tactil, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errores.push(`${t.id}: ${e.message}`));
  await page.goto(`${BASE}?ejemplo=primera-biela`);
  await page.waitForFunction(() => !!window.__blocky, null, { timeout: 60000 });
  await esperar(1200);
  const clase = await page.evaluate(() => document.body.dataset.clase);
  afirmar(clase === t.clase, `clase de tamaño ${clase} (esperada ${t.clase})`);
  const lista = await page.evaluate(listarPrimerNivel);
  console.log(`    primer nivel (${lista.length}): ${lista.map((c) => c.prueba || c.txt).join(' · ')}`);
  afirmar(lista.length <= META_PRIMER_NIVEL, `primer nivel ${lista.length} ≤ ${META_PRIMER_NIVEL} (antes 23)`);
  afirmar(lista.every((c) => c.w >= 44 && c.h >= 44), `toques de primer nivel ≥ 44 px (${lista.filter((c) => c.w < 44 || c.h < 44).map((c) => `${c.prueba} ${c.w}×${c.h}`).join(', ') || 'todos'})`);
  const herramientas = await page.locator('[data-herramienta]').count();
  afirmar(herramientas === 0, `ninguna de las 9 herramientas en la paleta (${herramientas})`);
  const primera = await page.evaluate(() => document.querySelector('.bl-paleta [data-pieza]')?.dataset.pieza);
  afirmar(primera === 'boceto', `Boceto es la primera pieza del catálogo (${primera})`);
  const pista = await page.evaluate(() => {
    const p = document.querySelector('.bl-pista');
    return !!p && !p.hidden && getComputedStyle(p).display !== 'none' && document.querySelector('#bl-app')?.dataset.sel === 'nada';
  });
  afirmar(pista, 'S1: pista «Toca una pieza…» a la vista y data-sel=nada');
  const subir = await page.evaluate(() => document.querySelector('[data-accion="subirNivel"]')?.hidden);
  afirmar(subir === true, '«◀ Taller» escondido en el taller en reposo');
  fs.mkdirSync(CAPTURAS, { recursive: true });
  await page.screenshot({ path: path.join(CAPTURAS, `S1-${t.id}.png`) });
  // Probar: un solo «◀ Taller», el del HUD, arriba (D-179), y vuelve.
  await page.evaluate(() => document.querySelector('[data-prueba="probar"]').click());
  await esperar(1500);
  const enPrueba = await page.evaluate(() => {
    const b = document.querySelector('[data-prueba="volver"]');
    if (!b?.checkVisibility()) return null;
    const r = b.getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height };
  });
  afirmar(!!enPrueba && enPrueba.y < 160, `«◀ Taller» arriba en la prueba (${enPrueba ? `${Math.round(enPrueba.x)}, ${Math.round(enPrueba.y)}` : 'no se ve'})`);
  if (enPrueba) {
    await page.evaluate(() => document.querySelector('[data-prueba="volver"]').click());
    await esperar(800);
    const modo = await page.evaluate(() => document.querySelector('#bl-app')?.dataset.modo);
    afirmar(modo === 'taller', `«◀ Taller» vuelve al taller (${modo})`);
  }
  await masArriba(page, t);
  await ctx.close();
}

/** BL-VR-11: Vía (o Mundo), Atajos (?), Vista (Aa) y el sonido viven en «Más»; Intro sobre «Probar ▶» abre la prueba y no coloca nada. */
async function masArriba(page, t) {
  const tocar = (sel) => (t.tactil ? page.tap(sel) : page.click(sel));
  await tocar('[data-prueba="primeros-mas"]');
  await esperar(200);
  const entradas = await page.evaluate(() => [...document.querySelectorAll('[data-prueba="menu-mas"] > button')].filter((b) => !b.hidden).map((b) => ({ p: b.dataset.prueba, nombre: b.getAttribute('aria-label') || b.textContent.trim(), rol: b.getAttribute('role') })));
  console.log(`    «Más»: ${entradas.map((e) => `${e.p} (${e.nombre})`).join(' · ')}`);
  for (const p of ['abrir-guia', 'abrir-ejemplos', 'boton-via', 'ayuda', 'vista', 'mas-sonido']) afirmar(entradas.some((e) => e.p === p && e.nombre && e.rol === 'menuitem'), `«Más» trae ${p} con nombre y role=menuitem`);
  // Atajos (?): abre la hoja de atajos y el menú se cierra.
  await tocar('[data-prueba="menu-mas"] [data-prueba="ayuda"]');
  await esperar(300);
  const hoja = await page.evaluate(() => ({ menu: document.querySelector('[data-prueba="menu-mas"]').hidden, hoja: !!document.querySelector('.bl-ayuda-teclas:not([hidden]), [data-prueba="ayuda-teclas"]:not([hidden])') }));
  afirmar(hoja.menu && hoja.hoja, `«Atajos (?)» abre la hoja de atajos y cierra «Más» (${JSON.stringify(hoja)})`);
  await page.keyboard.press('Escape');
  await esperar(200);
  // Vista (Aa): abre la hoja «Vista» desde «Más».
  await tocar('[data-prueba="primeros-mas"]');
  await esperar(150);
  await tocar('[data-prueba="menu-mas"] [data-prueba="vista"]');
  await esperar(300);
  const vista = await page.evaluate(() => { const h = document.querySelector('.bl-hoja-vista, [data-prueba="hoja-vista"]'); return !!h && !h.hidden && getComputedStyle(h).display !== 'none'; });
  afirmar(vista, `«Vista (Aa)» abre la hoja «Vista» (${vista})`);
  await page.keyboard.press('Escape');
  await esperar(200);
  // Sonido y volumen: oculto en el taller hasta pedirlo.
  const sonidoAntes = await page.evaluate(() => { const s = document.querySelector('.bl-sonido'); return !!s && getComputedStyle(s).display !== 'none'; });
  await tocar('[data-prueba="primeros-mas"]');
  await esperar(150);
  await tocar('[data-prueba="mas-sonido"]');
  await esperar(150);
  const sonidoDespues = await page.evaluate(() => { const s = document.querySelector('.bl-sonido'); return !!s && getComputedStyle(s).display !== 'none'; });
  afirmar(!sonidoAntes && sonidoDespues, `«Sonido y volumen» muestra el control del sonido (antes ${sonidoAntes}, después ${sonidoDespues})`);
  await page.evaluate(() => document.body.classList.remove('bl-sonido-a-la-vista'));
  // Vía (o Mundo): entra al modo Vía desde «Más», y V sale.
  await tocar('[data-prueba="primeros-mas"]');
  await esperar(150);
  await tocar('[data-prueba="menu-mas"] [data-prueba="boton-via"]');
  await esperar(800);
  const enVia = await page.evaluate(() => window.__blocky.estado().modo);
  afirmar(enVia === 'via' || enVia === 'mundo', `«Vía» en «Más» abre el modo Vía (${enVia})`);
  await page.evaluate(() => document.querySelector('[data-prueba="via-volver"]')?.click());
  await esperar(800);
  if (!t.tactil) {
    // Intro con el foco en «Probar ▶»: abre la prueba y no coloca una pieza.
    const piezas = () => page.evaluate(() => window.__blocky.estado().grafo.piezas.length);
    const antes = await piezas();
    await page.focus('[data-prueba="probar"]');
    await page.keyboard.press('Enter');
    await esperar(1500);
    const modo = await page.evaluate(() => window.__blocky.estado().modo);
    afirmar(modo === 'manejo', `Intro sobre «Probar ▶» abre la prueba (${modo})`);
    await page.evaluate(() => document.querySelector('[data-accion="subirNivel"]')?.click());
    await esperar(800);
    const despues = await piezas();
    afirmar(antes === despues, `Intro sobre «Probar ▶» no coloca nada (piezas ${antes} → ${despues})`);
  }
}

async function arnes(navegador, t) {
  console.log(`\n— Arnés de la barra · ${t.id} —`);
  const ctx = await navegador.newContext({ viewport: { width: t.w, height: t.h }, hasTouch: t.tactil, isMobile: t.tactil, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errores.push(`arnés ${t.id}: ${e.message}`));
  await page.route(`${BASE}__arnes-f9.html`, (r) => r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: ARNES }));
  await page.goto(`${BASE}__arnes-f9.html`);
  await page.waitForFunction(() => document.body.dataset.listo === 'si', null, { timeout: 60000 });
  const radio = t.tactil ? 128 : 112;
  const esperado = {
    S2: { tipo: 'pieza', ids: ['modelar', 'conectar', 'duplicar', 'quitar', 'elegirMas', 'mas'] },
    'S2-bisagra': { tipo: 'pieza', ids: ['ajustar', 'conectar', 'duplicar', 'quitar', 'elegirMas', 'mas'] },
    S3: { tipo: 'punto', ids: ['quitarPunto', 'sumarPunto', 'mas'] },
    S4: { tipo: 'grupo', ids: ['soldar', 'guardar', 'duplicar', 'quitar', 'elegirMas', 'mas'] },
    S5: { tipo: 'varias', ids: ['unir', 'guardar', 'duplicar', 'quitar', 'elegirMas', 'mas'] },
  };
  for (const [caso, e] of Object.entries(esperado)) {
    const ancla = await page.evaluate(([c, r]) => window.__arnes.mostrar(c, r), [caso, radio]);
    await esperar(100);
    const m = await page.evaluate(() => {
      const b = document.querySelector('.bl-ctx');
      const caja = document.querySelector('.bl-ctx-caja');
      const r = caja.getBoundingClientRect();
      return {
        tipo: b.dataset.tipo,
        visible: !caja.hidden && r.width > 0,
        lado: caja.dataset.lado ?? caja.dataset.lugar,
        caja: { arriba: r.top, abajo: r.bottom, izq: r.left, der: r.right },
        ids: [...b.querySelectorAll('[data-accion]')].map((x) => x.dataset.accion),
        chicos: [...caja.querySelectorAll('button')].filter((x) => x.closest('[hidden]') === null).filter((x) => x.getBoundingClientRect().width < 44 || x.getBoundingClientRect().height < 44).map((x) => x.dataset.accion || x.dataset.ctx),
        placa: document.querySelector('.bl-ctx-nom')?.textContent?.replace(/\s+/g, ' ').trim(),
      };
    });
    afirmar(m.visible && m.tipo === e.tipo, `${caso}: .bl-ctx[data-tipo=${m.tipo}] a la vista`);
    afirmar(JSON.stringify(m.ids) === JSON.stringify(e.ids), `${caso}: botones ${m.ids.join(' · ')}`);
    afirmar(m.chicos.length === 0, `${caso}: toques ≥ 44 px (${m.chicos.join(', ') || 'todos'})`);
    const fuera = m.caja.abajo <= ancla.y - ancla.radioPx || m.caja.arriba >= ancla.y + ancla.radioPx;
    afirmar(fuera, `${caso}: barra y placa fuera de la caja de las asas del gizmo (${m.lado})`);
    console.log(`    placa: ${m.placa}`);
    await page.screenshot({ path: path.join(CAPTURAS, `${caso}-${t.id}.png`) });
  }
  // S8: el menú «Más».
  await page.evaluate(([c, r]) => window.__arnes.mostrar(c, r), ['S2', radio]);
  // `force`: un botón apagado lleva `aria-disabled` (sigue tocable para decir su motivo) y Playwright no lo toca sin forzar.
  const tocar = (sel) => (t.tactil ? page.locator(sel).first().tap({ force: true }) : page.locator(sel).first().click({ force: true }));
  await tocar('.bl-ctx [data-accion="mas"]');
  await esperar(100);
  const menu = await page.evaluate(() => {
    const m = document.querySelector('.bl-ctx-menu');
    return { visible: !m.hidden, filas: [...m.querySelectorAll('[role=menuitem]')].map((f) => ({ id: f.dataset.accion, h: f.getBoundingClientRect().height })) };
  });
  afirmar(menu.visible, 'S8: «Más» abre el menú');
  afirmar(menu.filas.map((f) => f.id).join(',') === 'copiar,pegar,elegirLoUnido,encuadrar,guardar,anclarBanco', `S8: filas ${menu.filas.map((f) => f.id).join(' · ')}`);
  afirmar(menu.filas.every((f) => f.h >= 48), 'S8: filas de 48 px o más');
  await page.screenshot({ path: path.join(CAPTURAS, `S8-${t.id}.png`) });
  // Tocar una acción emite su id; una apagada (Pegar sin copia) no.
  await tocar('.bl-ctx-menu [data-accion="pegar"]');
  await tocar('.bl-ctx-menu [data-accion="encuadrar"]');
  await tocar('.bl-ctx [data-accion="modelar"]');
  const emitidos = await page.evaluate(() => window.__arnes.emitidos.filter((x) => x.tipo === 'accion').map((x) => x.id));
  afirmar(JSON.stringify(emitidos) === '["encuadrar","modelar"]', `acciones emitidas: ${emitidos.join(' · ')} (Pegar apagado no sale)`);
  // Renombrar desde la placa.
  await tocar('[data-ctx="renombrar"]');
  await page.locator('.bl-ctx-nom__campo').fill('Manivela grande');
  await page.keyboard.press('Enter');
  const nombre = await page.evaluate(() => window.__arnes.emitidos.find((x) => x.tipo === 'renombrar'));
  afirmar(nombre?.pieza === 'c1' && nombre?.nombre === 'Manivela grande', `renombrar emite la pieza y el nombre (${JSON.stringify(nombre)})`);
  await ctx.close();
}

(async () => {
  fs.mkdirSync(CAPTURAS, { recursive: true });
  const servidor = await servir();
  const navegador = await chromium.launch();
  try {
    for (const t of TAMANOS) {
      await appReal(navegador, t);
      await arnes(navegador, t);
    }
  } finally {
    await navegador.close();
    await servidor.close();
  }
  if (errores.length) console.log(`\nErrores de la página:\n  ${errores.join('\n  ')}`);
  console.log(`\n${fallas.length === 0 && errores.length === 0 ? 'PASA' : `FALLA (${fallas.length} afirmaciones, ${errores.length} errores)`}`);
  process.exit(fallas.length === 0 && errores.length === 0 ? 0 : 1);
})();
