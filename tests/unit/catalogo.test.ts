import { describe, expect, it } from 'vitest';
import { cargarCatalogo, CATALOGO_BASE } from '../../src/catalogo';
import type { CatalogoPiezas, DefinicionPieza } from '../../src/contratos/catalogo';
import { validarCatalogo } from '../../src/contratos/catalogo';
import { CATALOGO_EJEMPLO } from '../../src/contratos/ejemplos';

const base = CATALOGO_EJEMPLO.piezas[0]!;
const con = (cambio: Partial<DefinicionPieza>): CatalogoPiezas => ({ version: 1, piezas: [{ ...structuredClone(base), ...cambio }] });

describe('DefinicionPieza y CatalogoPiezas (catalogo-piezas)', () => {
  it('acepta el catálogo del juego y el de ejemplo', () => {
    expect(validarCatalogo(CATALOGO_BASE).ok).toBe(true);
    expect(validarCatalogo(CATALOGO_EJEMPLO).ok).toBe(true);
    expect(cargarCatalogo().obtener('rueda')?.categoria).toBe('rueda');
  });

  it('rechaza una pieza con más de 3 stats, con su id', () => {
    const r = validarCatalogo(con({ stats: [1, 2, 3, 4].map((i) => ({ clave: `s${i}`, nombre: `S${i}`, valor: i, unidad: 'kg' })) }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errores[0]).toMatchObject({ piezaId: 'bloque', motivo: expect.stringContaining('máximo es 3') });
  });

  it('rechaza una pieza sin puntos de unión', () => {
    const r = validarCatalogo(con({ puntosUnion: [] }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errores[0]!.motivo).toContain('puntos de unión');
  });

  it('rechaza un stat sin unidad', () => {
    const r = validarCatalogo(con({ stats: [{ clave: 'densidad', nombre: 'Densidad', valor: 200, unidad: ' ' }] }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errores[0]!.motivo).toContain('no tiene unidad');
  });

  it('no entra a medias: una pieza mala bloquea el catálogo entero', () => {
    const malo: CatalogoPiezas = { version: 1, piezas: [...structuredClone(CATALOGO_EJEMPLO.piezas), { ...structuredClone(base), id: 'malo', puntosUnion: [] }] };
    expect(() => cargarCatalogo(malo)).toThrow(/malo: no tiene puntos de unión/);
  });
});
