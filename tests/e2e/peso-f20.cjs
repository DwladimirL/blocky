// F20 (BL-T20-PESO) de punta a punta en Chromium sobre `dist/`: cada parte que ahora llega al usarla, tocada recién abierto el taller.
// 1. Con el dedo (iPad Air 13" vertical) y su archivo retenido: sale «Cargando…», se toca dos veces y, al llegar, se abre una sola vez.
// 2. Con el teclado (1280 × 800) y la red cortada: la placa dice qué no se abrió, el foco queda en «Reintentar» e Intro la abre cuando vuelve la red.
// La precarga se apaga con el ahorro de datos, que además es lo que se comprueba al final. Necesita `npx vite build`. Uso: node tests/e2e/peso-f20.cjs [parte…]
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..');
const CAPTURAS = path.join(RAIZ, 'tests', 'capturas', 'peso-f20');
const PUERTO = Number(process.env.PUERTO ?? 4327);
const BASE = `http://127.0.0.1:${PUERTO}/`;
const A_LA_VEZ = 3;
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const P = (id) => `[data-prueba="${id}"]`;

const BLOQUES = [
  { uid: 'a', tipo: 'bloque', posicion: [0, 0.25, 0], rotacion: [0, 0, 0], enGrilla: true },
  { uid: 'b', tipo: 'bloque', posicion: [0, 0.75, 0], rotacion: [0, 0, 0], enGrilla: true },
];
const UNION = [{ uid: 'u1', tipo: 'fija', a: { pieza: 'a', punto: 'y+' }, b: { pieza: 'b', punto: 'y-' } }];

/** Abre los menús hasta dejar a la vista el botón de la parte, que es lo que se toca con el archivo retenido. */
const menuMas = async (t) => t.tocar(P('primeros-mas'));
const planos = async (t) => t.tocar(P('planos'));
const guardado = async (t) => {
  await planos(t);
  await t.page.fill(P('nombre-plano'), 'Dos bloques');
  await t.tocar(P('guardar-plano'));
  await t.page.waitForSelector(P('convertir-plano'));
};
/** Una prueba corta con el archivo de la repetición sin llegar, y de vuelta al taller. */
const probada = async (t) => {
  await t.page.keyboard.press('KeyP');
  await t.page.waitForFunction(() => window.__blocky.estado().modo === 'manejo', null, { timeout: 30000 });
  // La repetición necesita 1 s grabado: con la máquina cargada, 900 ms de reloj daban a veces 0,9 s.
  await esperar(1800);
  await t.tocar(P('volver'));
  await t.page.waitForFunction(() => window.__blocky.estado().modo !== 'manejo', null, { timeout: 20000 });
};

/** `toque`: lo que se toca. `tecla`: su tecla; sin ella, el foco en el mismo botón e Intro. `abierto`: lo que se ve una sola vez al abrir. */
const PARTES = [
  { id: 'capas', trozo: /\/capas-(?!ejemplos)/, dice: 'las capas de análisis', toque: P('capas'), tecla: 'KeyG', abierto: '.bl-capas__menu', abiertoTecla: '.bl-leyenda' },
  { id: 'medir', trozo: /\/medir-/, dice: 'Medir', previa: (t) => t.tocar(P('vistas')), toque: P('vista-medir'), tecla: 'Shift+KeyN', abierto: '.bl-medir' },
  { id: 'choques', trozo: /\/medir-/, dice: 'Medir', previa: (t) => t.tocar(P('vistas')), toque: P('vista-choques'), tecla: 'Shift+KeyC', abierto: '.bl-choques' },
  { id: 'modelar', unToque: true, trozo: /\/modelar-/, dice: 'Modelar', antes: 'elegir', toque: P('ctx-modelar'), enfoca: P('ctx-modelar'), abierto: P('hoja-pestana-malla') },
  { id: 'dibujar', trozo: /\/modelar-/, dice: 'Modelar', antes: 'elegir', toque: P('ctx-dibujar'), tecla: 'KeyE', abierto: '.bl-dibujar' },
  { id: 'plano-con-cotas', trozo: /\/plano-con-cotas-/, dice: 'el plano con cotas', previa: planos, toque: P('abrir-dibujo'), abierto: P('dibujo-tecnico') },
  { id: 'compartir', trozo: /\/compartir-/, dice: 'la hoja de compartir', previa: guardado, toque: P('enlace-plano'), abierto: '.bl-compartir' },
  { id: 'instrucciones', trozo: /\/instrucciones-/, dice: 'las instrucciones', previa: guardado, toque: P('convertir-plano'), abierto: P('instr-volver') },
  { id: 'mis-piezas', trozo: /\/biblioteca-ensambles-/, dice: 'tus piezas y ensambles', previa: planos, toque: '[data-pestana-boton="ensambles"]:not([data-prueba])', abierto: '.bl-ens-biblio__vacio' },
  { id: 'desafios', trozo: /\/desafios-/, dice: 'los desafíos', previa: menuMas, toque: P('abrir-desafios'), abierto: '#bl-desafios-titulo' },
  { id: 'ejemplos', trozo: /\/ejemplos-/, dice: 'los kits y ejemplos', previa: menuMas, toque: P('abrir-ejemplos'), tecla: 'Shift+KeyK', abierto: P('hoja-ejemplos') },
  { id: 'mundo', trozo: /\/mundo-/, dice: 'el taller del mundo', previa: menuMas, toque: P('boton-via'), tecla: 'KeyV', abierto: P('pestana-via') },
  { id: 'repeticion', consulta: '?ejemplo=chasis-esculpido', trozo: /\/repeticion-/, dice: 'la repetición', antes: 'probar', previa: menuMas, toque: P('mas-repeticion'), tecla: 'Shift+KeyP', abierto: P('repeticion-tiempo') },
];

async function abrirTaller(nav, tactil, consulta = '') {
  const ctx = await nav.newContext({ viewport: tactil ? { width: 1024, height: 1366 } : { width: 1280, height: 800 }, hasTouch: tactil, isMobile: tactil, deviceScaleFactor: 1, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  const errores = [];
  page.on('pageerror', (e) => errores.push(e.message));
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource|dynamically imported module/.test(m.text()) && errores.push(m.text()));
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'connection', { value: { saveData: true, addEventListener() {}, removeEventListener() {} }, configurable: true });
  });
  const tocar = async (s) => {
    const l = page.locator(`${s} >> visible=true`).first();
    await (tactil ? l.tap({ timeout: 20000 }) : l.click({ timeout: 20000 }));
  };
  const visibles = (s) => page.evaluate((x) => [...document.querySelectorAll(x)].filter((e) => e.checkVisibility()).length, s);
  const placa = () => page.evaluate(() => { const e = document.querySelector('[data-prueba="perezoso"]'); return e && !e.hidden ? { estado: e.dataset.estado, texto: e.textContent } : null; });
  return { ctx, page, errores, tocar, visibles, placa, tactil, ir: async () => {
    await page.goto(BASE + consulta);
    await page.waitForFunction(() => !!window.__blocky?.f10, null, { timeout: 60000 });
    if (await visibles(P('pp-omitir'))) await tocar(P('pp-omitir'));
    if (consulta) return;
    await page.evaluate(([piezas, uniones]) => window.__blocky.f10.abrirGrafo({ ...structuredClone(window.__blocky.estado().grafo), piezas, uniones }), [BLOQUES, UNION]);
    await esperar(150);
  } };
}

async function preparar(t, parte) {
  if (parte.antes === 'probar') await probada(t);
  else if (parte.antes) {
    if (parte.antes === 'elegir-todo') await t.page.keyboard.press('Control+KeyA');
    else {
      const q = await t.page.evaluate(() => window.__blocky.escena.aPantalla([0, 1, 0]));
      if (t.tactil) await t.page.touchscreen.tap(q.x, q.y);
      else await t.page.mouse.click(q.x, q.y);
    }
    await esperar(250);
  }
}

async function conDedo(nav, parte, afirmar) {
  const t = await abrirTaller(nav, true, parte.consulta);
  let soltar;
  const llega = new Promise((r) => (soltar = r));
  let pedidos = 0;
  await t.page.route(parte.trozo, async (r) => (pedidos++, await llega, r.continue()));
  try {
    await t.ir();
    await preparar(t, parte);
    await parte.previa?.(t);
    await t.tocar(parte.toque);
    await t.page.waitForFunction(() => document.querySelector('[data-prueba="perezoso"]')?.dataset.estado === 'cargando', null, { timeout: 6000 }).catch(() => {});
    const placa = await t.placa();
    afirmar(placa?.texto.startsWith(`Cargando ${parte.dice}…`), `con la red lenta dice «${placa?.texto ?? 'nada'}»`);
    if (process.env.CAPTURAS) await t.page.screenshot({ path: path.join(CAPTURAS, `${parte.id}-cargando.png`) });
    // Segundo toque: en lo mismo, si sigue a la vista. En «Modelar» no: su hoja ya está abierta en Forma, y tocar de nuevo la cierra, como siempre.
    if (!parte.unToque && (await t.visibles(parte.toque))) await t.tocar(parte.toque).catch(() => {});
    afirmar((await t.visibles(parte.abierto)) === 0 || !!parte.unToque, 'mientras tanto no se abre nada vacío');
    soltar();
    await t.page.locator(`${parte.abierto} >> visible=true`).first().waitFor({ timeout: 20000 });
    await esperar(350);
    afirmar((await t.visibles(parte.abierto)) === 1 && !(await t.placa()), 'al llegar se abre una sola vez, y sigue abierta');
    afirmar(pedidos === 1, `se pidió una vez (${pedidos})`);
  } catch (e) {
    await t.page.screenshot({ path: path.join(CAPTURAS, `falla-${parte.id}-dedo.png`) }).catch(() => {});
    afirmar(false, `se cortó: ${String(e.message).split('\n')[0]}`);
  }
  afirmar(t.errores.length === 0, `sin errores de la página${t.errores.length ? `: ${t.errores.join(' · ')}` : ''}`);
  await t.ctx.close();
}

async function conTeclado(nav, parte, afirmar) {
  const t = await abrirTaller(nav, false, parte.consulta);
  let cortada = true;
  await t.page.route(parte.trozo, (r) => (cortada ? r.abort('internetdisconnected') : r.continue()));
  try {
    await t.ir();
    await preparar(t, parte);
    if (parte.tecla) await t.page.keyboard.press(parte.tecla);
    else {
      await parte.previa?.(t);
      await t.page.locator(`${parte.toque} >> visible=true`).first().focus();
      await t.page.keyboard.press('Enter');
    }
    await t.page.waitForFunction(() => document.querySelector('[data-prueba="perezoso"]')?.dataset.estado === 'fallo', null, { timeout: 5000 }).catch(() => {});
    const placa = await t.placa();
    afirmar(placa?.texto.startsWith(`No se pudo abrir ${parte.dice}.`), `sin red dice «${placa?.texto ?? 'nada'}»`);
    afirmar(await t.page.evaluate(() => document.activeElement?.textContent === 'Reintentar'), 'el foco queda en «Reintentar»');
    if (process.env.CAPTURAS) await t.page.screenshot({ path: path.join(CAPTURAS, `${parte.id}-fallo.png`) });
    cortada = false;
    await t.page.keyboard.press('Enter');
    const abierto = parte.abiertoTecla ?? parte.abierto;
    await t.page.locator(`${abierto} >> visible=true`).first().waitFor({ timeout: 20000 });
    await esperar(350);
    afirmar((await t.visibles(abierto)) === 1 && !(await t.placa()), 'con la red de vuelta, Intro la abre');
  } catch (e) {
    await t.page.screenshot({ path: path.join(CAPTURAS, `falla-${parte.id}-teclado.png`) }).catch(() => {});
    afirmar(false, `se cortó: ${String(e.message).split('\n')[0]}`);
  }
  afirmar(t.errores.length === 0, `sin errores de la página${t.errores.length ? `: ${t.errores.join(' · ')}` : ''}`);
  await t.ctx.close();
}

async function main() {
  fs.mkdirSync(CAPTURAS, { recursive: true });
  const { preview } = await import('vite');
  const servidor = await preview({ root: RAIZ, logLevel: 'error', preview: { port: PUERTO, strictPort: true, host: '127.0.0.1' } });
  const nav = await chromium.launch();
  const fallas = [];
  const pedidas = process.argv.slice(2);
  const cola = PARTES.filter((p) => !pedidas.length || pedidas.includes(p.id)).flatMap((p) => [['dedo', conDedo, p], ['teclado', conTeclado, p]]);
  if (!pedidas.length || pedidas.includes('precarga'))
    cola.push(['ahorro de datos', async (_n, _p, afirmar) => {
      const t = await abrirTaller(nav, false);
      const bajados = [];
      t.page.on('request', (r) => PARTES.some((p) => p.trozo.test(r.url())) && bajados.push(r.url().split('/').pop()));
      await t.ir();
      await esperar(4000);
      afirmar(bajados.length === 0, `sin tocar nada no baja ninguna parte${bajados.length ? `: ${bajados.join(', ')}` : ''}`);
      await t.ctx.close();
    }, { id: 'precarga' }]);
  await Promise.all(
    Array.from({ length: A_LA_VEZ }, async () => {
      for (let x = cola.shift(); x; x = cola.shift()) {
        const [como, hacer, parte] = x;
        const lineas = [];
        await hacer(nav, parte, (ok, dice) => {
          lineas.push(`  ${ok ? '✓' : '✗'} ${dice}`);
          if (!ok) fallas.push(`${parte.id} (${como}): ${dice}`);
        });
        console.log(`${parte.id} · ${como}\n${lineas.join('\n')}`);
      }
    }),
  );
  await nav.close();
  await servidor.close();
  console.log(fallas.length ? `\n${fallas.length} fallas:\n- ${fallas.join('\n- ')}` : '\nTodo bien.');
  process.exit(fallas.length ? 1 : 0);
}
main();
