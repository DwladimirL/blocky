// BL-T23-ARREGLOS · H5: una caja con agujeros se vacía, con la pared que quepa. Antes, cinco agujeros en fila dejaban la pared en 4 mm (lo que hay entre ellos) o la operación se negaba.
import { describe, expect, it } from 'vitest';
import { empezarVaciar, piezaVaciada, VACIA_PRIMERO } from '../../../src/editor/malla/vaciar';
import { choqueDePasos } from '../../../src/catalogo/malla/pasos';
import { espesorMaximo, vaciar } from '../../../src/catalogo/malla/operaciones/vaciar';
import { TOPE_TRIANGULOS_MALLA } from '../../../src/catalogo/malla/nucleo/topes';
import type { MallaPieza } from '../../../src/contratos/malla';
import { triangulosDeMalla, validarMalla, volumenMallaMm3 } from '../../../src/contratos/malla';
import type { PasoPieza } from '../../../src/contratos/pasos';
import type { PiezaColocada } from '../../../src/contratos/vehiculo';
import { BLOQUE, caraHacia, rasgo, refCaras, rehecha } from '../pasos/comun';

const FRENTE = caraHacia(BLOQUE, [0, 0, 1]);
const fila = (pasoMm: number, extra: { atravesar?: true } = {}): PasoPieza[] => [
  { id: 'p1', tipo: 'dibujo', rasgo: rasgo(FRENTE, 'p1', { tipo: 'circulo', radioMm: 15 }, 20, [-2 * pasoMm, 90], extra) },
  { id: 'p2', tipo: 'repetir', que: 'p1', patron: { clase: 'fila', direccion: [1, 0, 0], pasoMm, cantidad: 5 } },
];
const arriba = (m: MallaPieza) => m.caras.find((c) => c.v.every((v) => m.vertices.find((x) => x.id === v)!.p[1] === 250))!.id;
/** Lo que se quita al hacer la caja lisa con esa pared, en mm³. */
const cavidad = (t: number) => (500 - 2 * t) ** 2 * (500 - t);

describe('H5 · vaciar una caja que ya tiene agujeros', () => {
  it('cinco ciegos de Ø 30 en fila, muy juntos: la pared llega a mucho más que lo que hay entre ellos', () => {
    const m = rehecha(fila(40)).malla;
    // Entre el último agujero y la cara de al lado hay 155 mm: caben dos paredes de 75 con algo de hueco en medio.
    expect(espesorMaximo(m, [arriba(m)])).toBe(75);
    const r = vaciar(m, { abiertas: [arriba(m)], espesorMm: 50 });
    if (!r.ok) throw new Error(r.motivo);
    expect(validarMalla(r.malla, { topeTriangulos: TOPE_TRIANGULOS_MALLA }).ok).toBe(true);
    expect(triangulosDeMalla(r.malla)).toBeLessThanOrEqual(TOPE_TRIANGULOS_MALLA);
    // Queda la pared que rodea a los agujeros: se quita algo menos que en la caja lisa.
    const quitado = volumenMallaMm3(m) - volumenMallaMm3(r.malla);
    expect(quitado).toBeLessThan(cavidad(50));
    expect(quitado).toBeGreaterThan(cavidad(50) * 0.85);
  });

  it('de lado a lado: cada agujero queda como un tubo dentro del hueco', () => {
    const m = rehecha(fila(80, { atravesar: true })).malla;
    const r = vaciar(m, { abiertas: [arriba(m)], espesorMm: 25 });
    expect(r.ok && validarMalla(r.malla, { topeTriangulos: TOPE_TRIANGULOS_MALLA }).ok).toBe(true);
  });

  it('se abre con la pared de siempre, y el choque guarda el hueco nombrando lo que no cuenta', () => {
    const { malla, lista } = rehecha(fila(40)) as { malla: MallaPieza; lista?: PasoPieza[] };
    const p = { uid: 'b', tipo: 'bloque', posicion: [0, 0, 0], rotacion: [0, 0, 0], malla } as unknown as PiezaColocada;
    const e = empezarVaciar(p, undefined);
    if (!e.ok) throw new Error(e.motivo);
    expect(e.estado.espesorMm).toBe(50);
    expect(piezaVaciada(p, undefined, e.estado).ok).toBe(true);
    const c = choqueDePasos(BLOQUE, [...(lista ?? fila(40)), { id: 'p3', tipo: 'vaciar', abiertas: refCaras([], [0, 1, 0], 250), espesorMm: 50 }])!;
    expect(c.convexos.length).toBeGreaterThan(1);
    expect(c.convexos.length).toBeLessThanOrEqual(12);
    expect(c.sinContar).toEqual(['p1']);
    // Ninguno tapa el centro.
    expect(c.convexos.some((x) => [0, 1, 2].every((k) => Math.min(...x.map((q) => q[k]!)) < 0 && Math.max(...x.map((q) => q[k]!)) > 0))).toBe(false);
  });

  it('cinco grandes de lado a lado, casi pegados: se vacía, y con todos los gruesos que dice que caben', () => {
    const l = fila(90, { atravesar: true });
    (l[0] as { rasgo: { forma: unknown } }).rasgo.forma = { tipo: 'circulo', radioMm: 40 };
    const m = rehecha(l).malla;
    const max = espesorMaximo(m, [arriba(m)])!;
    expect(max).toBeGreaterThanOrEqual(10);
    for (const t of [5, 9, max]) expect(vaciar(m, { abiertas: [arriba(m)], espesorMm: t }).ok).toBe(true);
    const c = choqueDePasos(BLOQUE, [...l, { id: 'p3', tipo: 'vaciar', abiertas: refCaras([], [0, 1, 0], 250), espesorMm: 12 }])!;
    expect(c.convexos.length).toBeGreaterThan(1);
    expect(c.sinContar).toEqual(['p1']);
  });

  it('si no se puede, dice en qué orden sí', () => expect(VACIA_PRIMERO).toMatch(/^Vacía primero y haz los agujeros después/));
});
