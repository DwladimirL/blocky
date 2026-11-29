// F2 · cohete: el escenario «plataforma-lanzamiento» y las condiciones por altitud (D-15).
import { beforeAll, describe, expect, it } from 'vitest';
import { condicionesEn, escenarioPorId, ESCENARIOS, ESCENARIOS_DE_VUELO, FRANJAS_ESTANDAR, PLATAFORMA_LANZAMIENTO } from '../../../src/mundo/escenarios';
import { Banco, cohete, escenarioEnAltura, iniciarRapier } from './ayudas';

describe('plataforma de lanzamiento', () => {
  beforeAll(async () => {
    await iniciarRapier();
  });

  it('se elige con ?escenario=plataforma-lanzamiento y la lista del carro no cambia', () => {
    expect(escenarioPorId(new URLSearchParams('?escenario=plataforma-lanzamiento').get('escenario'))).toBe(PLATAFORMA_LANZAMIENTO);
    expect(ESCENARIOS_DE_VUELO.map((e) => e.id)).toEqual(['plataforma-lanzamiento']);
    expect(ESCENARIOS.map((e) => e.id)).toEqual(['suelo-con-rampa', 'lomas-y-tramo']);
    expect(escenarioPorId('no-existe').id).toBe(ESCENARIOS[0]!.id);
  });

  it('tiene una base plana, sin rampas, y límites que dejan subir (radio amplio, sin techo)', () => {
    const e = PLATAFORMA_LANZAMIENTO;
    expect(e.geometria.some((x) => x.tipo === 'rampa')).toBe(false);
    for (const x of e.geometria) expect(x.rotacion).toEqual([0, 0, 0]);
    const base = e.geometria.find((x) => x.id === 'base')!;
    expect(base.posicion[1] + base.medidas[1] / 2).toBeCloseTo(0, 6); // la cara de arriba está a y = 0
    expect(e.limites.radioM).toBeGreaterThanOrEqual(100000);
    expect(Object.keys(e.limites).sort()).toEqual(['alturaMinM', 'radioM']); // sin techo
    expect(e.franjasAltitud).toBe(FRANJAS_ESTANDAR);
  });

  it('a 30 km la gravedad y el aire son los de la franja, y a 0 m los del suelo', () => {
    const c30 = condicionesEn(PLATAFORMA_LANZAMIENTO, 30000);
    expect(c30.gravedadMs2).toBeCloseTo(6.0, 9);
    expect(c30.densidadAireKgM3).toBeCloseTo(0.02, 9);
    const c0 = condicionesEn(PLATAFORMA_LANZAMIENTO, 0);
    expect(c0.gravedadMs2).toBeCloseTo(9.81, 9);
    expect(c0.densidadAireKgM3).toBeCloseTo(1.225, 9);
    // Entre franjas se interpola sin saltos.
    const medio = condicionesEn(PLATAFORMA_LANZAMIENTO, 20000);
    expect(medio.gravedadMs2).toBeLessThan(8.5);
    expect(medio.gravedadMs2).toBeGreaterThan(6.0);
  });

  it('el cohete queda quieto sobre la base, apoyado, sin avisos de reaparición', () => {
    const b = new Banco(cohete());
    const r = b.correr(180, {});
    expect(b.avisos.filter((a) => a !== 'paso-lento')).toEqual([]);
    expect(r.telemetria.velocidadKmh).toBeLessThan(1);
    expect(r.telemetria.inclinacionGrados).toBeLessThan(1);
    expect(r.telemetria.altitudM).toBeGreaterThan(0.5);
    expect(r.telemetria.altitudM).toBeLessThan(1.5);
    b.liberar();
  });

  it('a 30 km un cuerpo cae con la gravedad de esa franja (6,0 m/s²), no con la del suelo', () => {
    const b = new Banco(cohete({ baterias: 0, aletas: 0, controles: [] }), escenarioEnAltura(30000));
    b.correr(60, {});
    const v1 = b.chasis.velocidadLineal[1]!;
    b.correr(60, {});
    const v2 = b.chasis.velocidadLineal[1]!;
    const g = -(v2 - v1) / 1; // 60 pasos = 1 s
    expect(g).toBeGreaterThan(5.9);
    expect(g).toBeLessThan(6.1);
    b.liberar();
  });

  it('el vehículo no reaparece por altura al cruzar los 60 km', () => {
    // Aparece a 59,5 km con empuje: cruza los 60 km y sigue (no hay techo).
    const b = new Banco(cohete({ aletas: 0 }), escenarioEnAltura(59500));
    b.correr(60 * 40, { empuje: 1 });
    expect(b.ultimo.telemetria.altitudM).toBeGreaterThan(60000);
    expect(b.avisos.filter((a) => a !== 'paso-lento')).toEqual([]);
    b.liberar();
  });
});
