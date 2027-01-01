// F18 (BL-T18-KIT, `KitEtapas.md`, D-159 a D-162 y D-167): los kits por etapas de punta a punta, con ratón, con el dedo y con teclado.
// - tareas: la tarea R, del taller vacío al motor de un cilindro que gira, contando pasos (tope 12; con «Completar la etapa», 7).
// - estados: tomar de la lista, arrastrar, lo que está mal puesto (fuera de lugar, otra medida, de más, la etapa que se reabre), salir a medias, recargar y seguir, y los planos.
// - carro: el kit del carro tocando sus siluetas, sin que la cámara se mueva, y se maneja.
// - ritmo: comparar y volver a armar la silueta con 100 piezas y 40 en silueta (p90 ≤ 8 ms cada uno) y lo que suma al dibujo (`TOPE_SILUETA`).
// Uso: node tests/e2e/kit-f18.cjs   (levanta Vite en modo dev; no corre en el CI). SOLO=laptop deja un tamaño, PARTE=tareas, estados, carro, archivo o ritmo una parte, PUERTO=<n> permite correrlos a la vez y CAPTURAS=<carpeta>.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..');
const CAPTURAS = process.env.CAPTURAS ?? path.join(RAIZ, 'tests', 'capturas', 'kit-f18');
const PUERTO = Number(process.env.PUERTO ?? 4291);
const TAMANOS = [
  { id: 'laptop-1280x800', w: 1280, h: 800, tactil: false },
  { id: 'ipad-1024x1366', w: 1024, h: 1366, tactil: true },
  { id: 'ipad-1366x1024', w: 1366, h: 1024, tactil: true },
].filter((t) => !process.env.SOLO || t.id.includes(process.env.SOLO));
const PARTE = process.env.PARTE ?? '';
const TOPE = { tareaR: 12, completar: 7, primerNivel: 10, ms: 8, llamadas: 6, triangulos: 12000 };
const fallas = [];
const cifras = [];

function primerNivel() {
  const ve = (e) => e.checkVisibility({ visibilityProperty: true }) && e.getBoundingClientRect().width > 0;
  const entradas = [...document.querySelectorAll('button, [role=button], [role=tab], input, select, textarea, a[href]')].filter((e) => ve(e) && !e.closest('[data-pieza], [data-mot], [data-motor], [data-ensamble], .bl-kit')).map((e) => e.dataset.prueba || e.dataset.accion || e.textContent.trim());
  return document.querySelector('.bl-kit')?.checkVisibility() ? [...entradas, 'panel del kit'] : entradas;
}

async function probar(nav, t, grande) {
  console.log(`\n— ${t.id} (${t.tactil ? 'toque' : 'ratón'} y teclado) —`);
  const afirmar = (cond, msg) => {
    if (!cond) fallas.push(`${t.id}: ${msg}`);
    console.log(`  ${cond ? '✓' : '✗'} ${msg}`);
  };
  const ctx = await nav.newContext({ viewport: { width: t.w, height: t.h }, hasTouch: t.tactil, isMobile: t.tactil, deviceScaleFactor: process.env.CAPTURAS ? 2 : 1 });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  const errores = [];
  page.on('pageerror', (e) => errores.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errores.push(m.text()));
  const esperar = (ms) => page.waitForTimeout(ms);
  const grafo = () => page.evaluate(() => window.__blocky.estado().grafo);
  const kit = () => page.evaluate(() => window.__blockyKit.estado());
  const ve = (s) => page.evaluate((x) => [...document.querySelectorAll(x)].some((e) => e.checkVisibility()), s);
  const hasta = (s) => page.waitForFunction((x) => [...document.querySelectorAll(x)].some((e) => e.checkVisibility()), s, { timeout: 6000 }).then(() => true, () => false);
  const van = (n) => page.waitForFunction((x) => window.__blockyKit.estado()?.hechas === x, n, { timeout: 6000 }).then(() => true, () => false);
  const leer = (s) => page.evaluate((x) => [...document.querySelectorAll(x)].find((e) => e.checkVisibility())?.textContent.replace(/\s+/g, ' ').trim() ?? null, s);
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
  const silueta = (uid) => page.evaluate((u) => window.__blockyKit.silueta(u), uid);
  const tocarSilueta = async (uid) => {
    const { x, y } = await silueta(uid);
    if (t.tactil) await page.touchscreen.tap(x, y);
    else await page.mouse.click(x, y);
    await esperar(150);
  };
  /** Lleva el dedo o el ratón de `a` hasta `b` y lo suelta. `enMedio` mira lo que hay antes de soltar. */
  const arrastrar = async (a, b, enMedio) => {
    const pasos = Array.from({ length: 8 }, (_, i) => ({ x: a.x + ((b.x - a.x) * (i + 1)) / 8, y: a.y + ((b.y - a.y) * (i + 1)) / 8 }));
    if (t.tactil) {
      const mandar = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [p] : [] });
      await mandar('touchStart', a);
      for (const p of pasos) {
        await mandar('touchMove', p);
        await esperar(30);
      }
      await enMedio?.();
      await mandar('touchEnd');
    } else {
      await page.mouse.move(a.x, a.y);
      await page.mouse.down();
      for (const p of pasos) await page.mouse.move(p.x, p.y);
      await esperar(60);
      await enMedio?.();
      await page.mouse.up();
    }
    await esperar(200);
  };
  const cargar = async () => {
    await page.goto(`http://127.0.0.1:${PUERTO}/`);
    await page.waitForFunction(() => !!window.__blockyKit && !!window.__blocky?.autoguardado, null, { timeout: 90000 });
    await esperar(500);
  };
  const deCero = async () => {
    // Sin el vehículo que dejó guardado la pasada anterior.
    await page.goto(`http://127.0.0.1:${PUERTO}/favicon.svg`);
    await page.evaluate(async () => {
      localStorage.clear();
      for (const { name } of await indexedDB.databases()) indexedDB.deleteDatabase(name);
    });
    await cargar();
  };
  const abrirKit = async (id) => {
    await deCero();
    await tecla('Shift+KeyK');
    await tocar(`[data-prueba="armar-${id}"]`);
    // El encuadre se mueve 280 ms.
    await esperar(500);
  };
  const cambiar = async (f, arg) => {
    const g = await grafo();
    await page.evaluate((x) => window.__blocky.f10.abrirGrafo(x), f(structuredClone(g), arg));
    await esperar(200);
  };
  const cerrar = async () => {
    afirmar(errores.length === 0, `sin errores de consola${errores.length ? `: ${[...new Set(errores)].slice(0, 3).join(' | ')}` : ''}`);
    await ctx.close();
  };
  const gira = async () => {
    if (!(await page.waitForFunction(() => document.querySelector('#bl-app').dataset.modo === 'manejo', null, { timeout: 20000 }).then(() => true, () => false))) return false;
    await hasta('.bl-banco6');
    return page.waitForFunction(() => /([1-9]\d*) rpm/.test([...document.querySelectorAll('.bl-hud, .bl-banco6')].map((e) => e.textContent.replace(/\s+/g, ' ')).join(' ')), null, { timeout: 20000 }).then(() => true, () => false);
  };

  // — Tarea R —
  const tareaR = async (modo, completar) => {
    await deCero();
    let pasos = 0;
    const paso = async (f) => {
      pasos++;
      await f();
    };
    const teclado = modo === 'teclado';
    if (teclado) {
      await paso(() => tecla('Shift+KeyK'));
      // La hoja se carga al usarla: Intro espera a que esté.
      await hasta('[data-prueba="armar-kit-motor"]');
    } else {
      await paso(() => tocar('[data-prueba="mas"], .bl-pp-mas > button'));
      await paso(() => tocar('[data-prueba="abrir-ejemplos"]'));
    }
    if (!completar) await foto(`R-${modo}-hoja`);
    await paso(() => (teclado ? tecla('Enter') : tocar('[data-prueba="armar-kit-motor"]')));
    // Nadie toca antes de que la vista termine de acercarse (280 ms).
    await esperar(500);
    if (!completar) await foto(`R-${modo}-abierto`);
    for (let e = await kit(); e && !e.listo && pasos < 20; e = await kit()) {
      await paso(() => (completar ? (teclado ? tecla('Shift+KeyQ') : tocar('[data-kit-boton="completar"]')) : teclado ? tecla('KeyQ') : tocarSilueta(e.sigue)));
      if (!completar && e.hechas === 2) await foto(`R-${modo}-3-de-7`);
    }
    if (!completar) await foto(`R-${modo}-listo`);
    await paso(() => (teclado ? tecla('KeyQ') : tocar('[data-kit-boton="girar"]')));
    const ok = await gira();
    if (!completar) await foto(`R-${modo}-gira`);
    const tope = completar ? TOPE.completar : TOPE.tareaR;
    afirmar(ok && pasos <= tope, `tarea R${completar ? ' con «Completar la etapa»' : ''} (${modo}): gira en ${pasos} pasos (tope ${tope})`);
    cifras.push(`${t.id}: tarea R${completar ? ' con «Completar la etapa»' : ''} con ${modo}, ${pasos} pasos`);
  };
  const mando = t.tactil ? 'dedo' : 'raton';
  if (PARTE === '' || PARTE === 'tareas') {
    await tareaR(mando, false);
    await tareaR('teclado', false);
    await tareaR(mando, true);
    await tareaR('teclado', true);
  }

  if (PARTE === '' || PARTE === 'estados') {
    await abrirKit('kit-motor');
    const nivel = await page.evaluate(primerNivel);
    afirmar(nivel.length <= TOPE.primerNivel, `primer nivel con el kit abierto: ${nivel.length} (tope ${TOPE.primerNivel}): ${nivel.join(' · ')}`);
    afirmar(!(await ve('.bl-guia:not(.bl-kit)')), 'con el kit abierto la guía del motor calla');
    const chicos = await page.evaluate(() => [...document.querySelectorAll('.bl-kit button')].filter((b) => b.checkVisibility() && Math.min(b.getBoundingClientRect().height, b.getBoundingClientRect().width) < 44).map((b) => b.textContent));
    afirmar(chicos.length === 0, `los botones del kit miden 44 px o más${chicos.length ? `: ${chicos.join(' · ')}` : ''}`);

    // Cada pieza, un Deshacer.
    await tecla('KeyQ');
    await tecla('KeyQ');
    afirmar(await van(2), 'Q pone la que sigue: van 2 de 7');
    await tocar('[data-accion="deshacer"]');
    afirmar(await van(1), 'un Deshacer quita la última');
    await tecla('KeyQ');

    // La fila: a la mano, ya en su lugar, y Intro la deja con sus uniones.
    await tocar('[data-kit-pieza="m3"]');
    afirmar(/ya está en su lugar/.test((await leer('.bl-kit-ahora')) ?? ''), `tomar de la lista: «${await leer('.bl-kit-ahora h3, .bl-kit-ahora b')}»`);
    await foto('en-la-mano');
    await tecla('Enter');
    afirmar(await van(3), 'Intro la deja puesta y cuenta');

    // Arrastrar la fila: fuera no pone nada; sobre su silueta, sí.
    const fila = async (uid) => page.evaluate((u) => {
      const r = document.querySelector(`[data-kit-pieza="${u}"]`).getBoundingClientRect();
      return { x: r.x + 40, y: r.y + r.height / 2 };
    }, uid);
    const suelta = () => ve('[data-kit-demas]');
    const s = await silueta('m4');
    await arrastrar(await fila('m4'), { x: 8, y: 8 });
    afirmar((await kit()).hechas === 3 && !(await suelta()), 'soltarla fuera de la escena la devuelve a la lista');
    await arrastrar(await fila('m4'), { x: s.x - 160, y: s.y + 200 }, () => foto('arrastrando-lejos'));
    afirmar((await kit()).hechas === 3 && (await suelta()), 'soltarla lejos la deja suelta: no cuenta para el kit y el panel lo dice');
    await foto('suelta');
    await tocar('[data-accion="deshacer"]');
    afirmar(!(await suelta()), 'un Deshacer la devuelve a la lista');
    // Con el dedo, la pieza va 64 px por encima.
    await arrastrar(await fila('m4'), { x: s.x + 8, y: s.y + (t.tactil ? 64 : 0) + 8 }, () => foto('arrastrando'));
    afirmar(await van(4), 'soltarla sobre su silueta la pone');
    afirmar((await hasta('[data-kit-aviso="etapa"] .bl-mesa-aviso')) && /Etapa 1 de 2 lista/.test((await leer('.bl-mesa-aviso')) ?? ''), `la etapa se cierra sola: «${await leer('.bl-mesa-aviso')}»`);
    await foto('etapa-lista');

    // El tanque no cabe en la mano dentro de la mesa: tocar su fila lo pone, con su cable, y es un solo Deshacer.
    await tecla('KeyQ');
    await tecla('KeyQ');
    const cables = (await grafo()).cables.length;
    await tocar('[data-kit-pieza="t1"]');
    afirmar((await kit()).listo && (await grafo()).cables.length > cables, 'tocar la fila del tanque lo pone con su cable: 7 de 7');
    await tocar('[data-accion="deshacer"]');
    afirmar((await kit()).hechas === 6 && (await grafo()).cables.length === cables, 'y un Deshacer quita los dos');

    // Salir a medias, recargar y seguir.
    const antes = await kit();
    const piezasAntes = (await grafo()).piezas.map((p) => p.uid).sort().join();
    await page.evaluate(() => window.__blocky.autoguardado.ya());
    await cargar();
    await tocar('[data-accion="recuperar-seguir"]');
    await hasta('.bl-kit');
    const luego = await kit();
    afirmar(!!luego && luego.etapa === antes.etapa && luego.hechas === antes.hechas && (await grafo()).piezas.map((p) => p.uid).sort().join() === piezasAntes, `recargar y seguir: etapa ${(luego?.etapa ?? -1) + 1}, ${luego?.hechas} de 7, las mismas piezas`);
    afirmar(/Sigues donde lo dejaste/.test((await leer('.bl-kit-ahora')) ?? ''), `«${await leer('.bl-kit-ahora')}»`);
    await foto('seguir');

    // Esc pregunta; «Seguir después» lo deja en Planos.
    await tecla('Escape');
    afirmar(await hasta('[data-kit-pregunta="salir"]'), `Esc pregunta: «${await leer('[data-kit-pregunta="salir"]')}»`);
    await foto('salir');
    await tecla('Escape');
    afirmar(!(await ve('[data-kit-pregunta="salir"]')) && !!(await kit()), 'otro Esc se queda en el kit');
    await tocar('[data-kit-boton="salir"]');
    await tocar('[data-responde="despues"]');
    await esperar(400);
    afirmar(!(await kit()) && (await grafo()).piezas.length === 6, '«Seguir después» cierra el kit y lo armado queda');
    if (await page.evaluate(() => !!document.querySelector('.bl-mesa-panel')?.checkVisibility())) await tocar('[data-prueba="mesa-salir"]');
    await tocar('[data-prueba="planos"], [data-accion="planos"]');
    afirmar(await hasta('.bl-planos [data-kit="medias"], .bl-planos__lista [data-kit="medias"]'), `Planos: «${await leer('.bl-planos__lista [data-kit="medias"]')}»`);
    await foto('planos');
    await tocar('.bl-planos__lista [data-kit="medias"] [data-accion="cargar"]');
    await esperar(300);
    if (!(await kit())) await esperar(500);
    afirmar((await kit())?.hechas === 6, '«Seguir armando» abre el kit donde iba');
    await tecla('KeyQ');
    afirmar((await kit()).listo && (await grafo()).nombre === 'Motor de un cilindro', `terminado, se llama «${(await grafo()).nombre}»`);
    await tocar('[data-kit-boton="cerrar"]');
    afirmar(!(await kit()) && !(await ve('.bl-kit')), '«Cerrar el kit y seguir libre» deja el motor como un vehículo normal');

    // — Lo que está mal puesto, con el carro —
    await abrirKit('kit-carro');
    await tocar('[data-kit-boton="completar"]');
    afirmar((await kit()).etapa === 1 && /Completé la etapa 1/.test((await leer('.bl-mesa-aviso')) ?? ''), `Completar: «${await leer('.bl-mesa-aviso')}»`);
    await foto('completada');
    await tocar('[data-accion="deshacer"]');
    afirmar((await kit()).hechas === 0 && !!(await kit()), 'y un Deshacer quita toda la etapa');
    await tocar('[data-accion="deshacer"]');
    afirmar(!(await kit()), 'otro Deshacer vuelve a lo de antes y el kit se cierra');
    await abrirKit('kit-carro');
    await tecla('Shift+KeyQ');
    // La batería, con la mano: el cable llega con ella, en el mismo paso.
    await tocar('[data-kit-pieza="m1"]');
    await tecla('Enter');
    await tocar('[data-kit-pieza="e1"]');
    await tecla('Enter');
    afirmar((await kit()).hechas === 8 && (await grafo()).cables.length === 1, `la batería tomada de la lista llega con su cable: ${(await kit()).hechas} de 12`);
    await tocar('[data-accion="deshacer"]');
    afirmar((await kit()).hechas === 7 && (await grafo()).cables.length === 0, 'y un Deshacer quita los dos');
    await tocar('[data-accion="deshacer"]');
    await tecla('KeyQ');
    const rueda = (await kit()).piezas.find(([u, e]) => /^r/.test(u) && e === 'hecha')[0];
    await cambiar((g) => ({ ...g, piezas: g.piezas.map((p) => (p.tipo === 'rueda' ? { ...p, posicion: [p.posicion[0], p.posicion[1] + 0.3, p.posicion[2]] } : p)) }));
    afirmar((await ve('[data-kit-no="fuera"]')) && (await ve('.bl-kit-ahora[data-tono="mal"]')), `${rueda} fuera de lugar: «${await leer('.bl-kit-ahora')}»`);
    await foto('fuera-de-lugar');
    await tecla('KeyQ');
    afirmar((await kit()).hechas === 7 && !(await ve('[data-kit-no]')), 'su botón la lleva a su lugar');
    await cambiar((g) => ({ ...g, piezas: [...g.piezas, { uid: 'mio', tipo: 'bloque', posicion: [3, 0.25, 3], rotacion: [0, 0, 0], enGrilla: true }] }));
    afirmar(await ve('[data-kit-demas]'), `una pieza de más: «${await leer('[data-kit-demas]')}»`);
    await cambiar((g) => {
      const quitar = g.piezas.find((p) => p.tipo === 'bloque' && p.uid !== 'mio' && !g.uniones.some((u) => [u.a.pieza, u.b.pieza].includes(p.uid) && [u.a.pieza, u.b.pieza].some((x) => g.piezas.find((q) => q.uid === x).tipo === 'rueda'))).uid;
      return { ...g, piezas: g.piezas.filter((p) => p.uid !== quitar), uniones: g.uniones.filter((u) => u.a.pieza !== quitar && u.b.pieza !== quitar) };
    });
    afirmar(await ve('[data-kit-atras]'), `la etapa que se reabre: «${await leer('[data-kit-atras]')}»`);
    await foto('vuelve-atras');
    await tocar('[data-kit-boton="dejar-asi"]');
    afirmar((await kit()).etapa === 1, '«Dejarlo así» sigue en la etapa 2');
  }

  if (PARTE === '' || PARTE === 'carro') {
    await abrirKit('kit-carro');
    const nivel = await page.evaluate(primerNivel);
    afirmar(nivel.length <= TOPE.primerNivel, `primer nivel con el kit del carro: ${nivel.length} (tope ${TOPE.primerNivel}): ${nivel.join(' · ')}`);
    afirmar(!(await ve('[data-prueba="pestana-mis-piezas"]')), 'con el kit abierto no sale «Mis piezas»');
    const donde = await silueta('b1');
    for (let i = 0, e = await kit(); !e.listo && i < 14; i++, e = await kit()) await tocarSilueta(e.sigue);
    const [fin, ahora] = [await kit(), await silueta('b1')];
    afirmar(fin.listo, `el carro se arma tocando sus 12 siluetas: ${fin.hechas} de ${fin.total}`);
    afirmar(Math.hypot(donde.x - ahora.x, donde.y - ahora.y) < 1, 'la vista no se movió al ponerlas');
    await foto('carro-listo');
    await tecla('KeyQ');
    afirmar(await page.waitForFunction(() => document.querySelector('#bl-app').dataset.modo === 'manejo', null, { timeout: 20000 }).then(() => true, () => false), 'Q lo pone a prueba');
    await page.keyboard.down('KeyW');
    await esperar(2500);
    const v = await page.evaluate(() => window.__blocky.estado().telemetria?.velocidadKmh ?? 0);
    await foto('carro-anda');
    await page.keyboard.up('KeyW');
    afirmar(v > 5, `y anda: ${v.toFixed(1)} km/h tras 2,5 s con W`);
    await tecla('Escape');
    await esperar(500);
    afirmar(await ve('.bl-kit'), 'al volver, el panel sigue en «¡Listo!»');
    // Con una pieza suelta al lado, el «Probar» del panel avisa como el de arriba.
    await cambiar((g) => ({ ...g, piezas: [...g.piezas, { uid: 'mio', tipo: 'bloque', posicion: [3, 0.25, 3], rotacion: [0, 0, 0], enGrilla: true }] }));
    await tocar('[data-prueba="kit-probar"]');
    afirmar((await ve('[data-prueba="aviso-sueltas"]')) && (await page.evaluate(() => document.querySelector('#bl-app').dataset.modo)) !== 'manejo', 'con una suelta, «Probar» del panel avisa antes de entrar');
    await tocar('[data-prueba="aviso-probar-igual"]');
    afirmar(await page.waitForFunction(() => document.querySelector('#bl-app').dataset.modo === 'manejo', null, { timeout: 20000 }).then(() => true, () => false), 'y «Probar igual» entra');
    await tecla('Escape');
    await esperar(500);
    // Tras una prueba sale «Última prueba» abajo: no puede tapar la ✕ de la pregunta.
    await cambiar((g) => {
      const r = g.piezas.find((p) => p.tipo === 'rueda').uid;
      return { ...g, piezas: g.piezas.filter((p) => p.uid !== r), uniones: g.uniones.filter((u) => u.a.pieza !== r && u.b.pieza !== r) };
    });
    await tocar('[data-prueba="kit-salir"]');
    const tapa = await page.evaluate(() => {
      const r = document.querySelector('[data-prueba="kit-no-salir"]').getBoundingClientRect();
      const e = [0.2, 0.5, 0.8].flatMap((x) => [0.2, 0.5, 0.8].map((y) => document.elementFromPoint(r.left + r.width * x, r.top + r.height * y)));
      return e.filter((x) => !x?.closest('[data-prueba="kit-no-salir"]')).length;
    });
    afirmar(tapa === 0, `nada tapa la ✕ de «¿Salir del kit?» después de probar (${tapa} de 9 puntos)`);
    await tocar('[data-prueba="kit-no-salir"]');
  }

  if (PARTE === '' || PARTE === 'archivo') {
    // Un kit a medio armar viaja en su archivo: en otro aparato sigue donde iba.
    await abrirKit('kit-carro');
    await tocar('[data-prueba="kit-completar"]');
    const antes = await kit();
    await tocar('[data-prueba="kit-salir"]');
    await tocar('[data-prueba="kit-seguir-despues"]');
    await esperar(400);
    await tocar('[data-prueba="planos"]');
    const [bajada] = await Promise.all([page.waitForEvent('download'), tocar('.bl-planos [data-accion="exportar"]')]);
    const texto = fs.readFileSync(await bajada.path());
    await deCero();
    await tocar('[data-prueba="planos"]');
    await page.setInputFiles('.bl-planos__importar input', { name: 'kit.blocky.json', mimeType: 'application/json', buffer: texto });
    await esperar(900);
    const despues = await kit();
    afirmar(antes.hechas > 0 && !antes.listo && despues?.hechas === antes.hechas && despues.total === antes.total, `un kit a medias exportado e importado sigue en ${despues?.hechas} de ${despues?.total}`);
    // La copia de rescate también lo lleva.
    await page.evaluate(() => window.__blocky.fallo.probar());
    await esperar(300);
    const copia = await page.evaluate(() => JSON.parse(localStorage.getItem('blocky:rescate') ?? '{}').armando?.grafo?.kit?.etapas?.length ?? 0);
    afirmar(copia > 0, `la copia de rescate guarda el kit con sus ${copia} etapas`);
    errores.splice(0, errores.length, ...errores.filter((e) => !e.includes('Fallo de prueba')));
  }

  if (PARTE === '' || PARTE === 'ritmo') {
    await deCero();
    await page.evaluate(([r, a]) => window.__blockyKit.abrir(r, a), [grande.referencia, grande.armado]);
    await esperar(800);
    const e = await kit();
    const costo = await page.evaluate(() => window.__blockyKit.costo());
    afirmar(e.total === 100 && e.total - e.hechas === 40, `ritmo: ${e.total} piezas, ${e.total - e.hechas} en silueta`);
    afirmar(costo.llamadas <= TOPE.llamadas && costo.triangulos <= TOPE.triangulos, `la silueta suma ${costo.llamadas} llamadas y ${costo.triangulos} triángulos (tope ${TOPE.llamadas} y ${TOPE.triangulos})`);
    await foto('ritmo');
    const l = await page.evaluate(async () => {
      const m = [];
      for (let i = 0; i < 60; i++) {
        m.push(window.__blockyKit.medir());
        await new Promise((s) => requestAnimationFrame(s));
      }
      return m;
    });
    const p90 = (x) => [...x].sort((a, b) => a - b)[Math.floor(x.length * 0.9)];
    for (const [que, k] of [['comparar', 'compararMs'], ['volver a armar la silueta', 'siluetaMs']]) {
      const ms = p90(l.map((x) => x[k]));
      afirmar(ms <= TOPE.ms, `${que}: p90 ${ms.toFixed(1)} ms (tope ${TOPE.ms})`);
      cifras.push(`${t.id}: ${que}, p90 ${ms.toFixed(1)} ms, máximo ${Math.max(...l.map((x) => x[k])).toFixed(1)} ms`);
    }
    cifras.push(`${t.id}: silueta de 40 piezas, ${costo.llamadas} llamadas y ${costo.triangulos} triángulos`);
  }
  await cerrar();
}

(async () => {
  fs.mkdirSync(CAPTURAS, { recursive: true });
  const { createServer } = await import('vite');
  const servidor = await createServer({ root: RAIZ, cacheDir: process.env.PUERTO ? path.join(RAIZ, 'node_modules', `.vite-${PUERTO}`) : undefined, server: { port: PUERTO, host: '127.0.0.1', strictPort: true }, logLevel: 'error' });
  await servidor.listen();
  const nav = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  try {
    const { kitGrande } = await servidor.ssrLoadModule('/tests/unit/kit/ayudas.ts');
    const grande = kitGrande();
    for (const t of TAMANOS) await probar(nav, t, grande);
  } finally {
    await nav.close();
    await servidor.close();
  }
  console.log(`\n${cifras.map((c) => `· ${c}`).join('\n')}`);
  console.log(fallas.length ? `\n${fallas.length} fallas:\n${fallas.map((f) => `- ${f}`).join('\n')}` : '\nTodo pasa.');
  process.exit(fallas.length ? 1 : 0);
})();
