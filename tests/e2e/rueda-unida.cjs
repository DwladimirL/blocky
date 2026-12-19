// BL-VR-7 de punta a punta en Chromium (Playwright), 1280 × 800 con teclado: un carro con sus 4 ruedas unidas con «Unir» y bisagra se prueba fuera del banco,
// sin «Mecanismos en vivo», y anda: las ruedas giran (el carro avanza a fondo con la tecla W) y no se sueltan (el chasis queda a su altura sobre las ruedas).
// Antes de BL-VR-7 esas bisagras quedaban rígidas y el carro se quedaba quieto.
// Uso: node tests/e2e/rueda-unida.cjs   (levanta Vite en modo desarrollo). Capturas en tests/capturas/rueda-unida/.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..');
const CAPTURAS = path.join(RAIZ, 'tests', 'capturas', 'rueda-unida');
const PUERTO = 4197;
const BASE = `http://localhost:${PUERTO}/`;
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
  const catalogo = await servidor.ssrLoadModule('/src/catalogo/index.ts');
  const ayudas = await servidor.ssrLoadModule('/tests/unit/vr7/carro-con-unir.ts');
  const g = ayudas.carroConUnir(catalogo.cargarCatalogo().obtener);
  return { servidor, json: JSON.stringify(serial.serializarGrafo(g)), piezas: g.piezas.length };
}

async function main() {
  fs.mkdirSync(CAPTURAS, { recursive: true });
  const datos = await servir();
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errores.push(e.message));
    page.on('console', (m) => m.type() === 'error' && errores.push(`consola: ${m.text()}`));
    let n = 0;
    const captura = async (paso) => {
      await esperar(300);
      const archivo = `teclado-${String(++n).padStart(2, '0')}-${paso}.jpg`;
      await page.screenshot({ path: path.join(CAPTURAS, archivo), type: 'jpeg', quality: 82 });
      console.log('  📷 ' + archivo);
    };
    const estado = () => page.evaluate(() => window.__blocky.estado());
    await page.goto(BASE);
    await page.waitForFunction(() => window.__blocky, null, { timeout: 60000 });
    await page.click('[data-prueba="planos"]');
    await page.setInputFiles('.bl-planos__importar input', { name: 'rueda-unida.json', mimeType: 'application/json', buffer: Buffer.from(datos.json) });
    await page.waitForFunction((k) => window.__blocky.estado().grafo.piezas.length === k, datos.piezas, { timeout: 10000 });
    await page.keyboard.press('Escape');
    const g = (await estado()).grafo;
    const deUnir = g.uniones.filter((u) => u.tipo === 'bisagra' && u.ancla);
    afirmar(deUnir.length === 4, `carro importado con sus 4 ruedas unidas con «Unir» (${deUnir.length} bisagras con ancla)`);
    await captura('taller');

    // «Probar» con un clic, como las demás pruebas de teclado (Enter sobre el botón lo toma la entrada del taller); el manejo va con el teclado.
    await page.click('[data-prueba="probar"]');
    await page.waitForFunction(() => window.__blocky.estado().modo === 'manejo', null, { timeout: 10000 });
    afirmar(true, 'modo manejo (fuera del banco, sin «Mecanismos en vivo»)');
    await esperar(1200);
    const alturaQuietoM = (await estado()).telemetria.altitudM;
    await captura('quieto');
    await page.keyboard.down('KeyW');
    let vMax = 0;
    let alturaMinM = Infinity;
    const t0 = Date.now();
    while (Date.now() - t0 < 5000) {
      await esperar(100);
      const t = (await estado()).telemetria;
      vMax = Math.max(vMax, t.velocidadKmh);
      alturaMinM = Math.min(alturaMinM, t.altitudM);
    }
    await captura('a-fondo');
    const alturaAndandoM = (await estado()).telemetria.altitudM;
    await page.keyboard.up('KeyW');
    afirmar(vMax > 15, `las ruedas giran: el carro llega a ${vMax.toFixed(1)} km/h en 5 s con W`);
    // Sin ruedas el chasis caería a la altura de medio bloque (0,25 m); con ellas va a la de quieto o más arriba (el suelo de F0 tiene una rampa y una meseta adelante).
    afirmar(alturaQuietoM > 0.35 && alturaMinM > alturaQuietoM - 0.1, `no se sueltan: el chasis sigue sobre las ruedas (${alturaQuietoM.toFixed(2)} m quieto, nunca menos de ${alturaMinM.toFixed(2)} m andando; ${alturaAndandoM.toFixed(2)} m al final)`);
    afirmar(errores.length === 0, `sin errores en la página${errores.length ? ': ' + errores.join(' · ') : ''}`);
    await ctx.close();
  } finally {
    await browser.close();
    await datos.servidor.close();
  }
}

main().then(
  () => {
    console.log('\nBL-VR-7 rueda-unida: todo bien');
    process.exit(0);
  },
  (e) => {
    console.error(e);
    process.exit(1);
  },
);
