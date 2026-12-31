// F19 (BL-T19-ARREGLOS): los fallos de la revisión en vivo, repetidos en pantalla como los encontró: el carro que no anda dice por qué (H2), la rueda suelta (H3), la rueda que patina (H4),
// «no hay motor» (H5), la caja propia a la que le falta algo (H6), las velocidades de la hoja y de «Marchas» (H8), y la brida suelta, el motor que falta y la R de una caja sin reversa.
// Con el dedo en 1024 × 1366; con ratón y teclado en 1280 × 800.
// Uso: node tests/e2e/arreglos-f19.cjs   (levanta Vite en modo dev; no corre en el CI). SOLO=laptop o ipad deja un tamaño, PUERTO=<n> permite correrlos a la vez y CAPTURAS=<carpeta>.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..');
const CAPTURAS = process.env.CAPTURAS ?? path.join(RAIZ, 'tests', 'capturas', 'arreglos-f19');
const PUERTO = Number(process.env.PUERTO ?? 4321);
const TAMANOS = [
  { id: 'laptop-1280x800', w: 1280, h: 800, tactil: false },
  { id: 'ipad-1024x1366', w: 1024, h: 1366, tactil: true },
].filter((t) => !process.env.SOLO || t.id.includes(process.env.SOLO));
const PANEL = '[data-prueba="panel-stats"]';
const AVISO = '[data-aviso-transmision]';
const IGUAL = '[data-prueba="aviso-probar-igual"], [data-accion="aviso-probar-igual"]';
const fallas = [];

async function probar(nav, t, carros) {
  console.log(`\n— ${t.id} (${t.tactil ? 'toque' : 'ratón y teclado'}) —`);
  const afirmar = (cond, msg) => {
    if (!cond) fallas.push(`${t.id}: ${msg}`);
    console.log(`  ${cond ? '✓' : '✗'} ${msg}`);
  };
  const ctx = await nav.newContext({ viewport: { width: t.w, height: t.h }, hasTouch: t.tactil, isMobile: t.tactil, deviceScaleFactor: process.env.CAPTURAS ? 2 : 1 });
  const page = await ctx.newPage();
  const errores = [];
  page.on('pageerror', (e) => errores.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errores.push(m.text()));
  const esperar = (ms) => page.waitForTimeout(ms);
  const leer = (s) => page.evaluate((x) => [...document.querySelectorAll(x)].filter((e) => e.checkVisibility()).map((e) => e.innerText.replace(/\s+/g, ' ').trim()).join(' | '), s);
  const ve = (s) => page.evaluate((x) => [...document.querySelectorAll(x)].some((e) => e.checkVisibility()), s);
  const hasta = (s, ms = 8000) => page.waitForFunction((x) => [...document.querySelectorAll(x)].some((e) => e.checkVisibility()), s, { timeout: ms }).then(() => true, () => false);
  const foto = (n) => page.screenshot({ path: path.join(CAPTURAS, `${t.id}-${n}.png`) });
  const tocar = async (s) => {
    const l = page.locator(`${s} >> visible=true`).first();
    const ok = await (t.tactil ? l.tap({ timeout: 5000 }) : l.click({ timeout: 5000 })).then(() => true, () => false);
    await esperar(250);
    return ok;
  };
  const modo = () => page.evaluate(() => window.__blocky.estado().modo);
  const camino = () => page.evaluate(() => window.__blockyTransmision.camino());
  /** En el iPad de pie, los datos llegan plegados. */
  const desplegar = async () => {
    if (await ve(`${PANEL} .bl-stats__titulo[aria-expanded="false"]`)) await tocar(`${PANEL} .bl-stats__titulo`);
  };
  /** Abre también «Más cifras» y «No aplican todavía». */
  const todas = async () => {
    for (let i = 0; i < 3 && (await ve(`${PANEL} .bl-insp-sec__cab[aria-expanded="false"]`)); i++) await tocar(`${PANEL} .bl-insp-sec__cab[aria-expanded="false"]`);
    await page.evaluate((x) => [...document.querySelectorAll(`${x} .bl-cifra[data-nombre="autonomiaCombustible"], ${x} [data-sec="no-aplican"]`)].at(-1)?.scrollIntoView({ block: 'end' }), PANEL);
  };
  const abrir = async (g) => {
    for (let i = 0; i < 3; i++) await page.keyboard.press('Escape');
    await page.evaluate((x) => window.__blocky.f10.abrirGrafo(x), g);
    await esperar(900);
    await desplegar();
  };
  const pestana = async (cual) => {
    if (!(await ve(`[data-datos="${cual}"]`))) return false;
    return tocar(`[data-datos="${cual}"]`);
  };
  const manejar = async () => {
    await tocar('[data-accion="probar"]');
    // Con una pieza suelta pregunta antes.
    if (await hasta(IGUAL, 700)) {
      // Por la izquierda: a 1280 px «Última prueba» le tapa la mitad derecha.
      const l = page.locator(`${IGUAL} >> visible=true`).first();
      await (t.tactil ? l.tap({ position: { x: 12, y: 20 } }) : l.click({ position: { x: 12, y: 20 } }));
    }
    const ok = await page.waitForFunction(() => window.__blocky.estado().modo === 'manejo', null, { timeout: 20000 }).then(() => true, () => false);
    await esperar(300);
    return ok;
  };
  const acelerar = (v) => page.evaluate((x) => window.__blocky.entrada.fijarEje('acelerar', x, 'toque'), v);
  const alTaller = async () => {
    await acelerar(0);
    // El primer Esc puede ser de la lista de marchas.
    for (let i = 0; i < 3 && (await modo()) !== 'taller'; i++) {
      await page.keyboard.press('Escape');
      await esperar(300);
    }
    await page.waitForFunction(() => window.__blocky.estado().modo === 'taller', null, { timeout: 8000 });
    await esperar(500);
  };
  /** El botón de «Camino»: con el dedo o con Q. */
  const remediar = async () => {
    if (t.tactil) return tocar('.bl-camino-ahora button');
    await page.keyboard.press('KeyQ');
    await esperar(400);
    return true;
  };

  await page.goto(`http://127.0.0.1:${PUERTO}/?ejemplo=chasis-escalera`);
  await page.waitForFunction(() => !!window.__blockyTransmision && !!window.__blocky?.autoguardado, null, { timeout: 90000 });
  await esperar(900);

  // — H2 y H5: el chasis con su motor de cilindros y sin nada que lleve la fuerza —
  await desplegar();
  await todas();
  const hoja = await leer(PANEL);
  afirmar(/falta la transmisión/.test(hoja) && !/Velocidad máxima [\d.]+/.test(hoja), `H2: la hoja no promete velocidad y dice «falta la transmisión»`);
  afirmar(!/no hay motor/i.test(hoja), 'H5: con su motor de cilindros no dice «no hay motor»');
  afirmar(/Autonomía del combustible/.test(hoja) && /Autonomía de la batería/.test(hoja), 'H5: las dos autonomías se distinguen por su nombre');
  await foto('H2-H5-hoja');
  await manejar();
  await acelerar(1);
  afirmar(await hasta(AVISO), 'H2: al probar sale un aviso');
  const h2 = await leer(AVISO);
  afirmar(/transmisión/.test(h2) && /Taller/.test(h2), `H2: «${h2}»`);
  await esperar(600);
  await foto('H2-prueba');
  await tocar(`${AVISO} button`);
  await page.waitForFunction(() => window.__blocky.estado().modo === 'taller', null, { timeout: 5000 }).catch(() => {});
  afirmar((await modo()) === 'taller', 'H2: «Taller» del aviso vuelve al taller');
  await alTaller();

  // — H8 y H5: el carro completo —
  await abrir(carros.completo);
  await esperar(600);
  await pestana('vehiculo');
  const entera = await leer(PANEL);
  const vmax = Number(/Velocidad máxima\D*([\d.,]+)/.exec(entera)?.[1]?.replace('.', '').replace(',', '.'));
  afirmar(Math.abs(vmax / carros.medida - 1) < 0.05, `H8: la hoja dice ${vmax} km/h; medido en la recta, ${carros.medida.toFixed(1)}`);
  afirmar(!/no hay motor/i.test(entera), 'H5: tampoco con la transmisión puesta');
  if (!vmax) console.log(entera);
  await foto('H8-hoja');
  await pestana('marchas');
  const marchas = await leer(PANEL);
  afirmar(/antes de llegar a las vueltas del motor/.test(marchas), `H8: «Marchas» dice cuáles no llegan a las vueltas del motor («${/En [^.]*\.ª.*motor/.exec(marchas)?.[0] ?? marchas.slice(0, 200)}»)`);
  await foto('H8-marchas');

  // — H4: arranca patinando —
  await manejar();
  await acelerar(1);
  const patina = await page.waitForFunction(() => /patina: le llegan/.test(document.body.innerText), null, { timeout: 6000 }).then(() => true, () => false);
  await foto('H4-patina');
  afirmar(patina, `H4: la rueda «patina: le llegan … y el suelo solo agarra …»`);
  const h4 = await page.evaluate(() => /[^\n]*(patina: le llegan|usa el \d+ %)[^\n]*/.exec(document.body.innerText)?.[0] ?? '');
  if (h4) console.log(`    «${h4}»`);
  await alTaller();

  // — H3: la rueda motriz suelta —
  await abrir(carros.ruedaSuelta);
  await pestana('camino');
  let v = await camino();
  afirmar(!v.completo && v.ahora?.titulo === 'La rueda está suelta', `H3: «Camino» no está completo: «${v.ahora?.titulo ?? 'completo'}»`);
  await foto('H3-camino');
  await manejar();
  await acelerar(1);
  await hasta(AVISO, 3000);
  afirmar(/rueda está suelta/.test(await leer(AVISO)), `H3: al probar, «${await leer(AVISO)}»`);
  await foto('H3-prueba');
  await alTaller();
  await remediar();
  await esperar(400);
  v = await camino();
  afirmar(v.completo, `H3: el botón ${t.tactil ? '' : '(Q) '}la une y el camino queda completo`);

  // — H6: a la caja propia le falta el collarín —
  await abrir(carros.sinCollarin);
  await pestana('camino');
  v = await camino();
  afirmar(v.ahora?.titulo === 'Falta el collarín' && /Abrir en la mesa/.test(await leer('.bl-camino-ahora')), `H6: «${await leer('.bl-camino-ahora')}»`);
  await foto('H6-camino');
  await manejar();
  await acelerar(1);
  await hasta(AVISO, 3000);
  const h6 = await page.evaluate(() => document.body.innerText);
  afirmar(/le falta el collarín/.test(await leer(AVISO)), `H6: al probar, «${await leer(AVISO)}»`);
  afirmar(!/el plano es de antes/.test(h6), 'H6: no dice que «el plano es de antes»');
  await foto('H6-prueba');
  await alTaller();
  const antes = await page.evaluate(() => window.__blocky.estado().grafo.piezas.length);
  await remediar();
  afirmar(await hasta('.bl-mesa'), `H6: el botón ${t.tactil ? '' : '(Q) '}abre la caja en la mesa`);
  await esperar(500);
  await foto('H6-mesa');
  afirmar((await page.evaluate(() => window.__blocky.estado().grafo.piezas.length)) === antes, 'H6: no puso ninguna caja comprada encima');
  for (let i = 0; i < 4 && (await ve('.bl-mesa')); i++) {
    await page.keyboard.press('Escape');
    await esperar(300);
  }

  // — H10 y H17 —
  await abrir(carros.bridaSuelta);
  await pestana('camino');
  afirmar(/La brida está suelta/.test(await leer('.bl-camino-ahora')), `H10: «${await leer('.bl-camino-ahora')}»`);
  await foto('H10-camino');
  await abrir(carros.sinMotor);
  await pestana('camino');
  afirmar(/Falta un motor/.test(await leer('.bl-camino-ahora')) && (await ve('.bl-camino-ahora button')), `H17: «${await leer('.bl-camino-ahora')}»`);
  await foto('H17-camino');
  await remediar();
  await esperar(400);
  const mano = await leer('[data-prueba="mano"], .bl-mano-fila');
  afirmar(/motor/i.test(mano), `H17: el botón ${t.tactil ? '' : '(Q) '}deja un motor en la mano («${mano.slice(0, 80)}»)`);
  await page.keyboard.press('Escape');

  // — La R de una caja sin reversa —
  await abrir(carros.propia);
  await manejar();
  await tocar('[data-prueba="marcha"]');
  const r = await page.evaluate(() => {
    const b = document.querySelector('[data-poner="-1"]');
    return b && { apagada: b.getAttribute('aria-disabled'), motivo: b.title };
  });
  afirmar(r?.apagada === 'true' && /no tiene reversa/.test(r.motivo), `R apagada: «${r?.motivo}»`);
  await foto('R-apagada');
  await alTaller();

  // — Un carro de antes, que anda por cable, no pide nada —
  await page.goto(`http://127.0.0.1:${PUERTO}/?ejemplo=carro`);
  await page.waitForFunction(() => !!window.__blocky?.autoguardado, null, { timeout: 90000 });
  await esperar(900);
  await manejar();
  await acelerar(1);
  await esperar(1500);
  const kmh = await page.evaluate(() => window.__blocky.estado().telemetria?.velocidadKmh ?? 0);
  afirmar(kmh > 3 && !(await ve(AVISO)), `un carro de antes anda (${kmh.toFixed(0)} km/h) y no sale ningún aviso`);
  await acelerar(0);

  afirmar(errores.length === 0, `sin errores de consola${errores.length ? `: ${[...new Set(errores)].slice(0, 3).join(' | ')}` : ''}`);
  await ctx.close();
}

(async () => {
  fs.mkdirSync(CAPTURAS, { recursive: true });
  const { createServer } = await import('vite');
  const servidor = await createServer({ root: RAIZ, cacheDir: process.env.PUERTO ? path.join(RAIZ, 'node_modules', `.vite-${PUERTO}`) : undefined, server: { port: PUERTO, host: '127.0.0.1', strictPort: true }, logLevel: 'error' });
  await servidor.listen();
  const nav = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  try {
    const { iniciarRapier } = await servidor.ssrLoadModule('/src/fisica/simulacion.ts');
    await iniciarRapier();
    const a = await servidor.ssrLoadModule('/tests/unit/arreglos-f19/ayudas.ts');
    const [completo, propia] = [a.carroCompleto(), a.carroConCajaPropia()];
    let medida = 0;
    const s = a.probar(completo, a.RECTA);
    a.correr(s, 45, 1, () => (medida = Math.max(medida, s.telemetria.velocidadKmh)));
    const carros = {
      completo, propia, medida,
      ruedaSuelta: a.conRuedaSuelta(completo, 'r3'),
      sinCollarin: a.sin(propia, a.uidDe(propia, 'collarin')),
      bridaSuelta: a.conBridaSuelta(propia, propia.piezas.find((p) => p.tipo === 'brida-chica').uid),
      sinMotor: a.sin(completo, 'm1'),
    };
    for (const t of TAMANOS) await probar(nav, t, carros);
  } catch (e) {
    fallas.push(`se cortó: ${e.message}`);
  } finally {
    await nav.close();
    await servidor.close();
  }
  console.log(fallas.length ? `\n${fallas.length} fallas:\n${fallas.map((f) => `- ${f}`).join('\n')}` : '\nTodo pasa.');
  process.exit(fallas.length ? 1 : 0);
})();
