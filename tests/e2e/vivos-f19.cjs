// F19 (BL-T19-VIVOS, `MecanismosVivos.md` v2, D-178): lo que se une se mueve al manejar, «Rígida al manejar» con su porqué, el plano de antes y la que queda rígida en la prueba. Recorre los
// estados B1–B8, y los casos de abuso: «Dejar igual» y volver a abrir, el reloj y 41 articulaciones.
// Tamaños: 1366 × 1024 y 1024 × 1366 (iPad Air 13") con toque; 1280 × 800 con ratón y teclado. Capturas en tests/capturas/vivos-f19/ (o en CAPTURAS). OSCURO=1, en oscuro.
// Uso: node tests/e2e/vivos-f19.cjs   (levanta Vite en modo dev; no corre en el CI). SOLO=laptop deja un tamaño y PUERTO=<n> permite correr los tres a la vez.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..');
const CAPTURAS = process.env.CAPTURAS ?? path.join(RAIZ, 'tests', 'capturas', 'vivos-f19');
const PUERTO = Number(process.env.PUERTO ?? 4291);
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const TAMANOS = [
  { id: 'laptop-1280x800', w: 1280, h: 800, tactil: false },
  { id: 'ipad-1024x1366', w: 1024, h: 1366, tactil: true },
  { id: 'ipad-1366x1024', w: 1366, h: 1024, tactil: true },
].filter((t) => !process.env.SOLO || t.id.includes(process.env.SOLO));
const fallas = [];

const BLOQUE = (uid, posicion, escala = [1, 1, 1], densidadKgM3 = 400, nombre) => ({ uid, tipo: 'bloque', ...(nombre ? { nombre } : {}), posicion, rotacion: [0, 0, 0], enGrilla: false, parametros: { escala, ahusado: 0, densidadKgM3 } });
const BISAGRA = (uid, a, pa, b, pb, ancla) => ({ uid, tipo: 'bisagra', a: { pieza: a, punto: pa }, b: { pieza: b, punto: pb }, ...(ancla ? { ancla, eje: [1, 0, 0] } : {}) });
const leerFijo = (f) => JSON.parse(fs.readFileSync(path.join(RAIZ, 'tests', 'unit', 'planos-f19', 'fijos', f), 'utf8'));
/** El carro del plano fijo de F18, sin su cajón ni su tapa. */
const CARRO = (() => {
  const { grafo: g } = leerFijo('cajon-y-tapa.blocky.json');
  return { ...g, piezas: g.piezas.filter((p) => !['q1', 'q2'].includes(p.uid)), uniones: g.uniones.filter((u) => !['q1', 'q2'].includes(u.b.pieza)) };
})();
const mas = (nombre, piezas, uniones) => ({ ...structuredClone(CARRO), nombre, piezas: [...structuredClone(CARRO.piezas), ...piezas], uniones: [...structuredClone(CARRO.uniones), ...uniones] });
/** Un volquete: el Cajón gira atrás. Sin `viva`, como lo guardaba F18. */
const VOLQUETE = mas('Volquete', [BLOQUE('q1', [0, 1.05, -0.35], [2, 0.6, 1.6], 200, 'Cajón')], [BISAGRA('u20', 'b5', 'z-', 'q1', 'z-', [0, 0.9, -0.75])]);
const vivo = (g) => ({ ...structuredClone(g), uniones: g.uniones.map((u) => (u.ancla ? { ...u, viva: true } : u)) });
const BRAZO = mas('Carro con brazo', [BLOQUE('z1', [0.25, 0.25, -1.25], [0.5, 0.4, 1.8], 400, 'Brazo'), { uid: 'r5', tipo: 'rueda', posicion: [0.55, 0.25, -1.6], rotacion: [0, 180, 0], enGrilla: false }], [
  { ...BISAGRA('v1', 'b5', 'z-', 'z1', 'z+', [0.25, 0.25, -0.75]), viva: true },
  BISAGRA('v2', 'z1', 'x+', 'r5', 'eje'),
]);
const MUCHAS = vivo(mas('Muchas', Array.from({ length: 41 }, (_, i) => BLOQUE(`t${i}`, [((i % 7) - 3) * 0.45, 1.6 + Math.floor(i / 7) * 0.45, 0], [0.5, 0.5, 0.5], 100 + 10 * i)), Array.from({ length: 41 }, (_, i) => BISAGRA(`w${i}`, 'b1', 'y+', `t${i}`, 'y-', [((i % 7) - 3) * 0.45, 1.45 + Math.floor(i / 7) * 0.45, 0]))));
const PLANO = (g, id) => JSON.stringify({ formato: 'blocky.plano', version: 1, id, nombre: g.nombre, creado: '2026-12-01T00:00:00.000Z', modificado: '2026-12-01T00:00:00.000Z', miniatura: null, vehiculo: { formato: 'blocky.vehiculo', version: 1, grafo: g } });

async function probar(nav, t) {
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
  // Un valor guardado del ajuste que se quitó no rompe nada.
  await page.addInitScript(() => localStorage.setItem('blocky.mecanismosEnVivo', '1'));

  const grafo = () => page.evaluate(() => window.__blocky.estado().grafo);
  const vivas = async () => (await grafo()).uniones.filter((u) => u.viva).map((u) => u.uid);
  const leer = (s) => page.evaluate((x) => [...document.querySelectorAll(x)].find((e) => e.checkVisibility())?.textContent.replace(/\s+/g, ' ').trim() ?? null, s);
  const ve = (s) => page.evaluate((x) => [...document.querySelectorAll(x)].some((e) => e.checkVisibility()), s);
  const foto = (n) => page.screenshot({ path: path.join(CAPTURAS, `${t.id}${process.env.OSCURO ? '-oscuro' : ''}-${n}.png`) });
  /** `force`: un interruptor apagado con motivo también se toca (dice por qué). */
  const tocar = async (s) => {
    const l = page.locator(`${s} >> visible=true`).first();
    if (t.tactil) await l.tap({ timeout: 6000, force: s === '[data-rigida]' });
    else await l.click({ timeout: 6000, force: s === '[data-rigida]' });
    await esperar(300);
  };
  /** Cuántos de esos controles son chicos para el dedo o se salen de la pantalla. */
  const cerca = (s) => page.evaluate((x) => [...document.querySelectorAll(x)].filter((e) => e.checkVisibility()).map((e) => e.getBoundingClientRect()).filter((r) => r.width < 44 || r.height < 44 || r.left < 0 || r.right > innerWidth || r.bottom > innerHeight).length, s);
  const tapa = (a, b) =>
    page.evaluate(([x, y]) => {
      const caja = (s) => [...document.querySelectorAll(s)].find((e) => e.checkVisibility())?.getBoundingClientRect();
      const [p, q] = [caja(x), caja(y)];
      return !!p && !!q && p.left < q.right && q.left < p.right && p.top < q.bottom && q.top < p.bottom;
    }, [a, b]);
  const encuadrar = async () => {
    await page.evaluate(() => document.querySelector('.bl-ctx-nom [data-prueba="ctx-soltar"]')?.click());
    await tocar('[data-encuadrar]');
    await esperar(700);
  };
  const abrir = async (g) => {
    await page.evaluate((p) => window.__blocky.f10.abrirGrafo(p), g);
    await encuadrar();
  };
  const importar = async (g, id) => {
    await page.setInputFiles('.bl-planos input[type="file"]', { name: `${g.nombre}.blocky.json`, mimeType: 'application/json', buffer: Buffer.from(PLANO(g, id)) });
    await esperar(900);
  };
  const elegir = async (uid) => {
    const p = await page.evaluate((u) => {
      const { escena, enPantalla } = window.__blocky;
      const c = enPantalla(u);
      for (let r = 0; r < 200; r += 5)
        for (let a = 0; a < 24; a++) {
          const [x, y] = [c.x + r * Math.cos((a * Math.PI) / 12), c.y + r * Math.sin((a * Math.PI) / 12)];
          if (document.elementFromPoint(x, y) === escena.lienzo && escena.raycastPiezas(x, y)?.pieza === u) return { x, y };
        }
      return null;
    }, uid);
    if (!p) return afirmar(false, `${uid} se puede tocar`);
    if (t.tactil) await page.touchscreen.tap(p.x, p.y);
    else await page.mouse.click(p.x, p.y);
    await esperar(900);
  };
  /** Con el foco en la escena, Tab recorre las asas (BL-P7): se entra a los botones desde la barra de arriba. */
  const enfocar = async (s) => {
    if (await page.evaluate(() => document.activeElement === window.__blocky.escena.lienzo)) await page.focus('[data-accion="probar"]');
    for (let i = 0; i < 90; i++) {
      if (await page.evaluate((x) => !!document.activeElement?.closest(x), s)) return true;
      await page.keyboard.press('Tab');
    }
    return false;
  };

  await page.goto(`http://127.0.0.1:${PUERTO}/`);
  await page.waitForFunction(() => !!window.__blocky?.f10, null, { timeout: 90000 });
  await esperar(800);
  // La sesión de la prueba, para mirar su física.
  await page.evaluate(async () => {
    const { SesionPrueba } = await import('/src/manejo/prueba.ts');
    const avanzar = SesionPrueba.prototype.avanzar;
    SesionPrueba.prototype.avanzar = function (...a) {
      window.__sesion = this;
      return avanzar.apply(this, a);
    };
  });

  // — B1: se mueve —
  await abrir(vivo(VOLQUETE));
  afirmar(!(await ve('[data-plano-antes]')) && !(await ve('.bl-candado')), 'sin nada elegido no hay candado ni aviso');
  await elegir('q1');
  afirmar(await ve('[data-rigida="false"]'), 'B1: el interruptor «Rígida al manejar», apagado');
  const placa = await leer('.bl-ctx-nom');
  afirmar(/con bisagra al? .+ · se mueve al manejar/.test(placa ?? ''), `B1: la placa lo dice (${placa})`);
  afirmar((await ve('.bl-recorrido')) && !(await ve('.bl-candado')), 'B1: el arco de su recorrido, sin candado');
  afirmar((await cerca('.bl-ctx button')) === 0, 'B1: la barra cabe y sus botones miden 44 px o más');
  await foto('B1');

  // — B2: rígida elegida —
  if (t.tactil) await tocar('[data-rigida]');
  else {
    afirmar(await enfocar('[data-rigida]'), 'B2: se llega con Tab');
    await page.keyboard.press('Space');
    await esperar(300);
    afirmar(await page.evaluate(() => document.activeElement?.dataset.rigida === 'true'), 'B2: el foco sigue en el interruptor');
  }
  afirmar((await ve('[data-rigida="true"]')) && (await ve('.bl-candado')) && !(await ve('.bl-recorrido')), 'B2: encendido, con candado en la bisagra');
  afirmar(/rígida al manejar/.test((await leer('.bl-ctx-nom')) ?? '') && !(await ve('[data-rigida-motivo]')), 'B2: la placa lo dice, sin motivo que explicar');
  afirmar((await grafo()).vivasDecididas === true && (await vivas()).length === 0, 'B2: queda en el plano');
  await foto('B2');
  await tocar('.bl-barra [data-accion="deshacer"]');
  afirmar((await vivas()).join() === 'u20', 'B2: un solo Deshacer');
  await tocar('[data-rigida]');
  await tocar('[data-rigida]');
  afirmar((await vivas()).join() === 'u20', 'B2: y se vuelve a apagar con ratón o dedo');

  // — B3: rígida con motivo —
  await abrir(BRAZO);
  await elegir('z1');
  afirmar(await ve('[data-rigida-motivo="carga-sin-resorte"]'), 'B3: dice por qué');
  afirmar(/carga el carro sin resorte\. Ponle un pistón o una bisagra con motor\./.test((await leer('[data-rigida-motivo]')) ?? ''), 'B3: y qué ponerle');
  afirmar((await ve('[data-rigida="true"][aria-disabled="true"]')) && (await ve('.bl-candado')), 'B3: el interruptor apagado con motivo, y el candado');
  afirmar(!(await tapa('.bl-vivos-motivo', '.bl-ctx-caja')), 'B3: el porqué no tapa la barra');
  afirmar(!(await tapa('.bl-ctx', '.bl-stats')) || t.w === 1024, 'B3: la barra no pisa el panel del vehículo');
  await foto('B3');
  await tocar('[data-rigida]');
  afirmar((await vivas()).join() === 'v1', 'B3: tocarlo no cambia nada');

  // — B4: un plano de antes —
  await importar(VOLQUETE, 'plano-viejo');
  afirmar(await ve('[data-plano-antes]'), 'B4: pregunta al abrirlo');
  afirmar(/Este plano es de antes\. Su bisagra va rígida al manejar\. ¿La soltamos\? El carro puede andar distinto\./.test((await leer('[data-plano-antes]')) ?? ''), 'B4: con sus palabras');
  afirmar((await cerca('[data-plano-antes] button')) === 0, 'B4: sus botones miden 44 px o más y caben');
  await encuadrar();
  afirmar(await ve('[data-plano-antes]'), 'B4: no bloquea el taller');
  await foto('B4');

  // — «Dejar igual», y volver a abrir —
  if (t.tactil) await tocar('[data-accion="dejarIgual"]');
  else {
    await enfocar('[data-plano-antes]');
    await page.keyboard.press('Escape');
    await esperar(300);
  }
  afirmar(!(await ve('[data-plano-antes]')) && (await grafo()).vivasDecididas === true, '«Dejar igual» lo cierra y se recuerda');
  await abrir(BRAZO);
  await page.evaluate(() => document.querySelector('[data-accion="planos"], [data-prueba="abrir-planos"]').click());
  await esperar(600);
  await foto('planos');
  await tocar('[data-prueba="cargar-plano"]');
  await esperar(600);
  const abierto = (await grafo()).nombre;
  if (await ve('.bl-planos')) await page.evaluate(() => document.querySelector('.bl-planos [data-accion="cerrar-planos"], .bl-planos [aria-label^="Cerrar"]')?.click());

  // — B6: después, en «Más» —
  await esperar(300);
  afirmar(/Volquete/.test(abierto) && !(await ve('[data-plano-antes]')), 'guardado con «Dejar igual», al volver a abrirlo no pregunta');
  if (t.tactil) await tocar('[data-prueba="primeros-mas"]');
  else {
    await page.focus('[data-prueba="primeros-mas"]');
    await page.keyboard.press('Enter');
    await esperar(200);
  }
  afirmar(await ve('.bl-menu-mas [data-accion="soltar"]'), 'B6: «Soltar los mecanismos» en Más');
  await foto('B6');
  if (t.tactil) await tocar('.bl-menu-mas [data-accion="soltar"]');
  else {
    for (let i = 0; i < 12 && !(await page.evaluate(() => document.activeElement?.dataset.accion === 'soltar')); i++) await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await esperar(300);
  }

  // — B5: soltados —
  afirmar(/Mecanismos sueltos · 1 bisagra se mueve ya al manejar · se puede deshacer/.test((await leer('[data-aviso="soltados"]')) ?? ''), 'B5: dice cuántas se mueven');
  afirmar((await vivas()).join() === 'u20', 'B5: la bisagra quedó suelta');
  await foto('B5');
  await tocar('[data-aviso="soltados"] button');
  afirmar((await vivas()).length === 0 && !(await ve('[data-aviso="soltados"]')), 'B5: Deshacer la devuelve');
  // Y desde el aviso.
  await importar({ ...VOLQUETE, nombre: 'Volquete dos' }, 'plano-dos');
  if (t.tactil) await tocar('[data-plano-antes] [data-accion="soltar"]');
  else {
    afirmar(await enfocar('[data-plano-antes] [data-accion="soltar"]'), 'B4: se llega a «Soltar los mecanismos» con Tab');
    await page.keyboard.press('Enter');
    await esperar(300);
  }
  afirmar((await vivas()).join() === 'u20' && (await ve('[data-aviso="soltados"]')), 'B4: «Soltar los mecanismos» los suelta');
  await page.evaluate(() => document.querySelector('[data-prueba="primeros-mas"]').click());
  afirmar(!(await ve('.bl-menu-mas [data-accion="soltar"]')), 'sin nada que soltar, no está en «Más»');
  await page.evaluate(() => document.querySelector('[data-prueba="primeros-mas"]').click());

  // — B7: en la prueba se mueve —
  await tocar('[data-accion="probar"]');
  await page.waitForFunction(() => window.__blocky.estado().modo === 'manejo' && window.__sesion, null, { timeout: 60000 });
  await esperar(1500);
  const cuerpos = await page.evaluate(() => {
    const { sim } = window.__sesion;
    return [sim.cuerpoDe('q1'), sim.cuerpoDe('b5')];
  });
  afirmar(cuerpos[0] !== cuerpos[1], 'B7: el Cajón va aparte del chasis: se mueve');
  afirmar(!(await ve('.bl-aviso-rigidos')) && !(await ve('.bl-candado')), 'B7: sin avisos de rígidos');
  await foto('B7');

  // — B8: se abre de más y queda rígida —
  await page.evaluate(async () => {
    // La misma copia de Rapier que cargó el juego.
    const fuente = await (await fetch('/src/fisica/simulacion.ts')).text();
    const RAPIER = (await import(/"([^"]*rapier3d-compat[^"]*)"/.exec(fuente)[1])).default;
    const { sim } = window.__sesion;
    const j = sim.juntaDeUnion.get('u20');
    sim.mundo.removeImpulseJoint(j.junta, true);
    const cero = { x: 0, y: 0, z: 0 };
    const [a, b] = [sim.cuerpos[sim.cuerpoDe(j.a)].cuerpo, sim.cuerpos[sim.cuerpoDe(j.b)].cuerpo];
    j.junta = sim.mundo.createImpulseJoint(RAPIER.JointData.rope(100, cero, cero), a, b, true);
    b.applyImpulse({ x: 0, y: b.mass() * 4, z: -b.mass() * 2 }, true);
  });
  await page.waitForSelector('[data-aviso="quedo-rigida"]', { timeout: 30000 }).catch(() => {});
  await esperar(300);
  const quedo = await leer('[data-aviso="quedo-rigida"]');
  afirmar(/^El Cajón quedó rígido\. Su bisagra se abrió más de 25 cm\. Sigue unido, pero ya no se mueve en esta prueba\./.test(quedo ?? ''), `B8: avisa cuál y por qué (${quedo})`);
  afirmar(await ve('.bl-candado'), 'B8: con candado en la unión');
  afirmar(!(await tapa('.bl-vivos-prueba', '.bl-hud')), 'B8: no tapa las cifras');
  await foto('B8');
  await esperar(600);
  afirmar((await page.evaluate(() => document.querySelectorAll('[data-aviso="quedo-rigida"]').length)) === 1, 'B8: un aviso por pieza');
  await tocar('[data-aviso="quedo-rigida"] button');
  await esperar(500);
  afirmar((await page.evaluate(() => window.__blocky.estado().modo)) === 'taller' && !(await ve('.bl-candado')) && (await vivas()).join() === 'u20', 'B8: «Taller» vuelve, y el plano sigue igual');

  // — Abuso: el reloj y 41 articulaciones —
  const reloj = structuredClone(leerFijo('ejemplos.json')['mi-primer-reloj'] ?? Object.entries(leerFijo('ejemplos.json')).find(([id]) => /reloj/.test(id))[1]).grafo;
  await importar({ ...reloj, nombre: 'Reloj' }, 'plano-reloj');
  if (await ve('[data-plano-antes]')) await tocar('[data-plano-antes] [data-accion="soltar"]');
  const motivos = await page.evaluate(async (g) => {
    const { rigidezDe } = await import('/src/editor/taller/vivos.ts');
    const { cargarCatalogo } = await import('/src/catalogo/index.ts');
    const def = cargarCatalogo().obtener;
    const ahora = window.__blocky.estado().grafo;
    return [...new Set(g.piezas.map((p) => rigidezDe(ahora, def, [p.uid])).filter((e) => e && e.rigida).map((e) => e.razon))];
  }, reloj);
  afirmar(motivos.includes('banco'), `reloj: al soltar todo, los engranajes siguen rígidos y con motivo (${motivos.join(', ')})`);
  await abrir(MUCHAS);
  await elegir('t0');
  afirmar(await ve('[data-rigida-motivo="tope"]'), `41 articulaciones: la de menos masa dice por qué (${await leer('[data-rigida-motivo]')})`);

  afirmar(errores.length === 0, `sin errores en la consola ${errores.slice(0, 3).join(' | ')}`);
  await ctx.close();
}

(async () => {
  fs.mkdirSync(CAPTURAS, { recursive: true });
  const { createServer } = await import('vite');
  const servidor = await createServer({ root: RAIZ, cacheDir: process.env.PUERTO ? path.join(RAIZ, 'node_modules', `.vite-${PUERTO}`) : undefined, server: { port: PUERTO, host: '127.0.0.1', strictPort: true }, logLevel: 'error' });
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
