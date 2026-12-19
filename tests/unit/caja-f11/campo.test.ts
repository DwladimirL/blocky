// F11 · BL-T11-CAJA: el campo de la caja de control (FFD de Bernstein, D-99) y su aplicación pura sobre las piezas y las uniones.
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import {
  MOTIVO_CAJA_SE_CRUZA,
  bernstein,
  cajaPlegada,
  campoDeCaja,
  deformarConCaja,
  deformarConCajaTope,
  matrizGiro,
  unionesConCaja,
  type PiezaEnCajaPose,
} from '../../../src/catalogo/malla/deformar/caja';
import type { Vec3 } from '../../../src/contratos/comunes';
import { BLOQUE_MALLA_EJEMPLO } from '../../../src/contratos/ejemplos/malla';
import { cajaControlInicial, indicePuntoCaja, validarMalla, volumenMallaMm3, type CajaControl } from '../../../src/contratos/malla';
import type { Union } from '../../../src/contratos/vehiculo';
import { cuaternionDe } from '../../../src/vehiculo/geometria';
import { mallaCajaSubdividida } from './comun';

const cajaBloque = (n = 3): CajaControl => cajaControlInicial([-0.25, 0, -0.25], [0.25, 0.5, 0.25], [n, n, n]);
const bloque = (extra: Partial<PiezaEnCajaPose> = {}): PiezaEnCajaPose => ({ uid: 'a', malla: BLOQUE_MALLA_EJEMPLO, posicion: [0, 0.25, 0], rotacion: [0, 0, 0], funciona: false, ...extra });

/** Mueve el punto (i, j, k) de la caja `delta` m. */
function mover(c: CajaControl, ijk: [number, number, number], delta: Vec3): CajaControl {
  const idx = indicePuntoCaja(...ijk, c.puntosPorEje);
  return { ...c, puntos: c.puntos.map((p, i) => (i === idx ? ([p[0] + delta[0], p[1] + delta[1], p[2] + delta[2]] as Vec3) : p)) };
}

describe('Bernstein', () => {
  it('los pesos de cada grado suman 1 en todo t', () => {
    for (let n = 1; n <= 4; n++)
      for (const t of [0, 0.13, 0.5, 0.97, 1]) {
        let s = 0;
        for (let i = 0; i <= n; i++) s += bernstein(n, i, t);
        expect(s).toBeCloseTo(1, 12);
      }
  });
  it('con la caja sin tocar el campo es la identidad (2 a 5 puntos, dentro y fuera)', () => {
    for (let n = 2; n <= 5; n++) {
      const c = campoDeCaja(cajaControlInicial([-1, 0, 2], [3, 1, 4], [n, n, n]));
      expect(c.movida).toBe(false);
      for (const p of [[0, 0.5, 3], [-5, 9, 0], [3, 1, 4]] as Vec3[]) expect(c.desplazar([...p] as Vec3)).toEqual(p);
    }
  });
  it('precisión lineal: con todos los puntos estirados al doble en Y, el campo dentro es ese estiramiento exacto', () => {
    const c0 = cajaControlInicial([0, 0, 0], [1, 1, 1], [4, 3, 5]);
    const c = campoDeCaja({ ...c0, puntos: c0.puntos.map((p) => [p[0], p[1] * 2, p[2]] as Vec3) });
    const q = c.desplazar([0.3, 0.7, 0.2]);
    expect(q[0]).toBeCloseTo(0.3, 12);
    expect(q[1]).toBeCloseTo(1.4, 12);
    expect(q[2]).toBeCloseTo(0.2, 12);
  });
  it('fuera de la caja, lo de afuera sigue al borde sin estirarse (desplazamiento del punto más cercano del borde)', () => {
    const c = campoDeCaja(mover(cajaBloque(2), [1, 1, 1], [0, 0.1, 0]));
    const borde = c.desplazar([0.25, 0.5, 0.25]);
    const fuera = c.desplazar([0.75, 0.9, 0.25]);
    expect(borde[1]! - 0.5).toBeCloseTo(0.1, 12);
    expect(fuera[1]! - 0.9).toBeCloseTo(0.1, 12);
  });
});

describe('pose de la pieza', () => {
  it('matrizGiro es el mismo giro que cuaternionDe (Euler XYZ en grados)', () => {
    for (const r of [[0, 0, 0], [15, 30, 45], [-90, 120, 7], [33, -170, 260]] as Vec3[]) {
      const R = matrizGiro(r);
      const v = new Vector3(0.3, -1.2, 2.5).applyQuaternion(cuaternionDe(r));
      const m = [R[0]! * 0.3 + R[1]! * -1.2 + R[2]! * 2.5, R[3]! * 0.3 + R[4]! * -1.2 + R[5]! * 2.5, R[6]! * 0.3 + R[7]! * -1.2 + R[8]! * 2.5];
      expect(m[0]).toBeCloseTo(v.x, 12);
      expect(m[1]).toBeCloseTo(v.y, 12);
      expect(m[2]).toBeCloseTo(v.z, 12);
    }
  });
});

describe('deformar con la caja', () => {
  it('subir el punto del centro de arriba 250 mm: vértices al mm, malla válida, mismos ids de vértice, más volumen', () => {
    const r = deformarConCaja(mover(cajaBloque(), [1, 2, 1], [0, 0.25, 0]), [bloque({ malla: mallaCajaSubdividida([4, 4, 4], 125) })]);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const m = r.piezas[0]!.malla!;
    expect(m.vertices.every((v) => v.p.every(Number.isInteger))).toBe(true);
    const base = mallaCajaSubdividida([4, 4, 4], 125);
    expect(m.vertices.map((v) => v.id)).toEqual(base.vertices.map((v) => v.id));
    // Las caras que siguen planas quedan iguales; las torcidas se parten en triángulos (el primero conserva el id). Los triángulos no cambian.
    const ids = new Set(m.caras.map((c) => c.id));
    expect(base.caras.every((c) => ids.has(c.id))).toBe(true);
    expect(m.caras.filter((c) => c.v.length === 3).length).toBeGreaterThan(0);
    expect(m.caras.reduce((s, c) => s + c.v.length - 2, 0)).toBe(base.caras.reduce((s, c) => s + c.v.length - 2, 0));
    const v = validarMalla(m);
    expect(v.ok).toBe(true);
    expect(volumenMallaMm3(m)).toBeGreaterThan(volumenMallaMm3(base));
    // El centro de la pieza sigue al mismo campo.
    expect(r.piezas[0]!.posicion).toEqual(campoDeCaja(mover(cajaBloque(), [1, 2, 1], [0, 0.25, 0])).desplazar([0, 0.25, 0]).map((x) => Math.round(x * 1000) / 1000));
  });
  it('un Bloque recién pasado a malla (6 caras) con un punto de arriba +250 mm (tarea I): se aplica, válido, con caras partidas', () => {
    const r = deformarConCaja(mover(cajaBloque(), [2, 2, 2], [0, 0.25, 0]), [bloque()]);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(validarMalla(r.piezas[0]!.malla!).ok).toBe(true);
    expect(r.piezas[0]!.malla!.caras.length).toBeGreaterThan(6);
    // La esquina de arriba (la del punto movido) llega 250 mm más arriba en el mundo: de 0,5 m a 0,75 m.
    expect(Math.max(...r.piezas[0]!.malla!.vertices.map((v) => v.p[1])) / 1000 + r.piezas[0]!.posicion[1]).toBeCloseTo(0.75, 3);
  });
  it('rueda, motor, actuador o batería (funciona) siguen al campo por su centro sin deformarse', () => {
    const c = mover(cajaBloque(2), [1, 1, 1], [0.1, 0.1, 0.1]).puntos.map((p) => [p[0] + 0, p[1], p[2]] as Vec3);
    const caja: CajaControl = { ...cajaBloque(2), puntos: c };
    const rueda: PiezaEnCajaPose = { uid: 'r', posicion: [0.25, 0.5, 0.25], rotacion: [0, 0, 90], funciona: true };
    const r = deformarConCaja(caja, [rueda]);
    expect(r).toEqual({ ok: true, piezas: [{ uid: 'r', posicion: [0.35, 0.6, 0.35] }] });
  });
  it('una pieza girada y espejada: cada vértice queda donde el campo lleva su punto del mundo (±1 mm)', () => {
    const malla = mallaCajaSubdividida([2, 2, 4], 100);
    const p = bloque({ malla, rotacion: [15, 30, -45], espejada: true, posicion: [0.05, 0.25, -0.02] });
    const caja = mover(mover(cajaControlInicial([-0.4, -0.2, -0.4], [0.4, 0.7, 0.4]), [2, 2, 2], [0.1, 0.15, 0]), [0, 1, 1], [-0.05, 0, 0.05]);
    const r = deformarConCaja(caja, [p]);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const campo = campoDeCaja(caja);
    const out = r.piezas[0]!;
    const mundo = (pMm: readonly number[], pos: Vec3) => new Vector3((-pMm[0]!) / 1000, pMm[1]! / 1000, pMm[2]! / 1000).applyQuaternion(cuaternionDe(p.rotacion)).add(new Vector3(...pos));
    malla.vertices.forEach((v, i) => {
      const w = mundo(v.p, p.posicion);
      const esperado = campo.desplazar([w.x, w.y, w.z]);
      const obtenido = mundo(out.malla!.vertices[i]!.p, out.posicion);
      expect(Math.hypot(obtenido.x - esperado[0], obtenido.y - esperado[1], obtenido.z - esperado[2])).toBeLessThan(0.0015);
    });
  });
  it('lo unido o varias en una sola caja: cada pieza con su malla, la que funciona solo se mueve', () => {
    const caja = mover(cajaControlInicial([-0.6, 0, -0.3], [0.6, 0.5, 0.3]), [1, 2, 1], [0, 0.1, 0]);
    const r = deformarConCaja(caja, [bloque({ uid: 'a', posicion: [-0.3, 0.25, 0] }), bloque({ uid: 'b', posicion: [0.3, 0.25, 0] }), { uid: 'r', posicion: [0, 0.5, 0], rotacion: [0, 0, 0], funciona: true }]);
    expect(r.ok && r.piezas.map((x) => [x.uid, !!x.malla])).toEqual([['a', true], ['b', true], ['r', false]]);
    expect(r.ok && r.piezas[2]!.posicion[1]).toBeCloseTo(0.525, 3); // Bernstein atenúa: el punto del centro de arriba pesa ¼ en el centro de la cara
  });
  it('caja plegada (los puntos de arriba bajo los de abajo): cajaPlegada y no se aplica, con el motivo de CC4 y la pieza', () => {
    let c = cajaBloque(2);
    for (const i of [0, 1]) for (const k of [0, 1]) c = mover(c, [i, 1, k], [0, -0.7, 0]);
    expect(cajaPlegada(cajaBloque(2))).toBe(false);
    expect(cajaPlegada(c)).toBe(true);
    expect(deformarConCaja(c, [bloque()])).toEqual({ ok: false, motivo: MOTIVO_CAJA_SE_CRUZA, pieza: 'a' });
  });
  it('un solo punto pasado de su vecino también cuenta como plegada', () => {
    expect(cajaPlegada(mover(cajaBloque(3), [1, 1, 1], [0.3, 0, 0]))).toBe(true);
    expect(cajaPlegada(mover(cajaBloque(3), [1, 1, 1], [0.2, 0, 0]))).toBe(false);
  });
  it('más triángulos que el tope: no se aplica, con la cifra y la pieza', () => {
    const r = deformarConCajaTope(mover(cajaBloque(), [1, 2, 1], [0, 0.1, 0]), [bloque({ malla: mallaCajaSubdividida([4, 4, 4], 125) })], 50);
    expect(r.ok).toBe(false);
    expect(!r.ok && r.pieza).toBe('a');
    expect(!r.ok && r.motivo).toMatch(/192 triángulos, el tope es 50/);
  });
  it('una caja mal armada no deforma nada', () => {
    expect(deformarConCaja({ ...cajaBloque(), puntos: [] }, [bloque()]).ok).toBe(false);
  });
});

describe('anclas de las uniones', () => {
  const caja = mover(cajaBloque(2), [1, 1, 1], [0.1, 0.1, 0]);
  const u = (extra: Partial<Union>): Union => ({ uid: 'u', tipo: 'bisagra', a: { pieza: 'a', punto: 'libre', normal: [0, 1, 0] }, b: { pieza: 'r', punto: 'eje' }, ...extra });
  it('el ancla de una unión que toca la caja sigue al mismo campo (al mm); el eje sigue al campo, unitario', () => {
    const [x] = unionesConCaja(caja, [u({ ancla: [0.25, 0.5, 0.25], eje: [1, 0, 0] })], new Set(['a']));
    const esperado = campoDeCaja(caja).desplazar([0.25, 0.5, 0.25]).map((v) => Math.round(v * 1000) / 1000);
    expect(x!.ancla).toEqual(esperado);
    expect(Math.hypot(...x!.eje!)).toBeCloseTo(1, 9);
    expect(x!.eje![1]).toBeGreaterThan(0);
    expect(Math.hypot(...x!.a.normal!)).toBeCloseTo(1, 9);
  });
  it('las uniones sin ancla o de piezas fuera de la caja salen iguales', () => {
    const otras = [u({}), u({ uid: 'v', ancla: [0, 0, 0], a: { pieza: 'x', punto: 'p' }, b: { pieza: 'y', punto: 'p' } })];
    expect(unionesConCaja(caja, otras, new Set(['a']))).toEqual(otras);
  });
});
