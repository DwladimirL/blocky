// F24 (BL-T24-PIEZA, `MotorPropio.md` v1): tu motor en el carro. La prueba de salida del contrato (paleta → colocar → Camino → manejar → cambiar de marcha) con ratón, dedo y teclado, contando
// los pasos, y los estados M1 a M27 que no salen en ella: ida y vuelta al taller de motores, no cabe, el guardado cambió, nitroso, por romperse, roto, sin combustible y no enciende.
// Tamaños: 1280 × 800 con ratón y teclado; 1366 × 1024 y 1024 × 1366 con toque. Capturas en tests/capturas/motor-propio-f24/ (o en CAPTURAS). OSCURO=1, en oscuro.
// Uso: node tests/e2e/motor-propio-f24.cjs   (levanta Vite en modo dev; no corre en el CI). SOLO=laptop deja un tamaño, PARTE=salida|taller|manejar una parte y PUERTO=<n> permite correr varios a la vez.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..');
const CAPTURAS = process.env.CAPTURAS ?? path.join(RAIZ, 'tests', 'capturas', 'motor-propio-f24');
const PUERTO = Number(process.env.PUERTO ?? 4324);
const PARTE = process.env.PARTE ?? '';
const URL = `http://127.0.0.1:${PUERTO}/`;
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const TAMANOS = [
  { id: 'laptop-1280x800', w: 1280, h: 800, tactil: false },
  { id: 'ipad-1366x1024', w: 1366, h: 1024, tactil: true },
  { id: 'ipad-1024x1366', w: 1024, h: 1366, tactil: true },
].filter((t) => !process.env.SOLO || t.id.includes(process.env.SOLO));
const TOPE_PRIMER_NIVEL = 12;
const TOPE_PASOS = 11;
const fallas = [];

/** Los puntos de entrada de primer nivel a la vista: la regla de `marchas-f19.cjs`, y como dice el contrato, «Mis motores» es de la paleta y las pestañas del Camino, del panel. */
function primerNivel() {
  return [...document.querySelectorAll('button, [role=button], [role=tab], input, select, textarea, a[href]')]
    .filter((e) => e.checkVisibility({ visibilityProperty: true }) && e.getBoundingClientRect().width > 0 && !e.closest('[data-pieza], [data-motor], [data-mot], .bl-datos, .bl-datos-pestanas, [data-ensamble], .bl-arbol, .bl-insp-sec, #bl-pestana-ensambles'))
    .map((e) => ({ que: e.dataset.prueba || e.dataset.accion || e.getAttribute('aria-label') || e.textContent.trim(), ...(({ width, height }) => ({ w: Math.round(width), h: Math.round(height) }))(e.getBoundingClientRect()) }));
}

/** Los motores guardados del jugador; los ajustes van sobre el V8 de fábrica. */
const guardar = (page, motores) =>
  page.evaluate(async (l) => {
    const m = await import('/src/taller-motores/modelo.ts');
    const g = await import('/src/taller-motores/guardados.ts');
    g.guardarMios(localStorage, l.map(([id, nombre, ajustes]) => m.normalizar({ ...structuredClone(m.DE_FABRICA.find((x) => x.id === id).config), nombre, ...ajustes })));
  }, motores);
/** El último es el más nuevo, y sale primero. */
const MIOS = [['cuatro-electrico', 'Rayo'], ['l4-turbo', 'El de la cuadra'], ['rotativo', 'Rotativo de dos'], ['v8-cruzado', 'Mi V8 bravo']];

async function probar(nav, t) {
  console.log(`\n— ${t.id} (${t.tactil ? 'toque' : 'ratón y teclado'}) —`);
  const afirmar = (cond, msg) => {
    if (!cond) fallas.push(`${t.id}: ${msg}`);
    console.log(`  ${cond ? '✓' : '✗'} ${msg}`);
  };
  const ctx = await nav.newContext({ viewport: { width: t.w, height: t.h }, hasTouch: t.tactil, isMobile: t.tactil, deviceScaleFactor: Number(process.env.ESCALA ?? 1), colorScheme: process.env.OSCURO ? 'dark' : 'light' });
  const page = await ctx.newPage();
  const errores = [];
  page.on('pageerror', (e) => errores.push(e.message));
  page.on('console', (m) => m.type() === 'error' && !/404/.test(m.text()) && errores.push(m.text()));
  const cdp = await ctx.newCDPSession(page);

  const ve = (s) => page.evaluate((x) => [...document.querySelectorAll(x)].some((e) => e.checkVisibility({ visibilityProperty: true })), s);
  const leer = (s) => page.evaluate((x) => [...document.querySelectorAll(x)].find((e) => e.checkVisibility())?.textContent.replace(/\s+/g, ' ').trim() ?? '', s);
  const foto = (n) => page.screenshot({ path: path.join(CAPTURAS, `${t.id}${process.env.OSCURO ? '-oscuro' : ''}-${n}.png`) });
  const tocar = async (s) => {
    const l = (typeof s === 'string' ? page.locator(`${s} >> visible=true`) : s).first();
    if (t.tactil) await l.tap({ timeout: 8000 });
    else await l.click({ timeout: 8000 });
    await esperar(250);
  };
  const boton = (nombre) => page.locator('button >> visible=true').filter({ hasText: nombre });
  const hasta = (f, ms = 15000, arg) => page.waitForFunction(f, arg, { timeout: ms, polling: 100 }).then(() => true, () => false);
  const piezas = () => page.evaluate(() => window.__blocky.estado().grafo.piezas);
  const motor = async () => (await piezas()).find((p) => p.motorPropio);
  const contar = async (que) => {
    const n = await page.evaluate(primerNivel);
    afirmar(n.length <= TOPE_PRIMER_NIVEL, `primer nivel ${que}: ${n.length} (tope ${TOPE_PRIMER_NIVEL}): ${n.map((c) => c.que).join(' · ')}`);
    const chicos = n.filter((c) => c.w < 44 || c.h < 44);
    afirmar(!chicos.length, `${que}: todo mide 44 px o más (${chicos.map((c) => `${c.que} ${c.w}×${c.h}`).join(', ') || 'todos'})`);
  };
  /** Lo nuevo de F24 a la vista también se toca con el dedo. */
  const medir = async (que) => {
    const chicos = await page.evaluate(() => [...document.querySelectorAll('[data-mot], [data-motor], [class*="bl-mot"] button, button[class*="bl-mot"]')].filter((e) => e.matches('button, [role=button], input') && e.checkVisibility({ visibilityProperty: true })).map((e) => [e.textContent.trim().slice(0, 24), e.getBoundingClientRect()]).filter(([, r]) => r.width > 0 && (r.width < 43.5 || r.height < 43.5)).map(([n, r]) => `${n} ${Math.round(r.width)}×${Math.round(r.height)}`));
    afirmar(!chicos.length, `${que}: lo nuevo mide 44 px o más (${chicos.join(', ') || 'todo'})`);
  };
  const lista = async () => {
    await page.waitForFunction(() => !!window.__blocky?.f10, null, { timeout: 90000 });
    if (!(await hasta(() => !!document.querySelector('[data-grupo="mis-motores"]'), 30000))) throw new Error('no salió «Mis motores»');
    await esperar(600);
  };
  /** Un vehículo con sus ajustes: 'largo' (4 m), 'corto' (3 m, sin su motor) o 'sin-tanque'. */
  const abrir = async (cual) => {
    await page.evaluate(async (c) => {
      const { chasisConRuedas } = await import('/src/ui/motor-propio/chasis.ts');
      const { chasisDeEscalera } = await import('/src/catalogo/transmision-armada/ejemplo.ts');
      const g = c === 'corto' ? chasisDeEscalera() : chasisConRuedas();
      const fuera = c === 'sin-tanque' ? ['t1'] : [];
      g.piezas = g.piezas.filter((p) => !fuera.includes(p.uid));
      g.uniones = g.uniones.filter((u) => !fuera.includes(u.a.pieza) && !fuera.includes(u.b.pieza));
      window.__blocky.f10.abrirGrafo(g);
    }, cual);
    await esperar(500);
  };
  /** Con el vehículo abierto: toma el motor, lo coloca y completa el camino. */
  const poner = async (nombre) => {
    if (!(await ve(`[data-motor="mio:${nombre}"]`))) await tocar(boton(/^Piezas$/));
    await tocar(`[data-motor="mio:${nombre}"]`);
    await tocar(boton(/^Colocar$/));
    await tocar(boton(/^Poner todo lo que falta/));
    await esperar(300);
  };
  const elegirMotor = async () => {
    // Con la cámara ya quieta.
    const donde = () => page.evaluate(() => window.__blocky.enPantalla(window.__blocky.estado().grafo.piezas.find((x) => x.motorPropio).uid));
    let xy = await donde();
    for (let i = 0; i < 20; i++) {
      await esperar(200);
      const y = await donde();
      const quieta = Math.hypot(y.x - xy.x, y.y - xy.y) < 1;
      xy = y;
      if (quieta) break;
    }
    if (t.tactil) await page.touchscreen.tap(xy.x, xy.y);
    else await page.mouse.click(xy.x, xy.y);
    await esperar(700);
  };
  /** El dibujo del motor se arma en los ratos libres del navegador: mientras, se ve su caja. */
  const dibujado = async () => {
    const t0 = Date.now();
    const si = await hasta(() => { const b = window.__blocky; const m = b.estado().grafo.piezas.find((p) => p.motorPropio); return !!b.escena.mallas.get(m.uid)?.userData.conMotorPropio; }, 30000);
    afirmar(si, `M9: el motor se ve con su forma, no como una caja (${((Date.now() - t0) / 1000).toFixed(1)} s más)`);
  };
  const enPrueba = () => hasta(() => window.__blocky.estado().modo === 'manejo', 60000);
  const entrar = async () => {
    await tocar('[data-accion="probar"]');
    if (!(await enPrueba())) throw new Error('no entró a la prueba');
    await hasta(() => !!document.querySelector('.bl-mot-barra'), 8000);
  };
  const salir = async () => {
    await tocar(boton(/◀ Taller/));
    await hasta(() => window.__blocky.estado().modo === 'taller', 8000);
    await esperar(600);
  };
  const acelerar = (v) => page.evaluate((x) => window.__blocky.entrada.fijarEje('acelerar', x, 'toque'), v);
  const aviso = () => leer('.bl-aviso-marchas p');
  const hastaAviso = (r, ms = 25000) => hasta((x) => new RegExp(x).test([...document.querySelectorAll('.bl-aviso-marchas p')].find((e) => e.checkVisibility())?.textContent ?? ''), ms, r);
  const puesta = () => page.evaluate(() => window.__blocky.estado().telemetria?.transmisiones?.[0]?.puesta ?? null);

  await page.goto(URL);
  await guardar(page, MIOS);
  await page.reload();
  await lista();

  // ————— La prueba de salida: de la paleta a cambiar de marcha —————
  const salida = async (modo) => {
    await abrir('largo');
    let pasos = 0;
    const paso = async (f) => {
      pasos++;
      await f();
    };
    const tecla = (k) => paso(() => page.keyboard.press(k).then(() => esperar(350)));
    const conTeclado = modo === 'teclado';
    if (conTeclado) {
      await tecla('Control+f');
      await paso(() => page.keyboard.type('v8').then(() => esperar(600)));
      await tecla('Enter');
    } else {
      // En el iPad de pie la paleta ya está abajo; en los otros manda el Árbol.
      if (!(await ve('[data-motor="mio:Mi V8 bravo"]'))) await paso(() => tocar(boton(/^Piezas$/)));
      await contar('en el taller, con la paleta');
      await foto('1a-paleta');
      await paso(() => tocar('[data-motor="mio:Mi V8 bravo"]'));
    }
    await esperar(500);
    const dice = await page.evaluate(() => document.body.innerText);
    afirmar(/Cabe\. La caja va atrás, hacia las ruedas que empujan · 200 kg/.test(dice) && /La caja va aquí/.test(dice), `M9 (${modo}): cabe, dice hacia dónde mira la caja y cuánto pesa`);
    if (!conTeclado) await foto('3a-colocar');
    if (conTeclado) await tecla('Enter');
    else await paso(() => tocar(boton(/^Colocar$/)));
    await esperar(500);
    afirmar((await motor())?.nombre === 'Mi V8 bravo', `M9 (${modo}): el motor queda puesto con su nombre`);
    afirmar(/Falta el acople/.test(await page.evaluate(() => document.body.innerText)) && (await ve('[data-prueba*="camino"], .bl-camino')), `M25 (${modo}): el Camino se abre solo: falta el acople`);
    afirmar(await hasta(() => /512 hp · 611 N·m/.test(document.body.innerText) && /Enciende y suena, pero las ruedas no reciben fuerza/.test(document.body.innerText), 15000), `M25 (${modo}): con sus cifras, y qué pasa sin la transmisión`);
    if (!conTeclado) await foto('8a-falta-todo');
    if (!conTeclado) {
      // H5 de la revisión en vivo: el toque en el medio del motor recién puesto es del motor, no del acople que le sigue.
      const cuantas = (await piezas()).length;
      await elegirMotor();
      afirmar((await piezas()).length === cuantas, `H5: tocar el motor en su centro no pone el acople (${cuantas} piezas)`);
      await foto('8a-tocado');
      // Elegido enseña sus cifras; soltarlo y volver a «Camino» es para seguir con la prueba, no un paso más de poner el motor.
      await page.keyboard.press('Escape');
      await esperar(300);
      if (!(await boton(/^Poner todo lo que falta/).count())) await tocar(boton(/^Camino$/));
    }
    if (conTeclado) await tecla('Shift+Q');
    else await paso(() => tocar(boton(/^Poner todo lo que falta/)));
    await esperar(600);
    const tipos = (await piezas()).map((p) => p.tipo);
    afirmar(['acople', 'caja-marchas', 'cardan', 'diferencial'].every((x) => tipos.includes(x)), `M26 (${modo}): quedan puestas las cuatro que faltaban`);
    if (!conTeclado) {
      await contar('en el taller, con el camino completo');
      await dibujado();
      await foto('8b-completo');
    }
    if (conTeclado) await tecla('p');
    else await paso(() => tocar('[data-accion="probar"]'));
    afirmar(await enPrueba(), `(${modo}) entra a la prueba`);
    afirmar(await hasta(() => /corte 7200/.test(document.querySelector('.bl-mot-corte')?.textContent ?? ''), 8000), `M18 (${modo}): las vueltas con su barra y «corte 7200»`);
    await contar(`al manejar (${modo})`);
    // Acelerar: la tecla o el joystick, apretados.
    let palanca = null;
    if (conTeclado || !t.tactil) await paso(() => page.keyboard.down('w'));
    else {
      palanca = await page.evaluate(() => { const r = [...document.querySelectorAll('[class*="joystick"]')].find((e) => e.checkVisibility()).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
      await paso(async () => {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...palanca, id: 1 }] });
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: palanca.x, y: palanca.y - 60, id: 1 }] });
      });
    }
    afirmar(await hasta(() => window.__blocky.estado().telemetria.velocidadKmh > 15, 20000), `M18 (${modo}): anda con la fuerza de tu motor`);
    if (!conTeclado) await foto('6a-manejar');
    if (palanca) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await esperar(200);
    }
    if (conTeclado) await tecla('z');
    else {
      await paso(() => tocar('.bl-marcha'));
      await paso(() => tocar('[data-modo-marcha=manual]'));
    }
    const de = await puesta();
    if (conTeclado) await tecla('.');
    else await paso(() => tocar('[data-marcha-subir]'));
    afirmar(await hasta((n) => window.__blocky.estado().telemetria.transmisiones[0].puesta === n, 8000, de + 1), `M27 (${modo}): ▲ sube de ${de}.ª a ${de + 1}.ª`);
    await page.keyboard.up('w');
    await foto(`8d-cambie-${modo}`);
    afirmar(pasos <= TOPE_PASOS, `criterio 2 (${modo}): ${pasos} pasos sin escribir un número (tope ${TOPE_PASOS})`);
    await salir();
  };
  if (!PARTE || PARTE === 'salida') {
    await salida(t.tactil ? 'dedo' : 'ratón');
    if (!t.tactil) {
      await page.reload();
      await lista();
      await salida('teclado');
    }
  }

  // ————— En el taller —————
  if (!PARTE || PARTE === 'taller') {
    // M1, M3, M4: la lista.
    await abrir('largo');
    if (!(await ve('[data-mot="todos"]'))) await tocar(boton(/^Piezas$/));
    await tocar('[data-mot="todos"]');
    afirmar(await hasta(() => /De fábrica · 37/.test(document.body.textContent), 20000), 'M3: «Todos los motores» trae los 37 de fábrica');
    await medir('la lista de motores');
    await foto('1c-todos');
    await tocar(boton(/^Sin válvulas/));
    afirmar(!(await ve('[data-motor="mio:Mi V8 bravo"]')) && (await ve('[data-motor="mio:Rotativo de dos"]')), 'M4: «Sin válvulas» deja los rotativos y quita el V8');
    await foto('1d-raros');
    await tocar('[data-mot="volver"]');

    // M10: no cabe, con su arreglo.
    await abrir('corto');
    if (!(await ve('[data-motor="mio:Mi V8 bravo"]'))) await tocar(boton(/^Piezas$/));
    await tocar('[data-motor="mio:Mi V8 bravo"]');
    await esperar(400);
    const no = await page.evaluate(() => document.body.innerText);
    afirmar(/No cabe: choca con las ruedas de \S+\. Le faltan \d+ cm/.test(no), `M10: dice con qué choca y cuánto le falta (${no.match(/No cabe.*/)?.[0] ?? 'no salió'})`);
    await foto('3b-no-cabe');
    await tocar(boton(/^Subirlo \d+ cm$/));
    afirmar(/Cabe\./.test(await page.evaluate(() => document.body.innerText)) && (await boton(/^Colocar$/).first().isEnabled()), 'M10: «Subirlo» lo arregla de un toque');
    await page.keyboard.press('Escape');

    // M11, M16, M17: el panel, editar y volver con el carro como estaba.
    await abrir('largo');
    await poner('Mi V8 bravo');
    await elegirMotor();
    const panel = await page.evaluate(() => document.body.innerText);
    afirmar(['Potencia', 'Par', 'Corte', 'Aguanta', 'Cilindrada', 'Gasto a fondo', 'Editar motor', 'Irrompible'].every((x) => panel.includes(x)), 'M11: las seis cifras, «Editar motor» e «Irrompible»');
    await medir('el panel del motor');
    await dibujado();
    await foto('4a-panel');
    const antes = JSON.stringify((await piezas()).filter((p) => !p.motorPropio));
    await tocar(boton(/^Editar motor/));
    afirmar(await page.waitForURL(/motores/, { timeout: 20000 }).then(() => true, () => false), 'M16: «Editar motor» abre el taller de motores');
    await boton(/Ponerlo en mi carro/).first().waitFor({ timeout: 30000 });
    afirmar(/Cambias solo el motor de «Chasis con ruedas»/.test(await page.evaluate(() => document.body.innerText.replace(/\s+/g, ' '))), 'M16: dice que cambia solo el de este carro');
    await tocar(boton(/Rotativo de dos/));
    await foto('5a-editando');
    await tocar(boton(/Ponerlo en mi carro/));
    await page.waitForURL((u) => !/motores/.test(u.href), { timeout: 20000 });
    await lista();
    afirmar(await hasta(() => /Motor cambiado: 512 → 218 hp/.test(document.body.innerText), 15000), 'M17: «Motor cambiado: 512 → 218 hp»');
    await foto('5b-vuelta');
    afirmar(JSON.stringify((await piezas()).filter((p) => !p.motorPropio)) === antes, 'M17: lo demás del carro vuelve igual');
    afirmar((await motor()).nombre === 'Rotativo de dos' && /No lleva válvulas/.test(await page.evaluate(() => document.body.innerText)), 'M13: el rotativo, sin válvulas y con su porqué');
    await tocar(boton(/Deshacer/));
    afirmar((await motor()).motorPropio.config.nombre === 'Mi V8 bravo' && (await motor()).nombre === 'Mi V8 bravo', 'criterio 3: cambiar el motor es un solo Deshacer');

    // M12: el guardado cambió.
    await guardar(page, [...MIOS.slice(0, 3), ['v8-cruzado', 'Mi V8 bravo', { compresion: 12.5 }]]);
    await page.evaluate(() => window.__blocky.autoguardado.ya());
    await page.reload();
    await lista();
    await hasta(() => !!document.querySelector('[data-accion="recuperar-seguir"]')?.checkVisibility() || window.__blocky.estado().grafo.piezas.length > 0);
    if (await ve('[data-accion="recuperar-seguir"]')) await tocar('[data-accion="recuperar-seguir"]');
    await hasta(() => window.__blocky.estado().grafo.piezas.length > 0);
    await esperar(1200);
    await elegirMotor();
    // De pie, un carro que se abre armado empieza con el árbol y el panel plegado.
    if (!(await ve('[data-prueba="mot-editar"]'))) await tocar('.bl-stats__titulo');
    await foto('4b-guardado-cambio');
    afirmar(await hasta(() => /El guardado cambió/.test(document.body.innerText), 8000), 'M12: avisa que el guardado cambió');
    await foto('4b-guardado-cambio');
    const hp = await leer('.bl-mot-cambio p');
    await tocar(boton(/Actualizar/));
    afirmar((await motor()).motorPropio.config.compresion === 12.5 && !(await ve('.bl-mot-cambio')), `M12: «Actualizar» trae el guardado (${hp})`);

    // M7: el recado del taller de motores, con el taller vacío.
    // Se vacía desde allá: al irse, el juego guarda el carro.
    await page.goto(`${URL}motores.html`);
    await page.evaluate(() => {
      localStorage.clear();
      return new Promise((ok) => (indexedDB.deleteDatabase('blocky-autoguardado').onsuccess = ok));
    });
    await guardar(page, MIOS);
    await page.reload();
    await boton(/Ponlo en un carro/).first().waitFor({ timeout: 30000 });
    await esperar(600);
    await tocar(boton(/Ponlo en un carro/));
    await page.waitForURL((u) => !/motores/.test(u.href), { timeout: 20000 });
    await page.waitForFunction(() => !!window.__blocky?.f10, null, { timeout: 90000 });
    afirmar(await hasta(() => /¿En qué lo pones\?/.test(document.body.innerText), 20000), 'M7: con el taller vacío pregunta en qué lo pones');
    await medir('«¿En qué lo pones?»');
    await foto('2b-en-que-lo-pones');
    await tocar(boton(/Un chasis con ruedas/));
    await esperar(600);
    afirmar((await piezas()).filter((p) => p.tipo === 'rueda').length === 4 && /Cabe\./.test(await page.evaluate(() => document.body.innerText)), 'M7: el chasis de 4 m, con el motor en la mano y listo para colocar');
    await page.keyboard.press('Escape');
  }

  // ————— Al manejar —————
  if (!PARTE || PARTE === 'manejar') {
    // M19: el corte y el nitroso.
    await guardar(page, [['v8-cruzado', 'Con nitro', { nitrosoHp: 100 }], ['v8-cruzado', 'Se pasa', { rpmCorte: 8800 }], ['v8-cruzado', 'No prende', { combustible: 'diesel', compresion: 7 }]]);
    await page.evaluate(() => localStorage.removeItem('blocky.autoguardado'));
    await page.reload();
    await lista();
    await abrir('largo');
    // Dos a la vista en la lista corta: los otros, desde «Todos».
    const ponerDe = async (nombre) => {
      if (!(await ve('[data-mot="todos"]')) && !(await ve(`[data-motor="mio:${nombre}"]`))) await tocar(boton(/^Piezas$/));
      if (!(await ve(`[data-motor="mio:${nombre}"]`))) {
        await tocar('[data-mot="todos"]');
        await hasta(() => /De fábrica/.test(document.body.textContent), 20000);
      }
      await poner(nombre);
    };
    await ponerDe('Con nitro');
    await entrar();
    const nitro = '[data-prueba="nitro"]';
    afirmar(await hasta(() => !!document.querySelector('[data-prueba="nitro"]')?.checkVisibility(), 5000), 'M19: con nitroso sale «Nitro»');
    const r = await page.evaluate(() => { const x = document.querySelector('[data-prueba="nitro"]').getBoundingClientRect(); return { x: x.x + x.width / 2, y: x.y + x.height / 2, w: x.width, h: x.height }; });
    afirmar(r.w === 72 && r.h === 72, `M19: «Nitro» mide ${r.w} × ${r.h} px`);
    await contar('al manejar, con Nitro');
    afirmar(!(await ve('[data-accion="camara"]')), 'con Nitro, «Cámara» no está en el primer nivel');
    await tocar('[data-prueba="primeros-mas"]');
    afirmar(await ve('[data-prueba="mas-camara"]'), 'y está en «Más»');
    await tocar('[data-prueba="primeros-mas"]');
    const aprieta = () => page.evaluate(() => window.__blocky.entrada.leer().botones.nitroso === true);
    const quedan = async () => parseFloat((await leer(`${nitro} small`)).replace(',', '.'));
    await acelerar(1);
    await esperar(600);
    const q0 = await quedan();
    if (t.tactil) {
      const punto = (x, y) => [{ x, y, id: 3 }];
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: punto(r.x, r.y) });
      await esperar(300);
      afirmar(await aprieta(), 'Nitro: apretado mientras el dedo está encima');
      await esperar(2500);
      const q = await quedan();
      afirmar(q < q0, `Nitro: la botella baja mientras se aprieta (${q0} → ${q} s)`);
      await foto('6b-nitro');
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: punto(r.x, r.y - 120) });
      await esperar(200);
      afirmar(!(await aprieta()), 'Nitro: se suelta si el dedo sale del botón');
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } else {
      await page.keyboard.down('f');
      await esperar(300);
      afirmar(await aprieta(), 'Nitro: F lo aprieta');
      await esperar(2500);
      const q = await quedan();
      afirmar(q < q0, `Nitro: la botella baja mientras se aprieta (${q0} → ${q} s)`);
      await foto('6b-nitro');
      await page.keyboard.up('f');
      await esperar(200);
      afirmar(!(await aprieta()), 'Nitro: se suelta al soltar F');
      await page.mouse.move(r.x, r.y);
      await page.mouse.down();
      await esperar(200);
      afirmar(await aprieta(), 'Nitro: el botón también, con el ratón');
      await page.evaluate(() => window.dispatchEvent(new Event('blur')));
      await esperar(200);
      afirmar(!(await aprieta()), 'Nitro: se suelta al perder el foco');
      await page.mouse.up();
    }
    if (t.tactil) {
      await tocar('.bl-marcha');
      await tocar('[data-modo-marcha=manual]');
    } else await page.keyboard.press('z');
    await acelerar(1);
    afirmar(await hastaAviso('^En el corte\\. A 7200 rpm no sube más: pasa a \\d\\.ª\\.$'), `M19: ${await aviso()}`);
    await foto('6b-corte');
    afirmar((await page.evaluate(() => [...document.querySelectorAll('.bl-aviso-marchas')].filter((e) => e.checkVisibility()).length)) === 1, 'un aviso a la vez');
    await acelerar(0);
    await salir();

    // M20, M21, M14: por romperse, roto y reparar.
    await abrir('largo');
    await ponerDe('Se pasa');
    await entrar();
    if (t.tactil) {
      await tocar('.bl-marcha');
      await tocar('[data-modo-marcha=manual]');
    } else await page.keyboard.press('z');
    await page.evaluate(() => {
      window.__vistos = [];
      const mirar = () => { const x = document.querySelector('.bl-aviso-marchas p')?.textContent ?? ''; if (x && x !== window.__vistos.at(-1)) window.__vistos.push(x); window.__mira = requestAnimationFrame(mirar); };
      mirar();
    });
    await acelerar(1);
    afirmar(await hastaAviso('^Motor roto\\.'), `M21: ${await aviso()}`);
    await esperar(400);
    await foto('6d-roto');
    afirmar(!(await ve('.bl-vuelo__alertas [data-tipo="rueda-patina"]')) && !(await ve('.bl-diag-caja')), 'H4: con el aviso del motor, el HUD no dice además que la rueda patina');
    const vistos = await page.evaluate(() => { cancelAnimationFrame(window.__mira); return window.__vistos; });
    const cerca = vistos.find((x) => /^Por romperse\./.test(x));
    afirmar(/^Por romperse\. \d+ de 7\d\d\d rpm: suelta el gas o sube la marcha\.$/.test(cerca ?? ''), `M20: antes avisó (${cerca ?? vistos.join(' | ')})`);
    await acelerar(0);
    // H3: al volver de ver la repetición de la rotura, «Seguir» se puede tocar.
    await page.keyboard.press('Shift+P');
    if (!(await hasta(() => window.__blocky.repeticion?.abierta ?? !!document.querySelector('[data-prueba="repeticion-salir"]')?.checkVisibility(), 8000))) throw new Error('no abrió la repetición');
    await esperar(400);
    await tocar('[data-prueba="repeticion-salir"]');
    await esperar(500);
    const seguir = await page.evaluate(() => {
      const b = [...document.querySelectorAll('button')].find((e) => e.checkVisibility() && /Seguir/.test(e.textContent));
      const q = b?.getBoundingClientRect();
      return q ? b.contains(document.elementFromPoint(q.x + q.width / 2, q.y + q.height / 2)) : null;
    });
    await foto('6d-pausa');
    afirmar(seguir === true, `H3: con «Motor roto» a la vista, «Seguir» queda al alcance del dedo (${seguir})`);
    await tocar(boton(/Seguir/));
    await salir();
    afirmar(/1 motor roto/.test(await page.evaluate(() => document.body.innerText)), 'al volver, el daño cuenta «1 motor roto»');
    await elegirMotor();
    afirmar(await ve('.bl-mot-cambio[data-roto]') && /Motor roto/.test(await page.evaluate(() => document.body.innerText)), 'M14: el panel dice la causa');
    await foto('4d-roto-en-el-taller');
    await tocar(boton(/^Reparar$/));
    afirmar(!(await motor()).motorPropioRoto, 'M14: «Reparar» lo deja como nuevo');

    // M23 y M22: no enciende y sin combustible.
    await abrir('largo');
    await ponerDe('No prende');
    await entrar();
    afirmar(await hastaAviso('^No enciende\\. El diésel necesita'), `M23: ${await aviso()}`);
    await foto('6f-no-enciende');
    await salir();
    await abrir('sin-tanque');
    await ponerDe('Con nitro');
    await entrar();
    afirmar(await hastaAviso('^Sin combustible\\. Falta un tanque'), `M22: ${await aviso()}`);
    await foto('6e-sin-combustible');
    await salir();
  }
  afirmar(!errores.length, `sin errores de consola (${errores.slice(0, 3).join(' | ') || 'ninguno'})`);
  await ctx.close();
}

(async () => {
  fs.mkdirSync(CAPTURAS, { recursive: true });
  const { createServer } = await import('vite');
  const servidor = await createServer({ root: RAIZ, server: { port: PUERTO, strictPort: true, host: '127.0.0.1', hmr: false, watch: null }, logLevel: 'error', cacheDir: process.env.CACHE_VITE });
  await servidor.listen();
  const nav = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  try {
    for (const t of TAMANOS) await probar(nav, t).catch((e) => { fallas.push(`${t.id}: se cortó: ${e.message.split('\n')[0]}`); console.log(`  ✗ se cortó: ${e.message.slice(0, 400)}`); });
  } finally {
    await nav.close();
    await servidor.close();
  }
  console.log(fallas.length ? `\n${fallas.length} fallas:\n${fallas.map((f) => `  ✗ ${f}`).join('\n')}` : '\nTodo bien.');
  process.exit(fallas.length ? 1 : 0);
})();
