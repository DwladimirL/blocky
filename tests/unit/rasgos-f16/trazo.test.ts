// BL-T16-RASGOS · criterio 7 de F16: el trazo a mano y los sellos.
import { describe, expect, it } from 'vitest';
import { areaDeContorno, contornoDeTrazo, contornosDeForma, lineaDeTrazo, medidasDeForma, simplificarTrazo } from '../../../src/catalogo/malla/rasgos';
import { MAX_PUNTOS_TRAZO, problemaDeContornoCara, type PuntoCara } from '../../../src/contratos/rasgos';
import { azar } from './comun';

/** Un círculo a mano: tembloroso, con `abre` grados sin cerrar (negativo: se pasa). */
const aMano = (r: number, abre: number, tiembla = 1.5, n = 200): PuntoCara[] => {
  const al = azar(3);
  return Array.from({ length: n }, (_, i) => {
    const a = ((360 - abre) * i * Math.PI) / (180 * (n - 1));
    const q = r + (al() - 0.5) * tiembla;
    return [30 + q * Math.cos(a), -20 + q * Math.sin(a)];
  });
};

describe('contornoDeTrazo', () => {
  it('cierra uno casi cerrado: 64 puntos o menos, alrededor de su centro y con su área', () => {
    for (const abre of [4, -10]) {
      const r = contornoDeTrazo(aMano(80, abre), { cierreMm: 15 });
      if (!r.ok) throw new Error(r.motivo);
      expect(r.puntosMm.length).toBeLessThanOrEqual(MAX_PUNTOS_TRAZO);
      expect(problemaDeContornoCara(r.puntosMm)).toBeNull();
      expect(Math.hypot(r.centroMm[0] - 30, r.centroMm[1] + 20)).toBeLessThan(2);
      expect(Math.abs(Math.abs(areaDeContorno(r.puntosMm)) / (Math.PI * 6400) - 1)).toBeLessThan(0.03);
    }
  });
  it('abierto: dice cuánto falta, y `unirPuntas` lo cierra', () => {
    const p = aMano(80, 90);
    const r = contornoDeTrazo(p, { cierreMm: 15 });
    expect(!r.ok && r.rechazo?.codigo).toBe('abierto');
    expect(!r.ok && r.rechazo?.codigo === 'abierto' && r.rechazo.separacionMm).toBeCloseTo(80 * Math.SQRT2, -1);
    expect(contornoDeTrazo(p, { cierreMm: 15, unirPuntas: true }).ok).toBe(true);
  });
  it('un ocho se cruza: dice dónde', () => {
    const ocho = Array.from({ length: 120 }, (_, i): PuntoCara => [80 * Math.sin((2 * Math.PI * i) / 119 + 0.8), 40 * Math.sin((4 * Math.PI * i) / 119 + 1.6)]);
    const r = contornoDeTrazo(ocho, { cierreMm: 10 });
    if (r.ok || r.rechazo?.codigo !== 'se-cruza') throw new Error('no se cruzó');
    expect(Math.hypot(...r.rechazo.en)).toBeLessThan(5);
  });
  it('más alisado, menos temblor', () => {
    const rugoso = (alisado: number) => {
      const r = contornoDeTrazo(aMano(80, 3, 8), { cierreMm: 15, alisado });
      if (!r.ok) throw new Error(r.motivo);
      const d = r.puntosMm.map((q) => Math.hypot(q[0] + r.centroMm[0] - 30, q[1] + r.centroMm[1] + 20));
      return Math.max(...d) - Math.min(...d);
    };
    expect(rugoso(1)).toBeLessThan(rugoso(0) * 0.7);
  });
  it('una línea abierta conserva sus puntas', () => {
    const p = Array.from({ length: 90 }, (_, i): PuntoCara => [i * 2, 20 * Math.sin(i / 9)]);
    const r = lineaDeTrazo(p);
    if (!r.ok) throw new Error(r.motivo);
    expect(r.puntosMm.length).toBeLessThanOrEqual(MAX_PUNTOS_TRAZO);
    expect(r.puntosMm[0]![0] + r.centroMm[0]).toBeCloseTo(0, 0);
    expect(r.puntosMm.at(-1)![0] + r.centroMm[0]).toBeCloseTo(178, 0);
    expect(simplificarTrazo([[0, 0], [5, 0], [10, 0]], false)).toEqual([[0, 0], [10, 0]]);
  });
});

describe('formas y sellos', () => {
  it('el área de las formas exactas', () => {
    const area = (f: Parameters<typeof contornosDeForma>[0]) => contornosDeForma(f).reduce((s, v) => s + areaDeContorno(v), 0);
    expect(area({ tipo: 'circulo', radioMm: 50 })).toBeCloseTo(Math.PI * 2500, 3);
    expect(area({ tipo: 'rectangulo', anchoMm: 80, altoMm: 30 })).toBeCloseTo(2400, 6);
    expect(area({ tipo: 'ranura', largoMm: 100, anchoMm: 40 }) / (60 * 40 + Math.PI * 400)).toBeCloseTo(1, 1);
  });
  it('cada letra y número sale con el alto pedido', () => {
    for (const letra of 'ABCDEFGHIJKLMNÑOPQRSTUVWXYZ0123456789') {
      const f = { tipo: 'sello', sello: 'letra', letra, altoMm: 100 } as const;
      expect(contornosDeForma(f).length, letra).toBeGreaterThan(0);
      expect(medidasDeForma(f).altoMm, letra).toBeCloseTo(100, 0);
    }
  });
});
