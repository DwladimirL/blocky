// F20 (BL-T20-ASPECTO, `AspectoEstudio.md`): el taller con aspecto de estudio y la sección «Aspecto». Recorre A1–A6 y comprueba que el color se guarda en el plano, que un cambio es un paso de
// Deshacer, que lo que ya pintaba encima (diagnóstico, esfuerzo, daño, faltantes, corte) sigue puesto, que el modo Mundo y la prueba no llevan nada del estudio, y que rehacer el taller cien
// veces no deja programas ni geometrías de más. Que el mundo no cambió ni un pixel lo dice `escena-f20.cjs --comparar`.
// Tamaños: 1024 × 1366 y 1366 × 1024 (iPad Air 13") con el dedo; 1280 × 800 con ratón y teclado. Capturas en tests/capturas/aspecto-f20/ (o en CAPTURAS).
// Uso: npx vite build && node tests/e2e/aspecto-f20.cjs   (sirve dist/; no corre en el CI). SOLO=laptop deja un tamaño: así se corren los tres a la vez.
const { chromium } = require('playwright');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..');
const DIST = path.join(RAIZ, 'dist');
const CAPTURAS = process.env.CAPTURAS ?? path.join(RAIZ, 'tests', 'capturas', 'aspecto-f20');
const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.json': 'application/json', '.woff2': 'font/woff2', '.png': 'image/png' };
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const TAMANOS = [
  { id: 'laptop-1280x800', w: 1280, h: 800, tactil: false },
  { id: 'ipad-1024x1366', w: 1024, h: 1366, tactil: true },
  { id: 'ipad-1366x1024', w: 1366, h: 1024, tactil: true },
].filter((t) => !process.env.SOLO || t.id.includes(process.env.SOLO));
const fallas = [];

const servidor = http.createServer((q, r) => {
  const ruta = decodeURIComponent(q.url.split('?')[0]);
  const f = path.join(DIST, ruta === '/' ? 'index.html' : ruta);
  if (!f.startsWith(DIST) || !fs.existsSync(f)) return r.writeHead(404).end();
  r.writeHead(200, { 'content-type': TIPOS[path.extname(f)] ?? 'application/octet-stream' }).end(fs.readFileSync(f));
});

async function probar(nav, t) {
  console.log(`\n— ${t.id} (${t.tactil ? 'dedo' : 'ratón y teclado'}) —`);
  const afirmar = (cond, msg) => {
    if (!cond) fallas.push(`${t.id}: ${msg}`);
    console.log(`  ${cond ? '✓' : '✗'} ${msg}`);
  };
  const errores = [];
  const ctx = await nav.newContext({ viewport: { width: t.w, height: t.h }, hasTouch: t.tactil, isMobile: t.tactil, deviceScaleFactor: process.env.CAPTURAS ? 2 : 1, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errores.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errores.push(m.text()));
  await page.addInitScript(() => localStorage.setItem('blocky.calidad', 'alta'));
  const abrir = async (q) => {
    await page.goto(`http://127.0.0.1:${servidor.address().port}/${q}`);
    await page.waitForFunction(() => window.__blocky?.estado().grafo.piezas.length > 0, null, { timeout: 60000 });
    await esperar(700);
  };
  const el = (s) => page.locator(`${s} >> visible=true`).first();
  const ve = (s) => el(s).isVisible();
  const leer = async (s) => ((await ve(s)) ? (await el(s).innerText()).replace(/\s+/g, ' ').trim() : '');
  const tocar = async (s, op = {}) => {
    if (t.tactil) await el(s).tap({ timeout: 8000 });
    else await el(s).click({ timeout: 8000, ...op });
    await esperar(200);
  };
  const foto = (n) => page.screenshot({ path: path.join(CAPTURAS, `${t.id}-${n}.png`) });
  const fila = (n) => `.bl-arbol-fila:has(.bl-arbol-nombre:text-is("${n}"))`;
  const verArbol = async () => (await ve('.bl-izq-arbol')) || tocar('[data-izq="arbol"]');
  const verPanel = async () => (await page.evaluate(() => !document.querySelector('.bl-insp').classList.contains('bl-stats--plegado'))) || tocar('[data-prueba="panel-stats"] .bl-stats__titulo');
  const elegir = async (n, op) => (await verArbol(), await tocar(fila(n), op), await verPanel());
  const puestos = () => page.evaluate(() => [...document.querySelectorAll('.bl-aspecto [aria-pressed="true"]')].map((b) => b.dataset.color ?? b.dataset.acabado).join());
  /** Cómo se dibuja la primera pieza de ese tipo. */
  const dibujada = (tipo) =>
    page.evaluate((x) => {
      const { escena, estado } = window.__blocky;
      const uid = estado().grafo.piezas.find((p) => p.tipo === x).uid;
      const m = (estado().modo === 'manejo' ? escena.piezasManejo.get(uid)?.malla : escena.mallas.get(uid));
      return { color: `#${m.material.color.getHexString()}`, clase: m.material.type, metal: m.material.metalness ?? null, contorno: m.children.some((h) => h.userData.contornoElegida) };
    }, tipo);
  const ambiente = () => page.evaluate(() => { const e = window.__blocky.escena; return { clase: e.ambienteDelTaller, tonos: e.renderer.toneMapping, entorno: !!e.scene.environment, fondo: !!e.scene.background.isTexture, terreno: e.mundo.visible }; });
  const enMundo = (a) => a.clase === 'mundo' && a.tonos === 0 && !a.entorno && !a.fondo && a.terreno;
  const pasos = () => page.evaluate(() => JSON.stringify(window.__blocky.estado().grafo.piezas.map((p) => [p.color ?? '', p.acabado ?? ''])));

  // — A1 y A5: un vehículo de antes, sin color guardado —
  await abrir('?ejemplo=carro');
  const a = await ambiente();
  afirmar(a.clase === 'estudio' && a.entorno && a.fondo && !a.terreno && a.tonos === 7, 'A1: luz, tonos y fondo de estudio, sin el terreno');
  const [bloque, rueda, motor] = [await dibujada('bloque'), await dibujada('rueda'), await dibujada('motor-electrico')];
  afirmar(motor.metal > 0.8 && rueda.metal === 0, 'A1: el motor es de metal y la rueda, de goma');
  afirmar(bloque.color === '#d8cfc0' && rueda.color === '#23272b' && motor.color === '#7d868e', `A5: colores de fábrica (${bloque.color}, ${rueda.color}, ${motor.color})`);
  await foto('A1');

  // — A2: cambiar el color —
  await elegir('Bloques');
  afirmar((await puestos()) === 'plastico,arena' && (await leer('[data-prueba="seccion-aspecto"]')) === 'Aspecto Plástico', `A2: abre con lo de fábrica (${await puestos()})`);
  afirmar(/El color no cambia el peso: eso lo hace el material\./.test(await leer('.bl-aspecto-nota')), 'A2: dice que el color no cambia el peso');
  const tenida = await dibujada('bloque');
  afirmar(tenida.color !== '#d8cfc0' && !tenida.contorno, 'lo elegido va con el tinte de acento');
  const chicos = await page.evaluate(() => [...document.querySelectorAll('.bl-aspecto button')].map((b) => b.getBoundingClientRect()).filter((r) => r.width < 43.9 || r.height < 43.9).map((r) => `${r.width}×${r.height}`));
  afirmar(!chicos.length && (await page.locator('.bl-aspecto button').count()) === 17, `17 botones de 44 px o más ${chicos.join()}`);
  const antes = await pasos();
  if (t.tactil) await tocar('[data-prueba="color-verde"]');
  else {
    // Con teclado: el foco se queda en el botón aunque la sección se vuelva a dibujar.
    await page.focus('[data-prueba="color-verde"]');
    await page.keyboard.press('Enter');
    await esperar(250);
    afirmar(await page.evaluate(() => document.activeElement?.dataset.color === 'verde'), 'con el teclado, el foco sigue en el color');
  }
  let b = await dibujada('bloque');
  afirmar(b.color === '#3f7d4e' && b.contorno && (await leer('[data-prueba="aspecto-nombre-color"]')) === 'Verde', `A2: verde de verdad, con contorno y sin tinte (${b.color})`);
  await foto('A2');
  await tocar('[data-prueba="acabado-metal"]');
  b = await dibujada('bloque');
  afirmar(b.metal > 0.8 && (await puestos()) === 'metal,verde', 'el acabado también se cambia tocando');
  await tocar('[data-accion="deshacer"]');
  afirmar((await puestos()) === 'plastico,verde', 'Deshacer devuelve el acabado, y el color sigue');
  await tocar('[data-accion="deshacer"]');
  afirmar((await pasos()) === antes && (await puestos()) === 'plastico,arena', 'A2: Deshacer devuelve el color: cada cambio es un paso');
  await tocar('[data-accion="rehacer"]');
  await elegir('Batería');
  b = await dibujada('bloque');
  afirmar(!b.contorno && b.color === '#3f7d4e' && !(await dibujada('bateria')).contorno, 'al elegir otra cosa vuelve el tinte');

  // — A3: varios —
  if (t.tactil) await elegir('Carro de ejemplo');
  else {
    await elegir('Ruedas');
    await tocar(fila('Bloques'), { modifiers: ['Control'] });
  }
  afirmar((await leer('[data-prueba="aspecto-nombre-color"]')) === 'Varios' && (await puestos()) === '' && /Varios/.test(await leer('[data-prueba="seccion-aspecto"]')), `A3: «Varios» y nada marcado (${await puestos()})`);
  await foto('A3');
  await tocar('[data-prueba="panel-soltar"]');

  // — A4: oscuro —
  const claro = await page.evaluate(() => [...window.__blocky.escena.scene.background.image.data.slice(0, 3)].join());
  await page.emulateMedia({ colorScheme: 'dark' });
  await esperar(500);
  const oscuro = await page.evaluate(() => [...window.__blocky.escena.scene.background.image.data.slice(0, 3)].join());
  afirmar(claro === '201,208,215' && oscuro === '18,23,28', `A4: el fondo cambia con el tema (${claro} → ${oscuro})`);
  await foto('A4');
  await page.emulateMedia({ colorScheme: 'light' });

  // — A6: al probar —
  await tocar('[data-prueba="probar"]');
  await page.waitForFunction(() => window.__blocky.estado().modo === 'manejo', null, { timeout: 30000 });
  await esperar(700);
  const p = [await dibujada('bloque'), await dibujada('rueda')];
  afirmar(p.every((x) => x.clase === 'MeshToonMaterial') && p[0].color === '#3f7d4e' && p[1].color !== '#23272b', `A6: el dibujo de siempre, con el verde elegido (${p[0].color}) y la rueda como hoy (${p[1].color})`);
  afirmar(enMundo(await ambiente()), 'A6: nada del estudio en la prueba');
  await foto('A6');
  await page.evaluate(() => document.querySelector('[data-prueba="volver-taller"], [data-accion="volver-taller"], [data-prueba="volver"]')?.click());
  await page.waitForFunction(() => window.__blocky.estado().modo === 'taller', null, { timeout: 30000 });
  await esperar(400);
  afirmar((await ambiente()).clase === 'estudio', 'al volver, el estudio');

  if (!t.tactil) await loDemas({ page, abrir, afirmar, foto, ambiente, enMundo });
  afirmar(errores.length === 0, `sin errores de consola${errores.length ? `: ${errores.slice(0, 3).join(' | ')}` : ''}`);
  await ctx.close();
}

/** Lo que no depende del tamaño. */
async function loDemas({ page, abrir, afirmar, foto, ambiente, enMundo }) {
  // Lo que pinta encima.
  const marcas = await page.evaluate(() => {
    const e = window.__blocky.escena;
    const { grafo, def } = e.ultimoGrafo;
    const de = (tipo) => grafo.piezas.find((x) => x.tipo === tipo).uid;
    const m = (uid) => e.mallas.get(uid).material;
    const [motor, rueda, bloque] = [de('motor-electrico'), de('rueda'), de('bloque')];
    const r = {};
    e.marcarDetonacion(new Map([[motor, 'fuerte']]));
    r.diagnostico = m(motor).color.equals(e.colores.diagPasado) && m(motor).metalness === 0 && e.mallas.get(motor).children.some((h) => h.userData.insignia);
    e.marcarDetonacion(new Map());
    r.vuelve = m(motor).metalness > 0.8 && m(motor).emissive.getHex() === 0;
    const C = e.colores.acento.constructor;
    e.pintarCapa(new Map([[motor, { color: new C('#38a9e8'), grueso: true, insignia: false, rayado: false }], [rueda, { color: new C('#a3a9ae'), grueso: false, insignia: false, rayado: true }]]));
    r.esfuerzo = m(motor).color.getHexString() === '38a9e8' && m(motor).metalness === 0 && m(rueda).userData.rayado === true;
    e.pintarCapa(null);
    e.construirTaller(grafo, def, { faltantes: [bloque], aQuitar: rueda });
    r.faltante = m(bloque).color.equals(e.colores.huecoRelleno) && m(rueda).color.equals(e.colores.invalido);
    e.registrarCapaVista({ modoDe: (u) => (u === motor ? 'transparente' : 'normal'), corte: null, sinPiso: true });
    e.dibujar();
    r.transparente = m(motor).transparent && m(motor).opacity < 0.5 && !e.scene.getObjectByName('bl-estudio').visible;
    e.registrarCapaVista(null);
    e.construirTaller(grafo, def, {});
    return r;
  });
  for (const [que, ok] of Object.entries(marcas)) afirmar(ok, `encima del material nuevo: ${que}`);

  // Sin fugas: cien veces, y la placa de video tiene lo mismo.
  const cuenta = await page.evaluate(() => {
    const e = window.__blocky.escena;
    const { grafo, def } = e.ultimoGrafo;
    const ver = () => (e.dibujar(), { programas: e.renderer.info.programs.length, geometrias: e.renderer.info.memory.geometries, texturas: e.renderer.info.memory.textures });
    const uid = grafo.piezas[0].uid;
    for (let i = 0; i < 30; i++) ver();
    const antes = ver();
    for (let i = 0; i < 100; i++) (e.construirTaller(grafo, def, { seleccion: i % 2 ? [uid] : [] }), i % 2 && e.verColorDeLoElegido(), i % 10 || e.dibujar());
    e.construirTaller(grafo, def, {});
    return [antes, ver()];
  });
  afirmar(JSON.stringify(cuenta[0]) === JSON.stringify(cuenta[1]), `sin fugas al rehacer cien veces (${JSON.stringify(cuenta[1])})`);

  // Empezar la prueba no compila nada de las piezas: ya estaba listo.
  const nuevos = await page.evaluate(() => {
    const e = window.__blocky.escena;
    const { grafo, def } = e.ultimoGrafo;
    const claves = e.renderer.info.programs.map((x) => x.cacheKey);
    const antes = new Set(claves);
    e.entrarManejo(grafo, def, () => 0);
    e.dibujar();
    const n = e.renderer.info.programs.filter((x) => !antes.has(x.cacheKey))
      // De cada una, en qué se distingue de la más parecida que ya estaba.
      .map(({ type, cacheKey }) => `${type}: ${claves.map((c) => cacheKey.split(',').flatMap((v, i) => (v === c.split(',')[i] ? [] : `${i} ${c.split(',')[i]} → ${v}`.slice(0, 90)))).sort((x, y) => x.length - y.length)[0].join(' · ')}`);
    e.salirManejo();
    e.dibujar();
    return n;
  });
  afirmar(nuevos.length === 0, `al probar no se compila nada ${nuevos.join(' | ')}`);

  // El modo Mundo dibuja el terreno: va con lo de siempre.
  await page.evaluate(() => (window.__blocky.escena.enMundo = window.__blocky.escena.tallerEnElMundo, window.__blocky.escena.tallerEnElMundo = () => true));
  await page.waitForTimeout(300);
  const via = await page.evaluate(() => [...window.__blocky.escena.mallas.values()].every((m) => m.material.type === 'MeshToonMaterial'));
  afirmar(via && enMundo(await ambiente()), 'en el modo Mundo, el dibujo de siempre');
  await page.evaluate(() => (window.__blocky.escena.tallerEnElMundo = window.__blocky.escena.enMundo));

  // Cada cosa se apaga por su lado.
  await abrir('?ejemplo=carro&estudio=0');
  const sin = await ambiente();
  afirmar(sin.clase === 'fondo' && !sin.entorno && sin.tonos === 0 && sin.fondo && (await page.evaluate(() => window.__blocky.escena.renderer.shadowMap.enabled)), 'sin material de estudio: el sombreado de siempre, y la sombra sigue');
  await foto('sin-material');
  await abrir('?ejemplo=carro&sombras=0');
  afirmar((await ambiente()).clase === 'estudio' && !(await page.evaluate(() => window.__blocky.escena.renderer.shadowMap.enabled)), 'sin sombra: el material de estudio sigue');
}

(async () => {
  fs.mkdirSync(CAPTURAS, { recursive: true });
  await new Promise((r) => servidor.listen(0, '127.0.0.1', r));
  const nav = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  try {
    for (const t of TAMANOS) await probar(nav, t).catch((e) => fallas.push(`${t.id}: se cortó: ${e.message}`));
  } finally {
    await nav.close();
    servidor.close();
  }
  console.log(fallas.length ? `\n${fallas.length} fallas:\n  ${fallas.join('\n  ')}` : '\nTodo en orden');
  process.exit(fallas.length ? 1 : 0);
})();
