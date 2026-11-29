// Contrato `fuerzas-de-piezas` (solo carro): por rueda y por paso, tracción, freno, fuerza lateral de agarre y fuerza de
// suspensión, en N, en el arreglo de fuerzas por pieza del paso. Pruebas numéricas de paso fijo (1/60 s).
import { beforeAll, describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { ORDEN_FUERZAS_RUEDA } from '../../../src/fisica/simulacion';
import { masaKg } from '../../../src/vehiculo/geometria';
import { anguloGiroEfectivoGrados } from '../../../src/fisica/ruedas';
import { FACTOR_AGARRE_LATERAL_TRASERO } from '../../../src/fisica/constantes';
import { Banco, CARRO_EJEMPLO, def, ESCENARIO_PLANO, iniciarRapier } from './ayudas';

const masa = CARRO_EJEMPLO.piezas.reduce((s, p) => s + masaKg(def(p.tipo)!, p), 0);
const peso = masa * 9.81;
const MU = 1.1;
const RUEDAS = ['r1', 'r2', 'r3', 'r4'];

describe('fuerzas-de-piezas (carro)', () => {
  beforeAll(async () => {
    await iniciarRapier();
  });

  it('quieto, la suspensión sostiene el peso del carro y no hay tracción ni freno', () => {
    const b = new Banco(CARRO_EJEMPLO, ESCENARIO_PLANO);
    const r = b.correr(240, {});
    const suma = r.ruedas.reduce((s, x) => s + x.suspensionN, 0);
    expect(r.ruedas).toHaveLength(4);
    expect(r.ruedas.every((x) => x.enSuelo)).toBe(true);
    expect(suma).toBeGreaterThan(peso * 0.99);
    expect(suma).toBeLessThan(peso * 1.01);
    // Reparto: la batería y el motor van arriba y atrás-adelante parejo; cada rueda carga entre 20 y 30 % del peso.
    for (const x of r.ruedas) {
      expect(x.suspensionN).toBeGreaterThan(0.2 * peso);
      expect(x.suspensionN).toBeLessThan(0.3 * peso);
      expect(Math.abs(x.traccionN)).toBeLessThan(1);
      expect(Math.abs(x.frenoN)).toBeLessThan(1);
      expect(Math.abs(x.lateralN)).toBeLessThan(15);
      expect(x.derrapa).toBe(false);
    }
    b.liberar();
  });

  it('cada rueda entrega cuatro fuerzas en N en el arreglo del paso, en el orden declarado', () => {
    const b = new Banco(CARRO_EJEMPLO, ESCENARIO_PLANO);
    b.correr(120, {});
    const r = b.correr(30, { acelerar: 1, girar: 0.5 });
    for (const rueda of r.ruedas) {
      const propias = r.estado.fuerzas.filter((f) => f.pieza === rueda.pieza);
      expect(propias).toHaveLength(ORDEN_FUERZAS_RUEDA.length);
      const [susp, trac, freno, lat] = propias.map((f) => new Vector3(...f.fuerza));
      expect(ORDEN_FUERZAS_RUEDA).toEqual(['suspension', 'traccion', 'freno', 'lateral']);
      expect(susp!.length()).toBeCloseTo(rueda.suspensionN, 3);
      expect(trac!.length()).toBeCloseTo(Math.abs(rueda.traccionN), 3);
      expect(freno!.length()).toBeCloseTo(Math.abs(rueda.frenoN), 3);
      expect(lat!.length()).toBeCloseTo(Math.abs(rueda.lateralN), 3);
      // La suspensión empuja hacia arriba; la tracción, la del freno y la lateral van por el suelo.
      expect(susp!.y).toBeGreaterThan(0);
      expect(Math.abs(trac!.y)).toBeLessThan(0.2 * trac!.length() + 1e-6);
      for (const f of propias) expect(f.fuerza.every(Number.isFinite)).toBe(true);
    }
    b.liberar();
  });

  it('al acelerar, la tracción de cada rueda no pasa de μ × su carga y mueve al carro como dice F = m·a', () => {
    const b = new Banco(CARRO_EJEMPLO, ESCENARIO_PLANO);
    b.correr(120, {});
    let sumaFuerza = 0;
    let n = 0;
    let v0 = 0;
    b.correr(40, { acelerar: 1 }, (r, i) => {
      if (i === 9) v0 = b.velAdelante;
      for (const x of r.ruedas) {
        expect(x.traccionN).toBeGreaterThanOrEqual(0);
        expect(Math.abs(x.traccionN)).toBeLessThanOrEqual(MU * x.suspensionN * 1.001);
      }
      if (i >= 10) {
        sumaFuerza += r.ruedas.reduce((s, x) => s + x.traccionN + x.rodaduraN, 0);
        n++;
      }
    });
    const aMedida = (b.velAdelante - v0) / (n / 60);
    const aPorFuerzas = sumaFuerza / n / masa;
    // El arrastre del aire a ~15 km/h es de unos 10 N: la ley de Newton cierra a menos de 10 %.
    expect(aPorFuerzas).toBeGreaterThan(1);
    expect(Math.abs(aMedida - aPorFuerzas) / aPorFuerzas).toBeLessThan(0.1);
    b.liberar();
  });

  it('al frenar, cada rueda frena contra el movimiento con un máximo de μ × su carga y juntas dan ≈ μ·m·g', () => {
    const b = new Banco(CARRO_EJEMPLO, ESCENARIO_PLANO);
    b.correr(120, {});
    b.correr(600, () => ({ acelerar: b.rapidez * 3.6 < 40 ? 1 : 0.15 }));
    let maximo = 0;
    const r = b.correr(30, { frenar: true }, (res) => {
      for (const x of res.ruedas) {
        expect(x.frenoN).toBeLessThanOrEqual(0);
        expect(Math.abs(x.frenoN)).toBeLessThanOrEqual(MU * x.suspensionN * 1.001);
        maximo = Math.max(maximo, Math.abs(x.frenoN));
      }
    });
    const total = r.ruedas.reduce((s, x) => s - x.frenoN, 0);
    expect(total).toBeGreaterThan(0.9 * MU * peso);
    expect(total).toBeLessThan(1.05 * MU * peso);
    b.liberar();
  });

  it('al girar, solo giran las ruedas delanteras, hacia la derecha, y la fuerza lateral nunca pasa de su tope (μ × carga)', () => {
    const b = new Banco(CARRO_EJEMPLO, ESCENARIO_PLANO);
    b.correr(120, {});
    b.correr(300, () => ({ acelerar: b.rapidez * 3.6 < 25 ? 1 : 0.1 }));
    let maxAngulo = 0;
    const r = b.correr(180, () => ({ girar: 1, acelerar: b.rapidez * 3.6 < 25 ? 1 : 0.1 }), (res) => {
      for (const x of res.ruedas) {
        // Las traseras agarran de lado un 20 % más (el carro subvira en vez de girar sobre sí mismo).
        const factor = RUEDAS.slice(2).includes(x.pieza) ? FACTOR_AGARRE_LATERAL_TRASERO : 1;
        expect(Math.abs(x.lateralN)).toBeLessThanOrEqual(MU * factor * x.suspensionN * 1.001);
        if (RUEDAS.slice(2).includes(x.pieza)) expect(x.anguloGiroGrados).toBe(0);
        else maxAngulo = Math.max(maxAngulo, Math.abs(x.anguloGiroGrados));
      }
    });
    const [r1, r2, r3, r4] = r.ruedas;
    expect(r1!.anguloGiroGrados).toBeLessThan(0); // girar +1 = hacia la derecha (−X): ruedas giradas a la derecha
    expect(r2!.anguloGiroGrados).toBeCloseTo(r1!.anguloGiroGrados, 6);
    expect(r3!.anguloGiroGrados).toBe(0);
    expect(r4!.anguloGiroGrados).toBe(0);
    expect(maxAngulo).toBeGreaterThan(5);
    expect(maxAngulo).toBeLessThanOrEqual(anguloGiroEfectivoGrados(0, 1, MU) + 1e-9);
    // La fuerza lateral empuja a la derecha (negativa) en todas las ruedas con carga en la curva.
    expect(r.ruedas.reduce((s, x) => s + x.lateralN, 0)).toBeLessThan(-300);
    b.liberar();
  });

  it('en el aire las ruedas no entregan ninguna fuerza', () => {
    const b = new Banco(CARRO_EJEMPLO, ESCENARIO_PLANO);
    // Antes de tocar el suelo (aparece 5 cm arriba) no hay carga.
    const r = b.correr(1, {});
    const cargado = r.ruedas.filter((x) => x.enSuelo);
    for (const x of r.ruedas.filter((y) => !y.enSuelo)) {
      expect(x.suspensionN).toBe(0);
      expect(x.traccionN).toBe(0);
      expect(x.lateralN).toBe(0);
    }
    expect(cargado.length).toBeLessThanOrEqual(4);
    b.liberar();
  });
});
