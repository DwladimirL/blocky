// BL-T4-TALLER (e): «Anclar al banco» escribe `anclaBanco` por ModeloVehiculo, con deshacer, y no queda un ancla de una pieza que ya no está.
import { describe, expect, it } from 'vitest';
import { ModeloVehiculo } from '../../../src/vehiculo/modelo';
import { puerta } from './ayudas';

const sinAncla = () => {
  const g = puerta();
  delete g.anclaBanco;
  return g;
};

describe('anclaBanco por ModeloVehiculo', () => {
  it('fijarAnclaBanco ancla una pieza, se deshace y se rehace', () => {
    const m = new ModeloVehiculo(sinAncla());
    expect(m.grafo.anclaBanco).toBeUndefined();
    expect(m.fijarAnclaBanco('b3')).toBe(true);
    expect(m.grafo.anclaBanco).toBe('b3');
    m.deshacer();
    expect(m.grafo.anclaBanco).toBeUndefined();
    m.rehacer();
    expect(m.grafo.anclaBanco).toBe('b3');
  });

  it('anclar la misma pieza, o una que no existe, no deja paso de deshacer; null la suelta', () => {
    const m = new ModeloVehiculo(puerta());
    expect(m.fijarAnclaBanco('b3')).toBe(false);
    expect(m.fijarAnclaBanco('no-existe')).toBe(false);
    expect(m.fijarAnclaBanco(null)).toBe(true);
    expect(m.grafo.anclaBanco).toBeUndefined();
    expect(m.fijarAnclaBanco(null)).toBe(false);
  });

  it('quitar la pieza anclada deja el banco sin ancla (y deshacer la trae de vuelta)', () => {
    const m = new ModeloVehiculo(puerta());
    m.quitar('b3');
    expect(m.grafo.anclaBanco).toBeUndefined();
    m.deshacer();
    expect(m.grafo.anclaBanco).toBe('b3');
  });

  it('cargar un plano sin ancla (reemplazar o aplicarCambio) no deja el ancla del anterior', () => {
    const m = new ModeloVehiculo(puerta());
    m.reemplazar(sinAncla());
    expect(m.grafo.anclaBanco).toBeUndefined();
    const otro = new ModeloVehiculo(puerta());
    otro.aplicarCambio(sinAncla());
    expect(otro.grafo.anclaBanco).toBeUndefined();
  });
});
