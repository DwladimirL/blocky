// BL-MJ-17 de punta a punta en Chromium (Playwright) sobre el build de dist/: «Plantillas» del editor de lógica.
// Con `?ejemplo=chasis-esculpido` (el carro de ejemplo, sin bisagra con motor), en 1280 × 800 con ratón y en 390 × 844 con toque:
//   · «Plantillas» lista las tres (crucero, ABS, aleta automática) con su línea de qué hacen y qué piezas piden;
//   · la aleta dice qué falta (una bisagra con motor) y no se puede usar;
//   · el crucero muestra sus valores con unidad, la barra cambia la velocidad meta (y el texto que se va a agregar), y «Usar y ver en texto» agrega sus reglas
//     y abre el modo Texto con ellas; el grafo trae la lógica nueva, válida;
//   · el ABS se agrega con «Usar» debajo del crucero; sin errores de consola ni de página. Capturas en tests/capturas/plantillas-logica/.
// Uso: npx vite build && node tests/unit/plantillas-logica/plantillas-pantalla.cjs
const { chromium, devices } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..', '..');
const CAPTURAS = path.join(RAIZ, 'tests', 'capturas', 'plantillas-logica');
const PUERTO = 4293;
const BASE = `http://127.0.0.1:${PUERTO}/`;
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const fallas = [];
const errores = [];
function afirmar(cond, msg) {
  console.log(`  ${cond ? '✓' : '✗'} ${msg}`);
  if (!cond) fallas.push(msg);
  return cond;
}

async function recorrido(browser, etiqueta, opciones, tactil) {
  console.log(etiqueta);
  const ctx = await browser.newContext(opciones);
  const page = await ctx.newPage();
  page.on('console', (m) => m.type() === 'error' && errores.push(`${etiqueta} · consola: ${m.text()}`));
  page.on('pageerror', (e) => errores.push(`${etiqueta} · página: ${e.message}`));
  await page.goto(BASE + '?ejemplo=chasis-esculpido');
  await page.waitForFunction(() => window.__blocky && window.__blocky.estado, null, { timeout: 60000 });
  const tocar = async (sel) => {
    const l = page.locator(`${sel} >> visible=true`).first();
    await l.scrollIntoViewIfNeeded();
    if (tactil) await l.tap();
    else await l.click();
    await esperar(150);
  };
  const grafo = async () => (await page.evaluate(() => window.__blocky.estado())).grafo;
  const foto = (n) => page.screenshot({ path: path.join(CAPTURAS, `${etiqueta}-${n}.png`) });

  await tocar('[data-prueba="logica"]');
  afirmar(await page.locator('.bl-logica:not([hidden])').count(), 'abre el editor de lógica');
  await tocar('[data-prueba="logica-plantillas-boton"]');
  const lista = page.locator('[data-prueba="logica-plantillas"]');
  const titulos = await lista.locator('.bl-ejemplo > div > strong').allTextContents();
  afirmar(titulos.join(' | ') === 'Control de crucero | Frenos antibloqueo (ABS) | Aleta automática por velocidad', `«Plantillas» lista las tres: ${titulos.join(' | ')}`);
  const pide = await lista.locator('.bl-ejemplo small').allTextContents();
  afirmar(pide.filter((t) => t.startsWith('Pide:')).length === 3, 'cada una dice qué piezas pide');
  const faltaLista = await lista.locator('[data-prueba="plantilla-falta"]').allTextContents();
  afirmar(faltaLista.length === 1 && /bisagra con motor/.test(faltaLista[0]), `en la lista, solo la aleta dice qué le falta: ${faltaLista.join(' | ')}`);
  await foto('lista');

  await tocar('[data-a="pl-elegir"][data-v="aleta"]');
  const falta = (await page.locator('[data-prueba="plantilla-faltan"]').textContent()) ?? '';
  afirmar(/bisagra con motor/.test(falta), `la aleta dice qué falta: «${falta}»`);
  afirmar((await page.locator('[data-prueba="plantilla-usar"]').count()) === 0, 'sin la pieza no ofrece «Usar»');
  await foto('falta');
  await tocar('[data-a="pl-lista"]');

  await tocar('[data-a="pl-elegir"][data-v="crucero"]');
  const cifra = () => page.locator('.bl-barra-valor[data-campo="meta"] [data-campo="cifra"]').textContent();
  afirmar((await cifra()) === '40 km/h', `velocidad meta por defecto con su unidad: ${await cifra()}`);
  await tocar('.bl-barra-valor[data-campo="meta"] [data-a="pl-paso"][data-v="1"]');
  afirmar((await cifra()) === '45 km/h', `«+» sube la meta un paso: ${await cifra()}`);
  const vista = (await page.locator('[data-prueba="plantilla-texto"]').textContent()) ?? '';
  afirmar(vista.includes('velocidad < 45 km/h'), 'el texto que se va a agregar lleva la meta nueva');
  await foto('crucero');
  const antes = ((await grafo()).logica?.bloques ?? []).length;
  await tocar('[data-a="pl-usar"][data-v="texto"]');
  await esperar(300);
  const g = await grafo();
  afirmar((g.logica?.bloques ?? []).length > antes, `agrega los bloques del crucero (${antes} → ${(g.logica?.bloques ?? []).length})`);
  afirmar((await page.locator('.bl-logica').getAttribute('data-modo')) === 'texto', 'abre el modo Texto');
  const area = await page.locator('.bl-logica textarea').inputValue();
  afirmar(area.includes('cuando tecla 7:') && area.includes('velocidad < 45 km/h'), 'el modo Texto muestra las reglas del crucero');
  await foto('texto');

  await tocar('[data-a="modo-edicion"][data-v="botones"]');
  await esperar(200);
  if (await page.locator('[data-prueba="logica-plantillas-boton"] >> visible=true').count()) {
    await tocar('[data-prueba="logica-plantillas-boton"]');
    await tocar('[data-a="pl-elegir"][data-v="abs"]');
    afirmar((await page.locator('.bl-barra-valor[data-campo="umbral"] [data-campo="cifra"]').textContent()) === '0,6 g', 'el umbral de deslizamiento del ABS sale en g');
    const n = ((await grafo()).logica?.bloques ?? []).length;
    await tocar('[data-prueba="plantilla-usar"]');
    await esperar(200);
    const g2 = await grafo();
    afirmar((g2.logica?.bloques ?? []).length > n, 'el ABS se suma debajo del crucero');
    afirmar(new Set(g2.logica.bloques.map((b) => b.id)).size === g2.logica.bloques.length, 'sin ids repetidos');
    await foto('abs');
  } else afirmar(false, 'vuelve a Botones con el botón «Plantillas» a la vista');
  await ctx.close();
}

(async () => {
  fs.mkdirSync(CAPTURAS, { recursive: true });
  const { preview } = await import('vite');
  const servidor = await preview({
    root: RAIZ,
    logLevel: 'error',
    preview: { port: PUERTO, strictPort: true, host: '127.0.0.1' },
  });
  const browser = await chromium.launch();
  try {
    await recorrido(browser, 'laptop', { viewport: { width: 1280, height: 800 } }, false);
    await recorrido(
      browser,
      'telefono',
      {
        ...devices['iPhone 12'],
        viewport: { width: 390, height: 844 },
        hasTouch: true,
        isMobile: true,
      },
      true,
    );
  } catch (e) {
    fallas.push(String(e && e.stack ? e.stack : e));
  } finally {
    await browser.close();
    await new Promise((r) => servidor.httpServer.close(r));
  }
  for (const e of errores) console.log('  ✗ ' + e);
  const ok = fallas.length === 0 && errores.length === 0;
  console.log(ok ? 'PASA: plantillas de lógica en pantalla' : `FALLA: ${fallas.length} afirmaciones, ${errores.length} errores`);
  if (!ok) for (const f of fallas) console.log('   · ' + f);
  process.exit(ok ? 0 : 1);
})();
