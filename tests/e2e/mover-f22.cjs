// F22 (BL-T22-MOVER, `MoverYExplotar.md`, D-195, D-196, D-201): jalar una pieza mueve el mecanismo sin tocar el vehículo, y la vista explotada. Recorre MV1–MV5 y EX1–EX4, y comprueba
// que el plano, los pasos de Deshacer y la hoja de cifras son los mismos antes y después de mover y de explotar.
// Tamaños: 1366 × 1024 y 1024 × 1366 (iPad Air 13") con toque; 1280 × 800 con ratón y teclado. Capturas en tests/capturas/mover-f22/ (o en CAPTURAS). OSCURO=1, en oscuro.
// Uso: node tests/e2e/mover-f22.cjs   (levanta Vite en modo dev; no corre en el CI). SOLO=laptop deja un tamaño; PUERTO=<n> permite correr los tres a la vez.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..');
const CAPTURAS = process.env.CAPTURAS ?? path.join(RAIZ, 'tests', 'capturas', 'mover-f22');
const PUERTO = Number(process.env.PUERTO ?? 4323);
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const TAMANOS = [
  { id: 'laptop-1280x800', w: 1280, h: 800, tactil: false },
  { id: 'ipad-1024x1366', w: 1024, h: 1366, tactil: true },
  { id: 'ipad-1366x1024', w: 1366, h: 1024, tactil: true },
].filter((t) => !process.env.SOLO || t.id.includes(process.env.SOLO));
const fallas = [];

async function probar(nav, t) {
  console.log(`\n— ${t.id} (${t.tactil ? 'toque' : 'ratón y teclado'}) —`);
  const afirmar = (cond, msg) => {
    if (!cond) fallas.push(`${t.id}: ${msg}`);
    console.log(`  ${cond ? '✓' : '✗'} ${msg}`);
  };
  const ctx = await nav.newContext({ viewport: { width: t.w, height: t.h }, hasTouch: t.tactil, isMobile: t.tactil, deviceScaleFactor: process.env.CAPTURAS ? 2 : 1, colorScheme: process.env.OSCURO ? 'dark' : 'light' });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  const errores = [];
  page.on('pageerror', (e) => errores.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errores.push(m.text()));

  const leer = (s) => page.evaluate((x) => [...document.querySelectorAll(x)].find((e) => e.checkVisibility())?.textContent.replace(/\s+/g, ' ').trim() ?? null, s);
  const ve = (s) => page.evaluate((x) => [...document.querySelectorAll(x)].some((e) => e.checkVisibility()), s);
  const foto = (n) => page.screenshot({ path: path.join(CAPTURAS, `${t.id}${process.env.OSCURO ? '-oscuro' : ''}-${n}.png`) });
  const tocar = async (s, ms = 250) => {
    const l = page.locator(`${s} >> visible=true`).first();
    if (t.tactil) await l.tap({ timeout: 6000 });
    else await l.click({ timeout: 6000 });
    await esperar(ms);
  };
  const agarrar = (uid) =>
    page.evaluate((u) => {
      const { escena, enPantalla } = window.__blocky;
      const c = enPantalla(u);
      for (let r = 0; r < 220; r += 4) {
        for (let a = 0; a < 24; a++) {
          const [x, y] = [c.x + r * Math.cos((a * Math.PI) / 12), c.y + r * Math.sin((a * Math.PI) / 12)];
          if (document.elementFromPoint(x, y) === escena.lienzo && !escena.asaBajo(x, y) && escena.raycastPiezas(x, y)?.pieza === u) return { x, y };
        }
      }
      return null;
    }, uid);
  const quieta = async () => {
    let antes = '';
    for (let i = 0; i < 40; i++) {
      const ahora = JSON.stringify(await page.evaluate(() => window.__blocky.escena.aPantalla([0, 0, 0])));
      if (ahora === antes) return;
      antes = ahora;
      await esperar(80);
    }
  };
  const elegir = async (uid) => {
    await quieta();
    const p = await agarrar(uid);
    if (t.tactil) await page.touchscreen.tap(p.x, p.y);
    else await page.mouse.click(p.x, p.y);
    await esperar(350);
    await quieta();
    return agarrar(uid);
  };
  const dedos = (type, ...ps) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: ps.map((p, i) => ({ x: p.x, y: p.y, id: i + 1 })) });
  const bajar = async (p) => {
    if (t.tactil) return dedos('touchStart', p);
    await page.mouse.move(p.x, p.y);
    await page.mouse.down();
  };
  const llevar = async (de, a, n = 8) => {
    for (let i = 1; i <= n; i++) {
      const p = { x: de.x + ((a.x - de.x) * i) / n, y: de.y + ((a.y - de.y) * i) / n };
      if (t.tactil) await dedos('touchMove', p);
      else await page.mouse.move(p.x, p.y);
      await esperar(16);
    }
    await esperar(150);
  };
  const subir = async () => {
    if (t.tactil) await dedos('touchEnd');
    else await page.mouse.up();
    await esperar(250);
  };
  const jalar = async (p, dx, dy) => {
    await bajar(p);
    await llevar(p, { x: p.x + dx, y: p.y + dy });
  };
  const abrir = async (hacer, arg) => {
    await page.evaluate(hacer, arg);
    await esperar(400);
    await page.evaluate(() => document.querySelector('.bl-ctx-nom [data-prueba="ctx-soltar"]')?.click());
    // En el iPad vertical el árbol abierto tapa la barra de lo elegido: se vuelve a Piezas.
    if (t.w < t.h && (await ve('.bl-arbol'))) {
      await tocar('[data-izq="piezas"]', 400);
      await page.keyboard.press('Escape');
      await esperar(400);
    }
    await tocar('[data-encuadrar]', 500);
    await quieta();
  };
  /** Lo que no puede cambiar: el plano, los pasos de Deshacer y Rehacer, y la hoja. */
  const estado = () =>
    page.evaluate(() => {
      const panel = document.querySelector('[data-prueba="panel-stats"]');
      return JSON.stringify([window.__blocky.estado().grafo, ['deshacer', 'rehacer'].map((a) => document.querySelector(`[data-accion="${a}"]`)?.disabled), panel?.textContent.replace(/\s+/g, ' ')]);
    });
  /** Dónde se dibuja una pieza ahora. */
  const donde = (uid) =>
    page.evaluate((u) => {
      let r = null;
      window.__blocky.escena.grupoTaller.traverse((o) => o.userData?.uid === u && (r ??= o.position.toArray()));
      return r;
    }, uid);
  const seMovio = (a, b) => Math.hypot(...a.map((x, i) => x - b[i])) > 0.004;

  await page.goto(`http://127.0.0.1:${PUERTO}/`);
  await page.waitForFunction(() => !!window.__blocky?.f10, null, { timeout: 90000 });
  await esperar(800);
  const motor = async () => {
    const m = await import('/src/primeros-pasos/kits.ts');
    const g = m.KITS_DE_FABRICA.find((x) => x.id === 'kit-motor').crear();
    delete g.kit;
    window.__blocky.f10.abrirGrafo(g);
  };
  await abrir(motor);

  // — En la mesa, el motor de un cilindro: m1 bloque, m2 cigüeñal, m3 biela, m4 pistón —
  await elegir('m1');
  await tocar('[data-accion="mesa"]', 900);
  let antes = await estado();
  let p = await elegir('m4');
  // Al elegir cambia lo que dice la hoja en el iPad (la pieza elegida): se compara con ella elegida.
  antes = await estado();
  afirmar(p && (await ve('.bl-mover[data-estado="elegida"]')), 'MV1: con el pistón elegido sale su barra');
  afirmar((await ve('[data-prueba="mover-vuelta"]')) && (await ve('[data-prueba="mover-separar"]')) && (await ve('[data-prueba="mover-cerrar"]')), 'MV1: Dar una vuelta, Separar y ✕');
  afirmar(/al jalar se mueve/.test((await leer('.bl-ctx-nom')) ?? ''), 'MV1: la placa dice que al jalar se mueve');
  const chicos = await page.evaluate(() => [...document.querySelectorAll('.bl-mover button')].filter((b) => b.checkVisibility()).map((b) => b.getBoundingClientRect()).filter((r) => r.width < 44 || r.height < 44).length);
  afirmar(chicos === 0, 'MV1: cada botón mide 44 px o más');
  const pisa = await page.evaluate(() => {
    const [a, b] = ['.bl-mover', '.bl-ctx-caja'].map((s) => document.querySelector(s).getBoundingClientRect());
    return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
  });
  afirmar(!pisa, 'MV1: no pisa la barra de lo elegido');
  await foto('MV1');

  const sitio = {};
  for (const u of ['m1', 'm2', 'm3', 'm4', 'm5']) sitio[u] = await donde(u);
  await jalar(p, 4, 220);
  afirmar(await ve('.bl-mover[data-estado="jalando"]'), 'MV2: jalando');
  const etiqueta = await leer('.bl-mover-etiqueta .bl-medida');
  afirmar(/^Pistón · bajó \d+ de 50 mm$/.test(etiqueta ?? ''), `MV2: ${etiqueta}`);
  afirmar((await page.getAttribute('.bl-recorrido__camino', 'd')).length > 20, 'MV2: el recorrido punteado');
  afirmar((await page.getAttribute('.bl-recorrido__raya', 'd')).length > 5, 'MV2: pasado el tope, una raya lleva al dedo');
  const alto = await page.evaluate(() => document.querySelector('.bl-mover-etiqueta .bl-medida').getBoundingClientRect().bottom);
  const [, my, mz] = await donde('m4');
  const pieza = await page.evaluate((q) => window.__blocky.escena.aPantalla(q), [sitio.m4[0], my, mz]);
  afirmar(alto <= pieza.y, 'MV2: la etiqueta va por encima de la pieza');
  const mueven = [];
  for (const u of Object.keys(sitio)) if (seMovio(sitio[u], await donde(u))) mueven.push(u);
  afirmar(mueven.includes('m4') && mueven.includes('m3') && !mueven.includes('m1') && !mueven.includes('m5'), `MV2: se mueven ${mueven.join(', ')}; el bloque y la culata, no`);
  await foto('MV2');
  await subir();
  afirmar(await ve('.bl-mover[data-estado="prueba"]'), 'MV3: al soltar queda de prueba');
  afirmar(/Posición de prueba\. No se guarda: tu motor sigue armado como estaba\./.test((await leer('.bl-mover')) ?? '') && (await ve('[data-prueba="mover-volver"]')), 'MV3: lo dice, con «Volver a como estaba»');
  afirmar(!(await ve('.bl-ctx-caja')) && !(await page.evaluate(() => !!window.__blocky.escena.gizmoDibujado)), 'MV3: ni gizmo ni barra que cambien el vehículo');
  await foto('MV3');
  await tocar('[data-prueba="mover-vuelta"]', 700);
  // La biela: en las puntas del pistón, él casi no se mueve.
  const a1 = await donde('m3');
  await esperar(900);
  afirmar((await leer('[data-prueba="mover-vuelta"]')) === 'Parar' && seMovio(a1, await donde('m3')), '«Dar una vuelta» lo mueve solo');
  await tocar('[data-prueba="mover-vuelta"]', 150);
  const a2 = await donde('m4');
  await esperar(200);
  afirmar(!seMovio(a2, await donde('m4')), '«Parar» lo detiene');
  await tocar('[data-prueba="mover-volver"]');
  afirmar((await estado()) === antes && !seMovio(sitio.m4, await donde('m4')) && (await ve('.bl-mover[data-estado="elegida"]')), 'Volver: plano, Deshacer y hoja, idénticos; la pieza en su sitio');

  // — Un segundo dedo, o Esc, lo para donde iba —
  p = await agarrar('m4');
  await jalar(p, 0, 26);
  if (t.tactil) await dedos('touchStart', { x: p.x, y: p.y + 26 }, { x: p.x + 90, y: p.y + 26 });
  else await page.keyboard.press('Escape');
  await esperar(200);
  afirmar(await ve('.bl-mover[data-estado="prueba"]'), `${t.tactil ? 'el segundo dedo' : 'Esc'} para el movimiento donde iba`);
  await subir();
  if (!t.tactil) {
    await page.keyboard.press('Escape');
    await esperar(200);
    afirmar(await ve('.bl-mover[data-estado="elegida"]'), 'otro Esc lo devuelve, con la pieza elegida');
    for (let i = 0; i < 8; i++) await page.keyboard.press('ArrowRight');
    await esperar(200);
    afirmar((await ve('.bl-mover[data-estado="prueba"]')) && seMovio(sitio.m3, await donde('m3')), 'la flecha → lo mueve');
    for (let i = 0; i < 8; i++) await page.keyboard.press('ArrowLeft');
    await esperar(200);
    afirmar(!seMovio(sitio.m3, await donde('m3')), 'la flecha ← lo regresa');
  }
  await tocar('[data-prueba="mover-volver"]');
  afirmar((await estado()) === antes, 'todo idéntico');

  // — La base —
  p = await elegir('m1');
  await jalar(p, 60, 0);
  afirmar(/Fijo: es la base\. Jala un pistón o el cigüeñal/.test((await leer('.bl-mover[data-motivo="fija"]')) ?? ''), `MV4: ${await leer('.bl-mover')}`);
  await subir();
  await foto('MV4');

  // — Explotar —
  await quieta();
  antes = await estado();
  const cam = await page.evaluate(() => window.__blocky.escena.camaraTaller.position.toArray());
  if (t.tactil) await page.evaluate(() => window.__blocky.escena.lienzo.focus());
  await page.keyboard.press('Shift+KeyE');
  await esperar(350);
  afirmar(/^Paso 1 de \d+: /.test((await leer('.bl-explotar__titulo')) ?? ''), `EX1: ${await leer('.bl-explotar__titulo')}`);
  await foto('EX1');
  await page.waitForSelector('.bl-explotar[data-avance="100"]', { timeout: 12000 });
  await esperar(300);
  afirmar(/^Paso (\d+) de \1: Cigüeñal$/.test((await leer('.bl-explotar__titulo')) ?? ''), `EX2: ${await leer('.bl-explotar__titulo')}`);
  afirmar(/sale atravesando el bloque/.test((await leer('.bl-explotar__nota')) ?? ''), `EX2: ${await leer('.bl-explotar__nota')}`);
  afirmar((await page.getAttribute('.bl-explotar-guias path', 'd')).split('M').length > 5, 'EX2: una línea a su sitio por pieza');
  const fuera = await page.evaluate(() => {
    const { escena } = window.__blocky;
    const z = escena.zonaReservada;
    const [w, h] = [escena.lienzo.clientWidth, escena.lienzo.clientHeight];
    const r = [];
    escena.grupoTaller.traverse((o) => {
      if (!o.userData?.uid || !/^m/.test(o.userData.uid)) return;
      const q = escena.aPantalla(o.position);
      if (q.x < z.izquierda || q.x > w - z.derecha || q.y < 0 || q.y > h) r.push(o.userData.uid);
    });
    return r;
  });
  afirmar(fuera.length === 0, `EX2: todo cabe en la escena (${fuera.join(', ') || 'nada fuera'})`);
  await foto('EX2');
  await tocar('[data-prueba="explotar-antes"]', 900);
  afirmar(/^Paso (\d+) de \d+: Biela$/.test((await leer('.bl-explotar__titulo')) ?? ''), `◀ un paso menos: ${await leer('.bl-explotar__titulo')}`);
  await page.evaluate(() => {
    const r = document.querySelector('.bl-explotar__barra');
    r.value = '0';
    r.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await esperar(200);
  afirmar((await ve('.bl-explotar[data-avance="0"]')) && (await leer('.bl-explotar__titulo')) === 'Todo junto', 'EX3: en 0, «Todo junto»');
  afirmar(!seMovio(sitio.m4, await donde('m4')), 'EX3: cada pieza en su sitio');
  await foto('EX3');
  if (!t.tactil) {
    await page.focus('canvas');
    await page.keyboard.press('ArrowRight');
    await esperar(900);
    afirmar(/^Paso 1 de/.test((await leer('.bl-explotar__titulo')) ?? ''), 'la flecha → da un paso');
  }
  await tocar('[data-prueba="explotar-listo"]', 700);
  const cam2 = await page.evaluate(() => window.__blocky.escena.camaraTaller.position.toArray());
  afirmar(!(await ve('.bl-explotar')) && (await estado()) === antes, 'Listo: plano, Deshacer y hoja, idénticos');
  afirmar(Math.hypot(...cam.map((x, i) => x - cam2[i])) < 0.02, 'Listo: la cámara vuelve a donde estaba');

  // — Separar con una relación: la pieza sale y la relación queda apagada —
  await tocar('[data-mesa="salir"]', 500);
  const DOS = {
    piezas: [
      { uid: 'b1', tipo: 'bloque', posicion: [0, 0.25, 0], rotacion: [0, 0, 0], enGrilla: true },
      { uid: 'b2', tipo: 'bloque', posicion: [0.5, 0.25, 0], rotacion: [0, 0, 0], enGrilla: true },
      { uid: 'r1', tipo: 'bloque', posicion: [0, 0.75, 0], rotacion: [0, 0, 0], enGrilla: true },
    ],
    uniones: [
      { uid: 'u1', tipo: 'fija', a: { pieza: 'b1', punto: 'x+' }, b: { pieza: 'b2', punto: 'x-' } },
      { uid: 'u2', tipo: 'fija', a: { pieza: 'b1', punto: 'y+' }, b: { pieza: 'r1', punto: 'y-' } },
    ],
  };
  const conRelacion = async ([g, suelta]) => {
    const { crearRelacion } = await import('/src/relaciones/resolver.ts');
    const { referenciasDe } = await import('/src/relaciones/referencia.ts');
    const { cargarCatalogo, CATALOGO_F13 } = await import('/src/catalogo/index.ts');
    const def = cargarCatalogo(CATALOGO_F13).obtener;
    const { kit, conjuntos, anclaBanco, ...base } = structuredClone(window.__blocky.estado().grafo);
    const v = { ...base, controles: [], cables: [], ...g, uniones: suelta ? g.uniones.slice(0, 1) : g.uniones };
    const cara = (u, y) => referenciasDe(v, def, u, 'cara').filter((r) => r.direccion.y * y > 0.99).sort((a, b) => b.areaM2 - a.areaM2)[0].ref;
    v.relaciones = [crearRelacion(v, def, 'rel1', 'coincidente', cara('r1', -1), cara('b1', 1)).relacion];
    window.__blocky.f10.abrirGrafo(v);
  };
  await abrir(conRelacion, [DOS, false]);
  await elegir('r1');
  await tocar('[data-accion="separar"]', 500);
  await tocar('[data-prueba="mano-colocar"], .bl-mano-colocar', 400);
  const g = await page.evaluate(() => window.__blocky.estado().grafo);
  afirmar(g.relaciones?.length === 1 && g.relaciones[0].apagada === true && !g.uniones.some((u) => [u.a.pieza, u.b.pieza].includes('r1')), 'MV5: la pieza sale y su relación queda apagada, no borrada');
  afirmar(/relación quedó apagada/.test((await leer('.bl-aviso')) ?? ''), `MV5: ${await leer('.bl-aviso')}`);
  await foto('MV5');
  await tocar('.bl-barra [data-accion="deshacer"]');
  const g0 = await page.evaluate(() => window.__blocky.estado().grafo);
  afirmar(g0.uniones.length === 2 && !g0.relaciones[0].apagada, 'MV5: un Deshacer la devuelve, con su relación');

  // — Suelta y con una relación: se desliza por su cara, y eso sí es un cambio —
  await abrir(conRelacion, [DOS, true]);
  p = await elegir('r1');
  await jalar(p, 46, 10);
  await subir();
  const g1 = await page.evaluate(() => window.__blocky.estado().grafo);
  const r1 = g1.piezas.find((x) => x.uid === 'r1').posicion;
  afirmar(Math.abs(r1[1] - 0.75) < 2e-3 && Math.hypot(r1[0], r1[2]) > 0.02, `a medias: se deslizó por la cara (${r1.map((x) => x.toFixed(2)).join(', ')})`);
  await tocar('.bl-barra [data-accion="deshacer"]');
  afirmar((await page.evaluate(() => window.__blocky.estado().grafo.piezas.find((x) => x.uid === 'r1').posicion)).join() === '0,0.75,0', 'a medias: un Deshacer la devuelve');

  // — Con piezas fuera de su sitio, probar encuentra el vehículo armado —
  await abrir(async () => window.__blocky.f10.abrirGrafo((await import('/src/primeros-pasos/kits.ts')).KITS_DE_FABRICA.find((x) => x.id === 'kit-carro').crear()));
  antes = await page.evaluate(() => JSON.stringify(window.__blocky.estado().grafo.piezas));
  await page.keyboard.press('Shift+KeyE');
  await page.waitForSelector('.bl-explotar[data-avance="100"]', { timeout: 12000 });
  afirmar(/^Paso (\d+) de \1: /.test((await leer('.bl-explotar__titulo')) ?? ''), `el carro: ${await leer('.bl-explotar__titulo')}`);
  await foto('EX2-carro');
  await tocar('[data-accion="probar"]', 1500);
  afirmar(!(await ve('.bl-explotar')) && (await page.evaluate(() => JSON.stringify(window.__blocky.estado().grafo.piezas))) === antes, 'Probar cierra la vista explotada y prueba lo armado');
  await page.keyboard.press('Escape');
  await esperar(700);

  // — Una sola pieza —
  await abrir((x) => {
    const { kit, conjuntos, anclaBanco, relaciones, ...base } = structuredClone(window.__blocky.estado().grafo);
    window.__blocky.f10.abrirGrafo({ ...base, controles: [], cables: [], piezas: [x], uniones: [] });
  }, DOS.piezas[0]);
  await page.keyboard.press('Shift+KeyE');
  await esperar(300);
  afirmar((await leer('.bl-explotar[data-motivo="una"]'))?.startsWith('Hacen falta dos piezas o más') === true, 'EX4: hacen falta dos piezas o más');
  await foto('EX4');
  await page.keyboard.press('Escape');
  await esperar(200);
  afirmar(!(await ve('.bl-explotar')), 'EX4: Esc la cierra');

  afirmar(errores.length === 0, `sin errores de consola${errores.length ? `: ${errores.slice(0, 3).join(' | ')}` : ''}`);
  await ctx.close();
}

(async () => {
  fs.mkdirSync(CAPTURAS, { recursive: true });
  const { createServer } = await import('vite');
  // Con PUERTO, su propia caché: así los tres tamaños corren a la vez.
  const servidor = await createServer({ root: RAIZ, cacheDir: process.env.PUERTO ? path.join(RAIZ, 'node_modules', `.vite-${PUERTO}`) : undefined, logLevel: 'error', server: { host: '127.0.0.1', port: PUERTO, strictPort: true, hmr: false } });
  await servidor.listen();
  const nav = await chromium.launch();
  try {
    for (const t of TAMANOS) await probar(nav, t);
  } catch (e) {
    const p = nav.contexts()[0]?.pages()[0];
    await p?.screenshot({ path: path.join(CAPTURAS, 'corte.png') }).catch(() => undefined);
    fallas.push(`se cortó: ${e.stack.split('\n').filter((l) => /Timeout|mover-f22|waiting for/.test(l)).join(' ')}`);
  } finally {
    await nav.close();
    await servidor.close();
  }
  console.log(fallas.length ? `\n${fallas.length} fallas:\n${fallas.map((f) => `  ✗ ${f}`).join('\n')}` : '\nTodo bien.');
  process.exit(fallas.length ? 1 : 0);
})();
