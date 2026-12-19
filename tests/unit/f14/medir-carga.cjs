// Medida de carga de F14 (BL-T14-CARGA, D-128, criterios 2, 3 y 4): cuánto tarda el taller en abrir, cuántos bytes de JS y WASM se piden antes, y
// cuánto tarda la primera prueba («Probar ▶») si se pulsa en cuanto aparece el taller y 3 s después.
// Chromium (Playwright), 1280 × 800, sin caché (CDP `Network.setCacheDisabled`) ni service worker (`serviceWorkers: 'block'`), mediana de 3 corridas por red:
// sin límite, 9 Mbps / 60 ms y 1,6 Mbps / 150 ms (CDP `Network.emulateNetworkConditions`). Sirve dist/ con `vite preview`.
// «Taller listo» = el momento en que se asigna `window.__blocky` (lo deja `registrarDepuracion` con `estado`, al final del arranque), medido en la página
// con `performance.now()` (desde el inicio de la navegación).
// «JS antes del taller» = los .js y .wasm que terminaron de bajar antes de ese momento (Resource Timing): bytes como viajaron y su tamaño con gzip
// (calculado con zlib sobre el archivo de dist/, nivel 9, como lo mide `vite build`).
// Primera prueba: carga `?ejemplo=chasis-esculpido`, pulsa «Probar ▶» y mide hasta que la prueba corre (`estado().modo === 'manejo'` con telemetría).
// «Extra» = esa espera menos la de una prueba con la física ya cargada (volver al taller y probar otra vez, en la misma página).
// No corre en el CI (cambia con la máquina, D-128). Uso: `npm run medir-carga` (construye antes) o `node tests/unit/f14/medir-carga.cjs [--dist <carpeta>]
// [--corridas 3] [--redes sin-limite,9mbps,1.6mbps] [--json <archivo>]`; `--dist` mide otro build (por ejemplo el de develop, para la cifra de antes).
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const RAIZ = path.resolve(__dirname, '..', '..', '..');
const args = process.argv.slice(2);
const arg = (n, d) => {
  const i = args.indexOf(`--${n}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : d;
};
const DIST = path.resolve(arg('dist', path.join(RAIZ, 'dist')));
const CORRIDAS = Number(arg('corridas', '3'));
const PUERTO = Number(arg('puerto', '4317'));
const BASE = `http://127.0.0.1:${PUERTO}/`;
const ESPERA_MS = 120000;
const PRUEBA_TARDE_MS = 3000;

/** Redes: bajada y subida en bits por segundo, y la latencia de ida y vuelta. */
const REDES = {
  'sin-limite': null,
  '9mbps': { bajadaBps: 9e6, subidaBps: 9e6, latenciaMs: 60 },
  '1.6mbps': { bajadaBps: 1.6e6, subidaBps: 750e3, latenciaMs: 150 },
};
const redes = arg('redes', Object.keys(REDES).join(',')).split(',');

const mediana = (xs) => {
  const v = xs.filter((x) => typeof x === 'number' && Number.isFinite(x)).sort((a, b) => a - b);
  if (v.length === 0) return null;
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
};
const kB = (b) => (b === null ? '—' : `${(b / 1000).toFixed(0)} kB`);
const ms = (x) => (x === null ? '—' : `${Math.round(x)} ms`);

const gzipCache = new Map();
function gzipDe(url) {
  const ruta = path.join(DIST, decodeURIComponent(new URL(url).pathname));
  if (gzipCache.has(ruta)) return gzipCache.get(ruta);
  const n = fs.existsSync(ruta) ? zlib.gzipSync(fs.readFileSync(ruta), { level: 9 }).length : null;
  gzipCache.set(ruta, n);
  return n;
}

/** Marca el momento en que el arranque deja `window.__blocky`. */
const MARCA_LISTO = () => {
  let valor;
  Object.defineProperty(window, '__blocky', {
    configurable: true,
    get: () => valor,
    set: (v) => {
      valor = v;
      if (window.__tListo === undefined) window.__tListo = performance.now();
    },
  });
};

async function abrirPagina(navegador, red) {
  const ctx = await navegador.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  const errores = [];
  page.on('pageerror', (e) => errores.push(e.message));
  await page.addInitScript(MARCA_LISTO);
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  if (red) {
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: red.latenciaMs,
      downloadThroughput: red.bajadaBps / 8,
      uploadThroughput: red.subidaBps / 8,
    });
  }
  return { ctx, page, errores };
}

/** Abre el juego y devuelve el tiempo hasta el taller y los bytes de JS/WASM pedidos hasta entonces. */
async function cargar(page, ruta) {
  await page.goto(BASE + ruta, { waitUntil: 'commit' });
  await page.waitForFunction(() => window.__tListo !== undefined || document.querySelector('.bl-error'), null, { timeout: ESPERA_MS, polling: 20 });
  return page.evaluate(() => {
    const t = window.__tListo ?? null;
    const recursos = performance
      .getEntriesByType('resource')
      .filter((r) => /\.(js|wasm)(\?|$)/.test(r.name) && t !== null && r.responseEnd <= t)
      .map((r) => ({ url: r.name, viajaron: r.encodedBodySize, sinComprimir: r.decodedBodySize }));
    const fisica = performance.getEntriesByType('resource').find((r) => /modulo-fisica/.test(r.name));
    return { tallerMs: t, recursos, fisicaPedidaMs: fisica ? fisica.startTime : null, error: document.querySelector('.bl-error')?.textContent ?? null };
  });
}

/** Pulsa «Probar ▶» y espera a que la prueba corra. Devuelve los ms y si se vio la placa «Cargando la física…». */
function probar(page) {
  return page.evaluate(
    (espera) =>
      new Promise((listo) => {
        const visible = [...document.querySelectorAll('[data-prueba="probar"]')].find((b) => b.offsetParent !== null);
        if (!visible) return listo({ ms: null, placa: false, motivo: 'sin botón «Probar ▶» visible' });
        const t0 = performance.now();
        let placa = false;
        visible.click();
        const mirar = () => {
          const el = document.querySelector('.bl-cargando-fisica');
          if (el && !el.hidden) placa = true;
          const e = window.__blocky.estado();
          if (e.modo === 'manejo' && e.telemetria !== null) return listo({ ms: performance.now() - t0, placa });
          if (performance.now() - t0 > espera) return listo({ ms: null, placa, motivo: 'la prueba no empezó' });
          setTimeout(mirar, 5);
        };
        mirar();
      }),
    ESPERA_MS,
  );
}

async function volverAlTaller(page) {
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.__blocky.estado().modo === 'taller', null, { timeout: 10000 });
}

async function corrida(navegador, red, cuando) {
  const { ctx, page, errores } = await abrirPagina(navegador, red);
  try {
    const carga = await cargar(page, '?ejemplo=chasis-esculpido');
    if (carga.tallerMs === null) return { carga, error: carga.error ?? 'no abrió' };
    if (cuando === 'tarde') await page.waitForTimeout(PRUEBA_TARDE_MS);
    const primera = await probar(page);
    await volverAlTaller(page);
    const caliente = await probar(page);
    const extra = primera.ms !== null && caliente.ms !== null ? primera.ms - caliente.ms : null;
    return { carga, primera, caliente, extra, errores };
  } finally {
    await ctx.close();
  }
}

(async () => {
  if (!fs.existsSync(path.join(DIST, 'index.html'))) {
    console.error(`No está ${DIST}/index.html: corre antes \`npx vite build\` (o \`npm run medir-carga\`).`);
    process.exit(1);
  }
  const { preview } = await import('vite');
  const servidor = await preview({ root: RAIZ, logLevel: 'error', build: { outDir: DIST }, preview: { port: PUERTO, strictPort: true, host: '127.0.0.1' } });
  const navegador = await chromium.launch();
  const salida = { dist: path.relative(RAIZ, DIST) || DIST, corridas: CORRIDAS, redes: {} };
  try {
    console.log(`Medida de carga · ${salida.dist} · Chromium 1280 × 800, sin caché ni service worker · mediana de ${CORRIDAS}`);
    for (const nombre of redes) {
      if (!(nombre in REDES)) throw new Error(`red desconocida: ${nombre}`);
      const red = REDES[nombre];
      const pronto = [];
      const tarde = [];
      for (let i = 0; i < CORRIDAS; i++) pronto.push(await corrida(navegador, red, 'pronto'));
      for (let i = 0; i < CORRIDAS; i++) tarde.push(await corrida(navegador, red, 'tarde'));
      const todas = [...pronto, ...tarde];
      const malas = todas.filter((c) => c.error || (c.errores && c.errores.length > 0));
      const bytes = todas.filter((c) => !c.error).map((c) => {
        const r = c.carga.recursos;
        return {
          viajaron: r.reduce((s, x) => s + x.viajaron, 0),
          gzip: r.reduce((s, x) => s + (gzipDe(x.url) ?? x.viajaron), 0),
          sinComprimir: r.reduce((s, x) => s + x.sinComprimir, 0),
          archivos: r.map((x) => path.basename(new URL(x.url).pathname)),
        };
      });
      const fila = {
        tallerMs: mediana(todas.map((c) => c.carga.tallerMs)),
        corridasTallerMs: todas.map((c) => (c.carga.tallerMs === null ? null : Math.round(c.carga.tallerMs))),
        jsAntesDelTallerGzip: mediana(bytes.map((b) => b.gzip)),
        jsAntesDelTallerViajaron: mediana(bytes.map((b) => b.viajaron)),
        jsAntesDelTallerSinComprimir: mediana(bytes.map((b) => b.sinComprimir)),
        archivosAntesDelTaller: bytes[0]?.archivos ?? [],
        fisicaPedidaAntesDelTaller: todas.some((c) => c.carga.fisicaPedidaMs !== null && c.carga.tallerMs !== null && c.carga.fisicaPedidaMs < c.carga.tallerMs),
        probarAlInstante: {
          ms: mediana(pronto.map((c) => c.primera?.ms)),
          extraMs: mediana(pronto.map((c) => c.extra)),
          conPlaca: pronto.filter((c) => c.primera?.placa).length,
          calienteMs: mediana(pronto.map((c) => c.caliente?.ms)),
        },
        probarA3s: {
          ms: mediana(tarde.map((c) => c.primera?.ms)),
          extraMs: mediana(tarde.map((c) => c.extra)),
          conPlaca: tarde.filter((c) => c.primera?.placa).length,
          calienteMs: mediana(tarde.map((c) => c.caliente?.ms)),
        },
        fallas: malas.map((c) => c.error ?? c.errores.join(' · ')),
      };
      salida.redes[nombre] = fila;
      console.log(`\n${nombre}${red ? ` (${red.bajadaBps / 1e6} Mbps, ${red.latenciaMs} ms)` : ''}`);
      console.log(`  taller listo: ${ms(fila.tallerMs)}  (corridas: ${fila.corridasTallerMs.join(', ')})`);
      console.log(`  JS/WASM antes del taller: ${kB(fila.jsAntesDelTallerGzip)} con gzip · ${kB(fila.jsAntesDelTallerViajaron)} como viajaron · ${kB(fila.jsAntesDelTallerSinComprimir)} sin comprimir · ${fila.archivosAntesDelTaller.join(', ')}`);
      console.log(`  la física se pidió antes del taller: ${fila.fisicaPedidaAntesDelTaller ? 'sí' : 'no'}`);
      const p = fila.probarAlInstante;
      const q = fila.probarA3s;
      console.log(`  Probar al aparecer el taller: ${ms(p.ms)} (extra ${ms(p.extraMs)} sobre ${ms(p.calienteMs)} con la física cargada; placa en ${p.conPlaca}/${CORRIDAS})`);
      console.log(`  Probar 3 s después:           ${ms(q.ms)} (extra ${ms(q.extraMs)} sobre ${ms(q.calienteMs)} con la física cargada; placa en ${q.conPlaca}/${CORRIDAS})`);
      if (fila.fallas.length) console.log(`  ✗ fallas: ${fila.fallas.join(' | ')}`);
    }
  } finally {
    await navegador.close();
    await new Promise((r) => servidor.httpServer.close(r));
  }
  const json = arg('json', null);
  if (json) fs.writeFileSync(json, JSON.stringify(salida, null, 2));
  const fallas = Object.values(salida.redes).flatMap((f) => f.fallas);
  process.exit(fallas.length > 0 ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
