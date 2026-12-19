// F11 · BL-T11-MALLA: la entrada pura del editor que usarán las operaciones: pasa a malla una vez con aviso, valida, quita convexos viejos y nunca cambia la
// pieza de entrada; deshacer el paso a malla la devuelve como estaba.
import { describe, expect, it } from 'vitest';
import { AVISO_PASO_A_MALLA, MOTIVOS_A_MALLA } from '../../../src/catalogo/malla';
import { BLOQUE_MALLA_EJEMPLO } from '../../../src/contratos/ejemplos/malla';
import type { MallaPieza } from '../../../src/contratos/malla';
import { moldearPieza, sinConvexos, sinMalla } from '../../../src/editor/malla';
import { BLOQUE, CATALOGO, pieza } from './comun';

/** Una operación de prueba: sube 100 mm los vértices de arriba (un extruido de la cara de arriba). */
const subirTecho = (m: MallaPieza) => ({ ok: true as const, malla: { ...m, vertices: m.vertices.map((v) => (v.p[1] > 0 ? { ...v, p: [v.p[0], v.p[1] + 100, v.p[2]] as typeof v.p } : v)) }, avisos: ['subió'] });

describe('moldear una pieza', () => {
  it('la primera operación la pasa a malla con el aviso; la segunda ya no avisa', () => {
    const p = pieza();
    const antes = structuredClone(p);
    const r1 = moldearPieza(p, BLOQUE, subirTecho);
    expect(p).toEqual(antes);
    expect(r1.ok).toBe(true);
    if (!r1.ok) return;
    expect(r1.pasoAMalla).toBe(true);
    expect(r1.avisos).toEqual([AVISO_PASO_A_MALLA, 'subió']);
    expect(Math.max(...r1.pieza.malla!.vertices.map((v) => v.p[1]))).toBe(350);
    const r2 = moldearPieza(r1.pieza, BLOQUE, subirTecho);
    expect(r2.ok && [r2.pasoAMalla, r2.avisos]).toEqual([false, ['subió']]);
  });
  it('sin operación solo la pasa a malla', () => {
    const r = moldearPieza(pieza(), BLOQUE);
    expect(r.ok && r.pieza.malla).toEqual(BLOQUE_MALLA_EJEMPLO);
  });
  it('un resultado inválido se rechaza con motivo y código; la pieza queda igual', () => {
    const p = pieza({ malla: BLOQUE_MALLA_EJEMPLO });
    const antes = structuredClone(p);
    const r = moldearPieza(p, BLOQUE, (m) => ({ ok: true, malla: { ...m, caras: m.caras.slice(1) } }));
    expect(r.ok).toBe(false);
    expect(!r.ok && [r.problema, r.codigo]).toEqual(['abierta', 'malla-abierta']);
    expect(p).toEqual(antes);
  });
  it('el motivo de la operación pasa tal cual', () => {
    expect(moldearPieza(pieza(), BLOQUE, () => ({ ok: false, motivo: 'no', codigo: 'atravesaria' }))).toEqual({ ok: false, motivo: 'no', codigo: 'atravesaria' });
  });
  it('una pieza que funciona no se moldea', () => {
    const rueda = CATALOGO.datos.piezas.find((d) => d.categoria === 'rueda')!;
    expect(moldearPieza(pieza({ tipo: rueda.id }), rueda, subirTecho)).toEqual({ ok: false, motivo: MOTIVOS_A_MALLA.funciona });
  });
  it('la forma cambió: los convexos viejos se quitan (se calculan al soltar)', () => {
    const vieja = { ...BLOQUE_MALLA_EJEMPLO, convexos: [BLOQUE_MALLA_EJEMPLO.vertices.map((v) => v.p)], choqueAproximado: true as const };
    const r = moldearPieza(pieza({ malla: vieja }), BLOQUE, subirTecho);
    expect(r.ok && [r.pieza.malla!.convexos, r.pieza.malla!.choqueAproximado]).toEqual([undefined, undefined]);
    expect(sinConvexos(vieja)).toEqual(BLOQUE_MALLA_EJEMPLO);
  });
  it('el tope de triángulos vale también para el resultado', () => {
    const r = moldearPieza(pieza(), BLOQUE, subirTecho, { topeTriangulos: 10 });
    expect(!r.ok && r.codigo).toBe('no-cabe');
  });
  it('deshacer el paso a malla devuelve la pieza de antes', () => {
    const p = pieza({ esculpido: { puntos: [], huecos: [] } });
    const r = moldearPieza(pieza(), BLOQUE, subirTecho);
    expect(r.ok && sinMalla(r.pieza)).toEqual(pieza());
    expect(sinMalla(p)).toEqual(p);
  });
});
