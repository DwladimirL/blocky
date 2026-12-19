// BL-T13-HELICE (D-122): empuje de la hélice de barco, par pedido, 0 fuera del agua con motivo, y un barco de prueba de 200 kg que llega a régimen.
import { describe, expect, it } from 'vitest';
import { erroresDePieza, reflejoPorDefecto } from '../../../src/contratos/catalogo';
import { HELICE_PIEZA_EJEMPLO } from '../../../src/contratos/ejemplos/f13';
import {
  HELICE_POR_DEFECTO,
  PIEZA_HELICE,
  PIEZAS_F13,
  RANGOS_HELICE,
  inerciaHeliceKgM2,
  masaHeliceKg,
  rangosDentroDelContrato,
} from '../../../src/catalogo/helice';
import {
  cifraEmpujeEnAgua,
  coeficientesHelice,
  empujeHelice,
  fraccionSumergida,
  fuerzasHelice,
  parAcotadoNm,
  relacionPaso,
  velocidadDePasoMs,
} from '../../../src/fisica/helice';

const AGUA = { tipo: 'agua' as const, densidadKgM3: 1000 };
const H = HELICE_POR_DEFECTO;

describe('empuje de la hélice', () => {
  it('crece con el cuadrado de las rpm con el barco quieto', () => {
    const t1 = empujeHelice({ helice: H, rpm: 600, fluido: AGUA }).empujeN;
    const t2 = empujeHelice({ helice: H, rpm: 1200, fluido: AGUA }).empujeN;
    expect(t1).toBeGreaterThan(0);
    expect(t2 / t1).toBeCloseTo(4, 6);
    // y el par, también al cuadrado
    const q1 = empujeHelice({ helice: H, rpm: 600, fluido: AGUA }).parPedidoNm;
    const q2 = empujeHelice({ helice: H, rpm: 1200, fluido: AGUA }).parPedidoNm;
    expect(q2 / q1).toBeCloseTo(4, 6);
  });

  it('sigue T = K_T·ρ·n²·D⁴ y Q = K_Q·ρ·n²·D⁵ a avance cero', () => {
    const { kt0, kq0 } = coeficientesHelice(H);
    const n = 20;
    const s = empujeHelice({ helice: H, rpm: n * 60, fluido: AGUA });
    expect(s.empujeN).toBeCloseTo(kt0 * 1000 * n * n * H.diametroM ** 4, 6);
    expect(s.parPedidoNm).toBeCloseTo(kq0 * 1000 * n * n * H.diametroM ** 5, 6);
    expect(s.potenciaW).toBeCloseTo(s.parPedidoNm * 2 * Math.PI * n, 6);
    expect(s.avanceJ).toBe(0);
    expect(s.motivo).toBeUndefined();
  });

  it('crece con la densidad del fluido, el diámetro y el paso', () => {
    const base = empujeHelice({ helice: H, rpm: 1000, fluido: AGUA }).empujeN;
    expect(empujeHelice({ helice: H, rpm: 1000, fluido: { tipo: 'agua', densidadKgM3: 1025 } }).empujeN).toBeCloseTo(base * 1.025, 6);
    expect(empujeHelice({ helice: { ...H, diametroM: 0.4 }, rpm: 1000, fluido: AGUA }).empujeN).toBeGreaterThan(base);
    expect(empujeHelice({ helice: { ...H, pasoM: 0.35 }, rpm: 1000, fluido: AGUA }).empujeN).toBeGreaterThan(base);
  });

  it('baja con el avance y se anula cerca de la velocidad de paso', () => {
    const quieto = empujeHelice({ helice: H, rpm: 1200, fluido: AGUA, avanceMs: 0 }).empujeN;
    const andando = empujeHelice({ helice: H, rpm: 1200, fluido: AGUA, avanceMs: 3 }).empujeN;
    expect(andando).toBeLessThan(quieto);
    const { j0 } = coeficientesHelice(H);
    const vNula = j0 * 20 * H.diametroM;
    expect(Math.abs(empujeHelice({ helice: H, rpm: 1200, fluido: AGUA, avanceMs: vNula }).empujeN)).toBeLessThan(1e-9);
  });

  it('al revés empuja hacia atrás y el par sigue al giro', () => {
    const a = empujeHelice({ helice: H, rpm: 900, fluido: AGUA });
    const b = empujeHelice({ helice: H, rpm: -900, fluido: AGUA });
    expect(b.empujeN).toBeCloseTo(-a.empujeN, 9);
    expect(b.parPedidoNm).toBeCloseTo(-a.parPedidoNm, 9);
    expect(b.potenciaW).toBeCloseTo(a.potenciaW, 9);
  });

  it('quieta no empuja ni pide par, aunque el agua corra', () => {
    const s = empujeHelice({ helice: H, rpm: 0, fluido: AGUA, avanceMs: 3 });
    expect(s.empujeN).toBe(0);
    expect(s.parPedidoNm).toBe(0);
    expect(s.avanceJ).toBeNull();
  });

  it('es continuo al pasar por 0 rpm con el barco andando', () => {
    const e = (rpm: number) => empujeHelice({ helice: H, rpm, fluido: AGUA, avanceMs: 2 }).empujeN;
    expect(Math.abs(e(0.01))).toBeLessThan(0.05);
    expect(Math.abs(e(-0.01))).toBeLessThan(0.05);
  });
});

describe('fuera del agua', () => {
  it('en el aire empuja 0 con motivo', () => {
    const s = empujeHelice({ helice: H, rpm: 1200, fluido: { tipo: 'aire' } });
    expect(s).toMatchObject({ empujeN: 0, parPedidoNm: 0, potenciaW: 0, sumergida: 0, motivo: 'la hélice no está en el agua' });
  });

  it('con un fluido de densidad de aire tampoco empuja', () => {
    expect(empujeHelice({ helice: H, rpm: 1200, fluido: { tipo: 'agua', densidadKgM3: 1.2 } }).motivo).toBe('la hélice no está en el agua');
  });

  it('sobre la superficie empuja 0; en la superficie, la mitad; hundida, entera', () => {
    const t = (p: number) => empujeHelice({ helice: H, rpm: 1200, fluido: { ...AGUA, profundidadCentroM: p } });
    const entera = t(1).empujeN;
    expect(t(-0.2)).toMatchObject({ empujeN: 0, motivo: 'la hélice no está en el agua' });
    expect(t(0).empujeN).toBeCloseTo(entera / 2, 6);
    expect(t(H.diametroM / 2).empujeN).toBeCloseTo(entera, 6);
    expect(fraccionSumergida(0.05, 0.3)).toBeCloseTo(0.5 + 0.05 / 0.3, 9);
  });

  it('la cifra del taller dice «—» con motivo sin motor y estima en el agua con él', () => {
    expect(cifraEmpujeEnAgua(H, null)).toMatchObject({ valor: null, motivo: 'ningún motor la mueve', unidad: 'N' });
    expect(cifraEmpujeEnAgua(undefined, 1000)).toMatchObject({ valor: null, motivo: 'no es una hélice' });
    const c = cifraEmpujeEnAgua(H, 1200);
    expect(c.valor).toBeGreaterThan(0);
    expect(c.queLaMueve).toMatch(/giro/);
    expect(c.estimada).toBe(true);
  });
});

describe('vectores para la simulación', () => {
  it('empuja a lo largo del eje y frena el giro', () => {
    const omega = 1200 * (2 * Math.PI) / 60;
    const f = fuerzasHelice(H, [0, 0, 2], omega, [0, 0, 0], AGUA);
    const s = empujeHelice({ helice: H, rpm: 1200, fluido: AGUA });
    expect(f.fuerzaN[2]).toBeCloseTo(s.empujeN, 6);
    expect(f.fuerzaN[0]).toBe(0);
    expect(f.parN[2]).toBeCloseTo(-s.parPedidoNm, 6);
  });

  it('toma el avance como la velocidad a lo largo del eje', () => {
    const omega = 1200 * (2 * Math.PI) / 60;
    const f = fuerzasHelice(H, [1, 0, 0], omega, [3, 5, 0], AGUA);
    expect(f.fuerzaN[0]).toBeCloseTo(empujeHelice({ helice: H, rpm: 1200, fluido: AGUA, avanceMs: 3 }).empujeN, 6);
  });

  it('acota el par para no darle la vuelta al giro en un paso', () => {
    expect(parAcotadoNm(50, 10, 0.01, 1 / 60)).toBeCloseTo(6, 9);
    expect(parAcotadoNm(-50, 10, 0.01, 1 / 60)).toBeCloseTo(-6, 9);
    expect(parAcotadoNm(2, 10, 0.01, 1 / 60)).toBe(2);
    const f = fuerzasHelice(H, [0, 0, 1], 0.5, [0, 0, 0], AGUA, { inerciaKgM2: 1e-4, dtS: 1 / 60 });
    expect(Math.abs(f.parPedidoNm)).toBeLessThanOrEqual((1e-4 * 0.5) * 60 + 1e-12);
  });

  it('P/D fuera de la serie usa el borde', () => {
    expect(relacionPaso({ diametroM: 0.1, pasoM: 1.5 })).toBe(1.6);
    expect(relacionPaso({ diametroM: 1, pasoM: 0.05 })).toBe(0.4);
  });
});

describe('la pieza Hélice', () => {
  it('es una definición válida con su hélice, rangos dentro del contrato y reflejo de giro', () => {
    expect(erroresDePieza(PIEZA_HELICE)).toEqual([]);
    expect(PIEZA_HELICE.helice).toEqual(HELICE_POR_DEFECTO);
    expect(rangosDentroDelContrato()).toBe(true);
    expect(RANGOS_HELICE.diametroM[0]).toBeLessThan(H.diametroM);
    expect(RANGOS_HELICE.pasoM[1]).toBeGreaterThan(H.pasoM);
    expect(reflejoPorDefecto(PIEZA_HELICE)).toBe('giro');
    expect(PIEZAS_F13.map((p) => p.id)).toEqual(['helice']);
    // mismo id que la de ejemplo del contrato
    expect(PIEZA_HELICE.id).toBe(HELICE_PIEZA_EJEMPLO.id);
    expect(PIEZA_HELICE.collider).toMatchObject({ tipo: 'cilindro', radio: H.diametroM / 2, eje: 'z' });
  });

  it('su masa crece con el cubo del diámetro e informa la inercia', () => {
    expect(masaHeliceKg(0.3)).toBeCloseTo(2, 9);
    expect(masaHeliceKg(0.6)).toBeCloseTo(16, 9);
    expect(inerciaHeliceKgM2(H)).toBeCloseTo(0.5 * 2 * 0.15 * 0.15, 9);
  });
});

/**
 * Barco de prueba: 200 kg, hélice de Ø 0,30 m (paso 0,25 m) en el motor eléctrico del catálogo (8 kW, 400 N·m, 1 200 rpm).
 * Resistencia del casco R = ½·ρ·S·C_T·V² con S = 2,5 m² mojados y C_T = 0,01 (supuesto: un bote chico de 3 m a media velocidad; ITTC-57 da C_F ≈ 0,003
 * a Re ≈ 10⁷ y el resto es de forma y olas). Se compara con el resbalamiento de las hélices de botes chicos, 10–40 % (D. Gerr, «Propeller Handbook», 2001):
 * la velocidad de régimen debe quedar entre 60 % y 90 % de la velocidad de paso (P · n).
 */
function barcoDePrueba(segundos: number) {
  const masa = 200;
  const S = 2.5;
  const CT = 0.01;
  const potenciaW = 8000;
  const parMax = 400;
  const rpmMax = 1200;
  const dt = 1 / 60;
  let v = 0;
  let rpm = rpmMax;
  for (let i = 0; i < segundos / dt; i++) {
    // El giro sale del equilibrio del par del motor (P ÷ ω, sin pasar de su máximo) con el que pide la hélice, sin pasar de las rpm máximas.
    let lo = 0;
    let hi = rpmMax;
    for (let k = 0; k < 40; k++) {
      const mid = (lo + hi) / 2;
      const omega = (mid * 2 * Math.PI) / 60;
      const parMotor = Math.min(parMax, omega > 0 ? potenciaW / omega : parMax);
      const pide = empujeHelice({ helice: H, rpm: mid, avanceMs: v, fluido: AGUA }).parPedidoNm;
      if (pide < parMotor) lo = mid;
      else hi = mid;
    }
    rpm = lo;
    const t = empujeHelice({ helice: H, rpm, avanceMs: v, fluido: AGUA }).empujeN;
    const r = 0.5 * 1000 * S * CT * v * Math.abs(v);
    v += ((t - r) / masa) * dt;
  }
  return { v, rpm };
}

describe('barco de prueba de 200 kg', () => {
  it('llega a una velocidad de régimen razonable', () => {
    const a = barcoDePrueba(60);
    const b = barcoDePrueba(90);
    expect(Math.abs(b.v - a.v)).toBeLessThan(0.01); // ya en régimen
    const vPaso = velocidadDePasoMs(H, a.rpm);
    const resbalamiento = 1 - a.v / vPaso;
    console.log(
      `[BL-T13-HELICE] barco 200 kg, Ø 0,30 m, paso 0,25 m: ${a.v.toFixed(2)} m/s (${(a.v * 3.6).toFixed(1)} km/h) a ${a.rpm.toFixed(0)} rpm, ` +
        `resbalamiento ${(resbalamiento * 100).toFixed(0)} %, empuje a punto fijo ${empujeHelice({ helice: H, rpm: 1200, fluido: AGUA }).empujeN.toFixed(0)} N`,
    );
    expect(a.v).toBeGreaterThan(2);
    expect(a.v).toBeLessThan(7);
    expect(resbalamiento).toBeGreaterThan(0.1);
    expect(resbalamiento).toBeLessThan(0.4);
  });
});
