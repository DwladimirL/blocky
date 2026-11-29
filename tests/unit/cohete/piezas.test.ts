// F2 · cohete: las tres piezas nuevas del catálogo (propulsor, cono, aleta) cumplen el criterio para crecer de § Simulación.
import { describe, expect, it } from 'vitest';
import { CATALOGO_BASE } from '../../../src/catalogo';
import { erroresDePieza, MAX_STATS_POR_PIEZA, validarCatalogo } from '../../../src/contratos/catalogo';
import { esParametrica } from '../../../src/catalogo/parametricas/forma';
import { masaKg } from '../../../src/vehiculo/geometria';
import { def } from './ayudas';

const NUEVAS = ['propulsor', 'cono', 'aleta'];

describe('piezas del cohete', () => {
  it('el catálogo con las piezas nuevas sigue siendo válido', () => {
    expect(validarCatalogo(CATALOGO_BASE).ok).toBe(true);
    for (const id of NUEVAS) expect(def(id), id).toBeDefined();
  });

  it.each(NUEVAS)('«%s» declara masa, puntos de unión, nombre, descripción y como mucho 3 stats con unidad', (id) => {
    const d = def(id)!;
    expect(erroresDePieza(d)).toEqual([]);
    expect(d.nombre.length).toBeGreaterThan(2);
    expect(d.descripcion.length).toBeGreaterThan(20);
    expect(d.puntosUnion.length).toBeGreaterThan(0);
    expect(d.stats.length).toBeGreaterThan(0);
    expect(d.stats.length).toBeLessThanOrEqual(MAX_STATS_POR_PIEZA);
    for (const s of d.stats) expect(s.unidad.trim(), `${id}.${s.clave}`).not.toBe('');
    const m = masaKg(d, { uid: 'x', tipo: id, posicion: [0, 0, 0], rotacion: [0, 0, 0], enGrilla: true });
    expect(m).toBeGreaterThan(0);
  });

  it('el propulsor: empuje en N, consumo en W y masa fija; el eje de empuje es su +Y', () => {
    const d = def('propulsor')!;
    expect(d.categoria).toBe('propulsor');
    expect(d.accion).toBe('empujar');
    expect(d.stats.find((s) => s.clave === 'empuje')).toMatchObject({ unidad: 'N' });
    expect(d.energia.consumoW).toBeGreaterThan(0);
    expect(d.masa).toMatchObject({ modo: 'fija' });
    expect(d.puntosUnion.some((p) => p.id === 'y+' && p.normal[1] === 1)).toBe(true);
  });

  it('el cono es una pieza de estructura paramétrica con ahusado (la herramienta Forma lo ajusta)', () => {
    const d = def('cono')!;
    expect(d.categoria).toBe('estructura');
    expect(esParametrica(d)).toBe(true);
    expect(d.masa).toMatchObject({ modo: 'parametrica', rangos: { ahusado: [0, 0.9] } });
  });

  it('un cono ahusado pesa menos que uno sin ahusar (masa = volumen × densidad)', () => {
    const d = def('cono')!;
    const con = masaKg(d, { uid: 'c', tipo: 'cono', posicion: [0, 0, 0], rotacion: [0, 0, 0], enGrilla: true, parametros: { escala: [1, 1, 1], ahusado: 0.9, densidadKgM3: 150 } });
    const sin = masaKg(d, { uid: 'c', tipo: 'cono', posicion: [0, 0, 0], rotacion: [0, 0, 0], enGrilla: true, parametros: { escala: [1, 1, 1], ahusado: 0, densidadKgM3: 150 } });
    expect(sin).toBeCloseTo(0.125 * 150, 3);
    expect(con).toBeLessThan(sin);
  });

  it('la aleta es una placa fina (la cara fina decide hacia dónde empuja el aire) y no cuenta como ala', () => {
    const d = def('aleta')!;
    expect(d.categoria).not.toBe('ala');
    expect(d.collider.tipo).toBe('caja');
    if (d.collider.tipo === 'caja') expect(Math.min(...d.collider.medidas)).toBeLessThan(0.1);
  });
});
