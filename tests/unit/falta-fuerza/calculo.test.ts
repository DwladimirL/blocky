// «Falta fuerza» (D-36): el par que pide la cuesta, el déficit con la forma de `DeficitRecurso`, «—» con su motivo cuando no hay cifra,
// y cuándo sale el aviso (acelerador a fondo, cuesta de más de 3°, sin avanzar durante más de 1 s). Sin Rapier.
import { describe, expect, it } from 'vitest';
import {
  calcularFaltaFuerza,
  datosCuesta,
  DetectorFaltaFuerza,
  parPedidoCuestaNm,
  type DatosCuesta,
  type DeficitRecurso,
  type LecturaFaltaFuerza,
} from '../../../src/diagnostico/falta-fuerza';
import { COEF_RODADURA } from '../../../src/fisica/constantes';
import { camionDeReferencia } from '../../../src/mundo/camion-referencia';
import { calcularHojaCarro } from '../../../src/stats/carro';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { def } from '../tren/ayudas';

const UN_MOTOR = camionDeReferencia({ motores: 1 });
const DATOS_UNO = datosCuesta(UN_MOTOR, def, calcularHojaCarro(UN_MOTOR, def));
const DOS_MOTORES = camionDeReferencia({ motores: 2 });
const DATOS_DOS = datosCuesta(DOS_MOTORES, def, calcularHojaCarro(DOS_MOTORES, def));

describe('par que pide la cuesta', () => {
  it('m · g · (sen θ + Crr · cos θ) · r: el camión de un motor (951,4 kg, ruedas de 0,35 m) pide 838 N·m en la cuesta de 14°', () => {
    expect(COEF_RODADURA).toBe(0.015);
    const a = (14 * Math.PI) / 180;
    expect(parPedidoCuestaNm(951.4, 0.35, 14)).toBeCloseTo(951.4 * 9.81 * (Math.sin(a) + 0.015 * Math.cos(a)) * 0.35, 9);
    expect(parPedidoCuestaNm(951.4, 0.35, 14)).toBeCloseTo(837.81, 1);
    // En llano solo queda la rodadura: 951,4 × 9,81 × 0,015 × 0,35 ≈ 49 N·m.
    expect(parPedidoCuestaNm(951.4, 0.35, 0)).toBeCloseTo(49.0, 1);
  });

  it('los datos del camión salen de la hoja y del tren motriz: masa, radio de la rueda motriz, par en rueda y dos ruedas motrices', () => {
    expect(DATOS_UNO.masaKg).toBeCloseTo(951.4, 1);
    expect(DATOS_UNO.radioM).toBeCloseTo(0.35, 6);
    expect(DATOS_UNO.parRuedaNm).toBeCloseTo(530.8, 1);
    expect(DATOS_UNO.ruedasMotrices).toBe(2);
    expect(DATOS_DOS.parRuedaNm).toBeCloseTo(1061.6, 1);
  });
});

describe('DeficitRecurso', () => {
  it('con un motor falta par: la forma es exactamente { recurso, pedido, disponible, unidad }', () => {
    const r = calcularFaltaFuerza(DATOS_UNO, 14);
    expect(r.tipo).toBe('deficit');
    const d: DeficitRecurso = (r as { deficit: DeficitRecurso }).deficit;
    expect(Object.keys(d).sort()).toEqual(['disponible', 'pedido', 'recurso', 'unidad']);
    expect(d.recurso).toBe('par');
    expect(d.unidad).toBe('N·m');
    expect(d.pedido).toBeCloseTo(837.8, 1);
    expect(d.disponible).toBeCloseTo(530.8, 1);
  });

  it('con dos motores el par alcanza (1 062 N·m contra 900 N·m pedidos): no hay déficit', () => {
    const r = calcularFaltaFuerza(DATOS_DOS, 14);
    expect(r.tipo).toBe('alcanza');
    expect((r as { deficit: DeficitRecurso }).deficit.pedido).toBeCloseTo(899.8, 0);
  });
});

describe('«—» con su motivo, nunca una cifra falsa (RD-10)', () => {
  it('sin pendiente medible: de 3° para abajo, o sin lectura de inclinación', () => {
    for (const incl of [0, 2.9, 3, NaN, null, undefined]) expect(calcularFaltaFuerza(DATOS_UNO, incl)).toEqual({ tipo: 'sin-cifra', motivo: 'sin pendiente medible' });
  });

  it('sin ruedas motrices: un vehículo sin ruedas, o un motor sin camino a ellas', () => {
    const sinRuedas: GrafoVehiculo = { ...UN_MOTOR, piezas: UN_MOTOR.piezas.filter((p) => def(p.tipo)?.categoria !== 'rueda'), uniones: UN_MOTOR.uniones.filter((u) => !['r1', 'r2', 'f1', 'f2'].includes(u.b.pieza)) };
    const d = datosCuesta(sinRuedas, def, calcularHojaCarro(sinRuedas, def));
    expect(d.ruedasMotrices).toBe(0);
    expect(calcularFaltaFuerza(d, 14)).toEqual({ tipo: 'sin-cifra', motivo: 'no hay ruedas motrices' });
  });

  it('sin par en las ruedas (la hoja da «—»): el motivo es el de la hoja', () => {
    const d: DatosCuesta = { ...DATOS_UNO, parRuedaNm: null, motivoPar: 'el motor no tiene combustible' };
    expect(calcularFaltaFuerza(d, 14)).toEqual({ tipo: 'sin-cifra', motivo: 'el motor no tiene combustible' });
  });
});

describe('cuándo sale el aviso', () => {
  const lectura = (ms: number, extra: Partial<LecturaFaltaFuerza> = {}): LecturaFaltaFuerza => ({ acelerador: 1, inclinacionGrados: 13.7, velocidadKmh: 0.8, velocidadVerticalMs: 0, ahoraMs: ms, ...extra });

  it('a fondo, en la cuesta y detenido: no sale hasta pasar 1 s; después lleva el déficit', () => {
    const det = new DetectorFaltaFuerza(DATOS_UNO);
    expect(det.leer(lectura(0))).toBeNull();
    expect(det.leer(lectura(500))).toBeNull();
    expect(det.leer(lectura(1000))).toBeNull();
    const a = det.leer(lectura(1100))!;
    expect(a.titulo).toBe('Falta fuerza');
    expect(a.deficit!.pedido).toBeCloseTo(821.3, 1);
    expect(a.deficit!.disponible).toBeCloseTo(530.8, 1);
  });

  it('cayendo hacia atrás a fondo (rápido, pero perdiendo altura) sigue saliendo', () => {
    const det = new DetectorFaltaFuerza(DATOS_UNO);
    det.leer(lectura(0, { velocidadKmh: 1.5, velocidadVerticalMs: -0.1 }));
    expect(det.leer(lectura(1200, { velocidadKmh: 5, velocidadVerticalMs: -0.3 }))).not.toBeNull();
  });

  it('se va al soltar el acelerador o al avanzar, y vuelve a esperar 1 s', () => {
    const det = new DetectorFaltaFuerza(DATOS_UNO);
    det.leer(lectura(0));
    expect(det.leer(lectura(1200))).not.toBeNull();
    expect(det.leer(lectura(1300, { acelerador: 0.1 }))).toBeNull();
    expect(det.leer(lectura(1400))).toBeNull();
    expect(det.leer(lectura(2500))).not.toBeNull();
    expect(det.leer(lectura(2600, { velocidadKmh: 2.5, velocidadVerticalMs: 0.15 }))).toBeNull();
    expect(det.leer(lectura(2700))).toBeNull();
  });

  it('no sale en llano o en una cuesta de 3°, ni subiendo despacio (bajo 2 km/h pero ganando altura), ni con el acelerador casi suelto (bajo 0,2)', () => {
    for (const extra of [{ inclinacionGrados: 1 }, { inclinacionGrados: 3 }, { velocidadVerticalMs: 0.1 }, { acelerador: 0.1 }, { acelerador: -1 }]) {
      const det = new DetectorFaltaFuerza(DATOS_UNO);
      det.leer(lectura(0, extra));
      expect(det.leer(lectura(2000, extra))).toBeNull();
    }
  });

  // BL-T9-CIERRE (respuesta 1a de la revisión de F9): también a medio acelerador, con la cifra para ese acelerador y si a fondo sube.
  it('a medio acelerador sale con «tienes» del acelerador pedido; a fondo tampoco sube si el par no alcanza', () => {
    const det = new DetectorFaltaFuerza(DATOS_UNO);
    det.leer(lectura(0, { acelerador: 0.5 }));
    const a = det.leer(lectura(1200, { acelerador: 0.5 }))!;
    expect(a.deficit!.pedido).toBeCloseTo(821.3, 1);
    expect(a.deficit!.disponible).toBeCloseTo(530.8 * 0.5, 1);
    expect(a.acelerador).toBe(0.5);
    expect(a.aFondoSube).toBe(false);
    expect(a.disponibleAFondo).toBeCloseTo(530.8, 1);
  });

  it('a medio acelerador con un par que a fondo alcanza: sale y dice que a fondo sí sube', () => {
    const det = new DetectorFaltaFuerza(DATOS_DOS);
    det.leer(lectura(0, { acelerador: 0.3 }));
    const a = det.leer(lectura(1200, { acelerador: 0.3 }))!;
    expect(a).not.toBeNull();
    expect(a.aFondoSube).toBe(true);
    expect(a.deficit!.pedido).toBeGreaterThan(a.deficit!.disponible);
    expect(a.disponibleAFondo!).toBeGreaterThanOrEqual(a.deficit!.pedido);
  });

  it('si el par alcanza y aun así no avanza (agarre o capacidad), no dice «Falta fuerza»: lo dicen los otros avisos', () => {
    const det = new DetectorFaltaFuerza(DATOS_DOS);
    det.leer(lectura(0));
    expect(det.leer(lectura(2000))).toBeNull();
  });

  it('atascado sin ruedas motrices: sale con «—» y su motivo', () => {
    const det = new DetectorFaltaFuerza({ ...DATOS_UNO, ruedasMotrices: 0, radioM: null });
    det.leer(lectura(0));
    const a = det.leer(lectura(1500))!;
    expect(a.deficit).toBeNull();
    expect(a.motivo).toBe('no hay ruedas motrices');
  });
});
