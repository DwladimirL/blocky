// F23 · Girar, Repetir y Vaciar (BL-T23-OPERAR, `GirarRepetirVaciar.md`). Con ratón (1280 × 800), con dedo (1366 × 1024 y 1024 × 1366) y solo con teclado: los estados
// GR1–GR3, RE1–RE4 y VA1–VA4, un rin con cinco agujeros sin escribir un número, piezas enteras repetidas con sus uniones, y en la Prueba una pieza que entra en una caja
// vaciada. Además un teléfono, donde solo se mira que nada se salga. Mide las zonas de toque y junta los errores de la página. Capturas en
// tests/capturas/operar-f23/. No corre en el CI.
// Uso: node tests/e2e/operar-f23.cjs   (levanta Vite en modo dev; con DIST=<carpeta>, sirve ese build). SOLO=raton, horizontal, vertical, teclado, prueba o telefono.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..');
const CAPTURAS = path.join(RAIZ, 'tests', 'capturas', 'operar-f23');
const PUERTO = Number(process.env.PUERTO ?? 4277);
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
    /** Lo que se toca de la operación mide 44 px o más, y nada se sale de la pantalla. */
    async revisarZonas(donde) {
      const mal = await page.evaluate(() => {
        const w = innerWidth;
        const h = innerHeight;
        const out = [];
        for (const x of document.querySelectorAll('.bl-operar button, .bl-operar-barra button, .bl-operar-barra input, .bl-operar-asa, .bl-copia-num')) {
          const r = x.getBoundingClientRect();
          if (!r.width) continue;
          if (r.width < 43.5 || r.height < 43.5) out.push(`${x.dataset.prueba} mide ${Math.round(r.width)} × ${Math.round(r.height)}`);
          if (x.closest('.bl-operar-barra') && (r.left < 0 || r.right > w || r.top < 0 || r.bottom > h)) out.push(`${x.dataset.prueba} se sale`);
        }
        const b = document.querySelector('.bl-operar-barra')?.getBoundingClientRect();
        const p = document.querySelector('.bl-operar')?.getBoundingClientRect();
        if (b && p && b.left < p.right && b.right > p.left && b.top < p.bottom && b.bottom > p.top) out.push('la barra pisa el panel');
        if (p && (p.left < 0 || p.right > w || p.bottom > h)) out.push('el panel se sale');
        return out;
      });
      afirmar(mal.length === 0, `${donde}: zonas de 44 px y nada se sale ni se pisa${mal.length ? ': ' + mal.slice(0, 4).join('; ') : ''}`);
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
    await t.tocar('[data-prueba="ctx-dibujar"]');
  }
  await t.tocar(`[data-prueba="dib-forma-${forma}"]`);
  await t.arrastrar([await t.en(...a), await t.en(...b)]);
}

/** El rin: Girar, Vuelta completa, un agujero, Repetir, Listo. Sin escribir un número. */
async function rin(t) {
  await dibujar(t, 'rectangulo', [20, -40], [200, 40]);
  afirmar((await t.hay('[data-prueba="dib-girar"]')) === 1, 'con el dibujo cerrado sale «Girar» junto a Hundir y Levantar');
  await t.foto('0-dibujo');
  await t.tocar('[data-prueba="dib-girar"]');
  await t.lista();
  afirmar((await t.hay('.bl-girar[data-vuelta="250"]')) === 1 && (await t.hay('.bl-dibujar')) === 0, 'GR1: Girar abre a 250° y cierra la hoja de dibujar');
  afirmar((await t.hay('[data-prueba="operar-asa-vuelta"]')) === 1, 'GR1: con su asa ⟲');
  await t.revisarZonas('GR1');
  await t.foto('1-gr1');
  const peso = await t.texto('[data-prueba="operar-peso"]');
  // El asa ⟲, de a 5°.
  const c = await t.centro('[data-prueba="operar-asa-vuelta"]');
  await t.arrastrar([c, { x: c.x - 60, y: c.y - 10 }], async () => {
    const e = await t.texto('[data-prueba="operar-etiqueta"]');
    afirmar(/^\d+°$/.test(e ?? '') && Number(e.slice(0, -1)) % 5 === 0 && e !== '250°', `el asa da la vuelta de a 5° y dice cuánto (${e})`);
    await t.foto('2-asa-vuelta');
  });
  await t.lista();
  await t.tocar('[data-prueba="operar-vuelta-360"]');
  await t.lista();
  afirmar((await t.hay('.bl-girar[data-vuelta="360"]')) === 1 && !(await t.page.locator('[data-prueba="operar-vuelta-360"]').getAttribute('class')).includes('primario'), 'GR2: vuelta completa, y su botón deja de ser el principal');
  afirmar((await t.texto('[data-prueba="operar-peso"]')) !== peso, `el peso cambia con la vuelta (${peso} → ${await t.texto('[data-prueba="operar-peso"]')})`);
  await t.foto('3-gr2');
  // Un punto del perfil que cruza el eje: se queda la última forma buena.
  const lejos = await t.page.evaluate(() => {
    const v = document.querySelector('[data-asa="vuelta"]').getBoundingClientRect();
    return [...document.querySelectorAll('[data-asa^="punto-"]')].map((b) => ({ id: b.dataset.asa, d: Math.hypot(b.getBoundingClientRect().x - v.x, b.getBoundingClientRect().y - v.y) })).sort((a, b) => a.d - b.d)[0].id;
  });
  const q = await t.centro(`[data-asa="${lejos}"]`);
  const [f0, f1] = [await t.en(200, 0), await t.en(-150, 0)];
  await t.arrastrar([q, { x: q.x + (f1.x - f0.x), y: q.y + (f1.y - f0.y) }], async () => {
    afirmar((await t.motivo()) === 'eje', `GR3: un punto que cruza el eje no se queda, y lo dice (${await t.texto('[data-prueba="operar-motivo"]')})`);
    await t.foto('4-gr3');
  }, true);
  await t.lista();
  return peso;
}

/** Dónde queda, en m del vehículo, el centro de la cara de arriba de la pieza de prueba y su radio en mm. */
const tapa = (t) =>
  t.page.evaluate(() => {
    const p = window.__blocky.estado().grafo.piezas.find((x) => x.uid === 'bloque');
    const v = p.malla.vertices.map((x) => x.p);
    const l = [0, 1, 2].map((i) => [Math.min(...v.map((q) => q[i])), Math.max(...v.map((q) => q[i]))]);
    return { x: p.posicion[0] + (l[0][0] + l[0][1]) / 2000, y: p.posicion[1] + l[1][1] / 1000, z: p.posicion[2] + (l[2][0] + l[2][1]) / 2000, radio: (l[0][1] - l[0][0]) / 2 };
  });
const estadoDe = (t) => t.page.evaluate(() => ({ ...document.querySelector('.bl-operar:not([hidden])')?.dataset }));

/** Cinco agujeros en el rin: desde Girar, «Dibujar», un círculo que atraviesa, Repetir, uno menos y Listo. Sin escribir un número. */
async function agujeros(t) {
  await t.tocar('.bl-operar [data-prueba="hoja-pestana-dibujar"]');
  await esperar(500);
  const f = await t.forma();
  afirmar(!!f && f.vertices > 40, `elegir «Dibujar» deja lo girado puesto (${f?.vertices} vértices)`);
  const c = await tapa(t);
  await t.encuadrar();
  await t.tocar('[data-prueba="dib-forma-circulo"]');
  await t.arrastrar([await t.aP([c.x + 0.11, c.y, c.z]), await t.aP([c.x + 0.13, c.y, c.z])]);
  await t.foto('5-contorno');
  afirmar((await t.page.locator('[data-prueba="dib-repetir"]').getAttribute('aria-disabled')) === 'true', 'sin hondo, «Repetir» está apagado y dice por qué');
  await t.tocar('[data-prueba="dib-hundir"]');
  await t.tocar('[data-prueba="dib-atravesar"]');
  await esperar(600);
  const uno = await t.forma();
  afirmar(uno.litros < f.litros, `el agujero atraviesa (${f.litros.toFixed(3)} → ${uno.litros.toFixed(3)} L)`);
  await t.foto('5-un-agujero');
  await t.tocar('[data-prueba="dib-repetir"]');
  await t.lista();
  const e = await estadoDe(t);
  afirmar(e.tipo === 'circulo' && (await t.hay('.bl-copia-num')) === 6, `RE1: abre en círculo con 6 numeradas (${JSON.stringify(e)})`);
  await t.revisarZonas('RE1');
  await t.foto('6-re1');
  // RE3: la 3 se salta y vuelve.
  await t.tocar('[data-prueba="copia-3"]');
  await t.lista();
  afirmar('salta' in (await estadoDe(t)) && (await t.texto('[data-prueba="operar-saltadas"]')) === '1' && (await t.page.locator('[data-prueba="copia-3"]').getAttribute('data-estado')) === 'saltada', 'RE3: tocar un número lo salta y lo cuenta');
  await t.foto('7-re3');
  await t.tocar('[data-prueba="copia-3"]');
  await t.tocar('[data-prueba="copia-1"]');
  afirmar((await t.motivo()) === 'original' && (await t.texto('[data-prueba="operar-saltadas"]')) === '0', 'el original no se salta');
  await t.tocar('[data-prueba="operar-cantidad-menos"]');
  await t.lista();
  await t.tocar('[data-prueba="operar-listo"]');
  await esperar(500);
  const cinco = await t.forma();
  const [q1, q5] = [f.litros - uno.litros, f.litros - cinco.litros];
  afirmar(Math.abs(q5 / q1 - 5) < 0.1, `el rin queda con cinco agujeros iguales (${(q5 / q1).toFixed(2)} veces uno)`);
  afirmar((await t.hay('.bl-operar')) === 0 && (await t.hay('.bl-operar-barra')) === 0, 'Listo cierra la barra y el panel');
  await t.foto('8-rin');
  await t.page.keyboard.press('Control+z');
  await esperar(500);
  afirmar(Math.abs((await t.forma()).litros - uno.litros) < 1e-6, 'un Deshacer devuelve el de un agujero');
}

/** RE2 y RE4 en la cara de un Bloque. */
async function fila(t) {
  await t.poner([BLOQUE]);
  await t.encuadrar();
  await dibujar(t, 'circulo', [-150, 0], [-130, 0]);
  await t.tocar('[data-prueba="dib-hundir"]');
  await t.tocar('[data-prueba="dib-atravesar"]');
  await esperar(500);
  await t.tocar('[data-prueba="dib-repetir"]');
  await t.lista();
  await t.tocar('[data-prueba="operar-tipo-fila"]');
  await t.lista();
  afirmar((await estadoDe(t)).tipo === 'fila' && (await t.hay('[data-prueba="operar-asa-paso"]')) === 1, 'RE2: en fila, con su asa ↔ en la última');
  await t.revisarZonas('RE2');
  await t.tocar('[data-prueba="operar-cantidad-menos"]');
  await t.tocar('[data-prueba="operar-cantidad-menos"]');
  await t.lista();
  const antes = await t.page.locator('[data-prueba="operar-paso"]').inputValue();
  const c = await t.centro('[data-prueba="operar-asa-paso"]');
  const n = await t.hay('.bl-copia-num');
  const [a1, a2] = [await t.centro('[data-prueba="copia-1"]'), await t.centro(`[data-prueba="copia-${n}"]`)];
  await t.arrastrar([c, { x: c.x + (a1.x - a2.x) * 0.25, y: c.y + (a1.y - a2.y) * 0.25 }], async () => {
    const e = await t.texto('[data-prueba="operar-etiqueta"]');
    afirmar(/^cada \d+ mm$/.test(e ?? '') && e !== `cada ${antes} mm`, `RE2: al jalar dice la distancia (${antes} → ${e})`);
    await t.foto('9-re2');
  });
  await t.lista();
  for (let i = 0; i < 12 && (await t.motivo()) !== 'no-caben'; i++) (await t.tocar('[data-prueba="operar-cantidad-mas"]'), await t.lista());
  afirmar((await t.motivo()) === 'no-caben' && /No caben \d+: caben \d+/.test((await t.texto('[data-prueba="operar-motivo"]')) ?? ''), `RE4: ${await t.texto('[data-prueba="operar-motivo"]')}`);
  await t.revisarZonas('RE4');
  await t.foto('10-re4');
  const era = JSON.stringify(await t.grafo());
  await t.page.keyboard.press('Escape');
  await esperar(300);
  afirmar(JSON.stringify(await t.grafo()) === era && (await t.hay('.bl-dibujar')) === 1, 'Esc no cambia nada y vuelve a «Dibujar»');
}

const CHICO = (uid, x, y, z) => ({ uid, tipo: 'bloque', posicion: [x, y, z], rotacion: [0, 0, 0], enGrilla: false, parametros: { escala: [0.4, 0.4, 0.4], ahusado: 0, densidadKgM3: 2700 } });
const PLACA = { uid: 'placa', tipo: 'bloque', posicion: [0, 0.25, 0], rotacion: [0, 0, 0], enGrilla: true, parametros: { escala: [4, 1, 4], ahusado: 0, densidadKgM3: 2700 } };
const U1 = { uid: 'u1', tipo: 'fija', a: { pieza: 'placa', punto: 'libre', normal: [0, 1, 0] }, b: { pieza: 't1', punto: 'y-' }, ancla: [0.6, 0.5, 0] };

/** Piezas enteras desde «Más»: normales, con sus uniones, y la que choca no se pone. */
async function enteras(t) {
  await t.poner([PLACA, CHICO('t1', 0.6, 0.6, 0), { ...CHICO('muro', -0.6, 0.6, 0), nombre: 'Muro' }], [U1]);
  await t.encuadrar();
  await t.tocarEn(await t.aP([0.6, 0.7, 0]));
  await t.tocar('[data-prueba="ctx-mas"]');
  await t.foto('11-mas');
  await t.tocar('[data-prueba="ctx-repetir"]');
  await t.lista();
  await esperar(300);
  afirmar((await estadoDe(t)).tipo === 'circulo' && (await t.hay('.bl-copia-num')) === 6, 'piezas: Repetir sale en «Más» y abre en círculo con 6');
  afirmar((await t.page.locator('[data-prueba="copia-4"]').getAttribute('data-estado')) === 'choca', 'piezas: la que choca con el Muro se marca');
  await t.revisarZonas('piezas');
  await t.foto('12-piezas');
  await t.tocar('[data-prueba="copia-2"]');
  await t.lista();
  await t.tocar('[data-prueba="operar-listo"]');
  await esperar(500);
  const g = await t.grafo();
  afirmar(g.piezas.length === 6 && g.uniones.length === 4, `piezas: 3 copias nuevas, cada una con su unión (${g.piezas.length} piezas, ${g.uniones.length} uniones)`);
  const aviso = await t.page.evaluate(() => [...document.querySelectorAll('[role="status"], .bl-aviso')].map((x) => x.textContent.trim()).filter((x) => /chocar|Muro/.test(x))[0] ?? null);
  afirmar(!!aviso, `piezas: avisa de la que no puso («${aviso}»)`);
  await t.foto('13-piezas-listo');
  await t.page.keyboard.press('Control+z');
  await esperar(400);
  const d = await t.grafo();
  afirmar(d.piezas.length === 3 && d.uniones.length === 1, 'piezas: un Deshacer las quita todas');
}

/** VA1–VA4. Termina con la caja abierta arriba. */
async function caja(t) {
  await t.poner([BLOQUE]);
  await t.encuadrar();
  afirmar((await t.hay('[data-prueba="forma-vaciar"]')) === 0, 'VA4: sin nada elegido no hay «Vaciar»');
  await t.tocarEn(await t.en(0, 0));
  await t.tocar('[data-prueba="ctx-modelar"]');
  if (!(await t.hay('[data-prueba="forma-vaciar"]')) && (await t.hay('[data-prueba="hoja-pestana-forma"]'))) await t.tocar('[data-prueba="hoja-pestana-forma"]');
  await t.foto('14-forma');
  // VA3: el primer cálculo no traba la pantalla; dice «Calculando…» mientras tanto.
  await t.page.evaluate(() => {
    window.__vioCalculando = false;
    new MutationObserver(() => {
      if (document.querySelector('.bl-vaciar[data-estado="calculando"]')) window.__vioCalculando = true;
    }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-estado'] });
  });
  await t.tocar('[data-prueba="forma-vaciar"]');
  await t.lista();
  afirmar(await t.page.evaluate(() => window.__vioCalculando), 'VA3: dice «Calculando…» mientras saca la primera forma');
  const lados = () => t.page.evaluate(() => [...document.querySelectorAll('[data-operar="cara"][aria-pressed="true"]')].map((x) => x.dataset.dato).join());
  afirmar((await t.hay('.bl-vaciar')) === 1 && (await lados()) === 'arriba', `VA1: abre con la cara de arriba abierta (${await lados()})`);
  afirmar(/^▼ /.test((await t.texto('[data-prueba="operar-peso"]')) ?? ''), `VA1: el peso baja junto al de la maciza (${await t.texto('[data-prueba="operar-peso"]')} de ${await t.texto('[data-prueba="operar-maciza"]')})`);
  await t.revisarZonas('VA1');
  await t.foto('15-va1');
  // Tocar una cara la abre, y otra vez la cierra.
  const frente = await t.en(60, -60);
  await t.tocarEn(frente);
  await t.lista();
  const dos = await lados();
  afirmar(dos.split(',').length === 2, `tocar una cara la abre (${dos})`);
  await t.tocar(`[data-prueba="operar-cara-${dos.split(',').find((x) => x !== 'arriba')}"]`);
  await t.lista();
  // La pared, jalando.
  const pared = () => t.page.locator('[data-prueba="operar-pared"]').inputValue();
  const antes = await pared();
  const c = await t.centro('[data-prueba="operar-asa-pared"]');
  const m = await t.aP([0, 0.5, 0]);
  await t.arrastrar([c, { x: c.x - (m.x - c.x) * 0.15, y: c.y - (m.y - c.y) * 0.15 }], async () => {
    afirmar(/^Pared \d+ mm$/.test((await t.texto('[data-prueba="operar-etiqueta"]')) ?? ''), `el asa dice la pared (${await t.texto('[data-prueba="operar-etiqueta"]')})`);
    await t.foto('16-pared');
  });
  await t.lista();
  afirmar((await pared()) !== antes, `el asa cambia la pared (${antes} → ${await pared()} mm)`);
  // VA2: la última no se abre (la izquierda se deja para el final: con solo dos paredes enfrentadas, la pieza quedaría en trozos).
  for (const l of ['abajo', 'derecha', 'frente', 'atras']) (await t.tocar(`[data-prueba="operar-cara-${l}"]`), await t.lista());
  for (const l of await t.page.evaluate(() => [...document.querySelectorAll('[data-operar="cara"][aria-pressed="false"]')].map((x) => x.dataset.dato))) (await t.tocar(`[data-prueba="operar-cara-${l}"]`), await t.lista());
  afirmar((await t.motivo()) === 'ultima' && (await t.texto('[data-prueba="operar-motivo"]')) === 'Deja al menos una cara cerrada.', 'VA2: la última cara no se abre, y lo dice');
  await t.foto('17-va2');
  await t.page.keyboard.press('Escape');
  await esperar(300);
  afirmar((await t.forma()) === null, 'Esc deja la pieza maciza');
  await t.tocarEn(await t.en(0, 0));
  if (!(await t.hay('[data-prueba="forma-vaciar"]'))) await t.tocar('[data-prueba="ctx-modelar"]');
  await t.tocar('[data-prueba="forma-vaciar"]');
  await t.lista();
  await t.tocar('[data-prueba="operar-listo"]');
  await esperar(1200);
  const f = await t.forma();
  afirmar(f && f.litros < 125 * 0.7 && f.convexos === 5, `la caja queda hueca, con un convexo por pared (${f?.litros.toFixed(1)} L, ${f?.convexos})`);
}

async function raton(nav) {
  const t = await abrir(nav, 'raton-1280x800', { viewport: { width: 1280, height: 800 } });
  await rin(t);
  await agujeros(t);
  await fila(t);
  await enteras(t);
  await caja(t);
  await cerrar(t);
}

async function dedo(nav, id, viewport) {
  const t = await abrir(nav, id, { viewport, hasTouch: true });
  await rin(t);
  await agujeros(t);
  await fila(t);
  await enteras(t);
  await caja(t);
  await cerrar(t);
}
const horizontal = (nav) => dedo(nav, 'horizontal-1366x1024', { width: 1366, height: 1024 });
const vertical = (nav) => dedo(nav, 'vertical-1024x1366', { width: 1024, height: 1366 });

/** Solo con teclado, y con el tema oscuro: el foco a cada botón y a cada asa, sin puntero. */
async function teclado(nav) {
  const t = await abrir(nav, 'teclado', { viewport: { width: 1280, height: 800 }, colorScheme: 'dark' });
  await dibujar(t, 'rectangulo', [20, -40], [200, 40]);
  const k = t.page.keyboard;
  const pulsar = async (s, tecla = 'Enter') => {
    await t.page.locator(`${s} >> visible=true`).first().focus();
    await k.press(tecla);
    await esperar(150);
    await t.lista();
  };
  await pulsar('[data-prueba="dib-girar"]');
  await pulsar('[data-prueba="operar-asa-vuelta"]', 'ArrowRight');
  const v = await t.page.locator('.bl-operar').getAttribute('data-vuelta');
  afirmar(v === '255', `las flechas en ⟲ dan 5° (${v})`);
  await pulsar('[data-prueba="operar-asa-punto-1"]', 'ArrowUp');
  afirmar((await t.motivo()) === null, 'las flechas mueven un punto del perfil 1 mm');
  await k.press('Enter');
  await esperar(500);
  await t.lista();
  const f = await t.forma();
  afirmar(!!f || (await t.hay('.bl-operar')) === 1, 'Intro sobre un asa no rompe nada');
  if (await t.hay('.bl-operar')) await pulsar('[data-prueba="operar-listo"]');
  await esperar(400);
  afirmar((await t.forma())?.vertices > 40, 'Girar aplicado con el teclado');
  await t.poner([BLOQUE]);
  await t.tocarEn(await t.en(0, 0));
  await pulsar('[data-prueba="ctx-modelar"]');
  await pulsar('[data-prueba="forma-vaciar"]');
  await pulsar('[data-prueba="operar-asa-pared"]', 'ArrowRight');
  afirmar((await t.page.locator('[data-prueba="operar-pared"]').inputValue()) === '51', 'las flechas en la pared dan 1 mm');
  await t.foto('1-va1-oscuro');
  await pulsar('[data-prueba="operar-cara-abajo"]', 'Space');
  afirmar((await t.page.locator('[data-prueba="operar-cara-abajo"]').getAttribute('aria-pressed')) === 'true', 'Espacio abre una cara');
  await pulsar('[data-prueba="operar-listo"]');
  await esperar(500);
  afirmar((await t.forma())?.litros < 90, 'Vaciar aplicado con el teclado');
  await t.poner([PLACA, CHICO('t1', 0.6, 0.6, 0)], [U1]);
  await t.encuadrar();
  await t.tocarEn(await t.aP([0.6, 0.7, 0]));
  await pulsar('[data-prueba="ctx-mas"]');
  await pulsar('[data-prueba="ctx-repetir"]');
  await pulsar('[data-prueba="copia-3"]', 'Space');
  afirmar((await t.texto('[data-prueba="operar-saltadas"]')) === '1', 'Espacio en un número lo salta');
  await t.foto('2-re3-oscuro');
  await pulsar('[data-prueba="operar-listo"]');
  await esperar(500);
  afirmar((await t.piezas()).length === 6, `Repetir aplicado con el teclado (${(await t.piezas()).length} piezas)`);
  await cerrar(t);
}

/** En la prueba, una pieza que se deja caer sobre una caja vaciada entra y queda adentro. */
async function prueba(nav) {
  const t = await abrir(nav, 'prueba', { viewport: { width: 1280, height: 800 } });
  await caja(t);
  const hueca = (await t.piezas())[0];
  // Con el carro de ejemplo, que es lo que se maneja; la caja va suelta a su lado. Las piezas de una misma creación no chocan entre sí en la Prueba (ya era
  // así), de modo que lo que cae adentro es un objeto suelto del mundo.
  await t.page.goto(`http://127.0.0.1:${PUERTO}/?ejemplo=carro`);
  await t.page.waitForFunction(() => window.__blocky?.f10 && window.__blocky.estado().grafo.piezas.length > 3, null, { timeout: 60000 });
  // El taller del mundo se carga al usarlo: se abre y se cierra (V).
  await t.page.keyboard.press('v');
  await t.page.waitForFunction(() => !!window.__blockyF12?.modo(), null, { timeout: 15000 });
  await esperar(500);
  await t.page.keyboard.press('v');
  await t.page.waitForFunction(() => window.__blocky.estado().modo === 'taller', null, { timeout: 8000 });
  const carro = await t.grafo();
  const alto = async (malla) => {
    const { malla: suya, ...maciza } = { ...hueca, posicion: [3, 0.25, 0] };
    await t.page.evaluate((g) => window.__blocky.f10.abrirGrafo(g), { ...carro, piezas: [...carro.piezas, { ...maciza, ...(malla ? { malla: suya } : {}) }] });
    await t.page.evaluate(() => {
      const caja = { id: 'cae', tipo: 'suelto', posicion: [3, 1.1, 0], medidas: [0.2, 0.2, 0.2], rotacion: [0, 0, 0], friccion: 0.6, rebote: 0, masaKg: 2, forma: 'caja' };
      window.__blockyF12.modo().elementosParaPrueba = () => [caja];
    });
    await esperar(500);
    await t.page.locator('[data-prueba="probar"]').first().click();
    // Con una suelta, la Prueba avisa y pide confirmar (una vez).
    await esperar(600);
    if (await t.hay('[data-prueba="aviso-probar-igual"]')) await t.page.locator('[data-prueba="aviso-probar-igual"]').click();
    await t.page.waitForFunction(() => window.__blocky.estado().modo === 'manejo', null, { timeout: 8000 });
    await esperar(2500);
    const y = await t.page.evaluate(() => window.__blockyF12.poses().find((p) => p.id === 'cae')?.posicion ?? null);
    await t.foto(malla ? '18-prueba-hueca' : '19-prueba-maciza');
    await t.page.locator('[data-prueba="volver"]').click({ timeout: 5000 });
    await esperar(1000);
    return y;
  };
  const y1 = await alto(true);
  const y0 = await alto(false);
  afirmar(!!y1 && y1[1] < 0.25, `en la Prueba la pieza entra en la caja vaciada (queda a ${y1?.[1].toFixed(2)} m)`);
  afirmar(!!y0 && y0[1] > 0.5, `y sobre la maciza se queda encima (${y0?.[1].toFixed(2)} m)`);
  await cerrar(t);
}

/** El teléfono no es foco: solo que nada se salga. */
async function telefono(nav) {
  const t = await abrir(nav, 'telefono-390x844', { viewport: { width: 390, height: 844 }, hasTouch: true });
  await t.tocarEn(await t.en(0, 0));
  await t.tocar('[data-prueba="ctx-modelar"]');
  if (!(await t.hay('[data-prueba="forma-vaciar"]')) && (await t.hay('[data-prueba="hoja-pestana-forma"]'))) await t.tocar('[data-prueba="hoja-pestana-forma"]');
  await t.tocar('[data-prueba="forma-vaciar"]');
  await t.lista();
  await t.revisarZonas('teléfono');
  await t.foto('1-va1');
  await cerrar(t);
}

const PARTES = { raton, horizontal, vertical, teclado, prueba, telefono };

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
  console.log(fallas.length ? `\n${fallas.length} fallas` : '\n✓ operar-f23: todo en verde');
  process.exit(fallas.length ? 1 : 0);
})();
