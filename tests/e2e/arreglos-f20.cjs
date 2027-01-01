// BL-T20-ARREGLOS (revisión en vivo de F20, H1 a H4 y los chicos H10, H12, H13 y H17): sobre un carro con un motor que es un conjunto, una pieza de dentro se elige sola desde el árbol, se deja sola,
// se ve entera en el corte, se pinta y se deshace; nada la mueve ni la borra suelta; ningún botón queda tapado por la placa de lo que falta; en la mesa «Mostrar todo» encuadra la mesa; y Ctrl + A
// deja fuera lo oculto.
// Tamaños: 1024 × 1366 y 1366 × 1024 (iPad Air 13") con el dedo; 1280 × 800 con ratón y, aparte, solo con teclado. Corren a la vez. Capturas en tests/capturas/arreglos-f20/ (o en CAPTURAS).
// Uso: npx vite build && node tests/e2e/arreglos-f20.cjs   (no corre en el CI). SOLO=raton | teclado | vertical | horizontal deja uno; DIST=<carpeta> prueba otra construcción.
const { chromium } = require('playwright');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..');
const DIST = path.resolve(process.env.DIST ?? path.join(RAIZ, 'dist'));
const CAPTURAS = process.env.CAPTURAS ?? path.join(RAIZ, 'tests', 'capturas', 'arreglos-f20');
const CARRO = JSON.parse(fs.readFileSync(path.join(RAIZ, 'tests', 'unit', 'arreglos-f20', 'carro-motor-conjunto.json'), 'utf8'));
const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.json': 'application/json', '.woff2': 'font/woff2', '.png': 'image/png' };
const TAMANOS = [
  { id: 'raton-1280x800', w: 1280, h: 800, tactil: false },
  { id: 'teclado-1280x800', w: 1280, h: 800, tactil: false, teclado: true },
  { id: 'vertical-1024x1366', w: 1024, h: 1366, tactil: true },
  { id: 'horizontal-1366x1024', w: 1366, h: 1024, tactil: true },
].filter((t) => !process.env.SOLO || t.id.startsWith(process.env.SOLO));
const DEL_MOTOR = CARRO.piezas.filter((p) => p.conjunto).map((p) => p.uid);
const PISTON = 'ap1';
const FILA = 'Pistón de motor';
const fallas = [];
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

const servidor = http.createServer((q, r) => {
  const ruta = decodeURIComponent(q.url.split('?')[0]);
  const f = path.join(DIST, ruta === '/' ? 'index.html' : ruta);
  if (!f.startsWith(DIST) || !fs.existsSync(f)) return r.writeHead(404).end();
  r.writeHead(200, { 'content-type': TIPOS[path.extname(f)] ?? 'application/octet-stream' }).end(fs.readFileSync(f));
});

async function probar(nav, t) {
  const lineas = [`\n— ${t.id} (${t.tactil ? 'dedo' : t.teclado ? 'solo teclado' : 'ratón'}) —`];
  const afirmar = (ok, que) => {
    if (!ok) fallas.push(`${t.id}: ${que}`);
    lineas.push(`  ${ok ? '✓' : '✗'} ${que}`);
  };
  const errores = [];
  const ctx = await nav.newContext({ viewport: { width: t.w, height: t.h }, hasTouch: t.tactil, isMobile: t.tactil, serviceWorkers: 'block', deviceScaleFactor: Number(process.env.ESCALA ?? 1) });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errores.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errores.push(m.text()));
  await page.addInitScript(() => localStorage.setItem('blocky.calidad', 'baja'));
  await page.goto(`http://127.0.0.1:${servidor.address().port}/?ejemplo=carro`);
  await page.waitForFunction(() => !!window.__blocky?.f10, null, { timeout: 60000 });
  await esperar(900);
  const el = (s) => page.locator(`${s} >> visible=true`).first();
  const ve = (s) => el(s).isVisible();
  const P = (n) => `[data-prueba="${n}"]`;
  let pasos = 0;
  /** Un toque en el centro de lo que se ve, como lo da un dedo: si otra cosa lo tapa, le llega a esa otra. false si no está. */
  const tocar = async (s) => {
    const l = el(s);
    if (!(await l.isVisible())) return false;
    pasos++;
    await l.scrollIntoViewIfNeeded().catch(() => {});
    const b = await l.boundingBox();
    if (!b) return false;
    const [x, y] = [b.x + b.width / 2, b.y + b.height / 2];
    if (t.tactil) await page.touchscreen.tap(x, y);
    else await page.mouse.click(x, y);
    await esperar(280);
    return true;
  };
  const tecla = async (k) => (pasos++, await page.keyboard.press(k), await esperar(220));
  const foto = (n) => page.screenshot({ path: path.join(CAPTURAS, `${t.id}-${n}.png`) });
  const fila = (n) => `.bl-arbol-fila:has(.bl-arbol-nombre:text-is("${n}"))`;
  const filasElegidas = () => page.evaluate(() => [...document.querySelectorAll('.bl-arbol-fila[aria-selected="true"] .bl-arbol-nombre')].map((e) => e.textContent));
  const quien = () => page.evaluate(() => document.querySelector('.bl-insp-quien')?.innerText.replace(/\s+/g, ' ').trim());
  const botones = () => page.evaluate(() => [...document.querySelectorAll('.bl-ctx [data-accion], .bl-mas [data-accion]')].filter((b) => b.checkVisibility()).map((b) => b.dataset.accion));
  const barraDice = () => page.evaluate(() => [...document.querySelectorAll('.bl-ctx-nom')].filter((e) => e.checkVisibility()).map((e) => e.innerText.replace(/\s+/g, ' ').trim()).join());
  const aLaVista = () => page.evaluate(() => { const e = window.__blocky.escena; return [...e.mallas.keys()].filter((u) => (e.capaVista?.modoDe(u) ?? 'normal') !== 'oculta'); });
  const enteras = () => page.evaluate(() => { const e = window.__blocky.escena; return [...e.mallas.keys()].filter((u) => e.capaVista?.corte?.entera(u)); });
  const grafo = () => page.evaluate(() => window.__blocky.estado().grafo);
  const plano = async () => JSON.stringify(await grafo());
  const placa = () => page.evaluate(() => { const e = document.querySelector('.bl-faltan'); return e?.checkVisibility() ? e.innerText.replace(/\s+/g, ' ').trim() : ''; });
  const conGizmo = () => page.evaluate(() => !!window.__blocky.escena.gizmoDibujado);
  const sinFoco = () => page.evaluate(() => document.activeElement?.blur());
  const poner = async () => {
    await page.evaluate((g) => window.__blocky.f10.abrirGrafo(g), CARRO);
    await esperar(700);
    if (!(await ve('.bl-izq-arbol'))) await tocar('[data-izq="arbol"]');
    if (await ve(P('arbol-borrar'))) await tocar(P('arbol-borrar'));
    if (!(await ve(fila('Motor')))) throw new Error('el carro con el motor no se abrió');
  };
  const abrirPanel = async () => (await page.evaluate(() => document.querySelector('.bl-insp').classList.contains('bl-stats--plegado'))) && (await tocar(`${P('panel-stats')} .bl-stats__titulo`));
  const verArbol = async () => (await ve('.bl-izq-arbol')) || (await tocar('[data-izq="arbol"]'));
  const abrirMotor = async () => (await verArbol(), (await ve(fila(FILA))) || (await tocar(`${fila('Motor')} [data-abre]`)));
  const soltar = async () => {
    await sinFoco();
    for (let i = 0; i < 4 && (await filasElegidas()).length + (await botones()).length; i++) await page.keyboard.press('Escape'), await esperar(150);
  };
  /** Los botones a la vista de esas cajas que un toque en el centro o cerca de sus puntas no alcanza. */
  const tapados = () => page.evaluate(() => [...document.querySelectorAll('.bl-ctx-ver button, .bl-ctx button, .bl-vistas button, .bl-camara-taller button, .bl-corte button, .bl-corte input, .bl-faltan button')].filter((b) => b.checkVisibility({ visibilityProperty: true }) && !b.disabled).flatMap((b) => {
    const r = b.getBoundingClientRect();
    // Lo que se sale de una hoja que se desliza no está tapado.
    const hoja = b.closest('.bl-vistas')?.getBoundingClientRect();
    if (hoja && (r.bottom > hoja.bottom || r.top < hoja.top)) return [];
    const mal = [[0.5, 0.5], [0.15, 0.2], [0.85, 0.2], [0.15, 0.8], [0.85, 0.8]].map(([a, c]) => document.elementFromPoint(r.left + r.width * a, r.top + r.height * c)).find((e) => !e || !b.contains(e));
    return mal === undefined ? [] : [`${b.dataset.prueba ?? b.className}←${mal ? mal.closest('[data-prueba]')?.dataset.prueba ?? mal.className : 'fuera'}`];
  }));

  if (t.teclado) return void (await conTeclado());

  // — H1: encontrar y dejar solo el pistón —
  await poner();
  const antes = await plano();
  pasos = 0;
  await tocar(`${fila('Motor')} [data-abre]`);
  await tocar(fila(FILA));
  afirmar((await filasElegidas()).join() === FILA, `H1: tocar «Pistón» elige solo esa fila («${await filasElegidas()}»)`);
  await foto('H1-elegido');
  afirmar(/^mesa,ver$/.test((await botones()).join()), `H1: la barra ofrece «Abrir en la mesa» y «Ver» (${await botones()})`);
  afirmar(/Es parte de Motor/.test(await barraDice()), `H1: la barra dice «Es parte de Motor» («${await barraDice()}»)`);
  afirmar(!(await conGizmo()), 'H1: sin gizmo');
  await tocar(P('ctx-ver'));
  await tocar(`.bl-ctx-ver ${P('ver-solo')}`);
  await esperar(500);
  afirmar((await aLaVista()).join() === PISTON && pasos <= 4, `H1: el pistón queda solo en ${pasos} pasos (a la vista: ${await aLaVista()})`);
  await foto('H1-solo');
  afirmar((await plano()) === antes, 'H1: elegirlo y dejarlo solo no cambia el plano');
  await tocar(P('mostrar-todo'));

  // — H1: verlo entero en el corte —
  await tocar(P('vistas'));
  await tocar(P('vista-cortar'));
  await esperar(400);
  await tocar(P('corte-entero'));
  await esperar(400);
  afirmar((await enteras()).join() === PISTON, `H1: «Elegido entero» deja entero solo el pistón (${await enteras()})`);
  await foto('H1-corte-entero');
  await tocar(P('corte-quitar'));

  // — H1 y H12: pintarlo, deshacer y volver al color de fábrica —
  const coloridas = async () => (await grafo()).piezas.filter((p) => p.color).map((p) => p.uid).join();
  await abrirPanel();
  await tocar(`.bl-insp ${P('color-rojo')}`);
  afirmar((await coloridas()) === PISTON, `H1: pintar solo pinta el pistón (${await coloridas()})`);
  await foto('H1-pintado');
  await tocar(P('deshacer'));
  afirmar((await plano()) === antes, 'H1: un Deshacer lo deja como estaba');
  await tocar(`.bl-insp ${P('color-rojo')}`);
  afirmar(await tocar(`.bl-insp ${P('color-fabrica')}`), 'H12: hay «Color de fábrica» junto a los colores');
  afirmar((await plano()) === antes, 'H12: quita el color que se le puso');
  await foto('H12-color-de-fabrica');
  await tocar(P('deshacer'));
  afirmar((await coloridas()) === PISTON, 'H12: es un paso de Deshacer');
  await tocar(P('deshacer'));

  // — H1: el conjunto se sigue eligiendo entero por su fila y en la escena —
  await verArbol();
  await tocar(fila('Motor'));
  afirmar((await filasElegidas())[0] === 'Motor' && (await botones()).includes('quitar'), 'H1: tocar «Motor» elige el conjunto entero, con su barra de siempre');
  await soltar();
  const donde = await page.evaluate((suyas) => {
    const e = window.__blocky.escena;
    for (let y = 100; y < innerHeight - 60; y += 6) for (let x = 60; x < innerWidth - 60; x += 6) if (document.elementFromPoint(x, y) === e.lienzo && suyas.includes(e.raycastPiezas(x + 1, y + 1)?.pieza)) return { x: x + 1, y: y + 1 };
    return null;
  }, DEL_MOTOR);
  if (donde) {
    await (t.tactil ? page.touchscreen.tap(donde.x, donde.y) : page.mouse.click(donde.x, donde.y));
    await esperar(400);
    afirmar((await filasElegidas())[0] === 'Motor', `H1: tocar una pieza del motor en la escena elige el motor («${await filasElegidas()}»)`);
  } else afirmar(false, 'H1: no se encontró el motor en la escena');

  // — H13: el conjunto cambia de nombre desde la cabecera del panel —
  await abrirPanel();
  const nombra = await page.evaluate(() => !!document.querySelector('.bl-insp-nombre button'));
  afirmar(nombra, `H13: el nombre del conjunto se toca en la cabecera («${await quien()}»)`);
  if (nombra) {
    await tocar('.bl-insp-nombre button');
    await page.keyboard.type('Motor de prueba');
    await foto('H13-nombre');
    await page.keyboard.press('Enter');
    await esperar(250);
    afirmar((await grafo()).conjuntos[0].nombre === 'Motor de prueba', 'H13: guarda el nombre');
    await tocar(P('deshacer'));
    afirmar((await grafo()).conjuntos[0].nombre === 'Motor', 'H13: es un paso de Deshacer');
  }
  await soltar();

  // — H2 y H10: ninguna combinación de Ver, Vistas, corte y placa tapa un botón —
  for (const que of ['Motor', 'Bloques', 'Tanque de combustible']) {
    await poner();
    await tocar(fila(que));
    await tocar(P('ctx-ver'));
    await tocar(`.bl-ctx-ver ${P('ver-solo')}`);
    await esperar(400);
    const mal = async (cuando) => {
      const m = await tapados();
      afirmar(m.length === 0, `H2: «${que}», ${cuando}: nada tapado ${m}`);
    };
    await mal('Ver y placa');
    await tocar(P('vistas'));
    await mal('Vistas y placa');
    if (que === 'Motor') afirmar(!((await ve('.bl-ctx-ver')) && (await ve('.bl-vistas'))), 'H10: «Vistas» cierra «Ver»');
    await tocar(P('vista-cortar'));
    await esperar(500);
    await mal('corte y placa');
    if (!(await ve('.bl-ctx-ver'))) await tocar(P('ctx-ver'));
    await esperar(300);
    await mal('Ver, corte y placa');
    await foto(`H2-${que.split(' ')[0].toLowerCase()}`);
    await tocar(P('vistas'));
    await mal('Vistas, corte y placa');
    await tocar(P('vistas'));
    await tocar(P('mostrar-todo'));
    if (!(await ve('.bl-ctx-ver'))) await tocar(P('ctx-ver'));
    await esperar(300);
    await mal('Ver y corte');
    await tocar(P('corte-quitar'));
    await soltar();
  }

  // — H3: en la mesa, «Mostrar todo» encuadra la mesa y la placa cuenta lo de la mesa —
  await poner();
  await tocar(fila('Motor'));
  await tocar('.bl-ctx [data-accion="mesa"]');
  await esperar(1200);
  const alto = () => page.evaluate((u) => {
    const e = window.__blocky.escena;
    const m = e.mallas.get(u);
    m.geometry.computeBoundingBox();
    const { min, max } = m.geometry.boundingBox;
    const ys = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => min.clone().set(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z).applyMatrix4(m.matrixWorld).project(e.camaraActual).y);
    return Math.round(((Math.max(...ys) - Math.min(...ys)) / 2) * innerHeight);
  }, 'am1');
  const alEntrar = await alto();
  await abrirPanel();
  await verArbol();
  await page.evaluate(() => 0);
  const enMesa = await page.evaluate(() => {
    const e = window.__blocky.escena;
    for (let y = 100; y < innerHeight - 60; y += 5) for (let x = 60; x < innerWidth - 60; x += 5) if (document.elementFromPoint(x, y) === e.lienzo && e.raycastPiezas(x + 1, y + 1)?.pieza === 'ac1') return { x: x + 1, y: y + 1 };
    return null;
  });
  if (enMesa) await (t.tactil ? page.touchscreen.tap(enMesa.x, enMesa.y) : page.mouse.click(enMesa.x, enMesa.y));
  else await abrirMotor(), await tocar(fila('Cigüeñal de motor'));
  await esperar(400);
  await tocar(P('ctx-ver'));
  await tocar(`.bl-ctx-ver ${P('ver-solo')}`);
  await esperar(900);
  const dice = await placa();
  afirmar(dice.includes(`${DEL_MOTOR.length - 1} `) && !dice.includes(`${CARRO.piezas.length - 1} `), `H3: la placa cuenta lo de la mesa («${dice}»)`);
  await foto('H3-solo-en-la-mesa');
  await tocar(P('mostrar-todo'));
  await esperar(900);
  const luego = await alto();
  afirmar(luego > alEntrar * 0.7, `H3: «Mostrar todo» vuelve a encuadrar la mesa (el motor medía ${alEntrar} px y mide ${luego})`);
  await foto('H3-mostrar-todo');
  await soltar();
  await page.keyboard.press('Escape');
  await esperar(500);

  // — H17: con todo lo elegido oculto no hay gizmo —
  await poner();
  await tocar(fila('Tanque de combustible'));
  const habia = await conGizmo();
  await tocar(`${fila('Tanque de combustible')} [data-ojo]`);
  await esperar(300);
  afirmar(habia && !(await conGizmo()), 'H17: ocultar lo elegido quita el gizmo');
  await foto('H17-oculto');
  await terminar();

  async function terminar() {
    afirmar(errores.length === 0, `sin errores de consola ${errores.slice(0, 3).join(' | ')}`);
    await ctx.close();
    console.log(lineas.join('\n'));
  }

  // ——— Solo con el teclado ———
  async function conTeclado() {
    await poner();
    const antes = await plano();
    if (await ve('.bl-izq-arbol')) await tecla('Digit9');
    await sinFoco();
    // Al árbol, buscar, elegir y dejar solo.
    pasos = 0;
    await tecla('Digit9');
    await tecla('ArrowUp');
    pasos--;
    await page.keyboard.type('piston');
    await tecla('Enter');
    pasos++;
    afirmar((await filasElegidas()).join() === FILA, `H1: buscar «piston» e Intro elige solo esa fila («${await filasElegidas()}»)`);
    await foto('H1-elegido');
    await tecla('Shift+KeyI');
    await esperar(500);
    afirmar((await aLaVista()).join() === PISTON && pasos <= 4, `H1: el pistón queda solo en ${pasos} pasos: 9, buscar, Intro y Mayús + I (a la vista: ${await aLaVista()})`);
    await foto('H1-solo');
    await tecla('Shift+Digit7');
    await sinFoco();
    await tecla('Digit8');
    await tocarTecla(P('corte-entero'));
    await esperar(400);
    afirmar((await enteras()).join() === PISTON, `H1: «Elegido entero» deja entero solo el pistón (${await enteras()})`);
    await foto('H1-corte-entero');
    await sinFoco();
    await tecla('Digit8');
    await tocarTecla(`.bl-insp ${P('color-rojo')}`);
    const coloridas = (await grafo()).piezas.filter((p) => p.color).map((p) => p.uid).join();
    afirmar(coloridas === PISTON, `H1: pintar solo pinta el pistón (${coloridas})`);
    await foto('H1-pintado');
    await sinFoco();
    await tecla('Control+z');
    afirmar((await plano()) === antes, 'H1: un Deshacer lo deja como estaba');
    // Nada lo mueve, lo copia ni lo borra suelto.
    for (const k of ['Delete', 'Backspace', 'ArrowUp', 'ArrowLeft', 'KeyR', 'Shift+KeyR', 'KeyX', 'Alt+ArrowUp', 'Control+d', 'Control+Shift+d', 'Shift+KeyU', 'Control+c', 'Control+v', 'KeyE', 'KeyM', 'Shift+KeyX', 'Tab']) {
      await verPiston();
      await tecla(k);
      const igual = (await plano()) === antes;
      // M enciende el espejo: se apaga igual.
      if (k === 'KeyM') await tecla(k);
      afirmar(igual, `H1: con el pistón elegido, ${k} no cambia el plano`);
      if (!igual) await poner();
      await soltar();
    }
    // H13 con F2.
    await page.evaluate(() => 0);
    await buscar('motor');
    const elegido = await filasElegidas();
    if (elegido[0] !== 'Motor') await soltar(), await tocar(fila('Motor'));
    await sinFoco();
    await tecla('F2');
    afirmar(await ve(P('panel-renombrar')), 'H13: F2 renombra el conjunto');
    if (await ve(P('panel-renombrar'))) {
      await page.keyboard.type('Motor nuevo');
      await tecla('Enter');
      afirmar((await grafo()).conjuntos[0].nombre === 'Motor nuevo', 'H13: guarda el nombre');
    }
    // H4: Ctrl + A con cuatro ocultas, y Supr.
    await poner();
    await soltar();
    await tocar(`${fila('Ruedas')} [data-ojo]`);
    afirmar((await aLaVista()).length === CARRO.piezas.length - 4, 'H4: las cuatro ruedas quedan ocultas');
    await sinFoco();
    await tecla('Control+a');
    await foto('H4-ctrl-a');
    await tecla('Delete');
    const quedan = (await grafo()).piezas.map((p) => p.tipo);
    afirmar(quedan.length === 4 && quedan.every((x) => x === 'rueda'), `H4: Ctrl + A y Supr con las ruedas ocultas: quedan ${quedan.length} (${[...new Set(quedan)]})`);
    await foto('H4-tras-supr');
    await tecla('Control+z');
    await soltar();
    // Y lo oculto que estaba elegido no se borra.
    await tocar(fila('Ruedas'));
    await sinFoco();
    await tecla('Delete');
    afirmar((await grafo()).piezas.length === CARRO.piezas.length, `H4: Supr no borra lo elegido que no se ve (${(await grafo()).piezas.length} de ${CARRO.piezas.length})`);
    await terminar();

    async function buscar(texto) {
      if (!(await ve('.bl-izq-arbol'))) await tecla('Digit9');
      await page.locator('.bl-arbol-campo').fill('');
      await page.locator('.bl-arbol-campo').fill(texto);
      await page.keyboard.press('Enter');
      await esperar(200);
    }
    async function verPiston() {
      await buscar('piston');
      await sinFoco();
    }
    /** Llega con Tab a un botón y lo pulsa. */
    async function tocarTecla(s) {
      for (let i = 0; i < 90; i++) {
        if (await page.evaluate((q) => !!document.activeElement?.matches(q), s)) return void (await tecla('Enter'));
        await page.keyboard.press('Tab');
      }
      afirmar(false, `con Tab se llega a ${s}`);
    }
  }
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
  if (!TAMANOS.length) fallas.push(`SOLO=${process.env.SOLO} no es ningún tamaño`);
  console.log(fallas.length ? `\n${fallas.length} fallas:\n${fallas.join('\n')}` : '\nTodo bien.');
  process.exit(fallas.length ? 1 : 0);
})();
