// F19 (BL-T19-CAJA, `CajaArmada.md`, D-177): la caja de cambios que se arma en la mesa, de punta a punta, con ratón, con el dedo y con teclado.
// - tarea: la tarea X, del taller vacío a la caja del kit en 1.ª, contando pasos (15; tope 16) y, con «Completar la etapa», la Z (tope 7).
// - estados: J1 a J10: collarín, fijo y suelto, reconocida, casi una caja con su arreglo, en el carro, la hoja y el kit con una sola silueta rellena.
// - carro: la caja armada mueve el carro en 1.ª y en 2.ª, y no tiene reversa.
// Uso: node tests/e2e/caja-f19.cjs   (levanta Vite en modo dev; no corre en el CI). SOLO=laptop deja un tamaño, PARTE=tarea, estados o carro una parte, PUERTO=<n> permite correrlos a la vez,
// OSCURO=1 en oscuro y CAPTURAS=<carpeta>.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..');
const CAPTURAS = process.env.CAPTURAS ?? path.join(RAIZ, 'tests', 'capturas', 'caja-f19');
const PUERTO = Number(process.env.PUERTO ?? 4319);
const TAMANOS = [
  { id: 'laptop-1280x800', w: 1280, h: 800, tactil: false },
  { id: 'ipad-1024x1366', w: 1024, h: 1366, tactil: true },
  { id: 'ipad-1366x1024', w: 1366, h: 1024, tactil: true },
].filter((t) => !process.env.SOLO || t.id.includes(process.env.SOLO));
const PARTE = process.env.PARTE ?? '';
const TOPE = { tareaX: 16, tareaZ: 7 };
const fallas = [];
const cifras = [];

async function probar(nav, t) {
  console.log(`\n— ${t.id} (${t.tactil ? 'toque' : 'ratón'} y teclado) —`);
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
  const esperar = (ms) => page.waitForTimeout(ms);
  const grafo = () => page.evaluate(() => window.__blocky.estado().grafo);
  const kit = () => page.evaluate(() => window.__blockyKit.estado());
  const hasta = (s, ms = 6000) => page.waitForFunction((x) => [...document.querySelectorAll(x)].some((e) => e.checkVisibility()), s, { timeout: ms }).then(() => true, () => false);
  const leer = (s) => page.evaluate((x) => [...document.querySelectorAll(x)].find((e) => e.checkVisibility())?.innerText.replace(/\s+/g, ' ').trim() ?? '', s);
  const foto = (n) => page.screenshot({ path: path.join(CAPTURAS, `${t.id}-${n}.png`) });
  const tecla = async (k) => {
    await page.keyboard.press(k);
    await esperar(150);
  };
  const tocar = async (s) => {
    const l = page.locator(`${s} >> visible=true`).first();
    if (t.tactil) await l.tap({ timeout: 6000 });
    else await l.click({ timeout: 6000 });
    await esperar(150);
  };
  const enPunto = async ({ x, y }) => {
    if (t.tactil) await page.touchscreen.tap(x, y);
    else await page.mouse.click(x, y);
    await esperar(200);
  };
  /** Un punto de la pantalla donde se toca esa pieza y no la que tenga delante. */
  const dondeSeToca = (uid) =>
    page.evaluate((u) => {
      const e = window.__blocky.escena;
      const c = window.__blocky.enPantalla(u);
      for (let r = 0; r <= 90; r += 3) for (let a = 0; a < 360; a += 20) {
        const [x, y] = [c.x + r * Math.cos((a * Math.PI) / 180), c.y + r * Math.sin((a * Math.PI) / 180)];
        if (document.elementFromPoint(x, y) === e.lienzo && [[0, 0], [2, 0], [-2, 0], [0, 2], [0, -2]].every(([i, j]) => e.raycastPiezas(x + i, y + j)?.pieza === u)) return { x, y };
      }
      return null;
    }, uid);
  const tocarPieza = async (uid) => {
    const p = await dondeSeToca(uid);
    if (!p) return false;
    await enPunto(p);
    return page.evaluate((u) => window.__blocky.estado().seleccion.seleccion.pieza === u, uid);
  };
  const arrastrar = async (a, b) => {
    const pasos = Array.from({ length: 8 }, (_, i) => ({ x: a.x + ((b.x - a.x) * (i + 1)) / 8, y: a.y + ((b.y - a.y) * (i + 1)) / 8 }));
    if (t.tactil) {
      const mandar = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [p] : [] });
      await mandar('touchStart', a);
      for (const p of pasos) {
        await mandar('touchMove', p);
        await esperar(20);
      }
      await foto('J2-arrastrando');
      await mandar('touchEnd');
    } else {
      await page.mouse.move(a.x, a.y);
      await page.mouse.down();
      for (const p of pasos) await page.mouse.move(p.x, p.y);
      await esperar(40);
      await foto('J2-arrastrando');
      await page.mouse.up();
    }
    await esperar(200);
  };
  const cargar = async (consulta = '') => {
    // Sin el vehículo que dejó guardado la pasada anterior.
    await page.goto(`http://127.0.0.1:${PUERTO}/favicon.svg`);
    await page.evaluate(async () => {
      localStorage.clear();
      for (const { name } of await indexedDB.databases()) indexedDB.deleteDatabase(name);
    });
    await page.goto(`http://127.0.0.1:${PUERTO}/${consulta}`);
    await page.waitForFunction(() => !!window.__blockyKit && !!window.__blocky?.autoguardado, null, { timeout: 90000 });
    await esperar(500);
  };
  const abrirHoja = async (teclado) => {
    if (teclado) {
      await tecla('Shift+KeyK');
      return 1;
    }
    await tocar('[data-prueba="mas"], .bl-pp-mas > button');
    await tocar('[data-prueba="abrir-ejemplos"]');
    return 2;
  };
  const puesta = (m) => hasta(`.bl-caja[data-puesta="${m}"]`);
  /** Llega con Tab a uno de los mandos de la barra. */
  const conTab = async (s) => {
    // Con el foco en la escena, Tab recorre las asas: se entra a los botones desde la barra de arriba.
    await page.focus('[data-accion="probar"]');
    for (let i = 0; i < 90; i++) {
      if (await page.evaluate((x) => !!document.activeElement?.matches(x), s)) return true;
      await page.keyboard.press('Tab');
    }
    return false;
  };

  // — Tarea X: el kit entero, contando pasos —
  const tarea = async (modo, completar) => {
    await cargar();
    const teclado = modo === 'teclado';
    let pasos = await abrirHoja(teclado);
    if (!completar) {
      const orden = await page.evaluate(() => [...document.querySelectorAll('.bl-kits-caja')].map((e) => `${e.dataset.kit ?? ''}|${e.textContent}`));
      afirmar(/^caja\|/.test(orden[1] ?? '') && /11 piezas · 2 etapas/.test(orden[1]), 'J9: «Mi primera caja · 11 piezas · 2 etapas», segunda en la hoja');
      await foto(`J9-${modo}`);
    }
    if (teclado) {
      // El foco empieza en el primer kit.
      await page.keyboard.press('ArrowDown');
      pasos++;
      if (!(await page.evaluate(() => document.activeElement?.dataset.kitArmar === 'kit-caja'))) await conTab('[data-kit-armar="kit-caja"]');
      await tecla('Enter');
    } else await tocar('[data-prueba="armar-kit-caja"]');
    pasos++;
    // Nadie toca antes de que la vista termine de acercarse (280 ms).
    await esperar(500);
    afirmar((await hasta('.bl-kit[data-kit=caja]')) && (await leer('.bl-kit .bl-guia-cuenta')) === '0 de 11', 'J10: el kit abre en la mesa, «0 de 11»');
    for (let e = await kit(); e && !e.listo && pasos < 25; e = await kit()) {
      if (!completar && (e.hechas === 4 || e.hechas === 7)) await foto(`J10-${modo}-${e.hechas}-de-11`);
      if (completar) await (teclado ? tecla('Shift+KeyQ') : tocar('[data-kit-boton="completar"]'));
      else if (teclado) await tecla('KeyQ');
      else await enPunto(await page.evaluate((u) => window.__blockyKit.silueta(u), e.sigue));
      pasos++;
    }
    afirmar((await leer('.bl-kit .bl-guia-cuenta')) === '11 de 11' && /Es una caja de cambios 2 marchas: 2 : 1 y 1 : 1/.test(await leer('.bl-kit-ahora')), `al terminar: «${await leer('.bl-kit-ahora')}»`);
    if (!completar) await foto(`J10-${modo}-listo`);
    await (teclado ? tecla('Period') : tocar('[data-kit-boton="marcha"]'));
    pasos++;
    const ok = (await puesta('1')) && (await kit()).listo;
    const tope = completar ? TOPE.tareaZ : TOPE.tareaX;
    afirmar(ok && pasos <= tope, `tarea ${completar ? 'Z' : 'X'} (${modo}): caja armada y en 1.ª en ${pasos} pasos (tope ${tope})`);
    cifras.push(`${t.id}: tarea ${completar ? 'Z' : 'X'} con ${modo}, ${pasos} pasos`);
  };
  const mando = t.tactil ? 'dedo' : 'raton';
  if (PARTE === '' || PARTE === 'tarea') {
    await tarea(mando, false);
    await tarea('teclado', false);
    await tarea(mando, true);
  }

  if (PARTE === '' || PARTE === 'estados') {
    await cargar();
    await abrirHoja(false);
    await tocar('[data-prueba="abrir-kit-caja"]');
    await esperar(400);
    // Se abre armada, en el taller: a la mesa con una de sus piezas elegida.
    await tocarPieza('n2');
    await tecla('KeyK');
    await esperar(600);
    afirmar(await hasta('.bl-caja[data-lista]'), `J5: reconocida: «${await leer('.bl-caja h2')}»`);
    const panel = await leer('.bl-caja');
    afirmar(/2 : 1 · más fuerza/.test(panel) && /1 : 1 · más velocidad/.test(panel) && /no tiene reversa/.test(panel) && /3.?881 N·m/.test(panel) && /kg/.test(panel), 'con sus marchas, que no tiene reversa, lo que aguanta y su masa');
    await foto('J5');
    // Desde arriba el collarín queda a la vista.
    await page.evaluate(() => {
      const e = window.__blocky.escena;
      const c = e.orbita.target;
      e.orbita.object.position.set(c.x + 0.45, c.y + 0.75, c.z + 0.12);
      e.orbita.update();
    });
    await esperar(300);

    afirmar(await tocarPieza('o1'), 'el collarín se toca');
    afirmar((await puesta('N')) && /neutro, no pasa fuerza/.test(await leer('.bl-ctx-nom')) && (await hasta('[data-collarin="N"][aria-checked="true"]')), `J1: en neutro: «${await leer('.bl-ctx-nom')}»`);
    await foto('J1');
    const z = async () => (await grafo()).piezas.find((p) => p.uid === 'o1').posicion[2];
    const z0 = await z();
    await tocar('[data-collarin="1"]');
    afirmar((await puesta('1')) && Math.abs(Math.abs((await z()) - z0) - 0.025) < 1e-6 && (await hasta('.bl-caja-marcha[data-marcha="1"][data-ahora]')), 'J2: 1.ª: el collarín se corrió 25 mm y su fila está marcada');
    await foto('J2');
    await tocar('[data-collarin="2"]');
    afirmar((await puesta('2')) && Math.abs(Math.abs((await z()) - z0) - 0.025) < 1e-6, 'y 2.ª, al otro lado');
    await tocar('[data-accion="deshacer"]');
    afirmar(await puesta('1'), 'un solo Deshacer vuelve a 1.ª');
    await tecla('Escape');
    await tecla('Period');
    afirmar(await puesta('2'), 'con «.» pasa a la siguiente');
    await tocar('.bl-caja [data-caja="marcha"]');
    afirmar(await puesta('N'), 'y con el botón, a neutro');
    // Con teclado, por la barra.
    await tocarPieza('o1');
    if (await conTab('.bl-eje__opcion')) await tecla('ArrowLeft');
    afirmar(await puesta('1'), 'con Tab hasta la barra y la flecha, 1.ª');
    await tecla('ArrowRight');
    afirmar((await puesta('N')) && (await z()) === z0, 'y de vuelta a neutro, sin mover la pieza de otra forma');
    await tecla('Escape');
    // Arrastrarlo por su eje.
    const desde = await dondeSeToca('o1');
    const cam = () => page.evaluate(() => window.__blocky.escena.orbita.object.position.toArray().map((x) => Math.round(x * 1e4)).join());
    const [c0, a, b] = [await cam(), await page.evaluate(() => window.__blocky.enPantalla('n4')), await page.evaluate(() => window.__blocky.enPantalla('o1'))];
    if (desde) await arrastrar(desde, { x: desde.x + (a.x - b.x) * 0.45, y: desde.y + (a.y - b.y) * 0.45 });
    afirmar(!!desde && (await puesta('2')) && (await cam()) === c0, 'arrastrarlo hacia el de 24 lo deja en 2.ª, y la cámara no se mueve');
    await tocar('[data-accion="deshacer"]');

    // — Fijo y suelto —
    afirmar(await tocarPieza('n1'), 'el engranaje de 16 se toca');
    afirmar((await hasta('[data-union-eje=fijo][aria-checked="true"]')) && /gira con el eje de entrada/.test(await leer('.bl-ctx-nom')), `J3: fijo al eje: «${await leer('.bl-ctx-nom')}»`);
    await foto('J3');
    await tecla('Escape');
    afirmar(await tocarPieza('n4'), 'el engranaje de 24 suelto se toca');
    afirmar((await hasta('[data-union-eje=suelto][aria-checked="true"]')) && /hasta que el collarín lo agarra/.test(await leer('.bl-ctx-nom')), `J4: gira suelto: «${await leer('.bl-ctx-nom')}»`);
    await foto('J4');
    const chicos = await page.evaluate(() => [...document.querySelectorAll('.bl-eje__opcion, .bl-caja button')].filter((e) => e.checkVisibility() && Math.min(e.getBoundingClientRect().height, e.getBoundingClientRect().width) < 44).length);
    afirmar(chicos === 0, 'los mandos y los botones miden 44 px o más');
    const fuera = await page.evaluate(() => [...document.querySelectorAll('.bl-ctx button')].filter((e) => e.checkVisibility() && (e.getBoundingClientRect().right > innerWidth || e.getBoundingClientRect().left < 0)).length);
    afirmar(fuera === 0, 'la barra cabe en la pantalla');

    // — Casi una caja —
    await tocar('[data-union-eje=fijo]');
    afirmar((await hasta('.bl-caja[data-casi]')) && /El engranaje de 24 está fijo Tiene que girar suelto para ser la 2\.ª/.test(await leer('.bl-caja')), `J6: «${await leer('.bl-caja .bl-guia-ahora')}»`);
    await tecla('Escape');
    afirmar(await hasta('.bl-lugar--estorba'), 'con su aro en la pieza');
    await foto('J6');
    await tecla('KeyQ');
    afirmar((await hasta('.bl-caja[data-lista]')) && /Es una caja de cambios 2 marchas/.test(await leer('.bl-mesa-aviso')), `Q la suelta y vuelve a ser una caja: «${await leer('.bl-mesa-aviso')}»`);
    await foto('J5-aviso');
    await tocarPieza('f2');
    await tecla('Delete');
    afirmar((await hasta('.bl-caja[data-casi]')) && /Falta la brida de salida Sin ella la fuerza entra y no sale/.test(await leer('.bl-caja')), `J7: «${await leer('.bl-caja .bl-guia-ahora')}»`);
    afirmar(await page.evaluate(() => window.__blocky.escena.transmision.silueta.grupo.children.some((x) => x.visible)), 'con la silueta de la que falta');
    await foto('J7');
    await tocar('.bl-caja [data-caja="arreglar"]');
    afirmar(await hasta('.bl-caja[data-lista]'), 'y el botón la pone');
    await tocar('.bl-caja [data-caja="llevar"]');
    afirmar((await page.evaluate(() => !!document.querySelector('.bl-mesa'))) && /Primero pon un motor/.test(await leer('.bl-aviso, [data-prueba="aviso"], [role="status"]')), 'sin motor, «Llevarla al carro» dice qué falta');

    // — Casos de abuso: dos collarines, y un eje sin brida —
    const g = await grafo();
    await page.evaluate((x) => window.__blocky.f10.abrirGrafo(x), { ...g, piezas: [...g.piezas, { ...g.piezas.find((p) => p.uid === 'o1'), uid: 'o9', posicion: g.piezas.find((p) => p.uid === 'n1').posicion.map((v, i) => (i === 2 ? v - 0.04 : v)) }], uniones: [...g.uniones, { uid: 'u99', tipo: 'fija', a: { pieza: 'o9', punto: 'z+' }, b: { pieza: 'e1', punto: 'x+' }, conector: { a: { id: 'agujero-0', clase: 'agujero' }, b: { id: 'eje', clase: 'eje' }, fijoAlEje: true } }] });
    await esperar(300);
    await tocarPieza('n2');
    await tecla('KeyK');
    await esperar(500);
    afirmar(/Hay otro collarín/.test(await leer('.bl-caja')), `con dos collarines lo dice: «${await leer('.bl-caja-nota')}»`);
  }

  if (PARTE === '' || PARTE === 'carro') {
    // Un chasis con motor y ruedas, y al lado la caja del kit.
    await cargar('?ejemplo=chasis-escalera');
    const caja = await page.evaluate(async () => (await import('/src/primeros-pasos/kits.ts')).kitDeFabrica('kit-caja').crear());
    await tocar('.bl-camino [data-camino="poner"], [data-prueba="camino-poner"]').catch(() => tecla('KeyQ'));
    await page.evaluate(([c]) => {
      const g = structuredClone(window.__blocky.estado().grafo);
      const mover = (v) => [v[0] + 2.2, v[1] + 0.3, v[2]];
      const uid = (u) => `q${u}`;
      window.__blocky.f10.abrirGrafo({
        ...g,
        piezas: [...g.piezas, ...c.piezas.map((p) => ({ ...p, uid: uid(p.uid), posicion: mover(p.posicion), conjunto: 'conjunto-7' }))],
        uniones: [...g.uniones, ...c.uniones.map((u) => ({ ...u, uid: uid(u.uid), a: { ...u.a, pieza: uid(u.a.pieza) }, b: { ...u.b, pieza: uid(u.b.pieza) }, ...(u.ancla ? { ancla: mover(u.ancla) } : {}) }))],
        conjuntos: [...(g.conjuntos ?? []), { ...c.conjuntos[0], id: 'conjunto-7', posicion: mover(c.conjuntos[0].posicion) }],
      });
    }, [caja]);
    await esperar(500);
    await tocarPieza('qn2');
    await tecla('KeyK');
    await esperar(600);
    afirmar(await hasta('.bl-caja[data-lista]'), 'la caja, abierta en la mesa');
    await tecla('KeyQ');
    await esperar(600);
    afirmar((await hasta('.bl-camino [data-pieza=caja][data-armada]')) && /Mi caja · 2 marchas, sin reversa/.test(await leer('.bl-camino [data-pieza=caja]')), `J8: en el carro: «${await leer('.bl-camino [data-pieza=caja]')}» · «${await leer('.bl-mesa-aviso')}»`);
    await foto('J8');
    await tecla('Shift+KeyQ');
    await esperar(500);
    afirmar(!/falta/i.test(await leer('.bl-camino [data-pieza=cardan]')) && !/falta/i.test(await leer('.bl-camino [data-pieza=diferencial]')), 'con Mayús + Q entran el diferencial y el cardán');
    await foto('J8-completo');
    await tecla('KeyP');
    const maneja = await page.waitForFunction(() => document.querySelector('#bl-app').dataset.modo === 'manejo', null, { timeout: 20000 }).then(() => true, () => false);
    afirmar(maneja, 'se maneja');
    const estado = () => page.evaluate(() => {
      const x = window.__blocky.estado().telemetria;
      return { v: x?.velocidadMs ?? x?.velocidad ?? null, t: x?.transmisiones?.[0] ?? null };
    });
    await page.keyboard.down('KeyW');
    await esperar(5000);
    const e = await estado();
    await foto('J8-manejo');
    await page.keyboard.up('KeyW');
    afirmar(JSON.stringify(e.t ?? {}).length > 2, `la transmisión lleva la fuerza: ${JSON.stringify(e).slice(0, 300)}`);
  }

  afirmar(errores.length === 0, `sin errores de consola${errores.length ? `: ${[...new Set(errores)].slice(0, 3).join(' | ')}` : ''}`);
  await ctx.close();
}

(async () => {
  fs.mkdirSync(CAPTURAS, { recursive: true });
  const { createServer } = await import('vite');
  const servidor = await createServer({ root: RAIZ, cacheDir: process.env.PUERTO ? path.join(RAIZ, 'node_modules', `.vite-${PUERTO}`) : undefined, server: { port: PUERTO, host: '127.0.0.1', strictPort: true }, logLevel: 'error' });
  await servidor.listen();
  const nav = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  try {
    for (const t of TAMANOS) await probar(nav, t);
  } catch (e) {
    fallas.push(`se cortó: ${e.message}`);
  } finally {
    await nav.close();
    await servidor.close();
  }
  console.log(`\n${cifras.map((c) => `· ${c}`).join('\n')}`);
  console.log(fallas.length ? `\n${fallas.length} fallas:\n${fallas.map((f) => `- ${f}`).join('\n')}` : '\nTodo pasa.');
  process.exit(fallas.length ? 1 : 0);
})();
