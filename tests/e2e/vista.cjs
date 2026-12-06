// BL-T4-VISTA de punta a punta en Chromium (Playwright), en laptop (1280 × 800, ratón y teclado) y en teléfono (390 × 844, toque emulado):
//   1) Panel de la rueda: con «Ajustar» se toca una rueda, se cambia el radio (teclado en el laptop, botón + con el dedo en el teléfono) y se ven las cifras moverse
//      (fuerza en el suelo, par en esta rueda, frecuencia y hundimiento); la rueda se dibuja con el radio nuevo; deshacer lo revierte.
//   2) Diagnóstico: un diagnóstico CALCULADO por `diagnosticarTaller` sobre el camión de un motor (déficit de par en la cuesta) se muestra en el taller (estimado) y,
//      al probar, en vivo, con piezas en amarillo y rojo y el causante con su insignia. El cálculo aún no está enganchado en `src/main.ts` (lo hace el cierre):
//      se inyecta con el evento `bl:diagnostico`, que escuchan la interfaz y la escena.
//   3) Un actuador sin fuerza (75 kg en una bisagra de 200 N·m) da UN solo aviso en el HUD de mecanismos, con el texto de la física y sus cifras.
// Capturas en tests/capturas/vista/. Uso: node tests/e2e/vista.cjs   (no hace falta construir: levanta Vite en modo desarrollo).
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const { abrirHoja, cerrarHoja, tocarYAjustar } = require('./f9-hojas.cjs');

const RAIZ = path.resolve(__dirname, '..', '..');
const CAPTURAS = path.join(RAIZ, 'tests', 'capturas', 'vista');
const PUERTO = 4191;
const URL_BASE = `http://127.0.0.1:${PUERTO}/`;
const errores = [];
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

function afirmar(cond, msg) {
  if (!cond) throw new Error('FALLA: ' + msg);
  console.log('  ✓ ' + msg);
}

async function servir() {
  const { createServer } = await import('vite');
  const servidor = await createServer({ root: RAIZ, logLevel: 'error', server: { port: PUERTO, strictPort: true, host: '127.0.0.1' } });
  await servidor.listen();
  const serial = await servidor.ssrLoadModule('/src/vehiculo/serializacion.ts');
  const ejemplos = await servidor.ssrLoadModule('/src/contratos/ejemplos/index.ts');
  const camion = await servidor.ssrLoadModule('/src/mundo/camion-referencia.ts');
  const catalogo = await servidor.ssrLoadModule('/src/catalogo/index.ts');
  const diag = await servidor.ssrLoadModule('/src/diagnostico/diagnostico.ts');
  const carro = await servidor.ssrLoadModule('/src/stats/carro.ts');
  const brazo = await servidor.ssrLoadModule('/tests/unit/actuadores/ayudas.ts');
  const def = catalogo.cargarCatalogo().obtener;
  const json = (g) => ({ json: JSON.stringify(serial.serializarGrafo(g)), piezas: g.piezas.length, grafo: g });
  const unMotor = camion.camionDeReferencia({ motores: 1 });
  // El diagnóstico del camión de un motor en el taller, calculado de verdad: es el que dice «Falta fuerza: necesitas 838 N·m, tienes 531 N·m».
  const diagnostico = diag.diagnosticarTaller(unMotor, def, carro.calcularHojaCarro(unMotor, def));
  return {
    servidor,
    grafos: { carro: json(ejemplos.CARRO_EJEMPLO), camion: json(unMotor), brazo: json(brazo.carroConBrazo({ material: 'madera' })) },
    diagnostico: JSON.parse(JSON.stringify(diagnostico)),
  };
}

function crearKit(page, nombre, tactil) {
  let n = 0;
  return {
    async captura(paso) {
      n++;
      const archivo = `${nombre}-${String(n).padStart(2, '0')}-${paso}.jpg`;
      await esperar(400);
      await page.screenshot({ path: path.join(CAPTURAS, archivo), type: 'jpeg', quality: 84 });
      console.log('  📷 ' + archivo);
    },
    estado: () => page.evaluate(() => window.__blocky.estado()),
    async tocar(sel) {
      if (tactil) await page.tap(sel);
      else await page.click(sel);
      await esperar(220);
    },
    async tocarEn(p) {
      if (tactil) await page.touchscreen.tap(p.x, p.y);
      else await page.mouse.click(p.x, p.y);
      await esperar(300);
    },
  };
}

async function abrir(browser, opciones, etiqueta, escenario) {
  const ctx = await browser.newContext(opciones);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errores.push(`${etiqueta}: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') errores.push(`${etiqueta} consola: ${m.text()}`);
  });
  await page.goto(URL_BASE + (escenario ? `?escenario=${escenario}` : ''));
  await page.waitForFunction(() => window.__blocky, null, { timeout: 60000 });
  return { ctx, page };
}

async function importar(page, kit, tactil, grafo, nombre) {
  await kit.tocar('[data-prueba="planos"]');
  await page.setInputFiles('.bl-planos__importar input', { name: `${nombre}.json`, mimeType: 'application/json', buffer: Buffer.from(grafo.json) });
  await page.waitForFunction((n) => window.__blocky.estado().grafo.piezas.length === n, grafo.piezas, { timeout: 10000 });
  await esperar(300);
  const modal = page.locator('[data-prueba="modal-planos"]');
  if (await modal.isVisible()) await page.click('[data-accion="cerrar-planos"]').catch(() => {});
  await esperar(200);
}

const texto = (page, sel) => page.locator(sel).first().innerText();
const radioDe = (page, uid) => page.evaluate((u) => window.__blocky.estado().grafo.piezas.find((p) => p.uid === u).rueda?.radioM ?? null, uid);
/** El radio con que está dibujada la malla de una rueda (la mitad del lado más largo de su caja). */
const radioDibujado = (page, uid) =>
  page.evaluate((u) => {
    const m = window.__blocky.escena.mallas.get(u);
    if (!m) return null;
    // Desde BL-MOD parte 7 la rueda es goma + llanta (ya no un CylinderGeometry): el radio es la mitad del lado más largo de su caja.
    m.geometry.computeBoundingBox();
    const b = m.geometry.boundingBox;
    return Math.round((Math.max(b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z) / 2) * 1e6) / 1e6;
  }, uid);
const celda = (page, clave, que) => page.evaluate(([k, q]) => document.querySelector(`[data-prueba="motor-vista"] tr[data-clave="${k}"] ${q}`)?.textContent?.trim() ?? null, [clave, que]);

/** 1) Panel de la rueda. */
async function probarRueda(browser, nombre, opciones, tactil, datos) {
  console.log(`\n== ${nombre}: panel de la rueda ==`);
  const { ctx, page } = await abrir(browser, opciones, `${nombre}-rueda`);
  const kit = crearKit(page, `${nombre}-rueda`, tactil);
  await importar(page, kit, tactil, datos.carro, 'carro');
  // Una rueda que la cámara vea de verdad: la primera cuyo centro (o su cara exterior) da en ella con un rayo.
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
  afirmar(uid !== null, `hay una rueda a la vista para tocar (${uid})`);
  await tocarYAjustar(page, tactil, p);
  await page.waitForSelector('.bl-rueda:not([hidden])', { timeout: 5000 });
  afirmar(true, 'al tocar la rueda se abre el panel de la rueda (.bl-rueda)');
  afirmar((await texto(page, '[data-prueba="panel-motor"] [data-campo="titulo"]')).startsWith('Rueda'), 'el título dice «Rueda · …»');
  const valor0 = await texto(page, '[data-rueda="radioM"] [data-campo="valor"]');
  afirmar(valor0 === '0,35', `el radio empieza en 0,35 m (${valor0})`);
  const rango = await page.evaluate(() => {
    const r = document.querySelector('[data-rueda="radioM"] input');
    return [r.min, r.max, r.step];
  });
  afirmar(rango.join() === '0.05,0.8,0.01', `el deslizador del radio va de 0,05 a 0,8 m de a 0,01 (BL-MOD parte 7) (${rango})`);
  await kit.captura('01-panel-normal');

  // Cifras antes de tocar nada: la hoja del carro con la rueda de serie.
  const dibujo0 = await radioDibujado(page, uid);
  afirmar(Math.abs(dibujo0 - 0.35) < 1e-6, `la rueda se dibuja con 0,35 m (${dibujo0})`);

  // Cambiar el radio: teclado (flecha derecha en el deslizador) en el laptop, botón + con el dedo en el teléfono. 15 pasos de 0,01 m (BL-MOD parte 7): 0,35 → 0,50 m.
  for (let i = 0; i < 15; i++) {
    if (tactil) await page.tap('[data-rueda="radioM"] .bl-forma__mas');
    else {
      await page.focus('[data-rueda="radioM"] input');
      await page.keyboard.press('ArrowRight');
    }
    await esperar(180);
  }
  const radio1 = await radioDe(page, uid);
  afirmar(radio1 !== null && Math.abs(radio1 - 0.5) < 1e-6, `${tactil ? 'con el dedo (+)' : 'con el teclado (→)'} el radio de la rueda pasa a 0,50 m en el grafo (${radio1})`);
  const dibujo1 = await radioDibujado(page, uid);
  afirmar(Math.abs(dibujo1 - 0.5) < 1e-6, `la rueda se dibuja con el radio nuevo (${dibujo1} m)`);
  afirmar((await texto(page, '[data-rueda="radioM"] [data-campo="valor"]')) === '0,50', 'el panel muestra 0,50 m');
  const antes = await celda(page, 'fuerzaSuelo', '.bl-vista__antes');
  const despues = await celda(page, 'fuerzaSuelo', '.bl-vista__despues');
  const parAntes = await celda(page, 'parEje', '.bl-vista__antes');
  const parDespues = await celda(page, 'parEje', '.bl-vista__despues');
  console.log(`  fuerza en el suelo: ${antes} → ${despues}; par en esta rueda: ${parAntes} → ${parDespues}`);
  const num = (t) => Number(String(t).replace(/\./g, '').replace(',', '.').replace(/[^\d.-]/g, ''));
  afirmar(num(despues.split(' ')[0]) < num(antes), 'la fuerza en el suelo baja al subir el radio (las cifras se mueven)');
  afirmar(num(parDespues.split(' ')[0]) === num(parAntes), 'el par en el eje no cambia con el radio');
  afirmar((await page.locator('[data-prueba="motor-vista"] tbody tr[data-clave]').count()) === 6, 'seis filas ▲▼ con unidad: par, fuerza, aceleración, velocidad, frecuencia y hundimiento');
  afirmar((await texto(page, '[data-prueba="motor-vista"] tr[data-clave="fuerzaSuelo"]')).includes('N'), 'la fuerza en el suelo lleva su unidad (N)');
  afirmar(((await page.getAttribute('[data-prueba="motor-vista"] tr[data-clave="fuerzaSuelo"]', 'data-mueve')) ?? '').length > 20, 'y dice qué la sube o la baja');
  await kit.captura('02-radio-0-50');

  // Deshacer lo cubre (un paso por cada + o →: quince).
  for (let i = 0; i < 15; i++) await kit.tocar('[data-prueba="deshacer"]');
  const radio2 = await radioDe(page, uid);
  afirmar(radio2 === null, `deshacer devuelve la rueda a su medida de serie (${radio2})`);
  afirmar(Math.abs((await radioDibujado(page, uid)) - 0.35) < 1e-6, 'y el dibujo vuelve a 0,35 m');

  // Tope del rango: el + queda desactivado y sale la línea de aviso.
  await page.evaluate((u) => {
    const r = document.querySelector('[data-rueda="radioM"] input');
    r.value = '0.8';
    r.dispatchEvent(new Event('input', { bubbles: true }));
    r.dispatchEvent(new Event('change', { bubbles: true }));
  }, uid);
  await esperar(250);
  afirmar(await page.locator('[data-rueda="radioM"] .bl-forma__mas').isDisabled(), 'en el tope (0,80 m) el + queda desactivado');
  const avisoRadio = await texto(page, '[data-campo="rueda-aviso"]');
  afirmar(avisoRadio === 'El radio va de 0,05 a 0,80 m.', `y sale «El radio va de 0,05 a 0,80 m.» (${avisoRadio})`);
  afirmar(((await page.getAttribute('[data-rueda="radioM"] .bl-forma__mas', 'aria-label')) ?? '').length > 0, 'los botones − y + tienen nombre accesible');
  const caja = await page.locator('[data-rueda="radioM"] .bl-forma__mas').boundingBox();
  afirmar(caja.width >= 36 && caja.height >= 36, `el + tiene zona de toque suficiente (${Math.round(caja.width)} × ${Math.round(caja.height)} px)`);
  await kit.captura('03-radio-en-el-tope');
  // Medida elegida y dibujada también en la prueba.
  await kit.tocar('[data-prueba="probar"]');
  await esperar(700);
  const enPrueba = await page.evaluate((u) => {
    const e = window.__blocky.escena.piezasManejo.get(u);
    if (!e) return null;
    e.malla.geometry.computeBoundingBox();
    const b = e.malla.geometry.boundingBox;
    return Math.round((Math.max(b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z) / 2) * 1e6) / 1e6;
  }, uid);
  afirmar(enPrueba !== null && Math.abs(enPrueba - 0.8) < 1e-6, `al probar, la rueda también se dibuja con su radio (${enPrueba} m)`);
  await kit.captura('04-rueda-en-la-prueba');
  await ctx.close();
}

/** 2) Diagnóstico en el taller (estimado) y en la prueba (en vivo). */
async function probarDiagnostico(browser, nombre, opciones, tactil, datos) {
  console.log(`\n== ${nombre}: diagnóstico ==`);
  const { ctx, page } = await abrir(browser, opciones, `${nombre}-diag`, 'carga');
  const kit = crearKit(page, `${nombre}-diag`, tactil);
  await importar(page, kit, tactil, datos.camion, 'camion');
  const d = datos.diagnostico;
  console.log(`  diagnóstico calculado: ${d.marcadas.length} marcadas (${d.marcadas.map((m) => `${m.uid}:${m.nivel}`).join(', ')}), causantes: ${d.causantes.map((c) => c.uid ?? c.deficit?.recurso).join(', ')}`);
  afirmar(d.causantes.length >= 1 && d.marcadas.some((m) => m.nivel === 'rojo'), 'el cálculo del taller da un causante y una pieza en rojo para el camión en la cuesta');
  const inyectar = (diag) => page.evaluate((x) => document.dispatchEvent(new CustomEvent('bl:diagnostico', { detail: { diagnostico: x } })), diag);
  const marcas = () => page.evaluate(() => [...window.__blocky.escena.marcasDeDiagnostico.values()]);

  // — Taller: estimado —
  await inyectar(d);
  await esperar(300);
  const aviso = page.locator('.bl-diag');
  afirmar(await aviso.isVisible(), 'el taller muestra el aviso de diagnóstico');
  afirmar((await aviso.getAttribute('class')).includes('bl-diag--pasado'), 'con una pieza en rojo, el aviso es «pasado»');
  afirmar((await aviso.getAttribute('data-estimado')) !== null, 'en el taller va marcado como estimado («estimado sin simular»)');
  const t = await texto(page, '.bl-diag [data-campo="resumen"]');
  console.log(`  aviso: ${t}`);
  afirmar(/Falta fuerza: necesitas \d[\d.]* N·m, tienes \d[\d.]* N·m/.test(t), 'el aviso dice la cifra con unidad: «Falta fuerza: necesitas … N·m, tienes … N·m»');
  const m1 = await marcas();
  afirmar(m1.some((m) => m.nivel === 'rojo') && m1.some((m) => m.causante), 'la escena marca piezas (rojo) y el causante');
  const uidCausa = d.causantes.find((c) => c.uid)?.uid;
  const detalle = await page.evaluate((u) => {
    const m = window.__blocky.escena.mallas.get(u);
    const c = m.material.color;
    return { color: c.getHexString(), hijos: m.children.map((h) => (h.userData.insignia ? 'insignia' : h.userData.diagnostico ? 'contorno' : 'otro')), escalaContorno: m.children.find((h) => h.userData.diagnostico)?.scale.x };
  }, uidCausa);
  console.log(`  causante ${uidCausa}: color #${detalle.color}, hijos ${detalle.hijos.join(',')}`);
  afirmar(detalle.hijos.includes('insignia') && detalle.hijos.includes('contorno'), 'el causante lleva contorno grueso e insignia «!»');
  afirmar(detalle.escalaContorno > 1.06, `el contorno marcado es más grueso que el normal (escala ${detalle.escalaContorno})`);
  if (tactil) await page.tap('.bl-diag__cabeza');
  else await page.click('.bl-diag__cabeza');
  await esperar(250);
  afirmar((await page.locator('.bl-diag__pieza').count()) >= 1 && (await page.locator('.bl-diag--abierto').count()) === 1, 'al tocar el aviso se abre la lista de piezas marcadas');
  await kit.captura('01-taller-estimado');

  // Un cambio del grafo reconstruye las mallas: las marcas siguen puestas.
  await page.evaluate(() => {
    const u = window.__blocky.escena.ultimoGrafo;
    window.__blocky.escena.construirTaller(u.grafo, u.def, u.marcas);
  });
  afirmar((await marcas()).length === m1.length, 'al reconstruir el taller las marcas siguen');

  // — Prueba —: desde el cierre de la tanda 3, `src/main.ts` calcula el diagnóstico en vivo cada 100 ms (`diagnosticarPrueba`) y pisa el que se inyecta
  // por el evento; el en vivo con un causante real lo cubre tests/e2e/cierre-t3.cjs. Aquí se comprueba que al entrar a probar el aviso del taller se limpia.
  await kit.tocar('[data-prueba="probar"]');
  await esperar(900);
  afirmar((await marcas()).length === 0 && !(await aviso.isVisible()), 'al entrar a probar, sin causante real, no quedan marcas ni aviso del taller (lo calcula main.ts)');
  await ctx.close();
}

/** 3) Un actuador sin fuerza: un solo aviso, el de la física. */
async function probarActuador(browser, nombre, opciones, tactil, datos) {
  console.log(`\n== ${nombre}: actuador sin fuerza ==`);
  const { ctx, page } = await abrir(browser, opciones, `${nombre}-act`);
  const kit = crearKit(page, `${nombre}-act`, tactil);
  await importar(page, kit, tactil, datos.brazo, 'brazo');
  // Anota cada aviso emergente que salga (duran 3,5 s): así se cuentan aunque ya se hayan ido.
  await page.evaluate(() => {
    window.__emergentes = [];
    new MutationObserver((ms) => {
      for (const m of ms) for (const n of m.addedNodes) if (n.classList?.contains('bl-aviso')) window.__emergentes.push(n.textContent);
    }).observe(document.querySelector('.bl-avisos'), { childList: true });
  });
  await kit.tocar('[data-prueba="probar"]');
  await esperar(1200);
  // El grupo 1: tecla 1 (laptop) o el botón en pantalla (teléfono).
  if (tactil) await page.tap('[data-prueba="accion-grupo-1"]');
  else await page.keyboard.press('Digit1');
  await esperar(2500);
  const avisos = page.locator('[data-prueba="aviso-mecanismo"][data-tipo="sin-fuerza"]');
  const n = await avisos.count();
  const t = n ? await avisos.first().innerText() : '';
  console.log(`  aviso del HUD: ${t}`);
  afirmar(n === 1, `el HUD da UN solo aviso de «sin fuerza» (${n})`);
  afirmar(/Falta fuerza en Bisagra con motor: necesitas \d+ N·m, tienes 200 N·m/.test(t), 'con el texto de la física y sus dos cifras con unidad');
  const emergentes = await page.evaluate(() => window.__emergentes);
  const deFuerza = emergentes.filter((x) => x.startsWith('Falta fuerza en'));
  // La física también da el aviso al empezar (emergente, desde `src/manejo/prueba.ts`): la interfaz no lo repite si el HUD ya dice lo mismo.
  console.log(`  avisos emergentes con ese texto: ${deFuerza.length}`);
  afirmar(deFuerza.length === 0, 'no sale además como aviso emergente: el aviso es uno solo (el del HUD)');
  await kit.captura('01-actuador-sin-fuerza');
  await ctx.close();
}

async function main() {
  fs.mkdirSync(CAPTURAS, { recursive: true });
  const datos = await servir();
  const browser = await chromium.launch();
  const laptop = { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 };
  const telefono = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true };
  try {
    await probarRueda(browser, 'laptop', laptop, false, datos.grafos);
    await probarRueda(browser, 'telefono', telefono, true, datos.grafos);
    await probarDiagnostico(browser, 'laptop', laptop, false, { camion: datos.grafos.camion, diagnostico: datos.diagnostico });
    await probarDiagnostico(browser, 'telefono', telefono, true, { camion: datos.grafos.camion, diagnostico: datos.diagnostico });
    await probarActuador(browser, 'laptop', laptop, false, datos.grafos);
    await probarActuador(browser, 'telefono', telefono, true, datos.grafos);
    console.log('\nErrores de consola:', errores.length ? errores : 'ninguno');
    if (errores.length) throw new Error('FALLA: hay errores de consola');
    console.log('\n✔ vista.cjs sin fallas');
  } finally {
    await browser.close();
    await datos.servidor.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
