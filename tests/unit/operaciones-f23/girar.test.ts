import RAPIER from '@dimforge/rapier3d-compat';
import { beforeAll, describe, expect, it } from 'vitest';
import { convexosDeGiro, girarEnPieza, girarPerfil, MOTIVOS_GIRAR } from '../../../src/catalogo/malla/operaciones/girar';
import { TOPE_CONVEXOS_MALLA } from '../../../src/catalogo/malla/nucleo/topes';
import { mallaCaja } from '../../../src/contratos/ejemplos/malla';
import { cajaDeMalla, volumenMallaMm3 } from '../../../src/contratos/malla';
import type { PuntoCara } from '../../../src/contratos/rasgos';
import { ANILLO, CILINDRO, RIN, girado, giro, sale, volumenCerca } from './comun';

const PI = Math.PI;
const motivo = (r: ReturnType<typeof girarPerfil>) => (r.ok ? null : r.motivo);

describe('girar un perfil', () => {
  it('cilindro, cono, anillo y rin salen cerrados y con el volumen de la forma redonda (Pappus)', () => {
    volumenCerca(girado(CILINDRO), PI * 1e4 * 150, 1);
    volumenCerca(girado([[0, 0], [100, 0], [0, 150]]), (PI * 1e4 * 150) / 3, 1);
    volumenCerca(girado(ANILLO), PI * (200 ** 2 - 120 ** 2) * 100, 1);
    // 2π · radio del centroide · área, sumado por rectángulos y trapecios del rin.
    const exacto = PI * ((60 ** 2 - 40 ** 2) * 120 + (200 ** 2 - 180 ** 2) * 160) + 2 * PI * simpson((r) => r * (2 * (20 - (r - 60) / 12)), 60, 180);
    volumenCerca(girado(RIN), exacto, 1);
  });

  it('una parte de vuelta da su parte del volumen, con sus dos tapas', () => {
    const entero = volumenMallaMm3(girado(RIN));
    for (const grados of [30, 90, 180, 270, 359]) volumenCerca(girado(RIN, { grados }), (entero * grados) / 360, 2);
    volumenCerca(girado(CILINDRO, { grados: 90 }), (PI * 1e4 * 150) / 4, 1);
  });

  it('gira por la regla de la mano derecha: 90° alrededor de +Y lleva +X hacia −Z', () => {
    const c = cajaDeMalla(girado(CILINDRO, { grados: 90 }))!;
    expect(c.min[0]).toBe(0);
    expect(c.max[2]).toBe(0);
    expect(c.min[2]).toBeLessThan(-99);
  });

  it('da igual de qué lado del eje y en qué sentido se dibuje', () => {
    const v = volumenMallaMm3(girado(RIN));
    expect(volumenMallaMm3(girado([...RIN].reverse()))).toBeCloseTo(v, -2);
    expect(volumenMallaMm3(girado(RIN.map(([u, w]): PuntoCara => [-u, w])))).toBeCloseTo(v, -2);
  });

  it('en planos y ejes inclinados', () => {
    const plano = { origenMm: [10, 20, 30] as [number, number, number], normal: [0.6, 0, 0.8] as [number, number, number], ejeU: [0.8, 0, -0.6] as [number, number, number] };
    for (const g of [0, 20, 45, 77, 130, 200, 315]) {
      const [c, s] = [Math.cos((g * PI) / 180), Math.sin((g * PI) / 180)];
      const perfilMm = RIN.map(([r, h]): PuntoCara => [5 + r * s + h * c, 5 - r * c + h * s]);
      volumenCerca(girado(perfilMm, { plano, eje: { puntoMm: [5, 5], direccion: [c * 3, s * 3] } }), volumenMallaMm3(girado(RIN)), 1);
    }
  });

  it('dice por qué no', () => {
    expect(motivo(girarPerfil(giro([[-10, 0], [50, 0], [50, 50]])))).toBe(MOTIVOS_GIRAR.cruzaEje);
    expect(motivo(girarPerfil(giro([[0, 50], [50, 0], [50, 100]])))).toBe(MOTIVOS_GIRAR.tocaEnPunto);
    expect(girarPerfil(giro([[0, 50], [50, 0], [50, 100]], { grados: 120 })).ok).toBe(true);
    expect(motivo(girarPerfil(giro([[10, 0], [50, 50], [50, 0], [10, 80]])))).toMatch(/se cruza/);
    expect(motivo(girarPerfil(giro(ANILLO, { grados: 0 })))).toBe(MOTIVOS_GIRAR.grados);
    expect(motivo(girarPerfil(giro(ANILLO, { grados: NaN })))).toBe(MOTIVOS_GIRAR.numeros);
    expect(motivo(girarPerfil(giro(ANILLO, { lados: 2 })))).toBe(MOTIVOS_GIRAR.lados);
    expect(motivo(girarPerfil(giro(ANILLO, { eje: { puntoMm: [0, 0], direccion: [0, 0] } })))).toBe(MOTIVOS_GIRAR.eje);
  });

  it('un perfil de 64 puntos baja los lados para caber en el tope y lo avisa; con los lados pedidos, no sale', () => {
    const perfil = Array.from({ length: 64 }, (_, i): PuntoCara => [500 + 200 * Math.cos((i * PI) / 32), 200 * Math.sin((i * PI) / 32)]);
    const r = girarPerfil(giro(perfil));
    sale(r);
    expect(r.ok && r.avisos?.[0]).toMatch(/24 lados/);
    expect(girarPerfil(giro(perfil, { lados: 32 }))).toMatchObject({ ok: false, codigo: 'no-cabe', problema: 'tope' });
  });

  it('suma y quita de una pieza sin tocar los ids de lo que no cambia', () => {
    const caja = mallaCaja(500, 500, 500);
    const antes = structuredClone(caja);
    const boton = sale(girarEnPieza(caja, { ...giro([[0, 240], [100, 240], [100, 300], [0, 300]]), tipo: 'unir' }));
    volumenCerca(boton, 125e6 + PI * 1e4 * 50, 0.1);
    const avellanado = sale(girarEnPieza(caja, { ...giro([[0, 200], [50, 200], [100, 260], [0, 260]]), tipo: 'restar' }));
    expect(volumenMallaMm3(avellanado)).toBeLessThan(125e6);
    for (const id of [8, 9, 11, 12, 13]) for (const m of [boton, avellanado]) expect(m.caras.some((c) => c.id === id)).toBe(true);
    expect(caja).toEqual(antes);
  });

  it('el mismo pedido, pasado por JSON, da la misma malla con los mismos ids', () => {
    const p = giro(RIN, { grados: 200 });
    expect(girarPerfil(JSON.parse(JSON.stringify(p)))).toEqual(girarPerfil(p));
  });
});

describe('el choque de un perfil girado', () => {
  beforeAll(() => RAPIER.init());
  it('un anillo queda abierto en el centro, con convexos de sobra bajo el tope', () => {
    const p = giro(ANILLO);
    const c = convexosDeGiro(p, girado(ANILLO))!;
    expect(c.length).toBeLessThanOrEqual(TOPE_CONVEXOS_MALLA);
    const mundo = new RAPIER.World({ x: 0, y: 0, z: 0 });
    for (const ps of c) mundo.createCollider(RAPIER.ColliderDesc.convexHull(new Float32Array(ps.flat().map((x) => x / 1000)))!);
    mundo.step();
    const toca = (x: number, z: number) => mundo.castRay(new RAPIER.Ray({ x, y: 1, z }, { x: 0, y: -1, z: 0 }), 2, true) !== null;
    expect(toca(0, 0)).toBe(false);
    for (let i = 0; i < 24; i++) {
      const [x, z] = [Math.cos((i * PI) / 12), Math.sin((i * PI) / 12)];
      expect(toca(x * 0.105, z * 0.105)).toBe(false);
      expect(toca(x * 0.16, z * 0.16)).toBe(true);
    }
    mundo.free();
  });
  it('el rin y el cilindro caben en el tope', () => {
    for (const p of [RIN, CILINDRO]) expect(convexosDeGiro(giro(p), girado(p))!.length).toBeLessThanOrEqual(TOPE_CONVEXOS_MALLA);
  });
});

function simpson(f: (x: number) => number, a: number, b: number, n = 100): number {
  const h = (b - a) / n;
  let s = f(a) + f(b);
  for (let i = 1; i < n; i++) s += f(a + i * h) * (i % 2 ? 4 : 2);
  return (s * h) / 3;
}
