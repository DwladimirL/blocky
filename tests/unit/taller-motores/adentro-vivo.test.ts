// «Manejar» (F21): lo que se mueve adentro sin que nadie lo mande: los codos con su inercia, los dedos que se reacomodan y lo que cuelga del espejo.
import { describe, expect, it } from 'vitest';
import { Pendulo } from '../../../src/taller-motores/manejar/pendulo';
import { Pulso, type Jala } from '../../../src/taller-motores/manejar/pulso';

const grados = (r: number) => (r * 180) / Math.PI;

describe('Manejar · las manos tienen peso', () => {
  const nada: Jala = { ladoG: 0, ejeG: 0, brincoG: 0, giro: 0, cuanto: 1 };
  const corre = (p: Pulso, s: number, q: Partial<Jala> = {}, dt = 1 / 60) => {
    for (let t = 0; t < s; t += dt) p.avanzar(dt, { ...nada, ...q });
  };

  it('los codos se van al lado contrario de lo que jala el carro, se pasan un poco y se quedan', () => {
    const p = new Pulso();
    let lejos = 0;
    for (let t = 0; t < 2; t += 1 / 60) {
      p.avanzar(1 / 60, { ...nada, ladoG: 1 });
      lejos = Math.min(lejos, p.codo[0]![0]);
    }
    expect(p.codo[0]![0]).toBeCloseTo(-0.02, 3);
    expect(lejos).toBeLessThan(-0.021);
    expect(lejos).toBeGreaterThan(-0.03);
    corre(p, 2);
    expect(Math.abs(p.codo[0]![0])).toBeLessThan(0.001);
  });

  it('con un golpe muy fuerte, o un cuadro muy largo, no se salen de los brazos', () => {
    const p = new Pulso();
    corre(p, 0.3, { ladoG: 14, ejeG: -20, brincoG: 8 });
    for (const c of p.codo) for (const x of c) expect(Math.abs(x)).toBeLessThanOrEqual(0.045);
    const q = new Pulso();
    q.avanzar(1.5, { ...nada, ladoG: 1 });
    expect(Number.isFinite(q.codo[0]![0])).toBe(true);
    expect(Math.abs(q.codo[0]![0])).toBeLessThan(0.03);
  });

  it('con «Movimiento de la cabeza» en cero, las manos se quedan quietas', () => {
    const p = new Pulso();
    corre(p, 30, { ladoG: 1, ejeG: -1, cuanto: 0 });
    for (const c of p.codo) for (const x of c) expect(x).toBeCloseTo(0, 9);
    expect(p.afloja).toEqual([0, 0]);
  });

  it('agarran fuerte cuando el carro jala, y flojo en lo derecho', () => {
    const p = new Pulso();
    corre(p, 1, { ladoG: 1.1 });
    expect(p.aprieta).toBeGreaterThan(0.85);
    corre(p, 4);
    expect(p.aprieta).toBeLessThan(0.02);
  });

  it('en lo derecho reacomodan una mano de rato en rato, nunca las dos ni girando', () => {
    const p = new Pulso();
    const cuales = new Set<number>();
    for (let t = 0; t < 70; t += 1 / 60) {
      p.avanzar(1 / 60, nada);
      expect(Math.min(...p.afloja)).toBe(0);
      p.afloja.forEach((a, i) => a > 0.2 && cuales.add(i));
    }
    expect(cuales.size).toBe(2);
    const q = new Pulso();
    for (let t = 0; t < 70; t += 1 / 60) {
      q.avanzar(1 / 60, { ...nada, giro: 0.6 });
      expect(Math.max(...q.afloja)).toBe(0);
    }
  });
});

describe('Manejar · lo que cuelga del espejo', () => {
  const nada = { ladoG: 0, ejeG: 0, carga: 1, cuesta: 0, giraRadS: 0 };
  const abre = (p: Pendulo) => grados(Math.acos(-p.en[1]));
  const corre = (p: Pendulo, s: number, q: Partial<typeof nada> = {}, dt = 1 / 60) => {
    let mas = 0;
    for (let t = 0; t < s; t += dt) {
      p.avanzar(dt, { ...nada, ...q });
      mas = Math.max(mas, abre(p));
    }
    return mas;
  };

  it('al frenar se va adelante, al acelerar atrás y en la curva hacia afuera; el hilo no se estira', () => {
    const casos = [[{ ejeG: -0.8 }, 2, 1], [{ ejeG: 0.5 }, 2, -1], [{ ladoG: 0.9 }, 0, -1]] as const;
    for (const [q, eje, signo] of casos) {
      const p = new Pendulo();
      corre(p, 6, q);
      expect(Math.sign(p.en[eje])).toBe(signo);
      expect(Math.hypot(...p.en)).toBeCloseTo(1, 9);
      // Ya quieto, cuelga en la dirección en que de verdad pesa.
      expect(Math.abs(abre(p) - grados(Math.atan(Math.abs(Object.values(q)[0]!))))).toBeLessThan(2);
    }
  });

  it('en una subida cuelga a plomo, no pegado al carro', () => {
    const p = new Pendulo();
    corre(p, 6, { cuesta: 0.12 });
    expect(grados(Math.atan2(-p.en[2], -p.en[1]))).toBeCloseTo(grados(Math.atan(0.12)), 0);
  });

  it('en un choque topa con el vidrio y vuelve, sin dar la vuelta', () => {
    const p = new Pendulo();
    expect(corre(p, 0.12, { ejeG: -18, carga: 0.2 })).toBeLessThanOrEqual(grados(1.15) + 0.01);
    corre(p, 6);
    expect(abre(p)).toBeLessThan(1);
  });

  it('se tuerce al girar el carro y se destuerce solo', () => {
    const p = new Pendulo();
    corre(p, 0.3, { giraRadS: 0.6 });
    expect(Math.abs(p.tuerce)).toBeGreaterThan(0.1);
    corre(p, 10, { giraRadS: 0.6 });
    expect(Math.abs(p.tuerce)).toBeLessThan(0.02);
  });

  it('a pocos cuadros por segundo llega al mismo sitio', () => {
    const [a, b] = [new Pendulo(), new Pendulo()];
    corre(a, 5, { ladoG: 0.7 }, 1 / 120);
    corre(b, 5, { ladoG: 0.7 }, 1 / 12);
    expect(abre(a)).toBeCloseTo(abre(b), 0);
  });
});
