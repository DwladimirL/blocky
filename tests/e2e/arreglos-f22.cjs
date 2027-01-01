// BL-T22-ARREGLOS (F22, criterio 2): un motor suelto se arma tocando, en dos órdenes y con las piezas giradas, sin escribir un número ni usar las asas; cada pieza en 7 pasos o menos.
// Después: hacia dónde mira una pieza (H2), la puerta en la salida de su bisagra (H3), la rueda en un punto cualquiera, también al manejar (H4), la etiqueta de jalar (H5), una pieza bien puesta
// que no vuelve a «Suelta» (H6), lo que dice «Unir aquí» (H7), el diámetro de un agujero dibujado (H2 de F23) y los avisos de la mesa y de lo fijo (H14, H15, H18).
// BL-T22-AJUSTES: también empezando por dos piezas sueltas (biela con cigüeñal; pistón con biela, tocado de un lado y del otro), con ratón, dedo y teclado; «Muñequilla» antes que «Eje» (A2);
// lo que dice el panel sin unir (A3); la guía ofrece «Unir aquí» (A4), y con la biela unida e inclinada el aviso dice qué soltar.
// Un paso es un toque: abrir (1 con teclado; elegir la pieza, abrir el panel y «Relacionar» en el iPad), cada cosa tocada y «Guardar».
// Tamaños: 1280 × 800 con ratón y 1024 × 1366 (iPad Air 13") con toque. Capturas en tests/capturas/arreglos-f22/ (o en CAPTURAS). OSCURO=1, en oscuro.
// Uso: node tests/e2e/arreglos-f22.cjs   (levanta Vite en modo dev; no corre en el CI). SOLO=laptop deja un tamaño y PUERTO=<n> cambia el puerto.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..');
const CAPTURAS = process.env.CAPTURAS ?? path.join(RAIZ, 'tests', 'capturas', 'arreglos-f22');
const PUERTO = Number(process.env.PUERTO ?? 4329);
const TAMANOS = [
  { id: 'laptop-1280x800', w: 1280, h: 800, tactil: false },
  { id: 'ipad-1024x1366', w: 1024, h: 1366, tactil: true },
].filter((t) => !process.env.SOLO || t.id.includes(process.env.SOLO));
const TOPE_PASOS = 7;
const fallas = [];

const PZ = (uid, tipo, posicion, rotacion = [0, 0, 0], mas = {}) => ({ uid, tipo, posicion, rotacion, enGrilla: false, ...mas });
const fija = (uid, a, pa, b, pb) => ({ uid, tipo: 'fija', a: { pieza: a, punto: pa }, b: { pieza: b, punto: pb } });
const GIRADAS = { m2: [[0.2, 0.3, 0.1], [0, 90, 0]], m3: [[-0.16, 0.45, 0.06], [0, 0, 90]], m4: [[-0.13, 0.3, 0.12], [90, 0, 0]] };
const REVUELTAS = { m2: [[0.2, 0.3, 0.1], [35, 0, 0]], m3: [[-0.16, 0.45, 0.06], [60, 0, 0]], m4: [[-0.13, 0.3, 0.12], [0, 90, 90]] };
const ORDENES = [
  { id: 'desde-el-ciguenal', sueltas: GIRADAS, pasos: [['m2', 'Costado redondo', 'm1', 'Apoyo'], ['m3', 'Agujero de abajo', 'm2', 'Muñequilla'], ['m4', 'Costado', 'm1', 'Cilindro'], ['m4', 'Bulón', 'm3', 'Agujero de arriba']] },
  { id: 'desde-el-piston', sueltas: REVUELTAS, pasos: [['m4', 'Costado', 'm1', 'Cilindro'], ['m3', 'Agujero de arriba', 'm4', 'Bulón'], ['m2', 'Costado redondo', 'm1', 'Apoyo'], ['m3', 'Agujero de abajo', 'm2', 'Muñequilla']] },
];
// El quinto dato, si está, es a cuál de las dos se le cuenta el paso (cada relación se cuenta una vez).
ORDENES.push(
  { id: 'biela-con-ciguenal', sueltas: GIRADAS, pasos: [['m3', 'Agujero de abajo', 'm2', 'Muñequilla'], ['m2', 'Costado redondo', 'm1', 'Apoyo'], ['m4', 'Bulón', 'm3', 'Agujero de arriba'], ['m4', 'Costado', 'm1', 'Cilindro']] },
  { id: 'biela-con-piston', sueltas: REVUELTAS, pasos: [['m3', 'Agujero de arriba', 'm4', 'Bulón'], ['m2', 'Costado redondo', 'm1', 'Apoyo'], ['m3', 'Agujero de abajo', 'm2', 'Muñequilla', 'm2'], ['m4', 'Costado', 'm1', 'Cilindro']] },
  { id: 'piston-con-biela', sueltas: GIRADAS, pasos: [['m4', 'Bulón', 'm3', 'Agujero de arriba', 'm3'], ['m2', 'Costado redondo', 'm1', 'Apoyo'], ['m3', 'Agujero de abajo', 'm2', 'Muñequilla', 'm2'], ['m4', 'Costado', 'm1', 'Cilindro']] },
);
// Los mismos, eligiendo con Tab y guardando con Intro.
for (const id of ['desde-el-ciguenal', 'biela-con-ciguenal', 'biela-con-piston', 'piston-con-biela']) ORDENES.push({ ...ORDENES.find((o) => o.id === id), id: `${id}-teclado`, teclado: true });
const LLAMADA = { m1: 'Bloque de motor', m2: 'Cigüeñal', m3: 'Biela', m4: 'Pistón de motor' };
const NOMBRE = { m2: 'cigüeñal', m3: 'biela', m4: 'pistón' };

async function probar(nav, t) {
  console.log(`\n— ${t.id} (${t.tactil ? 'toque' : 'ratón'}) —`);
  const afirmar = (cond, msg) => {
    if (!cond) fallas.push(`${t.id}: ${msg}`);
    console.log(`  ${cond ? '✓' : '✗'} ${msg}`);
  };
  /** Una parte que se corta no se lleva a las demás. */
  const parte = async (nombre, f) => {
    if (process.env.PARTE && !nombre.startsWith(process.env.PARTE)) return;
    await f().catch(async (e) => (await foto(`corte-${nombre}`), afirmar(false, `${nombre}: se cortó: ${e.message.split('\n')[0]}`)));
  };
  const ctx = await nav.newContext({ viewport: { width: t.w, height: t.h }, hasTouch: t.tactil, isMobile: t.tactil, deviceScaleFactor: Number(process.env.ESCALA ?? 1), colorScheme: process.env.OSCURO ? 'dark' : 'light' });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  const errores = [];
  page.on('pageerror', (e) => errores.push(e.message));
  page.on('console', (m) => m.type() === 'error' && !m.location().url.includes('favicon') && errores.push(`${m.text()} ${m.location().url}`));

  const esperar = (ms) => page.waitForTimeout(ms);
  const foto = (n) => page.screenshot({ path: path.join(CAPTURAS, `${t.id}${process.env.OSCURO ? '-oscuro' : ''}-${n}.jpg`), type: 'jpeg', quality: 75 });
  const ve = (s) => page.evaluate((x) => [...document.querySelectorAll(x)].some((e) => e.checkVisibility()), s);
  const hasta = (s, ms = 4000) => page.waitForFunction((x) => [...document.querySelectorAll(x)].some((e) => e.checkVisibility()), s, { timeout: ms }).then(() => true, () => false);
  const leer = (s) => page.evaluate((x) => [...document.querySelectorAll(x)].filter((e) => e.checkVisibility()).map((e) => e.innerText.replace(/\s+/g, ' ').trim()).join(' ‖ ') || '', s);
  const avisos = () => leer('.bl-aviso, [data-prueba="aviso"], [role="status"], [role="alert"]');
  const grafo = () => page.evaluate(() => window.__blocky.estado().grafo);
  const pose = async (uid) => (await grafo()).piezas.find((p) => p.uid === uid);
  const en = async ({ x, y }) => {
    if (t.tactil) await page.touchscreen.tap(x, y);
    else await page.mouse.click(x, y);
    await esperar(300);
  };
  /** Un botón: a la vista, y nada lo tapa. */
  const tocar = async (s) => {
    const l = page.locator(`${s} >> visible=true`).first();
    if (!(await hasta(s))) throw new Error(`no está ${s}`);
    if (!t.tactil) await l.click({ timeout: 5000 });
    else {
      await l.scrollIntoViewIfNeeded({ timeout: 5000 });
      const c = await l.boundingBox();
      const q = { x: c.x + c.width / 2, y: c.y + c.height / 2 };
      if (!(await l.evaluate((e, p) => e.contains(document.elementFromPoint(p.x, p.y)), q))) throw new Error(`${s}: algo lo tapa`);
      await page.touchscreen.tap(q.x, q.y);
    }
    await esperar(300);
  };
  const tecla = async (k) => {
    await page.keyboard.press(k);
    await esperar(200);
  };
  const mirar = async (de, a) => {
    await page.evaluate(
      ([d, h]) => {
        const e = window.__blocky.escena;
        e.camaraTaller.position.set(...d);
        e.orbita.target.set(...h);
        e.orbita.update();
      },
      [de, a],
    );
    await esperar(300);
  };
  const VACIO = { version: 1, nombre: 'x', controles: [], cables: [], uniones: [] };
  const poner = async (g) => {
    for (let i = 0; i < 3; i++) await page.keyboard.press('Escape');
    await page.evaluate((x) => window.__blocky.f10.abrirGrafo(x), { ...VACIO, ...g });
    await esperar(500);
  };
  const ejemplo = (id) =>
    page.evaluate(async (i) => {
      const c = await import('/src/catalogo/index.ts');
      return (await import('/src/arranque/ejemplos.ts')).ejemplosDelTaller(c.cargarCatalogo(c.CATALOGO_F13).obtener)[i]();
    }, id);

  // — Tocar por su nombre: el píxel donde el primer resultado del dedo es esa cosa, con la misma cuenta de la app; el toque es de verdad —
  let primero = null;
  const buscar = (uid, nombre, antes) =>
    page.evaluate(
      async ([u, n, antes, dedo]) => {
        const e = await import('/src/editor/relacionar.ts');
        const c = await import('/src/catalogo/index.ts');
        const def = (window.__def ??= c.cargarCatalogo(c.CATALOGO_F13).obtener);
        const { escena } = window.__blocky;
        const g = window.__blocky.estado().grafo;
        const T = escena.orbita.target;
        const lugar = (q, L) => q.origen.map((v, i) => v + q.dir[i] * L);
        const alli = (X, Y, con) => {
          const [r, r2] = [escena.rayoPantalla(X, Y), escena.rayoPantalla(X + (dedo ? 14 : 6), Y)];
          const L = Math.hypot(...r.origen.map((v, i) => v - [T.x, T.y, T.z][i]));
          return e.tocables(g, def, r, { imanM: Math.hypot(...lugar(r, L).map((v, i) => v - lugar(r2, L)[i])), conRedondo: con })[0];
        };
        const con = antes ? (alli(antes.x, antes.y, null) ?? null) : null;
        const p = escena.aPantalla(g.piezas.find((q) => q.uid === u).posicion);
        const v = [];
        for (let dx = -210; dx <= 210; dx += 7) for (let dy = -210; dy <= 210; dy += 7) v.push([dx, dy]);
        v.sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
        const es = (x, y) => {
          const h = alli(x, y, con);
          return h && h.ref.pieza === u && e.nombreDeReferencia(g, def, h.ref, h.hueco).startsWith(n);
        };
        let alBorde = null;
        for (const [dx, dy] of v) {
          const [x, y] = [p.x + dx, p.y + dy];
          if (document.elementFromPoint(x, y) !== escena.lienzo || !es(x, y)) continue;
          // Mejor donde también lo es alrededor: al borde de dos cosas, medio píxel cambia lo tocado.
          if ([[3, 0], [-3, 0], [0, 3], [0, -3]].every(([a, b]) => es(x + a, y + b))) return { x, y };
          alBorde ??= { x, y };
        }
        return alBorde;
      },
      [uid, nombre, antes, t.tactil],
    );
  const pasoDe = () => page.evaluate(() => document.querySelector('.bl-relacionar')?.dataset.paso ?? null);
  const tocaCosa = async (uid, nombre) => {
    const segundo = (await pasoDe()) === '2';
    const p = await buscar(uid, nombre, segundo ? primero : null);
    if (!p) await foto(`sin-${uid}-${nombre}`);
    if (!p) throw new Error(`no hay dónde tocar «${nombre}» de ${uid}`);
    if (!segundo) primero = p;
    if (segundo && !t.tactil) await page.mouse.move(p.x, p.y);
    await en(p);
    await esperar(400);
  };
  /** Un punto de pantalla donde se ve esa pieza. */
  const agarrar = (uid) =>
    page.evaluate((u) => {
      const { escena, enPantalla } = window.__blocky;
      const c = enPantalla(u);
      for (let r = 0; c && r < 260; r += 4)
        for (let a = 0; a < 24; a++) {
          const [x, y] = [c.x + r * Math.cos((a * Math.PI) / 12), c.y + r * Math.sin((a * Math.PI) / 12)];
          if (document.elementFromPoint(x, y) === escena.lienzo && !escena.asaBajo(x, y) && escena.raycastPiezas(x, y)?.pieza === u) return { x, y };
        }
      return null;
    }, uid);
  const elegir = async (uid) => {
    const p = await agarrar(uid);
    if (!p) throw new Error(`no se ve ${uid}`);
    await en(p);
    await esperar(300);
    return agarrar(uid);
  };
  const conDedo = (type, ...ps) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: ps.map((p, i) => ({ ...p, id: i + 1 })) });
  /** Jala una pieza ya elegida y la deja agarrada. */
  const jalar = async (p, dx, dy) => {
    if (t.tactil) await conDedo('touchStart', p);
    else {
      await page.mouse.move(p.x, p.y);
      await page.mouse.down();
    }
    for (let i = 1; i <= 8; i++) {
      const q = { x: p.x + (dx * i) / 8, y: p.y + (dy * i) / 8 };
      if (t.tactil) await conDedo('touchMove', q);
      else await page.mouse.move(q.x, q.y);
      await esperar(16);
    }
    await esperar(200);
  };
  const soltar = async () => {
    if (t.tactil) await conDedo('touchEnd');
    else await page.mouse.up();
    await esperar(250);
  };
  /** Cómo se dibuja ahora una pieza: su lugar y su giro. */
  const dibujada = (uid) =>
    page.evaluate((u) => {
      let r = null;
      window.__blocky.escena.grupoTaller.traverse((o) => o.userData?.uid === u && (r ??= [...o.position.toArray(), ...o.quaternion.toArray()]));
      return r;
    }, uid);
  const seMovio = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i]))) > 0.004;

  let pasos = 0;
  const abrirHerramienta = async (uid) => {
    if (!t.tactil) {
      await page.evaluate(() => window.__blocky.escena.lienzo.focus());
      await tecla('Shift+KeyX');
      pasos++;
      return;
    }
    await elegir(uid);
    pasos++;
    if (!(await ve('[data-prueba="seccion-relacionar"]'))) {
      await tocar('.bl-stats__titulo');
      pasos++;
    }
    await tocar('[data-prueba="seccion-relacionar"]');
    pasos++;
  };
  const relacionar = async (u, a, v, b, tipo) => {
    await tocaCosa(u, a);
    await tocaCosa(v, b);
    pasos += 2;
    if (tipo) {
      await tocar(`[data-tipo="${tipo}"]`);
      pasos++;
    }
  };
  /** Lo mismo con Tab (Mayús + Tab hacia atrás) e Intro: elegir una cosa es un paso, como en la revisión de la puerta. */
  const conTeclas = async (u, a, v, b) => {
    for (const [uid, nombre] of [[u, a], [v, b]]) {
      let esta = false;
      for (let i = 0; i < 90 && !esta; i++) {
        await page.keyboard.press('Tab');
        await esperar(30);
        const dicho = await leer('.bl-relacionar');
        esta = dicho.includes(`${nombre} · ${LLAMADA[uid]}`) || (nombre === 'Costado redondo' && dicho.includes(`Eje · ${LLAMADA[uid]}`)) || (nombre === 'Costado' && dicho.includes(`Costado redondo · ${LLAMADA[uid]}`));
      }
      if (!esta) throw new Error(`con Tab no sale «${nombre}» de ${uid}: ${await leer('.bl-relacionar')}`);
      await tecla('Enter');
      pasos++;
    }
    await esperar(500);
  };
  const guardar = async () => {
    await tocar('[data-prueba="relacionar-guardar"]');
    pasos++;
  };
  /** Cierra «Relacionar», elige la pieza y toca «Unir aquí». Devuelve lo que se dice. */
  const unirAqui = async (uid) => {
    if (await ve('[data-prueba="relacionar-listo"]')) await tocar('[data-prueba="relacionar-listo"]');
    if (!(await ve('[data-prueba="unir-aqui"]'))) await elegir(uid);
    if (!(await ve('[data-prueba="unir-aqui"]'))) await tocar('.bl-stats__titulo');
    await tocar('[data-prueba="unir-aqui"]');
    return avisos();
  };
  const panelDe = async (uid) => {
    if (await ve('[data-prueba="relacionar-listo"]')) await tocar('[data-prueba="relacionar-listo"]');
    await elegir(uid);
    if (!(await ve('.bl-libertad'))) await tocar('.bl-stats__titulo');
    return leer('.bl-libertad');
  };

  await page.goto(`http://127.0.0.1:${PUERTO}/favicon.svg`);
  await page.evaluate(async () => {
    localStorage.clear();
    for (const { name } of await indexedDB.databases()) indexedDB.deleteDatabase(name);
  });
  errores.length = 0;
  await page.goto(`http://127.0.0.1:${PUERTO}/`);
  await page.waitForFunction(() => !!window.__blocky?.autoguardado, null, { timeout: 90000 });
  await esperar(900);
  if (await ve('[data-prueba="pp-omitir"]')) await tocar('[data-prueba="pp-omitir"]');

  // — H1 y H7: el motor, de sus tres piezas sueltas a moverse —
  for (const o of ORDENES.filter((x) => !x.teclado || !t.tactil))
    await parte(`H1 ${o.id}`, async () => {
      const g = await page.evaluate(async () => (await import('/src/primeros-pasos/kits.ts')).KITS_DE_FABRICA.find((k) => k.id === 'kit-motor').crear());
      const piezas = g.piezas.filter((p) => p.uid === 'm1' || o.sueltas[p.uid]).map(({ conjunto: _, ...p }) => (o.sueltas[p.uid] ? { ...p, posicion: o.sueltas[p.uid][0], rotacion: o.sueltas[p.uid][1] } : p));
      await poner({ piezas });
      await mirar([0.35, 0.9, 0.75], [0, 0.4, 0]);
      await foto(`H1-${o.id}-1-suelto`);
      const cuenta = {};
      pasos = 0;
      await abrirHerramienta(o.pasos[0][0]);
      // Con el dedo, elegir una pieza lleva la cámara a ella: se vuelve a mirar el motor.
      if (t.tactil) await mirar([0.35, 0.9, 0.75], [0, 0.4, 0]);
      for (const [i, [u, a, v, b, cuentaA = u]] of o.pasos.entries()) {
        await (o.teclado ? conTeclas : relacionar)(u, a, v, b);
        if (i === o.pasos.length - 1) await foto(`H1-${o.id}-2-antes-de-guardar`);
        if (o.teclado) {
          await tecla('Enter');
          pasos++;
        } else await guardar();
        cuenta[cuentaA] = (cuenta[cuentaA] ?? 0) + pasos;
        pasos = 0;
      }
      for (const [u, n] of Object.entries(cuenta)) afirmar(n <= TOPE_PASOS, `H1 ${o.id}: ${NOMBRE[u]} en ${n} pasos`);
      let ahora = await grafo();
      afirmar(ahora.relaciones?.length === 4 && ahora.relaciones.every((r) => r.tipo === 'concentrica'), `H1 ${o.id}: cuatro «Mismo eje», y nada más`);
      afirmar(ahora.piezas.every((p) => Math.abs(p.posicion[0]) < 1e-3), `H1 ${o.id}: las tres centradas en su eje`);
      afirmar(ahora.piezas.find((p) => p.uid === 'm4').posicion[1] > 0.44, `H1 ${o.id}: el pistón, dentro de su cilindro`);
      const sinUnir = await panelDe('m1');
      afirmar(sinUnir !== '' && !/Armada|Fija/.test(sinUnir), `A3 ${o.id}: sin unir, el panel no dice «Fija» ni «Armada»: ${sinUnir}`);
      await foto(`H1-${o.id}-2b-sin-unir`);
      afirmar(!/Fija: ya no|Armada/.test(await avisos()), `A3 ${o.id}: el aviso al guardar tampoco`);
      const dicho = await unirAqui(o.id.startsWith('desde') ? 'm4' : 'm1');
      afirmar(/Pistón[^.]*: unida, se desliza/.test(dicho) && /Biela: unida, gira/.test(dicho) && /Cigüeñal: unida, gira/.test(dicho), `H7 ${o.id}: un toque las une y dice qué resultó: ${dicho.slice(0, 160)}`);
      ahora = await grafo();
      afirmar(ahora.uniones.length === 4, `H7 ${o.id}: cuatro uniones con un toque (${ahora.uniones.map((u) => u.tipo).join(', ')})`);
      afirmar(!/plano es de antes/.test(await leer('body')), `H7 ${o.id}: nada dice «el plano es de antes»`);
      await foto(`H1-${o.id}-3-unido`);
      // El bloque se dibuja macizo: para agarrar el pistón, ya armado, se mira a través de él.
      await tecla('Escape');
      await elegir('m1');
      if (!(await ve('[data-prueba="seccion-ver"]'))) await tocar('.bl-stats__titulo');
      if (!(await ve('[data-prueba="ver-transparente"]'))) await tocar('[data-prueba="seccion-ver"]');
      await tocar('[data-prueba="ver-transparente"]');
      const p = await elegir('m4');
      const antes = await Promise.all(['m2', 'm3', 'm4'].map(dibujada));
      await jalar(p, 0, 45);
      const luego = await Promise.all(['m2', 'm3', 'm4'].map(dibujada));
      afirmar(antes.every((a, i) => seMovio(a, luego[i])), `H1 ${o.id}: jalar el pistón mueve el cigüeñal y la biela: ${await leer('.bl-mover-etiqueta')}`);
      await foto(`H1-${o.id}-4-jalando`);
      await soltar();
      await tecla('Escape');
      await page.evaluate(() => window.__blocky.escena.lienzo.focus());
      await tecla('Control+KeyZ');
      if ((await grafo()).uniones.length) await tecla('Control+KeyZ');
      afirmar((await grafo()).uniones.length === 0 && (await grafo()).relaciones?.length === 4, `H7 ${o.id}: Deshacer quita las cuatro de una vez`);
    });

  /** El kit con esas piezas sueltas, mirado como en la puerta. */
  const ponerKit = async (sueltas) => {
    const g = await page.evaluate(async () => (await import('/src/primeros-pasos/kits.ts')).KITS_DE_FABRICA.find((k) => k.id === 'kit-motor').crear());
    await poner({ piezas: g.piezas.filter((p) => p.uid === 'm1' || sueltas[p.uid]).map(({ conjunto: _, ...p }) => (sueltas[p.uid] ? { ...p, posicion: sueltas[p.uid][0], rotacion: sueltas[p.uid][1] } : p)) });
    await mirar([0.35, 0.9, 0.75], [0, 0.4, 0]);
  };
  const hacer = async (...pares) => {
    await abrirHerramienta(pares[0][0]);
    if (t.tactil) await mirar([0.35, 0.9, 0.75], [0, 0.4, 0]);
    for (const p of pares) {
      await relacionar(...p);
      await guardar();
    }
  };
  const [C, B, P, V] = [['m2', 'Costado redondo', 'm1', 'Apoyo'], ['m3', 'Agujero de abajo', 'm2', 'Muñequilla'], ['m4', 'Costado', 'm1', 'Cilindro'], ['m4', 'Bulón', 'm3', 'Agujero de arriba']];

  await parte('A2', async () => {
    await ponerKit(GIRADAS);
    await hacer(C);
    await tocaCosa('m3', 'Agujero de abajo');
    // El centro del cigüeñal, donde el dedo va solo.
    const centro = await page.evaluate(() => window.__blocky.escena.aPantalla(window.__blocky.estado().grafo.piezas.find((p) => p.uid === 'm2').posicion));
    await en(centro);
    await esperar(400);
    const uno = await leer('.bl-relacionar');
    afirmar(/Muñequilla · Cigüeñal/.test(uno), `A2: en el centro del cigüeñal sale «Muñequilla»: ${uno.slice(0, 110)}`);
    await foto('A2-munequilla');
    let atras = '';
    for (let i = 0; i < 8 && !/Eje · Cigüeñal/.test(atras); i++) {
      await tocar('[data-prueba="relacionar-atras"]');
      atras = await leer('.bl-relacionar');
    }
    afirmar(/Eje · Cigüeñal/.test(atras), `A2: y «Eje», en «Lo de atrás»`);
    for (let i = 0; i < 3; i++) await tecla('Escape');
  });

  await parte('A4', async () => {
    await ponerKit(REVUELTAS);
    await hacer(B, C, V, P);
    await tocar('[data-prueba="relacionar-listo"]');
    const guardado = await grafo();
    await poner(guardado);
    await esperar(300);
    afirmar(JSON.stringify((await grafo()).piezas) === JSON.stringify(guardado.piezas), 'A4: el plano con relaciones guardadas se abre sin mover ninguna pieza');
    await elegir('m1');
    const guia = await leer('.bl-guia');
    afirmar(/Unir aquí/.test(guia) && !/Quitar/.test(guia), `A4: motor bien puesto y sin unir: ${guia.slice(0, 200)}`);
    await foto('A4-guia');
    if (t.tactil) await tocar('[data-guia="unir-aqui"]');
    else await tecla('KeyQ');
    const dicho = await avisos();
    const g = await grafo();
    afirmar(g.uniones.length === 4 && JSON.stringify(g.piezas.map((p) => p.posicion)) === JSON.stringify(guardado.piezas.map((p) => p.posicion)), `A4: las une donde están, en un toque (${g.uniones.length} uniones): ${dicho.slice(0, 160)}`);
    await foto('A4-unido');
  });

  // Recorrido 6 de la puerta (BL-VR-53): el cigüeñal unido desde la guía en cuanto se pone, y lo demás al final.
  await parte('B1', async () => {
    await ponerKit(GIRADAS);
    await hacer(C);
    await tocar('[data-prueba="relacionar-listo"]');
    await elegir('m1');
    await hasta('[data-guia="unir-aqui"]');
    await tocar('[data-guia="unir-aqui"]');
    afirmar((await grafo()).uniones.length === 1, 'B1: la guía une el cigüeñal');
    await tecla('Escape');
    await hacer(P, V, B);
    afirmar((await ve('.bl-relacionar')) && !(await ve('.bl-mover')), 'B3: con «Relacionar» abierto no sale la barra de jalar encima');
    await tocar('[data-prueba="relacionar-listo"]');
    // El pistón ya está dentro del bloque: se mira a través de él.
    await elegir('m1');
    if (!(await ve('[data-prueba="seccion-ver"]'))) await tocar('.bl-stats__titulo');
    if (!(await ve('[data-prueba="ver-transparente"]'))) await tocar('[data-prueba="seccion-ver"]');
    await tocar('[data-prueba="ver-transparente"]');
    const falta = await panelDe('m4');
    afirmar(falta && !/Armada|Fija/.test(falta), `B1: el pistón todavía no dice «Armada» ni «Fija»: ${falta}`);
    const dicho = await unirAqui('m4');
    const g = await grafo();
    afirmar(g.uniones.length === 4 && new Set(g.uniones.map((u) => [u.a.pieza, u.b.pieza].sort().join())).size === 4, `B1: las cuatro uniones, una por pareja (${g.uniones.length}): ${dicho.slice(0, 160)}`);
    afirmar(/Armada/.test(await panelDe('m4')) && !(await ve('[data-prueba="unir-aqui"]')), 'B1: ahora sí «Armada», y el botón ya no sale');
    await foto('B1-unido');
    const p = await elegir('m4');
    const antes = await Promise.all(['m2', 'm3', 'm4'].map(dibujada));
    await jalar(p, 0, 45);
    const luego = await Promise.all(['m2', 'm3', 'm4'].map(dibujada));
    afirmar(antes.every((x, i) => seMovio(x, luego[i])), 'B1: jalar el pistón gira el cigüeñal');
    await soltar();
    await tecla('Escape');
  });

  await parte('A5', async () => {
    // Recorrido 7 de la puerta: la biela ya unida e inclinada, y después el pistón.
    await ponerKit(GIRADAS);
    await hacer(C, B);
    await unirAqui('m2');
    await tecla('Escape');
    await hacer(P);
    // BL-VR-54: el cigüeñal y la biela, ya unidos, giran hasta recibir el pistón, y el bloque no se mueve.
    const antes = await grafo();
    await relacionar(...V);
    const dicho = await leer('.bl-relacionar');
    afirmar(!/No se puede|ya está unida/.test(dicho), `A1: con la biela unida e inclinada también se puede: ${dicho.slice(0, 200)}`);
    await foto('A1-biela-inclinada');
    await guardar();
    await tocar('[data-prueba="relacionar-listo"]');
    const luego = await grafo();
    const de = (g, uid) => JSON.stringify(g.piezas.find((p) => p.uid === uid));
    afirmar(de(antes, 'm1') === de(luego, 'm1') && de(antes, 'm2') !== de(luego, 'm2') && luego.uniones.length === antes.uniones.length, 'A1: gira el cigüeñal unido, sigue unido y el bloque queda quieto');
    await elegir('m1');
    const pide = await leer('.bl-guia');
    afirmar(/Unir aquí/.test(pide) && !/Falta la culata/.test(pide), `D3: la guía pide unir antes que la culata: ${pide.slice(0, 160)}`);
    // El pistón ya está dentro del bloque: se mira a través de él.
    if (!(await ve('[data-prueba="seccion-ver"]'))) await tocar('.bl-stats__titulo');
    if (!(await ve('[data-prueba="ver-transparente"]'))) await tocar('[data-prueba="seccion-ver"]');
    await tocar('[data-prueba="ver-transparente"]');
    await panelDe('m4');
    const aLaVista = await page.evaluate(() =>
      [...document.querySelectorAll('[data-prueba="unir-aqui"], [data-guia="unir-aqui"]')].some((b) => {
        const r = b.getBoundingClientRect();
        return r.width > 0 && b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
      }),
    );
    afirmar(aLaVista, 'D3: con el pistón elegido, un «Unir aquí» se ve sin deslizar');
    await foto('D3-panel');
  });

  await parte('H2', async () => {
    await poner({ piezas: [PZ('b', 'bloque', [0, 0.25, 0]), PZ('a', 'motor-biela', [0.5, 0.35, 0.2], [0, 0, 0])] });
    await mirar([1.4, 1.5, 1.7], [0.2, 0.3, 0.1]);
    await abrirHerramienta('a');
    await relacionar('a', 'Cara de arriba', 'b', 'Cara de arriba', 'paralela');
    await foto('H2-paralelas');
    await guardar();
    const p = await pose('a');
    afirmar(p.rotacion.every((x) => Math.abs(x) < 0.01), `H2: «Paralelas» no la voltea (giro ${p.rotacion.join(', ')})`);
  });

  await parte('H3', async () => {
    await poner({ piezas: [PZ('b', 'bloque', [0, 0.25, 0]), PZ('h', 'bisagra-motor', [0, 0.625, 0]), PZ('p', 'viga', [0.5, 0.95, 0.1])], uniones: [fija('u1', 'b', 'y+', 'h', 'base')] });
    await mirar([1.7, 2.1, 2.1], [0.2, 0.7, 0]);
    await abrirHerramienta('p');
    await tocaCosa('p', 'Cara de arriba');
    await tocaCosa('h', 'Cara de arriba');
    await guardar();
    const dicho = await unirAqui('p');
    afirmar(/Unida, gira/.test(dicho), `H3 y H7: la puerta sobre su bisagra: ${dicho.slice(0, 120)}`);
    const u = (await grafo()).uniones.filter((x) => x.uid !== 'u1');
    afirmar(u.length === 1 && [u[0].a, u[0].b].some((e) => e.pieza === 'h' && e.punto === 'salida'), `H3: una unión, en la salida (${u.map((x) => `${x.a.pieza}.${x.a.punto}–${x.b.pieza}.${x.b.punto}`).join(', ')})`);
    const q = await elegir('p');
    const antes = await dibujada('p');
    await jalar(q, -90, 25);
    afirmar(seMovio(antes, await dibujada('p')) && /°/.test(await leer('.bl-mover-etiqueta')), `H3: al jalarla gira: ${await leer('.bl-mover-etiqueta')}`);
    await foto('H3-puerta-girando');
    await soltar();
    await tecla('Escape');
  });

  await parte('H4', async () => {
    await poner(await ejemplo('chasis-esculpido'));
    await mirar([3, 1.4, 2.4], [0.3, 0.4, 0.3]);
    const q = await elegir('r1');
    const antes = await dibujada('r1');
    await jalar(q, 10, 60);
    afirmar(seMovio(antes, await dibujada('r1')) && /°/.test(await leer('.bl-mover-etiqueta')), `H4: la rueda en un punto cualquiera gira: ${await leer('.bl-mover-etiqueta')}`);
    await foto('H4-rueda-girando');
    await soltar();
    await tecla('Escape');
    // En la prueba de manejo.
    await page.evaluate(() => window.__blocky.escena.lienzo.focus());
    await tocar('[data-accion="probar"]');
    if (await hasta('[data-prueba="sueltas-probar"], [data-accion="probar-igual"]', 500)) await tocar('[data-prueba="sueltas-probar"], [data-accion="probar-igual"]');
    await page.waitForFunction(() => window.__blocky.estado().modo === 'manejo', null, { timeout: 20000 });
    await page.keyboard.down('KeyW');
    await esperar(2500);
    const kmh = await page.evaluate(() => window.__blocky.estado().telemetria?.velocidadKmh ?? 0);
    await foto('H4-manejando');
    await page.keyboard.up('KeyW');
    afirmar(kmh > 2, `H4: al manejar avanza sobre sus cuatro ruedas: ${kmh.toFixed(1)} km/h`);
    await tecla('Escape');
    await page.waitForFunction(() => window.__blocky.estado().modo === 'taller', null, { timeout: 8000 });
    await esperar(400);
  });

  await parte('H5', async () => {
    await poner(await ejemplo('brazo'));
    await mirar([2, 2.5, 4], [0, 0.9, 0]);
    const q = await elegir('b7');
    await jalar(q, -70, 40);
    const dicho = await leer('.bl-mover-etiqueta');
    afirmar(/−?[1-9]\d*°/.test(dicho), `H5: con varios movimientos libres dice lo que giró: ${dicho}`);
    await foto('H5-brazo');
    await soltar();
    await tecla('Escape');
  });

  await parte('H6', async () => {
    const g = await page.evaluate(async () => (await import('/src/primeros-pasos/kits.ts')).KITS_DE_FABRICA.find((k) => k.id === 'kit-motor').crear());
    await poner({ piezas: g.piezas.filter((p) => ['m1', 'm2', 'm3'].includes(p.uid)).map(({ conjunto: _, ...p }) => (GIRADAS[p.uid] ? { ...p, posicion: GIRADAS[p.uid][0], rotacion: p.uid === 'm2' ? [0, 0, 0] : GIRADAS[p.uid][1] } : p)) });
    await mirar([0.35, 0.9, 0.75], [0, 0.4, 0]);
    await abrirHerramienta('m2');
    await relacionar('m2', 'Cara izquierda', 'm1', 'Cara izquierda', 'distancia');
    await guardar();
    await relacionar('m2', 'Costado redondo', 'm1', 'Apoyo');
    await guardar();
    const como = async () => page.evaluate(async () => {
      const [e, c] = [await import('/src/editor/relacionar.ts'), await import('/src/catalogo/index.ts')];
      return e.comoEsta(window.__blocky.estado().grafo, c.cargarCatalogo(c.CATALOGO_F13).obtener, 'm2').texto;
    });
    const sola = await como();
    await relacionar('m3', 'Agujero de abajo', 'm2', 'Muñequilla');
    await guardar();
    await relacionar('m3', 'Agujero de arriba', 'm1', 'Cilindro', 'paralela');
    if (await ve('[data-prueba="relacionar-guardar"]:not([disabled])')) await guardar();
    afirmar(!/Suelta|cualquier lado/.test(sola + (await como())), `H6: el cigüeñal no queda más suelto al relacionar la biela: «${sola}» → «${await como()}»`);
    await foto('H6-ciguenal');
  });

  await parte('F23', async () => {
    const pieza = await page.evaluate(async () => {
      const [c, m, r, p, h] = await Promise.all(['/src/catalogo/index.ts', '/src/catalogo/malla/index.ts', '/src/catalogo/malla/rasgos/index.ts', '/src/catalogo/malla/pasos/index.ts', '/src/contratos/rasgos.ts'].map((x) => import(x)));
      const uno = { uid: 'a', tipo: 'bloque', posicion: [0, 0.25, 0], rotacion: [0, 0, 0], enGrilla: false };
      const base = m.aMalla(uno, c.cargarCatalogo().obtener('bloque')).malla;
      const cara = r.carasPlanas(base).find((x) => x.plano.normal[2] > 0.99);
      const lista = [
        { id: 'a', tipo: 'dibujo', rasgo: { id: 'a', plano: cara.plano, caras: cara.caras, forma: { tipo: 'circulo', radioMm: 25 }, centroMm: [110, 0], giroGrados: 0, hondoMm: 20, atravesar: true } },
        { id: 'r', tipo: 'repetir', que: 'a', patron: { clase: 'circulo', centroMm: [0, 0, 0], eje: [0, 0, 1], cantidad: 5 } },
      ];
      const { malla } = p.rehacerPasos(base, lista);
      return { ...uno, malla, pasos: { base, lista, huella: h.huellaDeMalla(malla) } };
    });
    await poner({ piezas: [pieza] });
    await mirar([0.25, 0.45, 1.3], [0, 0.25, 0]);
    await page.evaluate(() => window.__blocky.escena.lienzo.focus());
    await tecla('Shift+KeyN');
    // El borde de arriba del agujero que está a +X, tocado en cuatro sitios.
    const leidos = [];
    for (const [dx, dy] of [[0, 0.021], [-0.021, 0], [0, -0.021], [0.015, 0.015]]) {
      await en(await page.evaluate((q) => window.__blocky.escena.aPantalla(q), [0.11 + dx * 1.25, 0.25 + dy * 1.25, 0.25]));
      leidos.push(await leer('.bl-medir'));
      await tecla('Escape');
      if (!(await ve('.bl-medir'))) await tecla('Shift+KeyN');
    }
    await en(await page.evaluate((q) => window.__blocky.escena.aPantalla(q), [0.11, 0.25 + 0.027, 0.25]));
    await foto('F23-diametro');
    const d = leidos.map((x) => /(\d+(?:,\d+)?)\s*mm/.exec(x)?.[1]);
    afirmar(leidos.some((x) => /50(,0)? mm/.test(x)) && leidos.every((x) => !/Diámetro/.test(x) || /50(,0)? mm/.test(x)), `H2 de F23: Ø 50 mm por donde se toque (${d.join(' · ')}): ${leidos[0].slice(0, 110)}`);
    await tecla('Escape');
    await tecla('Escape');
  });

  await parte('H14', async () => {
    // El motor del kit en la mesa, con sus uniones de antes: sale también «Va rígida al manejar».
    const g = await page.evaluate(async () => (await import('/src/primeros-pasos/kits.ts')).KITS_DE_FABRICA.find((k) => k.id === 'kit-motor').crear());
    delete g.kit;
    await poner({ ...g, uniones: g.uniones.map(({ viva: _, ...u }) => u) });
    await mirar([0.6, 0.8, 0.9], [0, 0.4, 0]);
    await elegir('m1');
    await tocar('[data-accion="mesa"]');
    await esperar(800);
    let q = await elegir('m4');
    afirmar((await ve('.bl-mover')) && !(await ve('[data-prueba="mover-relacionar"]')), `H14: en la mesa la barra no ofrece «Relacionar»: ${await leer('.bl-mover')}`);
    await foto('H14-mesa');
    q = await elegir('m1');
    await jalar(q, 40, 30);
    await soltar();
    const [m, v] = await page.evaluate(() => ['.bl-mover[data-estado="fija"]', '.bl-vivos-motivo'].map((s) => [...document.querySelectorAll(s)].find((e) => e.checkVisibility())?.getBoundingClientRect()).map((r) => r && [r.left, r.top, r.right, r.bottom]));
    afirmar(m && v && !(m[0] < v[2] && v[0] < m[2] && m[1] < v[3] && v[1] < m[3]), `H15: «${await leer('.bl-mover')}» y «${(await leer('.bl-vivos-motivo')).slice(0, 40)}…» se leen los dos`);
    await foto('H15-avisos');
  });

  await parte('H18', async () => {
    const contraste = await page.evaluate(() => {
      const marca = document.createElement('div');
      marca.className = 'bl-marca-toque';
      marca.dataset.n = '2';
      marca.textContent = '2';
      document.querySelector('#bl-app').append(marca);
      const e = getComputedStyle(marca);
      const lienzo = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
      const luz = (color) => {
        lienzo.fillStyle = color;
        lienzo.fillRect(0, 0, 1, 1);
        const [r, g, b] = [...lienzo.getImageData(0, 0, 1, 1).data].map((v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      const [a, b] = [luz(e.color), luz(e.backgroundColor)].sort((x, y) => y - x);
      marca.remove();
      return (a + 0.05) / (b + 0.05);
    });
    afirmar(contraste >= 4.5, `H18: el «2» se lee con contraste ${contraste.toFixed(1)}`);
  });

  afirmar(errores.length === 0, `sin errores en la consola ${[...new Set(errores)].slice(0, 3).join(' | ')}`);
  await ctx.close();
}

(async () => {
  fs.mkdirSync(CAPTURAS, { recursive: true });
  const { createServer } = await import('vite');
  const servidor = await createServer({ root: RAIZ, logLevel: 'error', cacheDir: process.env.PUERTO ? path.join(RAIZ, 'node_modules', `.vite-${PUERTO}`) : undefined, server: { port: PUERTO, host: '127.0.0.1', strictPort: true } });
  await servidor.listen();
  const nav = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  try {
    for (const t of TAMANOS) await probar(nav, t).catch((e) => (fallas.push(`${t.id}: se cortó: ${e.message.split('\n')[0]}`), console.log(e.stack)));
  } finally {
    await nav.close();
    await servidor.close();
  }
  console.log(fallas.length ? `\n${fallas.length} fallas:\n${fallas.map((f) => `- ${f}`).join('\n')}` : '\nTodo pasa.');
  process.exit(fallas.length ? 1 : 0);
})();
