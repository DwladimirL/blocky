// BL-T6-CIERRE de punta a punta en Chromium (Playwright): lo que la revisión en vivo de F6 (BL-F6-VIVO) pidió arreglar antes del cierre, en la app real.
// (1) HUD del banco en el teléfono: escena ≥ 55 % en 390 × 844 y 430 × 932, el motivo común en una línea; en 844 × 390 las cifras no se pisan;
//     con el reloj solo, el HUD no dice «sin ejes que medir».
// (2) «Por dentro» en 844 × 390 y 932 × 430: el + de Avance se alcanza y sube el avance.
// (3) «Mi primer motor» girando en el banco: Par máx. y Potencia del HUD mayores que 0.
// (4) Un plano con compresión 16:1 se recorta a 14:1 al abrirlo y «Por dentro» lo avisa (`[data-recortado]`).
// (5) Banco con el motor de 4 cilindros en marcha: el motor en corte ocupa ≥ 25 % del alto de la pantalla; en el taller del banco, la mesa no se dibuja
//     y el motor se puede tocar.
// (6) Sin rectángulo gris: con «Ajustar» abierto en 390 × 844 y 810 × 1080, la captura de la escena no muestra el fondo de la página.
// (7) Avisos delante de las hojas (z-index) y la hoja de guardar un ensamble alta en 390 × 844.
// Uso: node tests/e2e/cierre-f6.cjs. Capturas en tests/capturas/cierre-f6/ (no se suben). Sale con código 1 si algo falla.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const { elegirTodo } = require('./f9-hojas.cjs');

const RAIZ = path.resolve(__dirname, '..', '..');
const CAPTURAS = path.join(RAIZ, 'tests', 'capturas', 'cierre-f6');
const PUERTO = 4271;
const BASE = `http://127.0.0.1:${PUERTO}/`;
const errores = [];
const fallas = [];
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
function afirmar(cond, msg) {
  console.log(`  ${cond ? '✓' : '✗'} ${msg}`);
  if (!cond) fallas.push(msg);
}

const TAM = {
  cv: { id: 'iphone-v', w: 390, h: 844, tactil: true, sa: [47, 34, 0, 0] },
  cvg: { id: 'iphone-grande-v', w: 430, h: 932, tactil: true, sa: [59, 34, 0, 0] },
  ch: { id: 'iphone-h', w: 844, h: 390, tactil: true, sa: [0, 21, 47, 47] },
  chg: { id: 'iphone-grande-h', w: 932, h: 430, tactil: true, sa: [0, 21, 59, 59] },
  m: { id: 'ipad-v', w: 810, h: 1080, tactil: true, sa: [20, 0, 0, 0] },
  a: { id: 'laptop', w: 1280, h: 800, tactil: false, sa: [0, 0, 0, 0] },
};

async function abrir(browser, t, consulta) {
  const ctx = await browser.newContext({ viewport: { width: t.w, height: t.h }, isMobile: t.tactil, hasTouch: t.tactil, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errores.push(`${t.id}: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && errores.push(`${t.id} consola: ${m.text()}`));
  await page.goto(BASE + consulta);
  await page.waitForFunction(() => window.__blocky, null, { timeout: 120000 });
  const [st, sb, sl, sr] = t.sa;
  await page.addStyleTag({ content: `:root { --sa-t: ${st}px; --sa-b: ${sb}px; --sa-l: ${sl}px; --sa-r: ${sr}px; }` });
  await esperar(500);
  const tocar = async (sel) => {
    const l = page.locator(`${sel} >> visible=true`).first();
    if (t.tactil) await l.tap({ timeout: 6000 });
    else await l.click({ timeout: 6000 });
    await esperar(250);
  };
  const tocarEn = async (p) => {
    if (t.tactil) await page.touchscreen.tap(p.x, p.y);
    else await page.mouse.click(p.x, p.y);
    await esperar(500);
  };
  /** Toca una pieza donde la escena la encuentra (centro o un punto de unión que el raycast da como esa pieza). */
  const tocarPieza = async (filtro) => {
    const p = await page.evaluate((f) => {
      const b = window.__blocky;
      for (const pz of b.estado().grafo.piezas.filter((x) => new RegExp(f).test(x.tipo) || x.uid === f)) {
        for (const punto of [undefined, 'y+', 'x+', 'z+', 'x-', 'z-']) {
          const q = b.enPantalla(pz.uid, punto);
          const e = q && document.elementFromPoint(q.x, q.y);
          const hit = q && e && e.tagName === 'CANVAS' ? b.escena.raycastPiezas(q.x, q.y) : null;
          if (hit && hit.pieza === pz.uid) return q;
        }
      }
      return null;
    }, filtro);
    if (p) await tocarEn(p);
    return !!p;
  };
  const captura = async (nombre) => {
    await esperar(250);
    await page.screenshot({ path: path.join(CAPTURAS, `${t.id}-${nombre}.png`) });
  };
  const ajustar = async () => {
    const b = page.locator('[data-prueba="ctx-ajustar"]:not([aria-pressed="true"]) >> visible=true').first();
    if (await b.count()) {
      if (t.tactil) await b.tap({ timeout: 6000 });
      else await b.click({ timeout: 6000 });
      await esperar(300);
    }
  };
  return { ctx, page, tocar, tocarEn, tocarPieza, ajustar, captura };
}

/** Fracción de la pantalla en la que se ve la escena (puntos de una grilla de 16 px cuyo elemento es el lienzo). */
function escenaLibre() {
  let lienzo = 0;
  let n = 0;
  for (let y = 4; y < innerHeight; y += 16) {
    for (let x = 4; x < innerWidth; x += 16) {
      n++;
      const e = document.elementFromPoint(x, y);
      if (e && e.tagName === 'CANVAS') lienzo++;
    }
  }
  return lienzo / n;
}

/** Cuántos píxeles de una franja de la captura tienen el color exacto del fondo de la página (el lienzo no se dibujó ahí). */
async function pixelesDeFondo(page, franja) {
  const png = (await page.screenshot({ clip: { x: 0, y: 0, width: page.viewportSize().width, height: page.viewportSize().height } })).toString('base64');
  return page.evaluate(
    async ([datos, f]) => {
      const img = new Image();
      img.src = 'data:image/png;base64,' + datos;
      await img.decode();
      const c = document.createElement('canvas');
      c.width = img.width;
      c.height = img.height;
      const ctx = c.getContext('2d');
      ctx.drawImage(img, 0, 0);
      const fondo = getComputedStyle(document.body).backgroundColor.match(/\d+/g).map(Number);
      const d = ctx.getImageData(f.x, f.y, f.w, f.h).data;
      let iguales = 0;
      for (let i = 0; i < d.length; i += 4) if (d[i] === fondo[0] && d[i + 1] === fondo[1] && d[i + 2] === fondo[2]) iguales++;
      // Solo cuentan los puntos que son lienzo (no un panel encima).
      return { iguales, total: d.length / 4 };
    },
    [png, franja],
  );
}

async function hudDelBanco(browser) {
  for (const t of [TAM.cv, TAM.cvg]) {
    console.log(`\n== (1) HUD del banco · ${t.id} ==`);
    const s = await abrir(browser, t, '?escenario=banco&ejemplo=motor-banco');
    await s.tocar('[data-prueba="probar"]');
    await s.page.waitForSelector('.bl-banco6:not([hidden])', { timeout: 10000 });
    await esperar(1200);
    const libre = await s.page.evaluate(escenaLibre);
    // F9: la barra contextual del motor elegido ocupa el borde del teléfono. Desvío declarado en Seleccion.md v2 (decisión 2b de F9: el teléfono
    // no se diseña, solo no se rompe): se exige ≥ 50 % en vez de ≥ 55 %.
    afirmar(libre >= 0.5, `escena ${(libre * 100).toFixed(1)} % (≥ 50 %; BancoMotor.md pide 55 %, desvío declarado en Seleccion.md v2)`);
    const motivo = await s.page.evaluate(() => {
      const e = document.querySelector('[data-prueba="hud-motivo"]');
      return e ? { alto: e.getBoundingClientRect().height, texto: e.textContent } : null;
    });
    afirmar(!!motivo && motivo.alto <= 20 && /Giro máx\., Par máx\. y Potencia: nada gira/.test(motivo.texto), `motivo común en una línea (${motivo ? Math.round(motivo.alto) + ' px' : 'no está'})`);
    await s.captura('01-banco-quieto');
    await s.ctx.close();
  }
  for (const t of [TAM.ch, TAM.chg]) {
    console.log(`\n== (1) HUD del banco · ${t.id} ==`);
    const s = await abrir(browser, t, '?escenario=banco&ejemplo=motor-banco');
    await s.tocar('[data-prueba="probar"]');
    await s.page.waitForSelector('.bl-banco6:not([hidden])', { timeout: 10000 });
    await esperar(1200);
    const pisadas = await s.page.evaluate(() => {
      const cajas = [...document.querySelectorAll('.bl-hud__cifra')].filter((e) => e.getClientRects().length).map((e) => [e.dataset.nombre, e.getBoundingClientRect()]);
      const malas = [];
      for (let i = 0; i < cajas.length; i++)
        for (let j = i + 1; j < cajas.length; j++) {
          const [na, a] = cajas[i];
          const [nb, b] = cajas[j];
          if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) malas.push(`${na}/${nb}`);
        }
      return malas;
    });
    afirmar(pisadas.length === 0, `las cifras del HUD no se pisan${pisadas.length ? ' — ' + pisadas.join(', ') : ''}`);
    await s.captura('01-banco-quieto');
    await s.ctx.close();
  }
  console.log(`\n== (1) HUD con el reloj solo · ${TAM.cv.id} ==`);
  const s = await abrir(browser, TAM.cv, '?escenario=banco&ejemplo=primer-reloj');
  await s.tocar('[data-prueba="probar"]');
  await esperar(1500);
  const hud = (await s.page.textContent('.bl-hud')).replace(/\s+/g, ' ');
  afirmar(!/sin ejes que medir/.test(hud) && /Período/.test(hud), 'con el reloj, el HUD dice el período y no «sin ejes que medir»');
  await s.captura('02-reloj');
  await s.ctx.close();
}

async function porDentroHorizontal(browser) {
  for (const t of [TAM.ch, TAM.chg]) {
    console.log(`\n== (2) «Por dentro» · ${t.id} ==`);
    const s = await abrir(browser, t, '?escenario=banco&ejemplo=motor-banco');
    afirmar(await s.tocarPieza('motor-cilindros'), 'se toca el motor');
    await s.ajustar(); // F9: tocar la pieza la elige; «Ajustar» sale en su barra contextual
    await s.tocar('[data-prueba="tab-por-dentro"]');
    const antes = await s.page.evaluate(() => window.__blocky.estado().grafo.piezas.find((p) => p.motor?.mecanica)?.motor.mecanica.avanceGrados ?? null);
    let ok = true;
    try {
      for (let i = 0; i < 3; i++) await s.tocar('[data-barra-mec="avanceGrados"] .bl-forma__mas');
    } catch {
      ok = false;
    }
    const despues = await s.page.evaluate(() => window.__blocky.estado().grafo.piezas.find((p) => p.motor?.mecanica)?.motor.mecanica.avanceGrados ?? null);
    afirmar(ok && despues !== null && despues > (antes ?? 0), `el + de Avance se alcanza y sube (${antes}° → ${despues}°)`);
    await s.captura('03-por-dentro-avance');
    await s.ctx.close();
  }
}

async function primerMotor(browser) {
  const t = TAM.a;
  console.log(`\n== (3) «Mi primer motor» en el banco · ${t.id} ==`);
  const s = await abrir(browser, t, '?escenario=banco&ejemplo=primer-motor');
  await s.tocar('[data-prueba="probar"]');
  await esperar(800);
  await s.page.keyboard.down('w');
  await esperar(3500);
  const ejes = await s.page.evaluate(() => window.__blocky.estado().telemetria.ejesBanco);
  const hud = (await s.page.textContent('.bl-hud')).replace(/\s+/g, ' ');
  await s.page.keyboard.up('w');
  const k1 = ejes.find((e) => e.uid === 'k1');
  afirmar(!!k1 && k1.rpm > 150 && k1.parNm > 0 && k1.potenciaKW > 0, `gira con par y potencia (${k1 ? `${Math.round(k1.rpm)} rpm · ${k1.parNm.toFixed(2)} N·m · ${k1.potenciaKW.toFixed(3)} kW` : 'sin lectura'})`);
  afirmar(!/Par máx\. 0,0 N·m/.test(hud) && !/Potencia 0,00 kW/.test(hud), `el HUD no dice 0,0 N·m ni 0,00 kW (${(hud.match(/Par máx\.[^G]*?kW/) || [''])[0].trim()})`);
  await s.captura('04-primer-motor');
  await s.ctx.close();
}

async function recorteAlAbrir(browser, plano) {
  const t = TAM.a;
  console.log(`\n== (4) Plano con compresión 16:1 · ${t.id} ==`);
  const s = await abrir(browser, t, '?escenario=banco');
  await s.tocar('[data-prueba="planos"]');
  await s.page.setInputFiles('.bl-planos__importar input', { name: 'Motor recortado.json', mimeType: 'application/json', buffer: Buffer.from(plano.json) });
  await s.page.waitForFunction((n) => window.__blocky.estado().grafo.piezas.length === n, plano.piezas, { timeout: 20000 });
  await esperar(500);
  if (await s.page.locator('[data-prueba="modal-planos"]').isVisible()) await s.page.click('[data-accion="cerrar-planos"]').catch(() => {});
  const comp = await s.page.evaluate(() => window.__blocky.estado().grafo.piezas.find((p) => p.motor?.mecanica)?.motor.mecanica.compresion);
  afirmar(comp === 14, `la compresión queda en 14:1 al abrir (${comp})`);
  afirmar(await s.tocarPieza('motor-cilindros'), 'se toca el motor');
  await s.ajustar(); // F9: tocar la pieza la elige; «Ajustar» sale en su barra contextual
  await s.tocar('[data-prueba="tab-por-dentro"]');
  const aviso = await s.page.evaluate(() => {
    const e = document.querySelector('[data-seccion="por-dentro"][data-recortado]');
    return e ? e.querySelector('.bl-pd__recorte')?.textContent ?? '' : null;
  });
  afirmar(aviso !== null && /16/.test(aviso) && /14/.test(aviso), `«Por dentro» avisa el recorte (${aviso})`);
  await s.captura('05-recorte');
  await s.ctx.close();
}

async function encuadre(browser) {
  for (const t of [TAM.a, TAM.cv]) {
    console.log(`\n== (5) Motor del banco · ${t.id} ==`);
    const s = await abrir(browser, t, '?escenario=banco&ejemplo=motor-banco');
    const taller = await s.page.evaluate(() => window.__blocky.escena.obstaculosMundo.visible);
    afirmar(taller === false, 'en el taller del banco la mesa no se dibuja');
    afirmar(await s.tocarPieza('motor-cilindros'), 'en el taller del banco el motor se puede tocar');
    await s.ajustar(); // F9: tocar la pieza la elige; «Ajustar» sale en su barra contextual
    await s.tocar('[data-prueba="probar"]');
    await s.page.waitForSelector('.bl-banco6:not([hidden])', { timeout: 10000 });
    for (let i = 0; i < 12; i++) await s.tocar('[data-barra="acelerador"] .bl-forma__mas');
    await esperar(2500);
    const alto = await s.page.evaluate(() => {
      const e = window.__blocky.escena;
      const m = e.piezasManejo.get('motor').malla;
      const caja = new m.position.constructor();
      const b = { min: [Infinity, Infinity], max: [-Infinity, -Infinity] };
      m.geometry.computeBoundingBox();
      const g = m.geometry.boundingBox;
      m.updateMatrixWorld(true);
      e.camaraManejo.updateMatrixWorld();
      for (let i = 0; i < 8; i++) {
        caja.set(i & 1 ? g.max.x : g.min.x, i & 2 ? g.max.y : g.min.y, i & 4 ? g.max.z : g.min.z).applyMatrix4(m.matrixWorld).project(e.camaraManejo);
        b.min[1] = Math.min(b.min[1], caja.y);
        b.max[1] = Math.max(b.max[1], caja.y);
      }
      return ((b.max[1] - b.min[1]) / 2) * innerHeight;
    });
    afirmar(alto >= 0.25 * t.h, `el motor en corte mide ${Math.round(alto)} px de alto (≥ 25 % de ${t.h})`);
    await s.captura('06-banco-marcha');
    await s.ctx.close();
  }
}

async function sinRectanguloGris(browser) {
  for (const [t, franja] of [
    [TAM.cv, { x: 60, y: 100, w: 320, h: 160 }],
    [TAM.m, { x: 60, y: 80, w: 420, h: 300 }],
  ]) {
    console.log(`\n== (6) Sin rectángulo gris · ${t.id} ==`);
    const s = await abrir(browser, t, '?escenario=banco&ejemplo=primer-motor');
    afirmar(await s.tocarPieza('cilindro-combustion'), 'se toca el cilindro');
    await s.ajustar(); // F9: tocar la pieza la elige; «Ajustar» sale en su barra contextual
    await esperar(800);
    const r = await pixelesDeFondo(s.page, franja);
    afirmar(r.iguales < r.total * 0.02, `la escena se dibuja entera arriba (${r.iguales} de ${r.total} píxeles con el fondo de la página)`);
    await s.captura('07-ajustar-cilindro');
    await s.ctx.close();
  }
}

async function avisosYHoja(browser, plano) {
  const t = TAM.cv;
  console.log(`\n== (7) Avisos y hoja de guardar · ${t.id} ==`);
  const s = await abrir(browser, t, '');
  const z = await s.page.evaluate(() => {
    const cs = getComputedStyle(document.documentElement);
    return { avisos: Number(getComputedStyle(document.querySelector('.bl-avisos')).zIndex), hoja: Number(cs.getPropertyValue('--z-sheet')) };
  });
  afirmar(z.avisos > z.hoja, `los avisos van delante de las hojas (z ${z.avisos} > ${z.hoja})`);
  await s.tocar('[data-prueba="planos"]');
  await s.page.setInputFiles('.bl-planos__importar input', { name: 'Motor y tanque.json', mimeType: 'application/json', buffer: Buffer.from(plano.json) });
  await s.page.waitForFunction((n) => window.__blocky.estado().grafo.piezas.length === n, plano.piezas, { timeout: 20000 });
  await esperar(400);
  if (await s.page.locator('[data-prueba="modal-planos"]').isVisible()) await s.page.click('[data-accion="cerrar-planos"]').catch(() => {});
  // F9: «Elegir lo unido»; F10 (cierre de la tanda 6, D-94): la barra lleva «Guardar como pieza» y «Guardar como ensamble» está en «Más».
  await elegirTodo(s.page, t.tactil);
  await s.tocar('[data-prueba="ctx-mas"]');
  await s.tocar('.bl-ctx-menu [data-prueba="ctx-guardar"]');
  await s.page.waitForSelector('.bl-ensamble-guardar:not([hidden])', { timeout: 5000 });
  await esperar(300);
  const h = await s.page.evaluate(() => {
    const e = document.querySelector('.bl-ensamble-guardar');
    const r = e.getBoundingClientRect();
    const dentro = (sel) => {
      const x = e.querySelector(sel);
      if (!x) return false;
      const c = x.getBoundingClientRect();
      return c.top >= r.top - 1 && c.bottom <= r.bottom + 16; // el pie es fijo con un margen negativo (`.bl-ens__pie`)
    };
    return { alto: r.height, scroll: e.scrollHeight, cifras: dentro('.bl-ens__cifras'), punto: dentro('[data-ens="sumar-punto"]'), guardar: dentro('[data-ens="guardar"]') };
  });
  // Antes medía 142 px y solo se veían el nombre y el pie: ahora se ven las cifras, los puntos de montaje y el pie sin desplazar.
  afirmar(h.alto >= 230 && h.cifras && h.punto && h.guardar, `la hoja de guardar mide ${Math.round(h.alto)} px de ${h.scroll} px y deja ver cifras, «+ Punto» y «Guardar» (antes 142 px)`);
  const libre = await s.page.evaluate(escenaLibre);
  afirmar(libre >= 0.5, `con la hoja abierta queda escena (${(libre * 100).toFixed(1)} %)`);
  await s.captura('08-guardar-ensamble');
  await s.ctx.close();
}

(async () => {
  fs.mkdirSync(CAPTURAS, { recursive: true });
  const { createServer } = await import(path.join(RAIZ, 'node_modules', 'vite', 'dist', 'node', 'index.js'));
  const servidor = await createServer({ root: RAIZ, logLevel: 'error', server: { port: PUERTO, strictPort: true, host: '127.0.0.1' } });
  await servidor.listen();
  const serial = await servidor.ssrLoadModule('/src/vehiculo/serializacion.ts');
  const ejm = await servidor.ssrLoadModule('/src/contratos/ejemplos/motor.ts');
  const mot = await servidor.ssrLoadModule('/src/editor/motor.ts');
  const plano = (g) => ({ json: JSON.stringify(serial.serializarGrafo(g)), piezas: g.piezas.length });
  const m4 = ejm.MOTOR_4_CON_MECANICA_EJEMPLO;
  const recortado = plano(mot.motorEnBanco({ ...m4, mecanica: { ...m4.mecanica, compresion: 16 } }));
  const suelto = mot.motorEnBanco();
  delete suelto.anclaBanco;
  const browser = await chromium.launch();
  try {
    await hudDelBanco(browser);
    await porDentroHorizontal(browser);
    await primerMotor(browser);
    await recorteAlAbrir(browser, recortado);
    await encuadre(browser);
    await sinRectanguloGris(browser);
    await avisosYHoja(browser, plano(suelto));
  } catch (e) {
    fallas.push(`se cortó: ${e.message.split('\n')[0]}`);
    console.log('  ✗ se cortó: ' + e.message.split('\n')[0]);
  }
  await browser.close();
  await servidor.close();
  afirmar(errores.length === 0, `sin errores de consola (${errores.length})${errores.length ? ' — ' + errores.slice(0, 3).join(' | ') : ''}`);
  console.log(fallas.length ? `\n${fallas.length} falla(s)` : '\nTodo en verde');
  process.exit(fallas.length ? 1 : 0);
})();
