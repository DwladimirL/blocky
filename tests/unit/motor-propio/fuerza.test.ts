// F24 (D-204): con la transmisión armada, un motor propio empuja como en el taller de motores, y la hoja dice las cifras de allá.
import { beforeAll, describe, expect, it } from 'vitest';
import { enCurva } from '../../../src/motor-propio/curva';
import { codigoMotorPropio } from '../../../src/motor-propio/puerto';
import { calcularHoja } from '../../../src/stats/calculo';
import { calcular } from '../../../src/taller-motores/calculo';
import { DE_FABRICA, normalizar } from '../../../src/taller-motores/modelo';
import { carroCon, cienDelTaller, conCodigo, copiaDe, def, fabrica, Recta } from './ayuda';

beforeAll(conCodigo);

describe('de 0 a 100 km/h como en el taller de motores, con ±10 %', () => {
  // Los ocho del mapa (`MAPA-informe-F24.md`), con lo que tarda allá, en s.
  for (const [id, mapaS] of [
    ['v8-cruzado', 4.06], ['v8-biturbo', 3.61], ['l4-turbo', 5.25], ['v10', 3.4], ['diesel', 9.84], ['rotativo', 6.56], ['dos-tiempos', 7.39], ['v24', 3.0],
  ] as const) {
    it(id, () => {
      const c = fabrica(id);
      const taller = cienDelTaller(c)!;
      const carro = new Recta(c).cien()!;
      console.log(`[motor-propio] ${id}: taller ${taller.toFixed(2)} s, carro ${carro.toFixed(2)} s (${((carro / taller - 1) * 100).toFixed(1)} %)`);
      expect(Math.abs(taller / mapaS - 1)).toBeLessThan(0.01);
      expect(Math.abs(carro / taller - 1)).toBeLessThan(0.1);
    });
  }
  it('el V8 6.2 va en un carro de 1.710 kg', () => expect(fabrica('v8-cruzado').masaCarroKg).toBe(1710));
});

describe('la hoja', () => {
  it('da el par y la potencia de `calcular` en los 37 motores, con 1 % de margen', () => {
    expect(DE_FABRICA).toHaveLength(37);
    for (const m of DE_FABRICA) {
      const c = normalizar(m.config);
      const r = calcular(c);
      const j = r.juntos ?? r;
      const hoja = calcularHoja(carroCon(copiaDe(c)), def);
      expect(Math.abs(hoja.parMotor.valor! / j.parMaxNm - 1), m.id).toBeLessThan(0.01);
      expect(Math.abs(hoja.potenciaMotor.valor! / j.potenciaKW - 1), m.id).toBeLessThan(0.01);
      expect(hoja.rpmMotor.valor, m.id).toBe(c.rpmCorte);
      expect(hoja.cilindrada.valor, m.id).toBeCloseTo(r.cilindradaCm3, 6);
      expect(hoja.consumoMotor.valor, m.id).toBeCloseTo(r.gastoLh, 6);
      expect(hoja.velocidadMax.valor, `${m.id}: ${hoja.velocidadMax.motivo}`).toBeGreaterThan(30);
      // La curva que usa la transmisión pasa por el mismo pico.
      const cifras = codigoMotorPropio()!.cifras(copiaDe(c));
      expect(Math.abs(enCurva(cifras.curva, j.rpmParMax, 'parNm') / j.parMaxNm - 1), m.id).toBeLessThan(0.01);
      expect(cifras.ralentiLh, m.id).toBeGreaterThan(0);
      expect(cifras.ralentiLh, m.id).toBeLessThan(0.31 * r.gastoLh);
    }
  });
});

describe('casos que fuerzan la cuenta', () => {
  /** Corre a fondo, suelta, frena y vuelve: nada se sale de cuenta y la velocidad no da saltos. */
  function maltratar(r: Recta): void {
    for (let i = 0; i < 60 * 24; i++) {
      const antes = r.v;
      r.nitroso = i % 300 > 200;
      r.paso(i < 100 ? 0 : i % 400 < 300 ? 1 : i % 400 < 340 ? 0 : -1);
      expect(Number.isFinite(r.v) && Number.isFinite(r.rpm)).toBe(true);
      // Menos de 6 g en un paso.
      expect(Math.abs(r.v - antes)).toBeLessThan(1);
    }
    const e = r.estado();
    for (const [k, v] of Object.entries(e)) if (typeof v === 'number') expect(Number.isFinite(v), k).toBe(true);
  }
  it('los motores más grandes con la llanta más chica', () => {
    for (const id of ['triangulo', 'doble-estrella', 'dragster']) maltratar(new Recta({ ...fabrica(id), radioRuedaM: 0.15 }, undefined, 2));
  });
});
