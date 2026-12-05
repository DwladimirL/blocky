// BL-T8-AIRE · criterio 3 de F8 (decisión 2b): el arrastre del cuerpo no cuenta las piezas con arrastre propio (aletas y alas), como ya hace el cohete
// con su cuerpo. Las cuatro lecturas (física, stats del carro, stats del tren y la capa de aire del taller) usan la misma función y dan la misma cifra.
import { beforeAll, describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { AVION_EJEMPLO, CARRO_ESFUERZO_EJEMPLO, VELOCIDAD_AVION_KMH, VELOCIDAD_AVION_MS } from '../../../src/contratos/ejemplos/vistas';
import { CARRO_EJEMPLO, PUERTA_EJEMPLO } from '../../../src/contratos/ejemplos';
import { BRAZO_EJEMPLO, VEHICULO_CON_ALETA_EJEMPLO } from '../../../src/contratos/ejemplos/logica';
import { areaFrontalCuerpoM2, areaFrontalM2, cdACuerpoVehiculoM2, COEF_ARRASTRE, DENSIDAD_AIRE_NIVEL_MAR } from '../../../src/fisica/constantes';
import { camionDeReferencia } from '../../../src/mundo/camion-referencia';
import { calcularHoja } from '../../../src/stats/calculo';
import { cifrasTren } from '../../../src/stats/tren';
import { fuerzasAireTaller } from '../../../src/vistas/aire';
import { cajaVehiculo } from '../../../src/vehiculo/geometria';
import { iniciarRapier } from '../tren/ayudas';
import { cerca } from '../vistas/ayudas';
import { arrastreCuerpoFisica, cuerpoConAletas, def, defAletaSinMasa } from './ayudas';

beforeAll(async () => {
  await iniciarRapier();
});

/** El arrastre del cuerpo que da la capa de aire del taller a `kmh` de frente, en N. */
function arrastreCuerpoTaller(grafo: GrafoVehiculo, kmh: number): number {
  const f = fuerzasAireTaller(grafo, def, new Vector3(0, 0, kmh / 3.6), DENSIDAD_AIRE_NIVEL_MAR).filter((x) => x.delCuerpo);
  return f.reduce((s, x) => s + Math.hypot(...x.fuerza), 0);
}

/** ½·ρ·CdA·v² con el CdA del cuerpo de la función común, en N. */
const arrastreFuncion = (grafo: GrafoVehiculo, kmh: number) => 0.5 * DENSIDAD_AIRE_NIVEL_MAR * cdACuerpoVehiculoM2(grafo, def) * (kmh / 3.6) ** 2;

describe('criterio 3 · avión pequeño a 100 km/h', () => {
  it('física, capa del taller y la función común dan el mismo arrastre de cuerpo (±1 %), menor que los 638 N de antes', () => {
    const fisica = arrastreCuerpoFisica(AVION_EJEMPLO, VELOCIDAD_AVION_MS);
    const taller = arrastreCuerpoTaller(AVION_EJEMPLO, VELOCIDAD_AVION_KMH);
    const funcion = arrastreFuncion(AVION_EJEMPLO, VELOCIDAD_AVION_KMH);
    const antes = 0.5 * DENSIDAD_AIRE_NIVEL_MAR * COEF_ARRASTRE * areaFrontalM2(cajaVehiculo(AVION_EJEMPLO, def)) * (VELOCIDAD_AVION_KMH / 3.6) ** 2;
    // eslint-disable-next-line no-console
    console.log(`[aire-f8] avión a 100 km/h: arrastre de cuerpo antes ${antes.toFixed(1)} N → física ${fisica.toFixed(2)} N, taller ${taller.toFixed(2)} N, función ${funcion.toFixed(2)} N`);
    expect(cerca(fisica, funcion)).toBe(true);
    expect(cerca(taller, funcion)).toBe(true);
    expect(antes).toBeGreaterThan(630);
    expect(funcion).toBeLessThan(638);
    // El cuerpo del avión es su fuselaje de bloques de 0,5 × 0,5 m: 0,25 m² de frente.
    expect(areaFrontalCuerpoM2(AVION_EJEMPLO, def)).toBeCloseTo(0.25, 9);
  });
});

describe('criterio 3 · la misma función para cualquier vehículo (generado al azar, semilla fija)', () => {
  for (const semilla of [1, 2, 3, 4, 5, 6]) {
    it(`cuerpo ${semilla}: las aletas no cambian el área de frente del cuerpo; física y taller dan el arrastre de la función (±1 %)`, () => {
      const { conAletas, sinAletas } = cuerpoConAletas(semilla, 2 + (semilla % 4), 1 + (semilla % 5));
      expect(areaFrontalCuerpoM2(conAletas, def)).toBeCloseTo(areaFrontalCuerpoM2(sinAletas, def), 12);
      for (const kmh of [36, 100, 250]) {
        const funcion = arrastreFuncion(conAletas, kmh);
        expect(cerca(arrastreCuerpoTaller(conAletas, kmh), funcion)).toBe(true);
        expect(cerca(arrastreCuerpoFisica(conAletas, [0, 0, kmh / 3.6]), funcion)).toBe(true);
      }
    });
  }

  it('un vehículo hecho solo de aletas no tiene cuerpo: área 0 y ningún arrastre de cuerpo (el aire solo empuja a cada aleta)', () => {
    const g: GrafoVehiculo = { nombre: 'solo aletas', piezas: [{ uid: 'a', tipo: 'aleta', posicion: [0, 0.5, 0], rotacion: [0, 0, 0], enGrilla: false }], uniones: [], cables: [], controles: [] };
    expect(areaFrontalCuerpoM2(g, def)).toBe(0);
    expect(arrastreCuerpoTaller(g, 100)).toBe(0);
  });
});

describe('criterio 3 · stats del carro y del tren leen la misma área', () => {
  // Una aleta sin masa, alta y de canto al aire, agranda mucho la caja del vehículo: con el área de antes cambiaba el arrastre; ahora no cambia nada.
  const conAletaAlta = (g: GrafoVehiculo): GrafoVehiculo => ({
    ...g,
    piezas: [...g.piezas, { uid: 'aleta-alta', tipo: 'aleta', posicion: [0, 3, 0], rotacion: [0, 90, 0], enGrilla: false }],
  });

  it('carro: velocidad máxima y distancia de frenado iguales con la aleta (la caja entera habría crecido más de un 50 %)', () => {
    const g = conAletaAlta(CARRO_EJEMPLO);
    expect(areaFrontalM2(cajaVehiculo(g, defAletaSinMasa))).toBeGreaterThan(1.5 * areaFrontalM2(cajaVehiculo(CARRO_EJEMPLO, defAletaSinMasa)));
    const a = calcularHoja(CARRO_EJEMPLO, defAletaSinMasa);
    const b = calcularHoja(g, defAletaSinMasa);
    expect(b.velocidadMax.valor!).toBeCloseTo(a.velocidadMax.valor!, 9);
    expect(b.distanciaFrenado.valor!).toBeCloseTo(a.distanciaFrenado.valor!, 9);
  });

  it('tren: el 0 a 30 km/h y la velocidad máxima del camión de referencia iguales con la aleta', () => {
    const c = camionDeReferencia({ motores: 2 });
    const g = conAletaAlta(c);
    expect(cifrasTren(g, defAletaSinMasa).aceleracion.valor!).toBeCloseTo(cifrasTren(c, defAletaSinMasa).aceleracion.valor!, 9);
    expect(calcularHoja(g, defAletaSinMasa).velocidadMax.valor!).toBeCloseTo(calcularHoja(c, defAletaSinMasa).velocidadMax.valor!, 9);
  });
});

describe('criterio 3 · los carros sin alas ni aletas no cambian (± 0,5 km/h)', () => {
  // Velocidad máxima de la hoja en develop e9a6173, antes de este arreglo (medida con la misma `calcularHoja`), en km/h.
  const antes: [string, GrafoVehiculo, number][] = [
    ['carro de ejemplo', CARRO_EJEMPLO, 76.44319890777085],
    ['carro con puerta', PUERTA_EJEMPLO, 66.78541769005655],
    ['carro con bisagra de aleta (sin aleta de aire)', VEHICULO_CON_ALETA_EJEMPLO, 66.85727959022053],
    ['carro con brazo', BRAZO_EJEMPLO, 50.842625886688666],
    ['carro de la capa de esfuerzo', CARRO_ESFUERZO_EJEMPLO, 76.31438780946114],
    ['camión de referencia, 1 motor', camionDeReferencia({ motores: 1 }), 140.05138666950918],
    ['camión de referencia, 2 motores', camionDeReferencia({ motores: 2 }), 195.68124211111333],
  ];
  for (const [nombre, g, kmh] of antes) {
    it(`${nombre}: ${kmh.toFixed(1)} km/h`, () => {
      expect(Math.abs(calcularHoja(g, def).velocidadMax.valor! - kmh)).toBeLessThan(0.5);
      expect(areaFrontalCuerpoM2(g, def)).toBe(areaFrontalM2(cajaVehiculo(g, def)));
    });
  }
});
