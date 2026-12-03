// BL-T4-ACTUADORES · D-44, banco mínimo (`?escenario=banco`): mesa y caja; la creación se ancla a la mesa por una pieza; sin ancla no arranca, con su motivo;
// el banco mide rpm, N·m y kW de cada actuador y de cada rueda motriz.
import { beforeAll, describe, expect, it } from 'vitest';
import { PUERTA_EJEMPLO } from '../../../src/contratos/ejemplos';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { MOTIVO_SIN_ANCLA_BANCO, puedeManejarse } from '../../../src/manejo/ordenes';
import { BANCO, escenarioPorId } from '../../../src/mundo/escenarios';
import { def, iniciarRapier, Mesa, suelo } from './ayudas';

const conAncla = (ancla: string | undefined): GrafoVehiculo => {
  const g = structuredClone(PUERTA_EJEMPLO);
  if (ancla === undefined) delete g.anclaBanco;
  else g.anclaBanco = ancla;
  return g;
};

describe('banco mínimo', () => {
  beforeAll(async () => {
    await iniciarRapier();
  });

  it('se elige con ?escenario=banco y trae una mesa y una caja', () => {
    expect(escenarioPorId('banco')).toBe(BANCO);
    expect(BANCO.banco).toEqual({ mesa: 'mesa' });
    expect(BANCO.geometria.map((o) => o.id)).toEqual(expect.arrayContaining(['mesa', 'caja']));
  });

  it('sin pieza de ancla no arranca y dice por qué; con ancla arranca; fuera del banco no pide ancla', () => {
    const sin = puedeManejarse(conAncla(undefined), def, BANCO);
    expect(sin.ok).toBe(false);
    if (!sin.ok) expect(sin.motivo).toBe(MOTIVO_SIN_ANCLA_BANCO);
    expect(MOTIVO_SIN_ANCLA_BANCO).toBe('Elige la pieza que se ancla a la mesa.');
    const fantasma = puedeManejarse(conAncla('zz9'), def, BANCO);
    expect(fantasma.ok).toBe(false);
    expect(puedeManejarse(conAncla('b3'), def, BANCO).ok).toBe(true);
    expect(puedeManejarse(conAncla(undefined), def, suelo()).ok).toBe(true);
    expect(puedeManejarse(conAncla(undefined), def).ok).toBe(true);
  });

  it('anclado a la mesa el vehículo no se va aunque se acelere a fondo, y las ruedas giran en el aire', () => {
    const g = conAncla('b3');
    const antes = JSON.stringify(g);
    const m = new Mesa(g, BANCO);
    m.correr(60);
    const p0 = [...m.cuerpoDe('b3').posicion];
    let potenciaMax = 0;
    let parMax = 0;
    m.correr(180, {}, 1, (r) => {
      for (const e of r.telemetria.ejesBanco!.filter((x) => /^r\d/.test(x.uid))) {
        potenciaMax = Math.max(potenciaMax, e.potenciaKW);
        parMax = Math.max(parMax, e.parNm);
      }
    });
    const p1 = m.cuerpoDe('b3').posicion;
    expect(Math.hypot(p1[0]! - p0[0]!, p1[1]! - p0[1]!, p1[2]! - p0[2]!)).toBeLessThan(0.01);
    const ejes = m.ultimo.telemetria.ejesBanco!;
    expect(ejes.length).toBeGreaterThan(0);
    const ruedas = ejes.filter((e) => /^r\d/.test(e.uid));
    expect(ruedas.length).toBeGreaterThan(0);
    for (const e of ruedas) {
      expect(Number.isFinite(e.rpm) && Number.isFinite(e.parNm) && Number.isFinite(e.potenciaKW)).toBe(true);
    }
    expect(Math.max(...ruedas.map((e) => e.rpm))).toBeGreaterThan(10);
    expect(parMax).toBeGreaterThan(1); // al arrancar, mientras acelera, la rueda motriz pone par
    expect(potenciaMax).toBeGreaterThan(0);
    expect(JSON.stringify(g)).toBe(antes);
    m.liberar();
  });

  it('mide un actuador mientras se mueve: rpm del eje (o 0 quieto), N·m (o N) y kW coherentes con par × velocidad', () => {
    const m = new Mesa(conAncla('b3'), BANCO);
    m.correr(60);
    let visto = false;
    m.correr(150, { a1: 90 }, 0, (r) => {
      const e = r.telemetria.ejesBanco!.find((x) => x.uid === 'a1');
      expect(e).toBeDefined();
      if (e && e.rpm > 5) {
        visto = true;
        // potencia = par × velocidad angular, en kW
        const omega = (e.rpm * 2 * Math.PI) / 60;
        expect(e.potenciaKW).toBeCloseTo((e.parNm * omega) / 1000, 3);
        expect(e.rpm).toBeLessThan(18); // 90 °/s = 15 rpm, con el vaivén del arranque
      }
    });
    expect(visto).toBe(true);
    const quieto = m.ultimo.telemetria.ejesBanco!.find((x) => x.uid === 'a1')!;
    expect(quieto.rpm).toBeLessThan(0.5);
    m.liberar();
  });

  it('fuera del banco la telemetría no trae ejes de banco', () => {
    const m = new Mesa(conAncla(undefined), suelo());
    m.correr(5);
    expect(m.ultimo.telemetria.ejesBanco).toBeUndefined();
    m.liberar();
  });
});
