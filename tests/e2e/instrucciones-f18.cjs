// F18 (BL-T18-INSTRUCCIONES, `Instrucciones.md` v2, D-159, D-163): convertir lo propio en kit, cambiar sus etapas, compartirlo y armarlo, con ratón, con el dedo y con teclado.
// - tarea: la tarea T (convertir, cambiar una pieza de etapa y armarlo, tope 6 pasos; sin cambiar nada, 3) y que armado dé el mismo vehículo.
// - estados: I1 a I10, Deshacer, guardar solo, nombres con HTML, el enlace y el archivo, y salir.
// - conjunto: el kit de un conjunto elegido, en un plano aparte, y el de un vehículo que mezcla mesa y piezas de afuera.
// - ritmo: con 100 piezas, lo que tarda cada cambio de etapa y cada movimiento del arrastre (p90 ≤ 8 ms) y que la etapa abierta quede a la vista.
// Uso: node tests/e2e/instrucciones-f18.cjs   (levanta Vite en modo dev; no corre en el CI). SOLO=laptop deja un tamaño, PARTE=tarea, estados, conjunto, planos, guia o ritmo una parte, PUERTO=<n> permite correrlos a la vez, OSCURO=1 en oscuro y CAPTURAS=<carpeta>.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..');
const CAPTURAS = process.env.CAPTURAS ?? path.join(RAIZ, 'tests', 'capturas', 'instrucciones-f18');
const PUERTO = Number(process.env.PUERTO ?? 4301);
const TAMANOS = [
  { id: 'laptop-1280x800', w: 1280, h: 800, tactil: false },
  { id: 'ipad-1024x1366', w: 1024, h: 1366, tactil: true },
  { id: 'ipad-1366x1024', w: 1366, h: 1024, tactil: true },
  // El teléfono solo se comprueba (`Instrucciones.md`, «Anchos»): SOLO=telefono PARTE=tarea.
  ...(process.env.SOLO === 'telefono' ? [{ id: 'telefono-390x844', w: 390, h: 844, tactil: true }] : []),
].filter((t) => !process.env.SOLO || t.id.includes(process.env.SOLO));
const PARTE = process.env.PARTE ?? '';
const TOPE = { tareaT: 6, sinCambios: 3, primerNivel: 12, ms: 8 };
const MALO = '<b>El piso</b>';
const PEOR = '<img src=x onerror=window.xss=1>';
const fallas = [];
const cifras = [];

function primerNivel() {
  const ve = (e) => e.checkVisibility({ visibilityProperty: true }) && e.getBoundingClientRect().width > 0;
  const entradas = [...document.querySelectorAll('button, [role=button], [role=tab], input, select, textarea, a[href]')].filter((e) => ve(e) && !e.closest('.bl-instr')).map((e) => e.dataset.prueba || e.dataset.instr || e.textContent.trim());
  return document.querySelector('.bl-instr')?.checkVisibility() ? [...entradas, 'panel de etapas'] : entradas;
}
/** El vehículo sin lo que depende de en qué orden se armó: cada pieza por su tipo, sitio, giro y medidas, y cuántas uniones, cables, controles y reglas lleva. */
function huella(g) {
  const n = (v) => Math.round(v * 1e4) / 1e4 + 0;
  const [cx, cz] = [Math.min(...g.piezas.map((p) => p.posicion[0])), Math.min(...g.piezas.map((p) => p.posicion[2]))];
  const una = (p) => JSON.stringify([p.tipo, n(p.posicion[0] - cx), n(p.posicion[1]), n(p.posicion[2] - cz), p.rotacion.map(n), p.medidas ?? null, p.material ?? null, p.color ?? null]);
  return JSON.stringify([g.piezas.map(una).sort(), g.uniones.map((u) => u.tipo).sort(), g.cables.length, g.controles.length, g.logica?.bloques?.length ?? 0]);
}

async function probar(nav, t, datos) {
  console.log(`\n— ${t.id} (${t.tactil ? 'toque' : 'ratón'} y teclado) —`);
  const afirmar = (cond, msg) => {
    if (!cond) fallas.push(`${t.id}: ${msg}`);
    console.log(`  ${cond ? '✓' : '✗'} ${msg}`);
  };
  const ctx = await nav.newContext({ viewport: { width: t.w, height: t.h }, hasTouch: t.tactil, isMobile: t.tactil, deviceScaleFactor: process.env.CAPTURAS ? 2 : 1, colorScheme: process.env.OSCURO ? 'dark' : 'light', permissions: ['clipboard-read', 'clipboard-write'], acceptDownloads: true });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  const errores = [];
  page.on('pageerror', (e) => errores.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errores.push(m.text()));
  const esperar = (ms) => page.waitForTimeout(ms);
  const grafo = () => page.evaluate(() => window.__blocky.estado().grafo);
  const instr = () => page.evaluate(() => window.__blockyInstr.estado());
  const etapas = async () => (await grafo()).kit.etapas;
  const kit = () => page.evaluate(() => window.__blockyKit.estado());
  const ve = (s) => page.evaluate((x) => [...document.querySelectorAll(x)].some((e) => e.checkVisibility()), s);
  const hasta = (s) => page.waitForFunction((x) => [...document.querySelectorAll(x)].some((e) => e.checkVisibility()), s, { timeout: 6000 }).then(() => true, () => false);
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
  const tocarEn = async ({ x, y }) => {
    if (t.tactil) await page.touchscreen.tap(x, y);
    else await page.mouse.click(x, y);
    await esperar(150);
  };
  const enPantalla = (uid) => page.evaluate((u) => window.__blockyInstr.enPantalla(u), uid);
  const centro = (s) => page.locator(`${s} >> visible=true`).first().boundingBox().then((r) => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 }));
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
      await esperar(200);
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
  /** Con el dedo, la que cuenta es la pieza, que va 66 px por encima de la yema. */
  const aEtapa = async (i) => {
    const c = await centro(`[data-instr-etapa="${i}"] .bl-instr-cabeza`);
    return { x: c.x, y: c.y + (t.tactil ? 66 : 0) };
  };
  const cargar = async (hash = '') => {
    await page.goto(`http://127.0.0.1:${PUERTO}/${hash}`);
    await page.waitForFunction(() => !!window.__blockyInstr && !!window.__blocky?.autoguardado, null, { timeout: 90000 });
    await esperar(500);
  };
  const deCero = async () => {
    // Sin el vehículo ni los planos que dejó la pasada anterior.
    await page.goto(`http://127.0.0.1:${PUERTO}/favicon.svg`);
    await page.evaluate(async () => {
      localStorage.clear();
      for (const { name } of await indexedDB.databases()) indexedDB.deleteDatabase(name);
    });
    await cargar();
  };
  const ponerVehiculo = async (g) => {
    await page.evaluate((x) => window.__blocky.f10.abrirGrafo(x), g);
    await esperar(300);
  };
  /** El taller con ese vehículo guardado en Planos, y la hoja cerrada. */
  const conPlano = async (g, nombre) => {
    await deCero();
    await ponerVehiculo({ ...g, nombre });
    await tecla('KeyO').catch(() => {});
    if (!(await ve('[data-prueba="nombre-plano"]'))) await tocar('[data-prueba="planos"]');
    await page.fill('[data-prueba="nombre-plano"]', nombre);
    await tocar('[data-prueba="guardar-plano"]');
    await hasta('.bl-plano');
    await tecla('Escape');
    if (await ve('.bl-planos')) await tocar('.bl-planos [aria-label^="Cerrar"]');
  };
  const convertir = async () => {
    await tocar('[data-prueba="planos"]');
    await tocar('.bl-planos [data-accion="convertirEnKit"]');
    await hasta('.bl-instr');
    await esperar(500);
  };
  const guardado = () =>
    page.evaluate(async () => {
      await window.__blockyInstr.guardar();
      const db = await new Promise((si, no) => Object.assign(indexedDB.open('blocky'), { onsuccess: (e) => si(e.target.result), onerror: no }));
      const almacen = [...db.objectStoreNames].find((n) => /plano/i.test(n)) ?? db.objectStoreNames[0];
      const todos = await new Promise((si) => (db.transaction(almacen).objectStore(almacen).getAll().onsuccess = (e) => si(e.target.result)));
      db.close();
      return todos.map((p) => ({ nombre: p.nombre, foto: !!p.miniatura, grafo: p.vehiculo.grafo }));
    });
  const armarEntero = async () => {
    for (let i = 0, e = await kit(); e && !e.listo && i < 40; i++, e = await kit()) {
      const antes = e.hechas;
      if (await ve('[data-prueba="kit-mesa"]')) await tocar('[data-prueba="kit-mesa"]');
      await tocar('[data-prueba="kit-completar"]');
      await esperar(300);
      if ((await kit())?.hechas === antes) break;
    }
    return kit();
  };
  const carro = { ...datos.carro, nombre: 'Carro' };
  const bateria = carro.piezas.find((p) => /bateria/.test(p.tipo)).uid;

  if (PARTE === '' || PARTE === 'tarea') {
    for (const cambiar of [false, true]) {
      await conPlano(carro, 'Carro');
      const antes = huella(await grafo());
      let pasos = 0;
      const paso = async (s) => (pasos++, tocar(s));
      await paso('[data-prueba="planos"]');
      await paso('.bl-planos [data-accion="convertirEnKit"]');
      await hasta('.bl-instr');
      if (cambiar) {
        await paso('[data-instr-pieza]');
        await paso('[data-instr-boton="siguiente"]');
        afirmar((await instr()).abierta === 1 && (await instr()).etapas[1].piezas.length === 7, 'tarea T: la pieza pasó a la etapa 2, que queda abierta');
      }
      await paso('[data-prueba="instr-armar"]');
      afirmar((await kit())?.hechas === 0 && !(await ve('.bl-instr')), 'el kit se abre desde cero');
      const tope = cambiar ? TOPE.tareaT : TOPE.sinCambios;
      afirmar(pasos <= tope, `tarea T ${cambiar ? 'con un cambio' : 'sin cambiar nada'}: ${pasos} pasos (tope ${tope})`);
      const fin = await armarEntero();
      afirmar(fin?.listo, `se arma entero: ${fin?.hechas} de ${fin?.total}`);
      afirmar(huella(await grafo()) === antes, 'y armado es el mismo vehículo');
      await tocar('[data-prueba="kit-cerrar"]');
      afirmar(await hasta('[data-instr-oferta="volver"]'), 'al cerrar el kit ofrece volver a las instrucciones');
      await foto(`volver-${cambiar ? 'con' : 'sin'}`);
      await tocar('[data-prueba="instr-oferta-si"]');
      afirmar((await ve('.bl-instr')) && (await instr()).etapas.length === 2, 'y vuelve con sus etapas');
    }
  }

  if (PARTE === '' || PARTE === 'estados') {
    await conPlano(carro, 'Carro');
    // I1
    await tocar('[data-prueba="planos"]');
    afirmar(await ve('.bl-planos [data-accion="convertirEnKit"]'), 'I1: Planos ofrece «Convertir en kit»');
    await foto('I1');
    await tocar('.bl-planos [data-accion="convertirEnKit"]');
    await hasta('.bl-instr');
    await esperar(500);
    // I3
    const van = (await etapas()).map((e) => [e.nombre, e.piezas.length]);
    afirmar(JSON.stringify(van) === '[["Etapa 1",6],["Etapa 2",6]]', `I3: el orden propuesto: ${JSON.stringify(van)}`);
    afirmar((await leer('[data-prueba="instr-cuenta"]')) === '12 piezas · 2 etapas' && /El juego las propone/.test(await leer('.bl-instr-intro')), 'I3: la cuenta y la línea que lo explica');
    const nivel = await page.evaluate(primerNivel);
    afirmar(nivel.length <= TOPE.primerNivel, `I3: ${nivel.length} entradas de primer nivel (tope ${TOPE.primerNivel}): ${nivel.join(', ')}`);
    await foto('I3');
    // I4: tocar la batería, en la escena.
    await tocar('[data-instr-abrir="1"]');
    await esperar(500);
    afirmar((await instr()).puestas.length === 6, 'con la etapa 2 abierta, las 6 de la 1 están puestas');
    await tocarEn(await enPantalla(bateria));
    afirmar((await instr()).elegida === bateria, 'I4: tocar la batería en la escena la elige');
    afirmar((await ve('.bl-instr [aria-pressed="true"]')) && (await page.locator('.bl-lugar-aro >> visible=true').count()) === 1, 'I4: su fila queda marcada, con su halo en la escena');
    afirmar((await page.locator('[data-instr-boton] >> visible=true').count()) === 4 && (await page.getAttribute('[data-instr-boton="siguiente"]', 'title')) === 'Ya está en la última etapa.', 'I4: 4 botones, y «Etapa siguiente» apagado con su porqué');
    const n4 = await page.evaluate(primerNivel);
    afirmar(n4.length <= TOPE.primerNivel + 5, `I4: con una pieza elegida se suman sus 4 botones y su ✕: ${n4.length}`);
    await foto('I4');
    // Con las teclas
    await tecla('Comma');
    afirmar((await etapas())[0].piezas.includes(bateria) && (await instr()).abierta === 0, 'la coma la pasa a la etapa 1');
    await tecla('Period');
    afirmar((await etapas())[1].piezas[0] === bateria, 'el punto la devuelve a la 2');
    await tecla('Control+KeyZ');
    await tecla('Control+KeyZ');
    afirmar(JSON.stringify((await etapas()).map((e) => [e.nombre, e.piezas.length])) === JSON.stringify(van), 'cada cambio es un paso de Deshacer');
    // I5
    const asa = `[data-instr-pieza="${bateria}"] [data-instr-asa]`;
    if (!(await ve(asa))) await tocar('[data-instr-abrir="1"]');
    let medio;
    await arrastrar(await centro(asa), await aEtapa(0), async () => {
      await hasta('[data-instr-cae]');
      medio = await page.evaluate(() => ({ cae: document.querySelector('[data-instr-cae]')?.dataset.instrEtapa, detalle: document.querySelector('[data-instr-detalle]')?.textContent, pieza: document.querySelector('.bl-instr-llevada').getBoundingClientRect().toJSON() }));
      await foto('I5');
    });
    afirmar(medio.cae === '0' && medio.detalle === 'suéltala sobre «Etapa 1» y pasa a la etapa 1', `I5: la etapa que la recibe queda marcada: ${medio.detalle}`);
    afirmar(medio.pieza.width === 52, 'I5: la pieza va en un cuadro de 52 px');
    afirmar((await etapas())[0].piezas.includes(bateria), 'al soltarla pasa a la etapa 1');
    await tecla('Control+KeyZ');
    await tocar('[data-instr-abrir="1"]');
    const alAire = await centro(asa);
    await arrastrar(alAire, { x: t.w / 3, y: alAire.y });
    afirmar((await etapas())[1].piezas.includes(bateria), 'soltarla fuera la deja donde estaba');
    // I6
    const e2 = (await etapas())[1].piezas;
    const ruedas = e2.filter((u) => carro.piezas.find((p) => p.uid === u).tipo.startsWith('rueda'));
    if ((await instr()).elegida !== e2[1]) await tocar(`[data-instr-pieza="${e2[1]}"]`);
    await tocar('[data-instr-boton="partir"]');
    afirmar((await etapas()).length === 3 && /^La etapa 2 se partió en dos/.test((await leer('[data-instr-aviso="partida"] .bl-mesa-aviso__texto')) ?? ''), `I6: ${await leer('[data-instr-aviso="partida"] .bl-mesa-aviso__texto')}`);
    await foto('I6');
    await tocar('[data-instr-aviso="partida"] button');
    afirmar((await etapas()).length === 2 && !(await ve('[data-instr-aviso="partida"]')), 'I6: Deshacer la vuelve a juntar');
    await tecla('Control+KeyY');
    await tocar('[data-instr-boton="juntar"]');
    afirmar((await etapas()).length === 2, '«Juntar etapas» une dos');
    await tecla('Control+KeyZ');
    afirmar((await etapas()).length === 3, 'y se deshace');
    // I7
    await tecla('Escape');
    await tocar('[data-instr-nombrar="0"]');
    afirmar(await ve('.bl-instr input:focus'), 'I7: el lápiz abre el campo con el foco');
    await page.keyboard.type('Otra cosa');
    await foto('I7');
    await tecla('Escape');
    afirmar((await etapas())[0].nombre === 'Etapa 1', 'I7: Esc deja el de antes');
    await tocar('[data-instr-nombrar="0"]');
    await page.fill('.bl-instr input', MALO);
    await tecla('Enter');
    await tocar('[data-instr-nombrar="1"]');
    await page.fill('.bl-instr input', PEOR);
    await tocar('[data-prueba="instr-listo"]');
    const sucio = (caja) => page.evaluate((s) => ({ html: document.querySelectorAll(`${s} b b, ${s} strong b, ${s} span > b > b, ${s} img[src="x"]`).length, xss: window.xss }), caja);
    let s = await sucio('.bl-instr');
    afirmar((await leer('[data-instr-etapa="0"] .bl-instr-textos b')) === MALO && (await leer('[data-instr-etapa="1"] .bl-instr-textos b')) === PEOR && !s.html && !s.xss, 'un nombre con HTML se ve como texto en la lista');
    // I8
    await tocar('[data-instr-abrir="0"]');
    await page.focus('[data-instr-abrir="0"]');
    await tecla('ArrowDown');
    await tecla('ArrowDown');
    afirmar((await instr()).elegida === (await etapas())[0].piezas[1] && (await ve('[data-instr-teclas]')), `I8: ↓ recorre la lista y sale la línea de teclas: ${await leer('[data-instr-teclas]')}`);
    await foto('I8');
    await tecla('Tab');
    await tecla('Escape');
    afirmar((await instr())?.elegida === null, 'I8: Esc suelta la pieza y no sale');
    // I9: las ruedas, primero.
    await tocar('[data-instr-abrir="1"]');
    for (const u of ruedas) {
      if ((await instr()).elegida !== u) {
        const suya = (await etapas()).findIndex((e) => e.piezas.includes(u));
        if ((await instr()).abierta !== suya) await tocar(`[data-instr-abrir="${suya}"]`);
        await tocar(`[data-instr-pieza="${u}"]`);
      }
      await tecla('Comma');
    }
    const pisoA2 = (await etapas())[0].piezas.filter((u) => !ruedas.includes(u));
    for (const u of pisoA2) {
      const suya = (await etapas()).findIndex((e) => e.piezas.includes(u));
      if ((await instr()).abierta !== suya) await tocar(`[data-instr-abrir="${suya}"]`);
      if ((await instr()).elegida !== u) await tocar(`[data-instr-pieza="${u}"]`);
      await tecla('Period');
    }
    await tocar('[data-instr-abrir="0"]');
    if ((await instr()).elegida) await tecla('Escape');
    afirmar(/^Estas 4 ruedas empiezan en el aire/.test((await leer('[data-instr-aviso="aire"] .bl-mesa-aviso__texto')) ?? ''), `I9: ${await leer('[data-instr-aviso="aire"] .bl-mesa-aviso__texto')}`);
    await foto('I9');
    // Se guarda solo, con su foto.
    const [p] = await guardado();
    afirmar(p.foto && JSON.stringify(p.grafo.kit.etapas) === JSON.stringify(await etapas()), 'el plano está al día sin tocar «Guardar»');
    await tocar('[data-instr-aviso="aire"] button');
    afirmar(JSON.stringify((await etapas()).map((e) => [e.nombre, e.piezas.length])) === JSON.stringify(van), 'I9: «Volver al orden propuesto» vuelve a él');
    await tecla('Control+KeyZ');
    await tecla('Control+KeyZ');
    // I10
    await tocar('[data-prueba="instr-mas"]');
    await foto('mas');
    await tocar('[data-prueba="instr-compartir"]');
    await hasta('[data-instr-compartir] input');
    const n = (await etapas()).length;
    afirmar(new RegExp(`con sus ${n} etapas`).test(await leer('[data-prueba="compartir-kit"]')) && (await ve('[data-prueba="compartir-exportar"]')) && (await leer('[data-prueba="compartir-copiar"]')) === 'Copiar enlace', `I10: ${await leer('[data-prueba="compartir-kit"]')}`);
    await foto('I10');
    const enlace = await page.inputValue('[data-prueba="compartir-enlace"]');
    const [bajada] = await Promise.all([page.waitForEvent('download', { timeout: 8000 }), tocar('[data-prueba="compartir-exportar"]')]);
    const archivo = path.join(CAPTURAS, `${t.id}-kit.blocky.json`);
    await bajada.saveAs(archivo);
    await tecla('Escape');
    afirmar(await ve('.bl-instr'), 'Esc cierra Compartir y deja las instrucciones');
    const [suyo, suyas] = [huella(await grafo()), JSON.stringify(await etapas())];
    // Salir
    await tocar('[data-prueba="instr-volver"]');
    afirmar(!(await ve('.bl-instr')) && (await ve('.bl-paleta')) && (await page.evaluate(() => !document.querySelector('#bl-app').dataset.instr)), '◀ Taller vuelve al taller');
    await foto('taller');
    await tocar('[data-prueba="planos"]');
    await hasta('.bl-plano[data-kit]');
    afirmar(!(await ve('.bl-planos [data-accion="convertirEnKit"]')) && (await ve('[data-kit-etapas]')), 'en Planos ya es un kit: ofrece armarlo y ver sus etapas');
    await foto('planos-kit');
    await tocar('[data-kit-etapas]');
    afirmar(JSON.stringify(await etapas()) === suyas && (await ve('.bl-instr')), '«Etapas» las abre como quedaron');
    // El enlace, en un navegador limpio; armado es el mismo, y los nombres no son HTML en el kit.
    await deCero();
    await page.goto('about:blank');
    await cargar(enlace.slice(enlace.indexOf('#')));
    afirmar(await hasta('[data-instr-oferta="armar"]'), `al abrir el enlace: ${await leer('[data-instr-oferta="armar"] .bl-mesa-aviso__texto')}`);
    await foto('enlace');
    afirmar(JSON.stringify(await etapas()) === suyas && huella(await grafo()) === suyo, 'el enlace trae el mismo vehículo con sus etapas');
    await tocar('[data-prueba="instr-oferta-si"]');
    afirmar((await kit())?.hechas === 0, '«Armar por etapas» lo abre desde cero');
    s = await sucio('.bl-kit');
    afirmar((await leer('.bl-kit-etapa span')) === (await page.evaluate((x) => JSON.parse(x)[0].nombre, suyas)) && !s.html && !s.xss, 'en el kit, el nombre con HTML se ve como texto');
    const fin = await armarEntero();
    afirmar(fin?.listo && huella(await grafo()) === suyo, 'y al armarlo da el mismo vehículo');
    // El archivo
    await deCero();
    await tocar('[data-prueba="planos"]');
    await page.setInputFiles('.bl-planos__importar input', archivo);
    afirmar(await hasta('[data-instr-oferta="armar"]'), 'al importar el archivo también se elige');
    await tocar('[data-prueba="instr-oferta-no"]');
    afirmar(!(await ve('[data-instr-oferta]')) && huella(await grafo()) === suyo && JSON.stringify(await etapas()) === suyas, '«Abrir armado» se queda con él, con sus etapas');
    fs.rmSync(archivo);
    // Un vehículo con nombre HTML, en Planos y al compartir.
    await conPlano(carro, PEOR);
    await tocar('[data-prueba="planos"]');
    await tocar('.bl-planos [data-accion="convertirEnKit"]');
    await hasta('.bl-instr');
    const titulo = await leer('[data-prueba="instr-de"]');
    await tocar('[data-prueba="instr-mas"]');
    await tocar('[data-prueba="instr-compartir"]');
    await hasta('[data-instr-compartir] input');
    s = await sucio('body');
    afirmar(titulo === PEOR && (await leer('.bl-compartir h2')) === `Compartir «${PEOR}»` && !s.html && !s.xss, 'un vehículo con nombre HTML se ve como texto en la barra, en Planos y al compartir');
    await tecla('Escape');
    // Deshacer más atrás de la conversión sale con lo de antes; Esc sin nada elegido, también.
    await tecla('Control+KeyZ');
    afirmar(!(await ve('.bl-instr')) && !(await grafo()).kit, 'Deshacer la conversión sale de las instrucciones');
    // Un plano sin piezas no lo ofrece.
    await deCero();
    await tocar('[data-prueba="planos"]');
    await page.fill('[data-prueba="nombre-plano"]', 'Nada');
    await tocar('[data-prueba="guardar-plano"]');
    await hasta('.bl-plano');
    const vacio = (await guardado())[0].grafo.piezas.length;
    afirmar(vacio > 0 || !(await ve('.bl-planos [data-accion="convertirEnKit"]')), `un plano con ${vacio} piezas ${vacio ? 'lo ofrece' : 'no lo ofrece'}`);
  }

  if (PARTE === '' || PARTE === 'conjunto') {
    await deCero();
    await ponerVehiculo(datos.carroConMotor);
    await page.evaluate((c) => window.__blockyInstr.elegirConjunto(c), datos.carroConMotor.conjuntos[0].id);
    await esperar(200);
    await tocar('[data-prueba="ctx-mas"]');
    afirmar(await hasta('[data-accion="convertirEnKit"]'), 'I2: «Más» de un conjunto ofrece «Convertir en kit»');
    await foto('I2');
    await tocar('[data-accion="convertirEnKit"]');
    await hasta('.bl-instr');
    await esperar(600);
    const g = await grafo();
    afirmar(g.piezas.length === datos.carroConMotor.piezas.filter((p) => p.conjunto).length && g.piezas.every((p) => p.conjunto), `el kit es solo ese conjunto: ${g.piezas.length} piezas`);
    await foto('conjunto');
    const motor = huella(g);
    await tocar('[data-prueba="instr-armar"]');
    const fin = await armarEntero();
    afirmar(fin?.listo && huella(await grafo()) === motor, `se arma en la mesa y da el mismo conjunto: ${fin?.hechas} de ${fin?.total}`);
    await foto('conjunto-armado');
    await tocar('[data-prueba="kit-cerrar"]');
    await tocar('[data-prueba="instr-oferta-si"]');
    await tocar('[data-prueba="instr-volver"]');
    afirmar(huella(await grafo()) === huella(datos.carroConMotor) && !(await grafo()).kit, '◀ Taller vuelve al vehículo entero, igual que antes');
    afirmar((await guardado()).some((p) => p.nombre === 'Motor de mi carro' && p.foto && p.grafo.kit), 'y el kit quedó en Planos con el nombre del conjunto y su foto');

    // El vehículo entero: mezcla la mesa y piezas de afuera.
    await conPlano(datos.carroConMotor, 'Carro con motor');
    const antes = huella(await grafo());
    await convertir();
    const l = await etapas();
    const deMotor = l.findIndex((e) => g.piezas && datos.carroConMotor.piezas.find((p) => p.uid === e.piezas[0]).conjunto);
    await tocar(`[data-instr-abrir="${deMotor}"]`);
    await esperar(500);
    await foto('mixto');
    await tocar('[data-instr-pieza]');
    const de = (await instr()).elegida;
    const afuera = deMotor - 1; // la de al lado, que está a la vista
    let detalle;
    await arrastrar(await centro(`[data-instr-pieza="${de}"] [data-instr-asa]`), await aEtapa(afuera), async () => (detalle = await page.evaluate(() => [document.querySelector('[data-instr-cae]') === null, document.querySelector('[data-instr-detalle]')?.textContent])));
    afirmar(detalle[0] && detalle[1] === 'Es del motor: va en una etapa del motor.' && JSON.stringify(await etapas()) === JSON.stringify(l), `una pieza del motor no va con las de afuera: ${detalle[1]}`);
    await tocar('[data-prueba="instr-armar"]');
    const mixto = await armarEntero();
    const igual = huella(await grafo()) === antes;
    console.log(`  · kit mixto: ${mixto?.hechas} de ${mixto?.total}, ${igual ? 'el mismo vehículo' : 'NO es el mismo'}; avisos: ${await leer('.bl-avisos')}`);
    await foto('mixto-armado');
    afirmar(mixto?.listo && igual, 'un kit que mezcla la mesa y piezas de afuera se arma y da el mismo vehículo');
  }

  if (PARTE === '' || PARTE === 'planos') {
    // BL-VR-37: la barra de lo elegido flotaba encima de la hoja de Planos y tapaba sus botones.
    await conPlano({ ...datos.carroConMotor }, 'Con motor');
    await page.evaluate((c) => window.__blockyInstr.elegirConjunto(c), datos.carroConMotor.conjuntos[0].id);
    await hasta('.bl-ctx-caja');
    await tocar('[data-prueba="planos"]');
    const encima = await page.evaluate(() => {
      const c = document.querySelector('[data-prueba="modal-planos"] .bl-modal__caja').getBoundingClientRect();
      const otros = new Set();
      for (let x = c.left + 4; x < c.right; x += 12) for (let y = c.top + 4; y < c.bottom; y += 12) {
        const e = document.elementFromPoint(x, y);
        if (e && !e.closest('.bl-modal')) otros.add(e.className);
      }
      return [...otros];
    });
    afirmar(encima.length === 0, `nada queda encima de la hoja de Planos${encima.length ? `: ${encima.join(', ')}` : ''}`);
  }

  if (PARTE === '' || PARTE === 'guia') {
    // Con las etapas a la vista no hay nada elegido en el taller: la guía del motor calla y Q no pone la pieza que falta.
    const g = datos.carroConMotor;
    const falta = g.piezas.find((p) => /biela/.test(p.tipo)).uid;
    const cojo = { ...g, piezas: g.piezas.filter((p) => p.uid !== falta), uniones: g.uniones.filter((u) => u.a.pieza !== falta && u.b.pieza !== falta) };
    await deCero();
    await ponerVehiculo(cojo);
    await page.evaluate((c) => window.__blockyInstr.elegirConjunto(c), g.conjuntos[0].id);
    await esperar(300);
    afirmar(await ve('.bl-guia'), 'con el motor a medias elegido, la guía del motor se ve en el taller');
    await tocar('[data-prueba="ctx-mas"]');
    await tocar('[data-accion="convertirEnKit"]');
    await hasta('.bl-instr');
    await esperar(500);
    afirmar(!(await ve('.bl-guia')), 'con las etapas a la vista, la guía del motor no');
    await tocar('[data-instr-pieza]');
    afirmar(!(await ve('.bl-guia')), 'ni con una pieza del motor elegida en la lista');
    const antes = (await grafo()).piezas.length;
    await tecla('KeyQ');
    afirmar((await instr()) !== null && (await ve('.bl-instr')) && (await grafo()).piezas.length === antes, `Q no pone nada ni cierra las etapas (${antes} piezas)`);
  }

  if (PARTE === '' || PARTE === 'ritmo') {
    await conPlano(datos.grande, 'Cien piezas');
    await convertir();
    const n = (await etapas()).length;
    const ms = await page.evaluate(async () => {
      const cuadro = () => new Promise((s) => requestAnimationFrame(() => setTimeout(s)));
      const medir = (hacer) => window.__blockyInstr.medir(hacer);
      const r = { abrir: [], pasar: [], elegir: [], arrastrar: [], aislar: [], vista: true };
      const pulsar = (s) => document.querySelector(s).click();
      const etapas = window.__blockyInstr.estado().etapas.length;
      const caja = document.querySelector('.bl-instr-lista');
      const aLaVista = (s) => {
        const [a, b] = [document.querySelector(s).getBoundingClientRect(), caja.getBoundingClientRect()];
        return a.top >= b.top - 1 && a.top < b.bottom - 20;
      };
      for (let v = 0; v < 3; v++) {
        for (let i = 0; i < etapas; i++) {
          r.abrir.push(medir(() => pulsar(`[data-instr-abrir="${i}"]`)));
          r.vista &&= aLaVista('[data-abierta]');
          await cuadro();
          r.elegir.push(medir(() => pulsar('[data-instr-pieza]')));
          for (const b of ['siguiente', 'anterior']) {
            if (document.querySelector(`[data-instr-boton="${b}"]`).getAttribute('aria-disabled')) continue;
            r.pasar.push(medir(() => pulsar(`[data-instr-boton="${b}"]`)));
            r.vista &&= aLaVista('[aria-pressed="true"]');
            await cuadro();
          }
        }
      }
      pulsar('[data-instr-abrir="0"]');
      await cuadro();
      const fila = document.querySelector('[data-instr-pieza] [data-instr-asa]');
      const c = fila.getBoundingClientRect();
      const ev = (tipo, x, y) => new PointerEvent(tipo, { pointerId: 7, pointerType: 'mouse', isPrimary: true, button: 0, bubbles: true, cancelable: true, clientX: x, clientY: y });
      const [x, y] = [c.x + 10, c.y + 10];
      fila.dispatchEvent(ev('pointerdown', x, y));
      window.dispatchEvent(ev('pointermove', x, y + 12));
      const b = caja.getBoundingClientRect();
      for (let i = 0; i < 80; i++) {
        const yy = b.top + ((i * 13) % (b.height + 40));
        r.arrastrar.push(medir(() => window.dispatchEvent(ev('pointermove', x, yy))));
        await cuadro();
      }
      window.dispatchEvent(ev('pointercancel', x, y));
      return r;
    });
    const p90 = (x) => [...x].sort((a, b) => a - b)[Math.floor(x.length * 0.9)];
    for (const [que, k] of [['abrir otra etapa', 'abrir'], ['elegir una pieza', 'elegir'], ['pasarla de etapa', 'pasar'], ['cada movimiento del arrastre', 'arrastrar']]) {
      const [propio, conPagina] = [ms[k].map((x) => x.propio), ms[k].map((x) => x.conPagina)];
      const v = p90(propio);
      afirmar(v <= TOPE.ms, `ritmo, 100 piezas y ${n} etapas: ${que}, p90 ${v.toFixed(1)} ms (tope ${TOPE.ms})`);
      cifras.push(`${t.id}: ${que}, ${ms[k].length} veces: p90 ${v.toFixed(1)} ms, máximo ${Math.max(...propio).toFixed(1)}; con lo que tarda el navegador en medir la página, p90 ${p90(conPagina).toFixed(1)}, máximo ${Math.max(...conPagina).toFixed(1)}`);
    }
    afirmar(ms.vista, 'la etapa abierta y la pieza elegida quedan a la vista en la lista');
    const escena = await page.evaluate(() => window.__blockyInstr.costoEscena());
    cifras.push(`${t.id}: la escena vuelve a armar las piezas puestas en el cuadro siguiente, p90 ${p90(escena).toFixed(1)} ms`);
    await tocar(`[data-instr-abrir="${n - 1}"]`);
    await esperar(400);
    await foto('ritmo');
  }
  const desborda = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  afirmar(!desborda, 'nada se desborda a lo ancho');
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
    const v = await servidor.ssrLoadModule('/tests/unit/instrucciones/ayudas.ts');
    const datos = { carro: v.carro(), carroConMotor: v.carroConMotor(), grande: v.grande() };
    for (const t of TAMANOS) await probar(nav, t, datos);
  } finally {
    await nav.close();
    await servidor.close();
  }
  console.log(`\n${cifras.map((c) => `· ${c}`).join('\n')}`);
  console.log(fallas.length ? `\n${fallas.length} fallas:\n${fallas.map((f) => `- ${f}`).join('\n')}` : '\nTodo pasa.');
  process.exit(fallas.length ? 1 : 0);
})();
