// BL-T4-ACTUADORES (criterios 2 a 4 y 6 de F4) de punta a punta en Chromium (Playwright): una puerta con su bisagra con motor en el grupo 1 y un alerón
// en el grupo 2 se abren y se cierran con el teclado (1280 × 800) y con toque (390 × 844); el banco (`?escenario=banco`) no arranca sin la pieza de
// ancla, dice por qué, y con ancla mide los ejes. Capturas en tests/capturas/actuadores/.
//
// Lo que esta prueba arregla por su cuenta, dentro del servidor de prueba y sin tocar el repo, porque son archivos de otras sesiones (la entrega los pide):
//   1. src/entrada/entrada.ts aún no mapea las teclas 1 a 9 a `grupo1..9`: aquí se añaden en memoria (Digit1..Digit9 y Numpad1..Numpad9).
//   2. src/main.ts llama `puedeManejarse(g, def)` sin el escenario: aquí se le pasa `escenario`, para que el banco pida su ancla.
//   3. src/main.ts no expone la entrada en `__blocky`: aquí se añade `entrada`, para que el toque pulse el botón `grupoN` (aún no hay botón de grupo en pantalla).
// Si esos tres cambios ya están en el repo, los parches no hacen nada y la prueba usa lo real.
// Uso: node tests/e2e/actuadores.cjs   (no hace falta construir: levanta Vite en modo desarrollo)
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..');
const CAPTURAS = path.join(RAIZ, 'tests', 'capturas', 'actuadores');
const PUERTO = 4191;
const BASE = `http://localhost:${PUERTO}/`;
const resultados = { laptop: {}, telefono: {}, errores: [], parches: {} };

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

function afirmar(cond, msg) {
  if (!cond) throw new Error('FALLA: ' + msg);
  console.log('  ✓ ' + msg);
}

/** Parches en memoria del servidor de prueba (ver arriba). */
function parches() {
  return {
    name: 'e2e-actuadores',
    enforce: 'pre',
    transform(code, id) {
      const limpio = id.split('?')[0];
      if (limpio.endsWith('/src/entrada/entrada.ts') && !code.includes('Digit1')) {
        const teclas = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `  Digit${n}: { boton: 'grupo${n}' },\n  Numpad${n}: { boton: 'grupo${n}' },\n`).join('');
        const marca = "  KeyW: { eje: 'acelerar', valor: 1 },\n";
        if (!code.includes(marca)) return null;
        resultados.parches.teclas = true;
        return { code: code.replace(marca, marca + teclas), map: null };
      }
      if (limpio.endsWith('/src/main.ts')) {
        let nuevo = code;
        if (nuevo.includes('puedeManejarse(g, def)')) {
          nuevo = nuevo.replace('puedeManejarse(g, def)', 'puedeManejarse(g, def, escenario)');
          resultados.parches.escenarioEnPuedeManejarse = true;
        }
        if (!/__blocky[\s\S]*\bentrada,/.test(nuevo) && nuevo.includes('    escena,\n  };')) {
          nuevo = nuevo.replace('    escena,\n  };', '    escena,\n    entrada,\n  };');
          resultados.parches.entradaEnBlocky = true;
        }
        return nuevo === code ? null : { code: nuevo, map: null };
      }
      return null;
    },
  };
}

/** Vite en modo desarrollo y los dos vehículos de prueba serializados: la puerta (grupo 1) y el alerón (grupo 2). */
async function servir() {
  const { createServer } = await import('vite');
  const servidor = await createServer({ root: RAIZ, logLevel: 'error', plugins: [parches()], server: { port: PUERTO, strictPort: true, host: '127.0.0.1' } });
  await servidor.listen();
  const serial = await servidor.ssrLoadModule('/src/vehiculo/serializacion.ts');
  const ejemplos = await servidor.ssrLoadModule('/src/contratos/ejemplos/index.ts');
  const puerta = structuredClone(ejemplos.PUERTA_EJEMPLO);
  puerta.nombre = 'Carro con puerta';

  // El alerón: la misma bisagra, de eje X, con una aleta de 0,5 m detrás; plegada va de canto al aire, a 80° de cara.
  const aleron = structuredClone(ejemplos.PUERTA_EJEMPLO);
  aleron.nombre = 'Carro con alerón';
  aleron.piezas = aleron.piezas.filter((p) => p.uid !== 'b7');
  const bisagra = aleron.piezas.find((p) => p.uid === 'a1');
  bisagra.rotacion = [0, 0, -90];
  bisagra.actuador = { grupo: 2, modo: 'alternar', reposo: 0, activo: 80 };
  aleron.piezas.push({ uid: 'f1', tipo: 'aleta', posicion: [-0.25, 0.625, -0.875], rotacion: [90, 0, 90], enGrilla: true });
  aleron.uniones = aleron.uniones.filter((u) => u.uid !== 'u15');
  aleron.uniones.push({ uid: 'u17', tipo: 'fija', a: { pieza: 'a1', punto: 'salida' }, b: { pieza: 'f1', punto: 'x-' } });

  // El mismo carro de la puerta, sin la pieza de ancla, para ver que el banco no arranca.
  const sinAncla = structuredClone(puerta);
  delete sinAncla.anclaBanco;
  const hacer = (g) => ({ json: JSON.stringify(serial.serializarGrafo(g)), piezas: g.piezas.length });
  return { servidor, vehiculos: { puerta: hacer(puerta), aleron: hacer(aleron), sinAncla: hacer(sinAncla) } };
}

function crearKit(page, nombre) {
  let n = 0;
  return {
    async captura(paso) {
      n++;
      const archivo = `${nombre}-${String(n).padStart(2, '0')}-${paso}.jpg`;
      await esperar(300);
      await page.screenshot({ path: path.join(CAPTURAS, archivo), type: 'jpeg', quality: 82 });
      console.log('  📷 ' + archivo);
    },
    estado: () => page.evaluate(() => window.__blocky.estado()),
    actuador: async (uid) => {
      const e = await page.evaluate(() => window.__blocky.estado());
      return e.telemetria?.actuadores?.find((a) => a.uid === uid) ?? null;
    },
  };
}

async function abrirYCargar(browser, etiqueta, opciones, url, vehiculo, nombreArchivo, tactil) {
  const ctx = await browser.newContext(opciones);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => resultados.errores.push(`${etiqueta}: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') resultados.errores.push(`${etiqueta} consola: ${m.text()}`);
  });
  await page.goto(url);
  await page.waitForFunction(() => window.__blocky, null, { timeout: 60000 });
  const kit = crearKit(page, etiqueta);
  await (tactil ? page.tap('[data-prueba="planos"]') : page.click('[data-prueba="planos"]'));
  await page.setInputFiles('.bl-planos__importar input', { name: `${nombreArchivo}.json`, mimeType: 'application/json', buffer: Buffer.from(vehiculo.json) });
  await page.waitForFunction((n) => window.__blocky.estado().grafo.piezas.length === n, vehiculo.piezas, { timeout: 10000 });
  afirmar((await kit.estado()).grafo.piezas.length === vehiculo.piezas, `${nombreArchivo} importado desde archivo (${vehiculo.piezas} piezas)`);
  // Cierra el panel de planos si quedó abierto (la prueba se ve limpia).
  await page.keyboard.press('Escape');
  return { ctx, page, kit };
}

async function probar(page, tactil) {
  await (tactil ? page.tap('[data-prueba="probar"]') : page.click('[data-prueba="probar"]'));
  await esperar(700);
}

/** Pulsa el grupo `n`: con teclado, la tecla del número; con toque, el botón `grupoN` del estado de entrada (aún no hay botón en pantalla). */
async function pulsarGrupo(page, tactil, n) {
  if (!tactil) {
    await page.keyboard.press(`Digit${n}`);
    return 'teclado';
  }
  const hay = await page.evaluate(() => Boolean(document.querySelector('[data-prueba="grupo-1"], [data-prueba^="boton-grupo"], [data-boton="grupo1"]')));
  if (hay) {
    await page.tap(`[data-prueba="grupo-${n}"], [data-prueba="boton-grupo-${n}"], [data-boton="grupo${n}"]`);
    return 'botón en pantalla';
  }
  const ok = await page.evaluate(
    async (g) => {
      const entrada = window.__blocky.entrada;
      if (!entrada) return false;
      entrada.botonTactil(`grupo${g}`, true);
      await new Promise((r) => setTimeout(r, 120));
      entrada.botonTactil(`grupo${g}`, false);
      return true;
    },
    n,
  );
  afirmar(ok, 'hay forma de pulsar el botón de grupo con toque (estado de entrada)');
  return 'estado de entrada (botón táctil aún sin pantalla)';
}

async function esperarPosicion(kit, uid, objetivo, tolerancia, limiteMs = 6000) {
  const t0 = Date.now();
  let a = null;
  while (Date.now() - t0 < limiteMs) {
    a = await kit.actuador(uid);
    if (a && Math.abs(a.posicion - objetivo) <= tolerancia) return a;
    await esperar(80);
  }
  return a;
}

/** Abre y cierra un actuador con su grupo, capturando abierto y cerrado. */
async function abrirYCerrar(page, kit, tactil, { uid, grupo, abierto, nombre, res }) {
  const como = await pulsarGrupo(page, tactil, grupo);
  res[`${nombre}Pulsado`] = como;
  const a = await esperarPosicion(kit, uid, abierto, 2);
  afirmar(a && Math.abs(a.posicion - abierto) <= 2, `${nombre}: con el grupo ${grupo} (${como}) la bisagra ${uid} llega a ${abierto}° (${a ? a.posicion.toFixed(1) : '—'}°)`);
  res[`${nombre}AbiertaGrados`] = Math.round(a.posicion * 10) / 10;
  afirmar(a.unidad === 'grados', `${nombre}: la cifra viene en grados`);
  await kit.captura(`${nombre}-abierta`);
  await pulsarGrupo(page, tactil, grupo);
  const c = await esperarPosicion(kit, uid, 0, 2);
  afirmar(c && Math.abs(c.posicion) <= 2, `${nombre}: al pulsar de nuevo vuelve a 0° (${c ? c.posicion.toFixed(1) : '—'}°)`);
  res[`${nombre}CerradaGrados`] = Math.round(c.posicion * 10) / 10;
  await kit.captura(`${nombre}-cerrada`);
}

async function correrVehiculo(browser, nombre, opciones, tactil, datos, clave, archivo, uid, grupo, abierto) {
  const etiqueta = `${nombre}-${clave}`;
  console.log(`\n== ${etiqueta} ==`);
  const res = (resultados[nombre][clave] = {});
  const { ctx, page, kit } = await abrirYCargar(browser, etiqueta, opciones, BASE, datos.vehiculos[clave], archivo, tactil);
  await probar(page, tactil);
  const e = await kit.estado();
  afirmar(e.modo === 'manejo', `${clave}: modo manejo`);
  afirmar(Array.isArray(e.telemetria?.actuadores) && e.telemetria.actuadores.length >= 1, `${clave}: la telemetría trae el actuador`);
  await abrirYCerrar(page, kit, tactil, { uid, grupo, abierto, nombre: clave, res });
  await ctx.close();
}

async function correrBanco(browser, nombre, opciones, tactil, datos) {
  const etiqueta = `${nombre}-banco`;
  console.log(`\n== ${etiqueta} ==`);
  const res = (resultados[nombre].banco = {});
  // 1. Sin la pieza de ancla no arranca y dice por qué.
  {
    const { ctx, page, kit } = await abrirYCargar(browser, `${etiqueta}-sin-ancla`, opciones, `${BASE}?escenario=banco`, datos.vehiculos.sinAncla, 'sin-ancla', tactil);
    await probar(page, tactil);
    const e = await kit.estado();
    afirmar(e.modo === 'taller', 'banco sin ancla: sigue en el taller (no arranca)');
    const aviso = await page.evaluate(() => document.body.innerText);
    const dice = /Elige la pieza que se ancla a la mesa/.test(aviso);
    res.sinAnclaMotivoVisible = dice;
    afirmar(dice, 'banco sin ancla: la pantalla dice «Elige la pieza que se ancla a la mesa.»');
    await kit.captura('sin-ancla-motivo');
    await ctx.close();
  }
  // 2. Con ancla arranca, el vehículo no se va y el banco mide.
  {
    const { ctx, page, kit } = await abrirYCargar(browser, `${etiqueta}-con-ancla`, opciones, `${BASE}?escenario=banco`, datos.vehiculos.puerta, 'con-ancla', tactil);
    await probar(page, tactil);
    afirmar((await kit.estado()).modo === 'manejo', 'banco con ancla: arranca');
    if (!tactil) await page.keyboard.down('KeyW');
    else await page.evaluate(() => window.__blocky.entrada?.fijarEje('acelerar', 1));
    await pulsarGrupo(page, tactil, 1);
    await esperar(1200);
    const e = await kit.estado();
    const ejes = e.telemetria?.ejesBanco ?? [];
    res.ejesBanco = ejes.map((x) => ({ uid: x.uid, rpm: Math.round(x.rpm * 10) / 10, parNm: Math.round(x.parNm * 10) / 10, potenciaKW: Math.round(x.potenciaKW * 1000) / 1000 }));
    afirmar(ejes.length > 0, `banco: la telemetría trae ${ejes.length} ejes medidos (rpm, N·m, kW)`);
    afirmar(e.telemetria.velocidadKmh < 1, `banco: el vehículo no se va aunque se acelere (${e.telemetria.velocidadKmh.toFixed(2)} km/h)`);
    await kit.captura('banco-midiendo');
    if (!tactil) await page.keyboard.up('KeyW');
    else await page.evaluate(() => window.__blocky.entrada?.fijarEje('acelerar', 0));
    await ctx.close();
  }
}

(async () => {
  fs.mkdirSync(CAPTURAS, { recursive: true });
  for (const f of fs.readdirSync(CAPTURAS)) if (f.endsWith('.jpg')) fs.unlinkSync(path.join(CAPTURAS, f));
  const datos = await servir();
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  let ok = true;
  try {
    const entornos = [
      ['laptop', { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 }, false],
      ['telefono', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, true],
    ];
    for (const [nombre, opciones, tactil] of entornos) {
      await correrVehiculo(browser, nombre, opciones, tactil, datos, 'puerta', 'carro-con-puerta', 'a1', 1, 90);
      await correrVehiculo(browser, nombre, opciones, tactil, datos, 'aleron', 'carro-con-aleron', 'a1', 2, 80);
      await correrBanco(browser, nombre, opciones, tactil, datos);
    }
  } catch (e) {
    ok = false;
    console.error(e);
  } finally {
    await browser.close();
    await datos.servidor.close();
  }
  console.log('\nResultados:', JSON.stringify(resultados, null, 2));
  fs.writeFileSync(path.join(CAPTURAS, 'resultados.json'), JSON.stringify(resultados, null, 2));
  if (!ok || resultados.errores.length) process.exit(1);
})();
