// Taller de motores (F21): los que no son un cuatro tiempos de siempre. El rotativo, el de dos tiempos, la W y la leva doble.
import { describe, expect, it } from 'vitest';
import { calcular, cilindradaCm3, rpmRespira } from '../../../src/taller-motores/calculo';
import { cojeraDe, encendidos, intervalos, llenaCiclo, pulsos } from '../../../src/taller-motores/encendido';
import { carcasa, lado, poseRotor } from '../../../src/taller-motores/escena-rotor';
import { medidasRotor } from '../../../src/taller-motores/trazo';
import { Marcha } from '../../../src/taller-motores/marcha';
import { DE_FABRICA, cilindrosPosibles, llevaValvulas, normalizar, type ConfigMotor } from '../../../src/taller-motores/modelo';
import { MODIFICACIONES, motorAlAzar } from '../../../src/taller-motores/modificaciones';
import { mezclaDe } from '../../../src/taller-motores/caracter';
import { humoDe } from '../../../src/taller-motores/emisiones';
import { Sensacion } from '../../../src/taller-motores/sensacion';
import { sacudidaG } from '../../../src/taller-motores/vibracion';

const de = (id: string): ConfigMotor => DE_FABRICA.find((m) => m.id === id)!.config;
const par = (c: ConfigMotor, rpm: number) => calcular(c).curva.reduce((a, b) => (Math.abs(b.rpm - rpm) < Math.abs(a.rpm - rpm) ? b : a)).parNm;

describe('rotativo', () => {
  it('dos rotores de 210 × 80 mm son 1,3 L, como los de calle', () => expect(cilindradaCm3(de('rotativo'))).toBeCloseTo(1309, 0));

  it('las tres puntas tocan la carcasa en toda la vuelta y los lados nunca la cruzan', () => {
    const m = medidasRotor(2.1, 0.8);
    for (let g = 0; g < 1080; g += 7.5) {
      const p = poseRotor(g, m.e);
      const lleva = (v: { x: number; y: number }) => ({ x: v.x * Math.cos(p.giro) - v.y * Math.sin(p.giro) + p.x, y: v.x * Math.sin(p.giro) + v.y * Math.cos(p.giro) + p.y });
      for (let j = 0; j < 3; j++) {
        const punta = lleva({ x: m.R * Math.cos((120 * j * Math.PI) / 180), y: m.R * Math.sin((120 * j * Math.PI) / 180) });
        const toca = carcasa(m, 120 * j - g / 3);
        expect(Math.hypot(punta.x - toca.x, punta.y - toca.y)).toBeLessThan(1e-6);
        // En medio del lado, contra el punto de la carcasa que queda hacia afuera.
        const medio = lleva(lado(m, j, 0.5));
        const a = Math.atan2(medio.y, medio.x);
        let cerca = 9;
        let radio = 0;
        for (let q = 0; q < 360; q++) {
          const c = carcasa(m, q);
          const d = Math.abs(Math.atan2(Math.sin(Math.atan2(c.y, c.x) - a), Math.cos(Math.atan2(c.y, c.x) - a)));
          if (d < cerca) [cerca, radio] = [d, c.length()];
        }
        expect(Math.hypot(medio.x, medio.y)).toBeLessThan(radio + m.R * 0.02);
      }
    }
  });

  it('enciende parejo, un golpe por rotor y por vuelta, y casi no vibra', () => {
    const c = de('cuatro-rotores');
    expect(pulsos(c)).toHaveLength(8);
    expect(new Set(intervalos(pulsos(c)).map(Math.round))).toEqual(new Set([90]));
    expect(encendidos(c).map((e) => e.numero)).toEqual([1, 3, 2, 4]);
    expect(sacudidaG(c, 120, c.rpmCorte)).toBe(0);
  });

  it('en ralentí falla a tandas («brap») y a fondo no', () => {
    const c = de('cuatro-rotores');
    const l = (gas: number) => Array.from({ length: 8 }, (_, k) => llenaCiclo(k >> 1, k & 1 ? 4 : 0, 1, gas, cojeraDe(c)));
    expect(Math.max(...l(0))).toBeGreaterThan(1.5);
    expect(Math.min(...l(0))).toBeLessThan(0.2);
    expect(Math.min(...l(1))).toBeGreaterThan(0.9);
  });

  it('no lleva válvulas, levas dobles ni diésel, y se rompe por los sellos', () => {
    const c = normalizar({ ...de('v8-cruzado'), disposicion: 'rotativo', combustible: 'diesel', levaDoble: true });
    expect(cilindrosPosibles('rotativo')).toContain(c.cilindros);
    expect([c.combustible, c.levaDoble, c.ciguenal, llevaValvulas(c)]).toEqual(['regular', false, 'normal', false]);
    expect(calcular(normalizar({ ...de('rotativo'), rpmCorte: 14000 })).avisos.map((a) => a.texto).join()).toMatch(/sellos/);
  });
});

describe('dos tiempos', () => {
  it('da el doble de golpes que uno de cuatro con los mismos cilindros', () => {
    const c = de('dos-tiempos');
    expect(pulsos(c)).toHaveLength(2);
    expect(pulsos({ ...c, ciclo: 'cuatro' })).toHaveLength(1);
  });

  it('flojo abajo y de pronto la patada: en su banda da más del doble que a media', () => {
    const c = de('dos-tiempos');
    const r = calcular(c);
    expect(r.parMaxNm / par(c, c.rpmCorte * 0.45)).toBeGreaterThan(2);
    expect(Math.abs(r.rpmParMax / rpmRespira(c) - 1)).toBeLessThan(0.06);
  });

  it('acortar el escape sube la banda', () => {
    const c = de('dos-tiempos');
    expect(rpmRespira({ ...c, escapeLargoM: 0.8 })).toBeGreaterThan(rpmRespira(c) + 800);
  });

  it('echa humo azul aunque esté sano; un cuatro tiempos no', () => {
    const e = { encendido: true, giro: 0.5, carga: 0.5, gas: 0.5, bar: 0, barPide: 0, dano: 0, puntaC: 300 };
    expect(humoDe(de('dos-tiempos'), 20, e).aceite).toBeGreaterThan(0.2);
    expect(humoDe(de('v8-cruzado'), 60, e).aceite).toBe(0);
  });

  it('al salir, el embrague lo tiene en su banda: llega a 100 km/h', () => {
    const m = new Marcha(de('dos-tiempos'));
    m.encender();
    for (let i = 0; i < 300; i++) m.avanzar(0.01);
    m.salidaAFondo();
    for (let i = 0; i < 1500 && m.prueba?.activa; i++) m.avanzar(0.01);
    expect(m.prueba!.a100).toBeLessThan(9);
    expect([m.estado, m.trenRoto]).toEqual(['encendido', null]);
  });
});

describe('W y leva doble', () => {
  it('el W16 enciende parejo y en cada bancada los cilindros se turnan entre dos filas', () => {
    const c = de('w16');
    expect(calcular(c).parejo).toBe(true);
    expect(new Set(encendidos(c).map((e) => e.inclinacion))).toEqual(new Set([-55.5, -34.5, 34.5, 55.5]));
  });

  it('al entrar la leva brava el par sube de un salto, y se oye', () => {
    const c = de('leva-doble');
    expect(par(c, c.levaCambioRpm + 150) / par(c, c.levaCambioRpm - 150)).toBeGreaterThan(1.08);
    const r = calcular(c);
    const s = new Sensacion();
    const m = new Marcha(c);
    m.encender();
    for (let i = 0; i < 300; i++) m.avanzar(0.01);
    const oye = (rpm: number) => {
      m.fijar(rpm);
      for (let i = 0; i < 200; i++) {
        m.avanzar(0.01);
        s.avanzar(0.01, m, c, r, []);
      }
      return s.estado.despierta;
    };
    expect(oye(5000)).toBe(0);
    expect(oye(7000)).toBe(1);
  });

  it('«Leva doble» de un toque nunca quita fuerza', () => {
    const mod = MODIFICACIONES.find((m) => m.id === 'leva-doble')!;
    for (const id of ['v8-cruzado', 'l4-turbo', 'boxer', 'v2-moto']) {
      const c = de(id);
      const con = normalizar({ ...c, ...mod.hace(c)! });
      expect(con.levaDoble, id).toBe(true);
      expect(calcular(con).potenciaKW, id).toBeGreaterThan(calcular(c).potenciaKW * 0.995);
    }
    expect(mod.hace(de('rotativo'))).toBeNull();
  });
});

it('cada forma tiene su sonido', () => expect([mezclaDe(de('rotativo')), mezclaDe(de('dos-tiempos')), mezclaDe(de('leva-doble'))]).toEqual(['rotor', 'avispa', 'agudo']));

it('«Sorpréndeme» también inventa rotativos, dos tiempos y W, y todos encienden', () => {
  let n = 7;
  const azar = () => (n = (n * 16807) % 2147483647) / 2147483647;
  const l = Array.from({ length: 60 }, () => motorAlAzar(azar));
  expect(l.every((c) => calcular(c).enciende)).toBe(true);
  expect(l.some((c) => c.disposicion === 'rotativo')).toBe(true);
  expect(l.some((c) => c.disposicion === 'w')).toBe(true);
  expect(l.some((c) => c.ciclo === 'dos')).toBe(true);
});
