// BL-T7-CAPAS: de un dato de capa al token con que se dibuja (`src/render/capas-tramos.ts`).
import { describe, expect, it } from 'vitest';
import { nivelDeUso } from '../../../src/contratos/diagnostico';
import { LINEAS_AIRE_MIN, LINEAS_AIRE_POR_DEFECTO } from '../../../src/contratos/vistas';
import { lineasSegunFluidez, maximosPorUnidad, RAMPA_ESFUERZO, tercioCaudal, tramoAire, tramoEsfuerzo, velocidadRayasAire } from '../../../src/render/capas-tramos';

describe('rampa de esfuerzo por tramos de 20 % (CapasAnalisis.md)', () => {
  it('cada tramo empieza donde dice la leyenda: 0 · 20 · 40 · 60 · 80 · 100+ %', () => {
    expect(tramoEsfuerzo(0)).toBe('esfuerzo-bajo');
    expect(tramoEsfuerzo(0.19)).toBe('esfuerzo-bajo');
    expect(tramoEsfuerzo(0.2)).toBe('esfuerzo-1');
    expect(tramoEsfuerzo(0.4)).toBe('esfuerzo-2');
    expect(tramoEsfuerzo(0.6)).toBe('esfuerzo-3');
    expect(tramoEsfuerzo(0.79)).toBe('esfuerzo-3');
    expect(tramoEsfuerzo(0.8)).toBe('diag-cerca');
    expect(tramoEsfuerzo(0.95)).toBe('diag-cerca');
    expect(tramoEsfuerzo(1)).toBe('diag-pasado');
    expect(tramoEsfuerzo(1.12)).toBe('diag-pasado');
  });

  it('sin dato es gris, nunca azul ni 0', () => {
    for (const u of [null, Number.NaN, -0.1]) expect(tramoEsfuerzo(u)).toBe('esfuerzo-sin-dato');
  });

  it('amarillo y rojo exactamente donde los marca el diagnóstico (criterio 3)', () => {
    for (let i = 0; i <= 200; i++) {
      const uso = i / 100;
      const t = tramoEsfuerzo(uso);
      const nivel = nivelDeUso(uso);
      expect(t === 'diag-cerca').toBe(nivel === 'amarillo');
      expect(t === 'diag-pasado').toBe(nivel === 'rojo');
    }
  });

  it('la rampa sube sin saltarse tramos', () => {
    let previo = -1;
    for (let i = 0; i <= 150; i++) {
      const k = RAMPA_ESFUERZO.indexOf(tramoEsfuerzo(i / 100) as (typeof RAMPA_ESFUERZO)[number]);
      expect(k).toBeGreaterThanOrEqual(previo);
      expect(k - Math.max(previo, 0)).toBeLessThanOrEqual(1);
      previo = k;
    }
  });
});

describe('aire y flujo', () => {
  it('color de cada línea por desvío', () => {
    expect(tramoAire(0)).toBe('aire-0');
    expect(tramoAire(0.33)).toBe('aire-0');
    expect(tramoAire(0.34)).toBe('aire-1');
    expect(tramoAire(0.66)).toBe('aire-1');
    expect(tramoAire(0.67)).toBe('aire-2');
    expect(tramoAire(1)).toBe('aire-2');
  });

  it('las rayas corren en proporción al aire, y quietas sin aire', () => {
    expect(velocidadRayasAire(0)).toBe(0);
    expect(velocidadRayasAire(200)).toBeCloseTo(2 * velocidadRayasAire(100), 9);
  });

  it('tercios del caudal más alto de su unidad; 0 es quieto', () => {
    expect(tercioCaudal(0, 10000)).toBe(0);
    expect(tercioCaudal(3000, 10000)).toBe(1);
    expect(tercioCaudal(5000, 10000)).toBe(2);
    expect(tercioCaudal(10000, 10000)).toBe(3);
    expect(maximosPorUnidad([{ caudal: 5000, unidad: 'W' }, { caudal: 12, unidad: 'L/h' }, { caudal: 4000, unidad: 'W' }])).toEqual({ W: 5000, 'L/h': 12 });
  });

  it('con fluidez baja pide menos líneas, nunca menos que el mínimo (criterio 7)', () => {
    expect(lineasSegunFluidez(61, 60, LINEAS_AIRE_POR_DEFECTO, LINEAS_AIRE_MIN)).toBe(24);
    expect(lineasSegunFluidez(30, 60, LINEAS_AIRE_POR_DEFECTO, LINEAS_AIRE_MIN)).toBe(12);
    expect(lineasSegunFluidez(5, 60, LINEAS_AIRE_POR_DEFECTO, LINEAS_AIRE_MIN)).toBe(LINEAS_AIRE_MIN);
    expect(lineasSegunFluidez(30, null, LINEAS_AIRE_POR_DEFECTO, LINEAS_AIRE_MIN)).toBe(24);
  });
});
