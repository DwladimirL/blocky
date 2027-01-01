// F17 (BL-T17-GUIA, `MotorChico.md` v2 y `MesaDetalle.md` P1–P4, D-152): la guía del motor de punta a punta, con ratón, con el dedo y con teclado.
// - Tarea O: del taller vacío a un motor de un cilindro que gira en el banco, contando pasos (tope 14; con «Completar», 11), sin abrir «Unir» ni escribir medidas.
// - Tarea P: cambiar una medida del motor montado y volver al vehículo (tope 6).
// - Los estados V1, G1–G11, A1–A4 y P1–P4, con una captura de cada uno; y lo que cuesta la guía con 40 piezas en el conjunto y 100 en el vehículo.
// Tamaños: 1280 × 800 con ratón y teclado; 1366 × 1024 y 1024 × 1366 (iPad Air 13") con toque; en los tres, la tarea O también con teclado.
// Uso: node tests/e2e/guia-f17.cjs   (levanta Vite en modo dev; no corre en el CI). SOLO=laptop deja un tamaño, PARTE=tareas, mesa o montado una parte, PUERTO=<n> permite correrlos a la vez y CAPTURAS=<carpeta>.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..');
const CAPTURAS = process.env.CAPTURAS ?? path.join(RAIZ, 'tests', 'capturas', 'guia-f17');
const PUERTO = Number(process.env.PUERTO ?? 4281);
const TAMANOS = [
  { id: 'laptop-1280x800', w: 1280, h: 800, tactil: false },
  { id: 'ipad-1024x1366', w: 1024, h: 1366, tactil: true },
  { id: 'ipad-1366x1024', w: 1366, h: 1024, tactil: true },
].filter((t) => !process.env.SOLO || t.id.includes(process.env.SOLO));
const PARTE = process.env.PARTE ?? '';
const TOPE = { tareaO: 14, completar: 11, tareaP: 6, ms: 8, mesa: 11 };
const fallas = [];
const cifras = [];

/** Los motores de cada estado salen de las ayudas de Vitest (`motorAMano`: chasis b1, bloque m1, cigüeñal c1, biela d1, pistón p1, culata k1, tanque t1). */
async function vehiculos(servidor) {
  const { motorAMano, sin, junto } = await servidor.ssrLoadModule('/tests/unit/motor-chico/ayudas.ts');
  const DEL_MOTOR = /^(o-)?[mcdpkt]1$|^x1$|^v\d+$/;
  const conjunto = (g) => {
    const { anclaBanco: _a, ...resto } = g;
    return { ...resto, piezas: g.piezas.map((p) => (DEL_MOTOR.test(p.uid) ? { ...p, conjunto: 'conjunto-1' } : p)), conjuntos: [{ id: 'conjunto-1', nombre: 'Motor <b>1</b>', posicion: [0, 0, 0], rotacion: [0, 0, 0] }] };
  };
  const suelto = (op, ...menos) => conjunto(sin(motorAMano(op), 'b1', ...menos));
  const sinUnion = (g, ...uids) => ({ ...g, uniones: g.uniones.filter((u) => !uids.includes(u.uid)) });
  const corrida = (g, uid, d) => ({ ...g, piezas: g.piezas.map((p) => (p.uid === uid ? { ...p, posicion: p.posicion.map((x, i) => x + d[i]) } : p)) });
  const viga = (posicion, rotacion) => ({ uid: 'x1', tipo: 'viga-chica', nombre: 'Viga <i>', posicion, rotacion, enGrilla: false, medidas: { largo: 100 }, conjunto: 'conjunto-1' });
  const conViga = (g, ...a) => ({ ...g, piezas: [...g.piezas, viga(...a)] });
  const montado = conjunto(motorAMano());
  montado.piezas = montado.piezas.map((p) => (p.uid === 't1' ? { ...p, conjunto: undefined } : p));
  // 40 piezas en el conjunto (el motor y 35 vigas chicas en pared) y 100 en el vehículo.
  const grande = conjunto(motorAMano());
  grande.piezas = grande.piezas.map((p) => (p.uid === 't1' ? { ...p, conjunto: undefined } : p));
  for (let i = 0; i < 35; i++) {
    const [col, alto] = [i % 5, Math.floor(i / 5)];
    grande.piezas.push({ uid: `v${i}`, tipo: 'viga-chica', posicion: [0.1 + col * 0.2 - 0.4, 0.525 + alto * 0.05, 0.2], rotacion: [0, 0, 0], enGrilla: false, conjunto: 'conjunto-1' });
    if (alto > 0) grande.uniones.push({ uid: `w${i}`, tipo: 'fija', a: { pieza: `v${i - 5}`, punto: 'y+' }, b: { pieza: `v${i}`, punto: 'y-' } });
    else if (col > 0) grande.uniones.push({ uid: `w${i}`, tipo: 'fija', a: { pieza: `v${i - 1}`, punto: 'x+' }, b: { pieza: `v${i}`, punto: 'x-' } });
    else grande.uniones.push({ uid: `w${i}`, tipo: 'fija', a: { pieza: 'b1', punto: 'libre' }, b: { pieza: 'v0', punto: 'libre' }, ancla: [-0.2, 0.5, 0.2] });
  }
  for (let i = 0; i < 58; i++) {
    const antes = i === 0 ? 'b1' : `y${i - 1}`;
    grande.piezas.push({ uid: `y${i}`, tipo: 'bloque', posicion: [0.5 * (i + 1), 0.25, 0], rotacion: [0, 0, 0], enGrilla: true });
    grande.uniones.push({ uid: `yu${i}`, tipo: 'fija', a: { pieza: antes, punto: 'x+' }, b: { pieza: `y${i}`, punto: 'x-' } });
  }
  return {
    suelto: suelto(),
    G1: suelto({}, 'd1', 'p1', 'k1', 't1'),
    G2: corrida(sinUnion(suelto({}, 't1'), 'u3', 'u4'), 'd1', [0, 0.02, 0]),
    G3: suelto({ carrera: 80, largo: 100, alto: 230 }),
    G4: conViga(suelto({}, 't1'), [0.06, 0.58, 0], [0, 90, 0]),
    G6: conViga(suelto({}, 'd1', 'p1', 'k1', 't1'), [0, 0.68, 0], [0, 0, 90]),
    G7: suelto({}, 't1'),
    G8: { ...suelto(), cables: [] },
    G11: conjunto(junto(sin(motorAMano(), 'b1', 't1', 'k1'), sin(motorAMano(), 'b1', 't1', 'k1', 'p1', 'd1'), 'o-', [0.4, 0, 0])),
    dosAMedias: suelto({}, 'k1', 't1', 'd1'),
    sinPiston: suelto({}, 'k1', 't1', 'p1'),
    montado,
    montadoSinTanque: { ...montado, ...sin(montado, 't1') },
    grande,
  };
}

function primerNivel() {
  const ve = (e) => e.checkVisibility({ visibilityProperty: true }) && e.getBoundingClientRect().width > 0;
  return [...document.querySelectorAll('button, [role=button], [role=tab], input, select, textarea, a[href]')].filter((e) => ve(e) && !e.closest('[data-pieza], [data-mot], [data-motor], [data-ensamble], .bl-arbol, .bl-insp-sec, #bl-pestana-ensambles')).map((e) => e.dataset.prueba || e.dataset.accion || e.textContent.trim());
}

async function probar(nav, t, motores) {
  console.log(`\n— ${t.id} (${t.tactil ? 'toque' : 'ratón'} y teclado) —`);
  const afirmar = (cond, msg) => {
    if (!cond) fallas.push(`${t.id}: ${msg}`);
    console.log(`  ${cond ? '✓' : '✗'} ${msg}`);
  };
  const ctx = await nav.newContext({ viewport: { width: t.w, height: t.h }, hasTouch: t.tactil, isMobile: t.tactil, deviceScaleFactor: process.env.CAPTURAS ? 2 : 1 });
  const page = await ctx.newPage();
  await require('./en-piezas.cjs')(page); // F20: la paleta a la vista
  const errores = [];
  page.on('pageerror', (e) => errores.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errores.push(m.text()));
  const esperar = (ms) => page.waitForTimeout(ms);
  const grafo = () => page.evaluate(() => window.__blocky.estado().grafo);
  const ve = (s) => page.evaluate((x) => [...document.querySelectorAll(x)].some((e) => e.checkVisibility()), s);
  const hasta = (s) => page.waitForFunction((x) => [...document.querySelectorAll(x)].some((e) => e.checkVisibility()), s, { timeout: 6000 }).then(() => true, () => false);
  const leer = (s) => page.evaluate((x) => [...document.querySelectorAll(x)].find((e) => e.checkVisibility())?.textContent.replace(/\s+/g, ' ').trim() ?? null, s);
  const foto = (n) => page.screenshot({ path: path.join(CAPTURAS, `${t.id}-${n}.png`) });
  const tecla = async (k) => {
    await page.keyboard.press(k);
    await esperar(200);
  };
  const tocar = async (s) => {
    const l = page.locator(`${s} >> visible=true`).first();
    if (t.tactil) await l.tap({ timeout: 6000 });
    else await l.click({ timeout: 6000 });
    await esperar(200);
  };
  const tomar = (id) => tocar(`[data-pieza="${id}"]`);
  const tocarEn = async (q) => {
    const { x, y } = await page.evaluate((p) => window.__blocky.escena.aPantalla(p), q);
    if (t.tactil) await page.touchscreen.tap(x, y);
    else await page.mouse.click(x, y);
    await esperar(300);
  };
  const abrir = async (g, enMesa = true) => {
    await page.evaluate(([p, si]) => {
      window.__blocky.f10.abrirGrafo({ ...structuredClone(window.__blocky.estado().grafo), conjuntos: undefined, ...p });
      if (si) window.__blockyGuia.abrir('conjunto-1');
    }, [g, enMesa]);
    await esperar(700);
  };
  const deCero = async () => {
    // Sin el vehículo que dejó guardado la pasada anterior.
    await page.goto(`http://127.0.0.1:${PUERTO}/favicon.svg`);
    await page.evaluate(async () => {
      localStorage.clear();
      for (const { name } of await indexedDB.databases()) indexedDB.deleteDatabase(name);
    });
    await page.goto(`http://127.0.0.1:${PUERTO}/`);
    await page.waitForFunction(() => !!window.__blockyGuia, null, { timeout: 90000 });
    await esperar(700);
  };
  const guia = (codigo) => hasta(`.bl-mesa-panel .bl-guia[data-codigo="${codigo}"]`);
  const deshaceUno = async (msg, accion) => {
    const antes = JSON.stringify(await grafo());
    await accion();
    await esperar(200);
    const despues = JSON.stringify(await grafo());
    if (antes !== despues) await tocar('[data-accion="deshacer"]');
    afirmar(antes !== despues && JSON.stringify(await grafo()) === antes, `${msg}, y un Deshacer lo quita entero`);
  };

  const cerrar = async () => {
    afirmar(errores.length === 0, `sin errores de consola${errores.length ? `: ${[...new Set(errores)].slice(0, 3).join(' | ')}` : ''}`);
    await ctx.close();
  };

  // — Tarea O —
  const gira = async () => {
    if (!(await page.waitForFunction(() => document.querySelector('#bl-app').dataset.modo === 'manejo', null, { timeout: 20000 }).then(() => true, () => false))) return false;
    await hasta('.bl-banco6');
    return page.waitForFunction(() => /([1-9]\d*) rpm/.test([...document.querySelectorAll('.bl-hud, .bl-banco6')].map((e) => e.textContent.replace(/\s+/g, ' ')).join(' ')), null, { timeout: 20000 }).then(() => true, () => false);
  };
  const tareaO = async (modo, completar) => {
    await deCero();
    let pasos = 0;
    let uso = false;
    const paso = async (f) => {
      pasos++;
      await f();
      uso ||= await ve('.bl-unir, [data-prueba="hoja-conectar"], .bl-hoja-medidas');
    };
    const teclado = modo === 'teclado';
    const ir = () => (teclado ? tecla('KeyQ') : tocar('.bl-mesa-panel .bl-guia-accion'));
    await paso(() => (teclado ? tecla('KeyK') : tomar('piezas-chicas')));
    await paso(() => (teclado ? ir() : tomar('motor-bloque')));
    if (!completar) await esperar(400);
    const van = completar ? ['ciguenal', null, 'culata'] : ['ciguenal', 'biela', 'piston', 'culata'];
    for (const papel of van) {
      if (papel === null) {
        await paso(() => (teclado ? tecla('Shift+KeyQ') : tocar('[data-guia="completar"]')));
        continue;
      }
      await paso(() => (teclado ? ir() : tomar(`motor-${papel}`)));
      if (papel === 'biela' && !completar) await foto(`O-${modo}-biela-en-su-lugar`);
      await paso(() => (teclado ? tecla('Enter') : modo === 'raton' ? page.evaluate(() => window.__blocky.escena.aPantalla(window.__blocky.estado().candidata.pieza.posicion)).then(async ({ x, y }) => (await page.mouse.click(x, y), esperar(300))) : tocar('[data-mano="colocar"]')));
    }
    await paso(ir);
    const listo = await guia('listo');
    if (!completar) await foto(`O-${modo}-listo`);
    await paso(ir);
    const ok = listo && (await gira());
    const tope = completar ? TOPE.completar : TOPE.tareaO;
    if (!completar) await foto(`O-${modo}-gira`);
    afirmar(ok && pasos <= tope && !uso, `tarea O${completar ? ' con «Completar»' : ''} (${modo}): gira en ${pasos} pasos (tope ${tope})${uso ? ' y abrió Unir o Medidas' : ''}`);
    cifras.push(`${t.id}: tarea O${completar ? ' con «Completar»' : ''} con ${modo}, ${pasos} pasos`);
    await tecla('Escape');
    afirmar(await guia('listo'), 'del banco se vuelve a la mesa, que sigue en «Listo»');
  };
  const mando = t.tactil ? 'dedo' : 'raton';
  if (PARTE === '' || PARTE === 'tareas') {
    await tareaO(mando, false);
    await tareaO('teclado', false);
    await tareaO(mando, true);
    await tareaO('teclado', true);
  }
  if (PARTE === 'tareas') return cerrar();

  if (PARTE !== 'montado') {
  // — V1 —
  await deCero();
  await tomar('piezas-chicas');
  afirmar(await guia('empieza'), `V1: «${await leer('.bl-mesa-panel .bl-guia-ahora h3')}»`);
  const nivel = await page.evaluate(primerNivel);
  const suyos = nivel.filter((x) => !/^guia-/.test(x));
  afirmar(suyos.length <= TOPE.mesa, `V1: primer nivel de la mesa, ${suyos.length} y el botón de la guía (tope ${TOPE.mesa})`);
  cifras.push(`${t.id}: primer nivel de la mesa ${suyos.length}, y con el botón de la guía ${nivel.length}`);
  await foto('V1');

  // — G1 y G5 —
  await abrir(motores.G1);
  afirmar((await guia('falta-biela')) && (await ve('.bl-lugar')) && /Aquí va la biela/.test(await leer('.bl-lugar')) && (await ve('.bl-mesa-paleta .bl-herramienta--sigue[data-pieza="motor-biela"]')), `G1: «${await leer('.bl-mesa-panel .bl-guia-ahora')}»`);
  const chicos = await page.evaluate(() => [...document.querySelectorAll('.bl-guia button')].filter((b) => b.checkVisibility() && b.getBoundingClientRect().height < 44).length);
  afirmar(chicos === 0, 'G1: los botones de la guía miden 44 px o más');
  await foto('G1');
  await deshaceUno('G5: Completar pone la biela y el pistón', async () => {
    await tocar('[data-guia="completar"]');
    afirmar((await hasta('[data-guia-aviso="completado"]')) && /Puse la biela y el pistón/.test(await leer('[data-guia-aviso="completado"]')), `G5: «${await leer('[data-guia-aviso="completado"]')}»`);
    await foto('G5');
  });

  // — Los demás estados, con lo que hace su botón —
  await abrir(motores.G2);
  afirmar(await guia('unir'), `G2: «${await leer('.bl-mesa-panel .bl-guia-ahora')}»`);
  await foto('G2');
  await deshaceUno('G2: Juntarlas', () => tocar('[data-guia="arreglar"]'));
  await abrir(motores.G3);
  afirmar((await guia('biela-no-gira')) && (await ve('.bl-guia-ahora[data-tono="mal"]')), `G3: «${await leer('.bl-mesa-panel .bl-guia-ahora')}»`);
  await foto('G3');
  await deshaceUno('G3: la biela que sí sirve', async () => {
    await tocar('[data-guia="arreglar"]');
    afirmar(await guia('listo'), 'G3: con esa biela, listo');
  });
  await abrir(motores.G4);
  afirmar((await guia('choca')) && (await ve('.bl-lugar--estorba')) && /Viga <i>/.test(await leer('.bl-mesa-panel .bl-guia-ahora')), `G4: «${await leer('.bl-mesa-panel .bl-guia-ahora')}»`);
  await foto('G4');
  await tocar('[data-guia="arreglar"]');
  afirmar(/Viga <i>/.test((await leer('.bl-ctx-nom')) ?? ''), 'G4: elige la que estorba');
  await abrir(motores.G6);
  afirmar((await guia('falta-biela')) && (await ve('.bl-guia[data-completar="no"]')), `G6: «${await leer('.bl-mesa-panel .bl-guia-ahora')}»`);
  await foto('G6');
  await abrir(motores.G7);
  afirmar((await guia('sin-tanque')) && !(await ve('.bl-guia-ahora[data-tono="listo"]')), `G7: «${await leer('.bl-mesa-panel .bl-guia-ahora')}»`);
  await foto('G7');
  await deshaceUno('G7: Poner tanque con cable', async () => {
    await tocar('[data-guia="arreglar"]');
    afirmar(await guia('listo'), 'G7: con el tanque, listo');
  });
  await abrir(motores.G8);
  afirmar(await guia('sin-cable'), `G8: «${await leer('.bl-mesa-panel .bl-guia-ahora')}»`);
  await foto('G8');
  await deshaceUno('G8: Cablear al tanque', () => tocar('[data-guia="arreglar"]'));
  await abrir(motores.suelto);
  await page.evaluate(() => window.__blockyGuia.litros({ t1: 0 }));
  afirmar((await guia('vacio')) && /0 de 60/.test(await leer('.bl-mesa-panel .bl-guia-ahora')), `G9: «${await leer('.bl-mesa-panel .bl-guia-ahora')}»`);
  await foto('G9');
  await tocar('[data-guia="arreglar"]');
  afirmar((await guia('listo')) && /[\d,]+ kW/.test(await leer('.bl-mesa-panel .bl-guia-cifras')), `G10: «${await leer('.bl-mesa-panel .bl-guia-ahora')}» · ${await leer('.bl-mesa-panel .bl-guia-cifras')}`);
  await foto('G10');
  // Sin una pieza, «Listo» se va en el mismo cuadro.
  await tocarEn((await grafo()).piezas.find((p) => p.uid === 'k1').posicion);
  await tocar('.bl-ctx [data-accion="quitar"]');
  afirmar((await guia('falta-culata')) && !(await ve('.bl-guia-ahora[data-tono="listo"]')), 'sin la culata deja de decir «Listo»');
  await abrir(motores.G11);
  await tocarEn((await grafo()).piezas.find((p) => p.uid === 'o-c1').posicion);
  afirmar((await ve('.bl-guia[data-motor="2"]')) && /Motor 2 de 2/.test(await leer('.bl-guia-cuenta')), `G11: «${await leer('.bl-mesa-panel .bl-guia-cuenta')}», ${await leer('.bl-mesa-panel .bl-guia-ahora h3')}`);
  await foto('G11');
  await tocar('[data-guia="otro-motor"]');
  afirmar(await ve('.bl-guia[data-motor="1"]'), `G11: «Ver el motor 1» · ${await leer('.bl-mesa-panel .bl-guia-ahora h3')}`);

  // — A1 a A4: la pieza en la mano —
  await abrir(motores.sinPiston);
  await tomar('motor-piston');
  afirmar(await ve('.bl-mano[data-estado="conector"]'), `A1: «${await leer('.bl-mano-texto')}»`);
  await foto('A1');
  await tocar('[data-prueba="mano"] [data-prueba="medida-mas"]');
  await tocar('[data-prueba="mano"] [data-prueba="medida-mas"]');
  afirmar(await hasta('.bl-mano[data-motivo="grueso"]'), `A3: «${await leer('.bl-mano-texto')}» · ${await leer('[data-mano="arreglar"]')}`);
  await foto('A3');
  await tocar('[data-mano="arreglar"]');
  afirmar(!(await ve('.bl-mano[data-motivo]')) && /se une a la Biela · sube y baja 50 mm|en su lugar/.test(await leer('.bl-mano-texto')), `A3: arreglado, «${await leer('.bl-mano-texto')}»`);
  await tecla('Escape');
  await abrir(motores.dosAMedias);
  await tomar('motor-biela');
  afirmar(await ve('.bl-mano[data-conectores="2"]'), `A2: «${await leer('.bl-mano-texto')}»`);
  await foto('A2');
  for (let i = 0; i < 5; i++) await tocar('[data-prueba="mano"] [data-prueba="medida-menos"]');
  afirmar(await hasta('.bl-mano[data-motivo="corta"]'), `A4: «${await leer('.bl-mano-texto')}» · ${await leer('[data-mano="arreglar"]')}`);
  await foto('A4');
  await tocar('[data-mano="arreglar"]');
  await deshaceUno('A2: la biela y el pistón que baja, juntos', () => tocar('[data-mano="colocar"]'));
  await tecla('Escape');

  // — P1 a P4: el paso de la medida —
  await deCero();
  await tomar('piezas-chicas');
  await tomar('viga-chica');
  await tomar('viga-chica');
  await tocar('[data-prueba="mano"] [data-prueba="medida-mas"]');
  afirmar(await ve('.bl-mano .bl-paso-medida'), `P1: «${await leer('.bl-mano .bl-paso-medida__valor')}» en la mano`);
  await foto('P1');
  await tecla('Escape');
  await tocarEn((await grafo()).piezas[0].posicion);
  const valor = async () => Number((await leer('.bl-ctx .bl-paso-medida__valor b')).replace(/\D/g, ''));
  const v0 = await valor();
  await foto('P2');
  await deshaceUno('P2: + cambia el largo', async () => {
    await tocar('.bl-ctx [data-prueba="medida-mas"]');
    afirmar((await valor()) > v0, `P2: de ${v0} a ${await valor()} mm`);
  });
  await tecla('Equal');
  await tecla('Equal');
  const conTeclas = await valor();
  await tecla('Minus');
  afirmar(conTeclas > v0 && (await valor()) < conTeclas, `P2: + y − del teclado, ${v0} → ${conTeclas} → ${await valor()} mm`);
  await tocar('.bl-ctx [data-medida="hoja"]');
  afirmar((await ve('.bl-hoja-medidas')) && /kg.*kg/.test(await leer('.bl-hoja-medidas__peso')), `P3: «${await leer('.bl-hoja-medidas__fila')}»`);
  await foto('P3');
  await tecla('Escape');
  afirmar(!(await ve('.bl-hoja-medidas')) && (await ve('.bl-ctx')), 'P3: Esc la cierra y la pieza sigue elegida');
  // Mantener el botón repite.
  const caja = await page.locator('.bl-ctx [data-prueba="medida-mas"]').boundingBox();
  const [mx, my] = [caja.x + caja.width / 2, caja.y + caja.height / 2];
  if (t.tactil) {
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: mx, y: my, id: 1 }] });
    await esperar(2500);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } else {
    await page.mouse.move(mx, my);
    await page.mouse.down();
    await esperar(2500);
    await page.mouse.up();
  }
  await esperar(200);
  afirmar(await ve('.bl-ctx .bl-paso-medida[data-tope="max"]'), `P4: mantener llega al tope, «${await leer('.bl-ctx .bl-paso-medida__nota')}»`);
  await foto('P4');

  }
  if (PARTE === 'mesa') return cerrar();

  // — Tarea P: el motor montado —
  await deCero();
  await abrir(motores.montado, false);
  let pasos = 0;
  const paso = async (f) => (pasos++, await f());
  await paso(() => tocarEn([0, 0.66, 0.05]));
  await foto('tarea-P-elegido');
  await paso(() => tocar('.bl-ctx [data-accion="mesa"]'));
  await esperar(500);
  await paso(async () => tocarEn((await grafo()).piezas.find((p) => p.uid === 'k1').posicion));
  await foto('tarea-P');
  await paso(() => tocar('.bl-ctx [data-prueba="medida-mas"]'));
  await paso(() => tocar('[data-mesa="salir"]'));
  const m = await grafo();
  const med = (uid) => m.piezas.find((p) => p.uid === uid).medidas?.diametro;
  afirmar(pasos <= TOPE.tareaP && med('m1') === 55 && med('p1') === 55 && med('k1') === 55 && (await ve('[data-mesa-salida="sitio"]')), `tarea P: el cilindro montado pasa a ${med('m1')} mm en ${pasos} pasos (tope ${TOPE.tareaP})`);
  cifras.push(`${t.id}: tarea P, ${pasos} pasos`);

  // — Montado y sin tanque: la guía lo pide afuera —
  await abrir(motores.montadoSinTanque);
  afirmar(/Volver al vehículo/.test((await leer('.bl-mesa-panel .bl-guia-accion')) ?? ''), `montado sin tanque: «${await leer('.bl-mesa-panel .bl-guia-ahora')}»`);
  await foto('montado-sin-tanque');
  await tocar('.bl-mesa-panel .bl-guia-accion');
  afirmar(await ve('.bl-stats:not(.bl-mesa-panel) .bl-guia[data-codigo="sin-tanque"]'), `en el vehículo: «${await leer('.bl-guia-ahora')}»`);
  await foto('vehiculo-sin-tanque');

  // — Ritmo: 40 piezas en el conjunto y 100 en el vehículo —
  await abrir(motores.grande);
  const cuantas = await page.evaluate(() => [document.querySelector('#bl-app').dataset.piezas, window.__blocky.estado().grafo.piezas.length]);
  const p90 = (l) => [...l].sort((a, b) => a - b)[Math.floor(l.length * 0.9)];
  const max = (l) => Math.max(...l);
  const guiaMs = await page.evaluate(async () => {
    const l = [];
    for (let i = 0; i < 60; i++) {
      l.push(window.__blockyGuia.medir());
      if (i % 10 === 9) await new Promise((s) => requestAnimationFrame(s));
    }
    return l;
  });
  await tocarEn([0, 0.71, 0]);
  await tocar('.bl-ctx [data-medida="hoja"]');
  const pasoMs = await page.evaluate(async () => {
    const l = [];
    for (let i = 0; i < 40; i++) {
      window.__blockyMedidas.ms = 0;
      document.querySelector(`.bl-hoja-medidas [data-fila="diametro"] [data-sentido="${i % 2 ? -1 : 1}"]`).click();
      const { ms, total } = window.__blockyMedidas;
      l.push({ ms, total });
      await new Promise((s) => requestAnimationFrame(() => requestAnimationFrame(s)));
    }
    return l;
  });
  const [soloPaso, todo] = [pasoMs.map((x) => x.ms), pasoMs.map((x) => x.total)];
  afirmar(cuantas[0] === '40' && cuantas[1] === 100, `ritmo: ${cuantas[0]} piezas en el conjunto y ${cuantas[1]} en el vehículo`);
  afirmar(p90(guiaMs) <= TOPE.ms, `ritmo: calcular y dibujar la guía, p90 ${p90(guiaMs).toFixed(1)} ms, máximo ${max(guiaMs).toFixed(1)} ms (tope ${TOPE.ms})`);
  afirmar(p90(soloPaso) <= TOPE.ms, `ritmo: un paso de medida, p90 ${p90(soloPaso).toFixed(1)} ms, máximo ${max(soloPaso).toFixed(1)} ms (tope ${TOPE.ms})`);
  cifras.push(`${t.id}: guía p90 ${p90(guiaMs).toFixed(1)} ms (máx. ${max(guiaMs).toFixed(1)}); paso de medida p90 ${p90(soloPaso).toFixed(1)} ms (máx. ${max(soloPaso).toFixed(1)}); con el vehículo entero vuelto a dibujar, p90 ${p90(todo).toFixed(1)} ms (máx. ${max(todo).toFixed(1)})`);

  await cerrar();
}

(async () => {
  fs.mkdirSync(CAPTURAS, { recursive: true });
  const { createServer } = await import('vite');
  const servidor = await createServer({ root: RAIZ, cacheDir: process.env.PUERTO ? path.join(RAIZ, 'node_modules', `.vite-${PUERTO}`) : undefined, server: { port: PUERTO, host: '127.0.0.1', strictPort: true }, logLevel: 'error' });
  await servidor.listen();
  const nav = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  try {
    const motores = await vehiculos(servidor);
    for (const t of TAMANOS) await probar(nav, t, motores);
  } finally {
    await nav.close();
    await servidor.close();
  }
  console.log(`\n${cifras.map((c) => `· ${c}`).join('\n')}`);
  console.log(fallas.length ? `\n${fallas.length} fallas:\n${fallas.map((f) => `- ${f}`).join('\n')}` : '\nTodo pasa.');
  process.exit(fallas.length ? 1 : 0);
})();
