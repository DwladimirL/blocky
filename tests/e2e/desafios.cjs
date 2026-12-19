// Desafíos de punta a punta en Chromium (Playwright, BL-MJ-8): Desafíos → Intentar → placa «Logrado» o «Falta» con su cifra.
//   · 1280 × 800 con teclado: con `?ejemplo=carro`, «Más · Desafíos» con Enter; la hoja dice «Sin intentar»; «Intentar» en «Subir la cuesta» abre la
//     prueba en la cuesta de carga; W hasta arriba; la placa dice «Logrado» con la altura en m; Esc la cierra; la lista dice «Logrado» y su mejor
//     cifra, también tras recargar (localStorage). «Volar 200 m» con el carro, cortado al volver al taller (Esc): «Falta» con «0 m».
//   · 1024 × 1366 con el dedo: toques en «Más», «Desafíos» e «Intentar» (la cuesta); el joystick se sostiene arriba con un dedo (eventos táctiles
//     de verdad) hasta la placa «Logrado»; «Seguir» la cierra con un toque; «Dejar el reto» devuelve el terreno de siempre.
//   · Captura temprana (pedido de BL-MJ-7 en main.ts): una promesa rechazada en cuanto main.ts empieza a escuchar, antes de `registrarDepuracion`,
//     abre igual la placa «Algo falló» cuando el juego termina de arrancar.
// Uso: npx vite build && node tests/e2e/desafios.cjs   (sirve dist/ con `vite preview`; capturas en tests/capturas/desafios/)
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..');
const DIST = path.join(RAIZ, 'dist');
const CAPTURAS = path.join(RAIZ, 'tests', 'capturas', 'desafios');
const PUERTO = 4294;
const BASE = `http://127.0.0.1:${PUERTO}/`;
const SUBIDA_MS = 60000;

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const fallas = [];
const errores = [];

function afirmar(cond, msg) {
  if (cond) console.log('  ✓ ' + msg);
  else {
    fallas.push(msg);
    console.log('  ✗ ' + msg);
  }
  return cond;
}

function kit(page, tactil, etiqueta) {
  page.on('console', (m) => {
    if (m.type() === 'error') errores.push(`${etiqueta} · consola: ${m.text()}`);
  });
  page.on('pageerror', (e) => errores.push(`${etiqueta} · página: ${e.message}`));
  const visible = (s) => page.locator(`${s} >> visible=true`).first();
  return {
    visible,
    est: () => page.evaluate(() => window.__blocky.estado()),
    desafios: () => page.evaluate(() => ({ activo: window.__blocky.desafios.activo(), ultimo: window.__blocky.desafios.ultimo() })),
    texto: (s) => visible(s).textContent({ timeout: 5000 }),
    hay: async (s) => (await page.locator(`${s} >> visible=true`).count()) > 0,
    foto: async (n) => {
      fs.mkdirSync(CAPTURAS, { recursive: true });
      await page.screenshot({ path: path.join(CAPTURAS, `${etiqueta}-${n}.png`) }).catch(() => {});
    },
    /** Con el dedo, un toque; con teclado, el foco en el control y Enter (como al llegar con Tab). */
    elegir: async (s) => {
      if (tactil) await visible(s).tap({ timeout: 5000 });
      else {
        await visible(s).focus({ timeout: 5000 });
        await page.keyboard.press('Enter');
      }
      await esperar(350);
    },
  };
}

async function arrancar(page, ruta) {
  await page.goto(BASE + ruta);
  await page.waitForFunction(() => window.__blocky && window.__blocky.estado && window.__blocky.desafios, null, { timeout: 60000 });
  await esperar(500);
}

/** Espera la placa (hasta `ms`) y devuelve su estado, su cifra y su motivo, o null. */
async function placa(page, k, ms) {
  try {
    await page.waitForSelector('[data-prueba="placa-desafio"] >> visible=true', { timeout: ms });
  } catch {
    return null;
  }
  return { estado: (await k.texto('[data-prueba="placa-estado"]')).trim(), cifra: (await k.texto('[data-prueba="placa-cifra"]')).trim(), motivo: (await k.texto('[data-prueba="placa-motivo"]')).trim() };
}

async function laptop(nav) {
  console.log('— 1280 × 800 · teclado —');
  const ctx = await nav.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  const k = kit(page, false, 'laptop');
  await arrancar(page, '?ejemplo=carro');
  await k.elegir('[data-prueba="primeros-mas"]');
  afirmar(await k.hay('[data-prueba="abrir-desafios"]'), '«Más» tiene «Desafíos»');
  await k.elegir('[data-prueba="abrir-desafios"]');
  afirmar(await k.hay('[data-prueba="hoja-desafios"]'), 'Enter en «Desafíos» abre la hoja');
  const filas = await page.locator('[data-prueba="hoja-desafios"] .bl-desafio').count();
  afirmar(filas === 5, `la hoja lista los cinco retos (${filas})`);
  afirmar((await k.texto('[data-prueba="estado-cuesta"]')).trim() === 'Sin intentar', '«Subir la cuesta» empieza «Sin intentar»');
  const foco = await page.evaluate(() => document.activeElement && document.activeElement.dataset.prueba);
  afirmar(foco === 'intentar-cuesta', `el foco cae en el primer «Intentar» (${foco})`);
  await k.foto('hoja');
  await page.keyboard.press('Enter');
  await esperar(800);
  let e = await k.est();
  afirmar(e.modo === 'manejo', `«Intentar» abre la prueba (modo «${e.modo}»)`);
  afirmar(await k.hay('[data-prueba="desafio-activo"]'), 'la franja del reto activo está a la vista');
  await page.keyboard.down('KeyW');
  const p = await placa(page, k, SUBIDA_MS);
  await page.keyboard.up('KeyW');
  await k.foto('placa-logrado');
  afirmar(!!p && p.estado === 'Logrado', `W hasta arriba: la placa dice «${p ? p.estado : 'nada'}»`);
  afirmar(!!p && /^[\d,]+ m$/.test(p.cifra), `con la cifra y su unidad («${p ? p.cifra : ''}»)`);
  const r = (await k.desafios()).ultimo;
  afirmar(!!r && r.desafio === 'cuesta' && r.estado === 'logrado', 'el resultado del intento es «logrado» en «cuesta»');
  await page.keyboard.press('Escape');
  await esperar(300);
  afirmar(!(await k.hay('[data-prueba="placa-desafio"]')), 'Esc cierra la placa');

  // «Volar 200 m» con el carro: no despega; Esc vuelve al taller y la placa dice «Falta» con 0 m.
  await page.evaluate(() => window.__blocky.desafios.intentar('volar-200'));
  await esperar(1500);
  await page.keyboard.press('Escape');
  const f = await placa(page, k, 5000);
  await k.foto('placa-falta');
  afirmar(!!f && f.estado === 'Falta' && f.cifra === '0 m', `cortado al volver al taller: «${f ? `${f.estado} · ${f.cifra}` : 'nada'}»`);
  afirmar(!!f && /de 200 m|no despegó/.test(f.motivo), `y dice qué faltó («${f ? f.motivo : ''}»)`);
  await k.elegir('[data-prueba="placa-lista"]');
  afirmar((await k.texto('[data-prueba="estado-cuesta"]')).trim() === 'Logrado', 'la lista dice «Logrado» en «Subir la cuesta»');
  afirmar((await k.texto('[data-prueba="estado-volar-200"]')).trim() === 'Falta', 'y «Falta» en «Volar 200 m»');
  afirmar(/^Mejor: [\d,]+ m de 7,3 m/.test((await k.texto('[data-prueba="mejor-cuesta"]')).trim()), 'con su mejor cifra');
  await page.keyboard.press('Escape');

  // El progreso queda tras recargar.
  await arrancar(page, '?ejemplo=carro');
  await page.evaluate(() => window.__blocky.desafios.abrir());
  await esperar(300);
  afirmar((await k.texto('[data-prueba="estado-cuesta"]')).trim() === 'Logrado', 'tras recargar, «Subir la cuesta» sigue «Logrado» (localStorage)');
  await ctx.close();
}

/** Sostiene el joystick arriba con un dedo (eventos táctiles de CDP) y devuelve la función que lo suelta. */
async function sostenerJoystick(page) {
  const caja = await page.locator('[data-prueba="joystick"] >> visible=true').first().boundingBox();
  const cdp = await page.context().newCDPSession(page);
  const x = caja.x + caja.width / 2;
  const y = caja.y + caja.height / 2;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] });
  for (let i = 1; i <= 6; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - i * 12, id: 1 }] });
    await esperar(30);
  }
  return () => cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

async function tableta(nav) {
  console.log('\n— 1024 × 1366 · dedo —');
  const ctx = await nav.newContext({ viewport: { width: 1024, height: 1366 }, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  const k = kit(page, true, 'tableta');
  await arrancar(page, '?ejemplo=carro');
  await k.elegir('[data-prueba="primeros-mas"]');
  await k.elegir('[data-prueba="abrir-desafios"]');
  afirmar(await k.hay('[data-prueba="hoja-desafios"]'), 'un toque en «Desafíos» abre la hoja');
  await k.foto('hoja');
  await k.elegir('[data-prueba="intentar-cuesta"]');
  await esperar(500);
  const e = await k.est();
  afirmar(e.modo === 'manejo', `un toque en «Intentar» abre la prueba (modo «${e.modo}»)`);
  const soltar = await sostenerJoystick(page);
  const p = await placa(page, k, SUBIDA_MS);
  await soltar();
  await k.foto('placa');
  afirmar(!!p && p.estado === 'Logrado' && /^[\d,]+ m$/.test(p.cifra), `con el joystick arriba: «${p ? `${p.estado} · ${p.cifra}` : 'nada'}»`);
  await k.elegir('[data-prueba="placa-cerrar"]');
  afirmar(!(await k.hay('[data-prueba="placa-desafio"]')), '«Seguir» cierra la placa');
  await k.elegir('[data-prueba="dejar-desafio"]');
  const d = await k.desafios();
  afirmar(d.activo === null && (await k.est()).modo === 'taller', '«Dejar el reto» vuelve al taller sin reto activo');
  await ctx.close();
}

const FALLO_TEMPRANO = 'Fallo provocado durante el arranque';

async function capturaTemprana(nav) {
  console.log('\n— captura temprana —');
  const ctx = await nav.newContext({ viewport: { width: 1280, height: 800 } });
  // En cuanto alguien empieza a escuchar `unhandledrejection` (la captura temprana de main.ts, la primera), se rechaza una promesa sin atrapar.
  await ctx.addInitScript((mensaje) => {
    const original = window.addEventListener.bind(window);
    let hecho = false;
    window.addEventListener = (tipo, ...resto) => {
      original(tipo, ...resto);
      if (tipo === 'unhandledrejection' && !hecho) {
        hecho = true;
        window.__antesDeDepuracion = !window.__blocky;
        setTimeout(() => void Promise.reject(new Error(mensaje)), 0);
      }
    };
  }, FALLO_TEMPRANO);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => {
    if (!e.message.includes(FALLO_TEMPRANO)) errores.push(`temprana · página: ${e.message}`);
  });
  await page.goto(BASE);
  await page.waitForFunction(() => window.__blocky && window.__blocky.fallo, null, { timeout: 60000 });
  await page.waitForFunction(() => window.__blocky.fallo.veces() > 0, null, { timeout: 5000 }).catch(() => {});
  const r = await page.evaluate(() => ({ antes: window.__antesDeDepuracion, veces: window.__blocky.fallo.veces(), abierta: window.__blocky.fallo.abierta(), texto: document.body.innerText }));
  afirmar(r.antes === true, 'el fallo se provoca antes de `registrarDepuracion`');
  afirmar(r.veces === 1 && r.abierta && r.texto.includes(FALLO_TEMPRANO), `la placa «Algo falló» sale con ese fallo (${r.veces} vez)`);
  await ctx.close();
}

async function main() {
  if (!fs.existsSync(path.join(DIST, 'index.html'))) {
    console.error('Falta dist/: corre antes «npx vite build».');
    process.exit(2);
  }
  const t0 = Date.now();
  const { preview } = await import('vite');
  const servidor = await preview({ root: RAIZ, logLevel: 'error', preview: { port: PUERTO, strictPort: true, host: '127.0.0.1' } });
  const nav = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  try {
    await laptop(nav);
    await tableta(nav);
    await capturaTemprana(nav);
  } finally {
    await nav.close();
    await servidor.close();
  }
  afirmar(errores.length === 0, `sin errores de consola ni de página (${errores.length})`);
  for (const e of errores) console.log('    ' + e);
  console.log(`\n${fallas.length === 0 ? 'PASA' : `FALLA (${fallas.length})`} · ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  process.exit(fallas.length === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
