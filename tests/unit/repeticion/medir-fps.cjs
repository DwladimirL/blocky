// BL-T15-GRABAR (F15, criterio 8): cuánto bajan los FPS por grabar. En Chromium sobre dist/, la misma prueba en parejas de ventanas de 1 s, una grabando y otra no
// (`grabadora.encendida`): la caída es la media de las parejas, con su margen (dos errores estándar), y aparte lo que tarda `paso`. Con dibujo por software (sin GPU) los FPS dicen poco: manda el tiempo de grabar por cuadro.
// Uso: npx vite build && node tests/unit/repeticion/medir-fps.cjs [parejas, por defecto 24]
const { chromium } = require('playwright');
const { spawn } = require('node:child_process');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..', '..');
const PUERTO = 4315;
const VENTANAS = Number(process.argv[2] ?? 24);
const CASOS = [
  ['carro', '?guia=0&ejemplo=carro'],
  ['locomotora y dos vagones', '?guia=0&ejemplo=locomotora&via=ovalo&convoy=2'],
];

async function esperar(url) {
  for (let i = 0; i < 100; i++) {
    if (await fetch(url).then((r) => r.ok).catch(() => false)) return;
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`no responde ${url}`);
}
const mediana = (v) => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)];

(async () => {
  const servidor = spawn('npx', ['vite', 'preview', '--port', String(PUERTO), '--strictPort', '--host', '127.0.0.1'], { cwd: RAIZ, stdio: 'ignore', detached: true });
  let mal = false;
  try {
    const base = `http://127.0.0.1:${PUERTO}/`;
    await esperar(base);
    const navegador = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
    for (const [nombre, ruta] of CASOS) {
      const page = await navegador.newPage({ viewport: { width: 640, height: 400 } });
      page.on('pageerror', (e) => console.log('error de página:', e.message));
      await page.goto(base + ruta);
      await page.waitForFunction(() => window.__blocky && window.__blocky.estado, null, { timeout: 60000 });
      await page.locator('#bl-lienzo').focus();
      await page.keyboard.press('KeyP');
      await page.waitForFunction(() => window.__blocky.estado().modo === 'manejo', null, { timeout: 30000 });
      await page.keyboard.down('KeyW');
      await page.waitForTimeout(1500);
      const r = await page.evaluate(async (ventanas) => {
        const { grabadora } = window.__blockyRepeticion;
        const original = grabadora.paso.bind(grabadora);
        let msVentana = 0;
        const pasos = [];
        grabadora.paso = (...a) => {
          const t = performance.now();
          original(...a);
          const d = performance.now() - t;
          msVentana += d;
          if (grabadora.encendida) pasos.push(d);
        };
        const ventana = (con) =>
          new Promise((listo) => {
            grabadora.encendida = con;
            msVentana = 0;
            let n = 0;
            let t0 = 0;
            const tic = (t) => {
              if (!t0) t0 = t;
              else n++;
              if (t - t0 >= 1000) listo({ fps: (n * 1000) / (t - t0), grabarMs: msVentana / n });
              else requestAnimationFrame(tic);
            };
            requestAnimationFrame(tic);
          });
        const con = [];
        const sin = [];
        for (let i = 0; i < ventanas; i++) {
          // Se turna quién va primero, para que un equipo que se calienta no cargue a uno solo.
          for (const c of i % 2 ? [true, false] : [false, true]) (c ? con : sin).push(await ventana(c));
        }
        return { con, sin, media: pasos.reduce((s, x) => s + x, 0) / pasos.length, max: Math.max(...pasos), pasos: pasos.length, bytes: grabadora.grabacion.anillo.bytes };
      }, VENTANAS);
      await page.keyboard.up('KeyW');
      const fps = (v) => v.map((x) => x.fps);
      const [sin, con] = [mediana(fps(r.sin)), mediana(fps(r.con))];
      const caidas = fps(r.sin).map((x, i) => ((x - fps(r.con)[i]) / x) * 100);
      const caida = caidas.reduce((s, x) => s + x, 0) / caidas.length;
      const margen = 2 * Math.sqrt(caidas.reduce((s, x) => s + (x - caida) ** 2, 0) / (caidas.length - 1) / caidas.length);
      const porCuadro = mediana(r.con.map((x) => x.grabarMs));
      // Lo que grabar quita a un cuadro de 60 FPS, y al de este equipo.
      console.log(`${nombre} (${VENTANAS} parejas de 1 s, 640 × 400)`);
      console.log(`  FPS (mediana) sin grabar ${sin.toFixed(2)} · grabando ${con.toFixed(2)} · caída ${caida.toFixed(2)} ± ${margen.toFixed(2)} %`);
      console.log(`  grabar: ${porCuadro.toFixed(3)} ms por cuadro (${((porCuadro * con) / 10).toFixed(2)} % del cuadro de este equipo; ${((porCuadro / 16.667) * 100).toFixed(2)} % de uno a 60 FPS); por paso ${r.media.toFixed(3)} ms de media, ${r.max.toFixed(2)} de máximo en ${r.pasos} pasos; ${(r.bytes / 1e6).toFixed(2)} MB`);
      if (porCuadro > 0.5) mal = true;
      // Si el margen no deja saber de qué lado del 3 % pedido está, la caída es ruido de este equipo y vale el tiempo por cuadro.
      if (caida - margen > 3) mal = true;
      else if (caida + margen > 3) console.log('  equipo inestable: la caída de FPS no es concluyente; vale el tiempo por cuadro');
      await page.close();
    }
    await navegador.close();
  } finally {
    process.kill(-servidor.pid);
  }
  console.log(mal ? '✗ pasa de lo pedido' : '✓ dentro de lo pedido');
  process.exit(mal ? 1 : 0);
})();
