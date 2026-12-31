// F23 · BL-T23-ARREGLOS: repite lo que falló en la revisión en vivo de F23 (H1, H3 a H7 y H10), con ratón (1280 × 800) y con dedo (1024 × 1366), y la prueba de salida del rin entera solo con teclado,
// sin poner el foco a mano. Las capturas van en tests/capturas/pasos-f23/arreglos/ (o en CAPTURAS). No corre en el CI.
// Uso: node tests/e2e/arreglos-f23.cjs   (levanta Vite en modo dev; con DIST=<carpeta>, sirve ese build). SOLO=h1,h3,h4,h5,h6,h7,h10; TAM=laptop o vertical; PUERTO=<número>.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..');
const CAPTURAS = path.resolve(process.env.CAPTURAS ?? path.join(RAIZ, 'tests', 'capturas', 'pasos-f23', 'arreglos'));
const PUERTO = Number(process.env.PUERTO ?? 4297);
const URL = `http://127.0.0.1:${PUERTO}/`;
const TAMANOS = { laptop: { viewport: { width: 1280, height: 800 } }, vertical: { viewport: { width: 1024, height: 1366 }, hasTouch: true } };
/** Lo más que puede quedar tomado el hilo principal sin haberlo dicho (ms). */
const TOPE_MS = 100;
const BLOQUE = { uid: 'bloque', tipo: 'bloque', posicion: [0, 0.25, 0], rotacion: [0, 0, 0], enGrilla: true };
const P = (x) => `[data-prueba="${x}"]`;
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const fallas = [];

async function abrir(nav, id, o) {
  const ctx = await nav.newContext({ deviceScaleFactor: 1, ...o });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  const errores = [];
  page.on('pageerror', (e) => errores.push(`${e.message} ${(e.stack ?? '').split('\n')[1] ?? ''}`));
  page.on('console', (m) => m.type() === 'error' && errores.push(m.text()));
  const tactil = !!o.hasTouch;
  const linea = [];
  const t = {
    page,
    tactil,
    linea,
    afirmar(cond, msg) {
      if (!cond) fallas.push(`${id}: ${msg}`);
      linea.push(`  ${cond ? '✓' : '✗'} ${msg}`);
    },
    async ir(ruta = '') {
      await page.goto(URL + ruta);
      await page.waitForFunction(() => !!window.__blocky?.f10, null, { timeout: 90000 });
      await esperar(800);
    },
    async poner(piezas) {
      await page.evaluate((p) => {
        const g = structuredClone(window.__blocky.estado().grafo);
        Object.assign(g, { piezas: p, uniones: [], controles: [] });
        window.__blocky.f10.abrirGrafo(g);
        window.__blocky.f10.ponerEspejo(false);
      }, piezas);
      await esperar(500);
      await page.keyboard.press('Escape');
      await esperar(200);
    },
    foto: (n) => page.screenshot({ path: path.join(CAPTURAS, `${n}-${id.split('-')[1]}.png`) }),
    hay: (s) => page.locator(`${s} >> visible=true`).count(),
    texto: async (s) => ((await t.hay(s)) ? (await page.locator(`${s} >> visible=true`).first().innerText()).replace(/\s+/g, ' ').trim() : null),
    async tocar(s) {
      const l = page.locator(`${s} >> visible=true`).first();
      await (tactil ? l.tap({ timeout: 5000 }) : l.click({ timeout: 5000 }));
      await esperar(200);
    },
    async tocarEn(q) {
      await (tactil ? page.touchscreen.tap(q.x, q.y) : page.mouse.click(q.x, q.y));
      await esperar(300);
    },
    async arrastrar(a, b) {
      const toque = (type, q) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: q ? [{ ...q, id: 1 }] : [] });
      if (tactil) await toque('touchStart', a);
      else (await page.mouse.move(a.x, a.y), await page.mouse.down());
      for (let i = 1; i <= 8; i++) {
        const q = { x: a.x + ((b.x - a.x) * i) / 8, y: a.y + ((b.y - a.y) * i) / 8 };
        await (tactil ? toque('touchMove', q) : page.mouse.move(q.x, q.y));
        await esperar(16);
      }
      await esperar(80);
      await (tactil ? toque('touchEnd') : page.mouse.up());
      await esperar(250);
    },
    async campo(s, v, tecla = 'Tab') {
      await page.locator(`${P(s)} >> visible=true`).first().fill(String(v));
      await page.keyboard.press(tecla);
      await esperar(300);
    },
    async encuadrar() {
      await page.locator(P('encuadrar')).first().click();
      await esperar(700);
    },
    aP: (q) => page.evaluate((x) => window.__blocky.escena.aPantalla(x), q),
    /** Un punto de la cara de costado que mira a la cámara, en mm desde su centro. */
    en: async (a, b) => {
      const c = await page.evaluate(() => window.__blocky.escena.camaraTaller.position.toArray());
      const z = Math.abs(c[2]) >= Math.abs(c[0]);
      return t.aP(z ? [a / 1000, 0.25 + b / 1000, 0.25 * Math.sign(c[2])] : [0.25 * Math.sign(c[0]), 0.25 + b / 1000, a / 1000]);
    },
    async elegir() {
      await page.keyboard.press('Escape');
      await page.keyboard.press('Escape');
      if (!(await t.hay(P('ctx-modelar')))) await t.tocarEn(await t.en(-170, -120));
    },
    lista: () => page.waitForFunction(() => document.querySelector('.bl-operar')?.dataset.estado !== 'calculando', null, { timeout: 30000 }),
    pieza: () => page.evaluate(() => window.__blocky.estado().grafo.piezas.find((p) => p.uid === 'bloque')),
    /** Volumen en litros, triángulos y convexos de la pieza. */
    forma: async () => {
      const m = (await t.pieza()).malla;
      if (!m) return null;
      const v = new Map(m.vertices.map((x) => [x.id, x.p]));
      let [s, tri] = [0, 0];
      for (const { v: ids } of m.caras)
        for (let i = 1; i + 1 < ids.length; i++, tri++) {
          const [a, b, d] = [v.get(ids[0]), v.get(ids[i]), v.get(ids[i + 1])];
          s += a[0] * (b[1] * d[2] - b[2] * d[1]) - a[1] * (b[0] * d[2] - b[2] * d[0]) + a[2] * (b[0] * d[1] - b[1] * d[0]);
        }
      return { litros: s / 6e6, triangulos: tri, convexos: m.convexos?.length ?? 0 };
    },
    async dibujar(forma, a, b, puntos) {
      if (!(await t.hay('.bl-dibujar'))) {
        if (!(await t.hay(P('ctx-dibujar')))) await t.elegir();
        await t.tocar(P('ctx-dibujar'));
      }
      await t.tocar(P(`dib-forma-${forma}`));
      await t.arrastrar(...(puntos ?? [await t.en(...a), await t.en(...b)]));
    },
    async pasos() {
      if (!(await t.hay(P('pasos')))) for (const s of ['.bl-stats__titulo', P('seccion-pasos')]) if (!(await t.hay(P('pasos'))) && (await t.hay(s))) (await t.tocar(s), await esperar(200));
    },
    async vaciar() {
      await t.elegir();
      await t.tocar(P('ctx-modelar'));
      if (!(await t.hay(P('forma-vaciar')))) await t.tocar(P('hoja-pestana-forma'));
      await t.tocar(P('forma-vaciar'));
      await esperar(300);
    },
    /** El rin: un rectángulo girado, un agujero que atraviesa y sus copias. */
    async rin({ cuantos = 5 } = {}) {
      await t.dibujar('rectangulo', [20, -40], [200, 40]);
      await t.tocar(P('dib-girar'));
      await t.lista();
      await t.tocar(P('operar-vuelta-360'));
      await t.lista();
      await t.tocar(`.bl-operar ${P('hoja-pestana-dibujar')}`);
      await esperar(400);
      const p = await t.pieza();
      const l = [0, 1, 2].map((k) => p.malla.vertices.map((x) => x.p[k])).map((x) => [Math.min(...x), Math.max(...x)]);
      const c = [p.posicion[0] + (l[0][0] + l[0][1]) / 2000, p.posicion[1] + l[1][1] / 1000, p.posicion[2] + (l[2][0] + l[2][1]) / 2000];
      await t.encuadrar();
      await t.dibujar('circulo', null, null, [await t.aP([c[0] + 0.11, c[1], c[2]]), await t.aP([c[0] + 0.13, c[1], c[2]])]);
      await t.tocar(P('dib-hundir'));
      await t.tocar(P('dib-atravesar'));
      await esperar(400);
      await t.tocar(P('dib-repetir'));
      await t.lista();
      if (cuantos !== 5) return;
      await t.tocar(P('operar-cantidad-menos'));
      await t.lista();
      await t.tocar(P('operar-listo'));
      await esperar(600);
    },
    /**
     * Lo que tomó el hilo principal mientras `f`: cada tarea larga (las de más de 50 ms, como en la revisión), y si antes de ella ya se veía que se está rehaciendo. Sin tarjeta gráfica, cada cuadro
     * copia el lienzo por la CPU (`Commit`, más de 100 ms): eso no pasa en un equipo con ella, y va aparte en `lienzo`.
     */
    async largas(f, fin) {
      await page.evaluate(() => {
        const e = (window.__largas ??= { dicho: [] });
        e.dicho.length = 0;
        if (e.puesto) return;
        e.puesto = true;
        const mira = () => {
          const v = [...document.querySelectorAll('[data-prueba="pasos-rehaciendo"], [data-prueba="operar-calculando"]')].some((x) => x.checkVisibility());
          if (v) e.dicho.push(performance.now());
          requestAnimationFrame(mira);
        };
        mira();
      });
      await page.context().browser().startTracing(page, { categories: ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'toplevel', 'blink.user_timing'] });
      const marca = await page.evaluate(() => performance.mark('largas-inicio').startTime);
      await f();
      await fin?.();
      await esperar(900);
      const { traceEvents } = JSON.parse((await page.context().browser().stopTracing()).toString());
      const dicho = await page.evaluate(() => window.__largas.dicho);
      const cero = traceEvents.find((x) => x.name === 'largas-inicio');
      if (!cero) throw new Error('la traza no trae su marca');
      const suyas = traceEvents.filter((x) => x.ph === 'X' && x.pid === cero.pid && x.tid === cero.tid);
      return suyas
        .filter((x) => x.name.includes('RunTask') && x.dur > 50000)
        .filter((x, i, l) => !l.some((y, j) => j !== i && y.ts <= x.ts && y.ts + y.dur >= x.ts + x.dur && (j < i || y.dur > x.dur)))
        .map((x) => {
          const lienzo = suyas.filter((y) => y.name === 'Commit' && y.ts >= x.ts && y.ts < x.ts + x.dur).reduce((m, y) => Math.max(m, y.dur), 0);
          const de = marca + (x.ts - cero.ts) / 1000;
          return { ms: Math.round((x.dur - lienzo) / 1000), lienzo: Math.round(lienzo / 1000), dicho: dicho.some((q) => q <= de + 20 && q > de - 1000) };
        });
    },
  };
  await t.ir();
  await t.poner([BLOQUE]);
  await t.encuadrar();
  return { t, cerrar: async () => (t.afirmar(errores.length === 0, `sin errores de consola${errores.length ? `: ${errores[0]}` : ''}`), console.log([`\n— ${id} —`, ...linea].join('\n')), await ctx.close()) };
}

/** Un cubo suelto de 20 cm cae sobre la pieza, en la Prueba de verdad: a qué altura queda (m). */
async function cae(t, foto) {
  const p = await t.pieza();
  await t.ir('?ejemplo=carro');
  // El taller del mundo se carga al usarlo: se abre y se cierra (V).
  await t.page.keyboard.press('v');
  await t.page.waitForFunction(() => !!window.__blockyF12?.modo(), null, { timeout: 15000 });
  await esperar(500);
  await t.page.keyboard.press('v');
  await t.page.waitForFunction(() => window.__blocky.estado().modo === 'taller', null, { timeout: 8000 });
  await esperar(500);
  await t.page.evaluate((x) => {
    const g = window.__blocky.estado().grafo;
    window.__blocky.f10.abrirGrafo({ ...g, piezas: [...g.piezas, x] });
    // Por el editor del escenario, para que además se dibuje.
    window.__blockyF12.modo().editor.ponerElementos([{ id: 'cae', tipo: 'suelto', posicion: [1.3, 1.1, -1], medidas: [0.2, 0.2, 0.2], rotacion: [0, 0, 0], friccion: 0.6, rebote: 0, masaKg: 2, forma: 'caja' }]);
  }, { ...p, uid: 'cajita', posicion: [1.3, 0.25, -1] });
  await esperar(500);
  await t.tocar(P('probar'));
  await esperar(500);
  if (await t.hay(P('aviso-probar-igual'))) await t.tocar(P('aviso-probar-igual'));
  await t.page.waitForFunction(() => window.__blocky.estado().modo === 'manejo', null, { timeout: 8000 });
  await esperar(2500);
  await t.foto(foto);
  return t.page.evaluate(() => window.__blockyF12.poses().find((x) => x.id === 'cae')?.posicion[1]);
}
const cajaHueca = async (t) => {
  await t.vaciar();
  await t.lista();
  await t.tocar(P('operar-listo'));
  await esperar(700);
};
const fila = async (t, paso, cantidad) => {
  await t.tocar(P('dib-repetir'));
  await t.lista();
  await t.tocar(P('operar-tipo-fila'));
  await t.lista();
  if (paso) (await t.campo('operar-paso', paso), await t.lista(), await t.campo('operar-cantidad', cantidad), await t.lista());
};
const peor = (l) => Math.max(0, ...l.filter((x) => !x.dicho).map((x) => x.ms));
const enLista = (l) => l.map((x) => `${x.ms}${x.lienzo ? ` + ${x.lienzo} de copiar el lienzo` : ''}${x.dicho ? ' (avisado)' : ''}`).join(', ') || 'ninguna de más de 50';

const CASOS = {
  /** H1: la caja con ventana y el rin con agujeros chocan huecos, y se dice qué no cuenta. */
  async h1(t) {
    await cajaHueca(t);
    await t.dibujar('circulo', [0, 0], [60, 0]);
    await t.tocar(P('dib-hundir'));
    await t.tocar(P('dib-atravesar'));
    await esperar(500);
    await t.tocar(P('dib-listo'));
    // El choque de siempre llega un rato después; el de una pieza hueca, enseguida.
    await esperar(4000);
    await t.foto('h1-caja-ventana');
    const f = await t.forma();
    const y = await cae(t, 'h1-prueba');
    t.afirmar(y !== undefined && y < 0.35, `H1: el cubo cae dentro de la caja con ventana (queda a ${y?.toFixed(2)} m; encima serían 0,60; ${f.convexos} piezas de choque)`);
    await t.ir();
    await t.poner([BLOQUE]);
    await t.encuadrar();
    await t.rin();
    await esperar(4000);
    const r = await t.forma();
    t.afirmar(r.convexos >= 1, `H1: el rin con cinco agujeros choca con ${r.convexos} piezas`);
    await t.pasos();
    await t.foto('h1-rin');
    const dice = await t.texto(P('pasos-choque'));
    t.afirmar(/no cuentan/.test(dice ?? '') && !/tope de triángulos/.test(await t.page.evaluate(() => document.body.innerText)), `H1: el panel dice «${dice}»`);
  },

  /** H3: cambiar el primer agujero del rin no congela sin decirlo. */
  async h3(t) {
    await t.rin();
    await esperar(1500);
    await t.pasos();
    if (!(await t.hay(P('paso-ancho-mas')))) await t.tocar(P('panel-paso-2'));
    // Cinco cambios, y manda el de en medio: la traza y el resto de la máquina mueven cada uno unos 10 ms.
    const peores = [];
    for (let i = 0; i < 5; i++) {
      const antes = await t.forma();
      const l = await t.largas(() => t.page.locator(P('paso-ancho-mas')).first().click());
      if (i === 0) await t.foto('h3-rin-cambiado');
      if (!((await t.forma()).litros < antes.litros)) t.afirmar(false, 'H3: el agujero no cambió');
      peores.push(peor(l));
    }
    t.afirmar([...peores].sort((a, b) => a - b)[2] <= TOPE_MS, `H3: la tarea más larga sin avisar en cinco cambios: ${peores.join(', ')} ms`);
  },

  /** H4: la prueba de salida del rin, entera con el teclado, y Vaciar. Nunca se pone el foco a mano. */
  async h4(t) {
    const k = t.page.keyboard;
    const enQue = () => t.page.evaluate(() => (document.activeElement.dataset.prueba ?? document.activeElement.id) || document.activeElement.tagName);
    let tabs = 0;
    /** Con Tab, como quien juega: hasta el control, y Intro. */
    const ir = async (que, tecla = 'Enter') => {
      let n = 0;
      while ((await enQue()) !== que && n < 60) (await k.press('Tab'), n++);
      tabs += n;
      const llego = (await enQue()) === que;
      t.afirmar(llego, `H4: con Tab se llega a «${que}» (${n})`);
      if (!llego) throw new Error(`no se llega a ${que}`);
      if (tecla) (await k.press(tecla), await esperar(300), await t.lista().catch(() => {}));
    };
    const pulsar = async (...xs) => {
      for (const x of xs) (await k.press(x), await esperar(200));
    };
    await t.elegir();
    await pulsar('e', 'ArrowRight', 'Enter');
    t.afirmar((await enQue()).startsWith('dib-asa-'), 'H4: el dibujo recién puesto deja el foco en un asa');
    // Con dedo no se pinta la línea de teclas.
    if (!t.tactil) t.afirmar(/Tab.*Girar, Repetir/.test(await t.texto(P('dib-teclas'))), `H4: se ve cómo («${await t.texto(P('dib-teclas'))}»)`);
    await t.foto('h4-teclas');
    // A la hoja y de vuelta.
    while ((await enQue()).startsWith('dib-asa-')) await k.press('Tab');
    const primero = await enQue();
    await k.press('Shift+Tab');
    t.afirmar((await enQue()).startsWith('dib-asa-'), `H4: de la última asa a la hoja («${primero}»), y Mayús + Tab vuelve`);
    await ir('dib-girar');
    await ir('operar-vuelta-360');
    await ir('operar-listo');
    await esperar(400);
    // El agujero: C pasa de cara hasta la de arriba, Intro lo pone y las flechas lo llevan a su sitio.
    if (!(await t.hay('.bl-dibujar'))) await pulsar('e');
    await pulsar('c', 'c', 'ArrowLeft', 'Enter', ...Array(6).fill('Alt+ArrowDown'), 'Shift+ArrowUp', ']');
    await ir('dib-atravesar');
    await ir('dib-repetir');
    await ir('operar-cantidad-menos');
    await ir('operar-listo');
    await esperar(500);
    const tipos = (await t.pieza()).pasos?.lista.map((x) => x.tipo).join();
    t.afirmar(tipos === 'girar,dibujo,repetir', `H4: el rin queda con sus tres pasos (${tipos})`);
    const antes = await t.forma();
    await ir('panel-paso-2');
    await ir('paso-ancho-mas');
    await esperar(600);
    await t.foto('h4-salida-teclado');
    const d = await t.forma();
    t.afirmar(d.litros < antes.litros, `H4: el primero cambia los cinco, solo con teclado (${antes.litros.toFixed(2)} → ${d.litros.toFixed(2)} L; ${tabs} Tab en total)`);
    // Vaciar.
    await t.poner([BLOQUE]);
    await t.elegir();
    await ir('ctx-modelar');
    await ir('forma-vaciar');
    await ir('operar-listo');
    await esperar(400);
    t.afirmar((await t.pieza()).pasos?.lista[0]?.tipo === 'vaciar', 'H4: Vaciar, solo con teclado');
  },

  /** H5: cinco agujeros ciegos en fila y después Vaciar. */
  async h5(t) {
    await t.dibujar('circulo', [-120, 90], [-105, 90]);
    await t.campo('dib-campo-ancho', 30, 'Enter');
    await t.tocar(P('dib-hundir'));
    await esperar(300);
    await fila(t, 45, 5);
    await t.tocar(P('operar-listo'));
    await esperar(500);
    const antes = await t.forma();
    await t.vaciar();
    await t.lista();
    const abre = await t.hay('.bl-operar');
    await t.foto('h5-vaciar');
    const max = await t.texto(P('operar-maximo'));
    if (abre) (await t.tocar(P('operar-listo')), await esperar(900));
    const d = await t.forma();
    // Antes dejaba 7 mm: una lámina, o nada.
    t.afirmar(abre > 0 && Number.parseInt(max) >= 20 && d.litros < antes.litros * 0.6, `H5: con cinco Ø 30 en fila, Vaciar abre (pared hasta ${max}) y quita material (${antes.litros.toFixed(0)} → ${d.litros.toFixed(0)} L, ${d.convexos} piezas de choque)`);
    await t.foto('h5-vaciada');
  },

  /** H6: pasar el tope de triángulos y romper el borde. */
  async h6(t) {
    for (const y of [200, 150]) {
      await t.dibujar('circulo', [-200, y], [-188, y]);
      await t.tocar(P('dib-hundir'));
      await esperar(300);
      if (y === 200) {
        await fila(t, 30, 14);
        await t.tocar(P('operar-listo'));
        await esperar(500);
      }
    }
    await fila(t, 30, 2);
    // La primera vista previa compila sus sombreadores (una vez por sesión): se deja pasar para medir la búsqueda.
    await t.campo('operar-cantidad', 3);
    await t.lista();
    await esperar(500);
    const l = await t.largas(() => t.campo('operar-cantidad', 14), t.lista);
    const dice = await t.texto(P('operar-motivo'));
    await t.foto('h6-tope');
    const n = Number(/: caben (\d+)/.exec(dice ?? '')?.[1]);
    t.afirmar(n >= 2 && n < 14, `H6: «${dice}»`);
    t.afirmar(Math.max(0, ...l.map((x) => x.ms)) <= TOPE_MS, `H6: buscar cuántas caben, tareas largas: ${enLista(l)}`);
    t.afirmar((await t.page.locator(P('operar-cantidad')).inputValue()) === String(n) && !(await t.page.locator(P('operar-listo')).getAttribute('aria-disabled')), `H6: queda en ${n}, que sí sale, con «Listo» encendido`);
    await t.tocar(P('operar-listo'));
    await esperar(600);
    t.afirmar((await t.forma()).triangulos <= 3072, `H6: se aplica (${(await t.forma()).triangulos} triángulos)`);
    // Muchas copias en el rin: rompen la cara.
    await t.poner([BLOQUE]);
    await t.encuadrar();
    await t.rin({ cuantos: 6 });
    // Mientras busca, «Listo» no se puede tocar.
    await t.page.evaluate(() => {
      window.__apagado = [];
      new MutationObserver(() => {
        const b = document.querySelector('[data-prueba="operar-listo"]');
        if (b?.getAttribute('aria-disabled') === 'true') window.__apagado.push(b.title);
      }).observe(document.body, { subtree: true, childList: true, attributes: true });
    });
    await t.campo('operar-cantidad', 64);
    await t.lista();
    const dos = await t.texto(P('operar-motivo'));
    await t.foto('h6-rin');
    const vale = await t.page.evaluate(() => document.querySelector('[data-prueba="operar-listo"]').getAttribute('aria-disabled'));
    t.afirmar(/caben \d+/.test(dos ?? '') && vale !== 'true', `H6: en el rin, «${dos}»`);
  },

  /** H7: Ctrl + Z después de escribir la medida de un paso. */
  async h7(t) {
    await t.dibujar('circulo', [0, 0], [60, 0]);
    await t.tocar(P('dib-hundir'));
    await esperar(300);
    await t.tocar(P('dib-listo'));
    await t.pasos();
    if (!(await t.hay(P('paso-ancho')))) await t.tocar(P('panel-paso-1'));
    const radio = async () => (await t.pieza()).pasos?.lista[0].rasgo.forma.radioMm ?? (await t.pieza()).rasgos?.lista[0].forma.radioMm;
    const r0 = await radio();
    await t.campo('paso-ancho', 200, 'Enter');
    const r1 = await radio();
    await t.page.keyboard.press('Control+z');
    await esperar(400);
    const r2 = await radio();
    t.afirmar(r1 === 100 && r2 === r0, `H7: escribir 200 e Intro, y Ctrl + Z lo deshace (Ø ${2 * r0} → ${2 * r1} → ${2 * r2})`);
    await t.foto('h7-deshecho');
  },

  /** H10: un círculo girado, contra la fórmula de la rosca. */
  async h10(t) {
    await t.dibujar('circulo', [-130, 0], [-115, 0]);
    await t.campo('dib-campo-ancho', 30, 'Enter');
    await t.tocar(P('dib-girar'));
    await t.lista();
    await t.tocar(P('operar-vuelta-360'));
    await t.lista();
    const o = await t.texto(P('operar-diametro'));
    await t.foto('h10-rosca');
    await t.tocar(P('operar-listo'));
    await esperar(600);
    const f = await t.forma();
    const p = (await t.pieza()).pasos.lista[0];
    // El eje y el centro del hilo, del propio paso.
    const c = [0, 1].map((k) => (Math.min(...p.perfilMm.map((q) => q[k])) + Math.max(...p.perfilMm.map((q) => q[k]))) / 2);
    const d = p.eje.direccion;
    const a = Math.abs((c[0] - p.eje.puntoMm[0]) * d[1] - (c[1] - p.eje.puntoMm[1]) * d[0]) / Math.hypot(...d);
    const v = (2 * Math.PI ** 2 * a * 15 * 15) / 1e6;
    t.afirmar(Math.abs(f.litros / v - 1) <= 0.02 && f.triangulos <= 3072, `H10: la rosca (${o}) mide ${f.litros.toFixed(3)} L y la fórmula da ${v.toFixed(3)}: ${((f.litros / v - 1) * 100).toFixed(2)} %, con ${f.triangulos} triángulos`);
  },
};

(async () => {
  const solo = process.env.SOLO?.split(',') ?? Object.keys(CASOS);
  const tams = process.env.TAM?.split(',') ?? Object.keys(TAMANOS);
  const raros = [...solo.filter((x) => !CASOS[x]), ...tams.filter((x) => !TAMANOS[x])];
  if (raros.length) (console.error(`No existe: ${raros.join(', ')}`), process.exit(1));
  fs.mkdirSync(CAPTURAS, { recursive: true });
  const { createServer, preview } = await import('vite');
  const donde = { port: PUERTO, strictPort: true, host: '127.0.0.1' };
  const sv = process.env.DIST
    ? await preview({ root: RAIZ, logLevel: 'error', build: { outDir: path.resolve(process.env.DIST) }, preview: donde })
    : await createServer({ root: RAIZ, logLevel: 'error', server: donde }).then((x) => x.listen());
  const nav = await chromium.launch();
  // De una en una: se mide cuánto queda tomado el hilo principal.
  for (const tam of tams)
    for (const caso of solo) {
      const { t, cerrar } = await abrir(nav, `${caso}-${tam}`, TAMANOS[tam]);
      try {
        await CASOS[caso](t);
      } catch (e) {
        t.afirmar(false, `se cortó: ${e.message.split('\n')[0]}`);
        await t.foto(`${caso}-corte`).catch(() => {});
      }
      await cerrar();
    }
  await nav.close();
  await sv.close();
  console.log(fallas.length ? `\n${fallas.length} fallas` : '\n✓ arreglos-f23: todo en verde');
  process.exit(fallas.length ? 1 : 0);
})();
