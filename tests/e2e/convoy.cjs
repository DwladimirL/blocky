// BL-T8-ENGANCHE: la pantalla del convoy (opción 4b, BL-P6 `TrenEnVia.md`) en Chromium (Playwright), con la física real. Monta `PantallaConvoy` sobre la página
// del juego (el enganche a `src/main.ts` lo hace el cierre de la tanda), elige los planos de ejemplo (locomotora + 2 vagones), corre `SesionPrueba` con ese convoy en
// el óvalo y pinta cada cuadro `Telemetria.enganches`: comprueba la placa del tren, los chips con la fuerza en N y el detalle, con teclado (Tab, Enter, Escape) en
// 1280 × 800 y con toque en 390 × 844 (zonas de 44 px como mínimo). Capturas en tests/capturas/convoy/.
// BL-T8-CIERRE: desde el cierre de la tanda 4 la app ya monta su propia pantalla del convoy: los selectores van dentro de `.bl-convoy-e2e`.
// Uso: node tests/e2e/convoy.cjs   (no hace falta construir: levanta Vite en modo desarrollo). No corre en el CI.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..');
const CAPTURAS = path.join(RAIZ, 'tests', 'capturas', 'convoy');
const PUERTO = 4193;
const URL_JUEGO = `http://localhost:${PUERTO}/`;
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

function afirmar(cond, msg) {
  if (!cond) throw new Error('FALLA: ' + msg);
  console.log('  ✓ ' + msg);
}

async function servir() {
  const { createServer } = await import('vite');
  const servidor = await createServer({ root: RAIZ, logLevel: 'error', server: { port: PUERTO, strictPort: true, host: '127.0.0.1' } });
  await servidor.listen();
  return servidor;
}

/** Monta la pantalla del convoy sobre el juego y deja en `window.__convoy` lo que hace falta para manejarla y correr la prueba. */
async function montar(page) {
  await page.goto(URL_JUEGO);
  await page.waitForFunction(() => !!window.__blocky, null, { timeout: 30000 });
  await page.evaluate(async () => {
    const ui = await import('/src/ui/convoy.ts');
    const ej = await import('/src/contratos/ejemplos/index.ts');
    const rieles = await import('/src/contratos/rieles.ts');
    const { cargarCatalogo } = await import('/src/catalogo/index.ts');
    const { SesionPrueba } = await import('/src/manejo/prueba.ts');
    const { accionesVacias } = await import('/src/contratos/entrada.ts');
    const catalogo = cargarCatalogo();
    const raiz = document.createElement('div');
    raiz.className = 'bl-convoy-e2e';
    raiz.style.cssText = 'position:fixed;inset:0;z-index:50;pointer-events:none';
    document.body.appendChild(raiz);
    const estilo = document.createElement('style');
    estilo.textContent = '.bl-convoy-e2e > * { pointer-events: auto }';
    document.head.appendChild(estilo);
    const cambios = [];
    const pantalla = new ui.PantallaConvoy(raiz, { alCambiar: (e) => cambios.push(e.map((x) => x.plano)) });
    const planos = structuredClone(ej.PLANOS_CONVOY_EJEMPLO);
    const prep = rieles.prepararVia(ej.OVALO_EJEMPLO);
    const escenaMuda = new Proxy({}, { get: () => () => undefined });
    window.__convoy = {
      pantalla,
      cambios,
      mostrar: () => pantalla.mostrarHoja(planos, catalogo.obtener),
      /** Corre la prueba con lo elegido; devuelve el estado de los enganches al final. */
      correr: (segundos) => {
        const convoy = pantalla.convoySobre(prep, ej.CONVOY_EJEMPLO.creaciones[0].inicio);
        if (!convoy) return { error: 'no cabe' };
        const escenario = { ...ej.ESCENARIO_CONVOY_EJEMPLO, convoy };
        const s = new SesionPrueba(structuredClone(planos[0].vehiculo.grafo), catalogo.obtener, escenario, escenaMuda, () => {}, {
          planos: (id) => planos.find((p) => p.id === id)?.vehiculo.grafo ?? null,
        });
        if (!s.convoy) return { error: s.erroresConvoy.join('; ') };
        pantalla.esconderHoja();
        pantalla.empezarPrueba(convoy, s.convoy);
        const a = accionesVacias({ modo: 'manejo', vehiculo: 'tierra' });
        a.ejes.acelerar = 1;
        s.fijarAcciones(a);
        for (let i = 0; i < Math.round(segundos * 60); i++) {
          s.avanzar(1 / 60);
          if (i % 6 === 0) pantalla.actualizar(s.telemetria.enganches ?? []);
        }
        const fin = s.telemetria.enganches ?? [];
        pantalla.actualizar(fin);
        const r = { enganches: fin, creaciones: s.convoy.creaciones.length, masaTotalKg: s.telemetria.tren?.masaTotalKg, enVia: s.enVia };
        s.salir();
        return r;
      },
    };
  });
}

function kit(page, nombre) {
  let n = 0;
  return async (paso) => {
    n++;
    const archivo = `${nombre}-${String(n).padStart(2, '0')}-${paso}.jpg`;
    await esperar(200);
    await page.screenshot({ path: path.join(CAPTURAS, archivo), type: 'jpeg', quality: 82 });
    console.log('  📷 ' + archivo);
  };
}

const medir = (page, sel) =>
  page.$$eval(sel, (els) => els.filter((e) => e.getClientRects().length > 0).map((e) => ({ alto: e.getBoundingClientRect().height, ancho: e.getBoundingClientRect().width, texto: e.textContent.trim() })));

async function recorrido(browser, { nombre, ancho, alto, tactil }) {
  console.log(`\n${nombre} (${ancho} × ${alto}, ${tactil ? 'toque' : 'teclado'})`);
  const ctx = await browser.newContext({ viewport: { width: ancho, height: alto }, hasTouch: tactil, isMobile: tactil, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const errores = [];
  page.on('pageerror', (e) => errores.push(String(e)));
  const captura = kit(page, nombre);
  await montar(page);
  await page.evaluate(() => window.__convoy.mostrar());
  await captura('hoja');

  const filas = await medir(page, '.bl-convoy-e2e .bl-convoy-fila');
  afirmar(filas.length >= 2, `la hoja lista los planos guardados (${filas.length} filas)`);
  afirmar(filas.every((f) => /kg|t/.test(f.texto)), 'cada fila dice su masa con unidad');

  // Elegir: locomotora y dos vagones.
  const botones = await page.$$('.bl-convoy-e2e .bl-convoy-poner');
  const nombres = await Promise.all(botones.map((b) => b.getAttribute('aria-label')));
  const loco = nombres.findIndex((t) => /Locomotora/.test(t));
  const vagon = nombres.findIndex((t) => /Vagón/.test(t));
  afirmar(loco >= 0 && vagon >= 0, 'hay un botón «Poner» para la locomotora y para el vagón');
  const pulsar = async (sel) => {
    if (tactil) await page.tap(sel);
    else {
      await page.focus(sel);
      await page.keyboard.press('Enter');
    }
  };
  const nthPoner = (i) => `.bl-convoy-fila:nth-child(${i + 1}) .bl-convoy-poner`;
  await pulsar(nthPoner(loco));
  await pulsar(nthPoner(vagon));
  if (!tactil) {
    // Con teclado el foco sigue en el mismo «Poner» tras repintar: Espacio pone otro vagón.
    const enfocado = await page.evaluate(() => document.activeElement?.dataset?.poner ?? null);
    afirmar(enfocado !== null, 'tras repintar la hoja el foco sigue en un botón «Poner»');
    await page.keyboard.press('Space');
  } else await pulsar(nthPoner(vagon));
  const elegidas = await page.evaluate(() => window.__convoy.pantalla.elegidasAhora.map((e) => e.plano));
  afirmar(elegidas.length === 3, `tres creaciones elegidas en orden (${elegidas.join(', ')})`);
  const quitar = await medir(page, '.bl-convoy-e2e .bl-convoy-quitar');
  afirmar(quitar.length === 3, 'cada creación elegida tiene su «Quitar»');
  if (tactil) {
    const tactiles = await medir(page, '.bl-convoy-e2e .bl-convoy-poner, .bl-convoy-e2e .bl-convoy-quitar');
    const minimo = Math.min(...tactiles.map((b) => Math.min(b.alto, b.ancho)));
    afirmar(minimo >= 44, `zonas de toque de la hoja ≥ 44 px (mínimo ${minimo.toFixed(0)} px)`);
  }
  await captura('elegidas');

  // La prueba con la física real.
  const r = await page.evaluate(() => window.__convoy.correr(4));
  afirmar(!r.error, `el convoy cabe y arranca${r.error ? ': ' + r.error : ''}`);
  afirmar(r.creaciones === 3 && r.enganches.length === 2, `3 creaciones y 2 enganches en la prueba`);
  afirmar(r.enganches.every((e) => e.estado === 'enganchado'), 'los dos enganches siguen enganchados tras 4 s a fondo');
  afirmar(r.enVia, 'el tren sigue en la vía');
  const placa = await page.$eval('.bl-convoy-e2e .bl-placa-tren', (e) => e.textContent.trim());
  afirmar(/3 creaciones/.test(placa) && /(t|kg)$/.test(placa), `la placa del tren: «${placa}»`);
  const chips = await medir(page, '.bl-convoy-e2e .bl-chip-enganche');
  afirmar(chips.length === 2, 'un chip por enganche');
  afirmar(chips.every((c) => /\d.*N/.test(c.texto)), `cada chip dice la fuerza en N (${chips.map((c) => c.texto).join(' | ')})`);
  const titulos = await page.$$eval('.bl-convoy-e2e .bl-chip-enganche', (els) => els.map((e) => e.getAttribute('title') ?? ''));
  afirmar(titulos.every((t) => t.length > 10), 'cada chip dice qué sube o baja la fuerza (title)');
  if (tactil) afirmar(Math.min(...chips.map((c) => c.alto)) >= 44, 'chips de 44 px de alto como mínimo');
  await captura('prueba');

  // El detalle: abrir y cerrar.
  if (tactil) await page.tap('.bl-convoy-e2e .bl-chip-enganche >> nth=0');
  else {
    await page.focus('.bl-convoy-e2e .bl-chip-enganche >> nth=0');
    await page.keyboard.press('Enter');
  }
  await page.waitForSelector('.bl-convoy-e2e .bl-hoja--enganche:not([hidden])');
  const detalle = await page.$eval('.bl-convoy-e2e .bl-hoja--enganche', (e) => e.textContent.replace(/\s+/g, ' ').trim());
  afirmar(/Aguanta/.test(detalle) && /N/.test(detalle) && /Arrastra/.test(detalle), `el detalle dice fuerza, lo que aguanta y lo que arrastra`);
  await captura('detalle');
  if (tactil) await page.tap('.bl-convoy-e2e .bl-hoja--enganche [data-cerrar]');
  else {
    const foco = await page.evaluate(() => document.activeElement?.hasAttribute('data-cerrar'));
    afirmar(foco, 'al abrir el detalle el foco va a «Cerrar»');
    await page.keyboard.press('Escape');
  }
  await page.waitForSelector('.bl-convoy-e2e .bl-hoja--enganche', { state: 'hidden' });
  afirmar(true, 'el detalle se cierra');
  if (!tactil) {
    const vuelve = await page.evaluate(() => !!document.activeElement?.dataset?.enganche);
    afirmar(vuelve, 'al cerrar con Escape el foco vuelve al chip');
  }
  await captura('cerrado');
  afirmar(errores.length === 0, `sin errores en la página${errores.length ? ': ' + errores.join(' | ') : ''}`);
  await ctx.close();
}

(async () => {
  fs.mkdirSync(CAPTURAS, { recursive: true });
  const servidor = await servir();
  const browser = await chromium.launch();
  let ok = true;
  try {
    await recorrido(browser, { nombre: 'laptop', ancho: 1280, alto: 800, tactil: false });
    await recorrido(browser, { nombre: 'telefono', ancho: 390, alto: 844, tactil: true });
  } catch (e) {
    ok = false;
    console.error(e);
  } finally {
    await browser.close();
    await servidor.close();
  }
  console.log(ok ? '\nconvoy: PASA' : '\nconvoy: FALLA');
  process.exit(ok ? 0 : 1);
})();
