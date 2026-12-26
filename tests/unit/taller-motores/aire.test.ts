// Taller de motores (F21): las formas de meter aire. Tres compresores con su curva, el turbo con compresor y el anti-lag.
import { describe, expect, it } from 'vitest';
import { calcular, compresorBar, compresorPuesto, parNm, presionBar, turboBar } from '../../../src/taller-motores/calculo';
import { Marcha } from '../../../src/taller-motores/marcha';
import { DE_FABRICA, motorBase, normalizar, type ConfigMotor, type TipoCompresor } from '../../../src/taller-motores/modelo';
import { MODIFICACIONES } from '../../../src/taller-motores/modificaciones';
import { Sensacion } from '../../../src/taller-motores/sensacion';
import { configSonido } from '../../../src/taller-motores/a-sonido';
import { PERILLAS_NORMALES } from '../../../src/taller-motores/caracter';
import { EN_SILENCIO, Sintetizador } from '../../../src/taller-motores/sintesis';

const con = (x: Partial<ConfigMotor>) => normalizar({ ...motorBase(), ...x });
const TIPOS: readonly TipoCompresor[] = ['lobulos', 'tornillo', 'centrifugo'];
const compresor = (compresorTipo: TipoCompresor, x: Partial<ConfigMotor> = {}) => con({ aspiracion: 'compresor', compresorTipo, presionBar: 0.8, combustible: 'carrera', compresion: 9, internos: 'forjados', ...x });

describe('compresores', () => {
  it('el de lóbulos empuja desde abajo, el centrífugo casi solo arriba, y los tres llegan a su presión', () => {
    const a = TIPOS.map((t) => compresorBar(compresor(t), 1500));
    expect(a[0]).toBeGreaterThan(a[1]!);
    expect(a[1]).toBeGreaterThan(a[2]! * 4);
    for (const t of TIPOS) expect(compresorBar(compresor(t), 7200), t).toBeCloseTo(0.8, 5);
  });
  it('abajo gana par el de lóbulos; arriba da más potencia el centrífugo, que calienta menos y pesa menos al motor', () => {
    expect(parNm(compresor('lobulos'), 2000)).toBeGreaterThan(parNm(compresor('centrifugo'), 2000) * 1.3);
    const kW = TIPOS.map((t) => calcular(compresor(t)).potenciaKW);
    expect(kW[2]).toBeGreaterThan(kW[1]!);
    expect(kW[1]).toBeGreaterThan(kW[0]!);
  });
  it('un motor guardado antes de que hubiera tipos conserva el suyo', () => {
    const { compresorTipo: _, antilag: __, ...viejo } = DE_FABRICA.find((f) => f.id === 'v8-compresor')!.config;
    expect(normalizar(viejo).compresorTipo).toBe('tornillo');
    expect(normalizar(viejo).antilag).toBe(false);
  });
});

describe('turbo con compresor', () => {
  const base = { disposicion: 'linea', cilindros: 4, ciguenal: 'normal', diametroMm: 86, carreraMm: 86, compresion: 8.5, combustible: 'carrera', internos: 'forjados', presionBar: 1.5, turboTamano: 60, rpmCorte: 7600 } as const;
  const turbo = con({ ...base, aspiracion: 'turbo' });
  const doble = con({ ...base, aspiracion: 'doble', compresorTipo: 'lobulos' });
  it('sopla desde abajo como el compresor y arriba llega tan alto como el turbo', () => {
    expect(presionBar(doble, 1500)).toBeGreaterThan(0.6);
    expect(presionBar(turbo, 1500)).toBeLessThan(0.3);
    expect(presionBar(doble, 7000)).toBeCloseTo(presionBar(turbo, 7000), 1);
  });
  it('el compresor hace despertar antes al turbo, y se suelta cuando ya no hace falta', () => {
    expect(turboBar(doble, 3000)).toBeGreaterThan(turboBar(turbo, 3000));
    const puesto = (rpm: number) => compresorPuesto(compresorBar(doble, rpm), turboBar(doble, rpm));
    expect(puesto(1500)).toBe(1);
    expect(puesto(6500)).toBe(0);
  });
  it('al pisar a fondo tiene presión mucho antes que con el turbo solo', () => {
    const tarda = (c: ConfigMotor) => {
      const m = new Marcha(c);
      m.encender();
      for (let i = 0; i < 60; i++) m.avanzar(0.05);
      m.fijar(3000);
      let t = 0;
      while (m.bar < 0.5 && t < 5) {
        m.avanzar(0.01);
        t += 0.01;
      }
      return t;
    };
    expect(tarda(doble)).toBeLessThan(tarda(turbo) * 0.6);
  });
  it('las modificaciones los juntan en vez de cambiar uno por otro', () => {
    const hace = (id: string, c: ConfigMotor) => normalizar({ ...c, ...MODIFICACIONES.find((m) => m.id === id)!.hace(c) });
    expect(hace('compresor', turbo).aspiracion).toBe('doble');
    expect(hace('turbo', compresor('tornillo')).aspiracion).toBe('doble');
    expect(MODIFICACIONES.find((m) => m.id === 'compresor')!.hace(doble)).toBeNull();
  });
});

describe('anti-lag', () => {
  const rally = (antilag: boolean) => normalizar({ ...DE_FABRICA.find((f) => f.id === 'l4-turbo')!.config, antilag });
  /** A fondo en tercera y suelta. */
  function suelta(c: ConfigMotor, s: number) {
    const m = new Marcha(c);
    const sensa = new Sensacion();
    m.encender();
    for (let i = 0; i < 60; i++) m.avanzar(0.05);
    m.pedirMarcha(1);
    m.gas = 1;
    for (let i = 0; i < 60 && !(m.marcha === 3 && m.rpm > 6500); i++) m.avanzar(0.1);
    m.gas = 0;
    const antes = m.bar;
    let soplos = 0;
    let petardos = 0;
    for (let t = 0; t < s; t += 0.02) {
      m.avanzar(0.02);
      const x = m.sacarSucesos();
      soplos += x.filter((k) => k === 'soplo').length;
      petardos += sensa.avanzar(0.02, m, c, m.resultado, x).filter((g) => g.tipo === 'petardo').length;
    }
    return { m, antes, soplos, petardos };
  }
  it('al soltar el gas el turbo sigue soplando, y sin él se cae', () => {
    const a = suelta(rally(true), 1);
    const b = suelta(rally(false), 1);
    expect(a.antes).toBeGreaterThan(1);
    expect(a.m.bar).toBeGreaterThan(0.6 * a.antes);
    expect(b.m.bar).toBeLessThan(0.1);
  });
  it('truena en vez de soplar por la válvula', () => {
    const a = suelta(rally(true), 1.5);
    const b = suelta(rally(false), 1.5);
    expect(a.soplos).toBe(0);
    expect(b.soplos).toBeGreaterThan(0);
    expect(a.petardos).toBeGreaterThan(b.petardos * 1.5);
  });
  it('sostenido demasiado tiempo, funde la turbina; por ratos, no', () => {
    const m = new Marcha(rally(true));
    m.encender();
    for (let i = 0; i < 60; i++) m.avanzar(0.05);
    const ciclo = (arriba: number, abajo: number, veces: number) => {
      for (let v = 0; v < veces && m.estado !== 'roto'; v++) {
        m.gas = 1;
        for (let t = 0; t < arriba; t += 0.02) m.avanzar(0.02);
        m.gas = 0;
        for (let t = 0; t < abajo; t += 0.02) m.avanzar(0.02);
      }
    };
    ciclo(1.5, 1, 20);
    expect(m.estado).toBe('encendido');
    // Bajando una cuesta: el motor sigue alto y el gas, suelto.
    for (let t = 0; t < 30 && m.estado !== 'roto'; t += 0.02) {
      m.rpm = 6000;
      m.avanzar(0.02);
    }
    expect(m.estado).toBe('roto');
    expect(m.causa).toContain('turbina');
  });
  it('un diésel o un motor sin turbo no lo llevan', () => {
    expect(con({ antilag: true }).antilag).toBe(false);
    expect(con({ antilag: true, aspiracion: 'turbo', combustible: 'diesel', compresion: 17 }).antilag).toBe(false);
  });
});

describe('salida lanzada', () => {
  const sale = (salidaLanzada: boolean) => {
    const c = normalizar({ ...DE_FABRICA.find((f) => f.id === 'l4-turbo')!.config, salidaLanzada });
    const m = new Marcha(c);
    m.encender();
    for (let i = 0; i < 60; i++) m.avanzar(0.05);
    m.salidaAFondo();
    return m;
  };
  it('espera frenado, alto de vueltas y con el turbo cargado, y el reloj no corre', () => {
    const m = sale(true);
    for (let i = 0; i < 80; i++) m.avanzar(0.02);
    expect(m.sostiene).toBeGreaterThan(0);
    expect(Math.abs(m.rpm / m.rpmSalida - 1)).toBeLessThan(0.05);
    expect(m.bar).toBeGreaterThan(1);
    expect(m.velMs).toBeLessThan(0.1);
    expect(m.prueba!.t).toBe(0);
  });
  it('llega antes a 100 y el motor no se cae al soltar', () => {
    const a100 = (m: Marcha) => {
      let minimo = Infinity;
      for (let t = 0; t < 20 && m.prueba!.a100 === null; t += 0.02) {
        m.avanzar(0.02);
        if (m.sostiene === 0) minimo = Math.min(minimo, m.rpm);
      }
      return { s: m.prueba!.a100!, minimo };
    };
    const con = a100(sale(true));
    expect(con.s).toBeLessThan(a100(sale(false)).s - 0.5);
    expect(con.minimo).toBeGreaterThan(2000);
  });
});

describe('se oye cada uno', () => {
  const fs = 48000;
  /** Potencia de una nota en el sonido de un motor sostenido. */
  function nota(c: ConfigMotor, rpm: number, hz: number): number {
    const s = new Sintetizador(fs);
    s.configurar(configSonido(c, calcular(c), PERILLAS_NORMALES));
    const izq = new Float32Array(128);
    const der = new Float32Array(128);
    let grados = 0;
    let re = 0;
    let im = 0;
    for (let i = 0; i < 700; i++) {
      grados += (rpm * 6 * 128) / fs;
      s.fijar({ ...EN_SILENCIO, rpm, grados, gas: 1, carga: 1, encendido: true, soplo: 1, compresor: 1 });
      s.procesar(izq, der);
      if (i < 200) continue;
      for (let k = 0; k < 128; k++) {
        const w = (2 * Math.PI * hz * (i * 128 + k)) / fs;
        re += (izq[k]! + der[k]!) * Math.cos(w);
        im += (izq[k]! + der[k]!) * Math.sin(w);
      }
    }
    return Math.hypot(re, im);
  }
  it('la nota de cada compresor sigue a las vueltas y no está en los otros', () => {
    const hz = (porVuelta: number) => (6000 / 60) * porVuelta;
    for (const [t, v] of [['lobulos', 6.4], ['tornillo', 9.2], ['centrifugo', 31]] as const) {
      const otros = TIPOS.filter((x) => x !== t).map((x) => nota(compresor(x), 6000, hz(v)));
      expect(nota(compresor(t), 6000, hz(v)), t).toBeGreaterThan(3 * Math.max(...otros));
    }
  });
});
