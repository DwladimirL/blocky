// F10 (BL-T10-TECNICO, D-91, criterio 15) de punta a punta en Chromium (Playwright): el modo técnico. Se enciende con el interruptor de «Más» (apagado por
// defecto), se elige una rueda del carro de ejemplo, se escribe X = 812 mm y giro X = 7,5° (con teclado en el laptop; con el dedo y el teclado numérico propio
// en el iPad), se comprueba que cada valor queda al milímetro y a la décima, que el teclado del juego no ve las teclas de la hoja y que un Deshacer devuelve el
// cambio entero. Revisa zonas de toque de 44 px (teclas de 56 px, `--tecla-num`). Tamaños: 1280 × 800 con teclado y ratón; 1024 × 1366 (iPad Air 13" vertical)
// con toque. Capturas en tests/capturas/tecnico/.
//
// Hasta que el cierre de la tanda 5 enganche la hoja en `src/main.ts`, la prueba la monta sobre el juego real con el servidor de desarrollo de Vite (que sirve
// `src/` como módulos): su propio `ModeloVehiculo` con el carro de ejemplo y el interruptor en una caja «Más» de prueba. La escena 3D de fondo no sigue a ese
// modelo: la posición y el giro salen del modelo. Cuando `window.__blocky.tecnico` exista (lo expone el cierre), conviene pasar a él.
// Uso: node tests/e2e/tecnico.cjs   (sirve con `vite`; no corre en el CI)
const { chromium } = require('playwright');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..');
const CAPTURAS = path.join(RAIZ, 'tests', 'capturas', 'tecnico');
const PUERTO = 4237;
const URL_JUEGO = `http://localhost:${PUERTO}/`;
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

async function servir() {
  const p = spawn(process.execPath, [path.join(RAIZ, 'node_modules', 'vite', 'bin', 'vite.js'), '--port', String(PUERTO), '--strictPort'], { cwd: RAIZ, stdio: 'pipe' });
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(URL_JUEGO)).ok) return p;
    } catch {}
    await esperar(200);
  }
  throw new Error('vite no arrancó');
}

/** Monta la hoja técnica sobre el juego (ver arriba) y deja en `window.__tec` el modelo, la hoja y lo que avisa. */
async function montar(page) {
  await page.evaluate(async () => {
    const [{ PanelTecnico, htmlInterruptorTecnico }, { EditorTecnico }, { ModeloVehiculo }, { cargarCatalogo }, { CARRO_EJEMPLO }] = await Promise.all([
      import('/src/ui/modo-tecnico.ts'),
      import('/src/editor/modo-tecnico.ts'),
      import('/src/vehiculo/modelo.ts'),
      import('/src/catalogo/index.ts'),
      import('/src/contratos/ejemplos/index.ts'),
    ]);
    localStorage.removeItem('blocky.modoTecnico');
    // Desde el cierre de la tanda 5 la app trae su propia hoja (`__blocky.tecnico`); esta prueba mira el componente solo, así que la de la app se quita
    // (la app entera la recorre `tests/e2e/cierre-t10-t5.cjs`).
    window.__blocky?.tecnico?.panel.destruir();
    const modelo = new ModeloVehiculo(CARRO_EJEMPLO);
    const sel = { seleccion: { tipo: 'pieza', pieza: 'r1' } };
    const tec = { modelo, avisos: [], placa: null, previas: 0, teclasAlJuego: [] };
    const editor = new EditorTecnico(modelo, cargarCatalogo().obtener, sel);
    const panel = new PanelTecnico(document.body, editor, {
      alAviso: (t, ok) => tec.avisos.push([t, ok]),
      alPlaca: (t) => (tec.placa = t),
      alPrevia: (r) => r && tec.previas++,
    });
    modelo.alCambiar(() => panel.actualizar());
    // La caja «Más» de prueba con el interruptor (en el juego la pone la barra contextual).
    const mas = document.createElement('div');
    mas.className = 'bl-mas bl-tecnico';
    mas.style.cssText = 'left:12px;right:auto;top:auto;bottom:12px;width:280px;';
    mas.innerHTML = htmlInterruptorTecnico(false);
    mas.addEventListener('click', (e) => {
      if (!e.target.closest('[role=switch]')) return;
      panel.alternar();
      mas.innerHTML = htmlInterruptorTecnico(panel.encendido);
    });
    document.body.appendChild(mas);
    // Lo que llega al teclado del juego (la ventana, en burbuja, como `conectarTeclado`).
    window.addEventListener('keydown', (e) => tec.teclasAlJuego.push(e.code));
    tec.panel = panel;
    tec.r1 = () => {
      const p = modelo.vista.piezas.find((x) => x.uid === 'r1');
      return { posicion: p.posicion.slice(), rotacion: p.rotacion.slice() };
    };
    window.__tec = tec;
  });
}

const r1 = (page) => page.evaluate(() => window.__tec.r1());
const campo = (c) => `.bl-tecnico input[data-campo="${c}"]`;

async function recorrido(page, t) {
  const foto = (n) => page.screenshot({ path: path.join(CAPTURAS, `${t.id}-${n}.png`) });
  const tocar = async (sel) => {
    const l = page.locator(sel).first();
    if (t.tactil) await l.tap();
    else await l.click();
    await esperar(120);
  };
  await montar(page);
  await esperar(300);

  // T1: apagado por defecto, sin campos.
  afirmar(await page.locator('.bl-mas [role=switch][aria-checked=false]').count() === 1, 'T1: el interruptor está apagado por defecto');
  afirmar((await page.locator('.bl-tecnico[data-prueba=tecnico]').isVisible()) === false, 'T1: con el modo apagado no hay hoja técnica');
  await foto('1-apagado');

  // T2: encender.
  await tocar('.bl-mas [role=switch]');
  afirmar(await page.locator('.bl-mas [role=switch][aria-checked=true]').count() === 1, 'el interruptor queda encendido');
  afirmar(await page.locator('.bl-tecnico[data-tipo=pieza]').isVisible(), 'T2: la hoja técnica de la pieza se abre');
  afirmar((await page.locator('.bl-tecnico input[data-campo]').count()) === 6, 'T6: la rueda tiene posición y giro, sin fila Tamaño');
  afirmar((await page.inputValue(campo('posicionX'))) === '625', 'X se lee 625 mm');
  afirmar(await page.evaluate(() => localStorage.getItem('blocky.modoTecnico')) === '1', 'la preferencia se recuerda');
  await foto('2-encendido');

  // T4: escribir X = 812 mm.
  const antes = await r1(page);
  await tocar(campo('posicionX'));
  if (t.tactil) {
    afirmar(await page.locator('.bl-tecnum').isVisible(), 'con el dedo sale el teclado numérico propio');
    afirmar((await page.getAttribute(campo('posicionX'), 'inputmode')) === 'none', 'con el dedo el campo no abre el teclado del sistema');
    for (const k of ['8', '1', '2']) await tocar(`[data-tecla="${k}"]`);
  } else {
    afirmar((await page.getAttribute(campo('posicionX'), 'inputmode')) === 'decimal', 'con teclado el campo es inputmode="decimal"');
    await page.keyboard.type('812');
  }
  await esperar(150);
  afirmar(await page.locator(`${campo('posicionX')}.is-editando`).count() === 1, 'T4: el campo que se escribe tiene el anillo de foco');
  const placa = await page.evaluate(() => window.__tec.placa);
  afirmar(placa === 'X: 625 → 812 mm', `T4: la placa dice el cambio (${placa})`);
  afirmar((await page.evaluate(() => window.__tec.previas)) > 0, 'T4: hay vista previa mientras se escribe');
  afirmar(JSON.stringify(await r1(page)) === JSON.stringify(antes), 'la vista previa no cambia el modelo');
  await foto('3-escribiendo');
  if (t.tactil) await tocar('[data-tecla="aplicar"]');
  else await page.keyboard.press('Enter');
  await esperar(200);
  let ahora = await r1(page);
  afirmar(Math.abs(ahora.posicion[0] * 1000 - 812) <= 1, `la rueda queda en X = 812 mm ±1 (${ahora.posicion[0] * 1000})`);
  afirmar(ahora.posicion[1] === antes.posicion[1] && ahora.posicion[2] === antes.posicion[2], 'Y y Z no cambian');
  afirmar((await page.locator('.bl-tecnico .is-cambiado').count()) === 0, 'tras aplicar no queda nada marcado como escrito sin aplicar');

  // T5: fuera de rango no se aplica.
  await tocar(campo('posicionZ'));
  if (t.tactil) for (const k of ['1', '2', '0', '0', '0']) await tocar(`[data-tecla="${k}"]`);
  else await page.keyboard.type('12000');
  await esperar(150);
  afirmar(await page.locator(`${campo('posicionZ')}.is-mal`).count() === 1, 'T5: 12 000 mm marca el campo en rojo');
  const aviso = await page.locator('.bl-tecnico__aviso').textContent().catch(() => '');
  afirmar(/fuera del taller/.test(aviso), `T5: el aviso dice por qué (${aviso})`);
  await foto('4-fuera-de-rango');
  if (t.tactil) {
    await tocar('[data-tecla="aplicar"]');
    // Con el dedo, ⌫ hasta vaciar y volver a 500 deja el campo como estaba.
    for (let i = 0; i < 5; i++) await tocar('[data-tecla="borrar"]');
    for (const k of ['5', '0', '0']) await tocar(`[data-tecla="${k}"]`);
  } else {
    await page.keyboard.press('Enter');
    await page.keyboard.press('Escape');
  }
  await esperar(150);
  afirmar(Math.abs((await r1(page)).posicion[2] - antes.posicion[2]) < 1e-9, 'lo que sale de rango no se aplica');

  // Girar 7,5° en X.
  await tocar(campo('giroX'));
  if (t.tactil) for (const k of ['7', 'coma', '5']) await tocar(`[data-tecla="${k}"]`);
  else await page.keyboard.type('7,5');
  await esperar(150);
  await foto('5-giro');
  if (t.tactil) await tocar('[data-tecla="aplicar"]');
  else await page.keyboard.press('Enter');
  await esperar(200);
  ahora = await r1(page);
  afirmar(Math.abs(ahora.rotacion[0] - 7.5) <= 0.1, `el giro X queda en 7,5° ±0,1 (${ahora.rotacion[0]})`);
  afirmar((await page.inputValue(campo('giroX'))) === '7,5', 'el campo lee 7,5');
  afirmar(Math.abs(ahora.posicion[0] * 1000 - 812) <= 1, 'la posición escrita sigue en 812 mm');

  // ↑ suma 0,1° (con teclado) o +1 (con el dedo).
  await tocar(campo('giroX'));
  if (t.tactil) await tocar('[data-tecla="mas1"]');
  else await page.keyboard.press('ArrowUp');
  await esperar(100);
  afirmar((await page.inputValue(campo('giroX'))) === '7,6', '↑ / +1 suma 0,1°');
  if (t.tactil) await tocar('[data-tecla="menos1"]');
  else await page.keyboard.press('Escape');
  await esperar(100);
  afirmar((await page.inputValue(campo('giroX'))) === '7,5', 'Esc / −1 deja el valor que estaba');

  if (!t.tactil) {
    // Tab pasa de campo sin salir de la hoja; nada de la hoja llegó al teclado del juego.
    await page.keyboard.press('Tab');
    const foco = await page.evaluate(() => document.activeElement?.dataset?.campo ?? null);
    afirmar(foco === 'giroY', `Tab pasa al campo siguiente (${foco})`);
    const alJuego = await page.evaluate(() => window.__tec.teclasAlJuego);
    afirmar(alJuego.length === 0, `ninguna tecla de la hoja llegó al juego (${alJuego.join(', ')})`);
  } else {
    const chicas = await page.evaluate(() =>
      [...document.querySelectorAll('.bl-tecnico button, .bl-tecnico input, .bl-mas button')]
        .filter((e) => e.offsetParent)
        .map((e) => ({ n: e.dataset.prueba ?? e.textContent, r: e.getBoundingClientRect() }))
        .filter((x) => x.r.width < 44 || x.r.height < 44)
        .map((x) => `${x.n} ${Math.round(x.r.width)}×${Math.round(x.r.height)}`),
    );
    afirmar(chicas.length === 0, `toda zona de toque mide 44 px o más (${chicas.join('; ')})`);
    const alto = await page.evaluate(() => document.querySelector('[data-tecla="7"]').getBoundingClientRect().height);
    afirmar(alto >= 56, `las teclas del teclado numérico miden --tecla-num (${alto} px)`);
  }
  await foto('6-aplicado');

  // Un Deshacer devuelve el giro; otro, la posición: cada aplicar fue un paso.
  await page.evaluate(() => window.__tec.modelo.deshacer());
  await esperar(150);
  ahora = await r1(page);
  afirmar(Math.abs(ahora.rotacion[0]) < 1e-9 && Math.abs(ahora.posicion[0] * 1000 - 812) <= 1, 'un Deshacer quita solo el giro');
  afirmar((await page.inputValue(campo('giroX'))) === '0,0', 'la hoja se pone al día tras deshacer');
  await page.evaluate(() => window.__tec.modelo.deshacer());
  await esperar(150);
  ahora = await r1(page);
  afirmar(JSON.stringify(ahora) === JSON.stringify(antes), 'otro Deshacer devuelve la rueda a donde estaba');
  afirmar(await page.evaluate(() => !window.__tec.modelo.puedeDeshacer()), 'no quedan pasos de más');
  await foto('7-deshecho');

  // ✕ cierra la hoja sin apagar el modo.
  await tocar('.bl-tecnico [data-tec=cerrar]');
  afirmar((await page.locator('.bl-tecnico[data-prueba=tecnico]').isVisible()) === false, '✕ cierra la hoja');
  afirmar(await page.locator('.bl-mas [role=switch][aria-checked=true]').count() === 1, '✕ no apaga el modo');
}

(async () => {
  fs.mkdirSync(CAPTURAS, { recursive: true });
  for (const f of fs.readdirSync(CAPTURAS)) if (f.endsWith('.png')) fs.unlinkSync(path.join(CAPTURAS, f));
  const servidor = await servir();
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  try {
    for (const t of TAMANOS) {
      console.log(`\n== ${t.id} ==`);
      const ctx = await browser.newContext({ viewport: { width: t.w, height: t.h }, deviceScaleFactor: 1, hasTouch: t.tactil, isMobile: false });
      const page = await ctx.newPage();
      page.on('pageerror', (e) => errores.push(`${t.id}: ${e.message}`));
      page.on('console', (m) => m.type() === 'error' && errores.push(`${t.id} consola: ${m.text()}`));
      await page.goto(URL_JUEGO);
      await page.waitForFunction(() => window.__blocky, null, { timeout: 60000 });
      await esperar(800);
      try {
        await recorrido(page, t);
      } catch (e) {
        fallas.push(`${t.id}: ${e.message}`);
        console.log('  ✗ ' + e.message);
        await page.screenshot({ path: path.join(CAPTURAS, `${t.id}-FALLA.png`) }).catch(() => {});
      }
      await ctx.close();
    }
  } finally {
    await browser.close();
    servidor.kill();
  }
  for (const e of errores) console.log('  ! ' + e);
  console.log(`\n${fallas.length + errores.length === 0 ? 'VERDE' : 'ROJO'} · ${fallas.length} fallas, ${errores.length} errores`);
  fs.writeFileSync(path.join(CAPTURAS, 'resultados.json'), JSON.stringify({ fallas, errores }, null, 2));
  process.exit(fallas.length + errores.length ? 1 : 0);
})();
