// El modelo de rueda en funciones puras: suspensión, agarre lateral con tope y límite de fricción.
import { describe, expect, it } from 'vitest';
import { FACTOR_TOPE } from '../../../src/fisica/constantes';
import { amortiguamientoNsm, anguloGiroEfectivoGrados, anguloGiroMaxGrados, fuerzasNeumatico, fuerzaSuspensionN } from '../../../src/fisica/ruedas';

const base = { vAdelanteMs: 10, vLateralMs: 0, cargaN: 700, mu: 1.1, traccionPedidaN: 0, frenoPedidoN: 0, masaRuedaKg: 70, dt: 1 / 60, rodadura: 0.015 };

describe('dirección: el ángulo máximo baja con la velocidad', () => {
  it('32° quieto, la mitad a 12 m/s y cada vez menos', () => {
    expect(anguloGiroMaxGrados(0)).toBeCloseTo(32, 6);
    expect(anguloGiroMaxGrados(12)).toBeCloseTo(16, 6);
    let previo = Infinity;
    for (let v = 0; v <= 60; v += 2) {
      const a = anguloGiroMaxGrados(v);
      expect(a).toBeLessThan(previo);
      previo = a;
    }
  });

  it('el ángulo efectivo nunca pasa del máximo por velocidad y baja más si el agarre no alcanza', () => {
    // 5 m/s con 1 m entre ejes: el agarre deja más que el máximo por velocidad.
    expect(anguloGiroEfectivoGrados(5, 1, 1.1)).toBeCloseTo(anguloGiroMaxGrados(5), 6);
    // 20 m/s: pedir 32°/(1+2,8) ≈ 8,5° exigiría más de 1,3·μ·g; el agarre lo deja en ~2°.
    expect(anguloGiroEfectivoGrados(20, 1, 1.1)).toBeLessThan(2.1);
    expect(anguloGiroEfectivoGrados(20, 1, 1.1)).toBeLessThan(anguloGiroMaxGrados(20));
    // Una distancia entre ejes mayor deja girar más; menos agarre, menos.
    expect(anguloGiroEfectivoGrados(20, 3, 1.1)).toBeGreaterThan(anguloGiroEfectivoGrados(20, 1, 1.1));
    expect(anguloGiroEfectivoGrados(20, 1, 0.5)).toBeLessThan(anguloGiroEfectivoGrados(20, 1, 1.1));
    // Sin distancia entre ejes conocida, solo cuenta la velocidad.
    expect(anguloGiroEfectivoGrados(20, null, 1.1)).toBeCloseTo(anguloGiroMaxGrados(20), 6);
  });
});

describe('suspensión: resorte y amortiguador por rueda', () => {
  const k = 30000;
  const T = 0.2;
  const c = amortiguamientoNsm(k, 70, 0.45);

  it('la fuerza es rigidez × compresión con la rueda quieta, y 0 sin compresión', () => {
    expect(fuerzaSuspensionN(0, 0, T, k, c)).toBe(0);
    expect(fuerzaSuspensionN(0.02, 0, T, k, c)).toBeCloseTo(600, 6);
    expect(fuerzaSuspensionN(0.1, 0, T, k, c)).toBeCloseTo(3000, 6);
  });

  it('el amortiguador frena al comprimirse y al estirarse, y la suspensión nunca jala', () => {
    const quieta = fuerzaSuspensionN(0.05, 0, T, k, c);
    expect(fuerzaSuspensionN(0.05, 1, T, k, c)).toBeCloseTo(quieta + c, 6);
    expect(fuerzaSuspensionN(0.05, -1, T, k, c)).toBeCloseTo(quieta - c, 6);
    expect(fuerzaSuspensionN(0.001, -3, T, k, c)).toBe(0);
  });

  it('agotado el recorrido, un tope endurece la fuerza', () => {
    const justo = fuerzaSuspensionN(T, 0, T, k, c);
    const pasado = fuerzaSuspensionN(T + 0.01, 0, T, k, c);
    expect(pasado - justo).toBeCloseTo(k * 0.01 * (1 + FACTOR_TOPE), 6);
  });

  it('más rigidez o más masa sobre la rueda, más amortiguamiento', () => {
    expect(amortiguamientoNsm(60000, 70, 0.45)).toBeGreaterThan(c);
    expect(amortiguamientoNsm(k, 140, 0.45)).toBeGreaterThan(c);
  });
});

describe('agarre de neumático: lateral proporcional al deslizamiento hasta μ × carga', () => {
  const tope = base.mu * base.cargaN;

  it('sin deslizamiento no hay fuerza lateral', () => {
    expect(fuerzasNeumatico(base).lateralN).toBeCloseTo(0, 9);
  });

  it('crece con el deslizamiento y se opone a él, hasta el tope', () => {
    const f = (vLat: number) => fuerzasNeumatico({ ...base, vLateralMs: vLat }).lateralN;
    expect(f(0.9)).toBeCloseTo(-0.5 * tope, 6); // desl. 0,09 = la mitad del pico (0,18)
    expect(f(-0.9)).toBeCloseTo(0.5 * tope, 6);
    expect(f(0.45)).toBeCloseTo(-0.25 * tope, 6);
    expect(f(1.8)).toBeCloseTo(-tope, 6);
    expect(f(8)).toBeCloseTo(-tope, 6);
    for (let v = -12; v <= 12; v += 0.25) expect(Math.abs(f(v))).toBeLessThanOrEqual(tope + 1e-9);
  });

  it('con más carga o más μ, más fuerza lateral; con la carga en 0, ninguna', () => {
    const f = (o: Partial<typeof base>) => fuerzasNeumatico({ ...base, vLateralMs: 0.9, ...o }).lateralN;
    expect(Math.abs(f({ cargaN: 1400 }))).toBeCloseTo(2 * Math.abs(f({})), 6);
    expect(Math.abs(f({ mu: 0.55 }))).toBeCloseTo(0.5 * Math.abs(f({})), 6);
    expect(f({ cargaN: 0 })).toBe(0);
  });

  it('no invierte la velocidad lateral en un solo paso', () => {
    const r = fuerzasNeumatico({ ...base, vAdelanteMs: 0.1, vLateralMs: 0.02 });
    expect(Math.abs(r.lateralN) * base.dt).toBeLessThanOrEqual(base.masaRuedaKg * 0.02 + 1e-9);
  });
});

describe('freno y tracción: los limita el agarre y no bloquean la rueda', () => {
  const tope = base.mu * base.cargaN;

  it('el freno a fondo en recto da μ × carga, opuesto a la velocidad', () => {
    const r = fuerzasNeumatico({ ...base, frenoPedidoN: 5000 });
    expect(r.frenoN + r.rodaduraN).toBeCloseTo(-tope, 6);
    expect(r.frenoN).toBeLessThan(0);
    expect(r.derrapa).toBe(true);
    // Marcha atrás: el freno empuja hacia adelante.
    expect(fuerzasNeumatico({ ...base, vAdelanteMs: -10, frenoPedidoN: 5000 }).frenoN).toBeGreaterThan(0);
  });

  it('un freno suave no llega al tope', () => {
    const r = fuerzasNeumatico({ ...base, frenoPedidoN: 300 });
    expect(r.frenoN).toBeCloseTo(-300, 6);
    expect(r.derrapa).toBe(false);
  });

  it('la tracción pedida pasa entera si el agarre alcanza, y se recorta si no', () => {
    expect(fuerzasNeumatico({ ...base, traccionPedidaN: 400 }).traccionN).toBeCloseTo(400, 6);
    const r = fuerzasNeumatico({ ...base, traccionPedidaN: 4000 });
    expect(r.traccionN + r.rodaduraN).toBeCloseTo(tope, 6);
  });

  it('frenar a fondo con la rueda derrapando de lado nunca da más que el círculo de fricción ni deja la rueda sin agarre', () => {
    for (const vLat of [0, 0.5, 1, 1.8, 4, 9]) {
      const r = fuerzasNeumatico({ ...base, vLateralMs: vLat, frenoPedidoN: 5000 });
      // La prioridad es lateral: el freno recibe lo que sobra, con un piso, así la fuerza total pasa del tope como mucho un 5 %.
      expect(Math.hypot(r.frenoN + r.rodaduraN, r.lateralN)).toBeLessThanOrEqual(tope * 1.05);
      // El agarre lateral se mantiene: con el freno a fondo conserva casi todo lo que tenía sin frenar.
      const sinFreno = fuerzasNeumatico({ ...base, vLateralMs: vLat });
      expect(Math.abs(r.lateralN)).toBeCloseTo(Math.abs(sinFreno.lateralN), 6);
    }
  });

  it('el freno no puede invertir la velocidad de la rueda en un solo paso', () => {
    const r = fuerzasNeumatico({ ...base, vAdelanteMs: 0.05, frenoPedidoN: 5000 });
    expect(Math.abs(r.frenoN) * base.dt).toBeLessThanOrEqual(base.masaRuedaKg * 0.05 + 1e-9);
    expect(fuerzasNeumatico({ ...base, vAdelanteMs: 0, frenoPedidoN: 5000 }).frenoN).toBeCloseTo(0, 9);
  });

  it('la rodadura se opone al avance y desaparece en reposo', () => {
    expect(fuerzasNeumatico(base).rodaduraN).toBeCloseTo(-0.015 * base.cargaN, 6);
    expect(fuerzasNeumatico({ ...base, vAdelanteMs: 0 }).rodaduraN).toBeCloseTo(0, 9);
  });
});
