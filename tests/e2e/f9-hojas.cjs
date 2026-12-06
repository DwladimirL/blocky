// F9 (BL-T9-T3-CIERRE): abrir las hojas del taller unificado como lo hace el jugador, para las e2e de antes de F9 que buscaban
// `data-prueba="herramienta-…"` en la paleta. Las herramientas salen de lo elegido: se toca una pieza y su botón de la barra contextual
// (Modelar · Forma/Puntos/Huecos, Conectar · Unir/Soldar/Cable, Ajustar). Boceto es la primera pieza de la paleta. Mover es el gizmo
// de lo elegido y Quitar una acción de la barra.
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

/** Un punto de la pieza que el rayo toca, que no cae en un asa del gizmo ni bajo un panel. null si no se ve. */
function puntoDePieza(page, uid) {
  return page.evaluate((u) => {
    const b = window.__blocky;
    const c = b.enPantalla(u);
    if (!c) return null;
    for (let r = 0; r < 160; r += 4)
      for (let a = 0; a < 6.28; a += 0.3) {
        const x = c.x + r * Math.cos(a);
        const y = c.y + r * Math.sin(a);
        const h = b.escena.raycastPiezas(x, y);
        if (h && h.pieza === u && !b.escena.asaBajo(x, y) && document.elementFromPoint(x, y)?.id === 'bl-lienzo') return { x, y };
      }
    return null;
  }, uid);
}

async function tocarSel(page, tactil, sel) {
  // El primero a la vista: una pestaña o un botón puede estar también en otra hoja escondida (Modelar de una pieza soldada, BL-T9-CIERRE).
  const l = page.locator(`${sel} >> visible=true`).first();
  if (tactil) await l.tap();
  else await l.click();
  await esperar(200);
}

/** Toca una pieza en la escena (con Mayús suma a lo elegido). Espera a que la cámara termine de encuadrarla. */
async function elegirPieza(page, tactil, uid, { sumar = false } = {}) {
  const p = await puntoDePieza(page, uid);
  if (!p) throw new Error(`la pieza ${uid} no se ve en la escena`);
  if (sumar && !tactil) {
    await page.keyboard.down('Shift');
    await page.mouse.click(p.x, p.y);
    await page.keyboard.up('Shift');
  } else if (sumar) {
    await tocarSel(page, tactil, '[data-prueba="ctx-elegirMas"]');
    await page.touchscreen.tap(p.x, p.y);
  } else if (tactil) await page.touchscreen.tap(p.x, p.y);
  else await page.mouse.click(p.x, p.y);
  await esperar(700);
}

/** Suelta todo (hoja, punto, selección y la pieza en la mano): Esc con teclado, el ✕ de la placa o el botón activo de la paleta con toque. */
async function cerrarHoja(page, tactil) {
  for (let i = 0; i < 5; i++) {
    const mano = await page.locator('.bl-paleta .bl-herramienta--activa').count();
    const placa = await page.isVisible('[data-prueba="ctx-soltar"]').catch(() => false);
    // En el teléfono una hoja abierta tapa la placa (Seleccion.md): se cierra con su ✕ y la placa vuelve.
    const hoja = page.locator('[data-prueba="hoja-cerrar"] >> visible=true').first();
    const conHoja = (await hoja.count()) > 0;
    if (!mano && !placa && !conHoja) return;
    if (!tactil) {
      await page.focus('#bl-lienzo').catch(() => undefined);
      await page.keyboard.press('Escape');
    } else if (conHoja) await hoja.tap();
    else if (placa) await page.tap('[data-prueba="ctx-soltar"]');
    else await page.tap('.bl-paleta .bl-herramienta--activa');
    await esperar(200);
  }
}

const PESTANA = { soldar: 'soldar', cable: 'cable', esculpir: 'puntos', huecos: 'huecos' };
const BOTON = { forma: 'modelar', esculpir: 'modelar', huecos: 'modelar', unir: 'conectar', soldar: 'conectar', cable: 'conectar', ajustar: 'ajustar' };

/**
 * Abre la hoja de antes `hoja` (forma, esculpir, huecos, unir, soldar, cable, ajustar, boceto, mover) sobre la pieza `uid`.
 * Con `uid` null en Unir, Soldar o Cable abre la hoja desde la primera pieza que se vea (la hoja espera los toques de siempre).
 */
async function abrirHoja(page, tactil, hoja, uid) {
  await cerrarHoja(page, tactil);
  if (hoja === 'boceto') return tocarSel(page, tactil, '[data-prueba="pieza-boceto"]');
  if (!uid)
    for (const u of await page.evaluate(() => window.__blocky.estado().grafo.piezas.map((p) => p.uid)))
      if (await puntoDePieza(page, u)) {
        uid = u;
        break;
      }
  if (!uid) throw new Error(`no hay pieza a la vista para abrir ${hoja}`);
  await elegirPieza(page, tactil, uid);
  if (hoja === 'mover') return;
  const boton = `[data-prueba="ctx-${BOTON[hoja]}"]`;
  if (!(await page.isVisible(boton))) {
    const sel = await page.evaluate(() => window.__blocky.estado().seleccion);
    const barra = await page.$$eval('[data-prueba^="ctx-"]', (bs) => bs.filter((b) => b.offsetParent).map((b) => b.dataset.prueba));
    throw new Error(`${boton} no está a la vista tras elegir ${uid}: elegido ${JSON.stringify(sel)}, barra ${barra.join(' ')}`);
  }
  await tocarSel(page, tactil, boton);
  if (PESTANA[hoja]) await tocarSel(page, tactil, `[data-prueba="hoja-pestana-${PESTANA[hoja]}"]`);
}

/**
 * Las e2e de antes de F9 abrían «Ajustar» y tocaban puntos de la escena hasta dar con la pieza. En F9 el toque elige la pieza y
 * «Ajustar» sale en la barra solo si la pieza tiene algo que ajustar: se toca el punto y, si la barra lo ofrece, se abre Ajustar.
 */
async function tocarYAjustar(page, tactil, p) {
  if (tactil) await page.touchscreen.tap(p.x, p.y);
  else await page.mouse.click(p.x, p.y);
  await esperar(700);
  const boton = page.locator('[data-prueba="ctx-ajustar"]:not([aria-pressed="true"]) >> visible=true').first();
  if (await boton.count()) {
    if (tactil) await boton.tap();
    else await boton.click();
    await esperar(250);
  }
}

/**
 * Elige todo lo unido (lo que hacía «Mover» · «Todo» antes de F9): toca la primera pieza a la vista y «Más ▾ · Elegir lo unido».
 * Con una sola pieza (nada unido) queda elegida esa pieza.
 */
async function elegirTodo(page, tactil) {
  await cerrarHoja(page, tactil);
  let uid = null;
  for (const u of await page.evaluate(() => window.__blocky.estado().grafo.piezas.map((p) => p.uid)))
    if (await puntoDePieza(page, u)) {
      uid = u;
      break;
    }
  if (!uid) throw new Error('no hay pieza a la vista para elegir todo');
  await elegirPieza(page, tactil, uid);
  await tocarSel(page, tactil, '[data-prueba="ctx-mas"]');
  const unido = page.locator('[data-prueba="ctx-elegirLoUnido"]:not([disabled]):not([aria-disabled="true"]) >> visible=true').first();
  if (await unido.count()) {
    if (tactil) await unido.tap();
    else await unido.click();
    await esperar(300);
  } else await tocarSel(page, tactil, '[data-prueba="ctx-mas"]');
}

/** Abre «Más (N) ▾» de la hoja a la vista, si está plegado (lo avanzado de la revelación progresiva de BL-P7). */
async function abrirMas(page, tactil) {
  const mas = page.locator('[data-prueba="hoja-mas"][aria-expanded="false"] >> visible=true').first();
  if (await mas.count()) {
    if (tactil) await mas.tap();
    else await mas.click();
    await esperar(200);
  }
}

module.exports = { elegirTodo, tocarYAjustar, abrirHoja, abrirMas, cerrarHoja, elegirPieza, puntoDePieza };
