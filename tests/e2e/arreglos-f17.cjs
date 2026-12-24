// F17 (BL-T17-ARREGLOS): los seis arreglos de la revisión en vivo (H1 a H6, `BL/revisiones/F17-vivo.md`), como los encontró, y los chicos H8, H11 y H12.
// - Con el dedo en 1024 × 1366 (iPad Air 13" vertical) y con el ratón en 1280 × 800, sobre el `dist/` que haya (hace falta `npx vite build`).
// - Los siete órdenes de armado de la revisión y empezar por cualquier pieza: tocando solo lo que dice la pantalla terminan en «Listo» y giran.
// Uso: node tests/e2e/arreglos-f17.cjs   (no corre en el CI). SOLO=laptop|ipad deja un tamaño; PARTE=h1,h2,h3,h4,h5,h6,ordenes,volante,ritmo unas partes; PUERTO=<n> permite correrlos a la vez;
// CAPTURAS=<carpeta>; DIST=<raíz de otra construcción> repite el recorrido sobre ella, para las capturas de antes.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..');
const DIST = process.env.DIST ?? RAIZ;
const CAPTURAS = process.env.CAPTURAS ?? path.join(RAIZ, 'tests', 'capturas', 'arreglos-f17');
const PUERTO = Number(process.env.PUERTO ?? 4391);
const TAMANOS = [
  { id: 'ipad-1024x1366', w: 1024, h: 1366, tactil: true },
  { id: 'laptop-1280x800', w: 1280, h: 800, tactil: false },
].filter((t) => !process.env.SOLO || t.id.includes(process.env.SOLO));
const PARTES = process.env.PARTE?.split(',') ?? ['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'ordenes', 'volante', 'ritmo'];
const PIEZAS = ['bloque', 'ciguenal', 'biela', 'piston', 'culata'];
const fallas = [];

/** El carro de la revisión, con el motor de fábrica montado y cableado; y con uno grande, que sí anda. */
async function vehiculos() {
  const { createServer } = await import('vite');
  const s = await createServer({ root: RAIZ, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' });
  const { carroChico } = await s.ssrLoadModule('/tests/unit/giro-armado/ayudas.ts');
  const { motorAMano } = await s.ssrLoadModule('/tests/unit/motor-chico/ayudas.ts');
  await s.close();
  const enCarro = (motor) => {
    const { anclaBanco: _a, ...g } = carroChico(motor);
    return { ...g, piezas: g.piezas.map((p) => (/^a[mcdpk]1$/.test(p.uid) ? { ...p, conjunto: 'motor-1' } : p)), conjuntos: [{ id: 'motor-1', nombre: 'Motor de 1 cilindro', posicion: [0, 0, 0], rotacion: [0, 0, 0] }] };
  };
  return { deFabrica: enCarro(motorAMano()), grande: enCarro(motorAMano({ carrera: 120, diametro: 120, largo: 200, alto: 350 })) };
}

async function probar(nav, t, carros) {
  console.log(`\n— ${t.id} (${t.tactil ? 'dedo' : 'ratón'}) —`);
  const afirmar = (cond, msg) => {
    if (!cond) fallas.push(`${t.id}: ${msg}`);
    console.log(`  ${cond ? '✓' : '✗'} ${msg}`);
  };
  const ctx = await nav.newContext({ viewport: { width: t.w, height: t.h }, hasTouch: t.tactil, isMobile: t.tactil, deviceScaleFactor: process.env.CAPTURAS ? 2 : 1, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  const errores = [];
  page.on('pageerror', (e) => errores.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errores.push(m.text()));
  const esperar = (ms) => page.waitForTimeout(ms);
  const grafo = () => page.evaluate(() => window.__blocky.estado().grafo);
  const ve = (s) => page.evaluate((x) => [...document.querySelectorAll(x)].some((e) => e.checkVisibility()), s);
  const leer = (s) => page.evaluate((x) => [...document.querySelectorAll(x)].find((e) => e.checkVisibility())?.innerText.replace(/\s+/g, ' ').trim() ?? '', s);
  const caja = (s) => page.evaluate((x) => {
    const b = [...document.querySelectorAll(x)].find((e) => e.checkVisibility())?.getBoundingClientRect();
    return b ? { left: b.left, top: b.top, right: b.right, bottom: b.bottom } : null;
  }, s);
  const foto = (n) => page.screenshot({ path: path.join(CAPTURAS, `${n}-${t.id}.png`) });
  const tocar = async (s) => {
    const l = page.locator(`${s} >> visible=true`).first();
    await (t.tactil ? l.tap({ timeout: 6000 }) : l.click({ timeout: 6000 }));
    await esperar(250);
  };
  const tocarEn = async (q, abajoPx = 0) => {
    const { x, y } = await page.evaluate((p) => window.__blocky.escena.aPantalla(p), q);
    await (t.tactil ? page.touchscreen.tap(x, y + abajoPx) : page.mouse.click(x, y + abajoPx));
    await esperar(400);
  };
  const tomar = (papel) => tocar(`[data-pieza="motor-${papel}"]`);
  const codigo = () => page.evaluate(() => [...document.querySelectorAll('.bl-mesa-panel .bl-guia')].find((e) => e.checkVisibility())?.dataset.codigo ?? null);
  const guia = () => leer('.bl-mesa-panel .bl-guia-ahora');
  const mano = () => leer('.bl-mano-texto');
  const candidata = () => page.evaluate(() => {
    const c = window.__blocky.estado().candidata;
    return c ? { valida: c.valida, puntos: (c.uniones ?? []).flatMap((u) => [u.a.punto, u.b.punto]) } : null;
  });
  const colocar = async () => {
    if (await ve('[data-mano="colocar"]:not([aria-disabled="true"])')) await tocar('[data-mano="colocar"]');
  };
  const deCero = async (busqueda = '?guia=0') => {
    // Sin el vehículo que dejó guardado la pasada anterior.
    await page.goto(`http://127.0.0.1:${PUERTO}/favicon.svg`);
    await page.evaluate(async () => {
      localStorage.clear();
      for (const { name } of await indexedDB.databases()) indexedDB.deleteDatabase(name);
    });
    await page.goto(`http://127.0.0.1:${PUERTO}/${busqueda}`);
    await page.waitForFunction(() => !!window.__blockyGuia, null, { timeout: 90000 });
    await esperar(700);
  };
  const mesa = async () => {
    await deCero();
    await tocar('[data-pieza="piezas-chicas"]');
  };
  const abrir = async (g, conjunto) => {
    await page.evaluate(([p, m]) => {
      window.__blocky.f10.abrirGrafo({ ...structuredClone(window.__blocky.estado().grafo), conjuntos: undefined, ...p });
      if (m) window.__blockyGuia.abrir(m);
    }, [g, conjunto]);
    await esperar(700);
  };
  const probarVehiculo = async () => {
    await page.keyboard.press('KeyP');
    await page.waitForFunction(() => window.__blocky.estado().modo === 'manejo', null, { timeout: 30000 });
  };
  const alTaller = async () => {
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => window.__blocky.estado().modo === 'taller', null, { timeout: 30000 });
    await esperar(500);
  };
  /** Pone una pieza del motor; si la pantalla dice que antes va otra, la pone primero. */
  const poner = async (papel, otras = 0) => {
    await tomar(papel);
    const antes = /primero va (?:el|la) ([^:]+): tóca/.exec(await mano())?.[1];
    const cual = antes && PIEZAS.find((p) => antes.toLowerCase().startsWith({ bloque: 'bloque', ciguenal: 'cigüeñal', biela: 'biela', piston: 'pistón', culata: 'culata' }[p]));
    if (cual && otras < 4) {
      await poner(cual, otras + 1);
      return poner(papel, otras + 1);
    }
    return colocar();
  };
  /** Sigue el botón de la guía hasta «Listo». Un toque que deja todo igual es un atasco. */
  const seguir = async (tope = 14) => {
    const vistos = [];
    for (let i = 0; i < tope; i++) {
      const c = await codigo();
      if (c === 'listo') return { listo: true, vistos };
      if (c === null || !(await ve('.bl-guia-accion'))) return { listo: false, vistos: [...vistos, `sin botón: ${c} ${await mano()}`] };
      const antes = [await guia(), JSON.stringify(await grafo()), await mano(), await leer('.bl-ctx-nom')].join('|');
      vistos.push(`${c}: ${await leer('.bl-guia-accion')}`);
      await tocar('.bl-guia-accion');
      await colocar();
      if ([await guia(), JSON.stringify(await grafo()), await mano(), await leer('.bl-ctx-nom')].join('|') === antes) return { listo: false, vistos: [...vistos, 'el botón dejó todo igual'] };
    }
    return { listo: false, vistos };
  };
  const gira = async () => {
    await tocar('.bl-guia-accion');
    const ok = await page.waitForFunction(() => window.__blocky.estado().modo === 'manejo' && /([1-9]\d*) rpm/.test([...document.querySelectorAll('.bl-hud, .bl-banco6')].map((e) => e.textContent.replace(/\s+/g, ' ')).join(' ')), null, { timeout: 25000 }).then(() => true, () => false);
    return ok;
  };

  const partes = {
    // H1: «Siguiente» metía la muñequilla en el apoyo y no había salida.
    async h1() {
      await mesa();
      await tomar('bloque');
      await tomar('ciguenal');
      let mal = false;
      for (let i = 0; i < 8 && !mal; i++) {
        mal = (await candidata())?.puntos.includes('munequilla') ?? false;
        if (!mal) await tocar('[data-mano="siguiente"]');
      }
      afirmar(!mal, 'H1: ocho veces «Siguiente» y nunca ofrece la muñequilla en el apoyo');
      await foto('H1-siguiente');
      await tocar('[data-mano="colocar"]');
      for (const p of ['biela', 'piston', 'culata']) await poner(p);
      const g = await grafo();
      // Un motor que ya estaba así: el cigüeñal entra al apoyo por la muñequilla.
      const [bloque, eje] = ['motor-bloque', 'motor-ciguenal'].map((x) => g.piezas.find((p) => p.tipo === x));
      if (!mal) {
        const malo = structuredClone(g);
        const radio = malo.uniones.find((u) => u.a.punto === 'munequilla').ancla[1] - malo.uniones.find((u) => u.b.punto === 'munon').ancla[1];
        malo.piezas.find((p) => p.uid === eje.uid).posicion[1] -= radio;
        malo.uniones = malo.uniones.filter((u) => u.a.punto !== 'munequilla');
        Object.assign(malo.uniones.find((u) => u.b.punto === 'munon'), { b: { pieza: eje.uid, punto: 'munequilla' }, conector: { a: { id: 'apoyo', clase: 'agujero' }, b: { id: 'munequilla', clase: 'eje' } } });
        await abrir(malo, bloque.conjunto);
      }
      const texto = await guia();
      afirmar(/cigüeñal está puesto por la muñequilla/i.test(texto), `H1: la guía lo dice: «${texto}»`);
      await foto('H1-guia');
      const antes = JSON.stringify(await grafo());
      await tocar('.bl-guia-accion');
      const despues = JSON.stringify(await grafo());
      await foto('H1-arreglado');
      if (antes !== despues) await tocar('[data-accion="deshacer"]');
      afirmar(antes !== despues && JSON.stringify(await grafo()) === antes, 'H1: su botón lo pone bien y un solo Deshacer lo quita');
      const r = await seguir();
      afirmar(r.listo && (await gira()), `H1: y sigue hasta «Listo» y gira${r.listo ? '' : ` (${r.vistos.join(' › ')})`}`);
    },

    // H2: la culata pegada al costado contaba.
    async h2() {
      await mesa();
      await tomar('bloque');
      for (const p of ['ciguenal', 'biela', 'piston']) await poner(p);
      await tomar('culata');
      await tocar('[data-mano="siguiente"]');
      await foto('H2-siguiente');
      const c = await candidata();
      afirmar(!!c?.valida && c.puntos.includes('tapa'), 'H2: «Siguiente» con la culata la deja en la tapa');
      await colocar();
      const g = await grafo();
      const uid = (x) => g.piezas.find((p) => p.tipo === `motor-${x}`)?.uid;
      const [bloque, culata] = [uid('bloque'), uid('culata')];
      if (c?.puntos.includes('tapa')) {
        // Una que ya estaba de lado: unida por la cara derecha del bloque.
        const b = g.piezas.find((p) => p.uid === bloque);
        const k = g.piezas.find((p) => p.uid === culata);
        const deLado = {
          ...g,
          piezas: g.piezas.map((p) => (p === k ? { ...p, posicion: [b.posicion[0] + 0.08, k.posicion[1] - 0.13, b.posicion[2]], rotacion: [0, 0, -90] } : p)),
          uniones: g.uniones.map((u) => ([u.a.pieza, u.b.pieza].includes(culata) ? { uid: u.uid, tipo: 'fija', a: { pieza: bloque, punto: 'lado-1' }, b: { pieza: culata, punto: 'base' } } : u)),
        };
        await abrir(deLado, b.conjunto);
      }
      const texto = await guia();
      afirmar(/culata no tapa el cilindro/i.test(texto) && (await codigo()) !== 'listo', `H2: de lado no dice «Listo»: «${texto}»`);
      await foto('H2-de-lado');
      await tocar('.bl-guia-accion');
      await colocar();
      const r = await seguir();
      await foto('H2-puesta');
      afirmar(r.listo && (await gira()), `H2: su botón la pone, y el motor gira${r.listo ? '' : ` (${r.vistos.join(' › ')})`}`);
    },

    // H3: el carro a 1 km/h con el motor de fábrica, sin una palabra.
    async h3() {
      await deCero();
      await abrir(carros.deFabrica);
      const dicho = /Falta fuerza: necesitas [\d ]+ N·m, tienes [\d ]+ N·m/;
      const donde = (sitio) => page.evaluate((s) => [...document.querySelectorAll(s)].filter((e) => e.checkVisibility() && /Falta fuerza/.test(e.innerText)).map((e) => e.innerText.replace(/\s+/g, ' ')).sort((a, b) => a.length - b.length)[0] ?? '', sitio);
      const hoja = await donde('body *');
      afirmar(dicho.test(hoja), `H3: la hoja lo dice: «${hoja.slice(0, 260)}»`);
      await foto('H3-hoja');
      await probarVehiculo();
      await page.keyboard.down('KeyW');
      const sale = await page.waitForFunction(() => /Falta fuerza: necesitas/.test(document.body.innerText), null, { timeout: 25000 }).then(() => true, () => false);
      await esperar(500);
      await foto('H3-manejar');
      const banda = await donde('body *');
      const veces = await page.evaluate(() => document.body.innerText.match(/Falta fuerza/g)?.length ?? 0);
      afirmar(sale && dicho.test(banda) && veces === 1, `H3: al probar también, una sola vez (${veces}): «${banda.slice(0, 260)}»`);
      await page.keyboard.up('KeyW');
      await alTaller();
    },

    // H4: la placa de los primeros pasos tapaba «Colocar».
    async h4() {
      await deCero('?guia=1');
      const pisa = (a, b) => !!a && !!b && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
      for (const [pieza, q] of [['bloque', [0, 0, 0]], ['motor-electrico', [0, 0.5, 0]]]) {
        if (pieza !== 'bloque') await page.evaluate(() => document.querySelector('[data-prueba="guia-siguiente"]')?.click());
        await esperar(400);
        await tocar(`[data-pieza="${pieza}"]`);
        await tocarEn(q, 30);
        const [placa, barra] = [await caja('[data-prueba="guia"]'), await caja('.bl-mano')];
        await foto(`H4-${pieza}`);
        afirmar(!!placa && !pisa(placa, barra), `H4: con ${pieza} en la mano, la placa está y no pisa la barra`);
        if (t.tactil) await tocar('[data-prueba="confirmar"]');
        afirmar((await grafo()).piezas.some((p) => p.tipo === pieza), `H4: y ${pieza} se coloca`);
      }
    },

    // H5 y H8: las marcas de unión rota tapaban el motor, y la placa del daño se quedaba con la cuenta vieja.
    async h5() {
      await deCero();
      await abrir(carros.grande);
      await probarVehiculo();
      const hayMotor = await page.waitForFunction(() => /[1-9]\d* rpm/.test(document.body.innerText.replace(/\s+/g, ' ')), null, { timeout: 15000 }).then(() => true, () => false);
      await page.evaluate(() => window.__blockyDano.golpe('ad1'));
      await esperar(1500);
      await foto('H5-prueba');
      await alTaller();
      const rotas = (await grafo()).uniones.filter((u) => u.rota).length;
      const cuenta = () => page.evaluate(() => /Daño de la prueba[^\n]*/.exec(document.body.innerText)?.[0] ?? '');
      const placa = await cuenta();
      const g = await grafo();
      const { alto } = g.piezas.find((p) => p.uid === 'am1').medidas;
      const lado = () => page.evaluate(() => {
        const r = [];
        const { escena } = window.__blocky;
        escena.scene.traverse((o) => {
          if (o.name !== 'bl-union-rota' || !o.visible) return;
          const c = escena.camaraActual;
          const e = o.matrixWorld.elements;
          const lejos = Math.hypot(e[12] - c.matrixWorld.elements[12], e[13] - c.matrixWorld.elements[13], e[14] - c.matrixWorld.elements[14]);
          r.push({ ladoM: Math.hypot(e[0], e[1], e[2]), px: (Math.hypot(e[0], e[1], e[2]) / (2 * lejos * Math.tan((c.fov * Math.PI) / 360))) * innerHeight });
        });
        return r;
      });
      await esperar(300);
      const enTaller = await lado();
      await foto('H5-taller');
      afirmar(rotas > 0 && enTaller.length === rotas && enTaller.every((m) => m.ladoM <= alto / 3000), `H5: en el taller las ${rotas} marcas miden ${enTaller.map((m) => `${Math.round(m.ladoM * 1000)} mm`).join(' y ')} (tope, un tercio de los ${alto} mm del bloque)`);
      await page.evaluate(() => window.__blockyGuia.abrir('motor-1'));
      await esperar(700);
      const enMesa = await lado();
      await foto('H5-mesa');
      afirmar(enMesa.length === rotas && enMesa.every((m) => m.ladoM <= 0.06 && m.px <= 90), `H5: y en la mesa, ${enMesa.map((m) => `${Math.round(m.px)} px`).join(' y ')} (tope 90)`);
      // H8: «Juntarlas» baja la cuenta.
      await tocar('.bl-guia-accion');
      const quedan = (await grafo()).uniones.filter((u) => u.rota).length;
      const ahora = await cuenta();
      afirmar(quedan < rotas && ahora !== placa && (quedan > 0 ? ahora.includes(`${quedan} uni`) : !/uni/.test(ahora)), `H8: tras juntarla quedan ${quedan} y la placa dice «${ahora}» (antes «${placa}»)`);
      afirmar(hayMotor, 'H5: antes del golpe el motor andaba');
    },

    // H6: empezar por la biela dejaba sin guía y sin poder poner el bloque.
    async h6() {
      await mesa();
      await tomar('biela');
      await foto('H6-biela-en-mano');
      afirmar((await mano()) !== '' || (await guia()) !== '', `H6: con la biela en la mano la pantalla dice cómo seguir: «${(await mano()) || (await guia())}»`);
      await colocar();
      await tomar('piston');
      await colocar();
      await foto('H6-sin-bloque');
      afirmar(/Empieza por el bloque/.test(await guia()), `H6: sin bloque la guía sigue: «${await guia()}»`);
      const antes = (await grafo()).piezas.map((p) => p.uid);
      await tocar('.bl-guia-accion');
      await colocar();
      const g = await grafo();
      afirmar(g.piezas.some((p) => p.tipo === 'motor-bloque') && antes.every((u) => g.piezas.some((p) => p.uid === u)), 'H6: su botón pone el bloque y las piezas de antes siguen');
      await foto('H6-con-bloque');
      const r = await seguir();
      const fin = await grafo();
      afirmar(r.listo && fin.piezas.filter((p) => p.tipo === 'motor-biela').length === 1 && fin.piezas.filter((p) => p.tipo === 'motor-piston').length === 1, `H6: termina en «Listo» con la misma biela y el mismo pistón${r.listo ? '' : ` (${r.vistos.join(' › ')})`}`);
      await foto('H6-listo');
      await tocar('[data-mesa="nombrar"]');
      const campo = await caja('.bl-mesa-nombre input');
      afirmar(!!campo && campo.bottom - campo.top >= 44, `H11: el campo del nombre mide ${campo ? Math.round(campo.bottom - campo.top) : '—'} px`);
      await page.keyboard.press('Enter');
      await esperar(300);
      afirmar(await gira(), 'H6: y gira');
    },

    async ordenes() {
      const ORDENES = [
        ['bloque', 'ciguenal', 'biela', 'piston', 'culata'],
        ['bloque', 'culata', 'ciguenal', 'biela', 'piston'],
        ['bloque', 'ciguenal', 'piston', 'biela', 'culata'],
        ['bloque', 'piston', 'ciguenal', 'biela', 'culata'],
        ['bloque', 'piston', 'culata', 'ciguenal', 'biela'],
        ['bloque', 'culata', 'piston', 'ciguenal', 'biela'],
        ['bloque', 'ciguenal', 'culata', 'piston', 'biela'],
        // Empezar por cualquiera.
        ...['ciguenal', 'biela', 'piston', 'culata'].map((p) => [p, ...PIEZAS.filter((x) => x !== p)]),
      ];
      for (const orden of ORDENES) {
        await mesa();
        for (const p of orden) {
          if (!(await grafo()).piezas.some((x) => x.tipo === `motor-${p}`)) await poner(p);
        }
        const r = await seguir();
        const g = await grafo();
        const una = PIEZAS.every((p) => g.piezas.filter((x) => x.tipo === `motor-${p}`).length === 1);
        if (!r.listo) await foto(`orden-${orden.join('-')}`);
        afirmar(r.listo && una && (await gira()), `orden ${orden.join(', ')}: «Listo», una de cada una y gira${r.vistos.length > 1 || !r.listo ? ` (${r.vistos.join(' › ')})` : ''}`);
      }
    },

    // BL-VR-31: el volante que se puso primero no queda suelto al lado del motor.
    async volante() {
      await mesa();
      await tomar('volante');
      const r = await seguir();
      const unido = (g) => {
        const uid = (tipo) => g.piezas.find((p) => p.tipo === `motor-${tipo}`)?.uid;
        return g.uniones.some((u) => [u.a.pieza, u.b.pieza].includes(uid('volante')) && [u.a.pieza, u.b.pieza].includes(uid('ciguenal')));
      };
      await foto('volante-suelto');
      const antes = await grafo();
      afirmar(r.listo && !unido(antes) && (await ve('[data-guia="unir-volante"]')), `volante primero: «Listo» y la guía ofrece «${await leer('[data-guia="unir-volante"]')}» (${r.vistos.join(' › ')})`);
      await tocar('[data-guia="unir-volante"]');
      const g = await grafo();
      await foto('volante-unido');
      afirmar(unido(g) && g.piezas.length === antes.piezas.length && (await codigo()) === 'listo' && !(await ve('[data-guia="volante"], [data-guia="unir-volante"]')), 'un toque lo une al cigüeñal, sin otro volante, y sigue en «Listo»');
      afirmar(await gira(), 'con el volante unido, gira');
    },

    // La guía con el motor de fábrica y con el tanque puesto (H12): la cámara encuadra el motor.
    async ritmo() {
      await mesa();
      await tomar('bloque');
      for (const p of ['ciguenal', 'biela', 'piston', 'culata']) await poner(p);
      await tocar('.bl-guia-accion');
      const g = await grafo();
      const conjunto = g.piezas.find((p) => p.tipo === 'motor-bloque').conjunto;
      await tocar('[data-prueba="mesa-salir"]');
      await page.evaluate((m) => window.__blockyGuia.abrir(m), conjunto);
      await esperar(900);
      await foto('H12-con-tanque');
      const alto = await page.evaluate(([b]) => {
        const y = (d) => window.__blocky.escena.aPantalla([b.posicion[0], b.posicion[1] + d, b.posicion[2]]).y;
        return Math.abs(y(0.1) - y(-0.1)) / innerHeight;
      }, [g.piezas.find((p) => p.tipo === 'motor-bloque')]);
      afirmar(alto > 0.17, `H12: con el tanque puesto, 200 mm del motor ocupan ${Math.round(alto * 100)} % del alto (al menos 17 %)`);
      const p90 = await page.evaluate(() => {
        const ms = Array.from({ length: 40 }, () => window.__blockyGuia.medir()).sort((a, b) => a - b);
        return ms[Math.floor(ms.length * 0.9)];
      });
      afirmar(p90 <= 8, `la guía se rehace en ${p90.toFixed(1)} ms (p90; tope 8)`);
    },
  };
  for (const n of PARTES) {
    try {
      await partes[n]();
    } catch (e) {
      afirmar(false, `${n}: ${String(e).split('\n')[0]}`);
      await foto(`error-${n}`).catch(() => {});
    }
  }
  afirmar(errores.length === 0, `sin errores de consola${errores.length ? `: ${[...new Set(errores)].slice(0, 3).join(' | ')}` : ''}`);
  await ctx.close();
}

(async () => {
  fs.mkdirSync(CAPTURAS, { recursive: true });
  const { preview } = await import('vite');
  const carros = await vehiculos();
  const servidor = await preview({ root: DIST, logLevel: 'error', preview: { port: PUERTO, strictPort: true, host: '127.0.0.1' } });
  const nav = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  try {
    for (const t of TAMANOS) await probar(nav, t, carros);
  } finally {
    await nav.close();
    await new Promise((r) => servidor.httpServer.close(r));
  }
  console.log(fallas.length ? `\n${fallas.length} fallas:\n- ${fallas.join('\n- ')}` : '\nTodo en verde.');
  process.exit(fallas.length ? 1 : 0);
})();
