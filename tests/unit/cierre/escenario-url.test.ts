// Cierre T1: el escenario se elige con `?escenario=<id>` en la dirección (src/main.ts, con esta misma expresión).
import { describe, expect, it } from 'vitest';
import { escenarioPorId, ESCENARIOS } from '../../../src/mundo/escenarios';

const elegir = (busqueda: string) => escenarioPorId(new URLSearchParams(busqueda).get('escenario'));

describe('escenario por la dirección', () => {
  it('con el id de las lomas elige el terreno de lomas', () => {
    expect(elegir('?escenario=lomas-y-tramo').id).toBe('lomas-y-tramo');
  });

  it('sin parámetro o con un id desconocido cae en el escenario de F0', () => {
    expect(elegir('').id).toBe(ESCENARIOS[0]!.id);
    expect(elegir('?escenario=no-existe').id).toBe(ESCENARIOS[0]!.id);
  });
});
