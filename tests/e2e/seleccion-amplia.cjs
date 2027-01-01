// F10 (BL-T10-SELECCION, D-93, `Seleccion.md` v3 S12–S16) de punta a punta en Chromium (Playwright), sobre la app entera:
// elegir por caja las dos ruedas delanteras (la caja toca la rueda sin encerrarla; la segunda suma), copiar, pegar sobre el chasis (el fantasma sigue
// la superficie y un clic o un toque lo pone; un solo Deshacer lo quita), elegir todo y duplicar; el menú del vacío; «Guardar como pieza» emite
// `bl:guardar-como-pieza` con los uids de lo elegido.
// Tamaños: 1280 × 800 con ratón y teclado (Mayús + arrastrar, Ctrl + C / V / A / D, clic derecho y Mayús + F10); 1024 × 1366 (iPad Air 13" vertical)
// con el dedo (mantener 0,4 s en vacío, «Por caja», botones de la barra). Capturas en tests/capturas/seleccion-amplia/.
// Uso: npm run seleccion-amplia   (levanta Vite en modo dev; no corre en el CI)
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..');
const CAPTURAS = path.join(RAIZ, 'tests', 'capturas', 'seleccion-amplia');
const PUERTO = 4243;
const BASE = `http://127.0.0.1:${PUERTO}/`;
const fallas = [];
const errores = [];
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

function afirmar(cond, msg) {
  if (!cond) {
    fallas.push(msg);
    console.log('  ✗ ' + msg);
  } else console.log('  ✓ ' + msg);
}

const TAMANOS = [
  { id: 'laptop-1280x800', w: 1280, h: 800, tactil: false },
  { id: 'ipad-1024x1366', w: 1024, h: 1366, tactil: true },
];

async function recorrido(navegador, t) {
  console.log(`\n— ${t.id} (${t.tactil ? 'dedo' : 'ratón y teclado'}) —`);
  const ctx = await navegador.newContext({ viewport: { width: t.w, height: t.h }, hasTouch: t.tactil, isMobile: t.tactil, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errores.push(`${t.id}: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && errores.push(`${t.id} consola: ${m.text()}`));
  let n = 0;
  const captura = async (paso) => {
    n++;
    await esperar(250);
    const archivo = `${t.id}-${String(n).padStart(2, '0')}-${paso}.png`;
    await page.screenshot({ path: path.join(CAPTURAS, archivo) });
    console.log('  📷 ' + archivo);
  };
  const estado = () => page.evaluate(() => window.__blocky.estado());
  const elegidas = async () => {
    const s = (await estado()).seleccion.seleccion;
    return s.tipo === 'nada' ? [] : s.tipo === 'pieza' ? [s.pieza] : s.piezas;
  };
  const pos = (u) => page.evaluate((x) => window.__blocky.enPantalla(x), u);
  const centro = () => page.evaluate(() => window.__blocky.escena.aPantalla([0, 0.25, 0]));
  /**
   * Una caja baja que toca la pieza por su lado de afuera (izquierda o derecha en pantalla, según de qué lado del centro del vehículo quede): empieza `d` px
   * afuera, en vacío (`q`), y termina dentro de la pieza, 20 px más afuera que su centro (`p`): la toca, no la encierra ni llega a la vecina.
   */
  const afuera = async (u, d) => {
    const c0 = await pos(u);
    const c1 = await centro();
    const lado = c0.x >= c1.x ? 1 : -1;
    const p = { x: c0.x + lado * 20, y: c0.y + 6 };
    return { p, q: { x: c0.x + lado * d, y: c0.y - 6 } };
  };
  const vacio = (x, y) => page.evaluate(([x, y]) => window.__blocky.escena.raycastPiezas(x, y) === null, [x, y]);
  const cdp = t.tactil ? await ctx.newCDPSession(page) : null;
  const dedo = async (tipo, x, y) => cdp.send('Input.dispatchTouchEvent', { type: tipo, touchPoints: tipo === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
  /** Arrastra de q a p (por el medio), con el ratón (Mayús si `sumar`) o el dedo; `mantener`: el dedo se queda quieto 0,6 s antes. */
  const arrastrar = async (q, p, op = {}) => {
    if (t.tactil) {
      await dedo('touchStart', q.x, q.y);
      if (op.mantener) await esperar(600);
      for (let i = 1; i <= 8; i++) {
        await dedo('touchMove', q.x + ((p.x - q.x) * i) / 8, q.y + ((p.y - q.y) * i) / 8);
        await esperar(16);
        if (i === 6 && op.foto) await captura(op.foto);
      }
      await dedo('touchEnd');
    } else {
      if (op.sumar) await page.keyboard.down('Shift');
      await page.mouse.move(q.x, q.y);
      await page.mouse.down();
      for (let i = 1; i <= 8; i++) {
        await page.mouse.move(q.x + ((p.x - q.x) * i) / 8, q.y + ((p.y - q.y) * i) / 8);
        if (i === 6 && op.foto) await captura(op.foto);
      }
      await page.mouse.up();
      if (op.sumar) await page.keyboard.up('Shift');
    }
    await esperar(350);
  };
  const tocarSel = async (sel) => {
    const l = page.locator(`${sel} >> visible=true`).first();
    if (t.tactil) await l.tap();
    else await l.click();
    await esperar(300);
  };
  const tecla = async (k) => {
    await page.evaluate(() => document.activeElement?.blur());
    await page.keyboard.press(k);
    await esperar(300);
  };
  /** Mantener el dedo quieto en un punto vacío (sin arrastrar), o clic derecho con el ratón: el menú del vacío. */
  const menuVacio = async (x, y) => {
    if (t.tactil) {
      await dedo('touchStart', x, y);
      await esperar(600);
      await dedo('touchEnd');
    } else await page.mouse.click(x, y, { button: 'right' });
    await esperar(300);
  };

  await page.goto(BASE);
  await page.waitForFunction(() => !!window.__blocky?.f10, null, { timeout: 60000 });
  // El escucha del puente con «Mis piezas» (BL-T10-MISPIEZAS lo oye en la app; aquí solo se registra lo que llega).
  await page.evaluate(() => {
    window.__guardadas = [];
    document.addEventListener('bl:guardar-como-pieza', (e) => window.__guardadas.push(e.detail));
  });
  await page.evaluate(async () => {
    const ej = await import('/src/contratos/ejemplos/index.ts');
    window.__blocky.f10.abrirGrafo(structuredClone(ej.CARRO_EJEMPLO));
  });
  await esperar(500);
  await tecla('Home');
  await esperar(800);
  // Vista de arriba (5): las dos ruedas delanteras se ven enteras a los lados del chasis, sin nada detrás.
  await tecla('Digit5');
  await esperar(1500);
  await captura('carro');
  const piezas0 = (await estado()).grafo.piezas.length;

  // 1. Por caja la rueda delantera izquierda (r1): la caja empieza en vacío y llega hasta el centro de la rueda (la toca, no la encierra).
  {
    // En el iPad vertical el árbol cubre la izquierda (F20) y el carro se encuadra en lo que queda: la caja empieza entre el árbol y la rueda.
    const { p, q } = await afuera('r1', t.tactil ? 90 : 120);
    afirmar(await vacio(q.x, q.y), `la caja empieza en vacío (${Math.round(q.x)}, ${Math.round(q.y)})`);
    if (t.tactil) {
      // Con el dedo: mantener 0,4 s en vacío y arrastrar.
      await arrastrar(q, p, { mantener: true, foto: 'caja-r1' });
    } else await arrastrar(q, p, { sumar: true, foto: 'caja-r1' });
    const e = await elegidas();
    afirmar(e.length === 1 && e[0] === 'r1', `la caja que toca la rueda r1 sin encerrarla elige solo r1: ${e.join(', ')}`);
    afirmar(!e.includes('r2'), 'la caja no elige lo que no toca (r2)');
  }
  const camara = await page.evaluate(() => window.__blocky.escena.orbita.enabled);
  afirmar(camara === true, 'al soltar la caja, la cámara vuelve a orbitar');

  // 2. La otra rueda delantera (r2) se suma: con Mayús (ratón) o con «Elegir más» encendido y «Por caja» (dedo).
  {
    if (t.tactil) {
      await tocarSel('[data-prueba="ctx-elegirMas"]');
      afirmar(await page.locator('[data-prueba="ctx-elegirCaja"] >> visible=true').count(), 'con «Elegir más», «Por caja» y «Elegir todo» están a la vista en la barra (S6)');
      await captura('elegir-mas');
      await tocarSel('[data-prueba="ctx-elegirCaja"]');
    }
    // F20: el panel derecho mide más; a 120 px el arrastre empezaba encima de él y no en la escena.
    const { p, q } = await afuera('r2', t.tactil ? 90 : 100);
    await arrastrar(q, p, { sumar: !t.tactil });
    if (t.tactil) await tocarSel('[data-prueba="ctx-elegirMas"]');
    const e = await elegidas();
    afirmar(e.length === 2 && e.includes('r1') && e.includes('r2'), `las dos ruedas delanteras, y solo ellas, elegidas (sumar): ${e.join(', ')}`);
    await captura('dos-ruedas');
  }

  // 3. Copiar (Ctrl + C o el botón de la barra) y Pegar sobre el chasis: el fantasma sigue la superficie; un clic o un toque lo pone.
  const copiadas = (await elegidas()).length;
  if (t.tactil) await tocarSel('[data-prueba="ctx-copiar"]');
  else await tecla('Control+KeyC');
  afirmar(await page.locator('[data-prueba="ctx-pegar"] >> visible=true').count(), 'con algo copiado, «Pegar» sale en la barra (S15)');
  {
    if (t.tactil) await tocarSel('[data-prueba="ctx-pegar"]');
    else await tecla('Control+KeyV');
    afirmar(await page.evaluate(() => document.getElementById('bl-app').hasAttribute('data-pegando')), 'pegando: el taller espera dónde van (S16)');
    // Sobre el chasis, en la cara de arriba del motor: las ruedas (0,35 m de radio) asoman sobre el chasis y chocarían con las de atrás
    // si se apoyaran en los bloques; el fantasma lo dice («No cabe aquí: chocaría con Rueda») y en el motor sí caben.
    await esperar(1200); // la cámara termina de correrse hacia lo elegido
    const destino = await pos('m1');
    if (!t.tactil) {
      await page.mouse.move(destino.x - 4, destino.y);
      await page.mouse.move(destino.x, destino.y);
      await captura('pegando-fantasma');
      await page.mouse.click(destino.x, destino.y);
    } else await page.touchscreen.tap(destino.x, destino.y);
    await esperar(400);
    const s = await estado();
    afirmar(s.grafo.piezas.length === piezas0 + copiadas, `pegadas ${copiadas} piezas sobre el chasis: ${piezas0} → ${s.grafo.piezas.length}`);
    const nuevas = s.seleccion.seleccion.tipo === 'varias' ? s.seleccion.seleccion.piezas : [];
    afirmar(nuevas.length === copiadas && nuevas.every((u) => !['r1', 'r2', 'b1', 'b2'].includes(u)), `lo pegado queda elegido (uids nuevos: ${nuevas.join(', ')})`);
    const ys = s.grafo.piezas.filter((p) => nuevas.includes(p.uid)).map((p) => p.posicion[1]);
    afirmar(ys.length > 0 && ys.every((y) => y > 0.8), `lo pegado queda encima del chasis y del motor (Y ${ys.map((y) => y.toFixed(2)).join(', ')} m > 0,8 m)`);
    await captura('pegado');
    await tecla('Control+KeyZ');
    afirmar((await estado()).grafo.piezas.length === piezas0, 'un solo Deshacer quita lo pegado');
    await tecla('Control+KeyY');
    afirmar((await estado()).grafo.piezas.length === piezas0 + copiadas, 'Rehacer lo devuelve');
  }

  // 4. Elegir todo (Ctrl + A, o el menú del vacío con el dedo) y Duplicar.
  {
    const total = (await estado()).grafo.piezas.length;
    if (t.tactil) {
      if (await page.locator('[data-prueba="panel-soltar"] >> visible=true').count()) await tocarSel('[data-prueba="panel-soltar"]'); // F20: la ✕ sale una sola vez, en el panel
      const c = await centro();
      let punto = { x: 120, y: t.h - 260 };
      for (const cand of [{ x: c.x, y: 220 }, { x: 120, y: t.h - 260 }, { x: c.x - 380, y: c.y + 300 }, { x: c.x, y: t.h - 200 }]) if ((await vacio(cand.x, cand.y)) && (await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.id === 'bl-lienzo', cand))) (punto = cand);
      await menuVacio(punto.x, punto.y);
      afirmar(await page.locator('[data-prueba="menu-vacio"]').isVisible(), 'mantener el dedo en vacío abre el menú del vacío (S14)');
      afirmar(await page.locator('[data-prueba="aro-vacio"]').isVisible(), 'un aro marca dónde se mantuvo el dedo');
      afirmar((await page.locator('[data-prueba="menu-vacio"] kbd').count()) === 0, 'con el dedo, el menú no muestra teclas');
      await captura('menu-vacio');
      await tocarSel('[data-prueba="menu-vacio-elegirTodo"]');
    } else await tecla('Control+KeyA');
    const e = await elegidas();
    afirmar(e.length === total, `elegir todo: ${e.length} de ${total} piezas`);
    const placa = await page.locator('[data-prueba="panel-nombre"]').innerText();
    // F20: lo dice la cabecera del panel; la placa no lo repite.
    afirmar(/Todo el vehículo/.test(placa), `la cabecera dice «Todo el vehículo» (${placa.split('\n')[0]})`);
    afirmar(await page.locator('[data-prueba="barra-contextual"]').evaluate((b) => b.closest('.bl-ctx-caja').hasAttribute('data-todo')), 'la barra lleva data-todo (S13)');
    await captura('todo');
    if (t.tactil) await tocarSel('[data-prueba="ctx-duplicar"]');
    else await tecla('Control+KeyD');
    afirmar((await estado()).grafo.piezas.length === total * 2, `duplicar todo: ${total} → ${(await estado()).grafo.piezas.length} piezas`);
    await captura('duplicado');
    await tecla('Control+KeyZ');
  }

  // 5. Menú del vacío con ratón (clic derecho) y con teclado (Mayús + F10).
  if (!t.tactil) {
    await tecla('Escape');
    const c = await centro();
    let punto = null;
    for (const cand of [{ x: c.x, y: 200 }, { x: 320, y: t.h - 120 }, { x: c.x + 250, y: t.h - 150 }]) if (!punto && (await vacio(cand.x, cand.y))) punto = cand;
    await menuVacio(punto.x, punto.y);
    afirmar(await page.locator('[data-prueba="menu-vacio"]').isVisible(), 'clic derecho en vacío abre el menú del vacío');
    const texto = await page.locator('[data-prueba="menu-vacio"]').innerText();
    afirmar(/Elegir todo/.test(texto) && /Elegir por caja/.test(texto) && /Pegar/.test(texto), `el menú: Elegir todo · Elegir por caja · Pegar (${texto.replace(/\n/g, ' ')})`);
    await captura('menu-vacio-raton');
    await page.keyboard.press('Escape');
    await esperar(200);
    afirmar(!(await page.locator('[data-prueba="menu-vacio"]').isVisible()), 'Esc cierra el menú del vacío');
    await tecla('Shift+F10');
    afirmar(await page.locator('[data-prueba="menu-vacio"]').isVisible(), 'Mayús + F10 abre el menú del vacío');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await esperar(300);
    afirmar(await page.evaluate(() => document.getElementById('bl-app').hasAttribute('data-caja-armada')), '«Elegir por caja» con el teclado arma la caja');
    await tecla('Escape');
    afirmar(!(await page.evaluate(() => document.getElementById('bl-app').hasAttribute('data-caja-armada'))), 'Esc desarma la caja');
  }

  // 6. «Guardar como pieza» (en «Más») emite el evento con los uids de lo elegido; nada más (lo guarda «Mis piezas»).
  {
    // Lo pegado (las dos ruedas) sigue elegido tras Deshacer el duplicado; si no, se elige todo desde «Más».
    if ((await elegidas()).length === 0) {
      if (t.tactil) {
        const m = await pos('m1');
        await page.touchscreen.tap(m.x, m.y);
        await esperar(300);
        await tocarSel('[data-prueba="ctx-mas"]');
        await tocarSel('[data-prueba="ctx-elegirTodo"]');
      } else await tecla('Control+KeyA');
    }
    const e = await elegidas();
    afirmar(e.length > 0, `hay algo elegido para guardar (${e.length} piezas)`);
    await tocarSel('[data-prueba="ctx-mas"]');
    await captura('mas-guardar');
    await tocarSel('[data-prueba="ctx-guardarComoPieza"]');
    const llegadas = await page.evaluate(() => window.__guardadas);
    const ultima = llegadas[llegadas.length - 1];
    afirmar(!!ultima && JSON.stringify([...ultima.piezas].sort()) === JSON.stringify([...e].sort()), `«Guardar como pieza» emite bl:guardar-como-pieza con los uids elegidos (${ultima ? ultima.piezas.join(', ') : 'nada'})`);
  }

  await ctx.close();
}

(async () => {
  fs.mkdirSync(CAPTURAS, { recursive: true });
  const { createServer } = await import('vite');
  const servidor = await createServer({ root: RAIZ, logLevel: 'error', server: { port: PUERTO, strictPort: true, host: '127.0.0.1' } });
  await servidor.listen();
  const navegador = await chromium.launch();
  try {
    for (const t of TAMANOS) await recorrido(navegador, t);
  } finally {
    await navegador.close();
    await servidor.close();
  }
  if (errores.length) {
    console.log('\nErrores de la página:');
    for (const e of errores) console.log('  ' + e);
  }
  console.log(fallas.length || errores.length ? `\n${fallas.length} fallas, ${errores.length} errores` : '\nTodo en verde');
  process.exit(fallas.length || errores.length ? 1 : 0);
})();
