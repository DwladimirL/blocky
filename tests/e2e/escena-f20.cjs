// BL-T20-ESCENA: la escena repartida en archivos dibuja lo mismo, tiene búfer de plantilla y mueve piezas de paso sin tocar el vehículo (D-190, D-191, D-195).
//   1) `--guardar <carpeta>` saca el lienzo de cada estado; `--comparar <carpeta>` exige que cada uno sea idéntico, píxel a píxel. Con `--dist <carpeta>` se
//      mide otro build: así se compara la rama con `develop`. El reloj de la página es fijo (un cuadro cada 1/60 s, a mano), para que dos corridas den lo mismo.
//   2) Sin `--guardar`: búfer de plantilla, poses del taller (mover, soltar, un solo dueño, editar y probar las cierran) y ningún error de consola.
// Uso: npx vite build && node tests/e2e/escena-f20.cjs [--dist dist] [--guardar carpeta | --comparar carpeta]
const { chromium } = require('playwright');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..');
const opcion = (n) => (process.argv.includes(n) ? process.argv[process.argv.indexOf(n) + 1] : null);
const DIST = path.resolve(opcion('--dist') ?? path.join(RAIZ, 'dist'));
const [GUARDAR, COMPARAR] = [opcion('--guardar'), opcion('--comparar')];
const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.json': 'application/json', '.woff2': 'font/woff2', '.png': 'image/png' };

const fallas = [];
const afirmar = (ok, que) => {
  console.log(`  ${ok ? '✓' : '✗'} ${que}`);
  if (!ok) fallas.push(que);
};

const servidor = http.createServer((q, r) => {
  const ruta = decodeURIComponent(q.url.split('?')[0]);
  const f = path.join(DIST, ruta === '/' ? 'index.html' : ruta);
  if (!f.startsWith(DIST) || !fs.existsSync(f)) return r.writeHead(404).end();
  r.writeHead(200, { 'content-type': TIPOS[path.extname(f)] ?? 'application/octet-stream' }).end(fs.readFileSync(f));
});

/** El reloj a mano: `__cuadros(n)` corre n cuadros de 1/60 s. */
const reloj = () => {
  let [t, id] = [1000, 0];
  let cola = new Map();
  performance.now = () => t;
  window.requestAnimationFrame = (f) => (cola.set(++id, f), id);
  window.cancelAnimationFrame = (i) => void cola.delete(i);
  let s = 7;
  Math.random = () => (s = (s * 16807) % 2147483647) / 2147483647;
  window.__cuadros = (n) => {
    for (let i = 0; i < n; i++) {
      t += 1000 / 60;
      const ahora = cola;
      cola = new Map();
      for (const f of ahora.values()) f(t);
    }
  };
};

/** Los estados que se comparan: dirección, tamaño y qué se hace antes de la foto (dentro de la página). */
const probar = async (n) => {
  const b = window.__blocky;
  document.querySelector('[data-prueba="probar"]').click();
  for (let i = 0; i < 400 && b.estado().modo !== 'manejo'; i++) await new Promise((r) => setTimeout(r, 25));
  if (b.estado().modo !== 'manejo') throw new Error('no entró a la prueba');
  b.entrada.fijarEje('acelerar', 1, 'toque');
  window.__cuadros(n);
};
const ESTADOS = [
  { id: 'carro', ruta: '?ejemplo=carro' },
  { id: 'carro-vertical', ruta: '?ejemplo=carro', ancho: 1024, alto: 1366 },
  { id: 'carro-elegida', ruta: '?ejemplo=carro', hacer: () => { const b = window.__blocky; const g = b.estado().grafo; b.escena.construirTaller(g, b.escena.ultimoGrafo.def, { seleccion: [g.piezas[0].uid], ancla: g.piezas[1].uid, sinEnergia: [g.piezas[2].uid], faltantes: [g.piezas[3].uid], sueltas: [[g.piezas[4].uid]], reposo: true }); } },
  { id: 'carro-lado', ruta: '?ejemplo=carro', hacer: () => { const e = window.__blocky.escena; e.ponerVista('izquierda', new e.cajaVehiculo.constructor().setFromObject(e.grupoTaller)); } },
  { id: 'carro-espejo', ruta: '?ejemplo=carro', hacer: () => { const e = window.__blocky.escena; const g = e.ultimoGrafo; e.mostrarPlanoEspejo(true); const p = { ...g.grafo.piezas[0], posicion: [1, 1, 0] }; e.mostrarFantasma(p, g.def(p.tipo), true); e.mostrarGemela({ ...p, posicion: [-1, 1, 0] }, g.def(p.tipo), true); e.mostrarApoyo({ punto: [0.5, 1, 0], normal: [0, 1, 0] }); e.mostrarPuntos([{ posicion: e.camaraTaller.position.clone().set(0.6, 0.6, 0.6) }], null); e.mostrarControles({ puntos: [{ posicion: [0, 1.2, 0], elegido: true }], marcas: [[0, 1.4, 0]], hueco: null }); } },
  { id: 'carro-dano', ruta: '?ejemplo=carro', hacer: () => { const b = window.__blocky; const g = b.estado().grafo; g.uniones.at(-1).rota = true; g.piezas[0].dano = { abolladura: 0.7, punto: [0.2, 0.2, 0.2] }; b.escena.construirTaller(g, b.escena.ultimoGrafo.def, {}); b.escena.ponerInsigniasDano([{ pieza: g.piezas[0].uid, n: 1 }]); } },
  { id: 'carro-llevar', ruta: '?ejemplo=carro', hacer: () => { const e = window.__blocky.escena; const g = e.ultimoGrafo; e.llevarPiezas(g.grafo.piezas.slice(0, 2), g.def); const m = e.grupoTaller.matrixWorld.clone().makeTranslation(1, 0.5, 0); e.moverLlevadas(m, { valida: true, enSuelo: true }); } },
  { id: 'esculpido', ruta: '?ejemplo=chasis-esculpido' },
  { id: 'escalera', ruta: '?ejemplo=chasis-escalera' },
  { id: 'reloj', ruta: '?ejemplo=primer-reloj' },
  { id: 'biela', ruta: '?ejemplo=primera-biela' },
  { id: 'motor', ruta: '?ejemplo=primer-motor' },
  { id: 'motor-corte', ruta: '?ejemplo=primer-motor', hacer: () => window.__blocky.escena.fijarCorteTaller(true) },
  { id: 'cohete', ruta: '?ejemplo=cohete' },
  { id: 'locomotora', ruta: '?ejemplo=locomotora' },
  { id: 'cinta', ruta: '?ejemplo=escenario-cinta' },
  { id: 'manejo-carro', ruta: '?ejemplo=carro', probar: 90 },
  { id: 'manejo-escalera', ruta: '?ejemplo=chasis-escalera', probar: 60 },
  { id: 'manejo-lago', ruta: '?ejemplo=carro&escenario=lago', probar: 60, hacer: () => { window.__blocky.escena.fijarClimaEscena({ clima: { tipo: 'lluvia', intensidad: 'fuerte' }, oleaje: 'medio' }); window.__cuadros(20); } },
  { id: 'manejo-marcas', ruta: '?ejemplo=carro', probar: 30, hacer: () => { const e = window.__blocky.escena; const g = e.manejoGrafo.grafo; e.resaltarManejo([{ uid: g.piezas[0].uid, nivel: 'rojo' }]); e.marcarDetonacion(new Map([[g.piezas[1].uid, 'fuerte']])); e.abollarPieza(g.piezas[2].uid, 0.6, [0.2, 0.2, 0.2]); } },
  { id: 'banco-motor', ruta: '?ejemplo=motor-banco', probar: 60 },
  { id: 'vuelta-al-taller', ruta: '?ejemplo=carro', probar: 30, hacer: async () => { window.__blocky.escena.salirManejo(); } },
];
const SOMBRAS = () => localStorage.setItem('blocky.calidad', 'alta');

async function abrir(navegador, e, errores) {
  const ctx = await navegador.newContext({ viewport: { width: e.ancho ?? 1280, height: e.alto ?? 800 }, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  page.on('console', (m) => m.type() === 'error' && errores.push(`${e.id}: ${m.text()}`));
  page.on('pageerror', (x) => errores.push(`${e.id}: ${x.message}`));
  await page.addInitScript(SOMBRAS);
  await page.addInitScript(reloj);
  await page.goto(`http://127.0.0.1:${servidor.address().port}/${e.ruta}`);
  await page.waitForFunction(() => window.__blocky?.estado, null, { timeout: 60000, polling: 50 });
  await page.waitForFunction(() => (window.__cuadros(1), window.__blocky.estado().grafo.piezas.length > 0), null, { timeout: 20000, polling: 50 });
  // El tiempo que pasó hasta aquí no es el mismo en cada corrida; la cámara ya paró.
  await page.evaluate(() => window.__cuadros(120));
  return page;
}

/** El lienzo recién dibujado, sin la interfaz. */
const foto = (page) => page.evaluate(() => {
  const e = window.__blocky.escena;
  e.dibujar();
  return e.lienzo.toDataURL('image/png');
});
const bytes = (url) => Buffer.from(url.split(',')[1], 'base64');

/** Cuántos píxeles cambian entre dos fotos. */
const distintos = (page, a, b) => page.evaluate(async ([x, y]) => {
  const datos = async (u) => {
    const i = new Image();
    i.src = u;
    await i.decode();
    const c = Object.assign(document.createElement('canvas'), { width: i.width, height: i.height });
    c.getContext('2d').drawImage(i, 0, 0);
    return c.getContext('2d').getImageData(0, 0, i.width, i.height).data;
  };
  const [p, q] = [await datos(x), await datos(y)];
  if (p.length !== q.length) return -1;
  let n = 0;
  for (let i = 0; i < p.length; i += 4) if (p[i] !== q[i] || p[i + 1] !== q[i + 1] || p[i + 2] !== q[i + 2]) n++;
  return n;
}, [a, b]);

async function fotos(navegador, errores) {
  const carpeta = path.resolve(GUARDAR ?? COMPARAR);
  if (GUARDAR) fs.mkdirSync(carpeta, { recursive: true });
  const solo = opcion('--solo')?.split(',');
  for (const e of ESTADOS.filter((x) => !solo || solo.includes(x.id))) {
    const page = await abrir(navegador, e, errores);
    try {
      if (e.probar) await page.evaluate(probar, e.probar);
      if (e.hacer) await page.evaluate(e.hacer);
      const url = await foto(page);
      const archivo = path.join(carpeta, `${e.id}.png`);
      if (GUARDAR) {
        fs.writeFileSync(archivo, bytes(url));
        console.log(`  · ${e.id}`);
      } else {
        const antes = fs.readFileSync(archivo);
        const n = antes.equals(bytes(url)) ? 0 : await distintos(page, `data:image/png;base64,${antes.toString('base64')}`, url);
        if (n) fs.writeFileSync(path.join(carpeta, `${e.id}.ahora.png`), bytes(url));
        afirmar(n === 0, `${e.id}: ${n} píxeles distintos`);
      }
    } catch (x) {
      afirmar(false, `${e.id}: ${x.message.split('\n')[0]}`);
    }
    await page.context().close();
  }
}

/** Lo que solo se ve con WebGL: la plantilla, el corte y las poses. */
async function vistas(navegador, errores) {
  const page = await abrir(navegador, { id: 'vistas', ruta: '?ejemplo=carro' }, errores);
  const r = await page.evaluate(() => {
    const e = window.__blocky.escena;
    const g = e.ultimoGrafo.grafo;
    const gl = e.renderer.getContext();
    const V = e.orbita.target.constructor;
    const Plano = e.planoSuelo.constructor;
    const foto = () => (e.dibujar(), e.lienzo.toDataURL());
    const vehiculo = () => JSON.stringify(window.__blocky.estado().grafo);
    const [antes, grafo, mini] = [foto(), vehiculo(), e.miniatura()];
    const uid = g.piezas[0].uid;
    const c = e.tomarPosesTaller({ id: 'mover-mecanismo' });
    const p = [g.piezas[0].posicion[0], g.piezas[0].posicion[1] + 1, g.piezas[0].posicion[2]];
    c.poner(new Map([[uid, { posicion: p, giro: [0, 0, 0, 1] }]]));
    const [movida, miniMovida] = [foto(), e.miniatura()];
    const donde = e.aPantalla(p);
    const tocada = e.piezaBajo(donde.x, donde.y);
    c.soltar();
    const suelta = foto();
    e.registrarCapaVista({ modoDe: () => 'normal', corte: { plano: new Plano(new V(1, 0, 0), 0) } });
    const cortada = foto();
    e.registrarCapaVista({ modoDe: () => 'transparente', corte: null });
    const transparente = foto();
    e.registrarCapaVista(null);
    return {
      plantilla: gl.getContextAttributes().stencil && gl.getParameter(gl.STENCIL_BITS),
      movida: movida !== antes, suelta: suelta === antes, tocada: tocada === uid, mini: !!mini && mini === miniMovida,
      cortada: cortada !== antes, transparente: transparente !== cortada && transparente !== antes, vuelve: foto() === antes, grafo: vehiculo() === grafo, error: gl.getError(),
    };
  });
  afirmar(r.plantilla >= 8, `el lienzo tiene búfer de plantilla (${r.plantilla} bits)`);
  afirmar(r.movida && r.tocada, 'una pose mueve la pieza dibujada y el rayo la toca ahí');
  afirmar(r.mini, 'la foto del plano sale con el vehículo armado, aunque haya una pose puesta');
  afirmar(r.suelta && r.grafo, 'al soltarla, el dibujo es idéntico y el vehículo no cambió');
  afirmar(r.cortada && r.transparente, 'la capa de vista corta y transparenta');
  afirmar(r.vuelve && r.error === 0, 'al quitarla, el dibujo es idéntico y WebGL no da errores');
  await page.context().close();
}

(async () => {
  await new Promise((r) => servidor.listen(0, '127.0.0.1', r));
  const navegador = await chromium.launch();
  const errores = [];
  try {
    if (GUARDAR || COMPARAR) await fotos(navegador, errores);
    if (!GUARDAR) await vistas(navegador, errores);
  } finally {
    await navegador.close();
    servidor.close();
  }
  afirmar(errores.length === 0, `sin errores de consola${errores.length ? `: ${errores.slice(0, 5).join(' | ')}` : ''}`);
  console.log(fallas.length ? `\n${fallas.length} fallas` : '\nTodo pasa');
  process.exit(fallas.length ? 1 : 0);
})();
