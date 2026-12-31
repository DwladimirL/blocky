// BL-MOD parte 1 de punta a punta en Chromium (Playwright): dos bloques apilados; en el de abajo, «Sumar punto» y tocar una cara suma un punto
// libre ahí; se saca hacia afuera (la masa sube); con «Vecinas quietas» se sube una esquina de arriba y el bloque de arriba no se mueve.
// Parte 2: se sueldan y la esquina que comparten se esculpe en los dos a la vez. Parte 3: un hueco que atraviesa (Malla · Hueco, F11; antes corte plano y cortar con línea). Parte 4: colocar libre con paso de 0,1 m.
// Parte 8: boceto en la vista de arriba y extruir. Parte 7: rueda chica (0,1 m) con llanta 55 % en «Ajustar». Parte 6: giro de 5°, escala ×½ y ×2, arrastre en la vista de frente. Parte 5: «Mover» elige todo, lo mueve, lo gira y lo duplica como una sola pieza.
// En laptop (1280 × 800, ratón) y en teléfono (390 × 844, toque emulado). Capturas en tests/capturas/modelado/. Uso: node tests/e2e/modelado.cjs
const { chromium } = require('playwright');
const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const hojasF9 = require('./f9-hojas.cjs');
const { abrirMas, cerrarHoja, elegirTodo } = hojasF9;

const RAIZ = path.resolve(__dirname, '..', '..');
const CAPTURAS = path.join(RAIZ, 'tests', 'capturas', 'modelado');
const PUERTO = 4191;
const URL_JUEGO = `http://localhost:${PUERTO}/`;
const resultados = { laptop: {}, telefono: {}, errores: [] };

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

function afirmar(cond, msg) {
  if (!cond) throw new Error('FALLA: ' + msg);
  console.log('  ✓ ' + msg);
}

function construir() {
  const r = spawnSync(process.execPath, [path.join(RAIZ, 'node_modules', 'vite', 'bin', 'vite.js'), 'build'], { cwd: RAIZ, stdio: 'pipe' });
  if (r.status !== 0) throw new Error('vite build falló:\n' + r.stdout + r.stderr);
}

async function servir() {
  const p = spawn(process.execPath, [path.join(RAIZ, 'node_modules', 'vite', 'bin', 'vite.js'), 'preview', '--port', String(PUERTO), '--strictPort'], { cwd: RAIZ, stdio: 'pipe' });
  for (let i = 0; i < 50; i++) {
    try {
      if ((await fetch(URL_JUEGO)).ok) return p;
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

/** Con una pieza del catálogo en la mano y la paleta escondida (teléfono vertical), soltarla antes de abrir una hoja (BL-MJ-16). */
async function abrirHoja(page, tactil, ...resto) {
  if (tactil && (await page.locator('.bl-paleta .bl-herramienta--activa').count())) {
    await paletaALaVista(page, '.bl-paleta .bl-herramienta--activa');
    if (await page.isVisible('.bl-paleta .bl-herramienta--activa')) await page.tap('.bl-paleta .bl-herramienta--activa');
    await esperar(200);
  }
  return hojasF9.abrirHoja(page, tactil, ...resto);
}

function crearKit(page, nombre, tactil) {
  let n = 0;
  return {
    async captura(paso) {
      n++;
      const archivo = `${nombre}-${String(n).padStart(2, '0')}-${paso}.jpg`;
      await esperar(350);
      // Chromium sin GPU (la máquina de pruebas) deja un rectángulo gris sobre el lienzo cuando la hoja con scroll cambia de alto; el vehículo sí se dibuja
      // (con un recorte parcial se ve). Sin scroll en la hoja durante la captura el lienzo sale completo.
      await page.evaluate(() => document.querySelectorAll('.bl-forma').forEach((f) => (f.style.overflowY = 'hidden')));
      await esperar(150);
      // Con `clip` (toda la ventana) Chromium sin GPU pinta el lienzo WebGL completo; sin él, a veces deja un rectángulo gris en el teléfono.
      const v = page.viewportSize();
      await page.screenshot({ path: path.join(CAPTURAS, archivo), type: 'jpeg', quality: 82, clip: { x: 0, y: 0, width: v.width, height: v.height } });
      await page.evaluate(() => document.querySelectorAll('.bl-forma').forEach((f) => (f.style.overflowY = '')));
      console.log('  📷 ' + archivo);
    },
    estado: () => page.evaluate(() => window.__blocky.estado()),
    enPantalla: (uid, punto) => page.evaluate(([u, p]) => window.__blocky.enPantalla(u, p), [uid, punto]),
    suelo: (x, z) => page.evaluate(([a, b]) => window.__blocky.escena.aPantalla([a, 0, b]), [x, z]),
    /** Dónde está en pantalla un punto de la pieza (marco local → marco del vehículo, sin giro) o el medio de dos puntos. */
    puntoPantalla: (uid, ids) =>
      page.evaluate(
        ([u, lista]) => {
          const e = window.__blocky.estado();
          const p = e.grafo.piezas.find((x) => x.uid === u);
          const base = (id) => {
            const i = Number(id.slice(1));
            return [(i & 2 ? 1 : -1) * 0.25, (i & 4 ? 1 : -1) * 0.25, (i & 1 ? 1 : -1) * 0.25];
          };
          const pos = (id) => (p.esculpido ? p.esculpido.puntos.find((q) => q.id === id).posicion : base(id));
          const m = lista.map(pos).reduce((a, b) => a.map((v, k) => v + b[k] / lista.length), [0, 0, 0]);
          return window.__blocky.escena.aPantalla([p.posicion[0] + m[0], p.posicion[1] + m[1], p.posicion[2] + m[2]]);
        },
        [uid, Array.isArray(ids) ? ids : [ids]],
      ),
    async tocar(sel) {
      if (tactil && (await paletaALaVista(page, sel))) return;
      if (tactil) await page.tap(sel);
      else await page.click(sel);
      await esperar(150);
    },
    async tocarEn(p) {
      if (tactil) await page.touchscreen.tap(p.x, p.y);
      else await page.mouse.click(p.x, p.y);
      await esperar(250);
    },
    async arrastrar(desde, hasta, pasos = 10) {
      if (!tactil) {
        await page.mouse.move(desde.x, desde.y);
        await page.mouse.down();
        for (let i = 1; i <= pasos; i++) await page.mouse.move(desde.x + ((hasta.x - desde.x) * i) / pasos, desde.y + ((hasta.y - desde.y) * i) / pasos);
        await esperar(150);
        await page.mouse.up();
        await esperar(250);
        return;
      }
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: desde.x, y: desde.y, id: 1 }] });
      for (let i = 1; i <= pasos; i++) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: desde.x + ((hasta.x - desde.x) * i) / pasos, y: desde.y + ((hasta.y - desde.y) * i) / pasos, id: 1 }] });
        await esperar(30);
      }
      await esperar(150);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await cdp.detach();
      await esperar(250);
    },
    texto: (sel) => page.locator(sel).first().innerText(),
    avisos: () => page.evaluate(() => [...document.querySelectorAll('.bl-aviso')].map((a) => a.textContent)),
  };
}

const pieza = (e, uid) => e.grafo.piezas.find((p) => p.uid === uid);

/** En pantalla, un punto del marco local de una pieza sin giro. */
const local = (page, uid, l) =>
  page.evaluate(
    ([u, q]) => {
      const p = window.__blocky.estado().grafo.piezas.find((x) => x.uid === u);
      return window.__blocky.escena.aPantalla([p.posicion[0] + q[0], p.posicion[1] + q[1], p.posicion[2] + q[2]]);
    },
    [uid, l],
  );

async function poner(kit, page, tactil, p) {
  if (tactil) {
    await kit.tocarEn(p);
    await page.tap('[data-prueba="confirmar"] >> visible=true');
    await esperar(250);
  } else {
    await page.mouse.move(p.x, p.y, { steps: 3 });
    await esperar(150);
    await page.mouse.click(p.x, p.y);
    await esperar(200);
  }
}

async function recorrido(kit, page, tactil, res) {
  // 1 · Dos bloques: uno en el suelo y otro encima (unidos por la cara de arriba).
  await kit.tocar('[data-prueba="pieza-bloque"]');
  await poner(kit, page, tactil, await kit.suelo(-0.25, 0.25));
  let e = await kit.estado();
  const a = e.grafo.piezas[0].uid;
  await poner(kit, page, tactil, await local(page, a, [0, 0.25, 0]));
  await kit.tocar('[data-prueba="pieza-bloque"]');
  e = await kit.estado();
  afirmar(e.grafo.piezas.length === 2 && e.grafo.uniones.length === 1, 'dos bloques apilados, unidos');
  const b = e.grafo.piezas.find((p) => p.uid !== a).uid;
  const posB = JSON.stringify(pieza(e, b).posicion);

  // 2 · Esculpir el de abajo: el selector de vecinas aparece porque tiene una pieza unida.
  // F9: Modelar · Puntos se abre desde lo elegido (barra contextual); los chips de punto van en «Más».
  await abrirHoja(page, tactil, 'esculpir', a);
  await abrirMas(page, tactil);
  e = await kit.estado();
  afirmar(await page.locator('[data-prueba="vecinas-quietas"]').isVisible(), 'el panel ofrece «Vecinas se apoyan» y «Vecinas quietas»');

  // 3 · «Sumar punto» y tocar una cara de costado que mire a la cámara: queda un punto libre en esa cara.
  const cara = await page.evaluate((u) => {
    const q = window.__blocky.estado().grafo.piezas.find((x) => x.uid === u).posicion;
    const k = window.__blocky.escena.camaraTaller.position;
    const c = { x: k.x - q[0], z: k.z - q[2] };
    const op = [['x+', [1, 0, 0]], ['x-', [-1, 0, 0]], ['z+', [0, 0, 1]], ['z-', [0, 0, -1]]];
    return op.sort((p, q) => q[1][0] * c.x + q[1][2] * c.z - (p[1][0] * c.x + p[1][2] * c.z))[0];
  }, a);
  const [id, n] = cara;
  const lugar = [n[0] * 0.25 + (n[0] ? 0 : 0.06), -0.06, n[2] * 0.25 + (n[2] ? 0 : 0.06)];
  await kit.tocar('[data-prueba="sumar-punto"]');
  const masa0 = e.hoja.masa.valor;
  await kit.tocarEn(await local(page, a, lugar));
  e = await kit.estado();
  const libre = pieza(e, a).esculpido?.puntos.find((p) => p.cara);
  afirmar(!!libre && libre.cara === id, `tocar la cara ${id} suma el punto libre ${libre?.id} en ${JSON.stringify(libre?.posicion)}`);
  afirmar(Math.abs(e.hoja.masa.valor - masa0) < 1e-6, 'sin moverlo, la masa no cambia');
  afirmar((await page.locator(`[data-prueba="punto-${libre.id}"]`).getAttribute('aria-pressed')) === 'true', 'el punto nuevo queda elegido');
  await kit.captura('punto-libre');

  // 4 · Sacarlo hacia afuera con − / + en el eje de su cara: la masa sube (una pirámide en la cara).
  const eje = n[0] ? 0 : 2;
  const signo = (n[0] || n[2]) > 0 ? 'mas' : 'menos';
  await kit.tocar(`[data-prueba="${signo}-punto${eje}"]`);
  e = await kit.estado();
  afirmar(e.hoja.masa.valor > masa0, `sacar el punto libre sube la masa: ${masa0.toFixed(2)} → ${e.hoja.masa.valor.toFixed(2)} kg`);
  afirmar(JSON.stringify(pieza(e, b).posicion) === posB, 'el bloque de arriba no se movió');
  await kit.captura('punto-libre-afuera');

  // 5 · «Vecinas quietas» y subir una esquina de arriba: el de arriba se queda quieto y avisa que quedan encimadas.
  await kit.tocar('[data-prueba="vecinas-quietas"]');
  await kit.tocar('[data-prueba="punto-v7"]');
  await kit.tocar('[data-prueba="mas-punto1"]');
  e = await kit.estado();
  const v7 = pieza(e, a).esculpido.puntos.find((p) => p.id === 'v7').posicion;
  afirmar(Math.abs(v7[1] - 0.375) < 1e-9, `v7 subió a ${v7[1]} m`);
  afirmar(JSON.stringify(pieza(e, b).posicion) === posB, `con «Vecinas quietas» el de arriba sigue en ${posB}`);
  const avisos = (await kit.avisos()).join(' ');
  afirmar(/encimada/.test(avisos), 'avisa que quedan encimadas sin chocar');
  await kit.captura('vecinas-quietas');

  // 6 · Con «Vecinas se apoyan», la misma subida corre al de arriba por su eje de unión.
  await kit.tocar('[data-prueba="vecinas-apoyar"]');
  await kit.tocar('[data-prueba="mas-punto1"]');
  e = await kit.estado();
  afirmar(pieza(e, b).posicion[1] > JSON.parse(posB)[1], `con «Vecinas se apoyan» el de arriba sube a ${pieza(e, b).posicion[1]} m`);
  // 7 · Parte 2: soldar los dos y esculpir en conjunto: la esquina que comparten se mueve en los dos bloques.
  // F9: Conectar · Soldar desde el bloque de abajo, luego se toca el de arriba.
  await abrirHoja(page, tactil, 'soldar', a);
  await kit.tocarEn(await local(page, b, [0, 0, 0]));
  await esperar(500); // el panel ignora un toque dentro de 450 ms del último en la escena (clic fantasma)
  await kit.tocar('[data-prueba="soldar"]');
  e = await kit.estado();
  afirmar(!!pieza(e, a).soldadura && pieza(e, a).soldadura === pieza(e, b).soldadura, 'los dos bloques quedan soldados');
  await abrirHoja(page, tactil, 'esculpir', a);
  await abrirMas(page, tactil);
  afirmar(await page.locator('[data-prueba="esc-conjunto"]').isVisible(), 'el panel dice que se esculpen en conjunto');
  await kit.tocar('[data-prueba="punto-v7"]');
  await kit.tocar('[data-prueba="mas-punto0"]');
  e = await kit.estado();
  const va = pieza(e, a).esculpido.puntos.find((p) => p.id === 'v7').posicion;
  const vb = pieza(e, b).esculpido?.puntos.find((p) => p.id === 'v3')?.posicion;
  afirmar(Math.abs(va[0] - 0.375) < 1e-9 && vb && Math.abs(vb[0] - 0.375) < 1e-9, `la esquina compartida se movió en los dos: a.v7 x = ${va[0]}, b.v3 x = ${vb?.[0]}`);
  await kit.captura('fusionadas-en-conjunto');

  // 8 · Parte 3. F11 (BL-P9): Huecos ya no es pestaña de Modelar, y «Corte plano» y «Cortar con línea» no tienen entrada en las pestañas nuevas.
  // Lo que más se les parece: Malla · Hueco con «Atravesar» (resta de lado a lado) en una cara de costado del bloque de abajo.
  await kit.tocar('[data-prueba="hoja-pestana-malla"]');
  const masaAntesCorte = (await kit.estado()).hoja.masa.valor;
  await kit.tocar('[data-prueba="mod-abrir-hueco"]');
  for (const nombre of ['Cara de adelante', 'Cara de atrás', 'Cara derecha', 'Cara izquierda']) {
    const chip = page.locator(`[data-prueba^="mod-objetivo-cara:"]:text-is("${nombre}") >> visible=true`).first();
    if (!(await chip.count())) continue;
    if (tactil) await chip.tap();
    else await chip.click();
    await esperar(300);
    if (!(await page.locator('[data-prueba="mod-atravesar"][aria-checked="true"]').count())) await kit.tocar('[data-prueba="mod-atravesar"]');
    if (!(await page.locator('[data-prueba="mod-op-motivo"] >> visible=true').count())) break;
    console.log(`    hueco que atraviesa en «${nombre}»: ${(await page.locator('[data-prueba="mod-op-motivo"]').first().innerText()).replace(/\s+/g, ' ')}`);
  }
  await kit.tocar('[data-prueba="mod-aplicar"]');
  e = await kit.estado();
  afirmar(!!pieza(e, a).malla, 'el bloque de abajo pasa a malla con el hueco que atraviesa');
  afirmar(e.hoja.masa.valor < masaAntesCorte, `el hueco que atraviesa baja la masa: ${masaAntesCorte.toFixed(2)} → ${e.hoja.masa.valor.toFixed(2)} kg`);
  await kit.captura('hueco-atraviesa');
  // Deshacer lo vuelve esculpido (un paso): las partes de abajo siguen con los bloques de antes («Tamaño ×½» aún no escala una malla, `escalarGrupo`).
  await kit.tocar('[data-prueba="deshacer"]');
  e = await kit.estado();
  afirmar(!pieza(e, a).malla && Math.abs(e.hoja.masa.valor - masaAntesCorte) < 1e-6, 'deshacer devuelve el bloque esculpido en un paso');
  await page.keyboard.press('0');
  await esperar(500);
  // «Inicio» encuadra todo el vehículo otra vez.
  await page.keyboard.press('Home');
  await esperar(700);

  // 9 · Parte 4: colocar libre con paso de 0,1 m: la pieza cae en la sub-grilla de la cara apuntada.
  await cerrarHoja(page, tactil);
  await kit.tocar('[data-prueba="pieza-bloque"]');
  // F16: «Colocar libre» se enciende en «Más» de la barra de la mano.
  await kit.tocar('[data-prueba="mano-mas-boton"]');
  await kit.tocar('[data-prueba="mano-libre"]');
  await kit.tocar('[data-prueba="paso-libre-0.1"]');
  afirmar((await page.locator('[data-prueba="paso-libre-0.1"]').getAttribute('aria-checked')) === 'true', 'el paso de 0,1 m queda elegido');
  const pb = pieza(await kit.estado(), b).posicion;
  const sobre = await local(page, b, [0.13, 0.25, -0.07]);
  if (tactil) await kit.tocarEn(sobre);
  else (await page.mouse.move(sobre.x, sobre.y, { steps: 3 }), await esperar(250));
  const cand = (await kit.estado()).candidata;
  const rel = [cand.pieza.posicion[0] - pb[0], cand.pieza.posicion[2] - pb[2]];
  afirmar(cand.valida && rel.every((v) => Math.abs(v * 10 - Math.round(v * 10)) < 1e-6), `la candidata cae en la sub-grilla de 0,1 m: ${JSON.stringify(rel.map((v) => Math.round(v * 1000) / 1000))} m desde el centro`);
  await kit.captura('paso-libre');
  if (tactil) await page.tap('[data-prueba="confirmar"] >> visible=true');
  else await page.mouse.click(sobre.x, sobre.y);
  await esperar(250);
  e = await kit.estado();
  afirmar(e.grafo.piezas.length === 3, 'se coloca: tres piezas');
  await kit.tocar('[data-prueba="pieza-bloque"]');

  // 10 · Parte 5 (F9): lo unido se elige con «Más ▾ · Elegir lo unido» y se mueve, gira y duplica como una sola pieza con el gizmo y sus teclas
  // (Mayús + ↑ = lejos en Z, R = girar con el paso del grupo) y «Duplicar» de la barra contextual.
  await elegirTodo(page, tactil);
  const elegidas = async () => {
    const s = (await kit.estado()).seleccion?.seleccion;
    return s && (s.tipo === 'grupo' || s.tipo === 'varias') ? s.piezas : s?.tipo === 'pieza' ? [s.pieza] : [];
  };
  afirmar((await elegidas()).length === 3, 'elige las tres piezas');
  const teclear = async (tecla) => {
    await page.focus('#bl-lienzo').catch(() => undefined);
    await page.keyboard.press(tecla);
    await esperar(250);
  };
  const antes = (await kit.estado()).grafo.piezas.map((p) => p.posicion);
  await teclear('Shift+ArrowUp');
  e = await kit.estado();
  const dz = e.grafo.piezas[0].posicion[2] - antes[0][2];
  afirmar(Math.abs(dz) > 0.009 && e.grafo.piezas.every((p, i) => Math.abs(p.posicion[2] - antes[i][2] - dz) < 1e-6 && Math.abs(p.posicion[0] - antes[i][0]) < 1e-6), `las tres se mueven juntas ${Math.round(dz * 100) / 100} m en Z`);
  afirmar(e.grafo.uniones.length >= 2, `siguen unidas entre sí (${e.grafo.uniones.length} uniones)`);
  const rot0 = e.grafo.piezas.map((p) => p.rotacion.slice());
  const giro = (e1) => e1.grafo.piezas.map((p, i) => [0, 1, 2].map((k) => Math.round((p.rotacion[k] - rot0[i][k]) * 1000) / 1000));
  await teclear('KeyR');
  e = await kit.estado();
  const g15 = giro(e);
  afirmar(g15.every((g) => JSON.stringify(g) === JSON.stringify(g15[0])) && g15[0].some((v) => Math.abs(Math.abs(v) - 15) < 1e-3), `giran juntas 15° (${JSON.stringify(g15[0])})`);

  // 11 · Parte 6 (F9, Gizmo.md G2): paso de giro de 5° y «Tamaño ×½ / ×2» en el menú «Más» de lo unido.
  await kit.tocar('[data-prueba="ctx-mas"]');
  await kit.tocar('[data-prueba="ctx-paso-giro-5"]');
  afirmar((await page.locator('[data-prueba="ctx-paso-giro-5"]').getAttribute('aria-pressed')) === 'true', 'el paso de 5° queda marcado');
  await teclear('KeyR');
  e = await kit.estado();
  const g20 = giro(e);
  afirmar(g20.every((g) => JSON.stringify(g) === JSON.stringify(g20[0])) && g20[0].some((v) => Math.abs(Math.abs(v) - 20) < 1e-3), `con paso de 5° giran a 20° sin redondear a 15° (${JSON.stringify(g20[0])})`);
  const masa0g = e.hoja.masa.valor;
  if (!(await page.isVisible('[data-prueba="ctx-tamano-0.5"]'))) await kit.tocar('[data-prueba="ctx-mas"]');
  await kit.tocar('[data-prueba="ctx-tamano-0.5"]');
  const masa1g = (await kit.estado()).hoja.masa.valor;
  afirmar(Math.abs(masa1g / masa0g - 0.125) < 0.02, `×½ deja el grupo a la mitad (masa ${masa0g.toFixed(1)} → ${masa1g.toFixed(1)} kg, ⅛)`);
  if (!(await page.isVisible('[data-prueba="ctx-tamano-2"]'))) await kit.tocar('[data-prueba="ctx-mas"]');
  await kit.tocar('[data-prueba="ctx-tamano-2"]');
  const masa2g = (await kit.estado()).hoja.masa.valor;
  afirmar(Math.abs(masa2g / masa0g - 1) < 0.02, `×2 lo devuelve (${masa2g.toFixed(1)} kg)`);
  if (await page.isVisible('[data-prueba="ctx-menu"]')) await kit.tocar('[data-prueba="ctx-mas"]');
  await kit.tocar('[data-prueba="ctx-duplicar"]');
  e = await kit.estado();
  afirmar(e.grafo.piezas.length === 6, 'duplicar el grupo deja seis piezas');
  const copias = await elegidas();
  afirmar(copias.length === 3 && copias.every((u) => e.grafo.piezas.slice(3).some((p) => p.uid === u)), 'quedan elegidas las copias');
  await cerrarHoja(page, tactil);
  await page.keyboard.press('Home');
  await esperar(500);
  await kit.captura('mover-grupo');

  // 12 · Parte 7: una rueda chica con llanta: radio 0,1 m (de a 1 cm) y llanta 55 % en «Ajustar».
  await kit.tocar('[data-prueba="pieza-rueda"]');
  if ((await page.locator('[data-prueba="libre"]').getAttribute('aria-pressed')) === 'true') await kit.tocar('[data-prueba="libre"]');
  // F11: sin los cortes de antes (Huecos ya no es pestaña), el primer punto libre puede chocar: «]» pasa al siguiente hasta uno donde cabe.
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press(']');
    await esperar(250);
    if ((await kit.estado()).candidata?.valida) break;
  }
  await page.keyboard.press('Enter');
  await esperar(300);
  e = await kit.estado();
  const rueda = e.grafo.piezas.find((p) => p.tipo === 'rueda');
  afirmar(!!rueda, 'se pone una rueda');
  await abrirHoja(page, tactil, 'ajustar', rueda.uid); // F9: Ajustar sale en la barra de la rueda elegida
  afirmar(await page.locator('[data-prueba="rueda-llantaPct"]').isVisible(), 'el panel de la rueda trae la fila «Llanta»');
  await page.evaluate(() => {
    const r = document.querySelector('[data-prueba="rueda-radioM"] input');
    r.value = '0.1';
    r.dispatchEvent(new Event('input', { bubbles: true }));
    r.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await esperar(250);
  const menos = page.locator('[data-prueba="rueda-llantaPct"] [data-rueda-paso="-1"]');
  if (tactil) await menos.tap();
  else await menos.click();
  await esperar(250);
  e = await kit.estado();
  const r2 = e.grafo.piezas.find((p) => p.uid === rueda.uid).rueda;
  afirmar(r2 && r2.radioM === 0.1 && r2.llantaPct === 55, `la rueda queda de 0,1 m de radio y llanta 55 %: ${JSON.stringify(r2)}`);
  await kit.captura('rueda-chica');
  await cerrarHoja(page, tactil);

  // 13 · Parte 8: boceto en la vista de arriba (un triángulo y un cuadrado = 4 puntos) y extruir 0,2 m: sale una pieza nueva apoyada arriba.
  await abrirHoja(page, tactil, 'boceto'); // F9: Boceto es la primera pieza de la paleta
  // F16 (DC20): con una pieza en el taller, Boceto abre «Dibujar» para una pieza nueva; el plano de siempre está en «En una vista exacta».
  await kit.tocar('[data-prueba="dib-vista-exacta"]');
  await kit.tocar('[data-prueba="boceto-vista-arriba"]');
  await esperar(900);
  afirmar((await kit.texto('[data-prueba="boceto-vista"]')) === 'Arriba', 'el boceto se dibuja en la vista de arriba');
  await kit.tocar('[data-prueba="boceto-paso-0.1"]');
  const antesB = (await kit.estado()).grafo.piezas.length;
  const c0 = await page.evaluate(() => window.__blocky.escena.centroOrbita.toArray());
  for (const [dx, dz] of [[-0.3, -0.2], [0.3, -0.2], [0.3, 0.2], [0, 0.4], [-0.3, 0.2]]) await kit.tocarEn(await page.evaluate(([x, y, z]) => window.__blocky.escena.aPantalla([x, y, z]), [c0[0] + dx, c0[1], c0[2] + dz]));
  afirmar((await kit.texto('[data-prueba="boceto-puntos"]')).startsWith('5 puntos'), `cinco puntos: ${await kit.texto('[data-prueba="boceto-puntos"]')}`);
  // El panel ignora un toque dentro de 450 ms del último toque en la escena (clic fantasma): se espera como lo haría un dedo.
  await esperar(500);
  await kit.tocar('[data-prueba="boceto-alto-mas"]');
  afirmar(/^0,20?$/.test(await kit.texto('[data-prueba="boceto-alto"]')), 'alto 0,2 m');
  await kit.captura('boceto');
  await kit.tocar('[data-prueba="boceto-extruir"]');
  e = await kit.estado();
  const nuevasB = e.grafo.piezas.slice(antesB);
  afirmar(nuevasB.length >= 2 && nuevasB.every((p) => p.esculpido && p.soldadura === nuevasB[0].soldadura), `sale una pieza de ${nuevasB.length} bloques soldados`);
  const avB = await kit.avisos();
  afirmar(avB.some((t) => /Pieza nueva/.test(t)), 'avisa la pieza nueva');
  await page.keyboard.press('0');
  await page.keyboard.press('Home');
  await esperar(700);
  await kit.captura('extruida');
  await cerrarHoja(page, tactil);

  res.puntos = pieza(e, a).esculpido.puntos.length;
  res.masaFinal = e.hoja.masa.valor;
}

async function correr(browser, nombre, opciones, tactil) {
  console.log(`\n== ${nombre} ==`);
  const ctx = await browser.newContext(opciones);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => resultados.errores.push(`${nombre}: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') resultados.errores.push(`${nombre} consola: ${m.text()}`);
  });
  await page.goto(URL_JUEGO);
  await page.waitForFunction(() => window.__blocky, null, { timeout: 30000 });
  const kit = crearKit(page, nombre, tactil);
  await kit.captura('taller-vacio');
  try {
    await recorrido(kit, page, tactil, resultados[nombre]);
  } catch (err) {
    await kit.captura('FALLA').catch(() => {});
    throw err;
  } finally {
    await ctx.close();
  }
}

(async () => {
  fs.mkdirSync(CAPTURAS, { recursive: true });
  for (const f of fs.readdirSync(CAPTURAS)) if (f.endsWith('.jpg')) fs.unlinkSync(path.join(CAPTURAS, f));
  construir();
  const servidor = await servir();
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  let ok = true;
  try {
    const solo = process.env.SOLO;
    if (!solo || solo === 'laptop') await correr(browser, 'laptop', { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 }, false);
    if (!solo || solo === 'telefono') await correr(browser, 'telefono', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, true);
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
