// Taller de motores (F21): lo que se oye, lo que tiembla y lo que se ve van con las mismas vueltas.
import { describe, expect, it } from 'vitest';
import { calcular } from '../../../src/taller-motores/calculo';
import { encendidos, llenaCiclo } from '../../../src/taller-motores/encendido';
import { Marcha } from '../../../src/taller-motores/marcha';
import { DE_FABRICA, motorBase, type ConfigMotor } from '../../../src/taller-motores/modelo';
import { Sensacion } from '../../../src/taller-motores/sensacion';
import type { GolpeSonido } from '../../../src/taller-motores/sintesis';
import { Vibracion, desbalance, sacudidaG } from '../../../src/taller-motores/vibracion';

const de = (id: string) => DE_FABRICA.find((m) => m.id === id)!.config;
const DT = 1 / 60;

function rodar(c: ConfigMotor, segundos: number, gas: (t: number) => number, cada: (m: Marcha, s: Sensacion, v: Vibracion, t: number, golpes: GolpeSonido[]) => void): void {
  const m = new Marcha(c);
  const s = new Sensacion();
  const v = new Vibracion();
  const r = calcular(c);
  v.configurar(c, r);
  m.encender();
  for (let t = 0; t < segundos; t += DT) {
    m.gas = gas(t);
    m.avanzar(DT);
    const golpes = s.avanzar(DT, m, c, r, m.sacarSucesos());
    v.avanzar(DT, s.estado, m.par / r.parMaxNm, golpes);
    cada(m, s, v, t, golpes);
  }
}

describe('un solo estado', () => {
  it('el sonido recibe las mismas vueltas y los mismos grados que mueven los pistones', () => {
    let antes = 0;
    rodar(motorBase(), 5, (t) => (t > 2 ? 1 : 0), (m, s) => {
      expect(s.estado.rpm).toBe(m.rpm);
      expect(s.estado.grados).toBe(m.grados);
      expect(m.grados).toBeGreaterThanOrEqual(antes);
      antes = m.grados;
    });
  });
  it('los grados avanzan lo que dicen las vueltas: a 7 000 rpm, unas 117 por segundo', () => {
    const m = new Marcha(motorBase());
    m.estado = 'encendido';
    m.rpm = 5000;
    const g = m.grados;
    let suma = 0;
    for (let i = 0; i < 500; i++) {
      m.avanzar(0.001);
      suma += m.rpm * 6 * 0.001;
    }
    expect(Math.abs(m.grados - g - suma)).toBeLessThan(60);
  });
  it('el bloque tiembla más a 7 000 rpm que en ralentí, y se ladea al dar gas', () => {
    const c = motorBase();
    const zona = { quieto: [] as number[], alto: [] as number[], ladeo: 0 };
    rodar(c, 6, (t) => (t > 3 ? 1 : 0), (m, _, v, t) => {
      const q = Math.hypot(v.meneo.x, v.meneo.y);
      if (t > 2 && t < 3) zona.quieto.push(q);
      if (m.rpm > 6000) zona.alto.push(q);
      if (t > 3) zona.ladeo = Math.max(zona.ladeo, Math.abs(v.meneo.ladeo));
    });
    const media = (x: number[]) => x.reduce((a, b) => a + b, 0) / x.length;
    expect(media(zona.alto)).toBeGreaterThan(3 * media(zona.quieto));
    expect(zona.ladeo).toBeGreaterThan(1);
    expect(zona.ladeo).toBeLessThan(8);
  });
  it('un cambio a fondo suelta bufido, ladrido, petardos y acople en ese orden', () => {
    const c = motorBase();
    const l: string[] = [];
    rodar(c, 6, (t) => (t > 1.5 ? 1 : 0), (m, _s, _v, t, golpes) => {
      if (t > 1.5 && m.marcha === 0 && m.velMs === 0) m.pedirMarcha(1);
      if (m.velMs > 3) l.push(...golpes.map((g) => g.tipo));
    });
    const i = l.indexOf('bufido');
    expect(i).toBeGreaterThanOrEqual(0);
    const sigue = l.slice(i);
    expect(sigue.indexOf('ladrido')).toBeGreaterThan(0);
    expect(sigue.indexOf('petardo')).toBeGreaterThan(sigue.indexOf('ladrido'));
    expect(sigue).toContain('acople');
  });
  it('al cambiar, la horquilla saca una marcha y los dientes entran al final; los petardos no van a compás', () => {
    const c = motorBase();
    const l: [string, number][] = [];
    rodar(c, 5, (t) => (t > 1.5 ? 1 : 0), (m, _s, _v, t, golpes) => {
      if (t > 1.5 && m.marcha === 0 && m.velMs === 0) m.pedirMarcha(1);
      if (m.velMs > 3) l.push(...golpes.map((g): [string, number] => [g.tipo, t]));
    });
    const i = l.findIndex((x) => x[0] === 'horquilla');
    const d = l.findIndex((x, j) => j > i && x[0] === 'dientes');
    expect(i).toBeGreaterThanOrEqual(0);
    // El cambio dura 0,1 s: los dientes entran pasada la mitad.
    expect(l[d]![1] - l[i]![1]).toBeGreaterThan(0.045);
    const siguiente = l.findIndex((x, j) => j > i && x[0] === 'horquilla');
    expect(l.slice(i, siguiente < 0 ? undefined : siguiente).filter((x) => x[0] === 'petardo').length).toBeLessThanOrEqual(4);
  });
  it('el diésel no petardea', () => {
    rodar(de('diesel'), 5, (t) => (t > 2 && t < 4 ? 1 : 0), (_m, s, _v, _t, golpes) => {
      expect(s.estado.petardeo).toBe(0);
      expect(golpes.some((g) => g.tipo === 'petardo')).toBe(false);
    });
  });
  it('el llenado de un ciclo es siempre el mismo, y con levas bravas algunos fallan', () => {
    expect(llenaCiclo(12, 3, 0.8, 0)).toBe(llenaCiclo(12, 3, 0.8, 0));
    const flojos = Array.from({ length: 2000 }, (_, k) => llenaCiclo(k, 1, 0.8, 0)).filter((x) => x < 0.3).length;
    expect(flojos).toBeGreaterThan(200);
    expect(Array.from({ length: 2000 }, (_, k) => llenaCiclo(k, 1, 0, 0)).every((x) => x > 0.9)).toBe(true);
  });
});

describe('equilibrio del motor', () => {
  const fuerza = (x: [number, number]) => Math.hypot(...x);
  it('el V8 cruzado a 90° queda equilibrado; el plano se sacude dos veces por vuelta', () => {
    const cruzado = desbalance(encendidos(motorBase()));
    expect(fuerza(cruzado.unoAtras)).toBeLessThan(1e-9);
    expect(fuerza(cruzado.dosAdelante) + fuerza(cruzado.dosAtras)).toBeLessThan(1e-9);
    const plano = desbalance(encendidos(de('v8-plano')));
    expect(fuerza(plano.dosAdelante) + fuerza(plano.dosAtras)).toBeGreaterThan(1);
  });
  it('el de un cilindro sacude más que el V8, y las vueltas sacuden al cuadrado', () => {
    const uno = de('uno');
    const v8 = motorBase();
    expect(sacudidaG(uno, calcular(uno).masaKg, 6000)).toBeGreaterThan(5 * sacudidaG(v8, calcular(v8).masaKg, 6000));
    expect(sacudidaG(uno, 60, 6000) / sacudidaG(uno, 60, 3000)).toBeCloseTo(4, 5);
  });
});
