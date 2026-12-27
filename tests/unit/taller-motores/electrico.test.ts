// Taller de motores (F21): el motor eléctrico de ayuda. Que su par, su batería y su sonido sigan la misma cuenta, y que sin él nada cambie.
import { describe, expect, it } from 'vitest';
import { HP_POR_KW, calcular } from '../../../src/taller-motores/calculo';
import { RINDE, bateriaKg, duraS, empujaNm, parElectricoNm, rpmBase } from '../../../src/taller-motores/electrico';
import { Marcha } from '../../../src/taller-motores/marcha';
import { DE_FABRICA, motorBase, normalizar, type ConfigMotor } from '../../../src/taller-motores/modelo';
import { MODIFICACIONES, efecto, parTopeNm } from '../../../src/taller-motores/modificaciones';
import { configSonido } from '../../../src/taller-motores/a-sonido';
import { PERILLAS_NORMALES } from '../../../src/taller-motores/caracter';
import { EN_SILENCIO, Sintetizador } from '../../../src/taller-motores/sintesis';

const de = (id: string): ConfigMotor => DE_FABRICA.find((f) => f.id === id)!.config;
const hibrido = de('cuatro-electrico');
const sinEl = (c: ConfigMotor) => normalizar({ ...c, electricoKw: 0 });
/** Encendido y asentado en ralentí. */
function listo(c: ConfigMotor): Marcha {
  const m = new Marcha(c);
  m.encender();
  for (let i = 0; i < 100; i++) m.avanzar(0.02);
  return m;
}
function acelera(m: Marcha, s: number): Marcha {
  if (!m.haciaMarcha) m.subir();
  m.gas = 1;
  for (let i = 0; i < s * 100; i++) m.avanzar(0.01);
  return m;
}
const kW = (m: Marcha) => (m.electrico * m.rpm * Math.PI) / 30000;

describe('par y potencia', () => {
  it('da su par entero desde cero hasta sus vueltas base; de ahí en adelante, la misma potencia', () => {
    const base = rpmBase(hibrido);
    expect(base).toBeCloseTo(4476, 0);
    for (const rpm of [0, 500, base * 0.99]) expect(parElectricoNm(hibrido, rpm)).toBe(320);
    for (const rpm of [base * 1.1, 7000, 12000]) expect((parElectricoNm(hibrido, rpm) * rpm * Math.PI) / 30000).toBeCloseTo(150, 6);
    expect(parElectricoNm(motorBase(), 1000)).toBe(0);
  });
  it('«Rellena» llega al mejor par del motor y no lo pasa; «Siempre» suma todo', () => {
    const c = normalizar({ ...hibrido, ayuda: 'rellena' });
    const r = calcular(c);
    expect(r.juntos!.parMaxNm).toBeCloseTo(r.parMaxNm, 6);
    expect(empujaNm(c, 2000, 1, 400, 540)).toBeCloseTo(140, 6);
    expect(empujaNm(c, 2000, 1, 540, 540)).toBe(0);
    expect(empujaNm(hibrido, 2000, 0.5, 400, 540)).toBe(160);
  });
  it('el cuatro turbo eléctrico anda cerca de las cifras publicadas de uno así', () => {
    const r = calcular(hibrido);
    expect(Math.abs((r.potenciaKW * HP_POR_KW) / 469 - 1), 'el motor solo').toBeLessThan(0.03);
    expect(Math.abs(r.parMaxNm / 545 - 1), 'su par').toBeLessThan(0.03);
    expect(Math.abs(r.juntos!.potenciaKW / 500 - 1), 'los dos').toBeLessThan(0.03);
    expect(Math.abs(bateriaKg(normalizar({ ...hibrido, bateriaKwh: 6.1 })) / 89 - 1), 'la batería').toBeLessThan(0.05);
  });
  it('la transmisión a la medida cuenta con los dos', () => expect(parTopeNm(hibrido)).toBeCloseTo(calcular(hibrido).juntos!.parMaxNm, 6));
});

describe('andando', () => {
  it('sin él, todo sigue igual y la batería ni se toca', () => {
    const m = acelera(listo(motorBase()), 5);
    expect([m.electrico, m.bateria, m.recuperadoWh]).toEqual([0, 1, 0]);
    expect(calcular(motorBase()).juntos).toBeNull();
  });
  it('gasta de la batería lo que empuja, más lo que se pierde', () => {
    const m = listo(hibrido);
    m.subir();
    m.gas = 1;
    let julios = 0;
    for (let i = 0; i < 6000; i++) {
      m.avanzar(0.001);
      julios += Math.max(0, kW(m));
    }
    expect((1 - m.bateria) * hibrido.bateriaKwh * 3600).toBeCloseTo(julios / 1000 / RINDE, -1);
    expect(julios / 1000).toBeGreaterThan(200);
  });
  it('llega antes a 100, y con la batería vacía es como si no estuviera', () => {
    const tarda = (c: ConfigMotor, vacia = false) => {
      const m = listo(c);
      m.salidaAFondo();
      if (vacia) m.bateria = 0;
      for (let i = 0; i < 2000 && m.prueba!.a100 === null; i++) m.avanzar(0.01);
      return m.prueba!.a100!;
    };
    const sin = tarda(sinEl(hibrido));
    expect(tarda(hibrido)).toBeLessThan(sin * 0.7);
    expect(tarda(normalizar({ ...hibrido, ayuda: 'rellena' }))).toBeLessThan(sin * 0.85);
    // Solo carga con su peso.
    expect(tarda(hibrido, true) / sin).toBeGreaterThan(1);
    expect(tarda(hibrido, true) / sin).toBeLessThan(1.08);
  });
  it('al soltar el gas frena más y recarga; llena, ya no', () => {
    const rueda = (c: ConfigMotor, bateria: number) => {
      const m = acelera(listo(c), 9);
      m.bateria = bateria;
      m.gas = 0;
      const v = m.velMs;
      for (let i = 0; i < 300; i++) m.avanzar(0.01);
      return { pierde: v - m.velMs, m };
    };
    const con = rueda(hibrido, 0.5);
    expect(con.pierde).toBeGreaterThan(rueda(sinEl(hibrido), 0.5).pierde * 1.3);
    expect(con.m.bateria).toBeGreaterThan(0.5);
    expect(kW(con.m)).toBeLessThan(-20);
    expect(rueda(normalizar({ ...hibrido, recupera: 0 }), 0.5).m.bateria).toBeCloseTo(0.5, 2);
    expect(rueda(hibrido, 1).m.recuperadoWh).toBeLessThan(5);
  });
  it('no recupera más energía de la que llevaba el carro', () => {
    const m = acelera(listo(normalizar({ ...hibrido, recupera: 100 })), 12);
    const lleva = (0.5 * (hibrido.masaCarroKg + bateriaKg(hibrido)) * m.velMs ** 2) / 3600;
    m.gas = 0;
    let max = 0;
    for (let i = 0; i < 6000; i++) {
      m.avanzar(0.01);
      max = Math.max(max, m.recuperadoWh);
    }
    expect(max).toBeGreaterThan(lleva * 0.25);
    expect(max).toBeLessThan(lleva * RINDE);
  });
  it('en punto muerto ni empuja ni frena, y parado se llena sola', () => {
    const m = listo(hibrido);
    m.bateria = 0.5;
    m.gas = 1;
    m.avanzar(0.05);
    expect(m.electrico).toBe(0);
    m.gas = 0;
    for (let i = 0; i < 700; i++) m.avanzar(0.01);
    expect(m.bateria).toBe(1);
  });
  it('en el banco empuja sin gastar, y enciende el motor en menos de medio segundo', () => {
    const m = new Marcha(hibrido);
    m.encender();
    for (let i = 0; i < 45; i++) m.avanzar(0.01);
    expect(m.estado).toBe('encendido');
    m.fijar(4000);
    for (let i = 0; i < 300; i++) m.avanzar(0.01);
    expect(kW(m)).toBeGreaterThan(100);
    expect(m.bateria).toBe(1);
  });
  it('la batería dura lo que dice', () => expect(duraS(hibrido)).toBeCloseTo((4.8 * 3600 * RINDE) / 150, 6));
});

describe('se oye', () => {
  const corre = (c: ConfigMotor, electrico: number) => {
    const s = new Sintetizador(24000);
    s.configurar(configSonido(c, calcular(c), PERILLAS_NORMALES));
    const [a, b] = [new Float32Array(128), new Float32Array(128)];
    const todo: number[] = [];
    for (let i = 0; i < 120; i++) {
      s.fijar({ ...EN_SILENCIO, rpm: 3000, grados: (i * 3000 * 6 * 128) / 24000, encendido: true, electrico });
      s.procesar(a, b);
      if (i > 60) todo.push(...a);
    }
    return todo;
  };
  const rms = (x: number[]) => Math.sqrt(x.reduce((q, v) => q + v * v, 0) / x.length);
  it('zumba igual al empujar que al frenar, y callado cuando no hace fuerza', () => {
    const nada = corre(hibrido, 0);
    const suma = (x: number[]) => rms(x.map((v, i) => v - nada[i]!)) / rms(nada);
    expect(suma(corre(hibrido, -0.6))).toBeGreaterThan(0.1);
    expect(suma(corre(hibrido, -0.6))).toBeCloseTo(suma(corre(hibrido, 0.6)), 6);
    expect(nada).toEqual(corre(sinEl(hibrido), 0));
  });
});

it('la modificación suma caballos hasta el tope y deja un motor válido', () => {
  const m = MODIFICACIONES.find((x) => x.id === 'electrico')!;
  expect(efecto(motorBase(), m)!.hp).toBeGreaterThan(40);
  let c = motorBase();
  for (let i = 0; i < 12; i++) c = normalizar({ ...c, ...m.hace(c) });
  expect(c.electricoKw).toBe(400);
  expect(m.hace(c)).toBeNull();
});
