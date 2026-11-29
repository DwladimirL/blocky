// Cierre T1 (D-24): distancia de frenado y radio de giro son claves del contrato `stats`.
import { describe, expect, it } from 'vitest';
import { CLAVES_STAT } from '../../../src/contratos/stats';
import { HOJA_EJEMPLO } from '../../../src/contratos/ejemplos/stats';
import { calcularHoja, diferenciaGrafos } from '../../../src/stats/calculo';
import { calcularHojaCarro } from '../../../src/stats/carro';
import { carroDeFilas, def } from '../carro/ayudas';

describe('contrato stats con las cifras del carro', () => {
  it('CLAVES_STAT lista distanciaFrenado y radioGiro, y el ejemplo las trae completas', () => {
    expect(CLAVES_STAT).toContain('distanciaFrenado');
    expect(CLAVES_STAT).toContain('radioGiro');
    for (const k of ['distanciaFrenado', 'radioGiro'] as const) {
      const c = HOJA_EJEMPLO[k];
      expect(c.clave).toBe(k);
      expect(c.unidad).toBe('m');
      expect(c.queLaMueve.length).toBeGreaterThan(10);
      if (c.valor === null) expect(c.motivo).toBeTruthy();
    }
  });

  it('calcularHoja trae las 11 claves, con unidad, y calcularHojaCarro da lo mismo', () => {
    const g = carroDeFilas(5);
    const h = calcularHoja(g, def);
    expect(Object.keys(h).sort()).toEqual([...CLAVES_STAT].sort());
    expect(h.distanciaFrenado.valor).toBeGreaterThan(0);
    expect(h.radioGiro.valor).toBeGreaterThan(0);
    expect(calcularHojaCarro(g, def)).toEqual(h);
  });

  it('la diferencia entre dos grafos incluye las dos cifras del carro', () => {
    const d = diferenciaGrafos(carroDeFilas(3), carroDeFilas(5), def);
    const claves = d.cambios.map((c) => c.clave);
    expect(claves).toContain('distanciaFrenado');
    expect(claves).toContain('radioGiro');
  });
});
