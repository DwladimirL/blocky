// F22 (BL-T22-RELACIONAR, `RelacionesPosicion.md` v1.1, D-187, D-193, D-194): «Relacionar» en el taller, de punta a punta, con ratón, con el dedo y solo con teclado.
// Recorre los estados RP1 a RP9 sobre el motor chico sin culata y con su pistón suelto, y cuenta los pasos de armarlo con dos relaciones: tope 7 (1 para abrir y 3 por relación).
// Con teclado, elegir una cara es un paso: Tab hasta ella e Intro. Los Tab se cuentan aparte y se dicen.
// Tamaños: 1280 × 800 con ratón y teclado; 1024 × 1366 y 1366 × 1024 (iPad Air 13") con toque. Capturas en tests/capturas/relacionar-f22/ (o en CAPTURAS). OSCURO=1, en oscuro.
// Uso: node tests/e2e/relacionar-f22.cjs   (levanta Vite en modo dev; no corre en el CI). SOLO=laptop deja un tamaño, ESCALA=2 las capturas al doble y PUERTO=<n> permite correrlos a la vez.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..');
const CAPTURAS = process.env.CAPTURAS ?? path.join(RAIZ, 'tests', 'capturas', 'relacionar-f22');
const PUERTO = Number(process.env.PUERTO ?? 4322);
const TAMANOS = [
  { id: 'laptop-1280x800', w: 1280, h: 800, tactil: false },
  { id: 'ipad-1024x1366', w: 1024, h: 1366, tactil: true },
  { id: 'ipad-1366x1024', w: 1366, h: 1024, tactil: true },
].filter((t) => !process.env.SOLO || t.id.includes(process.env.SOLO));
const TOPE = { pasos: 7, toque: 44, primerNivel: 12 };
const fallas = [];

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
  // El favicon.svg de antes de cargar solo sirve para vaciar lo guardado.
  page.on('console', (m) => m.type() === 'error' && !m.location().url.includes('favicon') && errores.push(`${m.text()} ${m.location().url}`));

  const esperar = (ms) => page.waitForTimeout(ms);
  const foto = (n) => page.screenshot({ path: path.join(CAPTURAS, `${t.id}${process.env.OSCURO ? '-oscuro' : ''}-${n}.png`) });
  const grafo = () => page.evaluate(() => window.__blocky.estado().grafo);
  const ve = (s) => page.evaluate((x) => [...document.querySelectorAll(x)].some((e) => e.checkVisibility()), s);
  const leer = (s) => page.evaluate((x) => [...document.querySelectorAll(x)].find((e) => e.checkVisibility())?.textContent.replace(/\s+/g, ' ').trim() ?? null, s);
  const hasta = (s) => page.waitForFunction((x) => [...document.querySelectorAll(x)].some((e) => e.checkVisibility()), s, { timeout: 5000 }).then(() => true, () => false);
  const tecla = async (k) => {
    await page.keyboard.press(k);
    await esperar(120);
  };
  const tocar = async (s) => {
    const l = page.locator(`${s} >> visible=true`).first();
    if (t.tactil) await l.tap({ timeout: 5000 });
    else await l.click({ timeout: 5000 });
    await esperar(250);
  };
  /** Toca donde se ve un punto del vehículo. */
  const tocarEn = async (p) => {
    const { x, y } = await page.evaluate((q) => window.__blocky.escena.aPantalla(q), p);
    if (t.tactil) await page.touchscreen.tap(x, y);
    else await page.mouse.click(x, y);
    await esperar(650);
  };
  const mirar = (de, a) =>
    page.evaluate(
      ([d, h]) => {
        const e = window.__blocky.escena;
        e.camaraTaller.position.set(...d);
        e.orbita.target.set(...h);
        e.orbita.update();
      },
      [de, a],
    );
  /** El motor chico sin culata, con el bloque del catálogo en su lugar y el pistón suelto. */
  const abrir = async (cambio = 'nada') => {
    await page.evaluate(async (que) => {
      const { motorChico } = await import('/src/contratos/ejemplos/motor-chico.ts');
      const g = motorChico();
      const quita = (u) => [u.a.pieza, u.b.pieza].some((x) => x === 'p1' || x === 'k1');
      g.piezas = g.piezas.filter((p) => p.uid !== 'k1').map((p) => (p.uid === 'p1' ? { ...p, posicion: [0.11, 0.8, 0.06], rotacion: [0, 0, 0] } : p.uid === 'm1' ? { ...p, posicion: [0, p.posicion[1] - 0.015, 0] } : p));
      g.uniones = g.uniones.filter((u) => !quita(u));
      if (que === 'perdida') {
        const cara = (pieza, y, direccion) => ({ pieza, clase: 'cara', puntoMm: [0, y, 0], direccion });
        g.relaciones = [{ id: 'rel1', tipo: 'coincidente', a: cara('p1', -20, [0, 0.6, 0.8]), b: cara('b1', 250, [0, 1, 0]), sentido: -1 }];
      }
      window.__blocky.f10.abrirGrafo(g);
    }, cambio);
    await esperar(300);
    await mirar([0.31, 1.26, 0.29], [0.02, 0.7, 0]);
    await esperar(250);
  };
  const elegirPiston = async () => {
    await page.evaluate(() => document.querySelector('#bl-app canvas')?.focus());
    await tocarEn(await costado());
  };
  const lugar = async (uid) => (await grafo()).piezas.find((p) => p.uid === uid).posicion;
  /** Un punto a la vista del costado redondo del pistón, y la punta de su bulón. */
  const costado = async () => {
    const [x, y, z] = await lugar('p1');
    return [x + 0.0075, y, z + 0.0239];
  };
  const punta = async () => {
    const [x, y, z] = await lugar('p1');
    return [x + 0.025, y, z];
  };
  const BOCA = [0, 0.7, 0];
  /** Lo que mide menos de 44 px o se sale; `abajo` en falso, para lo que se alcanza deslizando el panel. */
  const chicos = (s, abajo = true) =>
    page.evaluate(
      ([x, min, abajo]) =>
        [...document.querySelectorAll(x)]
          .filter((e) => e.checkVisibility())
          .map((e) => [e.textContent.trim().slice(0, 24) || e.className, e.getBoundingClientRect()])
          .filter(([, r]) => r.height < min || r.width < min || r.left < 0 || r.right > innerWidth + 0.5 || (abajo && r.bottom > innerHeight))
          .map(([n, r]) => `${n} ${Math.round(r.width)}×${Math.round(r.height)}`),
      [s, TOPE.toque, abajo],
    );
  /** ¿Algo de la barra queda debajo de otra cosa? */
  const tapados = () =>
    page.evaluate(() =>
      [...document.querySelectorAll('.bl-relacionar button, .bl-relacionar input')]
        .filter((e) => e.checkVisibility())
        .filter((e) => {
          const r = e.getBoundingClientRect();
          return !e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
        })
        .map((e) => e.textContent || e.className),
    );
  const pasoDe = () => page.evaluate(() => document.querySelector('.bl-relacionar')?.dataset.paso ?? null);
  /** En vertical el panel arranca en su cabecera. */
  const verPanel = async () => {
    if (await ve('[data-prueba="seccion-relacionar"]')) return false;
    await tocar('.bl-stats__titulo');
    return true;
  };
  let conPanel = false;
  const abrirHerramienta = async () => {
    if (t.tactil) {
      await elegirPiston();
      conPanel = await verPanel();
      await tocar('[data-prueba="seccion-relacionar"]');
    } else await tecla('Shift+KeyX');
  };

  await page.goto(`http://127.0.0.1:${PUERTO}/favicon.svg`);
  await page.evaluate(async () => {
    localStorage.clear();
    for (const { name } of await indexedDB.databases()) indexedDB.deleteDatabase(name);
  });
  await page.goto(`http://127.0.0.1:${PUERTO}/?ejemplo=chasis-escalera`);
  await page.waitForFunction(() => !!window.__blocky?.autoguardado, null, { timeout: 90000 });
  await esperar(1000);

  // — RP1 a RP3 y la tarea: el pistón suelto queda armado con dos relaciones —
  await abrir();
  let pasos = 0;
  const paso = async (f) => {
    pasos++;
    await f();
  };
  await paso(abrirHerramienta);
  if (t.tactil) await foto('RP0-panel');
  afirmar((await pasoDe()) === '1', `RP1: ${await leer('.bl-relacionar__pasos')}`);
  await foto('RP1');
  await paso(async () => tocarEn(await costado()));
  afirmar((await pasoDe()) === '2' && (await ve('.bl-marca-toque[data-n="1"]')), `RP2: ${await leer('.bl-relacionar__pasos')}`);
  await foto('RP2');
  await paso(() => tocarEn(BOCA));
  afirmar((await pasoDe()) === 'ver' && (await ve('.bl-marca-toque[data-n="2"]')), `RP3: ${await leer('.bl-relacionar__pasos')} · ${await leer('.bl-relacionar__nota')}`);
  afirmar((await leer('.bl-relacionar__tipo[aria-checked="true"]')) === 'Mismo eje', `RP3: la más probable ya elegida: ${await leer('.bl-relacionar__tipo[aria-checked="true"]')}`);
  await foto('RP3');
  const antes = await lugar('p1');
  afirmar(antes[0] === 0.11, 'RP3: antes de guardar, el vehículo no cambió');
  let malos = await chicos('.bl-relacionar button, .bl-relacionar input');
  afirmar(!malos.length, `RP3: lo que se toca mide 44 px y cabe ${malos.join(', ')}`);
  const debajo = await tapados();
  afirmar(!debajo.length, `RP3: nada tapa la barra ${debajo.join(', ')}`);

  // — RP4 —
  await tocar('[data-tipo="distancia"]');
  await tocar('[data-prueba="relacionar-mas"]');
  await esperar(450);
  const mm = Number((await page.inputValue('.bl-relacionar__campo')).replace(',', '.'));
  afirmar(mm > 0 && mm % 5 === 0 && (await ve('.bl-relacionar__valor')), `RP4: ${mm} mm, sin escribirlo`);
  await foto('RP4');
  malos = await chicos('.bl-relacionar button, .bl-relacionar input');
  afirmar(!malos.length, `RP4: lo que se toca mide 44 px y cabe ${malos.join(', ')}`);
  await tocar('[data-tipo="concentrica"]');
  await tocar('[data-prueba="relacionar-voltear"]');
  afirmar(await ve('[data-prueba="relacionar-guardar"]'), 'RP3: «Voltear» también cabe');
  await tocar('[data-prueba="relacionar-voltear"]');

  // — RP7 —
  await paso(() => tocar('[data-prueba="relacionar-guardar"]'));
  let g = await grafo();
  afirmar(g.relaciones?.length === 1 && Math.abs(g.piezas.find((p) => p.uid === 'p1').posicion[0]) < 1e-3, `RP7: guardada, y el pistón en el eje del cilindro (${(await lugar('p1')).join(', ')})`);
  if (await ve('.bl-stats')) afirmar(await hasta('.bl-relacion[data-estado="cumple"]'), `RP7: su fila en el panel: ${await leer('.bl-relacion')}`);
  await foto('RP7');

  // — RP5: pedir lo que no cabe —
  await tocarEn(await costado());
  await tocarEn(BOCA);
  await tocar('[data-tipo="angulo"]');
  await tocar('[data-prueba="relacionar-mas"]');
  afirmar((await ve('.bl-relacionar[data-motivo="choca"]')) && /«Mismo eje · /.test((await leer('.bl-relacionar__motivo')) ?? ''), `RP5: ${await leer('.bl-relacionar__motivo')}`);
  afirmar(await ve('[data-prueba="relacionar-apagar"]'), 'RP5: ofrece «Apagar la otra»');
  await foto('RP5');
  await tocar('[data-prueba="relacionar-apagar"]');
  afirmar((await ve('[data-prueba="relacionar-guardar"]')) && !(await ve('.bl-relacionar[data-motivo]')), 'RP5: apagándola, cabe');
  await tocar('[data-prueba="relacionar-cancelar"]');
  await esperar(600);
  g = await grafo();
  afirmar(g.relaciones.length === 1 && !g.relaciones[0].apagada, 'RP5: Cancelar deja todo como estaba');

  // — La segunda relación —
  await paso(async () => tocarEn(await punta()));
  afirmar(/^Bulón/.test((await leer('.bl-relacionar__paso[data-n="1"] .bl-relacionar__texto')) ?? ''), `la punta del bulón: ${await leer('.bl-relacionar__paso[data-n="1"]')}`);
  await paso(() => tocarEn(BOCA));
  afirmar(/^Agujero de arriba/.test((await leer('.bl-relacionar__paso[data-n="2"] .bl-relacionar__texto')) ?? ''), `el hueco vacío de la biela gana al cilindro: ${await leer('.bl-relacionar__paso[data-n="2"]')}`);
  // La biela ya está unida al cigüeñal, que gira: el pistón queda en su sitio, no fijo (BL-VR-53).
  afirmar((await leer('.bl-relacionar__nota')) === 'En su sitio: se mueve con Bloque de motor y Biela', `${await leer('.bl-relacionar__nota')}`);
  await foto('RP3-segunda');
  await paso(() => tocar('[data-prueba="relacionar-guardar"]'));
  g = await grafo();
  afirmar(g.relaciones.length === 2 && g.uniones.every((u) => u.a.pieza !== 'p1' && u.b.pieza !== 'p1'), 'dos relaciones y ninguna unión nueva');
  afirmar(pasos <= TOPE.pasos, `el pistón quedó armado en ${pasos} pasos (tope ${TOPE.pasos})${t.tactil ? ', con la pieza ya elegida' : ''}${conPanel ? ' y el panel abierto: abrirlo es un toque más hasta que la barra traiga «Relacionar»' : ''}`);

  // — El árbol: una fila por relación, que elige su pieza. En vertical el árbol va detrás de su botón. —
  if (await ve('.bl-izq-arbol')) {
    await tocar('.bl-arbol-fila[data-clase-fila="relaciones"] [data-abre]');
    const filas = await page.evaluate(() => [...document.querySelectorAll('.bl-arbol-fila[data-clase-fila="relacion"]')].map((f) => f.getAttribute('aria-label')));
    afirmar(filas.join(' | ') === 'Mismo eje · Bloque de motor | Mismo eje · Biela', `árbol: ${filas.join(' | ')}`);
    await foto('arbol');
  }

  // — RP6 —
  await tocarEn([0.045, 0.7, 0.01]);
  await tocarEn([-0.15, 0.5, 0.18]);
  afirmar((await ve('.bl-relacionar[data-motivo="quietas"]')) && (await pasoDe()) === '1', `RP6: ${await leer('.bl-relacionar__motivo')}`);
  await foto('RP6');
  await tocar('[data-prueba="relacionar-listo"]');
  afirmar(!(await ve('.bl-relacionar')), '«Listo» cierra');

  // — RP8 y «Unir aquí», en el panel —
  const elegir = async () => {
    await page.evaluate(() => window.__blocky.f10.elegir?.(['p1']));
    if (!(await ve('.bl-relacion'))) await elegirPiston();
    await verPanel();
    return hasta('.bl-relacion');
  };
  afirmar(await elegir(), `la sección: ${await leer('.bl-libertad')}`);
  malos = await chicos('[data-sec="relaciones"] .bl-insp-sec__cuerpo button', false);
  afirmar(!malos.length, `panel: lo que se toca mide 44 px ${malos.join(', ')}`);
  await foto('panel');
  await tocar('.bl-relacion [data-prueba="relacion-interruptor"]');
  if (await ve('.bl-izq-arbol')) afirmar((await leer('.bl-arbol-fila[data-clase-fila="relacion"] small')) === 'apagada', 'RP8: su fila del árbol dice «apagada»');
  afirmar(await hasta('.bl-relacion[data-estado="apagada"]'), `RP8: ${await leer('.bl-relacion[data-estado="apagada"]')} · ${await leer('.bl-libertad')}`);
  await foto('RP8');
  await tocar('.bl-relacion[data-estado="apagada"] [data-prueba="relacion-interruptor"]');
  afirmar(!(await ve('.bl-relacion[data-estado="apagada"]')), 'RP8: encenderla la vuelve a cumplir');
  const uniones = (await grafo()).uniones.length;
  const donde = await lugar('p1');
  await tocar('[data-prueba="unir-aqui"]');
  g = await grafo();
  afirmar(g.uniones.length === uniones + 2 && g.relaciones.every((r) => r.union), '«Unir aquí»: el pistón, unido a su cilindro y a su biela');
  afirmar(JSON.stringify(await lugar('p1')) === JSON.stringify(donde) && !(await ve('[data-prueba="unir-aqui"]')), '«Unir aquí»: sin moverlo, y el botón se va');

  // — Deshacer, guardar y abrir —
  await page.evaluate(() => document.querySelector('#bl-app canvas')?.focus());
  await tecla('Control+KeyZ');
  g = await grafo();
  afirmar(g.uniones.length === uniones && g.relaciones.length === 2, 'Deshacer quita la unión y deja las relaciones');
  const vueltas = await page.evaluate(async () => {
    const { crearEnlace, leerEnlace, planoDelFragmento } = await import('/src/planos/enlace.ts');
    const x = window.__blocky.estado().grafo;
    const e = await crearEnlace(x, location.origin + '/', () => true);
    const l = e.ok ? await leerEnlace(planoDelFragmento(new URL(e.enlace).hash), () => true) : e;
    await window.__blocky.autoguardado.ya();
    return { antes: JSON.stringify(x.relaciones), enlace: l.ok ? JSON.stringify(l.lectura.grafo.relaciones) : l.motivo };
  });
  afirmar(vueltas.enlace === vueltas.antes, 'el enlace lleva las relaciones');
  // Sin el ejemplo en la dirección, que ganaría a lo guardado.
  await page.goto(`http://127.0.0.1:${PUERTO}/`);
  await page.waitForFunction(() => !!window.__blocky?.autoguardado, null, { timeout: 90000 });
  await hasta('[data-accion="recuperar-seguir"]');
  await tocar('[data-accion="recuperar-seguir"]');
  await esperar(500);
  g = await grafo();
  afirmar(JSON.stringify(g.relaciones) === vueltas.antes, `al volver a abrir, siguen las ${g.relaciones?.length ?? 0} relaciones (${g.nombre}, ${g.piezas.length} piezas)`);

  // — RP9 —
  await abrir('perdida');
  await elegirPiston();
  await verPanel();
  afirmar(await hasta('.bl-relacion[data-estado="perdida"]'), `RP9: ${await leer('.bl-relacion')}`);
  await foto('RP9');
  await tocar('[data-prueba="relacion-tocar-otra"]');
  afirmar(await ve('.bl-relacionar'), `RP9: «Tocar otra»: ${await leer('.bl-relacionar__pasos')}`);
  await tocarEn([(await lugar('p1'))[0], (await lugar('p1'))[1] + 0.02, (await lugar('p1'))[2]]);
  afirmar((await pasoDe()) === 'ver', `RP9: ${await leer('.bl-relacionar__pasos')}`);
  await foto('RP9-otra');
  await tocar('[data-prueba="relacionar-guardar"]');
  g = await grafo();
  afirmar(g.relaciones.length === 1 && g.relaciones[0].id === 'rel1', 'RP9: es la misma relación, con otra cara');
  await tocar('[data-prueba="relacionar-listo"]');

  // — Mover a mano: la relación manda o se apaga —
  await abrir();
  await abrirHerramienta();
  await tocarEn(await costado());
  await tocarEn(BOCA);
  await tocar('[data-prueba="relacionar-guardar"]');
  await tocar('[data-prueba="relacionar-listo"]');
  const enEje = await lugar('p1');
  const correr = () =>
    page.evaluate(() => {
      const x = window.__blocky.estado().grafo;
      window.__blocky.f10.abrirGrafo({ ...x, piezas: x.piezas.map((p) => (p.uid === 'p1' ? { ...p, posicion: [0.1, 0.8, 0.05] } : p)) });
    });
  await correr();
  afirmar(await hasta('.bl-relacionar-movida'), `movida a mano: ${await leer('.bl-relacionar-movida__texto')}`);
  await foto('movida');
  malos = await chicos('.bl-relacionar-movida button');
  afirmar(!malos.length, `la placa: lo que se toca mide 44 px ${malos.join(', ')}`);
  await tocar('[data-prueba="movida-volver"]');
  const volvio = await lugar('p1');
  afirmar(Math.abs(volvio[0] - enEje[0]) < 1e-3 && !(await ve('.bl-relacionar-movida')), `«Volver a su sitio»: ${volvio.join(', ')}`);
  await correr();
  await tocar('[data-prueba="movida-apagar"]');
  g = await grafo();
  afirmar(g.relaciones.length === 1 && g.relaciones[0].apagada === true, '«Apagar la relación»: sigue ahí, apagada');

  // — Solo con teclado —
  if (!t.tactil) {
    await abrir();
    await page.evaluate(() => document.querySelector('#bl-app canvas').focus());
    let teclas = 0;
    let tabs = 0;
    const irA = async (nombre, n) => {
      teclas++;
      for (let i = 0; i < 60; i++) {
        await page.keyboard.press('Tab');
        tabs++;
        if (((await leer(`.bl-relacionar__paso[data-n="${n}"] .bl-relacionar__texto`)) ?? '').startsWith(nombre)) break;
      }
      if (n === 1 && teclas === 2) await foto('teclado');
      await tecla('Enter');
      await esperar(500);
    };
    const guardar = async () => {
      teclas++;
      await tecla('Enter');
    };
    teclas++;
    await tecla('Shift+KeyX');
    await irA('Costado redondo · Pistón', 1);
    await irA('Cilindro', 2);
    afirmar((await pasoDe()) === 'ver', `teclado: ${await leer('.bl-relacionar__pasos')}`);
    await tecla('ArrowRight');
    afirmar((await leer('.bl-relacionar__tipo[aria-checked="true"]')) === 'Paralelas', 'teclado: → cambia de tipo');
    await tecla('ArrowLeft');
    await guardar();
    await irA('Bulón', 1);
    await irA('Agujero de arriba', 2);
    await guardar();
    g = await grafo();
    afirmar(g.relaciones?.length === 2 && teclas <= TOPE.pasos, `teclado: armado con dos relaciones en ${teclas} pasos (${tabs} Tab)`);
    await tecla('Escape');
    afirmar(!(await ve('.bl-relacionar')), 'teclado: Esc cierra');
    // X sola sigue girando la pieza que se tiene elegida, y Mayús + X con ella abierta la cierra.
    await tecla('Shift+KeyX');
    await irA('Eje', 1);
    await tecla('Escape');
    afirmar((await pasoDe()) === '1', 'teclado: Esc con algo tocado lo suelta, y sigue abierta');
    await tecla('Shift+KeyX');
    afirmar(!(await ve('.bl-relacionar')), 'teclado: Mayús + X la cierra');
  }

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
