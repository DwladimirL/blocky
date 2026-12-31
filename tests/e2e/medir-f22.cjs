// F22 (BL-T22-MEDIR, `MedirYChoques.md`): Medir (MD1–MD3) y Revisar choques (CH1–CH4) con el dedo, el ratón y el teclado, contra medidas hechas a mano; el resultado que queda viejo, el
// arreglo de una sola medida y el ritmo con unas 100 piezas.
// Tamaños: 1366 × 1024 y 1024 × 1366 (iPad Air 13") con toque; 1280 × 800 con ratón y teclado. Capturas en tests/capturas/medir-f22/ (o en CAPTURAS). OSCURO=1, en oscuro.
// Uso: node tests/e2e/medir-f22.cjs   (levanta Vite en modo dev; no corre en el CI). SOLO=laptop deja un tamaño y PUERTO=<n> cambia el puerto.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..');
const CAPTURAS = process.env.CAPTURAS ?? path.join(RAIZ, 'tests', 'capturas', 'medir-f22');
const PUERTO = Number(process.env.PUERTO ?? 4293);
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const TAMANOS = [
  { id: 'laptop-1280x800', w: 1280, h: 800, tactil: false },
  { id: 'ipad-1024x1366', w: 1024, h: 1366, tactil: true },
  { id: 'ipad-1366x1024', w: 1366, h: 1024, tactil: true },
].filter((t) => !process.env.SOLO || t.id.includes(process.env.SOLO));
/** Lo que pide el encargo para 100 piezas. */
const TOPE = { revisarMs: 2000, seguidoMs: 50 };
const fallas = [];
const cifras = [];

const PZ = (uid, tipo, posicion, mas = {}) => ({ uid, tipo, posicion, rotacion: [0, 0, 0], enGrilla: false, ...mas });
const G = (...piezas) => ({ piezas, uniones: [], controles: [], cables: [] });
/** Dos bloques de 0,5 m: el de arriba del segundo queda 300 mm más alto. */
const BLOQUES = G(PZ('a', 'bloque', [0, 0.25, 0]), PZ('b', 'bloque', [-1, 0.55, 0]));
/** Dos ejes de 20 mm a 150 mm uno de otro y, debajo, una viga cuya cara de arriba está a 175 mm del primero. */
const CHICAS = G(PZ('v', 'viga-chica', [0, 0.1, 0]), PZ('e1', 'eje-chico', [0, 0.3, 0]), PZ('e2', 'eje-chico', [0, 0.3, -0.15]));
/** Un bloque metido 100 mm en otro, y un tercero metido 50. */
const METIDOS = G(PZ('a', 'bloque', [0, 0.25, 0]), PZ('b', 'bloque', [0.4, 0.25, 0]), PZ('c', 'bloque', [-0.45, 0.25, 0]));
/** Un eje de 200 mm que entra 25 mm en un bloque: lo menos que hay que apartarlo es su grueso, 20 mm (19,9: se dibuja con lados rectos). Con 150 mm lo toca y no lo pasa. */
const LARGO = G(PZ('e', 'eje-chico', [0, 0.25, 0], { medidas: { largo: 200 } }), PZ('b', 'bloque', [0.325, 0.25, 0]));

async function probar(nav, t) {
  console.log(`\n— ${t.id} (${t.tactil ? 'toque' : 'ratón y teclado'}) —`);
  const afirmar = (cond, msg) => {
    if (!cond) fallas.push(`${t.id}: ${msg}`);
    console.log(`  ${cond ? '✓' : '✗'} ${msg}`);
  };
  const ctx = await nav.newContext({ viewport: { width: t.w, height: t.h }, hasTouch: t.tactil, isMobile: t.tactil, deviceScaleFactor: process.env.CAPTURAS ? 2 : 1, colorScheme: process.env.OSCURO ? 'dark' : 'light' });
  const page = await ctx.newPage();
  const errores = [];
  page.on('pageerror', (e) => errores.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errores.push(m.text()));
  const foto = (n) => page.screenshot({ path: path.join(CAPTURAS, `${t.id}${process.env.OSCURO ? '-oscuro' : ''}-${n}.png`) });
  const leer = (s) => page.evaluate((x) => [...document.querySelectorAll(x)].find((e) => e.checkVisibility())?.textContent.replace(/\s+/g, ' ').trim() ?? null, s);
  const dato = (s, d) => page.evaluate(([x, k]) => document.querySelector(x)?.dataset[k] ?? null, [s, d]);
  const visible = (s) => page.evaluate((x) => [...document.querySelectorAll(x)].some((e) => e.checkVisibility()), s);
  const piezas = () => page.evaluate(() => JSON.stringify(window.__blocky.estado().grafo.piezas));
  const pulsar = async (s) => {
    const l = page.locator(`${s} >> visible=true`).first();
    if (t.tactil) {
      // Sin GPU, `locator.tap` se cansa de esperar a que el botón se quede quieto: se toca en su centro, y que esté a la vista y nada lo tape se comprueba igual.
      await l.scrollIntoViewIfNeeded({ timeout: 6000 });
      const c = await l.boundingBox({ timeout: 6000 });
      const [x, y] = [c.x + c.width / 2, c.y + c.height / 2];
      if (!(await l.evaluate((e, q) => e.contains(document.elementFromPoint(q[0], q[1])), [x, y]))) throw new Error(`${s}: algo lo tapa`);
      await page.touchscreen.tap(x, y);
    } else await l.click({ timeout: 6000 });
    await esperar(150);
  };
  /** Toca un punto del vehículo, en metros. */
  const tocar = async (p) => {
    const q = await page.evaluate((x) => window.__blocky.escena.aPantalla(x), p);
    if (t.tactil) await page.touchscreen.tap(q.x, q.y);
    else await page.mouse.click(q.x, q.y);
    await esperar(200);
  };
  const tecla = async (k) => (await page.keyboard.press(k), await esperar(200));
  const medirSi = async () => {
    if ((await dato('.bl-medir', 'paso')) === null) await tecla('Shift+KeyN');
  };
  const abrir = async (g, cerca = 1.6) => {
    await page.evaluate((x) => window.__blocky.f10.abrirGrafo({ ...structuredClone(window.__blocky.estado().grafo), conjuntos: undefined, ...x }), g);
    await esperar(200);
    // La misma vista en los tres tamaños: desde adelante, a la izquierda y arriba.
    await page.evaluate(
      ([d, y]) => {
        const { camaraPersp: c, orbita: o } = window.__blocky.escena;
        o.target.set(0, y, 0);
        c.position.set(0.55 * d, y + 0.6 * d, 0.75 * d);
        o.update();
      },
      [cerca, g.piezas[0].posicion[1]],
    );
    await esperar(300);
  };
  const lista = async () => {
    await page.waitForFunction(() => document.querySelector('.bl-choques')?.dataset.estado === 'lista', null, { timeout: 60000 });
    // El arreglo se busca después de dar la lista.
    await esperar(400);
  };

  await page.goto(`http://127.0.0.1:${PUERTO}/`);
  await page.waitForFunction(() => !!window.__blocky?.f10, null, { timeout: 60000 });
  await page.waitForFunction(() => window.__blocky.todoCargado(), null, { timeout: 90000 });
  await page.evaluate(() => localStorage.clear());
  for (const s of ['[data-prueba="pp-omitir"]', '.bl-pp [aria-label^="Cerrar"]']) if (await visible(s)) await pulsar(s);

  // — Medir —
  await abrir(BLOQUES, 3);
  if (t.id === 'ipad-1024x1366') {
    // En vertical, el árbol abierto tapa la escena: la barra no va encima de él, y se sigue con «Piezas».
    await tecla('Shift+KeyN');
    const tapa = await page.evaluate(() => document.querySelector('.bl-izq-arbol').getBoundingClientRect().right - document.querySelector('.bl-medir').getBoundingClientRect().left);
    afirmar(tapa <= 0, `la barra no tapa el árbol (${Math.round(-tapa)} px libres)`);
    await foto('md1-con-arbol');
    await tecla('Escape');
    await tecla('Digit9');
  }
  const antes = await piezas();
  await tecla('Shift+KeyN');
  afirmar((await dato('.bl-medir', 'paso')) === '1' && (await leer('.bl-medir__ficha')) === '1Toca una cara o un eje', 'MD1: pide la primera cosa');
  await foto('md1-vacio');
  await tocar([0.05, 0.5, 0.05]);
  afirmar((await dato('.bl-medir', 'paso')) === '2' && (await leer('.bl-medir__nombre')) === 'Cara de arriba del Bloque 1', `una cara: ${await leer('.bl-medir__nombre')}`);
  afirmar((await leer('.bl-medir__grande')) === '2.500 cm²', `su área: ${await leer('.bl-medir__grande')}`);
  await tocar([-0.95, 0.8, 0.05]);
  afirmar((await dato('.bl-medir', 'paso')) === 'lista' && (await leer('.bl-medir__grande')) === '300 mm · 0°' && (await leer('.bl-medir__detalle')).startsWith('De cara a cara. Ancho 0, alto 300, fondo 0 mm.'), `MD3 de cara a cara: ${await leer('.bl-medir__grande')} ${await leer('.bl-medir__detalle')}`);
  afirmar((await leer('.bl-medida')) === '300 mm' && (await visible('.bl-medida-rayas line.raya')), 'la raya y su etiqueta, en la escena');
  await foto('md3-caras');
  await tocar([0.05, 0.5, 0.05]);
  afirmar((await dato('.bl-medir', 'paso')) === '2', 'el tercer toque empieza de nuevo');
  await tocar([0.05, 0.25, 0.25]);
  afirmar(/ · 90°$/.test(await leer('.bl-medir__grande')) && (await leer('.bl-medir__detalle')).startsWith('En línea recta, entre los dos toques.'), `dos caras a escuadra: ${await leer('.bl-medir__grande')}`);
  await pulsar('[data-prueba="medir-otra"]');
  afirmar((await dato('.bl-medir', 'paso')) === '1', '«Medir otra» vuelve a empezar');
  // Arrastrar sigue girando la cámara, y no elige nada.
  const camara = () => page.evaluate(() => window.__blocky.escena.camaraPersp.position.toArray());
  const c0 = await camara();
  if (!t.tactil) {
    const q = await page.evaluate(() => window.__blocky.escena.aPantalla([0, 0.5, 0]));
    await page.mouse.move(q.x, q.y);
    await page.mouse.down();
    await page.mouse.move(q.x + 90, q.y + 10, { steps: 6 });
    await page.mouse.up();
    await esperar(300);
    const c1 = await camara();
    afirmar(Math.hypot(...c0.map((x, i) => x - c1[i])) > 0.1 && (await dato('.bl-medir', 'paso')) === '1', 'arrastrar gira la cámara y no mide');
  }
  await pulsar('[data-prueba="medir-listo"]');
  afirmar(!(await visible('.bl-medir')) && (await piezas()) === antes, '«Listo» cierra y el vehículo queda igual');

  await abrir(CHICAS, 0.75);
  await medirSi();
  await tocar([0.02, 0.309, 0.002]);
  afirmar((await leer('.bl-medir__grande')) === 'Ø 20 mm' && (await leer('.bl-medida')) === 'Ø 20 mm' && (await leer('.bl-medir__detalle')).includes('Largo 100 mm'), `MD2 un eje: ${await leer('.bl-medir__grande')} ${await leer('.bl-medir__detalle')}`);
  await foto('md2-eje');
  await tocar([0.02, 0.309, -0.148]);
  afirmar((await leer('.bl-medir__grande')) === '150 mm · 0°' && (await leer('.bl-medir__detalle')).startsWith('De eje a eje. Ancho 0, alto 0, fondo 150 mm.'), `de eje a eje: ${await leer('.bl-medir__grande')} ${await leer('.bl-medir__detalle')}`);
  await foto('md3-ejes');
  await tocar([0.02, 0.309, 0.002]);
  await tocar([0.055, 0.125, 0.0]);
  afirmar((await leer('.bl-medir__grande')) === '175 mm · 0°' && (await leer('.bl-medir__detalle')).startsWith('Del eje a la cara.'), `del eje a la cara: ${await leer('.bl-medir__grande')} ${await leer('.bl-medir__detalle')}`);
  await tocar([0.025, 0.1, 0.0125]);
  afirmar((await leer('.bl-medir__grande')) === 'Ø 20 mm' && /^Agujero \d de la Viga chica$/.test(await leer('.bl-medir__nombre')), `un agujero: ${await leer('.bl-medir__nombre')}`);

  // Con el teclado, sin tocar la escena.
  await pulsar('[data-prueba="medir-otra"]');
  await tecla('Tab');
  const primera = await leer('.bl-medir__tecla');
  afirmar(/^Intro elige: .+\. Tab pasa a la siguiente\.$/.test(primera ?? ''), `Tab propone la más cercana: ${primera}`);
  await foto('teclado');
  await tecla('Tab');
  afirmar((await leer('.bl-medir__tecla')) !== primera, 'Tab otra vez pasa a la siguiente');
  await tecla('Shift+Tab');
  afirmar((await leer('.bl-medir__tecla')) === primera, 'Mayús + Tab vuelve');
  await tecla('Enter');
  await tecla('Tab');
  await tecla('Tab');
  await tecla('Enter');
  afirmar((await dato('.bl-medir', 'paso')) === 'lista', 'Intro elige: una medida entera con el teclado');
  await tecla('Escape');
  afirmar(!(await visible('.bl-medir')), 'Esc cierra');

  // — Revisar choques —
  await abrir(METIDOS, 2);
  await tecla('Shift+KeyC');
  await lista();
  afirmar((await dato('.bl-choques', 'n')) === '2' && (await leer('.bl-choques__titulo')) === '2 choques', 'CH2: dos choques');
  const filas = await page.evaluate(() => [...document.querySelectorAll('.bl-choque')].map((f) => f.textContent));
  afirmar(filas[0] === 'Bloque 1 se mete 100 mm en Bloque 2.' && filas[1] === 'Bloque 1 se mete 50 mm en Bloque 3.', `el que más se mete, primero: ${filas.join(' ')}`);
  afirmar((await leer('.bl-medida')) === '✕ 100 mm' && !(await visible('[data-prueba="choques-arreglar"]')), 'la ✕ con su medida, y sin arreglo inventado');
  await pulsar('.bl-choque[data-i="1"]');
  afirmar((await leer('.bl-medida')) === '✕ 50 mm', 'tocar otro choque lo señala');
  await foto('ch2-varios');
  await pulsar('[data-prueba="choques-listo"]');

  await abrir(LARGO, 0.9);
  await tecla('Shift+KeyC');
  await lista();
  afirmar((await dato('.bl-choques', 'n')) === '1' && (await leer('.bl-choque')) === 'Eje chico se mete 19,9 mm en Bloque.', `CH1: ${await leer('.bl-choque')}`);
  afirmar((await leer('[data-prueba="choques-arreglar"]')) === 'Dejar el largo del Eje chico en 150 mm', `el arreglo, con su número: ${await leer('[data-prueba="choques-arreglar"]')}`);
  await foto('ch1-uno');
  const lejos = await camara();
  await pulsar('[data-prueba="choques-ver"]');
  await esperar(500);
  const deCerca = await camara();
  afirmar(Math.hypot(...lejos.map((x, i) => x - deCerca[i])) > 0.05, '«Verlo de cerca» lleva la cámara');
  await foto('ch1-de-cerca');
  await pulsar('[data-prueba="choques-arreglar"]');
  await lista();
  const largo = () => page.evaluate(() => window.__blocky.estado().grafo.piezas.find((p) => p.uid === 'e').medidas?.largo ?? 100);
  afirmar((await dato('.bl-choques', 'n')) === '0' && (await leer('.bl-choques__titulo')) === 'Nada choca' && (await largo()) === 150, 'CH3: arreglado, «Nada choca»');
  await foto('ch3-nada');
  await tecla('Control+KeyZ');
  afirmar((await largo()) === 200 && (await dato('.bl-choques', 'estado')) === 'vieja' && (await visible('[data-prueba="choques-otra"]')), 'un solo Deshacer lo devuelve, y el resultado queda marcado como viejo');
  await foto('viejo');
  await pulsar('[data-prueba="choques-otra"]');
  await lista();
  afirmar((await dato('.bl-choques', 'n')) === '1', '«Revisar otra vez» lo encuentra de nuevo');
  await tecla('Escape');
  afirmar(!(await visible('.bl-choques')), 'Esc cierra');

  // Los de fábrica con su vuelta entera.
  for (const [id, n, dice] of [['kit-motor', 0, /^Lo más justo: .+ mm entre .+, a \d+°\. Revisado armado y dando la vuelta completa/], ['primer-reloj', 4, /vuelta completa/]]) {
    const g = await page.evaluate(async (x) => {
      const def = (await import('/src/catalogo/index.ts')).cargarCatalogo((await import('/src/catalogo/index.ts')).CATALOGO_F13).obtener;
      const kit = (await import('/src/primeros-pasos/kits.ts')).KITS_DE_FABRICA.find((k) => k.id === x);
      return kit ? kit.crear() : (await import('/src/arranque/ejemplos.ts')).ejemplosDelTaller(def)[x]();
    }, id);
    await abrir(g, id === 'kit-motor' ? 1 : 5);
    await tecla('Shift+KeyC');
    await lista();
    afirmar(Number(await dato('.bl-choques', 'n')) === n && dice.test(await leer('.bl-choques__nota')), `${id}: ${n} choques. ${await leer('.bl-choques__nota')}`);
    await foto(`fabrica-${id}`);
    await tecla('Escape');
  }

  // CH4 y el ritmo: cinco relojes, 105 piezas que giran.
  const muchas = await page.evaluate(async () => {
    const { cargarCatalogo, CATALOGO_F13 } = await import('/src/catalogo/index.ts');
    const g = (await import('/src/arranque/ejemplos.ts')).ejemplosDelTaller(cargarCatalogo(CATALOGO_F13).obtener)['primer-reloj']();
    const r = { ...g, piezas: [], uniones: [] };
    for (let i = 0; i < 5; i++) {
      const corre = (p) => [p[0] + 6 * i, p[1], p[2]];
      r.piezas.push(...g.piezas.map((p) => ({ ...p, uid: `${p.uid}-${i}`, posicion: corre(p.posicion) })));
      r.uniones.push(...g.uniones.map((u) => ({ ...u, uid: `${u.uid}-${i}`, ...(u.ancla ? { ancla: corre(u.ancla) } : {}), a: { ...u.a, pieza: `${u.a.pieza}-${i}` }, b: { ...u.b, pieza: `${u.b.pieza}-${i}` } })));
    }
    return r;
  });
  await abrir(muchas, 6);
  await tecla('Shift+KeyC');
  afirmar((await dato('.bl-choques', 'estado')) === 'revisando' && (await leer('.bl-choques__titulo')) === 'Revisando…', 'CH4: «Revisando…» con su avance');
  await foto('ch4-revisando');
  if ((await dato('.bl-choques', 'estado')) === 'revisando') {
    await pulsar('[data-prueba="choques-cancelar"]');
    afirmar(!(await visible('.bl-choques')), '«Cancelar» la corta');
  }
  const ritmo = await page.evaluate(
    () =>
      new Promise((listo) => {
        // Lo que tarda cada cuadro de la revisión, sin el dibujo por programa de esta máquina.
        const pedir = window.requestAnimationFrame;
        const seguidos = [];
        window.requestAnimationFrame = (f) =>
          pedir((x) => {
            const t = performance.now();
            f(x);
            const d = performance.now() - t;
            if (f.name === 'cuadro') seguidos.push(d);
          });
        const t0 = performance.now();
        const mira = setInterval(() => {
          if (document.querySelector('.bl-choques')?.dataset.estado !== 'lista') return;
          clearInterval(mira);
          window.requestAnimationFrame = pedir;
          listo({ ms: performance.now() - t0, peor: Math.max(...seguidos), cuadros: seguidos.length, trabajo: seguidos.reduce((a, b) => a + b, 0) });
        }, 10);
        window.__blocky.entrada.pulsarUnaVez('choques', 'teclado');
      }),
  );
  cifras.push(`${t.id}: 105 piezas en ${Math.round(ritmo.ms)} ms (${Math.round(ritmo.trabajo)} de cuentas); lo más seguido, ${ritmo.peor.toFixed(1)} ms`);
  afirmar(ritmo.trabajo <= TOPE.revisarMs && ritmo.peor <= TOPE.seguidoMs, `105 piezas: ${Math.round(ritmo.trabajo)} ms de cuentas en trozos de ${ritmo.peor.toFixed(1)} ms como mucho`);
  // Con el dedo, todo lo de la barra mide 44 px o más.
  const chicos = await page.evaluate(() => [...document.querySelectorAll('.bl-choques button')].filter((b) => b.checkVisibility()).map((b) => b.getBoundingClientRect()).filter((r) => r.width < 44 || r.height < 44).length);
  afirmar(chicos === 0, 'cada botón mide 44 px o más');
  await tecla('Escape');

  // La sección «Pieza» suma dónde está el centro de masa.
  await abrir(BLOQUES, 3);
  await tocar([-0.95, 0.8, 0.05]);
  if (t.id.startsWith('laptop')) afirmar((await leer('[data-nombre="Centro de masa"] .bl-cifra__numero')) === '100 cm a la derecha · 30 cm arriba', `centro de masa en «Pieza»: ${await leer('[data-nombre="Centro de masa"] .bl-cifra__numero')}`);
  afirmar(errores.length === 0, `sin errores de consola${errores.length ? `: ${errores.slice(0, 3).join(' | ')}` : ''}`);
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
  console.log(`\n${cifras.map((c) => `· ${c}`).join('\n')}`);
  console.log(fallas.length ? `\n${fallas.length} fallas:\n${fallas.map((f) => `- ${f}`).join('\n')}` : '\nTodo pasa.');
  process.exit(fallas.length ? 1 : 0);
})();
