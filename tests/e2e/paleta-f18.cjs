// F18 (BL-T18-PALETA, `Paleta.md` v2, D-166): la paleta con buscador, grupos, favoritas y recientes, en el taller y en la mesa. Recorre los estados P1–P11, cuenta los pasos hasta
// tener la pieza en la mano (2 más lo escrito) y mide cuánto tarda cada letra en pintar los resultados.
// Tamaños: 1024 × 1366 y 1366 × 1024 (iPad Air 13") con el dedo; 1280 × 800 con ratón y con teclado. Capturas en tests/capturas/paleta-f18/ (o en CAPTURAS).
// Uso: node tests/e2e/paleta-f18.cjs   (levanta Vite en modo dev; no corre en el CI). SOLO=laptop deja un tamaño y PUERTO=<n> permite correr los tres a la vez.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..');
const CAPTURAS = process.env.CAPTURAS ?? path.join(RAIZ, 'tests', 'capturas', 'paleta-f18');
const PUERTO = Number(process.env.PUERTO ?? 4281);
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const TAMANOS = [
  { id: 'laptop-1280x800', w: 1280, h: 800, tactil: false },
  { id: 'ipad-1024x1366', w: 1024, h: 1366, tactil: true },
  { id: 'ipad-1366x1024', w: 1366, h: 1024, tactil: true },
].filter((t) => !process.env.SOLO || t.id.includes(process.env.SOLO));
/** Lo que pide el encargo. */
const TOPE = { pasos: 2, letraMs: 8, entradas: 12, toquePx: 44 };
const GUARDADO = { favoritas: ['bloque', 'rueda', 'motor-electrico', 'eje-transmision'], recientes: ['bateria', 'pieza-que-ya-no-existe', 'motor-biela', 'varilla'] };
const DOCE = ['bloque', 'cono', 'viga', 'rueda', 'motor-electrico', 'bateria', 'motor-cilindros', 'propulsor', 'piston', 'cinta', 'leva', 'escape'];
const fallas = [];
const cifras = [];

async function probar(nav, t) {
  console.log(`\n— ${t.id} (${t.tactil ? 'dedo' : 'ratón y teclado'}) —`);
  const afirmar = (cond, msg) => {
    if (!cond) fallas.push(`${t.id}: ${msg}`);
    console.log(`  ${cond ? '✓' : '✗'} ${msg}`);
  };
  const errores = [];
  const opciones = { viewport: { width: t.w, height: t.h }, hasTouch: t.tactil, isMobile: t.tactil, deviceScaleFactor: process.env.CAPTURAS ? 2 : 1 };
  /** F20 (D-188): un vehículo armado abre en «Árbol»; las pruebas de la paleta van a «Piezas». */
  const aPiezas = async (page) => {
    const boton = page.locator('[data-izq="piezas"]');
    if (await boton.isVisible()) await (t.tactil ? boton.tap() : boton.click());
    await page.evaluate(() => document.activeElement?.blur());
    await esperar(150);
  };
  /** Una visita nueva, con lo guardado que se pida (o sin almacenamiento: `null`). */
  const abrir = async (guardado) => {
    const ctx = await nav.newContext(opciones);
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errores.push(e.message));
    page.on('console', (m) => m.type() === 'error' && errores.push(m.text()));
    await page.addInitScript((g) => {
      if (g === null) Object.defineProperty(window, 'localStorage', { get: () => { throw new DOMException('sin permiso', 'SecurityError'); } });
      else if (g && !localStorage.getItem('blocky-paleta')) localStorage.setItem('blocky-paleta', JSON.stringify(g));
    }, guardado);
    await page.goto(`http://127.0.0.1:${PUERTO}/?ejemplo=carro`);
    await page.waitForFunction(() => !!window.__blocky?.f10, null, { timeout: 90000 });
    await esperar(700);
    await aPiezas(page);
    const visible = (s) => page.locator(`${s} >> visible=true`).first();
    const p = {
      ctx,
      page,
      ve: (s) => visible(s).isVisible(),
      leer: async (s) => ((await p.ve(s)) ? (await visible(s).textContent()).replace(/\s+/g, ' ').trim() : ''),
      ids: (s, dato) => page.evaluate(([x, d]) => [...document.querySelectorAll(x)].filter((e) => e.checkVisibility()).map((e) => e.dataset[d]), [s, dato]),
      tocar: async (s) => {
        if (t.tactil) await visible(s).tap({ timeout: 6000 });
        else await visible(s).click({ timeout: 6000 });
        await esperar(200);
      },
      tecla: async (k) => {
        await page.keyboard.press(k);
        await esperar(150);
      },
      escribir: async (x) => {
        await page.keyboard.type(x);
        await esperar(120);
      },
      buscar: async (x) => {
        await p.tocar('.bl-paleta-campo');
        await p.tecla('ControlOrMeta+a');
        await p.escribir(x);
      },
      mano: () => p.leer('.bl-mano-texto'),
      foto: (n) => page.screenshot({ path: path.join(CAPTURAS, `${t.id}-${n}.png`) }),
      grafo: () => page.evaluate(() => JSON.stringify(window.__blocky.estado().grafo)),
      /** Lo que mide menos de 44 px o se sale de la paleta a lo ancho. */
      apretado: () =>
        page.evaluate((min) => {
          const caja = [...document.querySelectorAll('.bl-paleta-cuerpo')].find((c) => c.querySelector('.bl-paleta-campo').checkVisibility());
          const nav_ = getComputedStyle(caja).display === 'contents' ? caja.closest('.bl-paleta, .bl-mesa-paleta') : caja;
          const r = nav_.getBoundingClientRect();
          return [...caja.querySelectorAll('button, input')]
            .filter((e) => e.checkVisibility())
            .map((e) => ({ e, b: e.getBoundingClientRect() }))
            .filter(({ b }) => b.width < min - 0.5 || b.height < min - 0.5 || (nav_.dataset.buscando !== undefined && (b.left < r.left - 1 || b.right > r.right + 1)))
            .map(({ e, b }) => `${e.dataset.prueba ?? e.dataset.estrella ?? e.textContent.trim()} ${Math.round(b.width)}×${Math.round(b.height)}`);
        }, TOPE.toquePx),
    };
    return p;
  };
  const comprobarMedidas = async (p, donde) => {
    const mal = await p.apretado();
    afirmar(mal.length === 0, `${donde}: todo mide 44 px o más y cabe a lo ancho${mal.length ? ` (${mal.join(', ')})` : ''}`);
  };

  // — P1: la primera vez, sin favoritas ni recientes —
  let p = await abrir();
  afirmar((await p.ve('.bl-paleta-campo')) && (await p.ve('[data-prueba="pestana-mis-piezas"]')), 'P1: Buscar y «Mis piezas» arriba');
  afirmar(!(await p.ve('[data-grupo="favoritas"], [data-grupo="recientes"]')), 'P1: sin favoritas ni recientes no hay hueco');
  const lista = await p.ids('.bl-paleta [data-pieza]', 'pieza');
  afirmar(lista[0] === 'boceto' && lista.at(-1) === 'piezas-chicas' && new Set(lista).size === lista.length, `P1: ${lista.length} entradas, de «${lista[0]}» a «${lista.at(-1)}», ninguna repetida`);
  afirmar(!(await p.ve('.bl-paleta-filtros')), 'P1: sin escribir no hay filtros');
  await comprobarMedidas(p, 'P1');
  await p.foto('P1');

  // — Tarea U: tomar una rueda buscándola. Dos pasos más lo escrito —
  let pasos = 0;
  const paso = async (f) => (pasos++, await f());
  // F20: se cuenta desde como abre el taller con un vehículo, en «Árbol»: tocar «Piezas» cambia de lista y deja el cursor en su campo, así que siguen siendo dos.
  await p.tocar('[data-izq="arbol"]');
  await paso(() => p.tocar('[data-izq="piezas"]'));
  await p.escribir('llan');
  await p.foto('P3');
  const llan = await p.ids('[data-tomar]', 'tomar');
  afirmar(llan.join() === 'rueda,rueda-tren' && (await p.ve('[role=listbox]')), `P3: «llan» da ${llan.join(' y ')}`);
  afirmar(/también «llanta»/.test(await p.leer('[data-prueba="res-rueda"]')), `P3: «${await p.leer('[data-prueba="res-rueda"]')}»`);
  await comprobarMedidas(p, 'P3');
  await paso(() => p.tocar('[data-prueba="res-rueda"]'));
  afirmar(/^Rueda/.test(await p.mano()) && pasos <= TOPE.pasos, `tarea U: la Rueda en la mano en ${pasos} pasos más 4 letras («${await p.mano()}»)`);
  cifras.push(`${t.id}: tarea U, ${pasos} pasos más lo escrito`);
  afirmar((await p.ids('[data-grupo="recientes"] [data-pieza]', 'pieza')).join() === 'rueda', 'la Rueda queda en Recientes y la búsqueda se cierra');
  afirmar(!(await p.ve('[data-paleta], [role=option]')) && (await p.page.evaluate(() => document.activeElement?.tagName !== 'INPUT')), 'el campo suelta el foco (el teclado del iPad se va)');

  // — P7: la estrella de la pieza en la mano —
  await p.tecla('Escape');
  await p.buscar('helice');
  await p.tocar('[data-prueba="res-helice"]');
  await p.tocar('[data-prueba="mano-estrella"]');
  afirmar(await p.ve('[data-favorita="helice"]'), 'P7: la estrella de la Hélice queda llena');
  afirmar((await p.ids('[data-grupo="favoritas"] [data-pieza]', 'pieza')).join() === 'helice', 'P7: sale su ficha en Favoritas');
  afirmar(!(await p.ids('[data-grupo="recientes"] [data-pieza]', 'pieza')).includes('helice'), 'P7: y no se repite en Recientes');
  await p.foto('P7');
  await p.tecla('Escape');
  await p.page.reload();
  await p.page.waitForFunction(() => !!window.__blocky?.f10, null, { timeout: 90000 });
  await esperar(500);
  await aPiezas(p.page);
  afirmar((await p.ids('[data-grupo="favoritas"] [data-pieza]', 'pieza')).join() === 'helice', 'al volver a entrar, la favorita sigue');
  await p.ctx.close();

  // — P2: con favoritas y recientes, y un id que ya no existe —
  p = await abrir(GUARDADO);
  const fichas = [await p.ids('[data-grupo="favoritas"] [data-pieza]', 'pieza'), await p.ids('[data-grupo="recientes"] [data-pieza]', 'pieza')];
  afirmar(fichas[0].join() === GUARDADO.favoritas.join() && fichas[1].join() === 'bateria,motor-biela,varilla', `P2: ${fichas[0].length} favoritas y ${fichas[1].length} recientes; el id que ya no existe no sale`);
  // La regla es la de `taller-f9.cjs`. El «≈» es el aviso de batería justa del carro de ejemplo, no una entrada: ahí se cuenta con una biela, sin avisos.
  const primerNivel = await p.page.evaluate(
    () => [...document.querySelectorAll('button, [role=button], [role=tab], input, select, textarea, a[href]')].filter((e) => e.checkVisibility({ visibilityProperty: true }) && e.getBoundingClientRect().width > 0 && !e.closest('[data-pieza], [data-mot], [data-motor], [data-ensamble], .bl-arbol, .bl-insp-sec, #bl-pestana-ensambles')).map((e) => e.dataset.prueba ?? e.dataset.accion ?? e.textContent.trim()).filter((n) => !n.startsWith('≈')),
  );
  afirmar(primerNivel.length <= TOPE.entradas, `P2: primer nivel del taller: ${primerNivel.length}, ${primerNivel.join(', ')} (tope ${TOPE.entradas})`);
  await comprobarMedidas(p, 'P2');
  await p.foto('P2');

  // — P4 y P5: los filtros —
  await p.buscar('ENGRANAJE');
  const filtros = await p.page.evaluate(() => [...document.querySelectorAll('.bl-paleta-filtro')].filter((e) => e.checkVisibility()).map((e) => e.textContent));
  afirmar(filtros.join(' · ') === 'Todo · Ejes · Chicas', `P4: filtros ${filtros.join(' · ')}`);
  await comprobarMedidas(p, 'P4');
  await p.foto('P4');
  await p.tocar('[data-filtro="chicas"]');
  afirmar((await p.ids('[data-tomar]', 'tomar')).join() === 'engranaje-chico' && (await p.leer('.bl-paleta-filtro[aria-checked="true"]')) === 'Chicas', 'P5: con Chicas, solo el Engranaje chico');
  await p.foto('P5');

  // — P6: nada —
  await p.buscar('ventana');
  afirmar(/No hay «ventana»/.test(await p.leer('[data-paleta="nada"]')), `P6: «${await p.leer('[data-paleta="nada"]')}»`);
  await comprobarMedidas(p, 'P6');
  await p.foto('P6');
  await p.tocar('[data-prueba="paleta-todas"]');
  afirmar(await p.ve('.bl-paleta [data-pieza="boceto"]'), 'P6: «Ver todas las piezas» vuelve a la lista');
  await p.buscar('<img src=x>');
  afirmar((await p.leer('[data-paleta="nada"]')).includes('«<img src=x>»') && !(await p.page.locator('.bl-paleta img').count()), 'lo escrito sale como texto, no como página');

  // — Mientras se escribe, las letras no son atajos —
  const antes = await p.grafo();
  await p.buscar('kgrtq');
  await p.tecla('Delete');
  await p.tecla('BracketRight');
  afirmar((await p.grafo()) === antes && !(await p.ve('.bl-mesa')), 'escribir no mueve, borra ni abre nada en el taller');
  await p.tocar('[data-prueba="paleta-borrar"]');
  afirmar((await p.page.inputValue('.bl-paleta .bl-paleta-campo')) === '' && !(await p.ve('[data-prueba="paleta-borrar"]')), '✕ borra y cierra');

  // — P8: solo con teclado —
  await p.tecla('ControlOrMeta+f');
  afirmar(await p.page.evaluate(() => document.activeElement?.matches('.bl-paleta .bl-paleta-campo')), 'P8: Ctrl + F lleva al campo');
  await p.escribir('riuda');
  afirmar((await p.ids('[data-tomar]', 'tomar'))[0] === 'rueda', 'con una letra de error («riuda») sale la Rueda');
  await p.tecla('ControlOrMeta+a');
  await p.escribir('batería');
  await p.tecla('ArrowRight');
  afirmar(await p.page.evaluate(() => document.activeElement?.matches('.bl-paleta-estrella:focus-visible')), 'P8: → lleva a la estrella, con el foco a la vista');
  await p.foto('P8');
  await p.tecla('Enter');
  afirmar(await p.ve('[data-favorita="bateria"]'), 'P8: Intro la marca');
  await p.tecla('ArrowLeft');
  await p.tecla('ControlOrMeta+a');
  await p.escribir('engranaje');
  await p.tecla('ArrowDown');
  afirmar((await p.leer('[role=option][aria-selected="true"] b')) === 'Engranaje de 16', '↓ marca el siguiente');
  await p.tecla('Enter');
  afirmar(/^Engranaje de 16/.test(await p.mano()), `Intro lo toma («${await p.mano()}»)`);
  await p.tecla('Escape');
  await p.tecla('ControlOrMeta+f');
  await p.escribir('rue');
  await p.tecla('Escape');
  const borrado = await p.page.evaluate(() => document.activeElement?.matches('.bl-paleta-campo') && document.activeElement.value === '');
  await p.tecla('Escape');
  afirmar(borrado && !(await p.ve('[data-prueba="paleta-borrar"]')), 'Esc borra y, otra vez, sale');

  // — El ritmo: de la letra al resultado ya puesto y medido por el navegador —
  const tiempos = await p.page.evaluate(() => {
    const campo = document.querySelector('.bl-paleta .bl-paleta-campo');
    const nav_ = campo.closest('.bl-paleta');
    campo.focus();
    const ms = [];
    for (let v = 0; v < 4; v++)
      for (const palabra of ['engranaje', 'rueda de tren', 'motor de cilindros', 'gasolina', 'riuda', 'ventana'])
        for (let i = 1; i <= palabra.length; i++) {
          campo.value = palabra.slice(0, i);
          const a = performance.now();
          campo.dispatchEvent(new Event('input', { bubbles: true }));
          void nav_.offsetHeight;
          ms.push(performance.now() - a);
        }
    campo.value = '';
    campo.dispatchEvent(new Event('input', { bubbles: true }));
    campo.blur();
    return ms.sort((x, y) => x - y);
  });
  const p90 = tiempos[Math.floor(tiempos.length * 0.9)];
  afirmar(p90 <= TOPE.letraMs, `ritmo: cada letra, p90 ${p90.toFixed(1)} ms (tope ${TOPE.letraMs}; ${tiempos.length} letras)`);
  cifras.push(`${t.id}: cada letra, mediana ${tiempos[tiempos.length >> 1].toFixed(1)} ms y p90 ${p90.toFixed(1)} ms`);

  // — P9: una chica abre la mesa con ella en la mano —
  await p.buscar('biela');
  afirmar(/Pieza chica · abre la mesa/.test(await p.leer('[data-prueba="res-motor-biela"]')), 'P9: la Biela dice que abre la mesa');
  await p.tocar('[data-prueba="res-motor-biela"]');
  await esperar(500);
  const enMesa = await p.page.evaluate(() => window.__blocky.estado().grafo.piezas.filter((x) => x.conjunto).map((x) => x.tipo));
  afirmar((await p.ve('.bl-mesa')) && (/Biela/.test(await p.mano()) || enMesa.join() === 'motor-biela'), `P9: la mesa abierta con la Biela (${(await p.mano()) || 'puesta en el centro'})`);
  await p.foto('P9');

  // — P10 y P11: en la mesa —
  const chicas = await p.ids('.bl-mesa-paleta [data-pieza]', 'pieza');
  const grupos = await p.page.evaluate(() => [...document.querySelectorAll('.bl-mesa-paleta .bl-paleta-seccion')].filter((e) => e.checkVisibility()).length);
  // F19 (BL-T19-CAJA) sumó Collarín y Brida chica: de 11 a 13.
  afirmar(chicas.length === 13 && grupos === 2 && (await p.ve('.bl-mesa-paleta .bl-paleta-campo')), `P10: el mismo campo, ${chicas.length} piezas en ${grupos} grupos`);
  await p.foto('P10');
  await p.tecla('ControlOrMeta+f');
  afirmar(await p.page.evaluate(() => !!document.activeElement?.closest('.bl-mesa-paleta')), 'P10: Ctrl + F lleva al campo de la mesa');
  await p.escribir('perno');
  afirmar((await p.ids('[data-tomar]', 'tomar')).join() === 'pasador', 'P10: «perno» da el Pasador');
  await p.buscar('rueda');
  afirmar(/«Rueda» es del vehículo/.test(await p.leer('[data-paleta="afuera"]')) && /Volver y tomar la Rueda/.test(await p.leer('[data-prueba="paleta-volver"]')), `P11: «${await p.leer('[data-paleta="afuera"]')}»`);
  await comprobarMedidas(p, 'P11');
  await p.foto('P11');
  await p.tocar('[data-prueba="paleta-volver"]');
  await esperar(400);
  afirmar(!(await p.ve('.bl-mesa')) && /^Rueda/.test(await p.mano()), `P11: de vuelta con la Rueda («${await p.mano()}»)`);
  await p.ctx.close();

  // — Doce favoritas: la siguiente no entra —
  p = await abrir({ favoritas: DOCE, recientes: [] });
  await p.buscar('helice');
  await p.tocar('[data-estrella="helice"]');
  const dice = await p.page.evaluate(() => document.body.innerText.includes('Ya hay 12: quita una primero'));
  afirmar(dice && !(await p.ve('[data-favorita="helice"]')), 'con 12 favoritas: «Ya hay 12: quita una primero»');
  await p.ctx.close();

  // — Sin almacenamiento: la favorita dura la sesión —
  p = await abrir(null);
  await p.buscar('cono');
  await p.tocar('[data-estrella="cono"]');
  await p.tocar('[data-prueba="paleta-borrar"]');
  afirmar((await p.ids('[data-grupo="favoritas"] [data-pieza]', 'pieza')).join() === 'cono', 'sin almacenamiento, la favorita dura la sesión');
  await p.ctx.close();

  const raros = [...new Set(errores)];
  afirmar(raros.length === 0, `sin errores en la consola${raros.length ? `: ${raros.join(' | ')}` : ''}`);
}

async function main() {
  fs.mkdirSync(CAPTURAS, { recursive: true });
  const { createServer } = await import('vite');
  const servidor = await createServer({ root: RAIZ, logLevel: 'error', server: { port: PUERTO, strictPort: true, host: '127.0.0.1' } });
  await servidor.listen();
  const nav = await chromium.launch();
  try {
    for (const t of TAMANOS) {
      try {
        await probar(nav, t);
      } catch (e) {
        fallas.push(`${t.id}: se cortó: ${e.message}`);
      }
    }
  } finally {
    await nav.close();
    await servidor.close();
  }
  console.log(`\nCifras:\n- ${cifras.join('\n- ')}`);
  console.log(fallas.length ? `\n${fallas.length} falla(s):\n- ${fallas.join('\n- ')}` : '\nTodo en orden.');
  process.exit(fallas.length ? 1 : 0);
}

main();
