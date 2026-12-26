// Taller de motores (F21): el calor del escape, el humo y los petardos, sin pantalla.
import { describe, expect, it } from 'vitest';
import { AMBIENTE_C, CalorEscape, ENCIENDE_C, type EntradaCalor } from '../../../src/taller-motores/calor';
import { humoDe, type EntradaHumo } from '../../../src/taller-motores/emisiones';
import { Marcha } from '../../../src/taller-motores/marcha';
import { DE_FABRICA } from '../../../src/taller-motores/modelo';
import { Sensacion } from '../../../src/taller-motores/sensacion';

const FONDO: EntradaCalor = { encendido: true, giro: 0.95, carga: 1, corte: 0, petardeo: 0, nitroso: 0, diesel: false, mezcla: 0.88 };
const RALENTI: EntradaCalor = { ...FONDO, giro: 0.1, carga: 0.1 };
const APAGADO: EntradaCalor = { ...FONDO, encendido: false, giro: 0, carga: 0 };
const corre = (c: CalorEscape, e: EntradaCalor, s: number) => {
  for (let i = 0; i < s * 60; i++) c.avanzar(1 / 60, e);
};
const nuevo = () => {
  const c = new CalorEscape();
  c.configurar([0, 0, 0, 0, 1, 1, 1, 1], 2);
  return c;
};

describe('calor del escape', () => {
  it('a fondo, los tubos pasan al rojo y la punta se queda mucho más fría', () => {
    const c = nuevo();
    corre(c, FONDO, 40);
    expect(c.peorC).toBeGreaterThan(ENCIENDE_C + 100);
    expect(c.peorC).toBeLessThan(950);
    expect(c.puntaC()).toBeLessThan(c.peorC - 200);
    expect(c.puntaC()).toBeGreaterThan(150);
  });
  it('con pocos cuadros por segundo calienta igual de rápido', () => {
    const [a, b] = [nuevo(), nuevo()];
    corre(a, FONDO, 9);
    for (let i = 0; i < 90; i++) b.avanzar(0.1, FONDO);
    expect(Math.abs(a.peorC - b.peorC)).toBeLessThan(15);
  });
  it('el calor avanza: primero la culata, después la punta, y cada pedazo más frío que el anterior', () => {
    const c = nuevo();
    corre(c, FONDO, 1.5);
    expect(c.tubos[0]!.t[0]!).toBeGreaterThan(c.puntaC() + 80);
    corre(c, FONDO, 20);
    const todo = [...c.tubos[0]!.t, ...c.colas[0]!.t];
    for (let i = 1; i < todo.length; i++) expect(todo[i]!, `pedazo ${i}`).toBeLessThanOrEqual(todo[i - 1]! + 25);
  });
  it('en ralentí no llega al rojo; apagado se enfría y el color del óxido se queda', () => {
    const c = nuevo();
    corre(c, RALENTI, 60);
    expect(c.peorC).toBeLessThan(ENCIENDE_C - 100);
    corre(c, FONDO, 30);
    const alto = c.tubos[0]!.max[0]!;
    corre(c, APAGADO, 200);
    expect(c.peorC).toBeLessThan(AMBIENTE_C + 40);
    expect(c.tubos[0]!.max[0]!).toBe(alto);
  });
  it('aguanta cuadros largos sin dispararse', () => {
    const c = nuevo();
    for (let i = 0; i < 2000; i++) c.avanzar(0.1, { ...FONDO, nitroso: 1, petardeo: 1.4, corte: 1 });
    expect(c.peorC).toBeLessThan(1300);
    expect(Number.isFinite(c.puntaC())).toBe(true);
  });
});

describe('humo', () => {
  const v8 = DE_FABRICA[0]!.config;
  const diesel = DE_FABRICA.find((m) => m.id === 'diesel')!.config;
  const e: EntradaHumo = { encendido: true, giro: 0.8, carga: 1, gas: 1, bar: 0, barPide: 0, dano: 0, puntaC: 300 };
  it('frío echa vapor; caliente y sano, casi nada', () => {
    expect(humoDe(v8, 100, { ...e, giro: 0.1, carga: 0.1, gas: 0, puntaC: 30 }).vapor).toBeGreaterThan(0.2);
    const h = humoDe(v8, 100, e);
    expect(h.vapor + h.hollin + h.aceite).toBeLessThan(0.05);
  });
  it('un diésel echa hollín cuando el turbo aún no carga, y mucho menos cuando ya cargó', () => {
    const tarde = humoDe(diesel, 90, { ...e, bar: 0.1, barPide: 2 }).hollin;
    const cargado = humoDe(diesel, 90, { ...e, bar: 2, barPide: 2 }).hollin;
    expect(tarde).toBeGreaterThan(0.5);
    expect(cargado).toBeLessThan(tarde * 0.4);
  });
  it('gastar más y mezcla más rica humean más; un motor castigado quema aceite', () => {
    const rico = { ...v8, mezcla: 0.72 };
    expect(humoDe(rico, 300, e).hollin).toBeGreaterThan(humoDe(rico, 40, e).hollin);
    expect(humoDe(rico, 100, e).hollin).toBeGreaterThan(humoDe(v8, 100, e).hollin * 3);
    expect(humoDe(v8, 100, { ...e, dano: 0.8 }).aceite).toBeGreaterThan(0.5);
  });
});

describe('petardos al soltar el gas', () => {
  const cuenta = (llamas: boolean, id = 'v8-cruzado') => {
    const c = { ...DE_FABRICA.find((m) => m.id === id)!.config, llamas };
    const m = new Marcha(c);
    const s = new Sensacion();
    m.encender();
    const caen: number[] = [];
    const dt = 1 / 60;
    for (let i = 0; i < 60 * 24; i++) {
      const t = i * dt;
      m.gas = t > 2 && t < 20 ? 1 : 0;
      m.avanzar(dt);
      for (const g of s.avanzar(dt, m, c, m.resultado, m.sacarSucesos())) {
        if (g.tipo !== 'petardo' || t < 20) continue;
        expect(g.en).toBeGreaterThanOrEqual(0);
        expect(g.en!).toBeLessThanOrEqual(dt + 1e-9);
        caen.push(t + g.en!);
      }
    }
    return caen;
  };
  it('con el modo llamas revienta más, no van a compás y el diésel no petardea', () => {
    const sin = cuenta(false);
    const con = cuenta(true);
    expect(sin.length).toBeGreaterThan(2);
    expect(con.length).toBeGreaterThan(sin.length);
    const huecos = con.slice(1).map((x, i) => x - con[i]!);
    const media = huecos.reduce((a, b) => a + b, 0) / huecos.length;
    const desvio = Math.sqrt(huecos.reduce((a, b) => a + (b - media) ** 2, 0) / huecos.length);
    expect(desvio / media).toBeGreaterThan(0.5);
    expect(cuenta(true, 'diesel')).toHaveLength(0);
  });
});
