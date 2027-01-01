// BL-T20-BARRA (`Seleccion.md` v9 y v10, D-192): «Ver» y «Relacionar» en la barra de lo elegido. Comprueba que «Ver» da lo mismo desde la barra que desde el panel; que la barra cabe entre las dos
// columnas y no tapa el árbol, el panel ni el corte; que el nombre y el ✕ salen una vez; Esc y el ✕; que todo se hace con el dedo, el ratón y el teclado; 44 px y 12 de primer nivel.
// Tamaños: 1024 × 1366 y 1366 × 1024 (iPad Air 13") con el dedo; 1280 × 800 con ratón. Los tres corren a la vez. Capturas en tests/capturas/barra-f20/ (o en CAPTURAS).
// Uso: npx vite build && node tests/e2e/barra-f20.cjs   (no corre en el CI). SOLO=laptop deja un tamaño y ESCALA=2 toma las capturas al doble.
const { chromium } = require('playwright');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..');
const DIST = path.join(RAIZ, 'dist');
const CAPTURAS = process.env.CAPTURAS ?? path.join(RAIZ, 'tests', 'capturas', 'barra-f20');
const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.json': 'application/json', '.woff2': 'font/woff2', '.png': 'image/png' };
const TAMANOS = [
  { id: 'laptop-1280x800', w: 1280, h: 800, tactil: false },
  { id: 'ipad-1024x1366', w: 1024, h: 1366, tactil: true },
  { id: 'ipad-1366x1024', w: 1366, h: 1024, tactil: true },
].filter((t) => !process.env.SOLO || t.id.startsWith(process.env.SOLO) || t.id.endsWith(process.env.SOLO));
const fallas = [];
const inicio = Date.now();
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

const servidor = http.createServer((q, r) => {
  const ruta = decodeURIComponent(q.url.split('?')[0]);
  const f = path.join(DIST, ruta === '/' ? 'index.html' : ruta);
  if (!f.startsWith(DIST) || !fs.existsSync(f)) return r.writeHead(404).end();
  r.writeHead(200, { 'content-type': TIPOS[path.extname(f)] ?? 'application/octet-stream' }).end(fs.readFileSync(f));
});

async function probar(nav, t) {
  const lineas = [`\n— ${t.id} (${t.tactil ? 'dedo' : 'ratón y teclado'}) —`];
  const afirmar = (ok, que) => {
    if (!ok) fallas.push(`${t.id}: ${que}`);
    lineas.push(`  ${ok ? '✓' : '✗'} ${que}`);
    if (process.env.EN_VIVO) console.log(`${((Date.now() - inicio) / 1000).toFixed(1)} s`, lineas.at(-1));
  };
  const errores = [];
  const ctx = await nav.newContext({ viewport: { width: t.w, height: t.h }, hasTouch: t.tactil, isMobile: t.tactil, serviceWorkers: 'block', deviceScaleFactor: Number(process.env.ESCALA ?? 1) });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errores.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errores.push(m.text()));
  await page.addInitScript(() => localStorage.setItem('blocky.calidad', 'baja'));
  await page.goto(`http://127.0.0.1:${servidor.address().port}/?ejemplo=chasis-escalera`);
  await page.waitForFunction(() => !!window.__blocky?.f10, null, { timeout: 60000 });
  await esperar(900);
  const el = (s) => page.locator(`${s} >> visible=true`).first();
  const ve = (s) => el(s).isVisible();
  const P = (n) => `[data-prueba="${n}"]`;
  const tocar = async (s, mas) => {
    if (t.tactil) await el(s).tap({ timeout: 15000 });
    else await el(s).click({ timeout: 15000, ...mas });
    await esperar(250);
  };
  const tecla = async (k) => (await page.keyboard.press(k), await esperar(250));
  const foto = (n) => page.screenshot({ path: path.join(CAPTURAS, `${t.id}-${n}.png`) });
  const fila = (n) => `.bl-arbol-fila:has(.bl-arbol-nombre:text-is("${n}"))`;
  const elegir = async (n) => {
    if (!(await ve('.bl-izq-arbol'))) await tocar('[data-izq="arbol"]');
    // Tocar la fila de lo elegido lo suelta.
    if (!(await page.locator(`${fila(n)}[aria-selected="true"]`).count())) await tocar(fila(n));
    await esperar(500);
  };
  const abrirPanel = async () => (await page.evaluate(() => document.querySelector('.bl-insp').classList.contains('bl-stats--plegado'))) && tocar(`${P('panel-stats')} .bl-stats__titulo`);
  const elegido = () => page.evaluate(() => window.__blocky.estado().seleccion.seleccion.tipo);
  const modos = () => page.evaluate(() => { const e = window.__blocky.escena; return [...e.mallas].map(([uid]) => `${uid}:${e.capaVista?.modoDe(uid) ?? 'normal'}`).join(); });
  const botones = () => page.evaluate(() => [...document.querySelectorAll('.bl-ctx [data-accion]')].filter((b) => b.checkVisibility()).map((b) => b.dataset.accion));
  const chicos = (s) => page.evaluate((q) => [...document.querySelectorAll(q)].filter((e) => e.checkVisibility()).map((e) => [e.dataset.prueba, e.getBoundingClientRect()]).filter(([, r]) => r.width < 43.5 || r.height < 43.5).map(([n]) => n), s);
  /** Con qué se pisa la barra (o sus modos), y si se sale. */
  const choques = () => page.evaluate(() => {
    const caja = (e) => e.getBoundingClientRect();
    const suyas = [...document.querySelectorAll('.bl-ctx, .bl-ctx-ver, .bl-ctx-nom')].filter((e) => e.checkVisibility()).map(caja);
    const otras = ['.bl-izq-arbol', '.bl-paleta', '.bl-insp', '.bl-corte', '.bl-barra .bl-boton', '.bl-mas'].flatMap((s) => [...document.querySelectorAll(s)].filter((e) => e.checkVisibility() && caja(e).width && caja(e).height).map((e) => [s, caja(e)]));
    const r = suyas.some((a) => a.left < 0 || a.top < 0 || a.right > innerWidth || a.bottom > innerHeight) ? ['se sale'] : [];
    return [...r, ...otras.filter(([, b]) => suyas.some((a) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top)).map(([s]) => s)].join();
  });
  const libre = async (que) => afirmar((await choques()) === '', `${que}: la barra cabe en el hueco y no tapa nada ${await choques()}`);

  const primero = await page.evaluate(() =>
    [...document.querySelectorAll('button, [role=button], [role=tab], input, select, textarea, a[href]')]
      .filter((e) => e.checkVisibility({ visibilityProperty: true }) && e.getBoundingClientRect().width > 0 && !e.closest('[data-pieza], [data-mot], [data-motor], .bl-arbol, .bl-insp-sec, .bl-diag'))
      .map((e) => e.dataset.prueba ?? e.dataset.accion ?? e.textContent.trim())
      .filter((n) => !n.startsWith('≈')),
  );
  afirmar(primero.length === 12, `primer nivel: ${primero.length}`);

  // — Una pieza —
  await elegir('Motor de cilindros');
  const una = await botones();
  afirmar(una.slice(0, 3).join() === 'separar,ver,relacionar' && una.at(-1) === 'mas', `una pieza: ${una.join(' · ')}`);
  await libre('una pieza');
  const nombres = () => page.evaluate(() => [document.querySelector('.bl-ctx-nom__nombre'), document.querySelector('.bl-insp-nombre')].filter((e) => e.checkVisibility()).length);
  const cruces = () => page.evaluate(() => [...document.querySelectorAll('.bl-ctx-nom__soltar, .bl-insp-soltar')].filter((e) => e.checkVisibility()).length);
  afirmar((await nombres()) === 1 && (await cruces()) === 1, 'el nombre y el ✕ salen una sola vez');
  await foto('una-pieza');

  // — «Ver» desde la barra y desde el panel dan lo mismo —
  await tocar(P('ctx-ver'));
  afirmar((await ve('.bl-ctx-ver')) && (await page.getAttribute(P('ctx-ver'), 'aria-expanded')) === 'true', '«Ver» abre sus modos encima de la barra');
  afirmar(await page.evaluate(() => document.querySelector('.bl-ctx-ver').getBoundingClientRect().bottom <= document.querySelector('.bl-ctx').getBoundingClientRect().top), 'los modos van encima');
  afirmar((await chicos('.bl-ctx-caja button')).length === 0, `zonas de 44 px ${await chicos('.bl-ctx-caja button')}`);
  await libre('con «Ver» abierto');
  await foto('ver');
  const desdeBarra = {};
  for (const m of ['transparente', 'lineas', 'oculta', 'normal']) {
    await tocar(`.bl-ctx-ver [data-modo-vista="${m}"]`);
    desdeBarra[m] = await modos();
    afirmar((await page.getAttribute(`.bl-ctx-ver [data-modo-vista="${m}"]`, 'aria-pressed')) === 'true', `barra: «${m}» queda marcado y los modos siguen abiertos`);
  }
  await tocar('.bl-ctx-ver [data-ver="resto"]');
  desdeBarra.resto = await modos();
  await tocar('.bl-ctx-ver [data-ver="solo"]');
  desdeBarra.solo = await modos();
  await esperar(500);
  await tocar(P('mostrar-todo'));
  afirmar(new Set(Object.values(desdeBarra)).size === 6, 'los cuatro modos y los dos botones hacen cosas distintas');
  await tocar(P('ctx-ver'));
  afirmar(!(await ve('.bl-ctx-ver')), 'tocar «Ver» otra vez los cierra');
  await abrirPanel();
  await esperar(400);
  if (!(await ve('.bl-insp .bl-ver'))) await tocar(P('seccion-ver'));
  for (const m of ['transparente', 'lineas', 'oculta', 'normal']) {
    await tocar(`.bl-insp [data-modo-vista="${m}"]`);
    afirmar((await modos()) === desdeBarra[m], `panel: «${m}» da lo mismo que la barra`);
  }
  await tocar('.bl-insp [data-ver="resto"]');
  afirmar((await modos()) === desdeBarra.resto, 'panel: «Resto transparente» da lo mismo');
  await tocar('.bl-insp [data-ver="solo"]');
  afirmar((await modos()) === desdeBarra.solo, 'panel: «Solo esto» da lo mismo');
  await tocar(P('mostrar-todo'));
  await libre('con el panel abierto');
  await foto('panel-abierto');

  // — Esc y ✕ —
  await tocar(P('ctx-ver'));
  await tocar(P('panel-soltar'));
  afirmar((await elegido()) === 'nada' && !(await ve('.bl-ctx-ver')), 'el ✕ suelta de una vez, con «Ver» abierto');
  if (!t.tactil) {
    await elegir('Motor de cilindros');
    await tocar(P('ctx-ver'));
    await page.evaluate(() => document.activeElement?.blur());
    await tecla('Escape');
    afirmar(!(await ve('.bl-ctx-ver')) && (await elegido()) === 'pieza', 'Esc cierra «Ver» y deja lo elegido');
    await tecla('Escape');
    afirmar((await elegido()) === 'nada', 'Esc otra vez suelta');
    // Solo con teclado.
    await elegir('Motor de cilindros');
    await page.focus(P('ctx-ver'));
    await tecla('Enter');
    afirmar(await page.evaluate(() => document.activeElement?.dataset.modoVista === 'normal'), 'Intro en «Ver» lleva a sus modos');
    await tecla('Tab');
    await tecla('Enter');
    afirmar((await modos()) === desdeBarra.transparente && (await page.evaluate(() => document.activeElement?.dataset.modoVista === 'transparente')), 'Tab e Intro ponen «Transparente» y el foco sigue ahí');
    await tecla('Escape');
    afirmar(await page.evaluate(() => document.activeElement?.dataset.accion === 'ver' && document.querySelector('.bl-ctx-ver').hidden), 'Esc vuelve al botón');
    await page.evaluate(() => document.activeElement?.blur());
    await tecla('Shift+Digit7');
  }

  // — Varias, que es la barra más ancha —
  await elegir('Bloques');
  const varias = await botones();
  afirmar(varias.includes('ver') && !varias.includes('relacionar') && varias.includes('separar'), `varias: ${varias.join(' · ')}`);
  await libre('varias');
  await foto('varias');
  await tocar(P('ctx-mas'));
  const enMas = await page.evaluate(() => [...document.querySelectorAll('.bl-mas [data-accion]')].map((b) => [b.dataset.accion, b.innerText.replace(/\s+/g, ' ')]));
  afirmar(enMas.some(([id]) => id === 'repetir') && !enMas.some(([, texto]) => texto.includes('•')), `«Más»: ${enMas.map(([id]) => id).join(' · ')}, con su ícono cada una`);
  afirmar(['copiar', 'elegirMas', 'duplicar'].every((id) => varias.includes(id) || enMas.some(([x]) => x === id)), 'lo que no cabe está en «Más»');
  await libre('con «Más» abierta');
  await foto('mas');
  await tocar(P('mas-cerrar'));

  // — Con el corte —
  await elegir('Motor de cilindros');
  await tocar(P('vistas'));
  await tocar(P('vista-cortar'));
  await esperar(500);
  await libre('con el corte');
  await tocar(P('ctx-ver'));
  await esperar(500);
  await libre('con el corte y «Ver»');
  await foto('corte-y-ver');
  await tocar(P('corte-quitar'));

  // — Relacionar —
  await elegir('Motor de cilindros');
  await tocar(P('ctx-relacionar'));
  afirmar((await ve('.bl-relacionar[data-paso="1"]')) && !(await ve('.bl-ctx')), '«Relacionar» abre su herramienta');
  await foto('relacionar');

  afirmar(errores.length === 0, `sin errores de consola ${errores.slice(0, 3).join(' | ')}`);
  await ctx.close();
  console.log(lineas.join('\n'));
}

(async () => {
  fs.mkdirSync(CAPTURAS, { recursive: true });
  await new Promise((r) => servidor.listen(0, r));
  const nav = await chromium.launch();
  try {
    await Promise.all(TAMANOS.map((t) => probar(nav, t).catch((e) => fallas.push(`${t.id}: ${e.stack}`))));
  } finally {
    await nav.close();
    servidor.close();
  }
  console.log(fallas.length ? `\n${fallas.length} fallas:\n${fallas.join('\n')}` : '\nTodo bien.');
  process.exit(fallas.length ? 1 : 0);
})();
