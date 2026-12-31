import { Matrix4, Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { girarPerfil } from '../../../src/catalogo/malla/operaciones/girar';
import { copiasDe, copiasEnCirculo, copiasEnFila, enCopia, mallaEnCopia, MOTIVOS_REPETIR, poseRepetida, repetir, repetirEnPieza, repetirRasgo, type Copia, type PedidoRepetir, type ResultadoCopias } from '../../../src/catalogo/malla/operaciones/repetir';
import { aplicarRasgos, rehacerRasgos } from '../../../src/catalogo/malla/rasgos';
import { mallaCaja } from '../../../src/contratos/ejemplos/malla';
import type { Vec3 } from '../../../src/contratos/comunes';
import { volumenMallaMm3 } from '../../../src/contratos/malla';
import type { Rasgo } from '../../../src/contratos/rasgos';
import { problemaDeRasgo } from '../../../src/contratos/rasgos';
import { cuaternionDe } from '../../../src/vehiculo/geometria';
import { BLOQUE, CATALOGO, azar, caraHacia, cunaDe, pieza } from '../rasgos-f16/comun';
import { FRENTE, girado, sale, volumenCerca } from './comun';

const copias = (r: ResultadoCopias): Copia[] => {
  if (!r.ok) throw new Error(r.motivo);
  return r.copias;
};
const cerca = (a: Vec3, b: Vec3) => a.forEach((x, i) => expect(x).toBeCloseTo(b[i]!, 6));
const CAJA = mallaCaja(500, 500, 500);
/** Una broca vertical de 20 mm de radio que pasa la caja de lado a lado, a `x` mm del centro. */
const broca = (x: number) => sale(girarPerfil({ plano: FRENTE, eje: { puntoMm: [x, 0], direccion: [0, 1] }, perfilMm: [[x, -300], [x + 20, -300], [x + 20, 300], [x, 300]], lados: 16 }));

describe('las copias', () => {
  it('en fila y en rejilla, con la original primero', () => {
    const f = copias(copiasEnFila({ direccion: [2, 0, 0], pasoMm: 50, cantidad: 3 }));
    expect(f.map((c) => c.mover)).toEqual([[0, 0, 0], [50, 0, 0], [100, 0, 0]]);
    const r = copias(copiasEnFila({ direccion: [1, 0, 0], pasoMm: 50, cantidad: 2, segunda: { direccion: [0, 0, -1], pasoMm: 30, cantidad: 2 } }));
    expect(r.map((c) => c.mover)).toEqual([[0, 0, 0], [50, 0, 0], [0, 0, -30], [50, 0, -30]]);
  });
  it('en círculo: la vuelta entera se reparte y un arco llega justo a su final', () => {
    const p: Vec3 = [110, 0, 5];
    const v = copias(copiasEnCirculo({ centroMm: [10, 0, 5], eje: [0, 3, 0], cantidad: 4 }));
    cerca(enCopia(v[0]!, p), p);
    cerca(enCopia(v[1]!, p), [10, 0, -95]);
    cerca(enCopia(v[2]!, p), [-90, 0, 5]);
    const a = copias(copiasEnCirculo({ centroMm: [10, 0, 5], eje: [0, 1, 0], cantidad: 3, grados: -90 }));
    cerca(enCopia(a[2]!, p), [10, 0, 105]);
  });
  it('sin girar, el centro sigue el círculo y la pieza conserva su orientación', () => {
    const [, c] = copias(copiasEnCirculo({ centroMm: [0, 0, 0], eje: [0, 1, 0], cantidad: 4, sinGirarDesdeMm: [100, 7, 0] }));
    cerca(enCopia(c!, [100, 7, 0]), [0, 7, -100]);
    cerca(enCopia(c!, [110, 7, 0]), [10, 7, -100]);
  });
  it('dice por qué no', () => {
    const m = (r: ResultadoCopias) => (r.ok ? null : r.motivo);
    const fila = { direccion: [1, 0, 0] as Vec3, pasoMm: 10, cantidad: 3 };
    expect(m(copiasEnFila({ ...fila, cantidad: 1 }))).toBe(MOTIVOS_REPETIR.cantidad);
    expect(m(copiasEnFila({ ...fila, cantidad: 65 }))).toBe(MOTIVOS_REPETIR.muchas);
    expect(m(copiasEnFila({ ...fila, pasoMm: 0 }))).toBe(MOTIVOS_REPETIR.paso);
    expect(m(copiasEnFila({ ...fila, direccion: [0, 0, 0] }))).toBe(MOTIVOS_REPETIR.direccion);
    expect(m(copiasEnFila({ ...fila, segunda: { ...fila, direccion: [-1, 0, 0] } }))).toBe(MOTIVOS_REPETIR.mismaDireccion);
    const circulo = { centroMm: [0, 0, 0] as Vec3, eje: [0, 1, 0] as Vec3, cantidad: 4 };
    expect(m(copiasEnCirculo({ ...circulo, eje: [0, 0, 0] }))).toBe(MOTIVOS_REPETIR.eje);
    expect(m(copiasEnCirculo({ ...circulo, grados: 400 }))).toBe(MOTIVOS_REPETIR.grados);
    expect(m(copiasEnCirculo({ ...circulo, centroMm: [NaN, 0, 0] }))).toBe(MOTIVOS_REPETIR.numeros);
  });
});

describe('repetir un cuerpo en una pieza', () => {
  it('de 2 a 13 agujeros en círculo, cada uno con su volumen', () => {
    for (let n = 2; n <= 13; n++) {
      const m = sale(repetirEnPieza(CAJA, broca(170), copias(copiasEnCirculo({ centroMm: [0, 0, 0], eje: [0, 1, 0], cantidad: n })), 'restar'));
      volumenCerca(m, 125e6 - n * Math.PI * 400 * 500, 0.2);
      for (const id of [8, 9, 12, 13]) expect(m.caras.some((c) => c.id === id)).toBe(true);
    }
  });
  it('una rejilla de 4 × 3 agujeros', () => {
    const c = copias(copiasEnFila({ direccion: [-1, 0, 0], pasoMm: 100, cantidad: 4, segunda: { direccion: [0, 0, 1], pasoMm: 90, cantidad: 3 } }));
    volumenCerca(sale(repetirEnPieza(CAJA, broca(150), c, 'restar')), 125e6 - 12 * Math.PI * 400 * 500, 0.2);
  });
  it('dientes sumados alrededor de una rueda', () => {
    const rueda = girado([[0, -25], [200, -25], [200, 25], [0, 25]]);
    const base = mallaCaja(40, 50, 60);
    const diente = { ...base, vertices: base.vertices.map((v) => ({ id: v.id, p: [v.p[0], v.p[1], v.p[2] + 205] as [number, number, number] })) };
    for (const n of [6, 12, 20]) {
      const m = sale(repetirEnPieza(rueda, diente, copias(copiasEnCirculo({ centroMm: [0, 0, 0], eje: [0, 1, 0], cantidad: n })), 'unir'));
      // Cada diente sale de la rueda entre 34 y 37 mm.
      expect((volumenMallaMm3(m) - volumenMallaMm3(rueda)) / (n * 40 * 50)).toBeGreaterThan(33);
      expect((volumenMallaMm3(m) - volumenMallaMm3(rueda)) / (n * 40 * 50)).toBeLessThan(38);
    }
  });
  it('la pieza repetida en ella misma, encimándose', () => {
    const patron = { clase: 'fila', direccion: [1, 0, 0] as Vec3, pasoMm: 80, cantidad: 4 } as const;
    volumenCerca(sale(repetir(mallaCaja(100, 60, 60), { patron, tipo: 'unir' })), 340 * 3600, 0.001);
    expect(repetir(CAJA, { patron, tipo: 'restar' })).toMatchObject({ ok: false, motivo: MOTIVOS_REPETIR.siMisma });
    expect(repetir(CAJA, { patron: { ...patron, cantidad: 0 }, tipo: 'unir' })).toMatchObject({ ok: false, motivo: MOTIVOS_REPETIR.cantidad });
  });
  it('si una copia no sirve, dice cuál y no aplica ninguna', () => {
    const antes = structuredClone(CAJA);
    const c = copias(copiasEnFila({ direccion: [1, 0, 0], pasoMm: 200, cantidad: 4 }));
    expect(repetirEnPieza(CAJA, broca(0), c, 'restar')).toMatchObject({ ok: false, motivo: 'la copia 3 de 4 no se puede: no toca la pieza' });
    expect(CAJA).toEqual(antes);
  });
  it('no pasa del tope de triángulos', () => {
    const c = copias(copiasEnFila({ direccion: [-1, 0, 0], pasoMm: 45, cantidad: 8, segunda: { direccion: [0, 0, 1], pasoMm: 45, cantidad: 5 } }));
    expect(repetirEnPieza(CAJA, broca(170), c, 'restar')).toMatchObject({ ok: false, codigo: 'no-cabe', problema: 'tope' });
  });
  it('mismo pedido, misma malla y mismos ids', () => {
    const p: PedidoRepetir = { patron: { clase: 'circulo', centroMm: [0, 0, 0], eje: [0, 1, 0], cantidad: 5 }, tipo: 'restar', cuerpo: broca(170) };
    const m = repetir(CAJA, p);
    sale(m);
    expect(repetir(CAJA, JSON.parse(JSON.stringify(p)))).toEqual(m);
    expect(mallaEnCopia(CAJA, copias(copiasDe(p.patron))[0]!)).toEqual(CAJA);
  });
});

describe('repetir un dibujo', () => {
  const dibujo = (extra: Partial<Rasgo> = {}): Rasgo => ({ id: 'r1', plano: caraHacia(BLOQUE, [0, 1, 0]).plano, centroMm: [150, 0], giroGrados: 0, forma: { tipo: 'circulo', radioMm: 20 }, hondoMm: 30, ...extra });
  const VOLUMEN = Math.PI * 400 * 30;

  it('tornillos en círculo sobre una cara: quedan en su plano y se pueden cambiar uno por uno', () => {
    const r = repetirRasgo([dibujo()], 'r1', copias(copiasEnCirculo({ centroMm: [0, 250, 0], eje: [0, 1, 0], cantidad: 8 })));
    if (!r.ok) throw new Error(r.motivo);
    expect(r.nuevos).toEqual(['r2', 'r3', 'r4', 'r5', 'r6', 'r7', 'r8']);
    for (const x of r.lista) {
      expect(problemaDeRasgo(x)).toBeNull();
      expect(x.plano).toEqual(r.lista[0]!.plano);
      expect(Math.hypot(...x.centroMm)).toBeCloseTo(150, 6);
    }
    const p = pieza('bloque');
    const a = aplicarRasgos(p, CATALOGO.obtener('bloque'), r.lista);
    if (!a.ok) throw new Error(a.motivo);
    volumenCerca(a.malla!, 125e6 - 8 * VOLUMEN, 0.05);
  });
  it('un rectángulo gira con el círculo', () => {
    const r = repetirRasgo([dibujo({ forma: { tipo: 'rectangulo', anchoMm: 60, altoMm: 20 } })], 'r1', copias(copiasEnCirculo({ centroMm: [0, 250, 0], eje: [0, 1, 0], cantidad: 4 })));
    if (!r.ok) throw new Error(r.motivo);
    expect(r.lista.map((x) => Math.abs(x.giroGrados))).toEqual([0, 90, 180, 90]);
  });
  it('alrededor de la pieza: el mismo dibujo en sus cuatro lados', () => {
    const lado = dibujo({ plano: caraHacia(BLOQUE, [0, 0, 1]).plano, centroMm: [40, 30] });
    const r = repetirRasgo([lado], 'r1', copias(copiasEnCirculo({ centroMm: [0, 0, 0], eje: [0, 1, 0], cantidad: 4 })));
    if (!r.ok) throw new Error(r.motivo);
    const m = rehacerRasgos(BLOQUE, r.lista);
    if (!m.ok) throw new Error(m.motivo);
    volumenCerca(m.malla, 125e6 - 4 * VOLUMEN, 0.05);
  });
  it('en fila sobre una cara inclinada', () => {
    const { malla, cara } = cunaDe(30, 37);
    const r = repetirRasgo([dibujo({ plano: cara.plano, centroMm: [-120, 0] })], 'r1', copias(copiasEnFila({ direccion: cara.plano.ejeU, pasoMm: 80, cantidad: 4 })));
    if (!r.ok) throw new Error(r.motivo);
    const m = rehacerRasgos(malla, r.lista);
    if (!m.ok) throw new Error(m.motivo);
    expect((volumenMallaMm3(malla) - volumenMallaMm3(m.malla)) / (4 * VOLUMEN)).toBeCloseTo(1, 1);
  });
  it('no pasa de los dibujos que lleva una pieza', () => {
    const c = copias(copiasEnFila({ direccion: [1, 0, 0], pasoMm: 5, cantidad: 64 }));
    expect(repetirRasgo([dibujo(), dibujo({ id: 'r2' })], 'r1', c)).toMatchObject({ ok: false, motivo: MOTIVOS_REPETIR.muchosRasgos });
    expect(repetirRasgo([dibujo()], 'r9', c)).toMatchObject({ ok: false, motivo: MOTIVOS_REPETIR.rasgo });
  });
});

describe('repetir una pieza entera', () => {
  it('la pose lleva cada punto de la pieza a donde lo lleva la copia, en cualquier giro', () => {
    const al = azar(23);
    const v = (k: number): Vec3 => [(al() - 0.5) * k, (al() - 0.5) * k, (al() - 0.5) * k];
    const enPose = (p: { posicion: Vec3; rotacion: Vec3 }, q: Vec3) => new Vector3(...q).applyQuaternion(cuaternionDe(p.rotacion)).add(new Vector3(...p.posicion));
    for (let i = 0; i < 200; i++) {
      // Uno de cada cuatro con Y a ±90°, donde los ángulos se traban.
      const rotacion = i % 4 ? v(360) : ([v(360)[0], i % 8 ? 90 : -90, v(360)[2]] as Vec3);
      const p = { posicion: v(4), rotacion };
      const [, c] = copias(copiasEnCirculo({ centroMm: v(2000), eje: v(2), cantidad: 7 }));
      const q = v(1);
      const quiere = enCopia(c!, enPose(p, q).toArray().map((x) => x * 1000) as Vec3);
      const da = enPose(poseRepetida(p, c!), q);
      da.toArray().forEach((x, e) => expect(x * 1000).toBeCloseTo(quiere[e]!, 2));
    }
  });
  it('una fila no toca el giro, y los cuartos de vuelta salen redondos', () => {
    const p = { posicion: [1, 0.25, 0] as Vec3, rotacion: [0, 45, 0] as Vec3 };
    expect(poseRepetida(p, copias(copiasEnFila({ direccion: [0, 0, 1], pasoMm: 500, cantidad: 2 }))[1]!)).toEqual({ posicion: [1, 0.25, 0.5], rotacion: [0, 45, 0] });
    const c = copias(copiasEnCirculo({ centroMm: [0, 0, 0], eje: [0, 1, 0], cantidad: 4 }))[1]!;
    const r = poseRepetida({ ...p, rotacion: [0, 0, 0] }, c);
    cerca(r.posicion, [0, 0.25, -1]);
    expect(r.rotacion).toEqual([0, 90, 0]);
    expect(new Quaternion().setFromRotationMatrix(new Matrix4().makeRotationY(Math.PI / 2)).angleTo(cuaternionDe(r.rotacion))).toBeLessThan(1e-6);
  });
});
