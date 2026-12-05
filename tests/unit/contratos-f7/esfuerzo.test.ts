// BL-T7-CONTRATOS: capa de esfuerzo (criterio 3 de F7): color por uso, mismos umbrales que el diagnóstico, gris sin dato.
import { describe, expect, it } from 'vitest';
import { cargarCatalogo } from '../../../src/catalogo';
import { nivelDeUso, UMBRAL_AMARILLO } from '../../../src/contratos/diagnostico';
import { colorEsfuerzo, erroresEsfuerzo } from '../../../src/contratos/vistas';
import { CARRO_ESFUERZO_EJEMPLO, ESFUERZO_CARRO_EJEMPLO, TELEMETRIA_ESFUERZO_EJEMPLO } from '../../../src/contratos/ejemplos';

describe('colorEsfuerzo', () => {
  it('coincide con nivelDeUso en los umbrales y alrededor de ellos', () => {
    const valores = [0, 0.1, 0.5, UMBRAL_AMARILLO - 1e-9, UMBRAL_AMARILLO, 0.9, 0.95, 1 - 1e-9, 1, 1.0001, 1.4, 5];
    for (const u of valores) {
      const c = colorEsfuerzo(u);
      expect(c.nivel).toBe(nivelDeUso(u));
      expect(c.hasta === 'diag-pasado' && c.desde === 'diag-pasado').toBe(nivelDeUso(u) === 'rojo');
      expect(c.hasta === 'diag-cerca' && c.desde === 'diag-cerca').toBe(nivelDeUso(u) === 'amarillo');
    }
  });

  it('azul en 0, va hacia el amarillo hasta el umbral y rojo desde 1', () => {
    expect(colorEsfuerzo(0)).toEqual({ desde: 'esfuerzo-bajo', hasta: 'diag-cerca', t: 0, nivel: null });
    expect(colorEsfuerzo(UMBRAL_AMARILLO / 2).t).toBeCloseTo(0.5, 9);
    expect(colorEsfuerzo(UMBRAL_AMARILLO - 1e-9).t).toBeLessThan(1);
    expect(colorEsfuerzo(1)).toEqual({ desde: 'diag-pasado', hasta: 'diag-pasado', t: 1, nivel: 'rojo' });
  });

  it('sin dato (null, NaN o negativo) es gris, nunca azul', () => {
    for (const u of [null, Number.NaN, -0.1, Number.POSITIVE_INFINITY]) {
      const c = colorEsfuerzo(u);
      expect(c.desde).toBe('esfuerzo-sin-dato');
      expect(c.hasta).toBe('esfuerzo-sin-dato');
      expect(c.nivel).toBeNull();
    }
  });

  it('da nombres de token, no colores escritos a mano', () => {
    for (const u of [null, 0, 0.5, 0.9, 1.2]) {
      const c = colorEsfuerzo(u);
      expect(c.desde).not.toMatch(/^#|rgb/);
      expect(c.hasta).not.toMatch(/^#|rgb/);
    }
  });
});

describe('ejemplo del carro con un eje al 95 %', () => {
  it('pasa su validador', () => {
    expect(erroresEsfuerzo(ESFUERZO_CARRO_EJEMPLO)).toEqual([]);
  });

  it('una entrada por pieza, en el orden del grafo', () => {
    expect(ESFUERZO_CARRO_EJEMPLO.map((e) => e.uid)).toEqual(CARRO_ESFUERZO_EJEMPLO.piezas.map((p) => p.uid));
  });

  it('las cifras de las piezas cargadas son las de la telemetría (la misma que el panel y el diagnóstico)', () => {
    for (const u of TELEMETRIA_ESFUERZO_EJEMPLO.usoCapacidad!) expect(ESFUERZO_CARRO_EJEMPLO.find((e) => e.uid === u.uid)?.uso).toBe(u.uso);
    const eje = ESFUERZO_CARRO_EJEMPLO.find((e) => e.uid === 'x1')!;
    expect(eje.uso).toBe(0.95);
    expect(colorEsfuerzo(eje.uso).nivel).toBe('amarillo');
  });

  it('la pieza sin capacidad calculable es la de tipo fuera del catálogo: sin uso, con motivo y en gris', () => {
    const cat = cargarCatalogo();
    const sinDato = ESFUERZO_CARRO_EJEMPLO.filter((e) => e.uso === null);
    expect(sinDato.map((e) => e.uid)).toEqual(['z1']);
    expect(sinDato[0]!.motivo).toBeTruthy();
    expect(colorEsfuerzo(sinDato[0]!.uso).desde).toBe('esfuerzo-sin-dato');
    for (const p of CARRO_ESFUERZO_EJEMPLO.piezas) expect(cat.obtener(p.tipo) === undefined).toBe(p.uid === 'z1');
  });

  it('el validador marca un uid repetido, un uso negativo y un uso null sin motivo', () => {
    expect(erroresEsfuerzo([{ uid: 'a', uso: 0 }, { uid: 'a', uso: 0 }])).toHaveLength(1);
    expect(erroresEsfuerzo([{ uid: 'a', uso: -1 }])).toHaveLength(1);
    expect(erroresEsfuerzo([{ uid: 'a', uso: null }])).toHaveLength(1);
  });
});
