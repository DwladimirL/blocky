// Taller de motores (F21): las válvulas. Lo que pesan y quién las cierra decide a qué vueltas flotan; las levas que se mueven solas y las válvulas sin leva llenan mejor abajo y arriba.
import { describe, expect, it } from 'vitest';
import { configSonido } from '../../../src/taller-motores/a-sonido';
import { HP_POR_KW, calcular } from '../../../src/taller-motores/calculo';
import { PERILLAS_NORMALES } from '../../../src/taller-motores/caracter';
import { abreDeVerdad, abreValvula } from '../../../src/taller-motores/escena-valvulas';
import { Marcha } from '../../../src/taller-motores/marcha';

import { DE_FABRICA, motorBase, normalizar, type ConfigMotor } from '../../../src/taller-motores/modelo';
import { MODIFICACIONES } from '../../../src/taller-motores/modificaciones';
import { EN_SILENCIO, Sintetizador } from '../../../src/taller-motores/sintesis';
import { adelantos, roceValvulasBar, rpmFlota, valvulaG, valvulaMm } from '../../../src/taller-motores/valvulas';

const con = (x: Partial<ConfigMotor>) => normalizar({ ...motorBase(), ...x });
const de = (id: string) => DE_FABRICA.find((f) => f.id === id)!.config;
const hp = (c: ConfigMotor) => calcular(c).potenciaKW * HP_POR_KW;

describe('a qué vueltas flotan', () => {
  it('lo de serie no cambia nada: aguantan hasta el corte con 10 % de margen y no cuestan fuerza de más', () => {
    const c = motorBase();
    expect(rpmFlota(c)).toBeCloseTo(c.rpmCorte * 1.1, 6);
    expect(roceValvulasBar(c, 777)).toBe(0);
    expect(adelantos(c, 3000)).toEqual({ admision: 0, escape: 0 });
    expect(configSonido(c, calcular(c), PERILLAS_NORMALES).valvulas).toBeNull();
  });
  it('mejores resortes y válvulas más ligeras flotan más arriba; varillas y más alzada, más abajo', () => {
    const f = (x: Partial<ConfigMotor>) => rpmFlota(con({ resortes: 'simples', ...x }));
    expect(f({ resortes: 'dobles' })).toBeGreaterThan(f({}) * 1.4);
    expect(f({ resortes: 'aire' })).toBeGreaterThan(f({ resortes: 'dobles' }) * 1.2);
    expect(f({ valvulaMaterial: 'titanio' })).toBeGreaterThan(f({}) * 1.08);
    expect(f({ mando: 'varillas' })).toBeLessThan(f({}) * 0.85);
    expect(f({ levaAlzadaMm: 16 })).toBeLessThan(f({ levaAlzadaMm: 10 }));
    expect(f({ valvulaPct: 110 })).toBeLessThan(f({ valvulaPct: 90 }));
  });
  it('una válvula de 51 mm de acero pesa unos 110 g, y una de titanio 40 % menos', () => {
    const c = con({ diametroMm: 102, valvulas: 2 });
    expect(valvulaMm(c).admision).toBeCloseTo(51, 0);
    expect(valvulaG(c)).toBeCloseTo(113, 0);
    expect(valvulaG(con({ diametroMm: 102, valvulas: 2, valvulaMaterial: 'titanio' })) / valvulaG(c)).toBeCloseTo(0.6, 6);
  });
  it('al flotar pierde la fuerza, y se avisa', () => {
    const r = calcular(con({ resortes: 'simples', rpmCorte: 9000 }));
    expect(r.rpmFlota).toBeLessThan(9000);
    expect(r.avisos.some((a) => /flotan/.test(JSON.stringify(a)))).toBe(true);
    const alCorte = (resortes: ConfigMotor['resortes']) => calcular(con({ resortes, rpmCorte: 9000 })).curva.at(-1)!.parNm;
    expect(alCorte('simples')).toBeLessThan(alCorte('aire') * 0.7);
  });
  it('en marcha, sin límite, un motor con resortes de aire pasa de donde los de calle ya flotan', () => {
    const corre = (resortes: ConfigMotor['resortes']) => {
      const m = new Marcha(con({ resortes, internos: 'competicion', carreraMm: 80, rpmCorte: 9500, irrompible: true }));
      m.encender();
      for (let i = 0; i < 700; i++) {
        if (i > 150) m.gas = 1;
        m.avanzar(0.02);
      }
      return m.rpm;
    };
    expect(corre('aire')).toBeGreaterThan(corre('simples') + 300);
  });
});

describe('levas que se mueven y válvulas sin levas', () => {
  const parA = (c: ConfigMotor, rpm: number) => {
    const { curva } = calcular(c);
    return curva.reduce((a, b) => (Math.abs(b.rpm - rpm) < Math.abs(a.rpm - rpm) ? b : a)).parNm;
  };
  it('dan más par abajo sin perder caballos arriba', () => {
    const fija = con({});
    for (const levaVariable of ['admision', 'ambas'] as const) {
      expect(parA(con({ levaVariable }), 1500), levaVariable).toBeGreaterThan(parA(fija, 1500) * 1.02);
      expect(hp(con({ levaVariable })), levaVariable).toBeGreaterThan(hp(fija));
      expect(hp(con({ levaVariable })), levaVariable).toBeLessThan(hp(fija) * 1.1);
    }
    expect(parA(con({ mando: 'sueltas' }), 1500)).toBeGreaterThan(parA(con({ levaVariable: 'ambas' }), 1500));
  });
  it('sin levas no lleva resortes propios, leva doble ni levas variables', () => {
    const c = con({ mando: 'sueltas', resortes: 'dobles', levaDoble: true, levaVariable: 'ambas' });
    expect([c.resortes, c.levaDoble, c.levaVariable]).toEqual(['medida', false, 'fija']);
  });
  it('se adelantan a media y vuelven arriba', () => {
    const c = con({ levaVariable: 'ambas' });
    expect(adelantos(c, 3500).admision).toBeGreaterThan(25);
    expect(adelantos(c, 3500).escape).toBeLessThan(-15);
    expect(Math.abs(adelantos(c, c.rpmCorte).admision)).toBeLessThan(10);
  });
});

describe('los de fábrica dan lo que da uno así', () => {
  // Publicado: 205 hp y 144,6 N·m; unos 825 hp y 705 N·m; 230 hp y 320 N·m.
  for (const [id, caballos, par] of [
    ['v2-sin-resortes', 205, 144.6],
    ['v8-ovalo', 825, 705],
    ['sin-levas', 230, 320],
  ] as const)
    it(id, () => {
      const r = calcular(de(id));
      expect(Math.abs((r.potenciaKW * HP_POR_KW) / caballos - 1)).toBeLessThan(0.16);
      expect(Math.abs(r.parMaxNm / par - 1)).toBeLessThan(0.17);
      expect(r.rpmFlota!).toBeGreaterThan(de(id).rpmCorte);
    });
});

describe('se ven y se oyen', () => {
  it('siguiendo a la leva es la de siempre; flotando cierra tarde y rebota; con actuador abre de golpe', () => {
    for (let g = 0; g < 720; g += 7) expect(abreDeVerdad(g, 470, 250, 0, false)).toBe(abreValvula(g, 470, 250));
    const cierra = 470 + 126;
    expect(abreValvula(cierra, 470, 250)).toBe(0);
    expect(abreDeVerdad(cierra, 470, 250, 1, false)).toBeGreaterThan(0.1);
    expect(abreDeVerdad(470 - 90, 470, 250, 0, true)).toBeGreaterThan(abreValvula(470 - 90, 470, 250) * 2);
    for (let g = 0; g < 720; g += 7) expect(abreDeVerdad(g, 470, 250, 1, false)).toBeLessThanOrEqual(1);
  });
  /** Energía alrededor de `hz`, con dos filtros seguidos. */
  const banda = (x: Float32Array, hz: number, fs: number) => {
    const w = (2 * Math.PI * hz) / fs;
    const al = Math.sin(w) / 2.8;
    const [b, a1, a2] = [al / (1 + al), (-2 * Math.cos(w)) / (1 + al), (1 - al) / (1 + al)];
    let y = x;
    for (let k = 0; k < 2; k++) {
      const o = new Float32Array(y.length);
      for (let i = 2; i < y.length; i++) o[i] = b * (y[i]! - y[i - 2]!) - a1 * o[i - 1]! - a2 * o[i - 2]!;
      y = o;
    }
    return Math.sqrt(y.reduce((s, v) => s + v * v, 0) / y.length);
  };
  const suena = (c: ConfigMotor, quien: boolean, rpm: number, flota: number) => {
    const s = new Sintetizador(24000);
    const k = configSonido(c, calcular(c), PERILLAS_NORMALES);
    s.configurar(quien ? k : { ...k, valvulas: null });
    const [x, y] = [new Float32Array(180 * 128), new Float32Array(128)];
    for (let i = 0; i < 180; i++) {
      s.fijar({ ...EN_SILENCIO, rpm, grados: (i * rpm * 6 * 128) / 24000, encendido: true, flota });
      s.procesar(x.subarray(i * 128, (i + 1) * 128), y);
    }
    return x.subarray(40 * 128);
  };
  for (const id of ['v2-sin-resortes', 'v8-ovalo', 'sin-levas'])
    it(`${id}: en ralentí se oye el tic tic, por debajo del escape`, () => {
      const c = de(id);
      const { hz } = configSonido(c, calcular(c), PERILLAS_NORMALES).valvulas!;
      const [con_, sin] = [suena(c, true, 900, 0), suena(c, false, 900, 0)];
      const nivel = (x: Float32Array) => Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length);
      expect(banda(con_, hz, 24000)).toBeGreaterThan(5 * banda(sin, hz, 24000));
      expect(banda(con_, hz, 24000)).toBeLessThan(0.6 * nivel(sin));
    });
  it('flotando rebotan, aunque sean de serie', () => expect(banda(suena(motorBase(), true, 7600, 1), 2600, 24000)).toBeGreaterThan(1.3 * banda(suena(motorBase(), true, 7600, 0), 2600, 24000)));
});

it('cada modificación de válvulas deja un motor válido y se puede poner una sola vez o hasta un tope', () => {
  for (const id of ['leva-variable', 'valvulas', 'resortes', 'sin-levas', 'varillas']) {
    const m = MODIFICACIONES.find((x) => x.id === id)!;
    let c = motorBase();
    let veces = 0;
    for (; veces < 20; veces++) {
      const x = m.hace(c);
      if (!x) break;
      const sigue = normalizar({ ...c, ...x });
      expect(sigue, id).not.toEqual(c);
      c = sigue;
      expect(Number.isFinite(calcular(c).potenciaKW), id).toBe(true);
    }
    expect(veces, id).toBeGreaterThan(0);
    expect(veces, id).toBeLessThan(20);
  }
});
