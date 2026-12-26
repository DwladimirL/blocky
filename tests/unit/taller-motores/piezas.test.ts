// Taller de motores (F21): piezas locas (24 cilindros, óxido nitroso, 250 mm) y modificaciones de un toque.
import { describe, expect, it } from 'vitest';
import { HP_POR_KW, calcular } from '../../../src/taller-motores/calculo';
import { encendidos, intervalos } from '../../../src/taller-motores/encendido';
import { Marcha } from '../../../src/taller-motores/marcha';
import { MODIFICACIONES, efecto, motorAlAzar } from '../../../src/taller-motores/modificaciones';
import { DE_FABRICA, cilindrosPosibles, motorBase, normalizar, type ConfigMotor } from '../../../src/taller-motores/modelo';
import { desbalance } from '../../../src/taller-motores/vibracion';

const de = (id: string) => DE_FABRICA.find((m) => m.id === id)!.config;

describe('muchos cilindros', () => {
  it('todos los tamaños que se ofrecen encienden parejo, y cada cilindro una vez', () => {
    for (const [disposicion, anguloV] of [['linea', 90], ['v', 0], ['boxer', 90], ['radial', 90]] as const)
      for (const n of cilindrosPosibles(disposicion)) {
        const e = encendidos({ disposicion, cilindros: n, anguloV: anguloV || 720 / n, ciguenal: 'normal', munonesPartidos: true, ciclo: 'cuatro' });
        expect(new Set(e.map((x) => x.numero)).size, `${disposicion} ${n}`).toBe(n);
        for (const i of intervalos(e)) expect(i, `${disposicion} ${n}`).toBeCloseTo(720 / n, 6);
      }
  });
  it('el V24 y las dos estrellas quedan equilibrados', () => {
    const v = desbalance(encendidos(de('v24')));
    for (const x of [v.unoAtras, v.dosAdelante, v.dosAtras]) expect(Math.hypot(...x)).toBeLessThan(1e-9);
    expect(v.parUno).toBeLessThan(1e-9);
    // En cada estrella, todos los pistones comparten muñón: el primer orden lo quita el contrapeso.
    expect(Math.hypot(...desbalance(encendidos(de('doble-estrella'))).unoAtras)).toBeLessThan(1e-9);
  });
});

describe('óxido nitroso', () => {
  const correr = (c: ConfigMotor, nitroso: boolean) => {
    const m = new Marcha(c);
    m.encender();
    m.avanzar(0.1);
    for (let i = 0; i < 20; i++) m.avanzar(0.1);
    m.salidaAFondo();
    m.nitroso = nitroso;
    for (let i = 0; i < 80; i++) m.avanzar(0.1);
    return m;
  };
  const c = normalizar({ ...motorBase(), nitrosoHp: 200, internos: 'forjados', combustible: 'carrera' });
  it('apretado empuja más y gasta la botella; suelto, el motor es el de siempre', () => {
    const con = correr(c, true);
    const sin = correr(c, false);
    expect(con.velMs).toBeGreaterThan(sin.velMs * 1.05);
    expect(con.botella).toBeLessThan(0.9);
    expect(sin.botella).toBe(1);
  });
  it('sin botella puesta no hace nada, y un golpe enorme rompe piezas de serie', () => {
    expect(correr(motorBase(), true).velMs).toBeCloseTo(correr(motorBase(), false).velMs, 6);
    expect(correr(normalizar({ ...motorBase(), nitrosoHp: 1500 }), true).estado).toBe('roto');
  });
});

describe('modificaciones de un toque', () => {
  it('cada una cambia algo dentro de los topes en el V8, o dice que ya no se puede', () => {
    for (const m of MODIFICACIONES) {
      const cambio = m.hace(motorBase());
      // Solo una estrella gira entera; sin dos cigüeñales no hay qué poner a la par; sin turbo no hay presión que subir ni turbina que mantener despierta.
      if (['gira-entera', 'a-la-par', 'presion', 'antilag'].includes(m.id)) expect(cambio).toBeNull();
      else expect(normalizar({ ...motorBase(), ...cambio }), m.id).not.toEqual(motorBase());
    }
  });
  it('repetidas hasta el final, siguen dando un motor válido', () => {
    let c = motorBase();
    for (let k = 0; k < 40; k++) for (const m of MODIFICACIONES) c = normalizar({ ...c, ...m.hace(c) });
    expect(c.cilindros).toBe(24);
    expect(normalizar(c)).toEqual(c);
    expect(Number.isFinite(calcular(c).potenciaKW)).toBe(true);
  });
  it('dice los caballos que de verdad gana', () => {
    const m = MODIFICACIONES.find((x) => x.id === 'pistones')!;
    const c = motorBase();
    const gana = (calcular(normalizar({ ...c, ...m.hace(c) })).potenciaKW - calcular(c).potenciaKW) * HP_POR_KW;
    expect(efecto(c, m)!.hp).toBeCloseTo(gana, 6);
    expect(gana).toBeGreaterThan(5);
  });
  it('«Sorpréndeme» siempre da un motor que enciende', () => {
    let s = 1;
    const azar = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 60; i++) {
      const c = motorAlAzar(azar);
      expect(normalizar(c)).toEqual(c);
      expect(calcular(c).enciende).toBe(true);
    }
  });
});
