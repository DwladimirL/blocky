// Tarea I (criterio 20 de F11, fijada por BL-P9): en un Bloque ya colocado, un bisel de 50 mm en sus 4 aristas de arriba, un hueco ciego de 100 mm en
// la cara de arriba y un punto de arriba de la caja +250 mm. Un toque, clic, tecla o arrastre = 1 paso (regla de BL-P7). Comprueba el resultado en el
// grafo: la pieza es malla, perdió volumen (bisel + hueco), su punto más alto subió y no hubo errores de la página.
// Tamaños: 1280 × 800 ratón y teclado (meta ≤ 11); 1024 × 1366 (iPad Air 13") con toque (meta ≤ 11). Capturas en tests/capturas/moldear-f11/.
// Uso: node tests/e2e/moldear-f11.cjs   (levanta Vite en modo dev; no corre en el CI). SOLO=laptop o SOLO=ipad para un tamaño.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..');
const CAPTURAS = path.join(RAIZ, 'tests', 'capturas', 'moldear-f11');
const PUERTO = 4251;
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const TAMANOS_TODOS = [
  { id: 'laptop-1280x800', w: 1280, h: 800, tactil: false, meta: 11 },
  { id: 'ipad-1024x1366', w: 1024, h: 1366, tactil: true, meta: 11 },
];
const TAMANOS = process.env.SOLO ? TAMANOS_TODOS.filter((t) => t.id.startsWith(process.env.SOLO)) : TAMANOS_TODOS;
const fallas = [];
function afirmar(cond, msg) {
  if (!cond) fallas.push(msg);
  console.log(`  ${cond ? '✓' : '✗'} ${msg}`);
}

async function tarea(nav, t) {
  console.log(`\n— ${t.id} (${t.tactil ? 'toque' : 'ratón y teclado'}) —`);
  const ctx = await nav.newContext({ viewport: { width: t.w, height: t.h }, hasTouch: t.tactil, isMobile: t.tactil, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  const errores = [];
  page.on('pageerror', (e) => errores.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errores.push(m.text()));
  const pasos = [];
  const est = () => page.evaluate(() => window.__blocky.estado());
  const aP = (q) => page.evaluate((q) => window.__blocky.escena.aPantalla(q), q);
  const foto = (n) => page.screenshot({ path: path.join(CAPTURAS, `${t.id}-${n}.png`) });
  const sel = async (s, nota) => {
    const l = page.locator(`${s} >> visible=true`).first();
    if (t.tactil) await l.tap({ timeout: 5000 });
    else await l.click({ timeout: 5000 });
    pasos.push(nota);
    await esperar(400);
  };
  const tecla = async (k, nota) => {
    await page.evaluate(() => document.activeElement?.blur());
    await page.keyboard.press(k);
    pasos.push(nota);
    await esperar(400);
  };
  /** Aplicar: Intro con el teclado; con el dedo, el botón de la hoja. */
  const aplicar = (nota) => (t.tactil ? sel('[data-prueba="mod-aplicar"]', `Aplicar (${nota})`) : tecla('Enter', `Intro (${nota})`));
  const clic = async (q, nota) => {
    if (t.tactil) await page.touchscreen.tap(q.x, q.y);
    else {
      await page.mouse.move(q.x - 3, q.y);
      await page.mouse.move(q.x, q.y);
      await esperar(200);
      await page.mouse.click(q.x, q.y);
    }
    pasos.push(nota);
    await esperar(450);
  };
  const arrastrar = async (a, b, nota) => {
    if (!t.tactil) {
      await page.mouse.move(a.x, a.y);
      await page.mouse.down();
      for (let i = 1; i <= 12; i++) await page.mouse.move(a.x + ((b.x - a.x) * i) / 12, a.y + ((b.y - a.y) * i) / 12);
      await page.mouse.up();
    } else {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: a.x, y: a.y, id: 1 }] });
      for (let i = 1; i <= 12; i++) {
        await esperar(16);
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: a.x + ((b.x - a.x) * i) / 12, y: a.y + ((b.y - a.y) * i) / 12, id: 1 }] });
      }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    }
    pasos.push(nota);
    await esperar(500);
  };

  await page.goto(`http://127.0.0.1:${PUERTO}/`);
  await page.waitForFunction(() => !!window.__blocky?.f10, null, { timeout: 90000 });
  await esperar(1200);
  // Preparación (no cuenta): el taller con un Bloque ya colocado en el suelo, sin espejo ni modo técnico.
  await page.evaluate(() => {
    const g = structuredClone(window.__blocky.estado().grafo);
    g.piezas = [{ uid: 'bloque-i', tipo: 'bloque', posicion: [0, 0.25, 0], rotacion: [0, 0, 0], enGrilla: true }];
    g.uniones = [];
    g.controles = [];
    window.__blocky.f10.abrirGrafo(g);
    window.__blocky.f10.ponerEspejo(false);
    window.__blocky.tecnico.panel.fijarEncendido(false);
  });
  await esperar(1500);
  await page.keyboard.press('Escape');
  await esperar(300);
  const volumen = () =>
    page.evaluate(() => {
      const t = document.querySelector('[data-prueba="mod-volumen"]');
      const m = t?.textContent?.match(/[\d.,]+\s*m³/);
      return m ? m[0] : null;
    });

  // 1–3. Elegir el Bloque, Modelar y la pestaña Malla.
  await clic(await aP([0.12, 0.5, 0.12]), 'clic en el Bloque');
  await sel('[data-prueba="ctx-modelar"]', 'Modelar');
  await sel('[data-prueba="hoja-pestana-malla"]', 'pestaña Malla');
  const v0 = await volumen();
  // 4–5. Bisel de 50 mm en la vuelta de arriba (objetivo y ancho por defecto), y aplicar.
  await sel('[data-prueba="mod-abrir-bisel"]', 'Bisel');
  const objetivoBisel = await page.locator('[data-prueba="mod-objetivo"]').first().textContent().catch(() => null);
  await foto('bisel');
  await aplicar('bisel');
  let g = (await est()).grafo;
  const trasBisel = g.piezas[0]?.malla?.caras.length ?? 0;
  // 6–7. Hueco ciego de 100 mm en la cara de arriba, y aplicar.
  await sel('[data-prueba="mod-abrir-hueco"]', 'Hueco');
  const objetivoHueco = await page.locator('[data-prueba="mod-objetivo"]').first().textContent().catch(() => null);
  await foto('hueco');
  await aplicar('hueco');
  const v1 = await volumen();
  g = (await est()).grafo;
  const trasHueco = g.piezas[0]?.malla?.caras.length ?? 0;
  const yMax0 = Math.max(...(g.piezas[0]?.malla?.vertices.map((v) => v.p[1]) ?? [0]));
  // 8. La pestaña Caja (la crea alrededor del Bloque).
  await sel('[data-prueba="hoja-pestana-caja"]', 'pestaña Caja');
  // F23 (PasosPieza.md, PP7): el bisel y el hueco son pasos, y la caja los junta al aplicar: su hoja lo dice antes y no suma un toque (11, como en F11).
  await esperar(400);
  const avisoJunta = await page.locator('[data-prueba="mod-caja-junta"]').first().textContent({ timeout: 3000 }).catch(() => '');
  afirmar(/se juntan los 2 pasos/.test(avisoJunta), `la hoja de la Caja avisa que se juntan los pasos («${avisoJunta}»)`);
  // 9–10. Un punto de arriba de la caja (el del medio de arriba) y arrastrarlo +250 mm por su vertical.
  const punto = await page.evaluate(() => {
    const b = window.__blocky;
    const grupo = b.escena.scene.getObjectByName('bl-modelar');
    const ps = [];
    grupo?.traverse((o) => o.userData.puntoCaja !== undefined && ps.push({ i: o.userData.puntoCaja, p: o.getWorldPosition(o.position.clone()).toArray() }));
    if (!ps.length) return null;
    const yMax = Math.max(...ps.map((x) => x.p[1]));
    const arriba = ps.filter((x) => Math.abs(x.p[1] - yMax) < 1e-6);
    const cx = arriba.reduce((s, x) => s + x.p[0], 0) / arriba.length;
    const cz = arriba.reduce((s, x) => s + x.p[2], 0) / arriba.length;
    arriba.sort((a, c) => Math.hypot(a.p[0] - cx, a.p[2] - cz) - Math.hypot(c.p[0] - cx, c.p[2] - cz));
    return arriba[0];
  });
  afirmar(!!punto, 'la caja se dibuja con sus puntos');
  if (punto) {
    await clic(await aP(punto.p), 'clic en el punto de arriba de la caja');
    const elegido = await page.locator('[data-prueba="mod-caja-lectura"]').first().textContent();
    console.log(`    punto ${punto.i} en ${punto.p.map((v) => v.toFixed(3)).join(', ')} · ${elegido}`);
    await arrastrar(await aP(punto.p), await aP([punto.p[0], punto.p[1] + 0.25, punto.p[2]]), 'arrastra el punto +250 mm');
  }
  const lectura = await page.locator('[data-prueba="mod-caja-lectura"]').first().textContent().catch(() => '');
  await foto('caja');
  // 11. Aplicar la caja.
  await aplicar('caja');
  await esperar(400);
  g = (await est()).grafo;
  const p = g.piezas[0];
  const yMax1 = Math.max(...(p?.malla?.vertices.map((v) => v.p[1]) ?? [0]));
  await foto('final');
  console.log(`  pasos (${pasos.length}): ${pasos.join(' · ')}`);
  console.log(`    bisel en «${objetivoBisel}», hueco en «${objetivoHueco}» · caras ${trasBisel} → ${trasHueco} · volumen ${v0} → ${v1} · lectura «${lectura}» · y máx ${yMax0} → ${yMax1} mm`);
  afirmar(trasBisel > 6, `el bisel se aplicó (${trasBisel} caras)`);
  afirmar(trasHueco > trasBisel, `el hueco se aplicó (${trasHueco} caras)`);
  afirmar(/\+?250 mm/.test(lectura ?? ''), `el punto subió 250 mm («${lectura}»)`);
  // El punto del medio de arriba tira del centro (donde está el hueco) y del marco que lo rodea: la malla sube, no los 250 mm enteros (Bernstein).
  afirmar(yMax1 > yMax0, `la caja deformó la malla (y máx ${yMax0} → ${yMax1} mm)`);
  afirmar(v0 !== null && v1 !== null && v0 !== v1, `bisel y hueco bajan el volumen (${v0} → ${v1})`);
  afirmar(pasos.length <= t.meta, `${pasos.length} pasos (meta ≤ ${t.meta})`);
  afirmar(errores.length === 0, `sin errores de la página${errores.length ? ': ' + errores[0] : ''}`);

  // Fuera de la cuenta (criterio 17): un trazo de Empujar sobre la cara de arriba con el Pincel; soltar el dedo o el botón lo aplica en un paso de deshacer.
  const n = pasos.length;
  await sel('[data-prueba="hoja-pestana-pincel"]', 'pestaña Pincel');
  // BL-VR-17 (D1): con el dedo o el ratón, el foco no salta a la escena.
  afirmar(!(await page.evaluate(() => 'pincelTeclado' in document.body.dataset)), 'pestaña Pincel con dedo o ratón: el foco no salta a la escena');
  const antes = JSON.stringify((await est()).grafo.piezas[0]?.malla?.vertices);
  await arrastrar(await aP([-0.17, 0.5, 0.17]), await aP([-0.17, 0.5, -0.17]), 'trazo de Empujar por el marco de arriba');
  const trasTrazo = JSON.stringify((await est()).grafo.piezas[0]?.malla?.vertices);
  const lecturaPincel = await page.locator('[data-prueba="mod-lectura"]').first().textContent().catch(() => null);
  const errorPincel = await page.locator('[data-prueba="mod-error"]').first().textContent().catch(() => null);
  console.log(`    pincel: «${lecturaPincel ?? ''}» ${errorPincel ? '· ' + errorPincel : ''}`);
  await foto('pincel');
  afirmar(trasTrazo !== antes, 'el trazo del pincel cambió la malla al soltar');
  if (!t.tactil) {
    // BL-VR-17 (D1, `Pinceles.md` PI7): con teclado, elegir el Pincel lleva el foco a la escena en un paso; Esc vuelve a la pestaña; Tab desde ella, a la escena.
    const foco = () => page.evaluate(() => ({ id: document.activeElement?.id ?? '', prueba: document.activeElement?.dataset?.prueba ?? '', modo: 'pincelTeclado' in document.body.dataset, lectura: document.querySelector('[data-prueba="mod-pincel-teclado"]')?.textContent ?? '' }));
    await sel('[data-prueba="hoja-pestana-malla"]', 'pestaña Malla');
    await page.locator('[data-prueba="hoja-pestana-pincel"] >> visible=true').first().focus();
    await page.keyboard.press('Enter');
    await esperar(400);
    let f = await foco();
    afirmar(f.id === 'bl-lienzo' && f.modo && /^Pincel listo/.test(f.lectura), `Intro en la pestaña Pincel: foco en la escena con «Pincel listo…» (${f.id || f.prueba})`);
    await foto('pincel-teclado');
    const antesEsp = JSON.stringify((await est()).grafo.piezas[0]?.malla?.vertices);
    await page.keyboard.press('Space');
    await esperar(600);
    f = await foco();
    afirmar(f.id === 'bl-lienzo', 'Espacio pinta sin sacar el foco de la escena');
    console.log(`    Espacio: la malla ${JSON.stringify((await est()).grafo.piezas[0]?.malla?.vertices) !== antesEsp ? 'cambió' : 'no cambió (cursor fuera de la pieza)'}`);
    await page.keyboard.press('Escape');
    await esperar(300);
    f = await foco();
    afirmar(f.prueba === 'hoja-pestana-pincel' && !f.modo, `Esc vuelve a la pestaña Pincel (${f.id || f.prueba})`);
    await page.keyboard.press('Tab');
    await esperar(300);
    f = await foco();
    afirmar(f.id === 'bl-lienzo' && f.modo, `Tab desde la pestaña llega a la escena en un paso (${f.id || f.prueba})`);
    await page.keyboard.press('Escape');
    await esperar(300);
  }
  afirmar(errores.length === 0, `sin errores de la página tras el Pincel${errores.length ? ': ' + errores[0] : ''}`);
  pasos.length = n;
  await ctx.close();
  return { pasos: pasos.length, lista: pasos };
}

(async () => {
  fs.mkdirSync(CAPTURAS, { recursive: true });
  const { createServer } = await import('vite');
  const sv = await createServer({ root: RAIZ, logLevel: 'error', server: { port: PUERTO, strictPort: true, host: '127.0.0.1' } });
  await sv.listen();
  const nav = await chromium.launch();
  const r = {};
  try {
    for (const t of TAMANOS) r[t.id] = await tarea(nav, t);
  } catch (e) {
    fallas.push(`se cortó: ${e.message.split('\n')[0]}`);
    console.log('  ✗ se cortó: ' + e.message.split('\n')[0]);
  }
  await nav.close();
  await sv.close();
  console.log(`\nTarea I: ${Object.entries(r).map(([k, v]) => `${k} ${v.pasos}`).join(' · ')}`);
  console.log(fallas.length ? `${fallas.length} fallas` : '✓ moldear-f11: todo en verde');
  process.exit(fallas.length ? 1 : 0);
})();
