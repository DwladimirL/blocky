// Taller de motores (F21): la estrella que gira entera, contra las cifras publicadas de una de 9 cilindros de 112 × 170 mm, y lo que la hace distinta: se maneja con la chispa, bate el aire y
// suelta sus cilindros si gira de más.
import { describe, expect, it } from 'vitest';
import { configSonido } from '../../../src/taller-motores/a-sonido';
import { HP_POR_KW, calcular } from '../../../src/taller-motores/calculo';
import { PERILLAS_NORMALES } from '../../../src/taller-motores/caracter';
import { encendidos } from '../../../src/taller-motores/encendido';
import { aguantaPuntaMs, bateNm, inerciaKgM2, puntaMs, radioM, rpmSuelta, trompoNm } from '../../../src/taller-motores/giratoria';
import { Marcha } from '../../../src/taller-motores/marcha';
import { DE_FABRICA, cilindrosPosibles, esGiratoria, normalizar, type ConfigMotor } from '../../../src/taller-motores/modelo';
import { MODIFICACIONES } from '../../../src/taller-motores/modificaciones';
import { Sensacion } from '../../../src/taller-motores/sensacion';
import { sacudidaG } from '../../../src/taller-motores/vibracion';

const de = (id: string) => DE_FABRICA.find((f) => f.id === id)!.config;
const con = (x: Partial<ConfigMotor>) => normalizar({ ...de('giratoria'), ...x });
const andando = (c: ConfigMotor): Marcha => {
  const m = new Marcha(c);
  m.encender();
  for (let t = 0; t < 3; t += 0.02) m.avanzar(0.02);
  return m;
};

describe('estrella giratoria', () => {
  it('da lo que daban las de verdad: 113 a 135 hp a 1350 rpm, 146 kg y un metro de lado a lado', () => {
    const c = de('giratoria');
    const r = calcular(c);
    const hp = r.curva.reduce((a, b) => (Math.abs(b.rpm - 1350) < Math.abs(a.rpm - 1350) ? b : a)).potenciaKW * HP_POR_KW;
    expect(hp).toBeGreaterThan(113);
    expect(hp).toBeLessThan(135);
    expect(r.cilindradaCm3 / 15070).toBeCloseTo(1, 1);
    expect(r.masaKg / 146.5).toBeCloseTo(1, 1);
    expect(2 * radioM(c)).toBeCloseTo(1.005, 1);
    expect(r.avisos).toEqual([]);
  });

  /** Cuánto se aparta un ángulo de otro, en grados y dando la vuelta. */
  const aparta = (a: number, b: number) => Math.abs((((a - b + 180) % 360) + 360) % 360 - 180);

  it('el muñón no se mueve: con cualquier número de cilindros, cada fila explota siempre en el mismo lugar', () => {
    for (const n of cilindrosPosibles('radial')) {
      const es = encendidos(con({ cilindros: n }));
      expect(es).toHaveLength(n);
      // El motor avanza `enciende` grados y el cilindro queda a `inclinacion + enciende` de arriba. La fila de atrás cuelga del muñón opuesto.
      for (const e of es) expect(aparta(e.inclinacion + e.enciende, e.puesto ? 180 : 0), `${n}: cilindro ${e.numero}`).toBeLessThan(1e-6);
      // Y si la estrella no gira, igual que siempre: el muñón va hacia cada cilindro.
      for (const e of encendidos(con({ cilindros: n, giraEntera: false }))) expect(aparta(e.enciende - e.inclinacion, e.puesto ? 180 : 0)).toBeLessThan(1e-6);
    }
  });

  it('batir el aire cuesta con el cuadrado de las vueltas y la quinta potencia del tamaño', () => {
    const c = de('giratoria');
    expect(bateNm(c, 1400, 1.18) / bateNm(c, 700, 1.18)).toBeCloseTo(4, 6);
    expect((bateNm(c, 1350, 1.18) * 1350 * Math.PI * HP_POR_KW) / 30000).toBeCloseTo(12.4, 0);
    const doble = { ...c, diametroMm: 2 * c.diametroMm, carreraMm: 2 * c.carreraMm };
    expect(bateNm(doble, 1000, 1.18) / bateNm(c, 1000, 1.18)).toBeCloseTo(32, 6);
    // Con el mismo motor quieto y las mismas vueltas, quedan muchos menos caballos.
    expect(calcular(c).potenciaKW).toBeLessThan(0.8 * calcular(con({ giraEntera: false })).potenciaKW);
  });

  it('no lleva volante, ni turbo, ni escape; y solo gira una estrella', () => {
    const c = con({ aspiracion: 'turbo', silenciador: 60, escapeLargoM: 4 });
    expect([c.aspiracion, c.silenciador, c.escapeLargoM]).toEqual(['natural', 0, 0.3]);
    expect(new Marcha(con({ volanteKg: 2 })).inercia).toBe(new Marcha(con({ volanteKg: 120 })).inercia);
    // Pesa como un volante enorme: varias veces lo que tiene el mismo motor quieto.
    expect(new Marcha(c).inercia).toBeGreaterThan(3 * new Marcha(con({ giraEntera: false, volanteKg: 20 })).inercia);
    expect(esGiratoria(normalizar({ ...de('v8-cruzado'), giraEntera: true }))).toBe(false);
    expect(sacudidaG(c, 146, 1400)).toBe(0);
    expect(trompoNm(c, 146, 1400) / trompoNm(c, 146, 700)).toBeCloseTo(2, 6);
    expect(inerciaKgM2(c, 292) / inerciaKgM2(c, 146)).toBeCloseTo(2, 6);
  });

  it('se maneja con la chispa: suelta, la quita y la pone; a medias, a ratos; a fondo, nunca la quita', () => {
    const m = andando(de('giratoria'));
    const { rpmRalenti } = calcular(de('giratoria'));
    const mira = (gas: number, s: number) => {
      m.gas = gas;
      let [callada, cambios, min, max] = [0, 0, Infinity, 0];
      let antes = m.callada;
      const n = Math.round(s / 0.01);
      for (let i = 0; i < n; i++) {
        m.avanzar(0.01);
        if (m.callada) callada++;
        if (m.callada !== antes) cambios++;
        antes = m.callada;
        [min, max] = [Math.min(min, m.rpm), Math.max(max, m.rpm)];
      }
      return { callada: callada / n, cambios, min, max };
    };
    const suelta = mira(0, 8);
    expect(suelta.min).toBeGreaterThan(rpmRalenti * 0.85);
    expect(suelta.max).toBeLessThan(rpmRalenti * 1.6);
    expect(suelta.callada).toBeGreaterThan(0.5);
    expect(suelta.cambios).toBeGreaterThan(8);
    const media = mira(0.5, 2.1);
    expect(media.callada).toBeGreaterThan(0.25);
    expect(media.callada).toBeLessThan(0.6);
    m.fijar(1200);
    expect(mira(1, 2).callada).toBe(0);
    // Un motor de los de siempre no la quita nunca.
    const otro = andando(de('radial'));
    otro.gas = 0;
    for (let i = 0; i < 300; i++) {
      otro.avanzar(0.01);
      expect(otro.callada).toBe(false);
    }
  });

  it('sin chispa se calla: ni golpes ni par, y se oye el aire', () => {
    const c = de('giratoria');
    const m = andando(c);
    const s = new Sensacion();
    let vistas = 0;
    for (let i = 0; i < 600; i++) {
      m.avanzar(0.01);
      s.avanzar(0.01, m, c, calcularUna, m.sacarSucesos());
      if (!m.callada) continue;
      vistas++;
      expect(s.estado.corte).toBe(1);
      expect(m.chispa).toBe(false);
      expect(m.par).toBeLessThan(0);
    }
    expect(vistas).toBeGreaterThan(100);
    const de_ = (x: ConfigMotor) => configSonido(x, calcular(x), PERILLAS_NORMALES).aspas;
    expect(de_(c)!.cuantas).toBe(9);
    expect(de_(con({ rpmCorte: 2000 }))!.nivel).toBeGreaterThan(2 * de_(c)!.nivel);
    expect(de_(de('radial'))).toBeNull();
  });
  const calcularUna = calcular(de('giratoria'));

  it('pasada de vueltas, suelta un cilindro; avisa antes, y con mejores piezas aguanta más', () => {
    const c = con({ rpmCorte: 3000, giraEntera: true, levaDuracionGrados: 300, resortes: 'aire' });
    const r = calcular(c);
    expect(r.avisos.some((a) => a.nivel === 'peligro' && a.texto.startsWith('Los cilindros salen volando'))).toBe(true);
    expect(r.rpmAguanta).toBeCloseTo(rpmSuelta(c), 6);
    expect(puntaMs(c, rpmSuelta(c))).toBeCloseTo(aguantaPuntaMs(c), 6);
    expect(calcular({ ...c, internos: 'competicion' }).rpmAguanta).toBeGreaterThan(r.rpmAguanta * 1.3);
    const m = andando(c);
    m.gas = 1;
    for (let t = 0; t < 40 && m.estado === 'encendido'; t += 0.02) m.avanzar(0.02);
    expect(m.estado).toBe('roto');
    expect(m.causa).toMatch(/^Un cilindro se soltó/);
  });

  it('«Que gire entera» se pone una vez a cualquier estrella, sin pasarse de vueltas', () => {
    const x = MODIFICACIONES.find((m) => m.id === 'gira-entera')!;
    for (const id of ['radial', 'doble-estrella']) {
      const c = normalizar({ ...de(id), ...x.hace(de(id)) });
      expect(esGiratoria(c)).toBe(true);
      expect(calcular(c).enciende).toBe(true);
      expect(calcular(c).avisos.filter((a) => a.texto.startsWith('Los cilindros salen'))).toEqual([]);
      expect(x.hace(c)).toBeNull();
      for (const id of ['turbo', 'compresor', 'volante', 'escape', 'borboteo']) expect(MODIFICACIONES.find((m) => m.id === id)!.hace(c), id).toBeNull();
    }
    expect(x.hace(de('v8-cruzado'))).toBeNull();
  });
});

describe('cambiar de motor con el motor en marcha', () => {
  it('el que entra sigue andando aunque salga la estrella giratoria, que va despacio y corta con el interruptor', () => {
    for (const f of DE_FABRICA.filter((x) => x.id !== 'giratoria')) {
      const m = new Marcha(normalizar(DE_FABRICA.find((x) => x.id === 'giratoria')!.config));
      m.encender();
      for (let i = 0; i < 2000; i++) m.avanzar(0.001);
      const r = m.configurar(normalizar(f.config));
      for (let i = 0; i < 1500; i++) m.avanzar(0.001);
      expect(m.estado, f.id).toBe('encendido');
      expect(m.rpm, f.id).toBeGreaterThan(r.rpmRalenti * 0.6);
    }
  });
});
