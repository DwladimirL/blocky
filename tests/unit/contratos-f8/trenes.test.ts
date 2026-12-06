// BL-T8-CONTRATOS: rueda de tren en el catálogo, el tren de 3 cuerpos con rótula (4a) y el convoy de creaciones aparte con enganches (4b).
import { describe, expect, it } from 'vitest';
import { cargarCatalogo } from '../../../src/catalogo';
import type { DefinicionPieza } from '../../../src/contratos/catalogo';
import { erroresDePieza } from '../../../src/contratos/catalogo';
import type { ConvoyEnVia } from '../../../src/contratos/rieles';
import { ANCHO_VIA_M, avanzarEnVia, erroresConvoy, prepararVia, proyectarEnVia, TOLERANCIA_ANCHO_M } from '../../../src/contratos/rieles';
import { aTexto, leerGrafo } from '../../../src/vehiculo/serializacion';
import {
  CONVOY_EJEMPLO,
  ESCENARIO_CONVOY_EJEMPLO,
  LOCOMOTORA_EJEMPLO,
  OVALO_EJEMPLO,
  PLANOS_CONVOY_EJEMPLO,
  RUEDA_TREN_EJEMPLO,
  TREN_ROTULA_EJEMPLO,
  VAGON_EJEMPLO,
} from '../../../src/contratos/ejemplos';

describe('rueda de tren en el catálogo', () => {
  it('la rueda de tren de ejemplo es una pieza válida', () => {
    expect(erroresDePieza(RUEDA_TREN_EJEMPLO)).toEqual([]);
  });

  it('una rueda de tren sin pestaña, con pestaña de 0,2 m, o una rueda común con pestaña, no son válidas', () => {
    const { ruedaTren: _, ...sin } = RUEDA_TREN_EJEMPLO;
    expect(erroresDePieza(sin as DefinicionPieza)).toContain('una rueda de tren necesita su `ruedaTren` (alto de la pestaña)');
    expect(erroresDePieza({ ...RUEDA_TREN_EJEMPLO, ruedaTren: { alturaPestanaM: 0.2 } })).toHaveLength(1);
    expect(erroresDePieza({ ...RUEDA_TREN_EJEMPLO, categoria: 'rueda' })).toContain('solo una pieza de categoría `rueda-tren` lleva `ruedaTren`');
  });

  it('el catálogo del juego sigue válido y ninguna pieza de antes es rueda de tren', () => {
    const cat = cargarCatalogo();
    expect(cat.obtener('rueda')?.ruedaTren).toBeUndefined();
  });
});

const ruedasDe = (g: typeof TREN_ROTULA_EJEMPLO) => g.piezas.filter((p) => p.tipo === 'rueda-tren');

describe('tren de 3 cuerpos con rótula (4a)', () => {
  it('tiene 12 ruedas de tren, ninguna rueda común, y dos rótulas entre cuerpos', () => {
    expect(ruedasDe(TREN_ROTULA_EJEMPLO)).toHaveLength(12);
    expect(TREN_ROTULA_EJEMPLO.piezas.some((p) => p.tipo === 'rueda')).toBe(false);
    expect(TREN_ROTULA_EJEMPLO.uniones.filter((u) => u.tipo === 'rotula')).toHaveLength(2);
  });

  it('las ruedas de cada eje van a un ancho de vía (planos medios a ±ANCHO_VIA_M / 2)', () => {
    for (const r of ruedasDe(TREN_ROTULA_EJEMPLO)) expect(Math.abs(Math.abs(r.posicion[0]) - ANCHO_VIA_M / 2)).toBeLessThanOrEqual(TOLERANCIA_ANCHO_M);
  });

  it('cada unión cita piezas que existen y los uid no se repiten', () => {
    const uids = TREN_ROTULA_EJEMPLO.piezas.map((p) => p.uid);
    expect(new Set(uids).size).toBe(uids.length);
    for (const u of TREN_ROTULA_EJEMPLO.uniones) for (const e of [u.a, u.b]) expect(uids).toContain(e.pieza);
  });

  it('hace ida y vuelta como cualquier plano (con la rueda de tren en el catálogo)', () => {
    const existe = (t: string) => t === 'rueda-tren' || cargarCatalogo().obtener(t) !== undefined;
    for (const g of [TREN_ROTULA_EJEMPLO, LOCOMOTORA_EJEMPLO, VAGON_EJEMPLO]) {
      const r = leerGrafo(aTexto(g), existe);
      expect(r.ok).toBe(true);
      if (!r.ok) continue;
      expect(r.grafo).toEqual(g);
      expect(r.faltantes).toEqual([]);
    }
  });
});

describe('convoy de creaciones aparte con enganches (4b)', () => {
  const prep = prepararVia(OVALO_EJEMPLO);
  const planoExiste = (id: string) => PLANOS_CONVOY_EJEMPLO.some((p) => p.id === id);

  it('el convoy de ejemplo pasa su validador y va en el escenario con su vía', () => {
    expect(erroresConvoy(prep, CONVOY_EJEMPLO, planoExiste)).toEqual([]);
    expect(ESCENARIO_CONVOY_EJEMPLO.via).toBe(OVALO_EJEMPLO);
    expect(ESCENARIO_CONVOY_EJEMPLO.convoy).toBe(CONVOY_EJEMPLO);
  });

  it('las creaciones quedan en fila a 1,8 m sobre la vía, pasando de un tramo a otro', () => {
    const [loco, v1, v2] = CONVOY_EJEMPLO.creaciones;
    const a1 = avanzarEnVia(prep, loco!.inicio, -1.8).posicion;
    expect(a1.tramo).toBe(v1!.inicio.tramo);
    expect(a1.distanciaM).toBeCloseTo(v1!.inicio.distanciaM, 6);
    const a2 = avanzarEnVia(prep, v1!.inicio, -1.8).posicion;
    expect(a2.distanciaM).toBeCloseTo(v2!.inicio.distanciaM, 6);
  });

  it('una creación puesta sobre la vía por su posición en el mundo se encuentra con proyectarEnVia', () => {
    const p = proyectarEnVia(prep, [0, 0.5, 5])!;
    expect(p.posicion.tramo).toBe('b');
    expect(p.posicion.distanciaM).toBeCloseTo(1, 6);
  });

  it('marca con su motivo cada convoy mal armado', () => {
    const mal = (c: Partial<ConvoyEnVia>) => erroresConvoy(prep, { ...CONVOY_EJEMPLO, ...c }, planoExiste);
    const g = CONVOY_EJEMPLO.enganches[0]!;
    expect(mal({ creaciones: [] })).toContain('el convoy no tiene creaciones');
    expect(mal({ enganches: [{ ...g, b: { creacion: 'locomotora', lado: 'delante' } }] })).toContain('el enganche «g1» une «locomotora» consigo misma');
    expect(mal({ enganches: [g, { ...g, id: 'g3' }] })).toContain('el lado atras de «locomotora» ya tiene enganche');
    expect(mal({ enganches: [{ ...g, fuerzaMaxN: 10 }] })).toContain('la fuerza máxima de «g1» no va de 1000 a 500000 N');
    expect(mal({ creaciones: [{ id: 'x', plano: 'no-esta', inicio: { tramo: 'z', distanciaM: 0, sentido: 1 } }], enganches: [] })).toEqual([
      'el plano «no-esta» de «x» no existe',
      '«x» empieza en «z», que no está en la vía o no guía',
    ]);
    expect(mal({ creaciones: [{ id: 'x', plano: null, inicio: { tramo: 'b', distanciaM: 9, sentido: 1 } }], enganches: [] })).toEqual(['«x» empieza fuera de «b» (de 0 a 2 m)']);
  });

  it('los planos del convoy son planos como cualquiera: no llevan nada de la vía', () => {
    for (const p of PLANOS_CONVOY_EJEMPLO) expect(Object.keys(p.vehiculo.grafo).sort()).toEqual(['cables', 'controles', 'nombre', 'piezas', 'uniones']);
  });
});
