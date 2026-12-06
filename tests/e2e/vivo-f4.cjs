// BL-F4-VIVO: revisión en vivo de las pantallas nuevas de F4 en los siete tamaños de Distribucion.md (BL-P2), modo «app» (áreas seguras con --sa-*).
// Estados: A1 panel del actuador · A3 actuador sin fuerza · B1/B2/B3 manejo con puerta (HUD de mecanismos, botones 1–9, cámara, panel del banco) ·
//          R1 panel de la rueda · D1/D2 diagnóstico en el taller y en la prueba. Mide: zonas de toque, desbordes, contraste de texto (DOM), FPS visible, errores.
// Uso: node tests/e2e/vivo-f4.cjs <carpeta de salida> [--solo=<id de tamaño>]
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const { abrirHoja, cerrarHoja, tocarYAjustar } = require('./f9-hojas.cjs');

const RAIZ = path.resolve(__dirname, '..', '..');
const SALIDA = path.resolve(process.argv[2] || path.join(RAIZ, 'tests', 'capturas', 'vivo-f4'));
const SOLO = (process.argv.find((a) => a.startsWith('--solo=')) || '').slice(7);
const PUERTO = 4231;
const BASE = `http://127.0.0.1:${PUERTO}/`;
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const errores = [];
const filas = [];

const TAMANOS = [
  { id: 'iphone-v', w: 390, h: 844, clase: 'CV', tactil: true, app: { t: 47, b: 34, l: 0, r: 0 } },
  { id: 'iphone-grande-v', w: 430, h: 932, clase: 'CV', tactil: true, app: { t: 59, b: 34, l: 0, r: 0 } },
  { id: 'iphone-h', w: 844, h: 390, clase: 'CH', tactil: true, app: { t: 0, b: 21, l: 47, r: 47 } },
  { id: 'iphone-grande-h', w: 932, h: 430, clase: 'CH', tactil: true, app: { t: 0, b: 21, l: 59, r: 59 } },
  { id: 'ipad-v', w: 810, h: 1080, clase: 'M', tactil: true, app: { t: 20, b: 0, l: 0, r: 0 } },
  { id: 'ipad-h', w: 1080, h: 810, clase: 'A', tactil: true, app: { t: 20, b: 0, l: 0, r: 0 } },
  { id: 'laptop', w: 1280, h: 800, clase: 'A', tactil: false, app: { t: 0, b: 0, l: 0, r: 0 } },
];

async function servir() {
  const { createServer } = await import('vite');
  const servidor = await createServer({ root: RAIZ, logLevel: 'error', server: { port: PUERTO, strictPort: true, host: '127.0.0.1' } });
  await servidor.listen();
  const serial = await servidor.ssrLoadModule('/src/vehiculo/serializacion.ts');
  const ejemplos = await servidor.ssrLoadModule('/src/contratos/ejemplos/index.ts');
  const camion = await servidor.ssrLoadModule('/src/mundo/camion-referencia.ts');
  const brazo = await servidor.ssrLoadModule('/tests/unit/actuadores/ayudas.ts');
  const hacer = (g, nombre) => {
    const c = structuredClone(g);
    c.nombre = nombre;
    return { json: JSON.stringify(serial.serializarGrafo(c)), piezas: c.piezas.length };
  };
  const unMotor = camion.camionDeReferencia({ motores: 1 });
  return {
    servidor,
    v: {
      puerta: hacer(ejemplos.PUERTA_EJEMPLO, 'Carro con puerta'),
      carro: hacer(ejemplos.CARRO_EJEMPLO, 'Carro'),
      camion: hacer(unMotor, 'Camión de un motor'),
      brazo: hacer(brazo.carroConBrazo({ material: 'madera' }), 'Brazo de madera'),
    },
  };
}

/** Lo que el navegador mide (corre dentro de la página). */
function medir() {
  const visible = (e) => {
    if (!e || e.hidden) return false;
    for (let p = e; p; p = p.parentElement) {
      const cs = getComputedStyle(p);
      if (cs.display === 'none' || cs.visibility === 'hidden' || p.hidden) return false;
    }
    const r = e.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const W = window.innerWidth;
  const H = window.innerHeight;
  const sal = { toques: [], desbordes: [], contraste: { medidos: 0, sobreEscena: 0, bajos: [] }, fps: null, textoCortado: [], fueraDePantalla: [] };
  for (const e of document.querySelectorAll('button, .bl-joystick, input[type="range"], label.bl-boton, [role="button"]')) {
    if (!visible(e) || e.closest('.bl-paleta__mas')) continue;
    const r = e.getBoundingClientRect();
    if (r.width < 43.5 || r.height < 43.5) sal.toques.push(`${e.dataset.prueba || e.className.toString().slice(0, 36) || e.tagName}:${r.width.toFixed(0)}x${r.height.toFixed(0)}`);
  }
  if (document.documentElement.scrollWidth > W + 1) sal.desbordes.push(`documento ${document.documentElement.scrollWidth} > ${W}`);
  for (const e of document.querySelectorAll('#bl-app *')) {
    if (!visible(e) || e.tagName === 'CANVAS') continue;
    const r = e.getBoundingClientRect();
    if (e.closest('.bl-forma, .bl-paleta, .bl-hojas, .bl-planos, .bl-stats') && getComputedStyle(e).position !== 'fixed') continue;
    if ((r.right > W + 1 || r.left < -1) && getComputedStyle(e).position !== 'absolute') sal.desbordes.push(`${e.className.toString().slice(0, 30)} x ${r.left.toFixed(0)}–${r.right.toFixed(0)} de ${W}`);
  }
  const fps = document.querySelector('[data-prueba="fps"]');
  if (fps) {
    const r = fps.getBoundingClientRect();
    sal.fps = { texto: fps.textContent.replace(/\s+/g, ' ').trim(), dentro: visible(fps) && r.left >= -1 && r.right <= W + 1 && r.top >= -1 && r.bottom <= H + 1 };
  }
  // Contraste de texto: color contra el fondo opaco que queda bajo el elemento (suma de capas; sin fondo opaco = sobre la escena, sin medir).
  const analizar = (c) => {
    // color-mix() sale como color(srgb r g b / a) con canales de 0 a 1.
    const s = c.match(/color\(srgb ([^)]+)\)/);
    if (s) {
      const [r, g, b, a = 1] = s[1].split(/[ /]+/).filter(Boolean).map(Number);
      return [r * 255, g * 255, b * 255, a];
    }
    const m = c.match(/rgba?\(([^)]+)\)/);
    if (!m) return [0, 0, 0, 1];
    const [r, g, b, a = 1] = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
    return [r, g, b, a];
  };
  const lum = ([r, g, b]) => {
    const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  const mezcla = (arriba, abajo) => {
    const a = arriba[3];
    return [arriba[0] * a + abajo[0] * (1 - a), arriba[1] * a + abajo[1] * (1 - a), arriba[2] * a + abajo[2] * (1 - a), 1];
  };
  const vistos = new Set();
  const w = document.createTreeWalker(document.getElementById('bl-app'), NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    const t = n.textContent.trim();
    const e = n.parentElement;
    if (!t || !e || vistos.has(e) || !visible(e)) continue;
    vistos.add(e);
    const cs = getComputedStyle(e);
    if (cs.opacity === '0') continue;
    // Capas de fondo de adentro hacia afuera hasta hallar una opaca.
    const capas = [];
    let opaco = false;
    for (let p = e; p && p !== document.documentElement; p = p.parentElement) {
      const f = analizar(getComputedStyle(p).backgroundColor);
      if (f[3] > 0) capas.push(f);
      if (f[3] >= 1) {
        opaco = true;
        break;
      }
    }
    sal.contraste.medidos++;
    if (!opaco) {
      sal.contraste.sobreEscena++;
      continue;
    }
    let fondo = capas[capas.length - 1];
    for (let i = capas.length - 2; i >= 0; i--) fondo = mezcla(capas[i], fondo);
    let tinta = analizar(cs.color);
    tinta = mezcla(tinta, fondo);
    const l1 = lum(fondo);
    const l2 = lum(tinta);
    const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    const px = parseFloat(cs.fontSize);
    const grande = px >= 24 || (px >= 18.66 && parseInt(cs.fontWeight, 10) >= 700);
    const minimo = grande ? 3 : 4.5;
    if (ratio < minimo) sal.contraste.bajos.push(`«${t.slice(0, 40)}» ${ratio.toFixed(2)}:1 (${px}px)`);
    const r = e.getBoundingClientRect();
    if (e.scrollWidth > e.clientWidth + 2 && cs.overflowX !== 'visible' && cs.textOverflow === 'ellipsis') sal.textoCortado.push(`«${t.slice(0, 40)}» (puntos suspensivos)`);
    if (r.right > W + 1 || r.bottom > H + 1 || r.left < -1 || r.top < -1) sal.fueraDePantalla.push(`«${t.slice(0, 40)}» ${r.left.toFixed(0)},${r.top.toFixed(0)}–${r.right.toFixed(0)},${r.bottom.toFixed(0)}`);
  }
  return sal;
}

async function abrir(browser, t, escenario) {
  const ctx = await browser.newContext({ viewport: { width: t.w, height: t.h }, isMobile: t.tactil, hasTouch: t.tactil, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errores.push(`${t.id}: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && errores.push(`${t.id} consola: ${m.text()}`));
  await page.goto(BASE + (escenario ? `?escenario=${escenario}` : ''));
  await page.waitForFunction(() => window.__blocky, null, { timeout: 120000 });
  await page.addStyleTag({ content: `:root { --sa-t: ${t.app.t}px; --sa-b: ${t.app.b}px; --sa-l: ${t.app.l}px; --sa-r: ${t.app.r}px; }` });
  return { ctx, page };
}

function kit(page, t) {
  const tocar = async (sel) => {
    if (t.tactil) await page.tap(sel);
    else await page.click(sel);
    await esperar(200);
  };
  const tocarEn = async (p) => {
    if (t.tactil) await page.touchscreen.tap(p.x, p.y);
    else await page.mouse.click(p.x, p.y);
    await esperar(320);
  };
  const importar = async (v) => {
    await tocar('[data-prueba="planos"]');
    await page.setInputFiles('.bl-planos__importar input', { name: 'v.json', mimeType: 'application/json', buffer: Buffer.from(v.json) });
    await page.waitForFunction((n) => window.__blocky.estado().grafo.piezas.length === n, v.piezas, { timeout: 20000 });
    await esperar(500);
    if (await page.locator('[data-prueba="modal-planos"]').isVisible()) await page.click('[data-accion="cerrar-planos"]').catch(() => {});
    await esperar(300);
  };
  return { tactil: t.tactil, tocar, tocarEn, importar, estado: () => page.evaluate(() => window.__blocky.estado()) };
}

/** Mide, captura y guarda una fila. `extra` = lo que el estado además comprobó. */
async function registrar(page, t, id, nombre, extra = {}) {
  await esperar(450);
  const m = await page.evaluate(medir);
  const clase = await page.evaluate(() => document.body.dataset.clase);
  const captura = `${id}-${t.id}.png`;
  await page.screenshot({ path: path.join(SALIDA, 'capturas', captura), clip: { x: 0, y: 0, width: t.w, height: t.h } });
  const fila = { id, nombre, tamano: t.id, clase, claseEsperada: t.clase, captura, ...m, extra };
  filas.push(fila);
  console.log(`  ${id} ${t.id}: clase ${clase}${clase === t.clase ? '' : ' ✗(' + t.clase + ')'} · toques ${m.toques.length} · desbordes ${m.desbordes.length} · contraste bajo ${m.contraste.bajos.length}/${m.contraste.medidos} (escena ${m.contraste.sobreEscena}) · fps ${m.fps?.dentro ? 'sí' : 'NO'} ${JSON.stringify(extra)}`);
  return m;
}

/** Elige una pieza con «Ajustar» tocándola en uno de varios puntos hasta que el selector aparezca. */
async function elegir(page, k, uid, selector, puntos) {
  await cerrarHoja(page, k.tactil);
  const pos = (await k.estado()).grafo.piezas.find((p) => p.uid === uid).posicion;
  const candidatos = [];
  for (const q of puntos ?? [undefined, 'eje', 'salida', 'base', 'y+']) candidatos.push(await page.evaluate(([u, p]) => window.__blocky.enPantalla(u, p), [uid, q]));
  for (const [dx, dz] of [[0, 0.24], [0, -0.24], [0.24, 0], [-0.24, 0]]) candidatos.push(await page.evaluate(([x, y, z]) => window.__blocky.escena.aPantalla([x, y, z]), [pos[0] + dx, pos[1], pos[2] + dz]));
  for (const c of candidatos) {
    if (!c) continue;
    const hit = await page.evaluate((q) => window.__blocky.escena.raycastPiezas(q.x, q.y), c);
    if (hit && hit.pieza !== uid) continue;
    await tocarYAjustar(page, k.tactil, c);
    if (await page.locator(selector).first().isVisible().catch(() => false)) return true;
  }
  return false;
}


/** ¿Se puede tocar `sel`? Desplaza la hoja que lo contiene (como el dedo) hasta que su centro quede dentro de ella y sin nada encima. */
async function alcanzar(page, sel) {
  return page.evaluate(async (s) => {
    const el = document.querySelector(s);
    if (!el) return { ok: false, motivo: 'no existe' };
    let sc = el.closest('.bl-forma, .bl-hoja, .bl-motor');
    if (!sc || !(sc.scrollHeight > sc.clientHeight + 2)) {
      sc = el.parentElement;
      while (sc && !(sc.scrollHeight > sc.clientHeight + 2 && /(auto|scroll)/.test(getComputedStyle(sc).overflowY))) sc = sc.parentElement;
    }
    const prueba = () => {
      const r = el.getBoundingClientRect();
      const x = r.left + r.width / 2;
      const y = r.top + r.height / 2;
      const hoja = sc ? sc.getBoundingClientRect() : { top: 0, bottom: innerHeight };
      const t = document.elementFromPoint(x, y);
      return { x, y, dentro: r.top >= hoja.top && r.bottom <= hoja.bottom && x >= 0 && x <= innerWidth, hit: t === el || el.contains(t), tapa: t ? t.tagName + '.' + t.className.toString().slice(0, 30) : null };
    };
    let r = prueba();
    if (!sc) return { ok: r.dentro && r.hit, ...r, desplazable: false };
    sc.style.scrollBehavior = 'auto';
    const max = sc.scrollHeight - sc.clientHeight;
    for (let y = 0; y <= max + 40; y += 30) {
      sc.scrollTop = Math.min(y, max);
      await new Promise((f) => setTimeout(f, 60));
      r = prueba();
      if (r.dentro && r.hit) return { ok: true, ...r, desplazable: true, scrollTop: sc.scrollTop };
      if (y > max) break;
    }
    return { ok: false, ...r, desplazable: true, ultimoScroll: sc.scrollTop };
  }, sel);
}

async function correr(browser, servido, t) {
  console.log(`\n== ${t.id} · ${t.w} × ${t.h} · ${t.clase} · ${t.tactil ? 'toque' : 'teclado y ratón'} ==`);

  // — Puerta: taller con el panel del actuador (A1) y manejo en el banco (B1 a B3) —
  {
    const { ctx, page } = await abrir(browser, t, 'banco');
    const k = kit(page, t);
    await k.importar(servido.v.puerta);
    await registrar(page, t, 'T0', 'Taller con la puerta (bisagra con motor y cámara)');
    const bis = (await k.estado()).grafo.piezas.find((p) => p.tipo === 'bisagra-motor').uid;
    const ok = await elegir(page, k, bis, '[data-prueba="seccion-actuador"]');
    await registrar(page, t, 'A1', 'Panel del actuador (bisagra elegida con Ajustar)', { abierto: ok });
    await k.tocar('[data-prueba="probar"]');
    await esperar(1800);
    const botones = await page.evaluate(() => [...document.querySelectorAll('[data-prueba^="accion-"]')].filter((e) => e.offsetParent).map((e) => `${e.dataset.prueba}:${Math.round(e.getBoundingClientRect().width)}x${Math.round(e.getBoundingClientRect().height)}`));
    const hudMec = await page.locator('[data-prueba="mecanismos-hud"]').isVisible().catch(() => false);
    const banco = await page.locator('[data-prueba="panel-banco"]').isVisible().catch(() => false);
    await registrar(page, t, 'B1', 'Manejo con la puerta: HUD de mecanismos, botones, banco', { botones: botones.join(' '), hudMecanismos: hudMec, panelBanco: banco });
    // Grupo 1: tecla 1 o botón; alternar → se abre.
    if (t.tactil) await page.tap('[data-prueba="accion-grupo-1"]').catch(() => {});
    else await page.keyboard.press('Digit1');
    let e = await k.estado();
    const tp = Date.now();
    while (Date.now() - tp < 15000) {
      await esperar(300);
      e = await k.estado();
      const a0 = e.telemetria?.actuadores?.[0];
      if (a0 && a0.posicion > 85) break;
    }
    await esperar(300);
    const act = e.telemetria?.actuadores ?? null;
    await registrar(page, t, 'B2', 'Puerta abierta con el grupo 1', { posicionGrados: act?.[0] ? Math.round(act[0].posicion * 10) / 10 : null, abrioEnS: Math.round((Date.now() - tp) / 100) / 10 });
    // Cámara siguiente.
    const antes = await page.locator('[data-prueba="camara-activa"]').first().innerText().catch(() => '');
    if (t.tactil) await page.tap('[data-prueba="accion-camara"]').catch(() => {});
    else await page.keyboard.press('KeyC');
    await esperar(900);
    const despues = await page.locator('[data-prueba="camara-activa"]').first().innerText().catch(() => '');
    await registrar(page, t, 'B3', 'Cámara siguiente (tecla C o botón)', { antes: antes.replace(/\s+/g, ' '), despues: despues.replace(/\s+/g, ' ') });
    await ctx.close();
  }

  // — Brazo de madera: actuador sin fuerza (A3) —
  {
    const { ctx, page } = await abrir(browser, t, null);
    const k = kit(page, t);
    await k.importar(servido.v.brazo);
    const piezas = (await k.estado()).grafo.piezas.filter((p) => p.tipo === 'bisagra-motor');
    let ok = false;
    for (const b of piezas) {
      ok = await elegir(page, k, b.uid, '[data-prueba="seccion-actuador"]');
      if (ok) break;
    }
    const aviso = await page.locator('[data-prueba="aviso-mecanismo"], [data-prueba="avisos-mecanismo"]').first().innerText().catch(() => '');
    await registrar(page, t, 'A3', 'Panel del actuador con una carga que no puede mover (brazo de madera, taller)', { abierto: ok, avisoEnElPanel: aviso.replace(/\s+/g, ' ').slice(0, 140) });
    await k.tocar('[data-prueba="probar"]');
    await esperar(1500);
    if (t.tactil) await page.tap('[data-prueba="accion-grupo-1"]').catch(() => {});
    else await page.keyboard.press('Digit1');
    let txt = '';
    const tq = Date.now();
    while (Date.now() - tq < 20000 && !txt) {
      await esperar(400);
      txt = await page.locator('[data-prueba="aviso-mecanismo"][data-tipo="sin-fuerza"]').first().innerText().catch(() => '');
    }
    const cuantos = await page.locator('[data-prueba="aviso-mecanismo"][data-tipo="sin-fuerza"]').count();
    await registrar(page, t, 'A4', 'Prueba con el brazo de madera: aviso «sin fuerza» del HUD de mecanismos', { aviso: txt, avisosSinFuerza: cuantos });
    await ctx.close();
  }

  // — Rueda (R1) —
  {
    const { ctx, page } = await abrir(browser, t, null);
    const k = kit(page, t);
    await k.importar(servido.v.carro);
    const { uid, p } = await page.evaluate(() => {
      const b = window.__blocky;
      for (const u of ['r1', 'r2', 'r3', 'r4']) {
        for (const punto of [undefined, 'eje']) {
          const q = b.enPantalla(u, punto);
          const hit = q && b.escena.raycastPiezas(q.x, q.y);
          if (hit && hit.pieza === u) return { uid: u, p: q };
        }
      }
      return { uid: null, p: null };
    });
    let abierto = false;
    if (uid) {
      await tocarYAjustar(page, k.tactil, p);
      abierto = await page.locator('.bl-rueda:not([hidden])').first().isVisible().catch(() => false);
    }
    await registrar(page, t, 'R1', 'Panel de la rueda (radio, ancho, fuerza en el suelo, suspensión)', { rueda: uid, abierto });
    if (abierto) {
      const antesR = await page.locator('[data-rueda="radioM"] [data-campo="valor"]').innerText().catch(() => '?');
      let alc = null;
      for (let i = 0; i < 3; i++) {
        alc = await alcanzar(page, '[data-rueda="radioM"] .bl-forma__mas');
        if (!alc.ok) break;
        await k.tocarEn({ x: alc.x, y: alc.y });
      }
      const radio = await page.locator('[data-rueda="radioM"] [data-campo="valor"]').innerText().catch(() => '?');
      await registrar(page, t, 'R2', 'Panel de la rueda con el radio subido con el dedo o el ratón', { radioAntes: antesR, radio, alcanzable: alc?.ok, tapadoPor: alc?.ok ? null : alc?.tapa });
    }
    await ctx.close();
  }

  // — Diagnóstico (D1 taller, D2 prueba) —
  {
    const { ctx, page } = await abrir(browser, t, 'carga');
    const k = kit(page, t);
    await k.importar(servido.v.camion);
    await esperar(800);
    const banda = await page.locator('[data-prueba="diagnostico"] [data-campo="resumen"]').first().innerText().catch(() => '');
    const marcas = await page.evaluate(() => [...window.__blocky.escena.marcasDeDiagnostico.values()].map((m) => `${m.nivel}${m.causante ? '!' : ''}`).join(','));
    await registrar(page, t, 'D1', 'Diagnóstico en el taller: motor rojo y banda «Falta fuerza»', { banda, marcas });
    await k.tocar('[data-prueba="probar"]');
    await esperar(700);
    let mando;
    if (!t.tactil) mando = { sube: () => page.keyboard.down('KeyW'), baja: () => page.keyboard.up('KeyW') };
    else {
      const j = await page.locator('[data-prueba="joystick"]').boundingBox();
      const c = { x: j.x + j.width / 2, y: j.y + j.height / 2 };
      const cdp = await page.context().newCDPSession(page);
      let abierto = false;
      mando = {
        sube: async () => {
          await cdp.send('Input.dispatchTouchEvent', { type: abierto ? 'touchMove' : 'touchStart', touchPoints: [{ x: c.x, y: c.y - (j.width / 2) * 0.9, id: 7 }] });
          abierto = true;
        },
        baja: async () => {
          if (abierto) await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
          abierto = false;
        },
      };
    }
    const t0 = Date.now();
    let d = null;
    while (Date.now() - t0 < 90000 && !d) {
      await mando.sube();
      await esperar(200);
      const e = await k.estado();
      if (e.modo === 'manejo' && e.diagnostico?.causantes?.length) d = e.diagnostico;
    }
    await esperar(300);
    const bandaV = await page.locator('[data-prueba="diagnostico"] [data-campo="resumen"]').first().innerText().catch(() => '');
    const hudCount = (bandaV.match(/Falta fuerza/g) || []).length;
    const dosAvisos = await page.evaluate(() => [...document.querySelectorAll('[data-prueba="aviso-falta-fuerza"], .bl-hud [data-prueba="aviso-falta-fuerza"]')].filter((e) => e.offsetParent).length);
    await registrar(page, t, 'D2', 'Diagnóstico en la prueba (en vivo, a fondo en la cuesta)', { causante: !!d, banda: bandaV, avisosEnHud: dosAvisos, vecesEnBanda: hudCount, tardoS: Math.round((Date.now() - t0) / 1000) });
    await mando.baja();
    await ctx.close();
  }
}

(async () => {
  fs.mkdirSync(path.join(SALIDA, 'capturas'), { recursive: true });
  const servido = await servir();
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const t0 = Date.now();
  try {
    for (const t of TAMANOS) {
      if (SOLO && t.id !== SOLO) continue;
      try {
        await correr(browser, servido, t);
      } catch (e) {
        console.log(`  ✗ ${t.id}: ${e.message.split('\n')[0]}`);
        errores.push(`${t.id} (script): ${e.message.split('\n')[0]}`);
      }
      fs.writeFileSync(path.join(SALIDA, `resultados${SOLO ? '-' + SOLO : ''}.json`), JSON.stringify({ filas, errores }, null, 1));
    }
  } finally {
    await browser.close();
    await servido.servidor.close();
  }
  console.log(`\n${filas.length} marcos · ${errores.length} errores · ${Math.round((Date.now() - t0) / 1000)} s`);
  if (errores.length) console.log(errores.slice(0, 15).join('\n'));
})();
