// F23 · Pasos de la pieza y medidas del dibujo (BL-T23-PASOS, `PasosPieza.md` y `DibujoConMedidas.md`). Con ratón (1280 × 800), con dedo (1366 × 1024 y 1024 × 1366) y solo con teclado, en
// oscuro: los estados PP1–PP9 y DM1–DM7, y la prueba de salida de F23: un rin girado con un agujero repetido cinco veces; al cambiar el primero cambian los cinco, sin escribir un número. Mide las
// zonas de toque y junta los errores de la página. Capturas en tests/capturas/pasos-f23/. No corre en el CI.
// Uso: node tests/e2e/pasos-f23.cjs   (levanta Vite en modo dev; con DIST=<carpeta>, sirve ese build). SOLO=raton, raton-medidas, horizontal, horizontal-medidas, vertical, vertical-medidas,
// teclado, lento o telefono; PUERTO=<número>, para correr varias partes a la vez.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..');
const CAPTURAS = path.join(RAIZ, 'tests', 'capturas', 'pasos-f23');
const PUERTO = Number(process.env.PUERTO ?? 4283);
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const fallas = [];
let corridas = 0;
function afirmar(cond, msg) {
  if (!cond) fallas.push(msg);
  console.log(`  ${cond ? '✓' : '✗'} ${msg}`);
}
const BLOQUE = { uid: 'bloque', tipo: 'bloque', posicion: [0, 0.25, 0], rotacion: [0, 0, 0], enGrilla: true };

async function abrir(nav, id, o, piezas = [BLOQUE], uniones = []) {
  console.log(`\n— ${id} —`);
  const ctx = await nav.newContext({ deviceScaleFactor: 1, ...o });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  const errores = [];
  page.on('pageerror', (e) => errores.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errores.push(m.text()));
  await page.goto(`http://127.0.0.1:${PUERTO}/`);
  await page.waitForFunction(() => !!window.__blocky?.f10, null, { timeout: 90000 });
  await page.waitForFunction(() => window.__blocky.todoCargado(), null, { timeout: 90000 });
  await esperar(800);
  const tactil = !!o.hasTouch;
  const t = {
    page,
    ctx,
    errores,
    tactil,
    async encuadrar() {
      await page.locator('[data-prueba="encuadrar"]').first().click();
      await esperar(700);
    },
    piezas: () => page.evaluate(() => window.__blocky.estado().grafo.piezas),
    grafo: () => page.evaluate(() => window.__blocky.estado().grafo),
    aP: (q) => page.evaluate((x) => window.__blocky.escena.aPantalla(x), q),
    foto: (n) => page.screenshot({ path: path.join(CAPTURAS, `${id}-${n}.png`) }),
    hay: (s) => page.locator(`${s} >> visible=true`).count(),
    texto: async (s) => ((await page.locator(s).count()) ? ((await page.locator(s).first().textContent()) ?? '').trim() : null),
    centro: async (s) => {
      const b = await page.locator(s).first().boundingBox();
      return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    },
    async poner(ps, us = []) {
      await page.evaluate(
        ([p, u]) => {
          const g = structuredClone(window.__blocky.estado().grafo);
          g.piezas = p;
          g.uniones = u;
          g.controles = [];
          window.__blocky.f10.abrirGrafo(g);
          window.__blocky.f10.ponerEspejo(false);
        },
        [ps, us],
      );
      await esperar(700);
      await page.keyboard.press('Escape');
      await esperar(200);
    },
    async tocar(s) {
      const l = page.locator(`${s} >> visible=true`).first();
      if (tactil) await l.tap({ timeout: 5000 });
      else await l.click({ timeout: 5000 });
      await esperar(200);
    },
    async tocarEn(q) {
      if (tactil) await page.touchscreen.tap(q.x, q.y);
      else await page.mouse.click(q.x, q.y);
      await esperar(300);
    },
    async arrastrar(puntos, antesDeSoltar, vuelve = false) {
      const [a, ...resto] = puntos;
      const mover = async (q) => (tactil ? cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ ...q, id: 1 }] }) : page.mouse.move(q.x, q.y));
      if (tactil) await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...a, id: 1 }] });
      else (await page.mouse.move(a.x, a.y), await page.mouse.down());
      let de = a;
      for (const b of resto) {
        for (let i = 1; i <= 8; i++) (await mover({ x: de.x + ((b.x - de.x) * i) / 8, y: de.y + ((b.y - de.y) * i) / 8 }), await esperar(16));
        de = b;
      }
      await esperar(80);
      if (antesDeSoltar) await antesDeSoltar();
      if (vuelve) (await mover(a), await esperar(80));
      if (tactil) await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      else await page.mouse.up();
      await esperar(250);
    },
    lista: () => page.waitForFunction(() => document.querySelector('.bl-operar')?.dataset.estado !== 'calculando', null, { timeout: 15000 }),
    motivo: () => page.evaluate(() => document.querySelector('.bl-operar:not([hidden])')?.dataset.motivo ?? null),
    /** La malla de la pieza de prueba: cuántos vértices, su volumen en litros y cuántos convexos. */
    forma: (uid = 'bloque') =>
      page.evaluate((u) => {
        const m = window.__blocky.estado().grafo.piezas.find((p) => p.uid === u)?.malla;
        if (!m) return null;
        const v = new Map(m.vertices.map((x) => [x.id, x.p]));
        let s = 0;
        for (const c of m.caras) {
          const ids = c.v ?? c.vertices;
          for (let i = 1; i + 1 < ids.length; i++) {
            const [a, b, d] = [v.get(ids[0]), v.get(ids[i]), v.get(ids[i + 1])];
            s += a[0] * (b[1] * d[2] - b[2] * d[1]) - a[1] * (b[0] * d[2] - b[2] * d[0]) + a[2] * (b[0] * d[1] - b[1] * d[0]);
          }
        }
        return { vertices: m.vertices.length, litros: s / 6e6, convexos: m.convexos?.length ?? 0 };
      }, uid),
    /** Lo que se toca de los pasos y las medidas mide 44 px o más, y nada se sale de la pantalla. */
    async revisarZonas(donde) {
      const mal = await page.evaluate(() => {
        const out = [];
        for (const x of document.querySelectorAll('.bl-pasos button, .bl-pasos input, .bl-pasos-arbol button, .bl-pasos-hasta button, .bl-pasos-hasta input, .bl-juntar button, .bl-medidas button, .bl-medidas input, .bl-cota, .bl-medidas-lista button')) {
          const r = x.getBoundingClientRect();
          if (!r.width) continue;
          if (r.width < 43.5 || r.height < 43.5) out.push(`${x.dataset.prueba} mide ${Math.round(r.width)} × ${Math.round(r.height)}`);
        }
        for (const x of document.querySelectorAll('.bl-pasos-hasta, .bl-juntar[open], .bl-medidas, .bl-pasos')) {
          const r = x.getBoundingClientRect();
          if (r.width && (r.left < 0 || r.right > innerWidth + 0.5 || (!x.matches('.bl-pasos') && (r.top < 0 || r.bottom > innerHeight + 0.5)))) out.push(`${x.className} se sale`);
          if (x.scrollWidth > x.clientWidth + 1) out.push(`${x.className} desborda a lo ancho`);
        }
        return out;
      });
      afirmar(mal.length === 0, `${donde}: zonas de 44 px y nada se sale${mal.length ? ': ' + mal.slice(0, 4).join('; ') : ''}`);
    },
    pasos: (uid = 'bloque') => page.evaluate((u) => window.__blocky.estado().grafo.piezas.find((p) => p.uid === u)?.pasos?.lista ?? null, uid),
    /** Un paso de la lista a la vista: la del panel, o la del árbol si el panel está cerrado. */
    paso: (n) => t.tocar(`[data-prueba="panel-paso-${n}"]`),
    /** Toca una cosa del dibujo por su nombre, donde no la tape nada. */
    async cosa(nombre) {
      const q = await page.evaluate((n) => {
        const x = [...document.querySelectorAll('.bl-medible')].find((y) => y.getAttribute('aria-label').startsWith(n));
        if (!x) return null;
        const ps = [...x.points].map((p) => ({ x: p.x, y: p.y }));
        const medios = ps.length === 2 ? [0.5, 0.3, 0.7, 0.2, 0.8].map((k) => ({ x: ps[0].x + (ps[1].x - ps[0].x) * k, y: ps[0].y + (ps[1].y - ps[0].y) * k })) : ps;
        return medios.find((p) => document.elementFromPoint(p.x, p.y)?.id === 'bl-lienzo') ?? 'tapada';
      }, nombre);
      if (!q) return afirmar(false, `no está «${nombre}» para tocarla`);
      // Las asas del dibujo elegido lo tapan: tocar una sin jalarla es tocar el dibujo.
      if (q === 'tapada') return t.tocar('[data-prueba="dib-asa-mover"]');
      await t.tocarEn(q);
    },
  };
  await t.poner(piezas, uniones);
  await t.encuadrar();
  t.cara = await page.evaluate(() => {
    const c = window.__blocky.escena.camaraTaller.position;
    return Math.abs(c.z) >= Math.abs(c.x) ? { eje: 2, s: Math.sign(c.z) } : { eje: 0, s: Math.sign(c.x) };
  });
  /** Un punto de la cara de costado que mira a la cámara: `a` a lo ancho y `b` hacia arriba, en mm desde su centro. */
  t.en = (a, b) => t.aP(t.cara.eje === 2 ? [a / 1000, 0.25 + b / 1000, 0.25 * t.cara.s] : [0.25 * t.cara.s, 0.25 + b / 1000, a / 1000]);
  return t;
}
const cerrar = async (t) => {
  afirmar(t.errores.length === 0, `sin errores de la página${t.errores.length ? ': ' + t.errores[0] : ''}`);
  await t.ctx.close();
};

/** Elige el Bloque y dibuja en su cara. */
async function dibujar(t, forma, a, b) {
  if (!(await t.hay('.bl-dibujar'))) {
    if (!(await t.hay('[data-prueba="ctx-dibujar"]'))) await t.tocarEn(await t.en(0, 0));
    if (!(await t.hay('[data-prueba="ctx-dibujar"]'))) await t.tocar('[data-prueba="ctx-mas"]'); // En el teléfono, con «Ver» en la barra, «Dibujar» va en «Más».
    await t.tocar('[data-prueba="ctx-dibujar"]');
  }
  await t.tocar(`[data-prueba="dib-forma-${forma}"]`);
  await t.arrastrar([await t.en(...a), await t.en(...b)]);
}

const fijarPanel = async (t) => {
  if (!(await t.hay('[data-prueba="pasos"]')) && (await t.hay('[data-prueba="seccion-pasos"]'))) await t.tocar('[data-prueba="seccion-pasos"]');
};
const aviso = (t) => t.page.evaluate(() => { const a = document.querySelector('.bl-pasos__aviso'); return a && { motivo: a.dataset.motivo, texto: a.textContent.trim() }; });
const kg = (s) => Number((s ?? '').replace(/[^\d,]/g, '').replace(',', '.'));

/** El rin con cinco agujeros, sin escribir un número (criterio de salida de F23): Girar, vuelta completa, un círculo que atraviesa, Repetir y uno menos. */
async function rin(t) {
  await dibujar(t, 'rectangulo', [20, -40], [200, 40]);
  await t.tocar('[data-prueba="dib-girar"]');
  await t.lista();
  await t.tocar('[data-prueba="operar-vuelta-360"]');
  await t.lista();
  await t.tocar('.bl-operar [data-prueba="hoja-pestana-dibujar"]');
  await esperar(500);
  const c = await t.page.evaluate(() => {
    const p = window.__blocky.estado().grafo.piezas.find((x) => x.uid === 'bloque');
    const v = p.malla.vertices.map((x) => x.p);
    const l = [0, 1, 2].map((i) => [Math.min(...v.map((q) => q[i])), Math.max(...v.map((q) => q[i]))]);
    return [p.posicion[0] + (l[0][0] + l[0][1]) / 2000, p.posicion[1] + l[1][1] / 1000, p.posicion[2] + (l[2][0] + l[2][1]) / 2000];
  });
  t.centroRin = c;
  await t.encuadrar();
  await t.tocar('[data-prueba="dib-forma-circulo"]');
  await t.arrastrar([await t.aP([c[0] + 0.11, c[1], c[2]]), await t.aP([c[0] + 0.13, c[1], c[2]])]);
  await t.tocar('[data-prueba="dib-hundir"]');
  await t.tocar('[data-prueba="dib-atravesar"]');
  await esperar(500);
  await t.tocar('[data-prueba="dib-repetir"]');
  await t.lista();
  await t.tocar('[data-prueba="operar-cantidad-menos"]');
  await t.lista();
  await t.tocar('[data-prueba="operar-listo"]');
  await esperar(700);
  const l = await t.pasos();
  afirmar(l?.map((x) => x.tipo).join() === 'girar,dibujo,repetir', `el rin queda con sus tres pasos (${l?.map((x) => x.tipo).join()})`);
}

/** PP1–PP9 sobre el rin. */
async function pasos(t) {
  // PP8: una pieza de la paleta no tiene pasos.
  await t.tocarEn(await t.en(0, 0));
  afirmar(((await t.page.locator('[data-prueba="seccion-pasos"], .bl-insp').first().textContent()) ?? '').includes('Sin pasos todavía'), 'PP8: sin pasos, la sección lo dice');
  await t.foto('pp8');
  await rin(t);
  await fijarPanel(t);
  // PP1.
  afirmar((await t.hay('.bl-pasos .bl-paso')) === 3 && (await t.hay('.bl-pasos .bl-paso[aria-selected="true"]')) === 0, 'PP1: los tres pasos, numerados y en orden, sin ninguno elegido');
  afirmar(/^1\. .+/.test(await t.texto('[data-prueba="panel-paso-1"]')) && /^3\. Repetir/.test(await t.texto('[data-prueba="panel-paso-3"]')), `PP1: «${await t.texto('[data-prueba="panel-paso-1"]')}» … «${await t.texto('[data-prueba="panel-paso-3"]')}»`);
  await t.revisarZonas('PP1');
  await t.foto('pp1');
  // PP2: tocar el agujero en la pieza elige su paso.
  const c = t.centroRin;
  await t.tocarEn(await t.aP([c[0] + 0.11, c[1], c[2]]));
  await esperar(300);
  afirmar((await t.hay('[data-prueba="panel-paso-2"][aria-selected="true"]')) === 1, 'PP2: tocar el agujero en la pieza elige su paso');
  afirmar((await t.hay('[data-prueba="pasos-etiqueta"]')) === 1 && (await t.hay('[data-prueba="paso-ancho"]')) === 1, `PP2: su medida sale en la escena y en el panel («${await t.texto('[data-prueba="pasos-etiqueta"]')}»)`);
  const seVe = await t.page.evaluate(() => {
    const r = document.querySelector('[data-prueba="panel-paso-2"]').getBoundingClientRect();
    return !!document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest('[data-prueba="panel-paso-2"]');
  });
  afirmar(seVe, 'PP2: el panel se desliza hasta el paso elegido');
  await t.revisarZonas('PP2');
  await t.foto('pp2');
  // El primero manda en los cinco.
  const antes = await t.forma();
  for (let i = 0; i < 3; i++) await t.tocar('[data-prueba="paso-ancho-mas"]');
  await esperar(500);
  const despues = await t.forma();
  const r = (await t.pasos()).find((x) => x.tipo === 'dibujo').rasgo.forma.radioMm;
  afirmar(despues.litros < antes.litros, `salida F23: ＋ en el primero quita más (${antes.litros.toFixed(3)} → ${despues.litros.toFixed(3)} L)`);
  await t.tocar('[data-prueba="panel-paso-3"]');
  await t.tocar('[data-prueba="paso-apagar"]');
  await esperar(500);
  const uno = await t.forma();
  await t.tocar('[data-prueba="paso-encender"]');
  await esperar(500);
  await t.tocar('[data-prueba="panel-paso-2"]');
  await t.tocar('[data-prueba="paso-apagar"]');
  await esperar(500);
  const ninguno = await t.forma();
  const veces = (ninguno.litros - despues.litros) / (ninguno.litros - uno.litros);
  afirmar(Math.abs(veces - 5) < 0.05, `salida F23: los cinco cambiaron con el primero (${veces.toFixed(2)} veces uno, Ø ${2 * r} mm)`);
  // PP4 y PP5, con el 2 apagado.
  afirmar((await t.hay('[data-prueba="panel-paso-2"][data-estado="apagado"]')) === 1 && /apagado/.test(await t.texto('[data-prueba="panel-paso-2"]')), 'PP4: el apagado sale tachado y lo dice');
  afirmar((await t.hay('[data-prueba="panel-paso-3"][data-estado="perdido"]')) === 1, 'PP5: el que se quedó sin su agujero sale perdido, no borrado');
  await t.foto('pp4');
  await t.tocar('[data-prueba="panel-paso-3"]');
  const a = await aviso(t);
  afirmar(a?.motivo === 'perdido' && /perdido, no borrado/.test(a.texto), `PP5: «${a?.texto}»`);
  await t.revisarZonas('PP5');
  await t.foto('pp5');
  await t.tocar('[data-prueba="paso-encender-otro"]');
  await esperar(500);
  afirmar((await t.hay('.bl-pasos [data-estado="perdido"]')) === 0 && Math.abs((await t.forma()).litros - despues.litros) < 1e-3, 'PP5: al encender el otro vuelve solo, con la misma forma');
  // Un Deshacer por cambio.
  await t.page.keyboard.press('Control+z');
  await esperar(400);
  afirmar((await t.hay('.bl-pasos [data-estado="apagado"]')) === 1, 'un Deshacer quita solo el último cambio');
  await t.page.keyboard.press('Control+y');
  await esperar(400);
  // PP3: lo que no cabe.
  if (!(await t.hay('[data-prueba="panel-paso-2"][aria-selected="true"]'))) await t.tocar('[data-prueba="panel-paso-2"]');
  const eran = JSON.stringify(await t.pasos());
  await t.page.locator('[data-prueba="paso-ancho"]').fill('900');
  await t.page.keyboard.press('Enter');
  await esperar(1200);
  const no = await aviso(t);
  afirmar(no?.motivo === 'no-cabe' && /[Cc]abe/.test(no.texto) && /Quedó como estaba\.$/.test(no.texto), `PP3: «${no?.texto}»`);
  afirmar(JSON.stringify(await t.pasos()) === eran, 'PP3: lo que no cabe no se aplica');
  await t.revisarZonas('PP3');
  await t.foto('pp3');
  // PP6: «Ver hasta».
  const grafo = JSON.stringify(await t.piezas());
  await t.tocar('[data-prueba="paso-ver"]');
  await esperar(400);
  afirmar(/^Vista hasta el paso 1: /.test(await t.texto('[data-prueba="pasos-hasta-titulo"]')), `PP6: «${await t.texto('[data-prueba="pasos-hasta-titulo"]')}»`);
  await t.tocar('[data-prueba="pasos-hasta-mas"]');
  await esperar(300);
  afirmar(/paso 2/.test(await t.texto('[data-prueba="pasos-hasta-titulo"]')) && (await t.hay('[data-prueba="panel-paso-3"][data-tenue]')) === 1, 'PP6: los de después salen atenuados');
  await t.revisarZonas('PP6');
  await t.foto('pp6');
  await t.tocar('[data-prueba="pasos-hasta-listo"]');
  afirmar((await t.hay('.bl-pasos-hasta')) === 0 && JSON.stringify(await t.piezas()) === grafo, 'PP6: es solo una vista: la pieza no cambió');
  // Bajo su pieza en el árbol.
  if (await t.hay('[data-prueba="ver-arbol"]')) await t.tocar('[data-prueba="ver-arbol"]');
  else await t.page.locator('button:has-text("Árbol") >> visible=true').first().click();
  await esperar(500);
  afirmar((await t.hay('[data-prueba="arbol-pasos"] .bl-paso')) === 3, 'los mismos pasos, bajo su pieza en el árbol');
  await t.tocar('[data-prueba="arbol-paso-3"]');
  afirmar((await t.hay('[data-prueba="panel-paso-3"][aria-selected="true"]')) === 1 || (await t.hay('[data-prueba="arbol-paso-3"][aria-selected="true"]')) === 1, 'tocar uno en el árbol lo elige');
  await t.revisarZonas('árbol');
  await t.foto('arbol');
}

/** PP7: esculpir a mano pide juntar los pasos, con el foco en seguir con ellos. */
async function juntar(t) {
  const p = await t.piezas();
  await t.tocar('[data-prueba="ctx-modelar"]');
  await t.tocar('[data-prueba="hoja-pestana-pincel"]');
  await esperar(400);
  afirmar((await t.hay('.bl-juntar[open]')) === 1 && /^Se van a juntar los 3 pasos$/.test(await t.texto('.bl-juntar h2')), `PP7: avisa antes («${await t.texto('.bl-juntar h2')}»)`);
  afirmar(await t.page.evaluate(() => document.activeElement?.dataset.prueba === 'juntar-no'), 'PP7: el foco está en «Seguir con los pasos»');
  await t.revisarZonas('PP7');
  await t.foto('pp7');
  await t.tocar('[data-prueba="juntar-no"]');
  afirmar(JSON.stringify(await t.piezas()) === JSON.stringify(p) && !(await t.hay('.bl-juntar[open]')), 'PP7: seguir con los pasos no cambia nada');
  await t.tocar('[data-prueba="hoja-pestana-pincel"]');
  await t.tocar('[data-prueba="juntar-si"]');
  await esperar(500);
  const q = await t.piezas();
  await t.page.keyboard.press('Escape');
  afirmar(q[0].uid === p[0].uid, 'PP7: juntar abre el Pincel');
}

const estadoMedidas = (t) => t.page.evaluate(() => ({ ...document.querySelector('.bl-medidas:not([hidden])')?.dataset }));
const poner = (t, id) => t.tocar(`[data-prueba="medida-poner-${id}"]`);

/** DM1–DM7 en la cara de un Bloque, sin escribir un número salvo la imposible. */
async function medidas(t) {
  await t.poner([BLOQUE]);
  await t.encuadrar();
  await dibujar(t, 'circulo', [-110, 40], [-70, 40]);
  await dibujar(t, 'circulo', [110, -20], [150, -20]);
  let e = await estadoMedidas(t);
  afirmar(e.elegidos === '0' && e.libres === '6' && /ponerle medida/.test(await t.texto('.bl-medidas')), 'DM1: sin medidas, dice cómo ponerlas y cuántas quedan');
  afirmar((await t.hay('.bl-medible[data-que="suelto"]')) === 2 && !(await t.page.locator('.bl-dibujar [role="alert"]').count()), 'DM1: todo azul, y no es un error');
  await t.revisarZonas('DM1');
  await t.foto('dm1');
  await t.cosa('Círculo 1');
  e = await estadoMedidas(t);
  afirmar(e.elegidos === '1' && (await t.hay('[data-prueba="medida-poner-diametro"]')) === 1 && (await t.hay('[data-prueba="medida-poner-centrado"]')) === 1, 'DM2: un círculo ofrece Medida Ø y Centrado');
  await t.revisarZonas('DM2');
  await t.foto('dm2');
  await t.cosa('Círculo 2');
  const ofertas = await t.page.evaluate(() => [...document.querySelectorAll('.bl-medidas [data-medida-acto="poner"]')].map((x) => x.textContent).join(' · '));
  afirmar((await estadoMedidas(t)).elegidos === '2' && ofertas === 'Distancia · Iguales · Alineados · En espejo', `DM3: dos círculos ofrecen ${ofertas}`);
  await t.revisarZonas('DM3');
  await t.foto('dm3');
  const sitios = () => t.page.evaluate(() => [...document.querySelectorAll('.bl-medible')].filter((x) => x.dataset.que !== 'cara').map((x) => x.getAttribute('points')).join('|'));
  const quietos = await sitios();
  await poner(t, 'distancia');
  afirmar((await sitios()) === quietos, 'una medida nace con lo que ya mide: no mueve nada');
  afirmar((await t.hay('.bl-cota[aria-current="true"]')) === 1 && (await t.hay('[data-prueba="medida-valor"]')) === 1, 'DM4: queda abierta para cambiarla');
  const v0 = await t.page.inputValue('[data-prueba="medida-valor"]');
  await t.tocar('[data-prueba="medida-mas"]');
  const v1 = await t.page.inputValue('[data-prueba="medida-valor"]');
  afirmar(Number(v1.replace(',', '.')) % 5 === 0 && Number(v1.replace(',', '.')) > Number(v0.replace(',', '.')), `DM4: ＋ la lleva al múltiplo de 5 que sigue (${v0} → ${v1})`);
  const placaLibre = await t.page.evaluate(() => {
    const r = document.querySelector('.bl-cota[aria-current="true"]').getBoundingClientRect();
    return !!document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest('.bl-cota');
  });
  afirmar(placaLibre, 'DM4: su plaquita se ve y se toca, sin nada encima');
  await t.revisarZonas('DM4');
  await t.foto('dm4');
  // DM6: una imposible no se aplica.
  const antes = await sitios();
  await t.page.fill('[data-prueba="medida-valor"]', '3000');
  await t.page.keyboard.press('Enter');
  await esperar(300);
  afirmar((await estadoMedidas(t)).motivo === 'no-cumple' && /Quedó como estaba\.$/.test(await t.texto('[data-prueba="medidas-aviso"]')) && (await sitios()) === antes, `DM6: «${await t.texto('[data-prueba="medidas-aviso"]')}»`);
  await t.revisarZonas('DM6');
  await t.foto('dm6');
  await t.tocar('[data-prueba="medida-listo"]');
  const par = async (id) => (await t.cosa('Círculo 1'), await t.cosa('Círculo 2'), await poner(t, id));
  await par('igual');
  await par('alineado');
  afirmar((await t.hay('.bl-senal-rel')) >= 4, 'cada relación deja su señal junto a la forma');
  await t.cosa('Círculo 1');
  await poner(t, 'diametro');
  // Jalar respeta lo fijado: con la misma altura y la misma distancia, el otro va con él.
  const xs = () => t.page.evaluate(() => ['Círculo 1', 'Círculo 2'].map((n) => { const b = [...document.querySelectorAll('.bl-medible')].find((x) => x.getAttribute('aria-label').startsWith(n)).getBBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; }));
  const [p1, p2] = await xs();
  let asa = await t.centro('[data-prueba="dib-asa-mover"]');
  // En el iPad vertical la hoja puede tapar uno: se jala el otro.
  if (!(await t.page.evaluate((q) => document.elementFromPoint(q.x, q.y)?.closest('[data-asa="mover"]') !== null, asa))) (await t.cosa('Círculo 2'), (asa = await t.centro('[data-prueba="dib-asa-mover"]')));
  const [f0, f1] = [await t.en(0, 0), await t.en(0, 60)];
  await t.arrastrar([asa, { x: asa.x + f1.x - f0.x, y: asa.y + f1.y - f0.y }]);
  const [q1, q2] = await xs();
  afirmar(Math.abs(q1.y - p1.y) > 8 && Math.abs(q2.y - p2.y) > 8, `jalar uno lleva al otro, como piden sus medidas (${Math.round(q1.y - p1.y)} y ${Math.round(q2.y - p2.y)} px)`);
  // DM5.
  await t.cosa('Círculo 2');
  await poner(t, 'diametro');
  afirmar((await t.hay('.bl-cota[data-lee]')) === 1 && /^\(.*\)$/.test(await t.texto('.bl-cota[data-lee]')) && /solo para leer/.test(await t.texto('[data-prueba="medidas-aviso"]')), `DM5: la que ya sale queda para leer (${await t.texto('.bl-cota[data-lee]')})`);
  await t.revisarZonas('DM5');
  await t.foto('dm5');
  await t.tocar('[data-prueba="medida-listo"]');
  // DM7.
  for (const b of ['borde izquierdo', 'borde de arriba']) (await t.cosa(b), await t.cosa('Círculo 1'), await poner(t, 'distancia'), await t.tocar('[data-prueba="medida-listo"]'));
  afirmar((await estadoMedidas(t)).libres === '0' && /Todo tiene su medida/.test(await t.texto('.bl-medidas')) && !(await t.hay('.bl-medible[data-que="suelto"]')), 'DM7: todo tiene su medida, y nada queda azul');
  await t.revisarZonas('DM7');
  await t.foto('dm7');
  await t.cosa('borde izquierdo');
  await t.cosa('borde de arriba');
  afirmar((await t.texto('[data-prueba="medidas-sin-oferta"]')) === 'Con esas dos no hay relación. Toca un círculo.', 'dos bordes no tienen relación, y lo dice');
  await t.page.keyboard.press('Escape');
  // Con hondo, las medidas viajan en el paso y cambiar una es un Deshacer.
  await t.cosa('Círculo 1');
  await t.tocar('[data-prueba="dib-hundir"]');
  await t.cosa('Círculo 2');
  await t.tocar('[data-prueba="dib-hundir"]');
  await esperar(500);
  const cotas = await t.page.evaluate(() => { const p = window.__blocky.estado().grafo.piezas[0]; return (p.pasos?.lista.map((x) => x.rasgo) ?? p.rasgos?.lista ?? []).flatMap((r) => r?.cotas ?? []).length; });
  afirmar(cotas === 7, `al darles su hondo, las siete medidas quedan en la pieza (${cotas})`);
  const forma = await t.forma();
  const vertices = () => t.page.evaluate(() => JSON.stringify(window.__blocky.estado().grafo.piezas[0].malla.vertices));
  const eran = await vertices();
  await t.page.locator('[data-prueba^="cota-"] >> visible=true').first().evaluate((x) => x.click());
  await t.tocar('[data-prueba="medida-mas"]');
  await esperar(500);
  const otra = await vertices();
  await t.page.keyboard.press('Control+z');
  await esperar(500);
  afirmar(otra !== eran, 'cambiar una medida rehace la pieza');
  afirmar((await vertices()) === eran && Math.abs((await t.forma()).litros - forma.litros) < 1e-6, 'y un Deshacer la devuelve');
  await t.tocar('[data-prueba="dib-listo"]');
  await esperar(400);
  afirmar((await t.hay('[data-prueba="panel-medidas"] .bl-medidas-fila')) === 7, 'la sección «Medidas» del panel lleva la misma lista');
  await t.foto('panel-medidas');
}

async function completo(nav, id, o) {
  const t = await abrir(nav, id, o);
  await pasos(t);
  await juntar(t);
  await cerrar(t);
}
async function conMedidas(nav, id, o) {
  const t = await abrir(nav, `${id}-medidas`, o);
  await medidas(t);
  await cerrar(t);
}
const TAMANOS = {
  raton: ['raton-1280x800', { viewport: { width: 1280, height: 800 } }],
  horizontal: ['horizontal-1366x1024', { viewport: { width: 1366, height: 1024 }, hasTouch: true }],
  vertical: ['vertical-1024x1366', { viewport: { width: 1024, height: 1366 }, hasTouch: true }],
};

/** Solo con teclado, en oscuro. */
async function teclado(nav) {
  const t = await abrir(nav, 'teclado', { viewport: { width: 1280, height: 800 }, colorScheme: 'dark' });
  const k = t.page.keyboard;
  const pulsar = async (s, tecla = 'Enter') => {
    await t.page.locator(`${s} >> visible=true`).first().focus();
    await k.press(tecla);
    await esperar(350);
  };
  await dibujar(t, 'circulo', [-110, 40], [-70, 40]);
  await dibujar(t, 'circulo', [110, 40], [150, 40]);
  await pulsar('.bl-medible[aria-label^="Círculo 1"]');
  await pulsar('.bl-medible[aria-label^="Círculo 2"]');
  afirmar((await estadoMedidas(t)).elegidos === '2', 'teclado: Intro toca una cosa y otra');
  await pulsar('[data-prueba="medida-poner-distancia"]');
  const v = await t.page.inputValue('[data-prueba="medida-valor"]');
  await pulsar('[data-prueba="medida-valor"]', 'ArrowUp');
  afirmar((await t.page.inputValue('[data-prueba="medida-valor"]')) !== v, 'teclado: ↑ en el campo la cambia');
  await t.foto('medidas-oscuro');
  await pulsar('[data-prueba="medida-listo"]');
  await pulsar('[data-prueba="dib-hundir"]');
  await pulsar('[data-prueba="dib-listo"]');
  await fijarPanel(t);
  await pulsar('[data-prueba="panel-paso-1"]');
  const f = await t.forma();
  await pulsar('[data-prueba="paso-ancho"]', 'ArrowUp');
  await esperar(400);
  afirmar((await t.forma()).litros !== f.litros, 'teclado: ↑ en la medida de un paso lo cambia');
  await pulsar('[data-prueba="paso-apagar"]');
  afirmar((await t.hay('.bl-pasos [data-estado="apagado"]')) === 1, 'teclado: apagar un paso');
  await t.foto('pasos-oscuro');
  await k.press('Escape');
  await esperar(300);
  afirmar((await t.hay('.bl-pasos .bl-paso[aria-selected="true"]')) === 0, 'teclado: Esc suelta el paso');
  await cerrar(t);
}

/** PP9: con el equipo frenado, rehacer tarda más de 100 ms y se dice, con la forma de antes a la vista. */
async function lento(nav) {
  const t = await abrir(nav, 'lento', { viewport: { width: 1280, height: 800 } });
  await rin(t);
  await fijarPanel(t);
  await t.tocar('[data-prueba="panel-paso-3"]');
  await t.tocar('[data-prueba="paso-cantidad-mas"]');
  const cdp = await t.ctx.newCDPSession(t.page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 20 });
  await t.page.evaluate(() => {
    window.__rehizo = null;
    new MutationObserver(() => {
      const x = document.querySelector('.bl-pasos[data-estado="rehaciendo"]');
      if (x) window.__rehizo = { texto: x.querySelector('[data-prueba="pasos-rehaciendo"]')?.textContent, vertices: window.__blocky.estado().grafo.piezas[0].malla.vertices.length };
    }).observe(document.body, { subtree: true, childList: true, attributes: true });
  });
  const antes = (await t.forma()).vertices;
  for (let i = 0; i < 2; i++) (await t.page.locator('[data-prueba="paso-cantidad-mas"]').click(), await esperar(1500));
  const r = await t.page.evaluate(() => window.__rehizo);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  afirmar(r?.texto === 'Rehaciendo…' && r.vertices >= antes, `PP9: dice «${r?.texto}» con la forma de antes a la vista`);
  await esperar(500);
  afirmar(!(await t.hay('.bl-pasos[data-estado="rehaciendo"]')) && (await t.forma()).vertices > antes, 'PP9: al terminar se quita y queda la nueva');
  await cerrar(t);
}

/** El teléfono no es foco: solo que nada se salga. */
async function telefono(nav) {
  const t = await abrir(nav, 'telefono-390x844', { viewport: { width: 390, height: 844 }, hasTouch: true });
  await dibujar(t, 'circulo', [-110, 40], [-70, 40]);
  await t.cosa('Círculo 1');
  await t.revisarZonas('teléfono, medidas');
  await t.foto('medidas');
  await cerrar(t);
}

const PARTES = {
  ...Object.fromEntries(Object.entries(TAMANOS).flatMap(([id, [n, o]]) => [[id, (nav) => completo(nav, n, o)], [`${id}-medidas`, (nav) => conMedidas(nav, n, o)]])),
  teclado,
  lento,
  telefono,
};

(async () => {
  fs.mkdirSync(CAPTURAS, { recursive: true });
  const { createServer, preview } = await import('vite');
  const donde = { port: PUERTO, strictPort: true, host: '127.0.0.1' };
  const sv = process.env.DIST
    ? await preview({ root: RAIZ, logLevel: 'error', build: { outDir: path.resolve(process.env.DIST) }, preview: donde })
    : await createServer({ root: RAIZ, logLevel: 'error', server: donde }).then((x) => x.listen());
  const nav = await chromium.launch();
  for (const [id, f] of Object.entries(PARTES)) {
    if (process.env.SOLO && process.env.SOLO !== id) continue;
    corridas++;
    try {
      await f(nav);
    } catch (e) {
      fallas.push(`${id} se cortó: ${e.message.split('\n')[0]}`);
      console.log(`  ✗ se cortó: ${e.stack.split('\n').slice(0, 6).join(' | ')}`);
    }
  }
  // Un SOLO mal escrito no corre nada: eso no es verde.
  if (!corridas) fallas.push(`SOLO=${process.env.SOLO} no nombra ninguna parte (mira «Uso» arriba)`);
  await nav.close();
  await sv.close();
  console.log(fallas.length ? `\n${fallas.length} fallas` : '\n✓ pasos-f23: todo en verde');
  process.exit(fallas.length ? 1 : 0);
})();
