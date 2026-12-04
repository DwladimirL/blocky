// BL-T4-CONTRATOS: contrato `fisica` (actuadores, ejes del banco, avisos nuevos) y `mundo` (mesa y banco), D-39 y D-44.
import { describe, expect, it } from 'vitest';
import type { AvisoFisica, EstadoActuador, Telemetria } from '../../../src/contratos/fisica';
import { bancoBienFormado } from '../../../src/contratos/mundo';
import type { TipoElementoMundo } from '../../../src/contratos/mundo';
import { BANCO_EJEMPLO, ESCENARIO_EJEMPLO, TELEMETRIA_ACTUADORES_EJEMPLO, TELEMETRIA_BANCO_EJEMPLO, TELEMETRIA_EJEMPLO } from '../../../src/contratos/ejemplos';

describe('contrato fisica (F4)', () => {
  it('Telemetria.actuadores trae el estado de cada actuador con su unidad', () => {
    const a: EstadoActuador = TELEMETRIA_ACTUADORES_EJEMPLO.actuadores![0]!;
    expect(Object.keys(a).sort()).toEqual(['esfuerzo', 'esfuerzoMax', 'llego', 'objetivo', 'posicion', 'uid', 'unidad', 'velocidad']);
    expect(a.unidad).toBe('grados');
    expect(a.esfuerzo).toBeLessThanOrEqual(a.esfuerzoMax);
    expect(a.llego).toBe(a.posicion === a.objetivo);
  });

  it('Telemetria.ejesBanco mide rpm, par y potencia, y la potencia cuadra con par × giro', () => {
    const e = TELEMETRIA_BANCO_EJEMPLO.ejesBanco![0]!;
    expect(e.potenciaKW).toBeCloseTo((e.parNm * e.rpm * 2 * Math.PI) / 60 / 1000, 9);
  });

  it('una telemetría de antes, sin los campos nuevos, sigue siendo válida', () => {
    const t: Telemetria = TELEMETRIA_EJEMPLO;
    expect(t.actuadores).toBeUndefined();
    expect(t.ejesBanco).toBeUndefined();
  });

  it('AvisoFisica suma los tres avisos del actuador', () => {
    const nuevos: AvisoFisica[] = ['actuador-sin-fuerza', 'objetivo-recortado', 'actuador-sin-energia'];
    const deAntes: AvisoFisica[] = ['reaparicion-explosion', 'reaparicion-borde', 'paso-lento', 'motor-ahogado', 'rueda-patina'];
    expect(new Set([...nuevos, ...deAntes]).size).toBe(8);
  });
});

describe('contrato mundo (F4)', () => {
  it('el banco apunta a un elemento de tipo mesa', () => {
    const tipo: TipoElementoMundo = 'mesa';
    const mesa = BANCO_EJEMPLO.geometria.find((g) => g.id === BANCO_EJEMPLO.banco!.mesa)!;
    expect(mesa.tipo).toBe(tipo);
    expect(bancoBienFormado(BANCO_EJEMPLO)).toBe(true);
  });

  it('un escenario sin banco es válido, y un banco sin su mesa no', () => {
    expect(ESCENARIO_EJEMPLO.banco).toBeUndefined();
    expect(bancoBienFormado(ESCENARIO_EJEMPLO)).toBe(true);
    expect(bancoBienFormado({ ...BANCO_EJEMPLO, banco: { mesa: 'suelo' } })).toBe(false);
    expect(bancoBienFormado({ ...BANCO_EJEMPLO, banco: { mesa: 'no-existe' } })).toBe(false);
  });
});
