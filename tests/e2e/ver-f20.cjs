// BL-T20-VER (`VerYCorte.md`, D-189, D-190): ver a través, aislar y cortar. Recorre V1–V7 y comprueba que nada de eso llega al vehículo, que al quitarlo el lienzo queda idéntico, que todo se hace
// con el dedo, el ratón y el teclado sin escribir un número, que lo que se toca mide 44 px y que el primer nivel sigue en 12. Al final mide lo que cuesta el corte con 108 piezas.
// Tamaños: 1024 × 1366 y 1366 × 1024 (iPad Air 13") con el dedo; 1280 × 800 con ratón. Los tres corren a la vez. Capturas en tests/capturas/ver-f20/ (o en CAPTURAS).
// Uso: npx vite build && node tests/e2e/ver-f20.cjs   (no corre en el CI). SOLO=laptop deja un tamaño, PARTE=recorrido|motor|costo una parte y EN_VIVO=1 va diciendo cada paso.
const { chromium } = require('playwright');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..');
const DIST = path.join(RAIZ, 'dist');
const CAPTURAS = process.env.CAPTURAS ?? path.join(RAIZ, 'tests', 'capturas', 'ver-f20');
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

async function probar(nav, t, parte) {
  const lineas = [`\n— ${t.id} · ${parte} (${t.tactil ? 'dedo' : 'ratón y teclado'}) —`];
  const afirmar = (ok, que) => {
    if (!ok) fallas.push(`${t.id}: ${que}`);
    lineas.push(`  ${ok ? '✓' : '✗'} ${que}`);
    if (process.env.EN_VIVO) console.log(`${((Date.now() - inicio) / 1000).toFixed(1)} s`, lineas.at(-1));
  };
  const errores = [];
  const ctx = await nav.newContext({ viewport: { width: t.w, height: t.h }, hasTouch: t.tactil, isMobile: t.tactil, serviceWorkers: 'block', deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errores.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errores.push(m.text()));
  // Con la calidad fija, dos fotos del mismo cuadro son iguales. Las sombras, solo en la laptop: sin placa de video, un cuadro grande con ellas tarda 0,3 s.
  await page.addInitScript((c) => localStorage.setItem('blocky.calidad', c), t.tactil ? 'baja' : 'alta');
  const abrir = async (q) => {
    await page.goto(`http://127.0.0.1:${servidor.address().port}/${q}`);
    await page.waitForFunction(() => !!window.__blocky?.f10, null, { timeout: 60000 });
    await esperar(900);
  };
  const el = (s) => page.locator(`${s} >> visible=true`).first();
  const ve = (s) => el(s).isVisible();
  const P = (n) => `[data-prueba="${n}"]`;
  const tocar = async (s) => {
    if (t.tactil) await el(s).tap({ timeout: 15000 });
    else await el(s).click({ timeout: 15000 });
    await esperar(200);
  };
  const tecla = async (k) => (await page.keyboard.press(k), await esperar(200));
  const foto = (n) => page.screenshot({ path: path.join(CAPTURAS, `${t.id}-${n}.png`) });
  const fila = (n) => `.bl-arbol-fila:has(.bl-arbol-nombre:text-is("${n}"))`;
  const PANEL = P('panel-stats');
  const verArbol = async () => (await ve('.bl-izq-arbol')) || tocar('[data-izq="arbol"]');
  const verPanel = async () => (await page.evaluate(() => document.querySelector('.bl-insp').classList.contains('bl-stats--plegado'))) && tocar(`${PANEL} .bl-stats__titulo`);
  const elegir = async (n) => (await verArbol(), await tocar(fila(n)));
  const seccion = async () => {
    await verPanel();
    if (!(await ve('.bl-ver'))) await tocar(P('seccion-ver'));
  };
  const elegidas = () => page.evaluate(() => { const s = window.__blocky.estado().seleccion.seleccion; return s.uids ?? s.piezas ?? (s.pieza ?? s.uid ? [s.pieza ?? s.uid] : []); });
  const grafo = () => page.evaluate(() => JSON.stringify(window.__blocky.estado().grafo));
  // La escena decide cada 30 cuadros qué hace sombra: aquí, en el que se fotografía.
  const lienzo = () => page.evaluate(() => { const e = window.__blocky.escena; e.cuadrosHastaMarcarSombras = 0; e.dibujar(); return e.lienzo.toDataURL('image/png'); });
  /** El lienzo con la cámara ya quieta. */
  const quieto = async () => {
    let antes = await lienzo();
    for (let i = 0; i < 30; i++) {
      await esperar(250);
      const ahora = await lienzo();
      if (ahora === antes) return ahora;
      antes = ahora;
    }
    return antes;
  };
  const modos = () => page.evaluate(() => { const e = window.__blocky.escena; return [...e.mallas].map(([uid]) => ({ uid, modo: e.capaVista?.modoDe(uid) ?? 'normal' })); });
  const cuantas = async (m) => (await modos()).filter((x) => x.modo === m).length;
  const tapas = () => page.evaluate(() => (window.__blocky.escena.scene.children.find((o) => o.name === 'bl-tapa-corte')?.children.length ?? 0) / 3);
  const chicos = (s) => page.evaluate((q) => [...document.querySelectorAll(q)].filter((e) => e.checkVisibility()).map((e) => [e.dataset.prueba ?? e.className, e.getBoundingClientRect()]).filter(([, r]) => r.width < 43.5 || r.height < 43.5).map(([n, r]) => `${n} ${Math.round(r.width)}×${Math.round(r.height)}`), s);
  /** Lleva la barra del corte a una fracción de su largo, arrastrando. */
  const deslizar = async (f) => {
    const c = await el(P('corte-lugar')).boundingBox();
    const [y, de, a] = [c.y + c.height / 2, c.x + c.width / 2, c.x + 9 + (c.width - 18) * f];
    if (t.tactil) {
      const cdp = await ctx.newCDPSession(page);
      const punto = (x) => [{ x, y }];
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: punto(de) });
      for (let i = 1; i <= 5; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: punto(de + ((a - de) * i) / 5) });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } else {
      await page.mouse.move(de, y);
      await page.mouse.down();
      await page.mouse.move(a, y, { steps: 5 });
      await page.mouse.up();
    }
    await esperar(250);
  };
  /** ¿Se tapan la barra o la placa con algo de la interfaz? */
  const tapada = (s) => page.evaluate((q) => { const e = document.querySelector(q); const r = e.getBoundingClientRect(); return [[r.left + 4, r.top + 8], [r.right - 4, r.top + 8], [r.left + 4, r.bottom - 8], [r.right - 4, r.bottom - 8]].filter(([x, y]) => !e.contains(document.elementFromPoint(x, y))).length; }, s);

  if (parte === 'recorrido') {
    await abrir('?ejemplo=chasis-escalera');
    const primero = await page.evaluate(() =>
      [...document.querySelectorAll('button, [role=button], [role=tab], input, select, textarea, a[href]')]
        .filter((e) => e.checkVisibility({ visibilityProperty: true }) && e.getBoundingClientRect().width > 0 && !e.closest('[data-pieza], [data-mot], [data-motor], .bl-arbol, .bl-insp-sec, .bl-diag'))
        .map((e) => e.dataset.prueba ?? e.dataset.accion ?? e.textContent.trim())
        .filter((n) => !n.startsWith('≈')),
    );
    afirmar(primero.length <= 12, `primer nivel: ${primero.length}`);
    const planoAntes = await grafo();

    // — V1: transparente, y el toque lo atraviesa —
    await elegir('Bloques');
    await seccion();
    afirmar((await chicos('.bl-ver button')).length === 0, `«Ver»: zonas de 44 px ${await chicos('.bl-ver button')}`);
    await tocar(P('ver-transparente'));
    afirmar((await cuantas('transparente')) === 3 && (await page.getAttribute(P('ver-transparente'), 'aria-pressed')) === 'true', 'V1: los bloques, transparentes');
    await foto('V1');
    const detras = await page.evaluate(() => {
      // Un punto donde lo primero es un bloque y detrás hay otra cosa.
      const e = window.__blocky.escena;
      const capa = e.capaVista;
      const de = (x, y) => e.raycastPiezas(x, y)?.pieza;
      const tipo = (u) => window.__blocky.estado().grafo.piezas.find((p) => p.uid === u)?.tipo;
      for (let y = 120; y < innerHeight - 200; y += 24)
        for (let x = 60; x < innerWidth - 60; x += 24) {
          if (document.elementFromPoint(x, y) !== e.lienzo) continue;
          const con = de(x, y);
          e.capaVista = null;
          const sin = de(x, y);
          e.capaVista = capa;
          if (con && sin && con !== sin && tipo(sin) === 'bloque') return { x, y, con };
        }
      return null;
    });
    if (detras) {
      await (t.tactil ? page.touchscreen.tap(detras.x, detras.y) : page.mouse.click(detras.x, detras.y));
      await esperar(300);
      afirmar((await elegidas()).join() === detras.con, 'V1: tocar a través del bloque elige lo macizo de detrás');
    } else afirmar(false, 'V1: no hay dónde tocar a través de un bloque');

    // — V3: resto transparente —
    await elegir('Motor de cilindros');
    await seccion();
    await tocar(P('ver-resto'));
    afirmar((await cuantas('transparente')) === 8 && (await cuantas('normal')) === 1, 'V3: lo elegido macizo y lo demás transparente');
    await foto('V3');

    // — V2: solo esto —
    await tocar(P('ver-solo'));
    await esperar(500);
    const placa = await el('.bl-faltan').innerText();
    afirmar(/^Solo Motor de cilindros · 8 sin mostrar\s+Mostrar todo$/.test(placa.replace(/\n/g, ' ')), `V2: «${placa.replace(/\s+/g, ' ')}»`);
    afirmar(await page.evaluate(() => !((e) => e.mundo.visible || e.ambiente.grupo.visible)(window.__blocky.escena)), 'V2: sin piso');
    afirmar((await chicos('.bl-faltan button')).length === 0 && (await tapada('.bl-faltan')) === 0, 'V2: la placa se ve entera y su botón mide 44 px');
    await foto('V2');
    await tocar(P('mostrar-todo'));
    afirmar((await cuantas('normal')) === 9 && !(await ve('.bl-faltan')) && (await page.evaluate(() => ((e) => e.mundo.visible || e.ambiente.grupo.visible)(window.__blocky.escena))), '«Mostrar todo»: todo macizo, con su piso y sin placa');

    // — V4: el corte —
    await tocar(P('panel-soltar'));
    await esperar(500);
    const antesDelCorte = await quieto();
    await tocar(P('vistas'));
    afirmar((await page.locator('.bl-vistas .bl-camara-taller__titulo').allInnerTexts()).map((x) => x.toLowerCase()).join(' · ') === 'mirar desde · cómo se ve todo · mirar por dentro · frente del vehículo', 'la hoja «Vistas» trae sus grupos y el frente al final');
    afirmar((await chicos('.bl-vistas button')).length === 0, `la hoja: zonas de 44 px ${await chicos('.bl-vistas button')}`);
    await foto('hoja-vistas');
    await tocar(P('vista-cortar'));
    afirmar(!(await ve('.bl-vistas')) && (await ve('.bl-corte')) && (await page.getAttribute(P('corte-x'), 'aria-pressed')) === 'true', 'V4: «Cortar» cierra la hoja y saca la barra, en X');
    afirmar((await tapas()) >= 1, `V4: ${await tapas()} colores con tapa`);
    afirmar((await chicos('.bl-corte :is(button, input)')).length === 0 && (await tapada('.bl-corte')) === 0, `V4: la barra se ve entera, en zonas de 44 px ${await chicos('.bl-corte :is(button, input)')}`);
    await foto('V4');
    const sitio = () => page.evaluate(() => Number(document.querySelector('.bl-corte-lugar').value));
    const mitad = await lienzo();
    await tocar(P('corte-voltear'));
    afirmar((await lienzo()) !== mitad, '«Voltear el corte» muestra la otra mitad');
    await tocar(P('corte-voltear'));
    await tocar(P('corte-y'));
    await tocar(P('corte-z'));
    await foto('V4-z');
    const centro = await sitio();
    await deslizar(0.8);
    afirmar((await sitio()) > centro, 'deslizar la barra mueve el corte');

    // — V6: corte vacío —
    await tocar(P('corte-x'));
    const lado = await page.evaluate(() => window.__blocky.escena.capaVista.corte.plano.normal.x);
    await deslizar(lado > 0 ? 1 : 0);
    const algo = await page.evaluate(() => { const e = window.__blocky.escena; for (let y = 90; y < innerHeight; y += 40) for (let x = 0; x < innerWidth; x += 40) if (e.raycastPiezas(x, y)) return true; return e.cables.children.some((c) => c.material.clippingPlanes?.length !== 1); });
    afirmar(!algo && (await ve('.bl-corte')), 'V6: en la punta no queda nada y la barra sigue ahí');
    await foto('V6');
    await tocar(P('corte-quitar'));
    await esperar(300);
    afirmar((await quieto()) === antesDelCorte, 'al quitar el corte y mostrar todo, el lienzo queda idéntico');

    // — Cómo se ve todo —
    for (const [id, modo] of [['transparente', 'transparente'], ['solo-lineas', 'lineas'], ['sin-bordes', 'normal']]) {
      await tocar(P('vistas'));
      await tocar(P(`vista-${id}`));
      afirmar((await cuantas(modo)) === 9 && (await lienzo()) !== antesDelCorte, `«${id}» cambia todo`);
      await foto(`todo-${id}`);
    }
    await tocar(P('vistas'));
    await tocar(P('vista-con-bordes'));
    afirmar((await quieto()) === antesDelCorte, '«Con bordes» lo deja como estaba');

    // — Teclado y Esc —
    if (!t.tactil) {
      await elegir('Motor de cilindros');
      await page.evaluate(() => document.activeElement?.blur());
      await tecla('7');
      afirmar((await cuantas('transparente')) === 1, '7: transparente');
      await tecla('7'), await tecla('7');
      afirmar((await cuantas('oculta')) === 1 && /^1 sin mostrar/.test(await el('.bl-faltan').innerText()), '7 tres veces: oculta, y la placa lo dice');
      await tecla('Shift+Digit7');
      afirmar((await cuantas('normal')) === 9, 'Mayús + 7: mostrar todo');
      await tecla('Shift+KeyI');
      await tecla('8');
      const uno = await sitio();
      await tecla('ArrowRight');
      afirmar(Math.abs((await sitio()) - uno - 0.05) < 0.002, '8 corta y las flechas mueven el corte 5 cm');
      await tecla('Shift+Digit8');
      afirmar(await ve('.bl-corte'), 'Mayús + 8 voltea');
      await tecla('Escape');
      afirmar((await elegidas()).length === 0 && (await ve('.bl-corte')), 'Esc: primero lo elegido');
      await tecla('Escape');
      afirmar(!(await ve('.bl-corte')) && (await ve('.bl-faltan')), 'Esc: después el corte');
      await tecla('Escape');
      afirmar(!(await ve('.bl-faltan')) && (await cuantas('normal')) === 9, 'Esc: al final lo aislado');
    }

    // — V7: la prueba —
    await elegir('Bloques');
    await seccion();
    await tocar(P('ver-oculta'));
    await tocar(P('vistas'));
    await tocar(P('vista-cortar'));
    await tocar(P('panel-soltar'));
    const antesDeProbar = JSON.stringify(await modos());
    afirmar((await grafo()) === planoAntes, 'ocultar y cortar no cambian el plano');
    await tocar(P('probar'));
    await page.waitForFunction(() => window.__blocky.estado().modo === 'manejo', null, { timeout: 30000 });
    await esperar(500);
    const enPrueba = await page.evaluate(() => { const e = window.__blocky.escena; return { n: [...e.piezasManejo.values()].filter((p) => p.malla.visible).length, corte: e.renderer.localClippingEnabled, tapa: e.scene.children.some((o) => o.name === 'bl-tapa-corte') }; });
    afirmar(enPrueba.n === 9 && !enPrueba.tapa && !(await ve('.bl-corte')) && !(await ve('.bl-faltan')), `V7: en la prueba se ve entero (${enPrueba.n} piezas) y sin placas`);
    await foto('V7');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => window.__blocky.estado().modo === 'taller', null, { timeout: 10000 });
    await esperar(400);
    afirmar(JSON.stringify(await modos()) === antesDeProbar && (await ve('.bl-corte')), 'V7: al volver, la vista es la de antes');

    // — Una pieza oculta no se quita; una transparente sí, y vuelve con Deshacer —
    await tocar(P('corte-quitar'));
    await tocar(P('mostrar-todo'));
    await elegir('Tanque de combustible');
    await seccion();
    await tocar(P('ver-oculta'));
    await page.evaluate(() => document.activeElement?.blur());
    await tecla('Delete');
    afirmar((await cuantas('oculta')) === 1 && (await modos()).length === 9, 'Supr no quita lo que no se ve');
    await tocar(P('ver-transparente'));
    await page.evaluate(() => document.activeElement?.blur());
    await tecla('Delete');
    afirmar((await modos()).length === 8 && !(await ve('.bl-faltan')), 'quitar una pieza transparente la olvida');
    await tecla('Control+z');
    afirmar((await cuantas('normal')) === 9, 'con Deshacer vuelve maciza');
  }

  // — V5: elegido entero, con un motor por dentro —
  if (parte === 'motor') {
    await abrir('?ejemplo=carro');
    await page.evaluate((g) => window.__blockyF13.cargar(g), CARRO_CON_MOTOR);
    await esperar(900);
    await tocar(P('vistas'));
    await tocar(P('vista-cortar'));
    await verArbol();
    await tocar(fila('Cigüeñal'));
    // De cerca: en el carro entero el motor es de un dedo.
    await tocar(P('encuadrar'));
    await esperar(600);
    const cortado = await lienzo();
    await tocar(P('corte-entero'));
    afirmar((await lienzo()) !== cortado && (await page.getAttribute(P('corte-entero'), 'aria-pressed')) === 'true', 'V5: el cigüeñal sale entero dentro del motor cortado');
    await esperar(300);
    afirmar((await tapada('.bl-corte')) === 0 && (await page.evaluate(() => document.querySelector('.bl-corte').getBoundingClientRect().top > innerHeight * 0.6)), 'V5: la barra del corte no choca con la contextual y sigue abajo');
    await foto('V5');

    // Lo que otros nodos dan de alta en la hoja se abre con un toque, y su barra no tapa la del corte.
    await tocar(P('vistas'));
    await tocar(P('vista-medir'));
    await esperar(1200);
    afirmar((await ve('.bl-medir')) && (await tapada('.bl-corte')) === 0 && (await tapada('.bl-medir')) === 0, '«Medir» se abre desde la hoja, y las dos barras se ven enteras');
    await foto('con-medir');

    // Explotar con el corte puesto: las tapas siguen a las piezas y las dos barras caben.
    await tocar(P('vistas'));
    await tocar(P('vista-explotar'));
    await esperar(2500);
    afirmar((await ve('.bl-explotar')) && (await ve('.bl-corte')) && (await tapada('.bl-corte')) === 0 && (await tapada('.bl-explotar')) === 0, '«Explotar» con el corte puesto: las dos barras se ven enteras');
    await foto('con-explotar');
  }

  // — Lo que cuesta con 108 piezas —
  if (parte === 'costo') {
    await page.setViewportSize({ width: 800, height: 600 });
    await abrir('?ejemplo=carro');
    const costo = await page.evaluate(async () => {
      const b = window.__blocky;
      const g = structuredClone(b.estado().grafo);
      const una = g.piezas;
      g.piezas = Array.from({ length: 9 }, (_, i) => una.map((p) => ({ ...structuredClone(p), uid: `${p.uid}-${i}`, posicion: [p.posicion[0] + (i % 3) * 3, p.posicion[1], p.posicion[2] + Math.floor(i / 3) * 5] }))).flat();
      g.uniones = [];
      g.cables = [];
      window.__blockyF13.cargar(g);
      await new Promise((r) => setTimeout(r, 600));
      const e = b.escena;
      const gl = e.renderer.getContext();
      const punto = new Uint8Array(4);
      const medir = () => {
        e.cuadrosHastaMarcarSombras = 0;
        const ms = [];
        for (let i = 0; i < 7; i++) {
          const t0 = performance.now();
          e.dibujar();
          gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, punto);
          ms.push(performance.now() - t0);
        }
        return { llamadas: e.renderer.info.render.calls, triangulos: e.renderer.info.render.triangles, ms: Math.round(ms.sort((x, y) => x - y)[3] * 10) / 10 };
      };
      const sin = medir();
      b.entrada.pulsarUnaVez('verCortar', 'toque');
      await new Promise((r) => setTimeout(r, 500));
      const lugar = document.querySelector('.bl-corte-lugar');
      const con = medir();
      const t0 = performance.now();
      for (let i = 0; i < 50; i++) (lugar.value = String(Number(lugar.min) + i * 0.05)), lugar.dispatchEvent(new Event('input'));
      return { piezas: g.piezas.length, sin, con, deslizarMs: Math.round(((performance.now() - t0) / 50) * 100) / 100 };
    });
    await foto('108-piezas');
    const mas = costo.con.llamadas - costo.sin.llamadas;
    afirmar(mas <= 21, `con ${costo.piezas} piezas: ${costo.sin.llamadas} llamadas sin corte y ${costo.con.llamadas} con él; ${costo.sin.triangulos} y ${costo.con.triangulos} triángulos; ${costo.sin.ms} y ${costo.con.ms} ms por cuadro (GPU por software); mover la barra, ${costo.deslizarMs} ms`);
  }

  afirmar(errores.length === 0, `sin errores de consola ${errores.slice(0, 3).join(' | ')}`);
  await ctx.close();
  console.log(lineas.join('\n'));
}

/** El carro con el motor chico armado, de las ayudas de Vitest. Sin conjunto: tocar una pieza de un conjunto lo elige completo. */
async function carroConMotor() {
  const { createServer } = await import('vite');
  const s = await createServer({ root: RAIZ, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' });
  const giro = await s.ssrLoadModule('/tests/unit/giro-armado/ayudas.ts');
  const motor = await s.ssrLoadModule('/tests/unit/motor-chico/ayudas.ts');
  const g = giro.carroChico(motor.conVolante(motor.motorAMano()));
  await s.close();
  delete g.anclaBanco;
  return g;
}
let CARRO_CON_MOTOR;

(async () => {
  CARRO_CON_MOTOR = await carroConMotor();
  fs.mkdirSync(CAPTURAS, { recursive: true });
  await new Promise((r) => servidor.listen(0, r));
  const nav = await chromium.launch();
  try {
    const uno = (t, parte) => probar(nav, t, parte).catch((e) => fallas.push(`${t.id}, ${parte}: ${e.stack}`));
    const partes = (process.env.PARTE ?? 'recorrido,motor,costo').split(',');
    if (partes.includes('recorrido')) await Promise.all(TAMANOS.map((t) => uno(t, 'recorrido')));
    if (partes.includes('motor')) await Promise.all(TAMANOS.map((t) => uno(t, 'motor')));
    // A solas: si no, los tiempos son de los otros.
    if (partes.includes('costo')) await uno(TAMANOS[0], 'costo');
  } finally {
    await nav.close();
    servidor.close();
  }
  console.log(fallas.length ? `\n${fallas.length} fallas:\n${fallas.join('\n')}` : '\nTodo bien.');
  process.exit(fallas.length ? 1 : 0);
})();
