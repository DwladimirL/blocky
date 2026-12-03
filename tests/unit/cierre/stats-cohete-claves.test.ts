// Cierre F2 (D-27): tiempoEmpuje y altitudMax son claves del contrato `stats`; el panel las muestra solo con propulsor.
import { describe, expect, it } from 'vitest';
import { CLAVES_STAT } from '../../../src/contratos/stats';
import { HOJA_EJEMPLO } from '../../../src/contratos/ejemplos/stats';
import { calcularHoja, diferenciaGrafos } from '../../../src/stats/calculo';
import { clavesDelPanel, CLAVES_SOLO_CON_VALOR } from '../../../src/ui/claves-panel';
import { tienePropulsor } from '../../../src/ui/hud-vuelo';
import { carroDeFilas } from '../carro/ayudas';
import { cohete, def } from '../cohete/ayudas';

describe('contrato stats con las cifras del cohete', () => {
  it('CLAVES_STAT suma tiempoEmpuje y altitudMax sin quitar ninguna de las anteriores, y el ejemplo las trae', () => {
    expect(CLAVES_STAT.slice(0, 11)).toEqual([
      'masa', 'centroMasaAltura', 'potencia', 'empuje', 'empujePeso', 'balanceEnergia', 'autonomia', 'velocidadMax', 'sustentacion', 'distanciaFrenado', 'radioGiro',
    ]);
    expect(CLAVES_STAT).toContain('tiempoEmpuje');
    expect(CLAVES_STAT).toContain('altitudMax');
    expect(Object.keys(HOJA_EJEMPLO).sort()).toEqual([...CLAVES_STAT].sort());
    expect(HOJA_EJEMPLO.tiempoEmpuje.unidad).toBe('s');
    expect(HOJA_EJEMPLO.altitudMax.unidad).toBe('m');
  });

  it('con un cohete, la hoja trae las dos cifras con unidad y qué las mueve', () => {
    const h = calcularHoja(cohete(), def);
    expect(Object.keys(h).sort()).toEqual([...CLAVES_STAT].sort());
    for (const k of ['tiempoEmpuje', 'altitudMax'] as const) {
      expect(h[k].clave).toBe(k);
      expect(h[k].valor, k).toBeGreaterThan(0);
      expect(h[k].queLaMueve.length).toBeGreaterThan(10);
      expect(h[k].mejorSi).toBe('sube');
    }
    expect(h.tiempoEmpuje.unidad).toBe('s');
    expect(h.altitudMax.unidad).toBe('m');
  });

  it('con un carro salen «—» con su motivo, nunca 0, y el panel no las lista', () => {
    const g = carroDeFilas(5);
    const h = calcularHoja(g, def);
    for (const k of ['tiempoEmpuje', 'altitudMax'] as const) {
      expect(h[k].valor).toBeNull();
      expect(h[k].motivo).toBeTruthy();
    }
    expect(tienePropulsor(g, def)).toBe(false);
    expect(clavesDelPanel(false)).toEqual(CLAVES_STAT.filter((k) => k !== 'tiempoEmpuje' && k !== 'altitudMax' && !CLAVES_SOLO_CON_VALOR.includes(k)));
  });

  it('con un propulsor el panel las lista, y la vista previa las compara', () => {
    expect(tienePropulsor(cohete(), def)).toBe(true);
    expect(clavesDelPanel(true)).toEqual(CLAVES_STAT.filter((k) => !CLAVES_SOLO_CON_VALOR.includes(k)));
    const d = diferenciaGrafos(carroDeFilas(3), cohete(), def);
    const c = d.cambios.find((x) => x.clave === 'altitudMax')!;
    expect(c.sentido).toBe('aparece');
  });
});
