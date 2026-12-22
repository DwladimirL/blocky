// BL-T15-ENLACE (criterios 2 a 6 de F15): compartir un plano por enlace de punta a punta en Chromium sobre dist/.
//   1) 1280 × 800 con ratón: «Copiar enlace del vehículo abierto» copia una dirección con el plano en el fragmento y la hoja dice qué lleva y cuánto mide;
//   2) con teclado: guardar, llegar a «Copiar enlace» de la tarjeta con el foco, Intro copia, Tab recorre la hoja, Esc la cierra y deja Planos abierto;
//   3) otro perfil (sin nada guardado) abre el enlace: el mismo grafo, la dirección queda limpia y al servidor no le llega el plano; Deshacer vuelve atrás;
//   4) un perfil con un vehículo de la última vez y un plano con el mismo nombre: no se pierde ni se pisa ninguno;
//   5) enlaces rotos: aviso con motivo y el taller funciona; pegado en una pestaña abierta también se abre (hashchange);
//   6) 1024 × 1366 con toque: copiar desde la tarjeta y desde el vehículo abierto; sin portapapeles queda el campo seleccionado;
//   7) nombres con HTML dentro no se ejecutan al mirarlos en Planos y en Lógica.
// Uso: npx vite build && node tests/e2e/enlace.cjs   (o npm run enlace; capturas en tests/capturas/enlace/ con CAPTURAS=1 o si falla)
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..');
const CAPTURAS = path.join(RAIZ, 'tests', 'capturas', 'enlace');
const PUERTO = 4329;
const BASE = `http://127.0.0.1:${PUERTO}/`;
const fallas = [];
const errores = [];
const pedidos = [];
const afirmar = (c, m) => (console.log(`  ${c ? '✓' : '✗'} ${m}`), c || fallas.push(m), c);
const P = (n) => `[data-prueba="${n}"]`;

(async () => {
  const { preview } = await import('vite');
  const servidor = await preview({ root: RAIZ, logLevel: 'error', preview: { port: PUERTO, strictPort: true, host: '127.0.0.1' } });
  const navegador = await chromium.launch();
  let page;

  const perfil = async (opciones = {}) => {
    const ctx = await navegador.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block', permissions: ['clipboard-read', 'clipboard-write'], ...opciones });
    const p = await ctx.newPage();
    p.on('console', (m) => m.type() === 'error' && errores.push(`consola: ${m.text()}`));
    p.on('pageerror', (e) => errores.push(`página: ${e.message}`));
    p.on('request', (r) => pedidos.push(r.url()));
    return (page = p);
  };
  const listo = (p) => p.waitForFunction(() => window.__blocky && window.__blocky.estado, null, { timeout: 60000 });
  const grafo = (p) => p.evaluate(() => window.__blocky.estado().grafo);
  const avisoCon = (p, texto) =>
    p.waitForFunction((t) => [...document.querySelectorAll('.bl-aviso')].some((a) => a.textContent.includes(t)), texto, { timeout: 8000 }).then(() => true, () => false);
  const abrirPlanos = async (p, toque) => {
    await (toque ? p.tap(P('planos')) : p.click(P('planos')));
    await p.waitForSelector(`${P('modal-planos')}:not([hidden])`);
  };
  const estadoHoja = (p, texto) =>
    p.waitForFunction((t) => document.querySelector('[data-prueba="compartir-estado"]')?.textContent.includes(t), texto, { timeout: 8000 }).then(() => true, () => false);
  const enfocado = (p) => p.evaluate(() => document.activeElement?.getAttribute('data-prueba') ?? document.activeElement?.className ?? '');
  const captura = async (p, nombre) => {
    if (!process.env.CAPTURAS) return;
    fs.mkdirSync(CAPTURAS, { recursive: true });
    await p.screenshot({ path: path.join(CAPTURAS, `${nombre}.png`) });
  };

  try {
    console.log('1) Ratón, 1280 × 800: el vehículo abierto');
    const a = await perfil();
    await a.goto(`${BASE}?ejemplo=brazo`);
    await listo(a);
    const original = await grafo(a);
    await abrirPlanos(a);
    await a.click(P('enlace-abierto'));
    afirmar(await estadoHoja(a, 'Enlace copiado'), 'un clic copia y la hoja lo dice');
    const enlace = await a.evaluate(() => navigator.clipboard.readText());
    afirmar(enlace.startsWith(`${BASE}?guia=0#plano=1.`), `en el portapapeles queda la dirección del juego con el plano en el fragmento (${enlace.length} caracteres)`);
    afirmar((await a.inputValue(P('compartir-enlace'))) === enlace, 'el campo de la hoja trae el mismo enlace');
    const nota = await a.textContent(P('compartir-nota'));
    afirmar(/su nombre/.test(nota) && /No lleva la foto, la fecha/.test(nota), 'la hoja dice qué va dentro y qué no');
    afirmar(/Mide [\d.]+ de 32\.000 caracteres/.test(await a.textContent(P('compartir-tamano'))), 'y cuánto mide de cuánto');
    await captura(a, 'hoja-1280');

    console.log('2) Teclado: la tarjeta de un plano guardado');
    await a.keyboard.press('Escape');
    afirmar(await a.isHidden(P('compartir')), 'Esc cierra la hoja');
    afirmar(await a.isVisible(P('modal-planos')), 'y Planos sigue abierto');
    await a.fill(P('nombre-plano'), 'Mi brazo');
    await a.keyboard.press('Enter');
    await a.waitForSelector(P('enlace-plano'));
    await captura(a, 'planos-1280');
    await a.focus(P('cargar-plano'));
    for (let i = 0; i < 6 && (await enfocado(a)) !== 'enlace-plano'; i++) await a.keyboard.press('Tab');
    afirmar((await enfocado(a)) === 'enlace-plano', 'Tab llega a «Copiar enlace» de la tarjeta');
    await a.evaluate(() => navigator.clipboard.writeText(''));
    await a.keyboard.press('Enter');
    afirmar(await estadoHoja(a, 'Enlace copiado'), 'Intro copia el enlace de la tarjeta');
    const deTarjeta = await a.evaluate(() => navigator.clipboard.readText());
    afirmar(deTarjeta.includes('#plano=1.') && deTarjeta !== enlace, 'es el del plano «Mi brazo»');
    await a.evaluate(() => navigator.clipboard.writeText(''));
    afirmar((await enfocado(a)) === 'compartir-copiar', 'el foco queda en «Copiar»');
    await a.keyboard.press('Space');
    await a.waitForTimeout(200);
    afirmar((await a.evaluate(() => navigator.clipboard.readText())) === deTarjeta, 'Espacio en «Copiar» lo copia otra vez');
    await a.keyboard.press('Shift+Tab');
    afirmar((await enfocado(a)) === 'compartir-enlace', 'Mayús + Tab va al campo del enlace');
    await a.keyboard.press('Escape');
    afirmar((await enfocado(a)) === 'enlace-plano', 'al cerrar, el foco vuelve al botón de la tarjeta');

    console.log('3) Otro perfil abre el enlace');
    pedidos.length = 0;
    const b = await perfil();
    await b.goto(BASE);
    await listo(b);
    await b.waitForTimeout(300);
    const inicial = await grafo(b);
    await b.goto('about:blank');
    await b.goto(enlace);
    await listo(b);
    afirmar(await avisoCon(b, 'abierto desde un enlace'), 'avisa que se abrió desde un enlace');
    const abierto = await grafo(b);
    afirmar(JSON.stringify(abierto) === JSON.stringify(original), `el vehículo es idéntico: ${abierto.piezas.length} piezas, ${abierto.uniones.length} uniones y ${abierto.logica?.bloques.length} bloques de lógica`);
    afirmar(b.url() === BASE, `la dirección queda limpia (${b.url()})`);
    afirmar(!pedidos.some((u) => u.includes('plano=')), 'ningún pedido al servidor lleva el plano');
    await captura(b, 'abierto-1280');
    await b.keyboard.press('Control+z');
    await b.waitForTimeout(300);
    afirmar(JSON.stringify((await grafo(b)).piezas) === JSON.stringify(inicial.piezas), 'Deshacer vuelve a lo que había');

    console.log('4) Con un vehículo de la última vez y un plano con el mismo nombre');
    const c = await perfil();
    await c.goto(`${BASE}?ejemplo=cohete`);
    await listo(c);
    await abrirPlanos(c);
    await c.fill(P('nombre-plano'), original.nombre);
    await c.keyboard.press('Enter');
    await c.waitForSelector(P('enlace-plano'));
    await c.click('[data-accion="cerrar-planos"]');
    // Un vehículo distinto que solo está en el autoguardado (otro ejemplo no se guarda: hace falta un cambio).
    await c.goto(`${BASE}?ejemplo=carro`);
    await listo(c);
    await c.evaluate(() => window.__blocky.autoguardado.ya());
    await abrirPlanos(c);
    await c.fill(P('nombre-plano'), 'Temporal');
    await c.keyboard.press('Enter');
    await c.waitForFunction(() => document.querySelectorAll('[data-prueba="plano"]').length === 2);
    const borrar = c.locator('[data-prueba="plano"]', { hasText: 'Temporal' }).locator('[data-accion="borrar"]');
    await borrar.click();
    await borrar.click();
    await c.waitForFunction(() => document.querySelectorAll('[data-prueba="plano"]').length === 1);
    await c.evaluate(() => window.__blocky.autoguardado.ya());
    const ultima = await grafo(c);
    await c.goto('about:blank');
    await c.goto(enlace);
    await listo(c);
    afirmar(await avisoCon(c, 'Lo que tenías de la última vez quedó en Planos como «Temporal»'), 'avisa dónde quedó lo de la última vez');
    afirmar((await grafo(c)).nombre === `${original.nombre} (2)`, 'el recibido toma otro nombre: «Guardar» no pisará el que ya estaba');
    afirmar(await c.locator(P('recuperar')).count() === 0, 'no sale la hoja «Seguir con lo de la última vez»');
    await abrirPlanos(c);
    const nombres = await c.locator(`${P('plano')} strong`).allTextContents();
    afirmar(nombres.length === 2 && nombres.includes('Temporal') && nombres.includes(original.nombre), `Planos tiene los dos (${nombres.join(', ')})`);
    await c.click('[data-accion="cerrar-planos"]');
    await c.keyboard.press('Control+z');
    await c.waitForTimeout(300);
    afirmar(JSON.stringify(await grafo(c)) === JSON.stringify(ultima), 'Deshacer también vuelve a lo de la última vez');

    console.log('5) Enlaces rotos y pegado en una pestaña abierta');
    const d = await perfil();
    for (const [que, hash] of [['cortado', `#plano=${enlace.split('#plano=')[1].slice(0, 200)}`], ['sin sentido', '#plano=%3Cscript%3E'], ['vacío', '#plano=']]) {
      await d.goto('about:blank');
      await d.goto(`${BASE}?guia=0${hash}`);
      await listo(d);
      afirmar(await avisoCon(d, 'No se pudo abrir el enlace: '), `${que}: avisa con su motivo`);
      afirmar((await grafo(d)).piezas.length === inicial.piezas.length, `${que}: el taller queda como al abrir`);
    }
    await d.goto(`${BASE}?ejemplo=carro`);
    await listo(d);
    await d.locator('[data-prueba="probar"] >> visible=true').first().click();
    await d.waitForFunction(() => document.querySelector('[data-modo="manejo"]'), null, { timeout: 20000 });
    await d.evaluate((h) => void (location.hash = h), enlace.split('#')[1]);
    await d.waitForFunction((n) => window.__blocky.estado().grafo.piezas.length === n, original.piezas.length, { timeout: 10000 }).catch(() => {});
    afirmar(JSON.stringify((await grafo(d)).piezas) === JSON.stringify(original.piezas), 'pegado en una pestaña abierta, en plena prueba: vuelve al taller con el vehículo');
    afirmar(!(await d.locator('[data-modo="manejo"]').count()) && !d.url().includes('plano='), 'en el taller y con la dirección limpia');

    console.log('6) Toque, 1024 × 1366');
    const t = await perfil({ viewport: { width: 1024, height: 1366 }, hasTouch: true, isMobile: true });
    await t.goto(`${BASE}?ejemplo=carro`);
    await listo(t);
    await abrirPlanos(t, true);
    await t.tap(P('guardar-plano'));
    await t.waitForSelector(P('enlace-plano'));
    const medida = await t.locator(P('enlace-plano')).boundingBox();
    afirmar(medida.height >= 44, `el botón de la tarjeta mide ${Math.round(medida.height)} px de alto (≥ 44)`);
    await captura(t, 'planos-1024');
    await t.tap(P('enlace-plano'));
    afirmar(await estadoHoja(t, 'Enlace copiado'), 'un toque en la tarjeta copia el enlace');
    await captura(t, 'hoja-1024');
    await t.tap('[aria-label="Cerrar Compartir"]');
    afirmar(await t.isHidden(P('compartir')), 'el ✕ cierra la hoja');
    await t.evaluate(() => Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new Error('no')) } }));
    await t.tap(P('enlace-abierto'));
    afirmar(await estadoHoja(t, 'no dejó copiar solo'), 'si el navegador no deja copiar, lo dice');
    await t.focus(P('compartir-enlace'));
    const sel = await t.evaluate(() => { const i = document.querySelector('[data-prueba="compartir-enlace"]'); return [i.selectionStart, i.selectionEnd, i.value.length]; });
    afirmar(sel[0] === 0 && sel[1] === sel[2] && sel[2] > 100, 'y el campo se selecciona entero al tocarlo');

    console.log('7) Nombres con HTML dentro');
    const malo = '<img src=x onerror="window.__xss=1">';
    const h = await perfil();
    const datos = await a.evaluate(async ({ malo }) => {
      const g = structuredClone(window.__blocky.estado().grafo);
      g.nombre = malo;
      g.piezas.forEach((p, i) => (p.nombre = `<img src=x>${i}`));
      g.logica.modos = ['<b>m</b>'];
      g.logica.bloques.forEach((b) => (b.nota = malo));
      const s = new Blob([JSON.stringify({ formato: 'blocky.vehiculo', version: 1, grafo: g })]).stream().pipeThrough(new CompressionStream('deflate-raw'));
      const bytes = new Uint8Array(await new Response(s).arrayBuffer());
      return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    }, { malo });
    await h.goto(`${BASE}?guia=0#plano=1.${datos}`);
    await listo(h);
    afirmar(await avisoCon(h, 'abierto desde un enlace'), 'se abre (un nombre es texto libre)');
    // La vista previa de una pieza que choca con otra lleva su nombre en el motivo.
    await h.click(P('pieza-bloque'));
    const motivos = [];
    for (let y = 120; y <= 700; y += 20) for (let x = 480; x <= 800; x += 20) {
      if (motivos.some((m) => m.includes('chocaría con'))) break;
      await h.mouse.move(x, y);
      motivos.push(await h.evaluate(() => document.querySelector('.bl-vista__motivo')?.textContent ?? ''));
    }
    afirmar(motivos.some((m) => m.includes('chocaría con <img')), 'el motivo de un choque enseña el nombre como texto');
    await h.keyboard.press('Escape');
    await h.click('[data-prueba="logica"]');
    await h.waitForTimeout(1200);
    await h.click('[data-prueba="logica"]');
    await abrirPlanos(h);
    await h.click(P('guardar-plano'));
    await h.waitForSelector(P('enlace-plano'));
    await h.click(P('enlace-plano'));
    await estadoHoja(h, 'Enlace copiado');
    await h.keyboard.press('Escape');
    await h.click('[data-accion="cerrar-planos"]');
    await h.locator('[data-prueba="probar"] >> visible=true').first().click();
    await h.waitForTimeout(2500);
    const xss = await h.evaluate(() => ({ corrio: !!window.__xss, img: document.querySelectorAll('img[src="x"]').length, b: [...document.querySelectorAll('b')].filter((x) => x.textContent === 'm').length }));
    afirmar(!xss.corrio && xss.img === 0 && xss.b === 0, `nada se vuelve HTML en Lógica, Planos, la hoja ni la prueba (${JSON.stringify(xss)})`);
  } catch (e) {
    fallas.push(e.message);
    console.error(e);
  } finally {
    const reales = errores.filter((e) => !/favicon/.test(e));
    if (reales.length) fallas.push(...reales);
    if (fallas.length && page) {
      fs.mkdirSync(CAPTURAS, { recursive: true });
      await page.screenshot({ path: path.join(CAPTURAS, 'falla.png') }).catch(() => {});
    }
    await navegador.close();
    await new Promise((r) => servidor.httpServer.close(r));
  }
  console.log(fallas.length ? `\nFALLA (${fallas.length}):\n- ${fallas.join('\n- ')}` : '\nPASA: compartir por enlace');
  process.exit(fallas.length ? 1 : 0);
})();
