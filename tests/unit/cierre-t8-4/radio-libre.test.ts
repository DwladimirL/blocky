// Cierre de la tanda 4 de F8: el radio de la curva libre se mide con una cuerda de 2 m (`MEDIA_CUERDA_RADIO_M`), no en un punto. Puntos exactos sobre un arco de
// 4 m medían 2,2 m (la Catmull-Rom con tangente de punta hacia el segundo punto se cierra de más en sus puntas) y el trazo dibujado no guiaba.
import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../../../src/contratos/comunes';
import { medidasDeTramo, prepararVia, RADIO_MIN_M, validarVia, type TramoVia } from '../../../src/contratos/rieles';

/** n puntos sobre un arco de radio R cada `pasoGrados`, girando a la izquierda (+X), con un recto de `rectoM` antes (0: sin recto). */
function arco(R: number, pasoGrados: number, n: number, rectoM = 0): Vec3[] {
  const pts: Vec3[] = rectoM > 0 ? [[0, 0, 0]] : [];
  for (let i = 0; i < n; i++) {
    const a = (i * pasoGrados * Math.PI) / 180;
    pts.push([R - R * Math.cos(a), 0, rectoM + R * Math.sin(a)]);
  }
  return pts;
}
const libre = (id: string, puntos: Vec3[]): TramoVia => ({ id, forma: { tipo: 'libre', puntos }, posicion: [0, 0, 0], rumboGrados: 0 });

describe('radio de la curva libre (cierre tanda 4 de F8)', () => {
  it('un arco de 4 m dibujado cada 15° mide más de RADIO_MIN_M y guía (antes 2,2 m y no guiaba)', () => {
    const t = libre('a', arco(4, 15, 7));
    const { radioMinM } = medidasDeTramo(t);
    expect(radioMinM).toBeGreaterThan(RADIO_MIN_M);
    expect(radioMinM).toBeLessThanOrEqual(4.05);
    const via = { id: 'v', nombre: 'v', tramos: [t] };
    expect(validarVia(via).filter((f) => f.tipo === 'curva-cerrada')).toEqual([]);
    expect(prepararVia(via).guian.has('a')).toBe(true);
  });

  it('también después de un recto de salida (la forma en que el editor une un trazo a un tramo fijo)', () => {
    expect(medidasDeTramo(libre('b', arco(4, 15, 7, 1))).radioMinM).toBeGreaterThan(RADIO_MIN_M);
  });

  it('un arco de 6 m mide al menos 4,5 m y nunca más que su radio', () => {
    const r = medidasDeTramo(libre('c', arco(6, 15, 7))).radioMinM;
    expect(r).toBeGreaterThan(4.5);
    expect(r).toBeLessThanOrEqual(6.05);
  });

  it('una curva de verdad cerrada sigue fallando con su cifra: radio 1,1 m mide ≈ 1,1 m', () => {
    const t = libre('d', arco(1.1, 30, 5));
    const r = medidasDeTramo(t).radioMinM;
    expect(r).toBeGreaterThan(0.9);
    expect(r).toBeLessThan(1.2);
    const f = validarVia({ id: 'v', nombre: 'v', tramos: [t] }).find((x) => x.tipo === 'curva-cerrada');
    expect(f?.cifra?.valor).toBeCloseTo(r, 6);
  });

  it('un quiebre lateral de 1 m en 2 m no guía', () => {
    const t = libre('e', [
      [0, 0, 0],
      [0, 0, 2],
      [1, 0, 3],
      [0, 0, 4],
      [0, 0, 6],
    ]);
    expect(medidasDeTramo(t).radioMinM).toBeLessThan(1);
  });

  it('un trazo recto mide Infinity', () => {
    expect(medidasDeTramo(libre('f', [[0, 0, 0], [0, 0, 3], [0, 0, 6]])).radioMinM).toBe(Infinity);
  });
});
