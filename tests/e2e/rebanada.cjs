// Rebanada de punta a punta en Chromium (Playwright): armar el carro, ver stats y vista previa, probar,
// manejar, volver intacto, guardar y cargar el plano. En laptop (1280 × 800, ratón y teclado) y en teléfono
// (390 × 844, toque emulado). Capturas en tests/capturas/. Uso: npm run capturas
const { chromium } = require('playwright');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { puntoDePieza } = require('./f9-hojas.cjs');

const RAIZ = path.resolve(__dirname, '..', '..');
const CAPTURAS = path.join(RAIZ, 'tests', 'capturas');
const PUERTO = 4179;
const URL_JUEGO = `http://localhost:${PUERTO}/`;
const resultados = { laptop: {}, telefono: {}, errores: [] };

function esperar(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function afirmar(cond, msg) {
  if (!cond) throw new Error('FALLA: ' + msg);
  console.log('  ✓ ' + msg);
}

async function servir() {
  const p = spawn(process.execPath, [path.join(RAIZ, 'node_modules', 'vite', 'bin', 'vite.js'), 'preview', '--port', String(PUERTO), '--strictPort'], { cwd: RAIZ, stdio: 'pipe' });
  for (let i = 0; i < 50; i++) {
    try {
      const r = await fetch(URL_JUEGO);
      if (r.ok) return p;
    } catch {}
    await esperar(200);
  }
  throw new Error('vite preview no arrancó');
}

/**
 * BL-MJ-16: en el teléfono vertical (clase CV) la paleta se esconde mientras hay algo elegido (barra-contextual.css), y desde
 * BL-T11-DEUDA (ES3) la pieza recién colocada queda elegida. Antes de tocar un botón de la paleta se suelta lo elegido como lo haría el
 * jugador: con la «✕» de la placa o del panel (F20: sale una sola vez) cuando se ve. Devuelve true si ya no hace falta tocar el botón. Con la hoja «Colocar pieza» abierta en CV la placa no se ve y no hay otro control
 * táctil para soltar (defecto anotado en la entrega de BL-MJ-16): ahí se usa Esc para que el resto del recorrido siga comprobando lo suyo.
 */
let avisoSinSoltar = false;
async function paletaALaVista(page, sel) {
  const boton = page.locator(sel).first();
  const enPaleta = await boton.evaluate((el) => !!el.closest('.bl-paleta'), null, { timeout: 2000 }).catch(() => false);
  if (!enPaleta) return false;
  const enLaMano = (await boton.getAttribute('aria-pressed', { timeout: 500 }).catch(() => null)) === 'true';
  for (let i = 0; i < 4 && !(await boton.isVisible()); i++) {
    if (await page.isVisible(':is([data-prueba="ctx-soltar"], [data-prueba="panel-soltar"]):visible').catch(() => false)) await page.tap(':is([data-prueba="ctx-soltar"], [data-prueba="panel-soltar"]):visible');
    else {
      if (!avisoSinSoltar) console.log('  ⚠ defecto (teléfono vertical): con la hoja «Colocar pieza» abierta no hay control táctil para soltar lo elegido; se usa Esc');
      avisoSinSoltar = true;
      await page.focus('#bl-lienzo').catch(() => undefined);
      await page.keyboard.press('Escape');
    }
    await esperar(200);
  }
  // Esc suelta también la pieza de la mano: si se iba a tocar su botón para soltarla, ya está suelta y no se toca (se volvería a tomar).
  return enLaMano && (await boton.getAttribute('aria-pressed', { timeout: 500 }).catch(() => null)) !== 'true';
}

/**
 * BL-MJ-2: al recargar con algo autoguardado sale la hoja «Seguir con lo de la última vez · Empezar de cero». En el teléfono tapa la
 * lista de Planos, así que se responde como el jugador: «Seguir» (el foco ya está ahí). Después se carga el plano, que la reemplaza igual.
 */
async function responderRecuperar(page, tactil) {
  const hoja = page.locator('[data-prueba="recuperar"]');
  try {
    await hoja.waitFor({ state: 'visible', timeout: 3000 });
  } catch {
    return;
  }
  const seguir = page.locator('[data-accion="recuperar-seguir"]');
  if (tactil) await seguir.tap();
  else await seguir.click();
  await hoja.waitFor({ state: 'hidden', timeout: 3000 });
  console.log('  ✓ hoja «Seguir con lo de la última vez» respondida con «Seguir»');
}

function crearKit(page, nombre, tactil) {
  let n = 0;
  const kit = {
    async captura(paso) {
      n++;
      const archivo = `${nombre}-${String(n).padStart(2, '0')}-${paso}.jpg`;
      await esperar(250);
      await page.screenshot({ path: path.join(CAPTURAS, archivo), type: 'jpeg', quality: 82 });
      console.log('  📷 ' + archivo);
    },
    estado: () => page.evaluate(() => window.__blocky.estado()),
    enPantalla: (uid, punto) => page.evaluate(([u, p]) => window.__blocky.enPantalla(u, p), [uid, punto]),
    suelo: (x, z) => page.evaluate(([a, b]) => window.__blocky.escena.aPantalla([a, 0, b]), [x, z]),
    async tocar(sel) {
      if (!tactil) return page.click(sel);
      if (await paletaALaVista(page, sel)) return;
      // Si algo queda fuera de la pantalla se avisa (cuenta como falla) y se pulsa igual, para que el resto del recorrido siga comprobando lo suyo.
      // BL-T9-CIERRE arregló «Probar ▶» fuera de los 390 px (distribucion.css, via.css).
      const fuera = await page.locator(sel).first().evaluate((el) => {
        // La tira de piezas del teléfono se desplaza de lado: el dedo la corre hasta la pieza antes de tocarla (BL-T9-CIERRE).
        el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        const r = el.getBoundingClientRect();
        return r.right > innerWidth + 1 || r.left < -1 || r.bottom > innerHeight + 1 || r.top < -1;
      });
      if (!fuera) return page.tap(sel);
      resultados.errores.push(`fuera de la pantalla en el teléfono: ${sel}`);
      console.log(`  ⚠ ${sel} queda fuera de la pantalla: se pulsa con un evento`);
      await page.locator(sel).first().dispatchEvent('click');
    },
    async apuntar(p) {
      if (tactil) await page.touchscreen.tap(p.x, p.y);
      else await page.mouse.move(p.x, p.y, { steps: 3 });
      await esperar(120);
    },
    /** F9: tocar una pieza la elige (sin herramienta abierta); se espera a que la cámara termine de encuadrarla. */
    async elegir(p) {
      // La pieza en la mano se suelta antes (Esc, o tocar otra vez su botón de la paleta): sin herramienta, tocar elige.
      if (await page.locator('.bl-paleta .bl-herramienta--activa').count()) {
        if (tactil) {
          // En el teléfono vertical la paleta puede estar escondida con algo elegido: primero se suelta (BL-MJ-16).
          await paletaALaVista(page, '.bl-paleta .bl-herramienta--activa');
          if (await page.isVisible('.bl-paleta .bl-herramienta--activa')) await page.tap('.bl-paleta .bl-herramienta--activa');
        }
        else await page.keyboard.press('Escape');
        await esperar(150);
      }
      // Con un uid se busca, ya sin la pieza en la mano, un punto de esa pieza que el rayo alcanza (puntoDePieza de f9-hojas.cjs).
      if (typeof p === 'string') p = (await puntoDePieza(page, p)) ?? (await page.evaluate((u) => window.__blocky.enPantalla(u), p));
      if (tactil) await page.touchscreen.tap(p.x, p.y);
      else await page.mouse.click(p.x, p.y);
      await esperar(700);
    },
    async aplicar(p) {
      if (tactil) {
        // «Colocar» está en la barra de la mano y, con «Colocar libre», en la hoja: se toca el que se ve.
        const colocar = page.locator('[data-prueba="confirmar"] >> visible=true').first();
        if (await colocar.count()) await colocar.tap();
      } else {
        await page.mouse.click(p.x, p.y);
      }
      await esperar(150);
    },
    /** Arrastre de un dedo (CDP) o del ratón, para girar la cámara. */
    async arrastrar(desde, hasta, pasos = 12) {
      if (!tactil) {
        await page.mouse.move(desde.x, desde.y);
        await page.mouse.down();
        for (let i = 1; i <= pasos; i++) await page.mouse.move(desde.x + ((hasta.x - desde.x) * i) / pasos, desde.y + ((hasta.y - desde.y) * i) / pasos);
        await page.mouse.up();
        return;
      }
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: desde.x, y: desde.y, id: 1 }] });
      for (let i = 1; i <= pasos; i++) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: desde.x + ((hasta.x - desde.x) * i) / pasos, y: desde.y + ((hasta.y - desde.y) * i) / pasos, id: 1 }] });
        await esperar(16);
      }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await cdp.detach();
    },
  };
  return kit;
}

async function colocar(kit, page, tipo, punto, esperado) {
  const antes = (await kit.estado()).grafo.piezas.length;
  await kit.apuntar(punto);
  let e = await kit.estado();
  afirmar(e.candidata && e.candidata.valida, `candidata válida para ${tipo} en ${esperado}`);
  const vp = await page.locator('[data-prueba="mano"]').isVisible(); // F16: la barra de la mano reemplaza la vista previa de colocar
  afirmar(vp, 'la barra de la mano se ve al pasar la candidata');
  await kit.aplicar(punto);
  e = await kit.estado();
  afirmar(e.grafo.piezas.length === antes + 1, `${tipo} colocada (${e.grafo.piezas.length} piezas)`);
  return e;
}

async function construir(kit, page, tactil) {
  // Chasis 2 × 3 de bloques: el primero va al suelo; los demás, a puntos de unión visibles.
  await kit.tocar('[data-prueba="pieza-bloque"]');
  const p0 = await kit.suelo(-0.25, 0.5);
  await kit.apuntar(p0);
  await kit.captura('candidata-primer-bloque');
  await kit.aplicar(p0);
  afirmar((await kit.estado()).grafo.piezas.length === 1, 'primer bloque en el suelo');
  await colocar(kit, page, 'bloque', await kit.enPantalla('b1', 'x+'), 'b1.x+');
  await colocar(kit, page, 'bloque', await kit.enPantalla('b1', 'z-'), 'b1.z-');
  await colocar(kit, page, 'bloque', await kit.enPantalla('b2', 'z-'), 'b2.z-');
  await colocar(kit, page, 'bloque', await kit.enPantalla('b3', 'z-'), 'b3.z-');
  await kit.apuntar(await kit.enPantalla('b4', 'z-'));
  await kit.captura('vista-previa-bloque');
  await kit.aplicar(await kit.enPantalla('b4', 'z-'));
  let e = await kit.estado();
  afirmar(e.grafo.piezas.length === 6, 'chasis de 6 bloques');
  afirmar(e.grafo.uniones.length === 7, `chasis con 7 uniones fijas (tiene ${e.grafo.uniones.length})`);
  await kit.captura('chasis');

  // Ruedas del lado izquierdo (+X), que se ven desde la cámara inicial.
  await kit.tocar('[data-prueba="pieza-rueda"]');
  await kit.apuntar(await kit.enPantalla('b2', 'x+'));
  await kit.captura('vista-previa-rueda');
  await kit.aplicar(await kit.enPantalla('b2', 'x+'));
  afirmar((await kit.estado()).grafo.piezas.length === 7, 'rueda delantera izquierda');
  await colocar(kit, page, 'rueda', await kit.enPantalla('b6', 'x+'), 'b6.x+');

  // Girar la cámara para ver el lado derecho (−X).
  const vp = page.viewportSize();
  await kit.arrastrar({ x: vp.width * 0.5, y: vp.height * 0.3 }, { x: vp.width * 0.5 - vp.height * 0.5, y: vp.height * 0.3 }, 16);
  await esperar(600);
  await kit.captura('camara-girada');
  await colocar(kit, page, 'rueda', await kit.enPantalla('b1', 'x-'), 'b1.x-');
  await colocar(kit, page, 'rueda', await kit.enPantalla('b5', 'x-'), 'b5.x-');
  e = await kit.estado();
  afirmar(e.grafo.uniones.filter((u) => u.tipo === 'bisagra').length === 4, '4 ruedas en bisagra (D-5)');

  // Motor y batería arriba.
  await kit.tocar('[data-prueba="pieza-motor-electrico"]');
  await kit.apuntar(await kit.enPantalla('b3', 'y+'));
  await kit.captura('vista-previa-motor');
  await kit.aplicar(await kit.enPantalla('b3', 'y+'));
  await colocar(kit, page, 'bateria', (await (async () => {
    await kit.tocar('[data-prueba="pieza-bateria"]');
    return kit.enPantalla('b4', 'y+');
  })()), 'b4.y+');
  e = await kit.estado();
  afirmar(e.hoja.potencia.valor === null, 'sin cable, la potencia sale «—» con motivo: ' + e.hoja.potencia.motivo);
  await kit.captura('motor-sin-energia');

  // Cable: batería → motor, con vista previa del balance.
  const motor = e.grafo.piezas.find((p) => p.tipo === 'motor-electrico').uid;
  const bat = e.grafo.piezas.find((p) => p.tipo === 'bateria').uid;
  // F9: Cable es una pestaña de Conectar; se abre desde la barra de la batería elegida.
  // Se toca un punto de la batería que el rayo alcanza (el centro de su caja puede caer sobre el motor de al lado).
  await kit.elegir(bat);
  await kit.tocar('[data-prueba="ctx-conectar"]');
  await kit.tocar('[data-prueba="hoja-pestana-cable"]');
  const pb = await kit.enPantalla(bat);
  await kit.apuntar(pb);
  await kit.aplicar(pb);
  const pm = await kit.enPantalla(motor);
  await kit.apuntar(pm);
  await kit.captura('vista-previa-cable');
  await kit.aplicar(pm);
  e = await kit.estado();
  afirmar(e.grafo.cables.length === 1, 'batería cableada al motor');
  afirmar(e.hoja.potencia.valor === 8000, 'potencia 8000 W tras cablear');
  afirmar(e.hoja.velocidadMax.valor > 30, `velocidad máxima estimada ${Math.round(e.hoja.velocidadMax.valor)} km/h`);
  // El ✕ de la placa suelta lo elegido y la hoja de Conectar se cierra con ella.
  await kit.tocar(':is([data-prueba="ctx-soltar"], [data-prueba="panel-soltar"]):visible');
  if (tactil) {
    await page.locator('.bl-stats__titulo >> visible=true').first().dispatchEvent('click');
  }
  await kit.captura('carro-armado-stats');
  if (tactil) await page.locator('.bl-stats__titulo >> visible=true').first().dispatchEvent('click');
  // Toda cifra en pantalla lleva unidad y su línea de qué la mueve.
  // No todas lo llevan en `data-mueve`: Fricción y Rebote lo dicen a la vista, y Masa a flote y Calado en `.bl-cifra__que`, con la unidad dentro del valor.
  const sinUnidad = await page.evaluate(() =>
    [...document.querySelectorAll('.bl-cifra')]
      .filter((c) => {
        const unidad = c.querySelector('.bl-cifra__unidad')?.textContent?.trim() || /\d\s+[^\d\s]+$/.test(c.querySelector('.bl-cifra__valor')?.textContent?.trim() ?? '');
        const mueve = c.getAttribute('data-mueve') || c.querySelector('.bl-cifra__mueve')?.textContent?.trim() || c.querySelector('.bl-cifra__que')?.textContent?.trim();
        return !unidad || !mueve;
      })
      .map((c) => c.outerHTML.slice(0, 400)),
  );
  if (sinUnidad.length) console.log(sinUnidad.join('\n'));
  afirmar(sinUnidad.length === 0, 'toda cifra del panel tiene unidad y «qué la mueve»');
  return e;
}

async function manejar(kit, page, tactil, res) {
  const antes = JSON.stringify((await kit.estado()).grafo);
  await kit.tocar('[data-prueba="probar"]');
  await esperar(500);
  let e = await kit.estado();
  afirmar(e.modo === 'manejo', 'modo manejo');
  await kit.captura('prueba-inicio');
  if (!tactil) {
    await page.keyboard.down('KeyW');
    await esperar(3000);
    e = await kit.estado();
    await kit.captura('manejo-acelerando');
    await page.keyboard.down('KeyD');
    await esperar(1500);
    await page.keyboard.up('KeyD');
    await page.keyboard.up('KeyW');
  } else {
    const j = await page.locator('[data-prueba="joystick"]').boundingBox();
    const c = { x: j.x + j.width / 2, y: j.y + j.height / 2 };
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: c.x, y: c.y, id: 7 }] });
    for (let i = 0; i < 180; i++) {
      const dx = i > 120 ? 40 : 0;
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: c.x + dx + (i % 2), y: c.y - 60, id: 7 }] });
      await esperar(16);
      if (i === 70) {
        e = await kit.estado();
        await kit.captura('manejo-joystick');
      }
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
  }
  const vel = e.telemetria.velocidadKmh;
  // Con render por CPU (~10 FPS) la física va más lenta que el reloj (máx. 4 pasos por cuadro): el umbral es bajo a propósito.
  afirmar(vel > 8, `acelera: ${vel.toFixed(1)} km/h`);
  // FPS durante 3 s.
  await esperar(3000);
  e = await kit.estado();
  res.fps = e.fps;
  res.velocidadKmh = Math.round(vel * 10) / 10;
  res.energiaWh = Math.round(e.balance.cargaTotalWh * 10) / 10;
  afirmar(e.balance.cargaTotalWh < 500, `gasta energía: quedan ${res.energiaWh} Wh`);
  console.log(`  FPS medidos: ${e.fps}`);
  const hud = await page.evaluate(() => [...document.querySelectorAll('.bl-hud .bl-cifra')].map((c) => c.textContent.replace(/\s+/g, ' ').trim()));
  console.log('  HUD: ' + hud.join(' | '));
  afirmar(hud.some((t) => t.includes('km/h')) && hud.some((t) => t.includes('Wh')) && hud.some((t) => t.includes('FPS')), 'HUD con km/h, Wh y FPS');
  await kit.captura('manejo-hud');
  await kit.tocar('[data-prueba="volver"]');
  await esperar(400);
  e = await kit.estado();
  afirmar(e.modo === 'taller', 'de vuelta en el taller');
  // D-121: si el carro choca, el daño de la prueba entra al taller como un paso que se deshace; todo lo demás vuelve igual.
  const sinDano = (g) => JSON.stringify({ ...g, piezas: g.piezas.map(({ dano: _d, ...p }) => p) });
  afirmar(sinDano(e.grafo) === sinDano(JSON.parse(antes)), 'el vehículo vuelve intacto, sin contar el daño de la prueba (D-11, D-121)');
  await kit.captura('vuelta-al-taller');
}

async function planos(kit, page, tactil) {
  await kit.tocar('[data-prueba="planos"]');
  await page.fill('[data-prueba="nombre-plano"]', 'Carro T0');
  await kit.tocar('[data-prueba="guardar-plano"]');
  await page.waitForSelector('[data-prueba="plano"]');
  await kit.captura('plano-guardado');
  await kit.tocar('[data-accion="cerrar-planos"]');
  const guardado = JSON.stringify((await kit.estado()).grafo);

  // Cambiar el vehículo (quitar una rueda) y luego cargar el plano.
  const e = await kit.estado();
  const rueda = e.grafo.piezas.find((p) => p.tipo === 'rueda').uid;
  // F9: Quitar es una acción de la barra de lo elegido (un paso de deshacer).
  await kit.elegir(await kit.enPantalla(rueda));
  await kit.captura('barra-quitar');
  await kit.tocar('[data-prueba="ctx-quitar"]');
  await esperar(150);
  afirmar((await kit.estado()).grafo.piezas.length === 11, 'rueda quitada');

  // Recargar la página: el plano sigue en IndexedDB.
  await page.reload();
  await page.waitForFunction(() => window.__blocky);
  await responderRecuperar(page, tactil);
  await kit.tocar('[data-prueba="planos"]');
  await page.waitForSelector('[data-prueba="plano"]');
  await kit.captura('lista-planos-tras-recargar');
  await kit.tocar('[data-prueba="cargar-plano"]');
  await esperar(400);
  afirmar(JSON.stringify((await kit.estado()).grafo) === guardado, 'el plano cargado es igual al guardado');
  await kit.captura('plano-cargado');
}

async function correr(browser, nombre, opciones, tactil) {
  console.log(`\n== ${nombre} ==`);
  const ctx = await browser.newContext(opciones);
  const page = await ctx.newPage();
  await require('./en-piezas.cjs')(page); // F20: la paleta a la vista
  page.on('pageerror', (e) => resultados.errores.push(`${nombre}: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') resultados.errores.push(`${nombre} consola: ${m.text()}`);
  });
  await page.goto(URL_JUEGO);
  await page.waitForFunction(() => window.__blocky, null, { timeout: 30000 });
  const kit = crearKit(page, nombre, tactil);
  await kit.captura('taller-vacio');
  await construir(kit, page, tactil);
  await manejar(kit, page, tactil, resultados[nombre]);
  await planos(kit, page, tactil);
  await ctx.close();
}

(async () => {
  fs.mkdirSync(CAPTURAS, { recursive: true });
  for (const f of fs.readdirSync(CAPTURAS)) if (f.endsWith('.jpg')) fs.unlinkSync(path.join(CAPTURAS, f));
  const servidor = await servir();
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  let ok = true;
  try {
    await correr(browser, 'laptop', { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 }, false);
    await correr(browser, 'telefono', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, true);
  } catch (e) {
    ok = false;
    console.error(e);
  } finally {
    await browser.close();
    servidor.kill();
  }
  console.log('\nResultados:', JSON.stringify(resultados, null, 2));
  fs.writeFileSync(path.join(CAPTURAS, 'resultados.json'), JSON.stringify(resultados, null, 2));
  if (!ok || resultados.errores.length) process.exit(1);
})();
