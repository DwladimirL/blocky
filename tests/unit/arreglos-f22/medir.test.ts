// BL-T22-ARREGLOS, H2 de F23: un agujero redondo dibujado mide su diámetro y su eje a la décima; si solo se conoce por sus lados, dice «aproximado». H17: el nombre de lo que se midió.
import { describe, expect, it } from 'vitest';
import type { PasoPieza } from '../../../src/contratos/pasos';
import { huellaDeMalla } from '../../../src/contratos/rasgos';
import type { PiezaColocada } from '../../../src/contratos/vehiculo';
import { rehacerPasos } from '../../../src/catalogo/malla/pasos/index';
import { cifrasDeMedida, medir } from '../../../src/medir/medir';
import { referenciasDe } from '../../../src/relaciones/referencia';
import { BLOQUE, caraHacia } from '../rasgos-f16/comun';
import { def, grafo, pieza } from './ayudas';
import { ref } from '../relaciones/ayudas';

const cara = caraHacia(BLOQUE, [0, 0, 1]);
const agujero = (radioMm: number, centroMm: [number, number]) =>
  ({ id: 'a', tipo: 'dibujo', rasgo: { id: 'a', plano: cara.plano, caras: cara.caras, forma: { tipo: 'circulo', radioMm }, centroMm, giroGrados: 0, hondoMm: 20, atravesar: true } }) as unknown as PasoPieza;
const CINCO = { id: 'r', tipo: 'repetir', que: 'a', patron: { clase: 'circulo', centroMm: [0, 0, 0], eje: [0, 0, 1], cantidad: 5 } } as unknown as PasoPieza;
function con(lista: PasoPieza[], conPasos = true): PiezaColocada {
  const r = rehacerPasos(BLOQUE, lista);
  if (!r.ok) throw new Error('no se pudo hacer');
  return pieza('a', 'bloque', [0, 0, 0], { malla: r.malla, ...(conPasos ? { pasos: { base: BLOQUE, lista, huella: huellaDeMalla(r.malla) } } : {}) } as Partial<PiezaColocada>);
}
const ejes = (p: PiezaColocada) => referenciasDe(grafo([p]), def, 'a', 'eje').map((r) => ({ d: r.radioM! * 2000, x: r.punto.x * 1000, y: r.punto.y * 1000, aprox: r.aproximada }));

describe('agujero redondo dibujado', () => {
  for (const [d, c] of [[50, [110, 0]], [50, [110.4, 7.3]], [200, [0, 0]], [8, [33, 21]]] as [number, [number, number]][])
    it(`Ø ${d} en ${c.join(', ')}`, () => {
      const l = ejes(con([agujero(d / 2, c)]));
      expect(l).toHaveLength(1);
      expect(Math.abs(l[0]!.d - d)).toBeLessThan(0.1);
      expect(Math.hypot(l[0]!.x - c[0], l[0]!.y - c[1])).toBeLessThan(0.1);
      expect(l[0]!.aprox).toBeUndefined();
    });
  it('los cinco del aro, uno por uno', () => {
    const l = ejes(con([agujero(25, [110, 0]), CINCO]));
    expect(l).toHaveLength(5);
    for (const e of l) {
      expect(Math.abs(e.d - 50)).toBeLessThan(0.1);
      expect(Math.abs(Math.hypot(e.x, e.y) - 110)).toBeLessThan(0.1);
    }
  });
  it('sin sus pasos (una malla cualquiera) dice que es aproximado, también al medir', () => {
    const p = con([agujero(25, [110.4, 7.3])], false);
    expect(ejes(p)[0]).toMatchObject({ aprox: true });
    const g = grafo([p, pieza('b', 'eje-chico', [0, 1, 0])]);
    const [a, b] = ['a', 'b'].map((u) => referenciasDe(g, def, u, 'eje')[0]!);
    expect(medir(a!, b!).aproximada).toBe(true);
    expect(medir(b!, b!).aproximada).toBeUndefined();
  });
});

it('H17 · «Del borde a la cara»', () => {
  const g = grafo([pieza('a', 'bloque', [0, 0.25, 0]), pieza('b', 'bloque', [0, 1.25, 0])]);
  const m = medir(ref(g, 'b', 'arista', [1, 0, 0]), ref(g, 'a', 'cara', [0, 1, 0]));
  expect(cifrasDeMedida(m)[0]!.nombre).toBe('Del borde a la cara');
});
