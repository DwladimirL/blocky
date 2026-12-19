// BL-T8-CIERRE: los arreglos de la revisión en vivo de F8 (BL-F8-VIVO, hallazgos 1, 3–7 y las stats del tren de la pregunta 1) en la app real (Chromium), en los
// siete tamaños de `Distribucion.md`: CV 390 × 844 y 430 × 932, CH 844 × 390 y 932 × 430, M 810 × 1080, A 1080 × 810 y 1280 × 800 (con ratón; los demás con toque).
// Comprueba, por tamaño:
//   1 · un clic de ratón que dura 120 ms sobre un chip de enganche abre su detalle (10 de 10) con los chips repintándose; con toque, un toque lo abre.
//   3 · la placa del tren sale con la locomotora sola («1 creación · 430 kg»), con el tren de rótulas («· 3 cuerpos ·») y con el convoy, y no se cruza con el HUD,
//       el aviso, el joystick ni el freno.
//   4 · con 8 vagones, los chips van en una sola fila (no hacen columna) y no se cruzan con el joystick ni el freno.
//   5 · la hoja «Poner en la vía» no se cruza con las stats «Vía y tren» ni con la paleta (Quitar · Deshacer · Rehacer).
//   6 · «Probar ▶» del taller cabe en su botón.
//   7 · el «☷» del botón Vía mide ≥ 3:1 contra su botón.
//   T8 · las stats «Vía y tren» traen «Masa del tren» y «Sube hasta», con unidad.
// Capturas en tests/capturas/cierre-f8/. Uso: node tests/e2e/cierre-f8.cjs (no corre en el CI).
const { chromium } = require('playwright');
const path = require('node:path');
const fs = require('node:fs');
const RAIZ = path.resolve(__dirname, '..', '..');
const OUT = path.join(RAIZ, 'tests', 'capturas', 'cierre-f8');
fs.mkdirSync(OUT, { recursive: true });
let fallas = 0;
const afirmar = (c, m) => {
  console.log((c ? '  ✓ ' : '  ✗ ') + m);
  if (!c) fallas++;
};
const TAMANOS = [
  ['CV', 390, 844, true],
  ['CV', 430, 932, true],
  ['CH', 844, 390, true],
  ['CH', 932, 430, true],
  ['M', 810, 1080, true],
  ['A', 1080, 810, true],
  ['A', 1280, 800, false],
];
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

/** Las cajas visibles de los selectores, en px. */
async function cajas(page, selectores) {
  return page.evaluate((sel) => {
    const out = {};
    for (const s of sel) {
      out[s] = [...document.querySelectorAll(s)]
        .filter((e) => {
          for (let p = e; p; p = p.parentElement) if (p.hidden || getComputedStyle(p).display === 'none' || getComputedStyle(p).visibility === 'hidden') return false;
          const r = e.getBoundingClientRect();
          return r.width > 0 && r.height > 0;
        })
        .map((e) => {
          const r = e.getBoundingClientRect();
          return { l: r.left, t: r.top, r: r.right, b: r.bottom };
        });
    }
    return out;
  }, selectores);
}
const cruza = (a, b) => a.l < b.r - 1 && b.l < a.r - 1 && a.t < b.b - 1 && b.t < a.b - 1;
const cruzaAlguna = (as, bs) => as.some((a) => bs.some((b) => cruza(a, b)));

async function abrir(b, w, h, touch, url) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, hasTouch: touch, isMobile: touch });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
  await page.goto('http://127.0.0.1:4198/' + url);
  await page.waitForFunction(() => !!window.__blocky, null, { timeout: 60000 });
  await espera(1200);
  return { ctx, page, errs };
}
const tocar = async (page, sel, touch) => (touch ? page.locator(sel).first().tap() : page.locator(sel).first().click());
/** Pulsa «Vía/Mundo»: desde BL-VR-11 vive en «Más» de la barra superior, que se abre antes si el botón no está a la vista. */
async function entrarVia(page, touch) {
  if ((await page.locator('[data-prueba="boton-via"] >> visible=true').count()) === 0) await tocar(page, '[data-prueba="primeros-mas"] >> visible=true', touch);
  await tocar(page, '[data-prueba="boton-via"] >> visible=true', touch);
}

/** Entra al modo Vía (botón de la barra) y prueba en la vía; acelera `s` segundos. */
async function probarEnVia(page, touch, s) {
  await entrarVia(page, touch);
  await espera(500);
  await tocar(page, '[data-prueba="via-probar"]', touch);
  await espera(600);
  await page.evaluate(() => window.__blocky.entrada.fijarEje('acelerar', 0.6, 'tactil'));
  await espera(s * 1000);
  await page.evaluate(() => window.__blocky.entrada.fijarEje('acelerar', 0, 'tactil'));
}

(async () => {
  const { createServer } = await import('vite');
  const srv = await createServer({ root: RAIZ, logLevel: 'error', server: { port: 4198, strictPort: true, host: '127.0.0.1' } });
  await srv.listen();
  const b = await chromium.launch();
  for (const [clase, w, h, touch] of TAMANOS) {
    const n = `${clase}-${w}x${h}`;
    console.log(`\n${n}`);

    // 6 y 7: el taller con el tren de rótulas.
    {
      const { ctx, page, errs } = await abrir(b, w, h, touch, '?ejemplo=tren&via=ovalo');
      const probar = await page.evaluate(() => {
        const e = document.querySelector('[data-accion="probar"]');
        const r = e.getBoundingClientRect();
        const hijos = [...e.querySelectorAll('*')].concat([e]);
        let derecha = 0;
        const rango = document.createRange();
        rango.selectNodeContents(e);
        for (const q of rango.getClientRects()) derecha = Math.max(derecha, q.right);
        return { ancho: e.clientWidth, scroll: e.scrollWidth, derecha, borde: r.right, w: window.innerWidth, hijos: hijos.length };
      });
      afirmar(probar.scroll <= probar.ancho + 1 && probar.derecha <= probar.borde + 0.5 && probar.borde <= probar.w, `6 · «Probar ▶» cabe en su botón (texto hasta ${probar.derecha.toFixed(0)} de ${probar.borde.toFixed(0)} px; pantalla ${probar.w})`);
      const ratio = await page.evaluate(() => {
        const rgb = (c) => {
          const s = c.match(/color\(srgb ([^)]+)\)/);
          if (s) return s[1].split(/[ /]+/).filter(Boolean).map(Number).map((v, i) => (i < 3 ? v * 255 : v));
          return c.match(/rgba?\(([^)]+)\)/)[1].split(/[ ,/]+/).filter(Boolean).map(Number);
        };
        const lum = ([r, g, bb]) => {
          const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
          return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(bb);
        };
        const i = document.querySelector('[data-prueba="boton-via"] .bl-via-icono');
        let fondo = null;
        for (let p = i; p && !fondo; p = p.parentElement) {
          const f = rgb(getComputedStyle(p).backgroundColor);
          if ((f[3] ?? 1) >= 1) fondo = f;
        }
        const a = lum(rgb(getComputedStyle(i).color));
        const z = lum(fondo);
        return (Math.max(a, z) + 0.05) / (Math.min(a, z) + 0.05);
      });
      afirmar(ratio >= 3, `7 · «☷» del botón Vía ${ratio.toFixed(2)}:1 (≥ 3:1)`);
      await page.screenshot({ path: path.join(OUT, `taller-${n}.png`) });

      // 3: el tren de rótulas en la vía: placa con sus cuerpos.
      await probarEnVia(page, touch, 2);
      const placa = (await page.locator('.bl-placa-tren').isVisible()) ? await page.locator('.bl-placa-tren').innerText() : '';
      afirmar(/^1 creación · 3 cuerpos · /.test(placa), `3 · placa del tren de rótulas: «${placa}»`);
      const c = await cajas(page, ['.bl-placa-tren', '.bl-hud__fila', '.bl-diag-caja', '.bl-joystick', '.bl-boton--freno', '.bl-aviso-rigidos']);
      afirmar(!cruzaAlguna(c['.bl-placa-tren'], [...c['.bl-hud__fila'], ...c['.bl-diag-caja'], ...c['.bl-joystick'], ...c['.bl-boton--freno'], ...c['.bl-aviso-rigidos']]), '3 · la placa no se cruza con el HUD, el aviso, el joystick ni el freno');
      await page.screenshot({ path: path.join(OUT, `rotula-${n}.png`) });
      afirmar(errs.length === 0, `sin errores de consola (${errs.slice(0, 2).join(' | ')})`);
      await ctx.close();
    }

    // 3: la locomotora sola.
    {
      const { ctx, page, errs } = await abrir(b, w, h, touch, '?ejemplo=locomotora&via=ovalo');
      await probarEnVia(page, touch, 1);
      const placa = (await page.locator('.bl-placa-tren').isVisible()) ? await page.locator('.bl-placa-tren').innerText() : '';
      afirmar(placa === '1 creación · 430 kg', `3 · placa de la locomotora sola: «${placa}»`);
      await page.screenshot({ path: path.join(OUT, `locomotora-${n}.png`) });
      afirmar(errs.length === 0, `sin errores de consola (${errs.slice(0, 2).join(' | ')})`);
      await ctx.close();
    }

    // 5, T8, 1, 3 y 4: el convoy de 8 vagones.
    {
      const { ctx, page, errs } = await abrir(b, w, h, touch, '?ejemplo=locomotora&via=ovalo&convoy=8');
      await entrarVia(page, touch);
      await espera(500);
      const stats = await page.evaluate(() => [...document.querySelectorAll('[data-prueba="stats-via"] .bl-stats__fila')].map((e) => e.textContent.replace(/\s+/g, ' ').trim()));
      const masa = stats.find((t) => t.startsWith('Masa del tren'));
      const sube = stats.find((t) => t.startsWith('Sube hasta'));
      afirmar(!!masa && /kg/.test(masa) && !!sube && /%/.test(sube), `T8 · stats «Vía y tren»: «${(masa ?? '—').slice(0, 40)}» · «${(sube ?? '—').slice(0, 40)}»`);
      await tocar(page, '[data-prueba="via-vagones"]', touch);
      await espera(600);
      const ch = await cajas(page, ['.bl-hoja--convoy', '[data-prueba="stats-via"]', '.bl-paleta--via [data-via="quitar"], .bl-paleta--via [data-via="deshacer"], .bl-paleta--via [data-via="rehacer"]']);
      afirmar(ch['.bl-hoja--convoy'].length === 1, '5 · la hoja «Poner en la vía» se ve');
      afirmar(!cruzaAlguna(ch['.bl-hoja--convoy'], ch['[data-prueba="stats-via"]']), '5 · la hoja no tapa las stats «Vía y tren»');
      afirmar(!cruzaAlguna(ch['.bl-hoja--convoy'], ch['.bl-paleta--via [data-via="quitar"], .bl-paleta--via [data-via="deshacer"], .bl-paleta--via [data-via="rehacer"]']), '5 · la hoja no tapa Quitar · Deshacer · Rehacer');
      await page.screenshot({ path: path.join(OUT, `hoja-convoy-${n}.png`) });
      await tocar(page, '[data-prueba="via-probar"]', touch);
      await espera(600);
      await page.evaluate(() => window.__blocky.entrada.fijarEje('acelerar', 0.6, 'tactil'));
      await espera(2500);
      const placa = (await page.locator('.bl-placa-tren').isVisible()) ? await page.locator('.bl-placa-tren').innerText() : '';
      afirmar(/^9 creaciones · /.test(placa), `3 · placa del convoy: «${placa}»`);
      const c = await cajas(page, ['.bl-chip-enganche', '.bl-placa-tren', '.bl-hud__fila', '.bl-diag-caja', '.bl-joystick', '.bl-boton--freno']);
      const filas = new Set(c['.bl-chip-enganche'].map((x) => Math.round(x.t))).size;
      afirmar(c['.bl-chip-enganche'].length >= 1 && filas === 1, `4 · ${c['.bl-chip-enganche'].length} chips a la vista, en ${filas} fila`);
      afirmar(!cruzaAlguna([...c['.bl-chip-enganche'], ...c['.bl-placa-tren']], [...c['.bl-joystick'], ...c['.bl-boton--freno']]), '4 · los chips y la placa no se cruzan con el joystick ni el freno');
      afirmar(!cruzaAlguna([...c['.bl-chip-enganche'], ...c['.bl-placa-tren']], [...c['.bl-hud__fila'], ...c['.bl-diag-caja']]), '3 · la placa y los chips no se cruzan con el HUD ni el aviso');
      await page.screenshot({ path: path.join(OUT, `convoy-${n}.png`) });
      // 1: el clic de 120 ms (ratón) o el toque abre el detalle, 10 de 10, con el tren en marcha (los chips se actualizan unas 10 veces por segundo).
      let abiertos = 0;
      for (let i = 0; i < 10; i++) {
        const chip = page.locator('.bl-chip-enganche').first();
        const r = await chip.boundingBox();
        if (touch) await chip.tap();
        else {
          await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
          await page.mouse.down();
          await espera(120);
          await page.mouse.up();
        }
        await espera(150);
        if (await page.locator('.bl-hoja--enganche').isVisible()) abiertos++;
        await page.keyboard.press('Escape');
        if (await page.locator('.bl-hoja--enganche').isVisible()) await tocar(page, '.bl-hoja--enganche [data-cerrar]', touch);
        await espera(100);
      }
      afirmar(abiertos === 10, `1 · ${touch ? 'el toque' : 'el clic de 120 ms'} abre el detalle del enganche ${abiertos} de 10`);
      await (touch ? page.locator('.bl-chip-enganche').first().tap() : page.locator('.bl-chip-enganche').first().click());
      await espera(300);
      await page.screenshot({ path: path.join(OUT, `detalle-${n}.png`) });
      afirmar(errs.length === 0, `sin errores de consola (${errs.slice(0, 2).join(' | ')})`);
      await ctx.close();
    }
  }
  await b.close();
  await srv.close();
  console.log(fallas ? `\nFALLA: ${fallas}` : '\nTodo bien');
  process.exit(fallas ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
