// BL-T15-GRABAR (F15, D-131, D-132): el reproductor sobre la escena de verdad (Three.js) en Chromium, sin mandos (los hace BL-T15-REPETICION): un choque se ve
// entero al principio y roto al final, las cámaras, y al cerrar la prueba o el taller quedan como estaban. Con el servidor de desarrollo, para cargar el módulo.
// Uso: node tests/unit/repeticion/ver-repeticion.cjs   (las capturas van a la carpeta temporal del sistema, `blocky-repeticion/`)
const { chromium } = require('playwright');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..', '..');
const CAPTURAS = path.join(os.tmpdir(), 'blocky-repeticion');
const PUERTO = 4316;
const fallas = [];
const errores = [];
function afirmar(cond, msg) {
  console.log(`  ${cond ? '✓' : '✗'} ${msg}`);
  if (!cond) fallas.push(msg);
}
async function esperar(url) {
  for (let i = 0; i < 100; i++) {
    if (await fetch(url).then((r) => r.ok).catch(() => false)) return;
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`no responde ${url}`);
}

const pieza = (uid, tipo, posicion, extra = {}) => ({ uid, tipo, posicion, rotacion: [0, 0, 0], enGrilla: true, ...extra });
const fija = (uid, a, pa, b, pb) => ({ uid, tipo: 'fija', a: { pieza: a, punto: pa }, b: { pieza: b, punto: pb } });
/** El carro de ejemplo con un frente de madera (lo que se suelta al chocar, como en `f13-dano.cjs`) y una pieza cámara sobre el bloque delantero. */
function carroConFrente() {
  const bloques = [['b1', 0.25, 0.5], ['b2', -0.25, 0.5], ['b3', 0.25, 0], ['b4', -0.25, 0], ['b5', 0.25, -0.5], ['b6', -0.25, -0.5]];
  const ruedas = [['r1', 'b1', 0.5, 1], ['r2', 'b2', 0.5, -1], ['r3', 'b5', -0.5, 1], ['r4', 'b6', -0.5, -1]];
  const controles = (p, acciones) => acciones.map((accion) => ({ pieza: p, accion, invertir: false }));
  return {
    nombre: 'Carro con frente',
    piezas: [
      ...bloques.map(([uid, x, z]) => pieza(uid, 'bloque', [x, 0.25, z])),
      pieza('f1', 'bloque', [0.25, 0.25, 1], { nombre: 'Frente' }),
      ...ruedas.map(([uid, , z, lado]) => pieza(uid, 'rueda', [0.625 * lado, 0.25, z], { rotacion: [0, lado > 0 ? 180 : 0, 0] })),
      pieza('m1', 'motor-electrico', [-0.25, 0.65, 0]),
      pieza('e1', 'bateria', [0.25, 0.625, 0]),
      pieza('c', 'camara', [0.25, 0.6, 0.5]),
    ],
    uniones: [
      fija('u1', 'b1', 'x-', 'b2', 'x+'), fija('u2', 'b3', 'x-', 'b4', 'x+'), fija('u3', 'b5', 'x-', 'b6', 'x+'),
      fija('u4', 'b1', 'z-', 'b3', 'z+'), fija('u5', 'b3', 'z-', 'b5', 'z+'), fija('u6', 'b2', 'z-', 'b4', 'z+'), fija('u7', 'b4', 'z-', 'b6', 'z+'),
      ...ruedas.map(([uid, bloque, , lado]) => ({ ...fija(`u-${uid}`, bloque, lado > 0 ? 'x+' : 'x-', uid, 'eje'), tipo: 'bisagra' })),
      fija('u12', 'b4', 'y+', 'm1', 'base'), fija('u13', 'b3', 'y+', 'e1', 'base'), fija('u14', 'f1', 'z-', 'b1', 'z+'), fija('u15', 'b1', 'y+', 'c', 'base'),
    ],
    cables: [{ uid: 'c1', desde: 'e1', hasta: 'm1' }],
    controles: [...controles('m1', ['acelerar']), ...ruedas.flatMap(([r]) => controles(r, ['acelerar', 'girar', 'frenar']))],
  };
}

/** Lo que la escena no debe cambiar tras abrir y cerrar. */
const FOTO = () => {
  const e = window.__blocky.escena;
  const r = (v) => Math.round(v * 1e5) / 1e5;
  const cam = (c) => [...c.position.toArray(), ...c.quaternion.toArray()].map(r);
  const vehiculo = [...e.piezasManejo.entries()].map(([uid, p]) => [uid, p.malla.geometry.attributes.position.count, r(p.malla.userData.abolladura ?? 0), p.grupo.position.toArray().map(r).join()]);
  return JSON.stringify({ modo: e.modo, manejo: e.modo === 'manejo' ? cam(e.camaraManejo) : 0, taller: cam(e.camaraPersp), centro: e.orbita.target.toArray().map(r), orbita: e.orbita.enabled, indice: e.indiceCamara, fov: e.camaraManejo.fov, vehiculo, hijos: e.scene.children.length, cielo: e.cielo.color.getHexString() });
};

(async () => {
  fs.mkdirSync(CAPTURAS, { recursive: true });
  const servidor = spawn('npx', ['vite', '--port', String(PUERTO), '--strictPort', '--host', '127.0.0.1'], { cwd: RAIZ, stdio: 'ignore', detached: true });
  try {
    const base = `http://127.0.0.1:${PUERTO}/`;
    await esperar(base);
    const navegador = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
    const page = await navegador.newPage({ viewport: { width: 1024, height: 700 } });
    page.on('console', (m) => m.type() === 'error' && errores.push(`consola: ${m.text()}`));
    page.on('pageerror', (e) => errores.push(`página: ${e.message}`));
    await page.goto(`${base}?guia=0`);
    await page.waitForFunction(() => window.__blocky && window.__blocky.estado, null, { timeout: 90000 });
    await page.evaluate((g) => window.__blockyF13.cargar(g), carroConFrente());
    await page.locator('#bl-lienzo').focus();
    await page.keyboard.press('KeyP');
    await page.waitForFunction(() => window.__blocky.estado().modo === 'manejo', null, { timeout: 30000 });
    await page.waitForTimeout(1500);
    await page.evaluate(() => {
      window.__blockyDano.muro(6);
      window.__blockyDano.velocidad(22);
    });
    await page.waitForFunction(() => window.__blockyDano.cortes() > 0, null, { timeout: 8000 }).catch(() => {});
    await page.waitForTimeout(1500);
    // Se deja de grabar: la última muestra es la de ahora. Lo de después va entre dos cuadros del juego, así que la prueba no mueve la escena.
    await page.evaluate(async () => {
      const m = await import('/src/manejo/repeticion/reproductor.ts');
      const { grabadora } = window.__blockyRepeticion;
      grabadora.encendida = false;
      window.repe = new m.ReproductorRepeticion(grabadora.grabacion, { escena: window.__blocky.escena });
    });
    console.log('Desde la prueba:');
    const p = await page.evaluate((foto) => {
      const FOTO = new Function(`return (${foto})()`);
      const e = window.__blocky.escena;
      const repe = window.repe;
      const marco = (uid) => e.piezasManejo.get(uid);
      // El cuadro del juego interpola entre dos pasos: se pone la escena en la última muestra antes de comparar.
      repe.ordenar({ orden: 'abrir', desde: 'prueba' });
      repe.ordenar({ orden: 'cerrar' });
      const antes = FOTO();
      const abrio = repe.ordenar({ orden: 'abrir', desde: 'prueba' });
      const inicio = { junto: marco('f1').grupo === marco('b3').grupo, abolladas: [...e.piezasManejo.values()].filter((x) => x.malla.userData.abolladura > 0).length, z: marco('b3').grupo.position.z };
      const { marcas, camaras, camara, duracionS } = repe.estado;
      repe.ordenar({ orden: 'pausar' });
      const zs = [];
      for (let t = 0; t <= duracionS; t += 0.1) {
        repe.ordenar({ orden: 'ir-a', instanteS: t });
        zs.push(marco('b3').grupo.position.z);
      }
      repe.ordenar({ orden: 'ir-a', instanteS: duracionS });
      const fin = { junto: marco('f1').grupo === marco('b3').grupo, abolladas: [...e.piezasManejo.values()].filter((x) => x.malla.userData.abolladura > 0).length, z: marco('b3').grupo.position.z };
      // Cámaras: libre desde persecución, sin salto; acompaña; pieza.
      const cam = e.camaraManejo;
      repe.ordenar({ orden: 'ir-a', instanteS: 0 });
      const dir0 = cam.quaternion.clone();
      const pos0 = cam.position.clone();
      repe.ordenar({ orden: 'camara', camara: { tipo: 'libre' } });
      const saltoM = cam.position.distanceTo(pos0);
      const saltoGrados = (cam.quaternion.angleTo(dir0) * 180) / Math.PI;
      const rel0 = cam.position.clone().sub(marco('b3').grupo.position);
      repe.ordenar({ orden: 'ir-a', instanteS: duracionS });
      const rel1 = cam.position.clone().sub(marco('b3').grupo.position);
      e.girarRepeticion(1, 0, 0.5);
      const giro = cam.position.clone().sub(marco('b3').grupo.position).distanceTo(rel1);
      repe.ordenar({ orden: 'camara', camara: { tipo: 'pieza', pieza: 'c' } });
      const enPieza = cam.position.distanceTo(marco('c').malla.getWorldPosition(cam.position.clone()));
      const posPieza = cam.position.clone();
      const dirPieza = cam.quaternion.clone();
      repe.ordenar({ orden: 'camara', camara: { tipo: 'libre' } });
      const saltoPieza = [cam.position.distanceTo(posPieza), (cam.quaternion.angleTo(dirPieza) * 180) / Math.PI];
      repe.ordenar({ orden: 'cerrar' });
      return { abrio, inicio, fin, zs, marcas, camaras, camara, saltoM, saltoGrados, acompana: rel0.distanceTo(rel1), giro, enPieza, saltoPieza, antes, despues: FOTO(), estado: repe.estado };
    }, FOTO.toString());
    afirmar(p.abrio, 'abre');
    afirmar(p.camara.tipo === 'persecucion' && p.camaras.length === 3, `abre en la cámara de la prueba; hay ${p.camaras.length} (libre, persecución y pieza)`);
    afirmar(p.inicio.junto && p.inicio.abolladas === 0, 'al principio el vehículo está entero');
    afirmar(!p.fin.junto && p.fin.abolladas > 0, `al final está roto (${p.fin.abolladas} abolladas, «Frente» suelto)`);
    afirmar(Math.max(...p.zs) - p.inicio.z > 2, `avanza ${(Math.max(...p.zs) - p.inicio.z).toFixed(2)} m hasta el muro y rebota`);
    console.log('    z cada 0,1 s:', p.zs.map((z) => z.toFixed(1)).join(' '));
    afirmar(p.marcas.some((m) => m.tipo === 'se-solto' && m.nombres.includes('Frente')), `marcas con nombre: ${p.marcas.map((m) => `${m.instanteS.toFixed(1)} s ${m.tipo} ${m.nombres.join(', ')}`).join(' · ')}`);
    afirmar(p.saltoM < 0.01 && p.saltoGrados < 0.5, `persecución → libre sin salto (${p.saltoM.toFixed(4)} m, ${p.saltoGrados.toFixed(3)}°)`);
    afirmar(p.acompana < 0.01 && p.giro > 0.1, `la libre acompaña al vehículo (${p.acompana.toFixed(4)} m) y gira con las teclas (${p.giro.toFixed(2)} m)`);
    afirmar(p.enPieza < 0.5, `la de la pieza va a bordo (${p.enPieza.toFixed(2)} m)`);
    afirmar(p.saltoPieza[0] < 0.2 && p.saltoPieza[1] < 5, `pieza → libre casi sin salto (${p.saltoPieza[0].toFixed(3)} m, ${p.saltoPieza[1].toFixed(2)}°)`);
    afirmar(p.antes === p.despues, 'al cerrar, la prueba queda como estaba (cámara, piezas, cielo)');
    if (p.antes !== p.despues) console.log(p.antes, '\n', p.despues);

    console.log('Desde el taller:');
    await page.locator('#bl-lienzo').focus();
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => window.__blocky.estado().modo === 'taller', null, { timeout: 30000 });
    const grafoTaller = await page.evaluate(() => JSON.stringify(window.__blocky.estado().grafo));
    const antes = await page.evaluate(FOTO);
    const t = await page.evaluate(() => {
      const repe = window.repe;
      const abrio = repe.ordenar({ orden: 'abrir', desde: 'taller' });
      const e = window.__blocky.escena;
      const entero = e.piezasManejo.get('f1').grupo === e.piezasManejo.get('b3').grupo;
      let ultimo = performance.now();
      const tic = () => {
        const t = performance.now();
        repe.cuadro((t - ultimo) / 1000);
        ultimo = t;
        if (repe.abierta) requestAnimationFrame(tic);
      };
      requestAnimationFrame(tic);
      return { abrio, entero, modo: e.modo, camara: repe.estado.camara.tipo };
    });
    afirmar(t.abrio && t.entero && t.modo === 'manejo' && t.camara === 'persecucion', 'abre con la física liberada, entero y en persecución');
    await page.screenshot({ path: path.join(CAPTURAS, 'taller-principio.png') });
    await page.waitForFunction(() => window.repe.estado.alFinal, null, { timeout: 30000 });
    await page.screenshot({ path: path.join(CAPTURAS, 'taller-final.png') });
    afirmar(true, 'llega al final corriendo a 1×');
    const despues = await page.evaluate((foto) => {
      window.repe.ordenar({ orden: 'cerrar' });
      return new Function(`return (${foto})()`)();
    }, FOTO.toString());
    afirmar(antes === despues, 'al cerrar, el taller queda con su vista');
    if (antes !== despues) console.log(antes, '\n', despues);
    afirmar(grafoTaller === (await page.evaluate(() => JSON.stringify(window.__blocky.estado().grafo))), 'el grafo del taller no cambia con la repetición');
    await page.screenshot({ path: path.join(CAPTURAS, 'taller-cerrada.png') });
    // Vuelve a probar: la escena sigue sana.
    await page.locator('#bl-lienzo').focus();
    await page.keyboard.press('KeyP');
    await page.waitForFunction(() => window.__blocky.estado().modo === 'manejo', null, { timeout: 30000 });
    await page.waitForTimeout(500);
    afirmar(await page.evaluate(() => window.__blockyRepeticion.grabadora.grabacion !== window.repe.grabacion), 'otra prueba graba aparte');
    await navegador.close();
  } finally {
    process.kill(-servidor.pid);
  }
  afirmar(errores.length === 0, `sin errores de consola${errores.length ? `: ${errores.join(' | ')}` : ''}`);
  console.log(fallas.length ? `✗ ${fallas.length} fallas` : '✓ todo pasa');
  process.exit(fallas.length ? 1 : 0);
})();
