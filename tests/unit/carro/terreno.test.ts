// Suspensión y terreno: rampa de F0, lomas suaves y tramo irregular, sin volcar a velocidad normal.
import { beforeAll, describe, expect, it } from 'vitest';
import RAPIER from '@dimforge/rapier3d-compat';
import { SimulacionVehiculo } from '../../../src/fisica/simulacion';
import { ESCENARIOS, escenarioPorId, LOMAS_Y_TRAMO, SUELO_CON_RAMPA } from '../../../src/mundo/escenarios';
import { Banco, CARRO_EJEMPLO, def, ESCENARIO_PLANO, iniciarRapier } from './ayudas';

const mantener = (b: Banco, kmh: number) => () => ({ acelerar: Math.max(-1, Math.min(1, (kmh / 3.6 - b.rapidez) * 3 + 0.15)) });

interface Resumen {
  maxInclinacion: number;
  avisos: string[];
  pasosConTresRuedas: number;
  pasos: number;
  maxSuspensionN: number;
  zMax: number;
  velocidadMediaKmh: number;
}

/** Recorre un escenario con el carro a una velocidad objetivo, entre dos z, y resume qué pasó. */
function recorrer(b: Banco, kmh: number, zDesde: number, zHasta: number, maxPasos = 60 * 60): Resumen {
  const r: Resumen = { maxInclinacion: 0, avisos: [], pasosConTresRuedas: 0, pasos: 0, maxSuspensionN: 0, zMax: 0, velocidadMediaKmh: 0 };
  let suma = 0;
  const ctrl = mantener(b, kmh);
  for (let i = 0; i < maxPasos && b.posicion.z < zHasta; i++) {
    const res = b.correr(1, ctrl);
    if (b.posicion.z < zDesde) continue;
    r.pasos++;
    suma += b.rapidez * 3.6;
    r.maxInclinacion = Math.max(r.maxInclinacion, res.telemetria.inclinacionGrados);
    r.avisos.push(...res.avisos.filter((a) => a !== 'paso-lento'));
    r.pasosConTresRuedas += res.ruedas.filter((x) => x.enSuelo).length >= 3 ? 1 : 0;
    r.maxSuspensionN = Math.max(r.maxSuspensionN, ...res.ruedas.map((x) => x.suspensionN));
    r.zMax = Math.max(r.zMax, b.posicion.z);
  }
  r.velocidadMediaKmh = r.pasos ? suma / r.pasos : 0;
  return r;
}

describe('escenario «Lomas y tramo irregular»', () => {
  beforeAll(async () => {
    await iniciarRapier();
  });

  it('se elige desde la lista de escenarios y conserva la rampa de F0 y el punto de aparición', () => {
    // No fija la lista exacta: los escenarios de otras fases se pueden sumar; aquí solo cuentan los del carro.
    expect(ESCENARIOS.map((e) => e.id)).toEqual(expect.arrayContaining(['suelo-con-rampa', 'lomas-y-tramo']));
    expect(escenarioPorId('lomas-y-tramo')).toBe(LOMAS_Y_TRAMO);
    expect(escenarioPorId('no-existe')).toBe(SUELO_CON_RAMPA);
    expect(escenarioPorId(null)).toBe(SUELO_CON_RAMPA);
    for (const e of SUELO_CON_RAMPA.geometria) expect(LOMAS_Y_TRAMO.geometria).toContainEqual(e);
    expect(LOMAS_Y_TRAMO.apariciones).toEqual(SUELO_CON_RAMPA.apariciones);
    const ids = LOMAS_Y_TRAMO.geometria.map((g) => g.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(LOMAS_Y_TRAMO.geometria.filter((g) => g.id.startsWith('loma-')).length).toBeGreaterThanOrEqual(4 * 8);
    expect(LOMAS_Y_TRAMO.geometria.filter((g) => g.id.startsWith('bulto-')).length).toBeGreaterThan(20);
  });

  it('todo cabe dentro de los límites del mapa y cada elemento tiene medidas y fricción válidas', () => {
    for (const g of LOMAS_Y_TRAMO.geometria) {
      expect(g.medidas.every((m) => m > 0), g.id).toBe(true);
      expect(g.friccion, g.id).toBeGreaterThan(0);
      expect(Math.hypot(g.posicion[0], g.posicion[2]), g.id).toBeLessThan(LOMAS_Y_TRAMO.limites.radioM);
    }
  });

  it('la altura del suelo sigue el perfil de las lomas (media onda suave) sin huecos ni escalones', () => {
    const sim = new SimulacionVehiculo(CARRO_EJEMPLO, def, LOMAS_Y_TRAMO);
    sim.mundo.step(); // Rapier arma el índice de consultas del mundo en el primer paso.
    const alturaEn = (z: number, x = 0) => {
      const hit = sim.mundo.castRay(new RAPIER.Ray({ x, y: 5, z }, { x: 0, y: -1, z: 0 }), 10, true, undefined, (0x0004 << 16) | 0x0001);
      return hit ? 5 - hit.timeOfImpact : null;
    };
    for (let i = 0; i < 4; i++) {
      const z0 = 72 + i * 18;
      // En el centro de la loma, 0,7 m; en los extremos, 0; a un cuarto, la mitad.
      expect(alturaEn(z0 + 7)!).toBeGreaterThan(0.68);
      expect(alturaEn(z0 + 7)!).toBeLessThan(0.72);
      expect(alturaEn(z0 + 3.5)!).toBeGreaterThan(0.31);
      expect(alturaEn(z0 + 3.5)!).toBeLessThan(0.39);
      expect(alturaEn(z0 + 0.01)!).toBeLessThan(0.02);
    }
    // Pendiente máxima: ningún paso de 0,25 m a lo largo de la loma sube o baja más de 0,25·tan(12°) ≈ 0,053 m.
    let previa = alturaEn(72)!;
    for (let z = 72.25; z < 72 + 4 * 18; z += 0.25) {
      const h = alturaEn(z)!;
      expect(Math.abs(h - previa)).toBeLessThan(0.25 * Math.tan((12 * Math.PI) / 180));
      previa = h;
    }
    // Sin hoyos: en todo el tramo irregular y en las lomas el rayo siempre encuentra suelo.
    for (let z = 20; z < 185; z += 0.5) expect(alturaEn(z), `z=${z}`).not.toBeNull();
    // Los bultos del tramo irregular son de 8 cm como mucho.
    let alto = 0;
    for (let z = 150; z < 180; z += 0.1) for (let x = -4; x <= 4; x += 0.5) alto = Math.max(alto, alturaEn(z, x)!);
    expect(alto).toBeLessThan(0.09);
    expect(alto).toBeGreaterThan(0.03);
    sim.liberar();
  });
});

describe('suspensión', () => {
  it('quieto, el resorte se comprime según la carga: con el doble de rigidez, la mitad de compresión', () => {
    const blando = new Banco(CARRO_EJEMPLO, ESCENARIO_PLANO);
    const rBlando = blando.correr(300, {});
    const defRigido = (t: string) => {
      const d = def(t);
      if (d?.categoria !== 'rueda') return d;
      return { ...d, stats: d.stats.map((s) => (s.clave === 'rigidez' ? { ...s, valor: s.valor * 2 } : s)) };
    };
    const rigido = new SimulacionVehiculo(CARRO_EJEMPLO, defRigido, ESCENARIO_PLANO);
    let rr = rBlando;
    // Se maneja con un paso vacío para dejar que se asiente.
    const vacio = { paso: 0, ordenes: [], demandaTotalW: 0 };
    const reparto = { fracciones: {} } as never;
    for (let i = 0; i < 300; i++) rr = rigido.avanzar(vacio, reparto);
    const cBlando = rBlando.ruedas.reduce((s, x) => s + x.compresionM, 0) / 4;
    const cRigido = rr.ruedas.reduce((s, x) => s + x.compresionM, 0) / 4;
    expect(cBlando).toBeGreaterThan(0.015);
    expect(cRigido / cBlando).toBeGreaterThan(0.45);
    expect(cRigido / cBlando).toBeLessThan(0.55);
    blando.liberar();
    rigido.liberar();
  });

  it('la rueda absorbe los bultos: en el tramo irregular a 30 km/h el chasis se agita menos que el perfil del suelo', () => {
    const b = new Banco(CARRO_EJEMPLO, LOMAS_Y_TRAMO);
    b.correr(60, {});
    recorrer(b, 30, 0, 150);
    const ctrl = mantener(b, 30);
    const ys: number[] = [];
    const suelo: number[] = [];
    let maxCompresion = 0;
    for (let i = 0; i < 60 * 30 && b.posicion.z < 180; i++) {
      const r = b.correr(1, ctrl);
      ys.push(b.posicion.y);
      const golpe = b.sim.mundo.castRay(new RAPIER.Ray({ x: 0, y: 5, z: b.posicion.z }, { x: 0, y: -1, z: 0 }), 10, true, undefined, (0x0004 << 16) | 0x0001);
      suelo.push(golpe ? 5 - golpe.timeOfImpact : 0);
      maxCompresion = Math.max(maxCompresion, ...r.ruedas.map((x) => x.compresionM));
    }
    const sd = (a: number[]) => {
      const m = a.reduce((s, x) => s + x, 0) / a.length;
      return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / a.length);
    };
    const cambios = (a: number[]) => a.slice(1).map((x, i) => x - a[i]!);
    // Velocidad vertical (cambio por paso): el chasis varía bastante menos que el suelo que pisa.
    const razon = sd(cambios(ys)) / sd(cambios(suelo));
    expect(razon).toBeLessThan(0.8);
    expect(maxCompresion).toBeGreaterThan(0.025);
    expect(b.posicion.z).toBeGreaterThan(178);
    b.liberar();
  });
});

describe('sube y baja sin volcar', () => {
  it('la rampa de F0 a 30 km/h: sube, cruza la meseta y baja con el carro siempre derecho', () => {
    const b = new Banco(CARRO_EJEMPLO, SUELO_CON_RAMPA);
    b.correr(60, {});
    const r = recorrer(b, 30, 0, 80);
    expect(r.zMax).toBeGreaterThan(70);
    expect(r.avisos).toEqual([]);
    expect(r.maxInclinacion).toBeLessThan(25);
    expect(b.ultimo.telemetria.inclinacionGrados).toBeLessThan(8);
    b.liberar();
  });

  it.each([
    [30, 0.8],
    [45, 0.55],
  ])('las lomas y el tramo irregular a %i km/h: sin avisos de reaparición ni vuelco', (kmh, fraccionEnSuelo) => {
    const b = new Banco(CARRO_EJEMPLO, LOMAS_Y_TRAMO);
    b.correr(60, {});
    const r = recorrer(b, kmh, 60, 185);
    // eslint-disable-next-line no-console
    console.log(`terreno a ${kmh} km/h: inclinación máx. ${r.maxInclinacion.toFixed(1)}°, ≥3 ruedas en suelo ${((100 * r.pasosConTresRuedas) / r.pasos).toFixed(0)} % del tiempo, suspensión máx. ${r.maxSuspensionN.toFixed(0)} N`);
    expect(r.zMax).toBeGreaterThan(180);
    expect(r.avisos).toEqual([]);
    expect(r.maxInclinacion).toBeLessThan(25);
    expect(r.pasosConTresRuedas / r.pasos).toBeGreaterThan(fraccionEnSuelo);
    expect(r.velocidadMediaKmh).toBeGreaterThan(0.8 * kmh);
    // La suspensión no se dispara: nunca más de 10 veces el peso que sostiene una rueda parada.
    expect(r.maxSuspensionN).toBeLessThan(10 * ((280 * 9.81) / 4));
    b.liberar();
  });
});
