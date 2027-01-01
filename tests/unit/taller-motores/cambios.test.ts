// «Manejar» (F21): los cambios de marcha como se sienten con alguien al volante: el empuje se pierde, vuelve a la medida del pie y las llantas no resbalan; y la caja automática, que baja al pisar y
// sube casi en el corte. Y a baja velocidad, que la curva entre de a poco.
import { describe, expect, it } from 'vitest';
import { Marcha } from '../../../src/taller-motores/marcha';
import { DE_FABRICA, normalizar } from '../../../src/taller-motores/modelo';
import { CarroEnPista } from '../../../src/taller-motores/manejar/carro';
import { Pista } from '../../../src/taller-motores/manejar/pista';

const DT = 1 / 120;
/** Plano, liso, derecho y sin orillas. */
class Patio extends Pista {
  override readonly anchoM = 1e9;
  override punto(s: number): ReturnType<Pista['punto']> {
    return Object.assign(super.punto(s), { curva: 0, cuesta: 0, valle: 0, peralte: 0, rumbo: 0 });
  }
  override paredM = () => Infinity;
  override bacheM = () => 0;
}
const patio = new Patio();
function rodando(kmh: number, marcha: number, id = 'v8-cruzado') {
  const c = normalizar(DE_FABRICA.find((f) => f.id === id)!.config);
  const m = new Marcha(c);
  m.encender();
  for (let i = 0; i < 2000; i++) m.avanzar(0.001);
  const k = new CarroEnPista(m, patio, c);
  k.poner(200, 0, kmh / 3.6);
  m.automatica = true;
  m.pedirMarcha(marcha);
  const corre = (s: number, cada: (t: number) => void = () => {}) => {
    for (let t = 0; t < s; t += DT) {
      k.avanzar(DT);
      m.sacarSucesos();
      cada(t);
    }
  };
  return { c, m, k, corre };
}

describe('los cambios con alguien al volante', () => {
  it.each([0.2, 0.4, 0.7, 1])('con el gas a %f el empuje se pierde, vuelve a la medida del pie y la llanta no resbala', (gas) => {
    const { m, k, corre } = rodando(0, 1);
    corre(1);
    k.gas = gas;
    let [t0, antes, bajo, pico, resbala, hacia] = [-1, 0, 9, 0, 0, m.haciaMarcha];
    corre(12, (t) => {
      const e = m.tren.empujeG;
      if (t0 < 0 && m.haciaMarcha === 2 && hacia === 1) [t0, antes] = [t, e];
      hacia = m.haciaMarcha;
      if (t0 < 0 || t - t0 > 0.9) return;
      bajo = Math.min(bajo, e);
      if (t > t0 + 0.1) pico = Math.max(pico, e);
      resbala = Math.max(resbala, k.resbalaAtras);
    });
    expect(t0).toBeGreaterThan(0);
    expect(bajo).toBeLessThan(0.02);
    expect(pico).toBeLessThan(1.15 * antes + 0.1);
    expect(resbala).toBeLessThan(0.5);
  });

  it('con poco gas sube temprano, y a fondo casi en el corte', () => {
    const sube = (gas: number) => {
      const { m, k, corre } = rodando(0, 1);
      corre(1);
      k.gas = gas;
      let rpm = 0;
      corre(14, () => {
        if (m.haciaMarcha === 1) rpm = m.rpm;
      });
      return rpm;
    };
    expect(sube(0.2)).toBeLessThan(2400);
    expect(sube(1)).toBeGreaterThan(6900);
  });

  it('rodando tranquilo, pisar a fondo baja de un solo salto y llega casi al corte antes de subir', () => {
    const { c, m, k, corre } = rodando(100, 6);
    k.gas = 0.1;
    corre(2);
    expect(m.haciaMarcha).toBeGreaterThan(5);
    k.gas = 1;
    const van: [number, number][] = [];
    let [hacia, rpm] = [m.haciaMarcha, 0];
    let peor = 0;
    corre(6, () => {
      if (m.haciaMarcha !== hacia) van.push([(hacia = m.haciaMarcha), rpm]);
      rpm = m.rpm;
      peor = Math.min(peor, m.tren.empujeG);
    });
    expect(van.map(([q]) => q)).toEqual([3, 4]);
    expect(van[1]![1]).toBeGreaterThan(0.97 * c.rpmCorte);
    // Las ruedas no tienen que arrastrar al motor: no frena al bajar.
    expect(peor).toBeGreaterThan(-0.1);
  });

  it('en una curva fuerte no cambia, salvo que llegue al corte', () => {
    const { m, k, corre } = rodando(80, 3);
    corre(0.5);
    k.gas = 0.35;
    k.pideVolante = 0.9;
    const antes = m.haciaMarcha;
    let cambios = 0;
    corre(3, (t) => {
      if (t > 0.6 && Math.abs(k.ladoG) > 0.75 && m.haciaMarcha !== antes) cambios++;
    });
    expect(Math.abs(k.ladoG)).toBeGreaterThan(0.6);
    expect(cambios).toBe(0);
  });
});

describe('despacio', () => {
  it.each([10, 20])('a %i km/h un volantazo no da un golpe de lado: la curva entra de a poco y apenas pasa de lo que se queda', (kmh) => {
    for (const pide of [0.2, 1]) {
      const { m, k, corre } = rodando(kmh, 1);
      k.manos = 3;
      const sigue = () => void (k.gas = Math.max(0, Math.min(0.25, (kmh / 3.6 - m.velMs) * 0.4)));
      corre(0.5, sigue);
      k.pideVolante = pide;
      let [pico, salto, antes] = [0, 0, k.ladoG];
      corre(2.5, () => {
        sigue();
        pico = Math.max(pico, Math.abs(k.ladoG));
        salto = Math.max(salto, Math.abs(k.ladoG - antes) / DT);
        antes = k.ladoG;
      });
      expect(pico, `pide ${pide}`).toBeLessThan(1.35 * Math.abs(k.ladoG) + 0.06);
      expect(salto, `pide ${pide}`).toBeLessThan(3);
    }
  });
});
