// F19 (BL-T19-MANEJO, `Marchas.md` v2, D-179, D-185): las marchas al manejar. Recorre los estados V1–V12 y L1–L4 con ratón, dedo y teclado, cuenta el primer nivel al manejar (12 o menos en
// el peor caso) y prueba los casos de abuso: soltar la pantalla con ▲ pulsado o perder el foco no sigue cambiando.
// Tamaños: 1024 × 1366 y 1366 × 1024 (iPad Air 13") con toque; 1280 × 800 con ratón y teclado. Capturas en tests/capturas/marchas-f19/ (o en CAPTURAS). OSCURO=1, en oscuro.
// Uso: node tests/e2e/marchas-f19.cjs   (levanta Vite en modo dev; no corre en el CI). SOLO=laptop deja un tamaño y PUERTO=<n> permite correr los tres a la vez.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..');
const CAPTURAS = process.env.CAPTURAS ?? path.join(RAIZ, 'tests', 'capturas', 'marchas-f19');
const PUERTO = Number(process.env.PUERTO ?? 4295);
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const TAMANOS = [
  { id: 'laptop-1280x800', w: 1280, h: 800, tactil: false },
  { id: 'ipad-1024x1366', w: 1024, h: 1366, tactil: true },
  { id: 'ipad-1366x1024', w: 1366, h: 1024, tactil: true },
].filter((t) => !process.env.SOLO || t.id.includes(process.env.SOLO));
const TOPE_PRIMER_NIVEL = 12;
const fallas = [];

/** Los puntos de entrada de primer nivel a la vista (la regla de `mesa-f17.cjs` y `taller-f9.cjs`). El joystick no cuenta: es el mando de conducir. */
function primerNivel() {
  return [...document.querySelectorAll('button, [role=button], [role=tab], input, select, textarea, a[href]')]
    .filter((e) => e.checkVisibility({ visibilityProperty: true }) && e.getBoundingClientRect().width > 0 && !e.closest('[data-pieza], [data-mot], [data-motor], [data-ensamble], .bl-arbol, .bl-insp-sec, #bl-pestana-ensambles'))
    .map((e) => ({ que: e.dataset.prueba || e.dataset.accion || e.getAttribute('aria-label') || e.textContent.trim(), ...(({ width, height }) => ({ w: Math.round(width), h: Math.round(height) }))(e.getBoundingClientRect()) }));
}

/** El vehículo con más botones al manejar: caja nueva, una cámara y un motor armado, hecho conjunto, que se ve por dentro. */
async function peorCaso(servidor) {
  const { carroConTransmision, UIDS_TRANSMISION: U } = await servidor.ssrLoadModule('/src/contratos/ejemplos/transmision.ts');
  const { conMotor } = await servidor.ssrLoadModule('/tests/unit/hoja-armado/ayudas.ts');
  const { conVolante, motorAMano } = await servidor.ssrLoadModule('/tests/unit/motor-chico/ayudas.ts');
  const carro = carroConTransmision();
  const g = conMotor(carro, conVolante(motorAMano()), 'a', [0, 0.9, -1.5]);
  for (const u of g.uniones) if (u.a.pieza === 'b3') u.a = { pieza: U.chasisAtras, punto: 'y+' };
  const deCarro = new Set([...carro.piezas.map((p) => p.uid), 'ab1']);
  return {
    ...g,
    piezas: [
      ...g.piezas.map((p) => (deCarro.has(p.uid) ? p : { ...p, conjunto: 'motor-1' })),
      { uid: 'camara1', tipo: 'camara', posicion: [0, 1.2, 1.4], rotacion: [0, 0, 0], enGrilla: true },
    ],
    uniones: [...g.uniones, { uid: 'ucam', tipo: 'fija', a: { pieza: U.chasis, punto: 'y+' }, b: { pieza: 'camara1', punto: 'base' } }],
    conjuntos: [{ id: 'motor-1', nombre: 'Motor de 1 cilindro', posicion: [0, 0, 0], rotacion: [0, 0, 0] }],
  };
}

async function probar(nav, t, peor) {
  console.log(`\n— ${t.id} (${t.tactil ? 'toque' : 'ratón y teclado'}) —`);
  const afirmar = (cond, msg) => {
    if (!cond) fallas.push(`${t.id}: ${msg}`);
    console.log(`  ${cond ? '✓' : '✗'} ${msg}`);
  };
  const ctx = await nav.newContext({ viewport: { width: t.w, height: t.h }, hasTouch: t.tactil, isMobile: t.tactil, deviceScaleFactor: 1, colorScheme: process.env.OSCURO ? 'dark' : 'light' });
  const page = await ctx.newPage();
  const errores = [];
  page.on('pageerror', (e) => errores.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errores.push(m.text()));
  // El motor de los vehículos de ejemplo del contrato no está en el catálogo del juego: entra aquí. Las cuatro piezas de la transmisión son las de verdad.
  await page.route('**/src/catalogo/motor-chico/index.ts*', async (r) => {
    const res = await r.fetch();
    await r.fulfill({ response: res, body: `${await res.text()}\nimport { PIEZAS_TRANSMISION_EJEMPLO } from '/src/contratos/ejemplos/transmision.ts';\nPIEZAS_F17.push(PIEZAS_TRANSMISION_EJEMPLO.find((p) => p.id === 'motor-con-brida'));\n` });
  });

  const ve = (s) => page.evaluate((x) => [...document.querySelectorAll(x)].some((e) => e.checkVisibility({ visibilityProperty: true })), s);
  const leer = (s) => page.evaluate((x) => [...document.querySelectorAll(x)].find((e) => e.checkVisibility())?.textContent.replace(/\s+/g, ' ').trim() ?? null, s);
  const foto = (n) => page.screenshot({ path: path.join(CAPTURAS, `${t.id}${process.env.OSCURO ? '-oscuro' : ''}-${n}.png`) });
  const tocar = async (s) => {
    const l = page.locator(`${s} >> visible=true`).first();
    if (t.tactil) await l.tap({ timeout: 6000, force: true });
    else await l.click({ timeout: 6000, force: true });
    await esperar(250);
  };
  const modo = () => page.evaluate(() => window.__blocky.estado().modo);
  const caja = () => page.evaluate(() => window.__blocky.estado().telemetria?.transmisiones?.[0] ?? null);
  const kmh = () => page.evaluate(() => window.__blocky.estado().telemetria.velocidadKmh);
  /** Espera a que se cumpla en la página, mirando cada cuadro. */
  const hasta = (f, ms = 15000, arg) => page.waitForFunction(f, arg, { timeout: ms, polling: 'raf' }).then(() => true, () => false);
  const marcha = (n, ms) => hasta((x) => document.querySelector('.bl-marcha')?.dataset.marcha === x, ms, String(n));
  /** Acelera (1), da atrás (−1) o suelta (0), como el joystick o W y S. */
  const mando = (v) => page.evaluate((x) => window.__blocky.entrada.fijarEje('acelerar', x, 'toque'), v);
  const frenar = (si) => page.evaluate((x) => window.__blocky.entrada.botonTactil('frenar', x), si);
  /** Un vehículo del ejemplo del contrato, con sus ajustes o por el nombre de su caso, que pesa como uno de verdad. */
  const abrir = async (o) => {
    if ((await modo()) === 'manejo') {
      await page.keyboard.press('Escape');
      await hasta(() => window.__blocky.estado().modo === 'taller');
    }
    await page.evaluate(async (op) => {
      const e = await import('/src/contratos/ejemplos/transmision.ts');
      const g = structuredClone(op.caso ? e.CASOS_TRANSMISION_EJEMPLO.find((c) => c.nombre === op.caso).grafo : e.carroConTransmision(op.ajustes ?? {}));
      for (const p of g.piezas) if (p.tipo === 'bloque') p.parametros.densidadKgM3 = op.densidad ?? 2400;
      window.__blocky.f10.abrirGrafo(g);
    }, o);
    await esperar(300);
  };
  const entrar = async () => {
    await page.evaluate(() => document.querySelector('#bl-lienzo').focus());
    await tocar('[data-accion="probar"]');
    if (!(await hasta(() => window.__blocky.estado().modo === 'manejo', 60000))) throw new Error('no entró a la prueba');
    await esperar(400);
  };
  const contar = async (que) => {
    const n = await page.evaluate(primerNivel);
    afirmar(n.length <= TOPE_PRIMER_NIVEL, `primer nivel ${que}: ${n.length} (tope ${TOPE_PRIMER_NIVEL}): ${n.map((c) => c.que).join(' · ')}`);
    afirmar(n.every((c) => c.w >= 44 && c.h >= 44), `${que}: todo mide 44 px o más (${n.filter((c) => c.w < 44 || c.h < 44).map((c) => `${c.que} ${c.w}×${c.h}`).join(', ') || 'todos'})`);
    return n.length;
  };

  await page.goto(`http://127.0.0.1:${PUERTO}/`);
  await page.waitForFunction(() => !!window.__blocky?.f10, null, { timeout: 90000 });
  await esperar(800);

  // — V1 y V2: empieza en automático y cambia solo —
  await abrir({});
  await entrar();
  afirmar((await ve('.bl-marcha[data-modo=auto]')) && /^Auto/.test((await leer('.bl-marcha')) ?? ''), 'V1: la placa dice «Auto»');
  afirmar((await ve('[data-marcha-subir]')) && (await ve('[data-marcha-bajar]')), 'V1: ▲ y ▼ a la vista: tocarlas pasa a Manual');
  await contar('en automático');
  await foto('V1');
  await mando(1);
  afirmar(await hasta(() => !!document.querySelector('.bl-marcha[data-cambia]')), 'V2: «cambia», con la vieja tachada y la nueva');
  await foto('V2');
  afirmar(/^cambia\S+▸\S+$/.test((await leer('.bl-marcha')) ?? '') || (await marcha(2)), 'V2: y llega sola');
  afirmar(await marcha(2), 'V2: 2.ª en automático');

  // — V4: la lista —
  await tocar('.bl-marcha');
  afirmar(await ve('.bl-marcha-lista'), 'V4: la placa abre la lista');
  afirmar((await leer('.bl-marcha-lista__marchas')) === 'RN12345', `V4: R, N y sus marchas (${await leer('.bl-marcha-lista__marchas')})`);
  afirmar(await ve('[data-poner="-1"][aria-disabled=true]'), 'V4: R apagada en marcha');
  await foto('V4');
  await tocar('[data-poner="-1"]');
  afirmar((await ve('.bl-marcha-lista')) && (await caja()).modo === 'automatico', 'V4: tocar R en marcha no cambia nada');
  if (t.tactil) await tocar('.bl-hud__cifras');
  else await page.keyboard.press('Escape');
  await esperar(200);
  afirmar(!(await ve('.bl-marcha-lista')) && (await modo()) === 'manejo', `V4: ${t.tactil ? 'tocar fuera' : 'Esc'} la cierra y se sigue manejando`);

  // — V3 y V7: manual —
  if (t.tactil) {
    await tocar('.bl-marcha');
    await tocar('[data-modo-marcha=manual]');
  } else await page.keyboard.press('KeyZ');
  await esperar(300);
  afirmar((await ve('.bl-marcha[data-modo=manual]')) && (await ve('[data-marcha-subir]')) && (await ve('[data-marcha-bajar]')), 'V3: «Manual», con ▲ y ▼');
  afirmar((await ve('[data-marcha-subir] kbd')) === !t.tactil, `V3: ${t.tactil ? 'sin' : 'con'} su tecla`);
  const sitios = await page.evaluate(() => ['[data-marcha-subir]', '.bl-marcha', '[data-marcha-bajar]', '.bl-boton--freno'].map((s) => document.querySelector(s)?.getBoundingClientRect()).map((r) => r && { x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width, h: r.height, b: r.bottom, t: r.top }));
  const [sube, placa, baja, freno] = sitios;
  if (t.tactil) afirmar(sube.b <= placa.t && placa.b <= baja.t && baja.b <= freno.t && sube.w === 72 && sube.h === 64 && Math.abs(placa.x - freno.x) < 2, 'V3: ▲, la placa, ▼ y Freno, de arriba abajo; 72 × 64');
  else afirmar(baja.x < placa.x && placa.x < sube.x && sube.w === 60 && sube.h === 80, 'V3: ▼, la placa y ▲ en fila; 60 × 80');
  await contar('en manual');
  await foto('V3');
  const antes = (await caja()).puesta;
  if (t.tactil) await tocar('[data-marcha-subir]');
  else await page.keyboard.press('Period');
  afirmar(await hasta((n) => (window.__blocky.estado().telemetria.transmisiones[0].puesta) === n, 5000, antes + 1), `V3: sube a ${antes + 1}`);
  if (t.tactil) await tocar('[data-marcha-bajar]');
  else await page.keyboard.press('Comma');
  afirmar(await hasta((n) => (window.__blocky.estado().telemetria.transmisiones[0].puesta) === n, 5000, antes), `V3: y baja a ${antes}`);
  await mando(0);

  // — Abuso: con ▲ apretado se suelta la pantalla o se pierde el foco —
  await page.evaluate(() => {
    const b = document.querySelector('[data-marcha-subir]');
    b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 7, button: 0 }));
    window.dispatchEvent(new Event('blur'));
  });
  await esperar(1500);
  afirmar((await caja()).puesta === antes + 1, 'abuso: ▲ apretado y sin foco sube una, y no sigue');
  if (!t.tactil) {
    await page.keyboard.down('Comma');
    for (let i = 0; i < 6; i++) await page.keyboard.down('Comma');
    await esperar(900);
    await page.keyboard.up('Comma');
    afirmar((await caja()).puesta === antes, 'abuso: mantener la coma baja una, no todas');
  }

  // — V6: neutro —
  await tocar('.bl-marcha');
  await tocar('[data-poner="0"]');
  await esperar(500);
  afirmar((await ve('.bl-marcha[data-marcha=N]')) && /En neutro\. El motor gira y las ruedas no reciben fuerza\./.test((await leer('[data-aviso-transmision]')) ?? ''), 'V6: N, y dice que no pasa fuerza');
  await foto('V6');
  await mando(1);
  await esperar(1200);
  const enN = await page.evaluate(() => { const x = window.__blocky.estado().telemetria; return { suena: x.rpmMotor, motor: x.transmisiones[0].rpmMotor }; });
  afirmar(enN.motor > 1000 && Math.abs(enN.suena - enN.motor) < 1, `sonido: en neutro sigue las vueltas del motor (${Math.round(enN.motor)} rpm)`);
  await mando(0);

  // — V5: reversa, en automático —
  if (t.tactil) {
    await tocar('.bl-marcha');
    await tocar('[data-modo-marcha=automatico]');
  } else await page.keyboard.press('KeyZ');
  await frenar(true);
  await hasta(() => Math.abs(window.__blocky.estado().telemetria.velocidadKmh) < 1, 20000);
  await frenar(false);
  await mando(-1);
  afirmar(await marcha('R'), 'V5: parado y pidiendo atrás, entra R');
  await foto('V5');
  await esperar(1200);
  afirmar((await kmh()) > 1, 'V5: y anda hacia atrás');
  await mando(0);

  // — La repetición enseña la marcha —
  await tocar('[data-prueba="repeticion-abrir"]');
  await esperar(700);
  afirmar(/^(R|N|\d)$/.test((await leer('[data-prueba="repeticion-marcha"]')) ?? '') && !(await ve('.bl-marcha')), `la repetición enseña la marcha (${await leer('[data-prueba="repeticion-marcha"]')})`);
  await foto('repeticion');
  await page.keyboard.press('Escape');
  await esperar(500);

  // — «Más»: lo que se quitó de la vista se sigue alcanzando —
  afirmar(!(await ve('.bl-barra [data-accion="deshacer"]')) && !(await ve('.bl-barra [data-accion="rehacer"]')) && !(await ve('[data-accion="planos"]')), 'al manejar no están ↶, ↷ ni Planos');
  afirmar((await page.evaluate(() => [...document.querySelectorAll('button')].filter((b) => /◀ Taller/.test(b.textContent) && b.checkVisibility()).length)) === 1, 'un solo «Taller»');
  await tocar('[data-prueba="primeros-mas"]');
  afirmar((await ve('[data-prueba="mas-graficas"]')) && (await ve('[data-prueba="mas-silencio"]')) && (await ve('[data-prueba="menu-mas"] [data-prueba="boton-via"]')), '«Más» lleva Gráficas, Sonido y Vía (o Mundo)');
  afirmar(await page.evaluate(() => document.activeElement?.dataset.prueba === 'mas-graficas'), 'y al abrir, el foco va a su primera fila');
  afirmar(await page.evaluate(() => { const r = document.querySelector('[data-prueba="menu-mas"]').getBoundingClientRect(); return r.top >= 0 && r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; }), 'el menú cabe en la pantalla');
  await foto('mas');
  const sonido = await leer('[data-prueba="mas-silencio"]');
  await tocar('[data-prueba="mas-silencio"]');
  await tocar('[data-prueba="primeros-mas"]');
  afirmar((await leer('[data-prueba="mas-silencio"]')) !== sonido, `Sonido se apaga y se enciende (${sonido} → ${await leer('[data-prueba="mas-silencio"]')})`);
  await tocar('[data-prueba="mas-graficas"]');
  afirmar(await ve('.bl-telemetria__cuerpo'), 'Gráficas se abren');
  await foto('graficas');
  await tocar('.bl-telemetria__boton');
  afirmar(!(await ve('.bl-telemetria__cuerpo')) && !(await ve('.bl-telemetria__boton')), 'y se cierran con su botón');
  await tocar('[data-prueba="primeros-mas"]');
  await tocar('[data-prueba="menu-mas"] [data-prueba="boton-via"]');
  afirmar(await hasta(() => ['via', 'mundo'].includes(window.__blocky.estado().modo), 5000), 'Vía (o Mundo) se abre desde la prueba');
  await page.keyboard.press('Escape');
  await hasta(() => window.__blocky.estado().modo === 'taller', 5000);

  // — V7: la última —
  await abrir({ ajustes: { caja: { marchas: [4.7, 3.1, 2.1, 1.7, 1.3, 1, 0.8, 0.7, 0.6] } } });
  await entrar();
  await tocar('.bl-marcha');
  await tocar('[data-poner="9"]');
  afirmar(await marcha(9), 'V7: 9.ª desde la lista, en manual');
  afirmar(await ve('[data-marcha-subir][aria-disabled=true]'), 'V7: ▲ apagado en la última');
  await foto('V7');
  await tocar('[data-marcha-subir]');
  await esperar(400);
  afirmar((await caja()).puesta === 9, 'V7: tocarlo no pasa de 9');
  await tocar('.bl-marcha');
  await foto('V7-lista');
  await tocar('.bl-marcha');

  // — V8: patina —
  await abrir({ densidad: 6000, ajustes: { acople: { embragueDiametroMm: 120 } } });
  await entrar();
  await mando(1);
  afirmar(await hasta(() => /≈ patina/.test(document.querySelector('.bl-marcha[data-patina]')?.textContent ?? '')), 'V8: «≈ patina» al arrancar cargado');
  await foto('V8');
  afirmar(!(await ve('[data-aviso-transmision=cerca]')), 'V8: y no abre un aviso');
  await mando(0);

  // — V9 y V10: por romperse y rota —
  // Lo más duro es arrancar: a medio acelerador este cardán llega al borde y aguanta; a fondo se parte.
  const cardanFino = { densidad: 6000, ajustes: { cardan: { cardanDiametroMm: 28, cardanParedMm: 1 } } };
  await abrir(cardanFino);
  await entrar();
  await mando(0.5);
  const conCerca = await hasta(() => !!document.querySelector('[data-aviso-transmision=cerca]'));
  const textoCerca = await leer('[data-aviso-transmision=cerca] p');
  await foto('V9');
  afirmar(conCerca && /^Cardán al \d+ %\. Suelta el acelerador o .+: está por romperse\.$/.test(textoCerca ?? ''), `V9: avisa con su cifra y qué hacer (${textoCerca})`);
  afirmar(await hasta(() => !document.querySelector('[data-aviso-transmision]')), 'V9: al aflojar la carga, el aviso se va');
  await mando(0);
  await abrir(cardanFino);
  await entrar();
  await mando(1);
  afirmar(await hasta(() => !!document.querySelector('[data-aviso-transmision=rota]')), 'V10: se parte');
  await esperar(200);
  const textoRota = await leer('[data-aviso-transmision=rota] p');
  afirmar(/^Se partió el cardán\. .+ Las ruedas ya no reciben fuerza\.$/.test(textoRota ?? ''), `V10: y lo dice (${textoRota})`);
  afirmar((await page.evaluate(() => document.querySelectorAll('[data-aviso-transmision]').length)) === 1, 'un aviso a la vez');
  await foto('V10');
  await mando(0);
  afirmar((await page.evaluate(() => [...document.querySelectorAll('button')].filter((b) => /Taller/.test(b.textContent) && b.checkVisibility()).length)) === 1 && !(await ve('[data-aviso-transmision] button')), 'V10: un solo «Taller», el de arriba');
  await tocar('[data-prueba="subir-nivel"]:visible, [data-prueba="volver"]:visible');
  afirmar(await hasta(() => window.__blocky.estado().modo === 'taller', 5000), 'V10: «◀ Taller» vuelve');

  // — V11: falta —
  await abrir({ caso: 'sin cardán' });
  await entrar();
  await mando(1);
  await esperar(800);
  afirmar((await leer('[data-aviso-transmision=falta] p')) === 'Falta el cardán. El motor gira, pero la fuerza se corta después de la caja.', `V11: ${await leer('[data-aviso-transmision=falta] p')}`);
  await foto('V11');
  afirmar((await page.evaluate(() => [...document.querySelectorAll('button')].filter((b) => /Taller/.test(b.textContent) && b.checkVisibility()).length)) === 1 && !(await ve('[data-aviso-transmision] button')), 'V11: un solo «Taller», el de arriba');
  await tocar('[data-prueba="subir-nivel"]:visible, [data-prueba="volver"]:visible');
  afirmar(await hasta(() => window.__blocky.estado().modo === 'taller', 5000), 'V11: «◀ Taller» vuelve');

  // — L1 a L4: la marcha en la lógica —
  // «Listo» va fijo al pie: lo que se toca se lleva antes al medio del panel, como quien desliza.
  const tocarEn = async (dentro, nombre) => {
    const s = `${dentro} [role=radio]:text-is("${nombre}")`;
    await page.locator(s).first().evaluate((e) => e.scrollIntoView({ block: 'center' }));
    await tocar(s);
  };
  await abrir({});
  await tocar('[data-accion="logica"]');
  await tocar('[data-prueba="regla-nueva"]');
  await tocar('[data-a="tipo-term"][data-v="sensor"]');
  await tocar('[data-a="sensor"][data-v="marcha"]');
  afirmar((await leer('[data-sensor=marcha] [aria-label="Marcha"]')) === 'RN12345' && !(await ve('[data-sensor=marcha][data-sin]')), `L1: «Marcha» entre los sensores, y R N 1… (${await leer('[data-sensor=marcha] [aria-label="Marcha"]')})`);
  await tocarEn('[data-sensor=marcha]', 'R');
  await foto('L1');
  await tocar('[data-a="tipo-ent"][data-v="marcha"]');
  afirmar((await leer('[data-orden=marcha] [aria-label="Marcha"]')) === 'Subir unaBajar unaPoner…', 'L2: Subir una, Bajar una, Poner…');
  await tocarEn('[data-orden=marcha]', 'Poner…');
  await tocarEn('[data-orden=marcha]', '2');
  await foto('L2');
  await tocar('[data-prueba="logica-texto"]');
  const texto = page.locator('.bl-logica-texto textarea');
  afirmar(/marcha = R: marcha a 2/.test(await texto.inputValue()), `L3: el texto dice lo mismo (${(await texto.inputValue()).trim()})`);
  const cuatro = 'cuando tecla 1: marcha sube\ncuando tecla 2: marcha baja\ncuando tecla 3: marcha a R\ncuando marcha > 3: marcha a N';
  await texto.fill(cuatro);
  await esperar(900);
  await foto('L3');
  await tocar('[data-prueba="logica-botones"]');
  await esperar(300);
  afirmar((await page.locator('[data-prueba="regla"]').count()) === 4 && !(await ve('.bl-regla--mal')), 'L3: las cuatro formas se leen y vuelven a botones');
  await tocar('[data-prueba="logica-cerrar"]');
  // Corriendo: la tecla 1 sube una, y la caja queda en manual.
  await entrar();
  const alEmpezar = (await caja()).puesta;
  await page.keyboard.press('Digit1', { delay: 150 });
  afirmar(await hasta((n) => window.__blocky.estado().telemetria.transmisiones[0].puesta === n, 5000, alEmpezar + 1), `la regla de la tecla 1 sube a ${alEmpezar + 1}`);
  afirmar((await caja()).modo === 'manual', 'y queda en Manual');
  await abrir({ caso: 'sin caja' });
  await tocar('[data-accion="logica"]');
  await tocar('[data-prueba="regla-nueva"]');
  await tocar('[data-a="tipo-term"][data-v="sensor"]');
  await tocar('[data-a="sensor"][data-v="marcha"]');
  afirmar(/Marcha: —/.test((await leer('[data-sensor=marcha][data-sin]')) ?? ''), `L4: sin caja, «Marcha: —» y por qué (${await leer('[data-sensor=marcha][data-sin] .bl-motor__nota')})`);
  await foto('L4');
  await tocar('[data-prueba="logica-cerrar"]');

  // — El peor caso: manual, con cámara del vehículo y un motor que se ve por dentro —
  await page.evaluate((g) => window.__blocky.f10.abrirGrafo(g), peor);
  await esperar(300);
  await entrar();
  await tocar('.bl-marcha');
  await tocar('[data-modo-marcha=manual]');
  afirmar((await ve('[data-prueba="ver-dentro"]')) && (await ve('[data-marcha-subir]')), 'peor caso: están «Ver por dentro» y ▲ ▼');
  await contar('en el peor caso');
  await foto('peor');

  // — La tarea W, del chasis con motor a cambiar de marcha (los pasos 1 a 9 los mira también `transmision-f19.cjs`) —
  const chasis = async () => {
    await page.goto(`http://127.0.0.1:${PUERTO}/favicon.svg`);
    await page.evaluate(async () => {
      localStorage.clear();
      for (const { name } of await indexedDB.databases()) indexedDB.deleteDatabase(name);
    });
    await page.goto(`http://127.0.0.1:${PUERTO}/?ejemplo=chasis-escalera`);
    await page.waitForFunction(() => !!window.__blockyTransmision && !!window.__blocky?.autoguardado, null, { timeout: 90000 });
    await esperar(1200);
  };
  const subeUna = async (f) => {
    const n = (await caja()).puesta;
    await f();
    return hasta((x) => window.__blocky.estado().telemetria.transmisiones[0].puesta === x, 6000, n + 1);
  };
  const enPrueba = () => hasta(() => window.__blocky.estado().modo === 'manejo', 30000);
  await chasis();
  let pasos = 0;
  const paso = (f) => (pasos++, f());
  // F20 (D-188): el chasis abre en «Árbol»; ir a «Piezas» es un paso y se cuenta.
  await paso(() => tocar('[data-izq="piezas"]'));
  for (const tipo of ['acople', 'caja-marchas', 'diferencial', 'cardan']) {
    await paso(() => tocar(`.bl-paleta [data-pieza="${tipo}"]`));
    const donde = await page.evaluate(() => {
      const m = window.__blocky.estado().candidata;
      return m && window.__blocky.escena.aPantalla(m.pieza?.posicion ?? m.posicion);
    });
    await paso(() => (t.tactil ? page.touchscreen.tap(donde.x, donde.y) : page.mouse.click(donde.x, donde.y)));
    await esperar(300);
  }
  await paso(() => tocar('[data-accion="probar"]'));
  await enPrueba();
  await paso(() => mando(1));
  const anda = await hasta(() => window.__blocky.estado().telemetria.velocidadKmh > 3, 15000);
  await paso(() => tocar('.bl-marcha'));
  await paso(() => tocar('[data-modo-marcha=manual]'));
  const subio = await subeUna(() => paso(() => tocar('[data-marcha-subir]')));
  afirmar(anda && subio && pasos <= 14, `tarea W, del chasis a cambiar de marcha: ${pasos} pasos ${t.tactil ? 'con el dedo' : 'con ratón'} (tope 14; anda ${anda}, sube ${subio})`);
  await foto('W');
  await mando(0);
  if (!t.tactil) {
    await chasis();
    pasos = 0;
    const tecla = (k) => paso(async () => (await page.keyboard.press(k), esperar(250)));
    await tecla('Control+KeyF');
    await paso(() => page.keyboard.type('aco'));
    await esperar(300);
    for (const k of ['Enter', 'Enter', 'KeyQ', 'KeyQ', 'KeyQ', 'KeyP']) await tecla(k);
    await enPrueba();
    await esperar(400);
    await paso(() => page.keyboard.down('KeyW'));
    const va = await hasta(() => window.__blocky.estado().telemetria.velocidadKmh > 3, 15000);
    await tecla('KeyZ');
    const cambia = await subeUna(() => tecla('Period'));
    await page.keyboard.up('KeyW');
    afirmar(va && cambia && pasos <= 14, `tarea W con teclado: ${pasos} pasos (tope 14; anda ${va}, sube ${cambia})`);
  }

  // — V12: sin caja —
  await page.goto(`http://127.0.0.1:${PUERTO}/?ejemplo=chasis-esculpido`);
  await page.waitForFunction(() => !!window.__blocky?.f10 && window.__blocky.estado().grafo.piezas.length > 0, null, { timeout: 90000 });
  await esperar(800);
  await entrar();
  await mando(1);
  await esperar(800);
  if (!t.tactil) for (const k of ['Period', 'Comma', 'KeyZ']) await page.keyboard.press(k);
  afirmar(await page.evaluate(() => !!document.querySelector('#bl-app:not(:has(.bl-marcha))')) && !(await ve('[data-aviso-transmision]')), 'V12: sin caja no hay placa ni avisos');
  await contar('sin caja');
  await foto('V12');

  afirmar(errores.length === 0, `sin errores en la consola ${errores.slice(0, 3).join(' | ')}`);
  await ctx.close();
}

(async () => {
  fs.mkdirSync(CAPTURAS, { recursive: true });
  const { createServer } = await import('vite');
  const servidor = await createServer({ root: RAIZ, cacheDir: process.env.PUERTO ? path.join(RAIZ, 'node_modules', `.vite-${PUERTO}`) : undefined, server: { port: PUERTO, host: '127.0.0.1', strictPort: true, hmr: false, watch: null }, logLevel: 'error' });
  await servidor.listen();
  const peor = await peorCaso(servidor);
  const nav = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  try {
    for (const t of TAMANOS) await probar(nav, t, peor).catch((e) => (fallas.push(`${t.id}: se cortó: ${e.message.split('\n')[0]}`), console.log(e.stack)));
  } finally {
    await nav.close();
    await servidor.close();
  }
  console.log(fallas.length ? `\n${fallas.length} fallas:\n${fallas.map((f) => `- ${f}`).join('\n')}` : '\nTodo pasa.');
  process.exit(fallas.length ? 1 : 0);
})();
