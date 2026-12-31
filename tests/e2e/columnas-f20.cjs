// F20 (BL-T20-COLUMNAS, `ArbolPiezas.md` e `Inspector.md`): las dos columnas del taller. Recorre R1–R9 (el árbol) e I1–I9 (el panel por contexto) y comprueba que una pieza tapada se elige
// desde la lista sin girar la cámara, que el teclado llega a todo, que lo que se toca mide 44 px y que el primer nivel sigue en 12.
// Tamaños: 1024 × 1366 y 1366 × 1024 (iPad Air 13") con el dedo; 1280 × 800 con ratón. Capturas en tests/capturas/columnas-f20/ (o en CAPTURAS).
// Uso: node tests/e2e/columnas-f20.cjs   (levanta Vite en modo dev; no corre en el CI). SOLO=laptop deja un tamaño y PUERTO=<n> permite correr los tres a la vez.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..');
const CAPTURAS = process.env.CAPTURAS ?? path.join(RAIZ, 'tests', 'capturas', 'columnas-f20');
const PUERTO = Number(process.env.PUERTO ?? 4320);
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const TAMANOS = [
  { id: 'laptop-1280x800', w: 1280, h: 800, tactil: false },
  { id: 'ipad-1024x1366', w: 1024, h: 1366, tactil: true },
  { id: 'ipad-1366x1024', w: 1366, h: 1024, tactil: true },
].filter((t) => !process.env.SOLO || t.id.includes(process.env.SOLO));
const fallas = [];

async function probar(nav, t) {
  console.log(`\n— ${t.id} (${t.tactil ? 'dedo' : 'ratón y teclado'}) —`);
  const afirmar = (cond, msg) => {
    if (!cond) fallas.push(`${t.id}: ${msg}`);
    console.log(`  ${cond ? '✓' : '✗'} ${msg}`);
  };
  const errores = [];
  const ctx = await nav.newContext({ viewport: { width: t.w, height: t.h }, hasTouch: t.tactil, isMobile: t.tactil, deviceScaleFactor: process.env.CAPTURAS ? 2 : 1 });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errores.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errores.push(m.text()));
  // Mientras `ctx.ver` no lo llene su nodo (BL-T20-VER), uno de prueba: guarda los modos y avisa, sin tocar la escena.
  await page.route('**/src/arranque/ver.ts*', async (ruta) => {
    const real = await (await ruta.fetch()).text();
    if (!/registrarVer\(_ctx\)\s*\{\s*\}/.test(real)) return ruta.continue();
    await ruta.fulfill({
      contentType: 'text/javascript',
      body: `export function registrarVer(ctx) {
        const oyen = new Set(); let vista = { todo: 'normal', bordes: true, modos: new Map(), corte: null };
        const poner = (modos) => { vista = { ...vista, modos }; for (const f of oyen) f(vista); };
        window.__verDePrueba = ctx.ver = { get vista() { return vista; }, soloEsto() {}, mostrarTodo: () => poner(new Map()), fijarCorte() {}, alCambiar: (f) => (oyen.add(f), () => oyen.delete(f)),
          fijarModo: (uids, modo) => { const m = new Map(vista.modos); for (const u of uids) m.set(u, modo); poner(m); } };
      }`,
    });
  });
  const abrir = async (q) => {
    await page.goto(`http://127.0.0.1:${PUERTO}/${q}`);
    await page.waitForFunction(() => !!window.__blocky?.f10, null, { timeout: 90000 });
    await esperar(600);
  };
  const vertical = t.w < t.h;
  const el = (s) => page.locator(`${s} >> visible=true`).first();
  const ve = (s) => el(s).isVisible();
  const leer = async (s) => ((await ve(s)) ? (await el(s).innerText()).replace(/\s+/g, ' ').trim() : '');
  const tocar = async (s) => {
    if (t.tactil) await el(s).tap({ timeout: 6000 });
    else await el(s).click({ timeout: 6000 });
    await esperar(200);
  };
  const tecla = async (k) => (await page.keyboard.press(k), await esperar(150));
  const foto = (n) => page.screenshot({ path: path.join(CAPTURAS, `${t.id}-${n}.png`) });
  /** Las filas a la vista: nombre, nivel, si está elegida y cómo se ve. */
  const filas = () => page.evaluate(() => [...document.querySelectorAll('.bl-arbol-fila')].map((f) => ({ n: f.querySelector('.bl-arbol-nombre').textContent, nivel: Number(f.ariaLevel ?? f.getAttribute('aria-level')), todo: f.getAttribute('aria-selected') === 'true', parte: 'parte' in f.dataset, modo: f.dataset.modo ?? '' })));
  const fila = (n) => `.bl-arbol-fila:has(.bl-arbol-nombre:text-is("${n}"))`;
  /** Dónde cae una pieza en la pantalla: si no cambia, la cámara no se movió. */
  const donde = (uid) => page.evaluate((u) => window.__blocky.enPantalla(u), uid);
  const elegidaEnEscena = () => page.evaluate(() => JSON.stringify(window.__blocky.estado().seleccion.seleccion));
  const elegidas = () => page.evaluate(() => window.__blocky.estado().grafo && [...document.querySelectorAll('.bl-ctx-nom, .bl-insp-nombre')].filter((e) => e.checkVisibility()).map((e) => e.innerText.replace(/\s+/g, ' ')).join());
  const abiertoPanel = () => page.evaluate(() => !document.querySelector('.bl-insp').classList.contains('bl-stats--plegado'));
  const PANEL = '[data-prueba="panel-stats"]';
  /** En el iPad vertical no caben los dos: el árbol y el panel se turnan. */
  const verPanel = async () => (await abiertoPanel()) || tocar(`${PANEL} .bl-stats__titulo`);
  const verArbol = async () => (await ve('.bl-izq-arbol')) || tocar('[data-izq="arbol"]');
  const apretado = () =>
    page.evaluate(() =>
      [...document.querySelectorAll('.bl-izq-arbol button, .bl-izq-arbol input, .bl-arbol-fila, .bl-insp button, .bl-insp-cifra')]
        .filter((e) => e.checkVisibility() && !e.closest('.bl-diag, .bl-aviso'))
        // El «?» y el nombre son atajos de una zona mayor: la fila entera, y el nombre con su margen de toque.
        .filter((e) => !e.matches('.bl-cifra__info, .bl-insp-nombre > button'))
        .map((e) => ({ e, b: e.getBoundingClientRect() }))
        .filter(({ b }) => b.width < 43.5 || b.height < 43.5)
        .map(({ e, b }) => `${e.dataset.prueba ?? e.className} ${Math.round(b.width)}×${Math.round(b.height)}`),
    );

  // — R8 e I6: el taller vacío abre en Piezas —
  await abrir('');
  afirmar(!(await ve('.bl-izq-arbol')) && (await ve('.bl-paleta [data-pieza="bloque"]')), 'sin piezas abre en «Piezas»');
  await verPanel();
  afirmar(/Sin piezas todavía/.test(await leer(PANEL)), 'I6: «Sin piezas todavía»');
  await foto('I6');
  await verArbol();
  afirmar((await leer('[data-prueba="arbol-nada"]')).startsWith('Aún no hay piezas.'), `R8: «${await leer('[data-prueba="arbol-nada"]')}»`);
  await foto('R8');

  // — R1: un vehículo armado abre en Árbol, el primer nivel sigue en 12 —
  await abrir('?ejemplo=carro');
  afirmar((await filas()).map((f) => f.n).join(' · ') === 'Carro de ejemplo · Bloques · Ruedas · Motor eléctrico · Batería · Relaciones', `R1: ${(await filas()).map((f) => f.n).join(' · ')}`);
  const primero = await page.evaluate(() =>
    [...document.querySelectorAll('button, [role=button], [role=tab], input, select, textarea, a[href]')]
      // Lo de dentro de una lista (piezas, filas del árbol, cifras y secciones del panel) es contenido; el «≈» es el aviso de este carro.
      .filter((e) => e.checkVisibility({ visibilityProperty: true }) && e.getBoundingClientRect().width > 0 && !e.closest('[data-pieza], .bl-arbol, .bl-insp-sec, .bl-diag'))
      .map((e) => e.dataset.prueba ?? e.dataset.accion ?? e.textContent.trim())
      .filter((n) => !n.startsWith('≈')),
  );
  afirmar(primero.length <= 12, `primer nivel: ${primero.length} (${primero.join(', ')})`);
  if (vertical) {
    // — R9 —
    const ancho = await page.evaluate(() => document.querySelector('.bl-izq-arbol').getBoundingClientRect().width);
    afirmar(ancho === 288 && !(await abiertoPanel()), `R9: el árbol mide ${ancho} px y el panel queda en su cabecera`);
    await tocar(`${PANEL} .bl-stats__titulo`);
    afirmar((await abiertoPanel()) && !(await ve('.bl-izq-arbol')), 'R9: abrir el panel cierra el árbol');
    await foto('I1');
    await verArbol();
  }
  await foto('R1');

  // — R2 e I4: elegir varias iguales —
  await tocar(fila('Ruedas'));
  let f = await filas();
  afirmar(f.find((x) => x.n === 'Ruedas').todo && f[0].parte && !f[0].todo && f.filter((x) => x.todo).length === 1, 'R2: la fila en amarillo y la marca en la raíz');
  afirmar(/^4 piezas|Rueda/.test(await elegidas()), `R2: la escena tiene las cuatro («${await elegidas()}»)`);
  const tapa = await page.evaluate(() => {
    const [b, a] = ['.bl-ctx-caja', '.bl-izq-arbol'].map((s) => document.querySelector(s).getBoundingClientRect());
    return [Math.round(a.right), Math.round(b.left), Math.round(b.right)];
  });
  afirmar(tapa[1] >= tapa[0] && tapa[2] <= t.w, `la barra de lo elegido no queda debajo del árbol (el árbol acaba en ${tapa[0]} px y la barra va de ${tapa[1]} a ${tapa[2]})`);
  await foto('R2');
  await verPanel();
  afirmar(/^Ruedas En Carro de ejemplo · 4 piezas/.test(await leer('.bl-insp-quien')) && /Masa.*kg.*Tamaño.*cm/.test(await leer('[data-sec="pieza"]')), `I4: «${await leer('.bl-insp-quien')}», ${await leer('[data-sec="pieza"]')}`);
  await foto('I4');
  await verArbol();
  await tocar(fila('Carro de ejemplo'));
  await verPanel();
  afirmar(/Varios/.test(await leer('[data-sec="pieza"]')), 'I4: con materiales distintos dice «Varios»');
  await tocar('[data-prueba="panel-soltar"]');
  afirmar(!(await ve('[data-prueba="panel-soltar"]')) && /nada elegido/.test(await leer('.bl-insp-donde')), '✕ suelta lo elegido y el panel vuelve al vehículo');

  // — I1, I2 e I5: las cifras del vehículo —
  const secciones = () => page.evaluate(() => [...document.querySelectorAll('.bl-stats__cuerpo .bl-insp-sec__cab')].map((c) => `${c.querySelector('span').textContent} ${c.getAttribute('aria-expanded')}`));
  afirmar((await secciones()).join() === 'Lo principal true,Más cifras false,No aplican todavía false,En el agua false', `I1: ${(await secciones()).join(', ')}`);
  if (!vertical) await foto('I1');
  await tocar(`${PANEL} [data-nombre="Masa"]`);
  afirmar((await ve(`${PANEL} [data-nombre="Masa"] .bl-cifra__mueve`)) && (await page.getAttribute(`${PANEL} [data-nombre="Masa"] [data-info]`, 'aria-expanded')) === 'true', 'I2: tocar la fila dice qué la sube y qué la baja');
  await tocar(`${PANEL} [data-nombre="Potencia"]`);
  afirmar(!(await ve(`${PANEL} [data-nombre="Masa"] .bl-cifra__mueve`)) && (await ve(`${PANEL} [data-nombre="Potencia"] .bl-cifra__mueve`)), 'I2: una explicación a la vez');
  await foto('I2');
  await tocar('[data-prueba="seccion-no-aplican"]');
  const motivos = await page.evaluate(() => [...document.querySelectorAll('[data-sec="no-aplican"] .bl-insp-cifra')].every((c) => c.querySelector('.bl-cifra__motivo')?.textContent.trim()));
  afirmar(motivos, 'las que no aplican dicen por qué');
  let mal = await apretado();
  afirmar(!mal.length, `todo mide 44 px o más${mal.length ? ` (${mal.join(', ')})` : ''}`);
  await tocar(`${PANEL} .bl-stats__titulo`);
  afirmar(!(await ve('.bl-stats__cuerpo')) && (await ve('.bl-insp-quien')), 'I5: plegado, solo la cabecera');
  await foto('I5');
  await tocar(`${PANEL} .bl-stats__titulo`);
  afirmar(await ve('[data-sec="no-aplican"] .bl-insp-cifra'), 'la sección que se abrió sigue abierta');

  await verArbol();
  await tocar(`${fila('Bloques')} [data-abre]`);
  f = await filas();
  afirmar(f.filter((x) => /^Bloque \d/.test(x.n)).length === 6, 'la flecha abre los seis bloques');
  await tocar(`${fila('Bloques')} [data-abre]`);

  // — I3 e I9: una pieza y su nombre —
  await tocar(fila('Batería'));
  await verPanel();
  afirmar(/^Batería En Carro de ejemplo$/.test(await leer('.bl-insp-quien')), `I3: «${await leer('.bl-insp-quien')}»`);
  await foto('I3');
  const renombrar = async (texto) => {
    await tocar('.bl-insp-nombre > button');
    const campo = page.locator('[data-prueba="panel-renombrar"]');
    const marcado = await campo.evaluate((c) => c.selectionEnd - c.selectionStart === c.value.length);
    await campo.fill(texto);
    return marcado;
  };
  afirmar(await renombrar('<b>Pila</b>'), 'I9: el campo abre con todo el nombre marcado');
  await tecla('Enter');
  afirmar((await leer('.bl-insp-nombre')) === '<b>Pila</b>' && !(await page.locator('.bl-insp-nombre b, .bl-arbol b').count()), 'I9: Intro guarda, y el nombre sale como texto');
  await verArbol();
  await tocar(fila('Motor eléctrico'));
  await verPanel();
  await renombrar('<b>Pila</b>');
  await tecla('Enter');
  afirmar((await leer('.bl-insp-motivo')).length > 5 && (await ve('[data-prueba="panel-renombrar"]')), `I9: repetido no se guarda: «${await leer('.bl-insp-motivo')}»`);
  await foto('I9');
  await tecla('Escape');
  afirmar((await leer('.bl-insp-nombre')) === 'Motor eléctrico', 'I9: Esc deja el de antes, y la pieza sigue elegida');
  if (!t.tactil) {
    await tecla('F2');
    afirmar(await ve('[data-prueba="panel-renombrar"]'), 'F2 abre el campo');
    await tecla('Escape');
  }

  // — R6 y R7: buscar —
  await verArbol();
  await tocar('[data-prueba="arbol-buscar"]');
  await page.keyboard.type('ELECTRI');
  await esperar(150);
  afirmar((await filas()).map((x) => x.n).join(' › ') === 'Carro de ejemplo › Motor eléctrico', `R6: «ELECTRI» da ${(await filas()).map((x) => x.n).join(' › ')}`);
  await foto('R6');
  await page.locator('[data-prueba="arbol-buscar"]').fill('ventana<i>');
  await esperar(150);
  afirmar((await leer('[data-prueba="arbol-nada"]')).includes('Ninguna pieza se llama «ventana<i>»'), `R7: «${await leer('[data-prueba="arbol-nada"]')}»`);
  await foto('R7');
  await tecla('Escape');
  afirmar((await filas()).length > 5, 'Esc borra lo buscado');

  // — R3, R4 y R5: el ojo —
  await tocar(`${fila('Ruedas')} [data-ojo]`);
  afirmar((await filas()).find((x) => x.n === 'Ruedas').modo === 'oculta', 'R3: el ojo oculta las cuatro');
  afirmar((await filas())[0].modo === 'mezcla', 'R5: la raíz queda en «Mezcla»');
  await foto('R3');
  // La tecla 7 (`verModo`) pasa lo elegido de maciza a transparente.
  if (!(await filas()).find((x) => x.n === 'Motor eléctrico').todo) await tocar(fila('Motor eléctrico'));
  await page.evaluate(() => document.activeElement?.blur());
  await tecla('7');
  await esperar(150);
  afirmar((await filas()).find((x) => x.n === 'Motor eléctrico').modo === 'transparente' && /Transparente/.test(await page.getAttribute(fila('Motor eléctrico'), 'aria-label')), 'R4: lo transparente lleva su ícono y lo dice');
  await tocar(`${fila('Ruedas')} [data-ojo]`);
  afirmar((await filas()).find((x) => x.n === 'Ruedas').modo === 'normal', 'R3: y las vuelve a mostrar');

  // — Solo con teclado —
  await page.evaluate(() => document.querySelector('.bl-arbol').focus());
  await tecla('Home');
  await tecla('End');
  await tecla('ArrowUp');
  await tecla('Enter');
  const elegida = (await filas()).find((x) => x.todo)?.n;
  afirmar(elegida === '<b>Pila</b>', `↑ ↓ e Intro eligen («${elegida}»)`);
  mal = await apretado();
  afirmar(!mal.length, `el árbol: todo mide 44 px o más${mal.length ? ` (${mal.join(', ')})` : ''}`);

  // — Una pieza encerrada entre seis bloques: en la escena se toca otra; en la lista, ella, sin girar la cámara —
  await page.evaluate(() => {
    const g = structuredClone(window.__blocky.estado().grafo);
    const bloque = g.piezas.find((p) => p.tipo === 'bloque');
    const en = (uid, tipo, posicion, mas) => ({ ...bloque, uid, tipo, posicion, ...mas });
    const lados = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
    g.piezas = [en('dentro', 'bloque', [0, 1, 0], { nombre: 'Corazón' }), ...lados.map(([x, y, z], i) => en(`t${i}`, 'bloque', [x / 2, 1 + y / 2, z / 2]))];
    g.uniones = [];
    window.__blocky.f10.abrirGrafo(g);
  });
  await esperar(500);
  await verArbol();
  const sitio = await donde('dentro');
  if (t.tactil) await page.touchscreen.tap(sitio.x, sitio.y);
  else await page.mouse.click(sitio.x, sitio.y);
  await esperar(300);
  afirmar(/"t\d"/.test(await elegidaEnEscena()), `tocarla en la escena elige la de delante (${await elegidaEnEscena()})`);
  const buscar = page.locator('[data-prueba="arbol-buscar"]');
  await buscar.fill('corazon');
  await esperar(150);
  const antes = await donde('dentro');
  await tocar(fila('Corazón'));
  afirmar(/"dentro"/.test(await elegidaEnEscena()) && JSON.stringify(await donde('dentro')) === JSON.stringify(antes), 'la tapada se elige desde la lista y la cámara no se mueve');
  await foto('tapada');
  await tocar(fila('Corazón'));
  afirmar(!(await filas()).some((x) => x.todo), 'tocarla otra vez la suelta');
  await buscar.fill('');

  // — I7 e I8: el cálculo falla y un plano que se está leyendo —
  await verPanel();
  await page.evaluate(async () => {
    const { Inspector } = await import('/src/ui/inspector/panel.ts');
    const viejo = Inspector.prototype.htmlHoja;
    Inspector.prototype.htmlHoja = function () {
      return this.htmlFallo('una cifra no se pudo sacar');
    };
    window.__arreglar = () => (Inspector.prototype.htmlHoja = viejo);
  });
  await page.evaluate(() => window.__blocky.f10 && document.querySelector('[data-accion="deshacer"]').click());
  await esperar(400);
  afirmar(/No se pudieron calcular las cifras\./.test(await leer('[data-prueba="panel-fallo"]')), 'I7: dice que no se pudieron calcular');
  await foto('I7');
  await page.evaluate(() => window.__arreglar());
  await tocar('[data-prueba="panel-fallo"] [data-reintentar]');
  afirmar(await ve('[data-sec="principal"]'), 'I7: «Reintentar» trae las cifras');
  await page.evaluate(() => document.querySelector('.bl-insp').setAttribute('aria-busy', 'true'));
  afirmar(/Calculando las cifras/.test(await leer('[data-prueba="panel-carga"]')) && !(await ve('.bl-stats__cuerpo')), 'I8: las filas grises mientras se lee un plano');
  await foto('I8');
  afirmar(errores.length === 0, `sin errores de consola${errores.length ? `: ${errores.slice(0, 3).join(' | ')}` : ''}`);
  await ctx.close();
}

(async () => {
  fs.mkdirSync(CAPTURAS, { recursive: true });
  const { createServer } = await import('vite');
  const vite = await createServer({ root: RAIZ, server: { port: PUERTO, strictPort: true }, logLevel: 'error' });
  await vite.listen();
  const nav = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  try {
    for (const t of TAMANOS) await probar(nav, t).catch((e) => fallas.push(`${t.id}: se cortó: ${e.message}`));
  } finally {
    await nav.close();
    await vite.close();
  }
  console.log(fallas.length ? `\n${fallas.length} fallas:\n  ${fallas.join('\n  ')}` : '\nTodo en orden');
  process.exit(fallas.length ? 1 : 0);
})();
