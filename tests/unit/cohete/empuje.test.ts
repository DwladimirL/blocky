// F2 · cohete: contrato `fuerzas-de-piezas` (empuje). Pruebas numéricas con pasos fijos.
import { beforeAll, describe, expect, it } from 'vitest';
import { calcularHojaCarro } from '../../../src/stats/carro';
import { Banco, cohete, def, iniciarRapier } from './ayudas';

const suma = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const energiaWh = (c: Record<string, number>) => suma(Object.values(c));

describe('empuje del propulsor', () => {
  beforeAll(async () => {
    await iniciarRapier();
  });

  it('con energía y el mando a tope, el propulsor empuja su empuje en N a lo largo de su eje (hacia arriba), con tipo «empuje»', () => {
    const b = new Banco(cohete());
    const r = b.correr(30, { empuje: 1 });
    const e = r.estado.fuerzas.filter((f) => f.tipo === 'empuje');
    expect(e).toHaveLength(1);
    expect(e[0]!.pieza).toBe('p1');
    const [fx, fy, fz] = e[0]!.fuerza;
    expect(Math.hypot(fx, fy, fz)).toBeGreaterThan(3999);
    expect(Math.hypot(fx, fy, fz)).toBeLessThan(4001);
    expect(fy).toBeGreaterThan(3990); // el eje es +Y: la desalineación de 0,02° apenas la mueve
    expect(Math.abs(fx) + Math.abs(fz)).toBeLessThan(20); // casi vertical: el cohete apenas se ha torcido en medio segundo
    b.liberar();
  });

  it('con empuje/peso ≈ 1,5 despega y sube', () => {
    const g = cohete({ bloquesExtra: 1 });
    const hoja = calcularHojaCarro(g, def);
    expect(hoja.empujePeso.valor).toBeGreaterThan(1.45);
    expect(hoja.empujePeso.valor).toBeLessThan(1.55);
    const b = new Banco(g);
    const r = b.correr(60 * 6, { empuje: 1 });
    expect(r.telemetria.altitudM).toBeGreaterThan(20);
    expect(b.chasis.velocidadLineal[1]).toBeGreaterThan(10);
    b.liberar();
  });

  it('con empuje/peso ≈ 0,8 no despega', () => {
    // Una sola batería da 10 kW de los 20 kW que pide el propulsor: llega la mitad del empuje, que es 0,84 del peso.
    const g = cohete({ baterias: 1, bloquesExtra: 1 });
    const hoja = calcularHojaCarro(g, def);
    expect(hoja.empujePeso.valor).toBeGreaterThan(0.75);
    expect(hoja.empujePeso.valor).toBeLessThan(0.9);
    const b = new Banco(g);
    const r = b.correr(60 * 6, { empuje: 1 });
    expect(r.telemetria.altitudM).toBeLessThan(1.5);
    expect(r.telemetria.velocidadKmh).toBeLessThan(2);
    // Y el empuje que se aplica es el que repartió la red: la mitad.
    const f = r.estado.fuerzas.find((x) => x.tipo === 'empuje')!;
    expect(Math.hypot(...f.fuerza)).toBeCloseTo(2000, -1);
    b.liberar();
  });

  it('sin energía el empuje es 0: sin batería, sin cable o con la batería vacía', () => {
    // Sin batería.
    const sinBat = new Banco(cohete({ baterias: 0 }));
    const a = sinBat.correr(120, { empuje: 1 });
    expect(Math.hypot(...a.estado.fuerzas.find((x) => x.tipo === 'empuje')!.fuerza)).toBe(0);
    expect(a.telemetria.altitudM).toBeLessThan(1.5);
    sinBat.liberar();
    // Con batería pero sin cable.
    const g = cohete();
    g.cables = [];
    const sinCable = new Banco(g);
    const c = sinCable.correr(120, { empuje: 1 });
    expect(Math.hypot(...c.estado.fuerzas.find((x) => x.tipo === 'empuje')!.fuerza)).toBe(0);
    sinCable.liberar();
    // Con la batería vacía.
    const vacio = new Banco(cohete(), undefined, undefined, 0);
    const v = vacio.correr(120, { empuje: 1 });
    expect(Math.hypot(...v.estado.fuerzas.find((x) => x.tipo === 'empuje')!.fuerza)).toBe(0);
    expect(v.telemetria.altitudM).toBeLessThan(1.5);
    vacio.liberar();
  });

  it('sin el mando puesto el propulsor no empuja ni gasta energía', () => {
    const b = new Banco(cohete());
    const antes = energiaWh(b.carga);
    const r = b.correr(120, {});
    expect(Math.hypot(...r.estado.fuerzas.find((x) => x.tipo === 'empuje')!.fuerza)).toBe(0);
    expect(energiaWh(b.carga)).toBeCloseTo(antes, 9);
    b.liberar();
  });

  it('la batería se vacía en Wh al ritmo del consumo: 20 kW son 5,56 Wh por segundo, y a media potencia, la mitad', () => {
    const b = new Banco(cohete());
    const antes = energiaWh(b.carga);
    b.correr(60, { empuje: 1 });
    const gastado = antes - energiaWh(b.carga);
    expect(gastado).toBeCloseTo(20000 / 3600, 2);
    const b2 = new Banco(cohete());
    b2.correr(60, { empuje: 0.5 });
    expect(antes - energiaWh(b2.carga)).toBeCloseTo(10000 / 3600, 2);
    b.liberar();
    b2.liberar();
  });

  it('al agotarse la batería el empuje cae a 0 en ese paso y el cohete deja de acelerar', () => {
    // 1 % de la carga (10 Wh) con 20 kW: dura 1,8 s.
    const b = new Banco(cohete(), undefined, undefined, 0.01);
    let ultimoConEmpuje = -1;
    for (let i = 0; i < 300; i++) {
      const r = b.correr(1, { empuje: 1 });
      if (Math.hypot(...r.estado.fuerzas.find((x) => x.tipo === 'empuje')!.fuerza) > 0) ultimoConEmpuje = i;
    }
    expect(ultimoConEmpuje).toBeGreaterThan(100); // casi 2 s a 60 pasos por segundo
    expect(ultimoConEmpuje).toBeLessThan(120);
    expect(energiaWh(b.carga)).toBe(0);
    expect(Math.hypot(...b.ultimo.estado.fuerzas.find((x) => x.tipo === 'empuje')!.fuerza)).toBe(0);
    b.liberar();
  });

  it('el empuje del propulsor es el que reparte la red cuando el consumo supera lo que dan las baterías', () => {
    const b = new Banco(cohete({ baterias: 1 }));
    const r = b.correr(10, { empuje: 1 });
    expect(Math.hypot(...r.estado.fuerzas.find((x) => x.tipo === 'empuje')!.fuerza)).toBeCloseTo(2000, -1);
    b.liberar();
  });
});
