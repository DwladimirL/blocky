// «Manejar» (F21): la cámara que persigue al carro, lo que se oye desde ella y la forma del carro por fuera.
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { seOyeDesde } from '../../../src/taller-motores/manejar/oye';
import { Persigue, type VaElCarro } from '../../../src/taller-motores/manejar/persigue';
import { ESCAPES, RUEDAS, armarCarroceria, curva, geoRueda } from '../../../src/taller-motores/manejar/vista/carroceria';

const recto: VaElCarro = { sM: 1000, xM: 0, desvia: 0, ladoMs: 0, vMs: 30, ejeG: 0 };
const PARED = 7;
const corre = (p: Persigue, s: number, k: Partial<VaElCarro> = {}, dt = 1 / 60, movimiento = 1) => {
  let q = p.avanzar(0, { ...recto, ...k }, movimiento, PARED);
  for (let t = 0; t < s; t += dt) q = p.avanzar(dt, { ...recto, ...k }, movimiento, PARED);
  return q;
};

describe('Manejar · la cámara que persigue', () => {
  it('va detrás y arriba del carro, y mira por delante de él', () => {
    const { en, mira } = corre(new Persigue(), 1);
    expect(recto.sM - en.sM).toBeGreaterThan(5);
    expect(recto.sM - en.sM).toBeLessThan(7);
    expect(en.xM).toBeCloseTo(0, 6);
    expect(en.altoM).toBeGreaterThan(1.4);
    expect(mira.sM).toBeGreaterThan(recto.sM);
  });

  it('en un derrape sigue hacia donde va el carro, no hacia donde apunta: se le ve de lado', () => {
    // Apunta 30° a la izquierda y se sigue derecho por la pista.
    const a = Math.PI / 6;
    const { en } = corre(new Persigue(), 3, { desvia: a, vMs: 30 * Math.cos(a), ladoMs: -30 * Math.sin(a) });
    const desde = Math.atan2(-en.xM, recto.sM - en.sM);
    expect(desde).toBeGreaterThan(0);
    expect(desde).toBeLessThan(a * 0.4);
  });

  it('parado, de reversa o de espaldas se queda detrás de donde apunta, sin dar la vuelta larga', () => {
    for (const k of [{ vMs: 0, desvia: 0.5 }, { vMs: -8, desvia: 0.5 }]) expect(corre(new Persigue(), 3, k).en.xM).toBeLessThan(-2);
    const p = new Persigue();
    corre(p, 2, { desvia: 3.0 });
    // De un lado al otro de la espalda: poquito, no una vuelta entera.
    for (let i = 0; i < 60; i++) {
      p.avanzar(1 / 60, { ...recto, desvia: -3.0 }, 1, PARED);
      expect(Math.abs(p.giro)).toBeGreaterThan(2.9);
    }
  });

  it('nunca atraviesa la baranda, y si se angosta el paso no salta', () => {
    const p = new Persigue();
    const k = { ...recto, xM: 5.8, desvia: -1.4, vMs: 1 };
    let antes = p.avanzar(0, k, 1, PARED).en.xM;
    for (let i = 0; i < 180; i++) {
      const { xM } = p.avanzar(1 / 60, k, 1, i < 60 ? PARED : 5.2).en;
      expect(xM).toBeLessThanOrEqual(PARED - 0.5);
      expect(Math.abs(xM - antes)).toBeLessThan(0.3);
      antes = xM;
    }
    expect(antes).toBeLessThanOrEqual(5.2 - 0.5);
  });

  it('al acelerar se queda atrás y al frenar se acerca; con «Movimiento» en cero, no', () => {
    const lejos = (ejeG: number, m = 1) => recto.sM - corre(new Persigue(), 2, { ejeG }, 1 / 60, m).en.sM;
    expect(lejos(0.6)).toBeGreaterThan(lejos(0) + 0.15);
    expect(lejos(-1)).toBeLessThan(lejos(0) - 0.3);
    expect(lejos(-1, 0)).toBeCloseTo(lejos(0, 0), 6);
    // Ni un choque la mete adentro del carro.
    expect(lejos(-40)).toBeGreaterThan(4.5);
  });

  it('a pocos cuadros por segundo llega igual y sin pasarse', () => {
    const a = new Persigue();
    const b = new Persigue();
    corre(a, 0.1);
    corre(b, 0.1);
    for (let i = 0; i < 60; i++) a.avanzar(1 / 60, { ...recto, desvia: 0.8, vMs: 3 }, 1, PARED);
    for (let i = 0; i < 6; i++) {
      b.avanzar(1 / 6, { ...recto, desvia: 0.8, vMs: 3 }, 1, PARED);
      expect(b.giro).toBeLessThanOrEqual(0.81);
    }
    expect(a.giro).toBeCloseTo(b.giro, 1);
  });

  it('desde atrás manda el escape, suban o bajen los vidrios', () => {
    for (const v of ['arriba', 'abajo'] as const) expect(seOyeDesde(v, 'completa', 'atras')).toEqual({ camara: 'atras', microfono: 'escape' });
    expect(seOyeDesde('arriba', 'completa', 'adentro').camara).toBe('cabina');
    expect(seOyeDesde('abajo', 'completa', 'cofre').camara).toBe('motor');
  });
});

describe('Manejar · el carro por fuera', () => {
  const m = () => new THREE.MeshBasicMaterial();
  const M = { pintura: m(), vidrio: m(), negro: m(), carbono: m(), metal: m(), rojo: m(), faro: m() };
  const g = armarCarroceria(M);
  const mallas = g.children as THREE.Mesh<THREE.BufferGeometry>[];

  it('mide lo que un cupé, es parejo de los dos lados y no tiene puntos rotos', () => {
    const c = new THREE.Box3().setFromObject(g);
    const t = c.getSize(new THREE.Vector3());
    expect(t.z).toBeGreaterThan(4.5);
    expect(t.z).toBeLessThan(4.95);
    expect(t.y + c.min.y).toBeGreaterThan(1.3);
    expect(t.y + c.min.y).toBeLessThan(1.45);
    expect(c.min.x).toBeCloseTo(-c.max.x, 3);
    expect(c.min.y).toBeGreaterThan(0.08);
    for (const o of mallas) for (const a of ['position', 'normal']) expect((o.geometry.getAttribute(a).array as Float32Array).every(Number.isFinite)).toBe(true);
  });

  it('es barato: una malla por material y pocos triángulos', () => {
    expect(mallas.length).toBe(Object.keys(M).length);
    const tri = mallas.reduce((n, o) => n + o.geometry.index!.count / 3, 0);
    expect(tri).toBeLessThan(20000);
    expect(geoRueda().index!.count / 3).toBeLessThan(1400);
  });

  it('la lámina mira hacia afuera, y los cuatro escapes quedan en la cola', () => {
    const o = mallas.find((x) => x.material === (M.pintura as THREE.Material))!;
    const [P, N] = ['position', 'normal'].map((a) => o.geometry.getAttribute(a) as THREE.BufferAttribute) as [THREE.BufferAttribute, THREE.BufferAttribute];
    // Cada cara se ve del lado para el que mira su normal, y las de los costados miran para su costado.
    const [a, b, c, n] = [0, 1, 2, 3].map(() => new THREE.Vector3()) as [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3];
    const I = o.geometry.index!;
    let [mal, lado] = [0, 0];
    for (let i = 0; i < I.count; i += 3) {
      [a, b, c].forEach((v, k) => v.fromBufferAttribute(P, I.getX(i + k)));
      b.sub(a);
      c.sub(a);
      b.cross(c);
      if (b.length() > 1e-9 && b.dot(n.fromBufferAttribute(N, I.getX(i))) < 0) mal++;
    }
    for (let i = 0; i < P.count; i++) if (Math.abs(P.getX(i)) > 0.86 && P.getY(i) < 0.9 && P.getX(i) * N.getX(i) < 0) lado++;
    expect(mal).toBeLessThan(I.count / 3 / 200);
    expect(lado).toBe(0);
    for (const [x, y, z] of ESCAPES) expect([Math.abs(x) < 0.7, y > 0.2 && y < 0.5, z < -2.3]).toEqual([true, true, true]);
  });

  it('la llanta cabe en su arco: no asoma del ancho de la salpicadera ni toca el hueco', () => {
    const c = new THREE.Box3().setFromBufferAttribute(geoRueda().getAttribute('position') as THREE.BufferAttribute);
    expect(c.max.y).toBeCloseTo(RUEDAS.r, 2);
    expect(RUEDAS.hueco - RUEDAS.r).toBeGreaterThan(0.03);
    const ancho = new THREE.Box3().setFromObject(g).max.x;
    for (const x of RUEDAS.x) expect(x + c.max.x).toBeLessThan(ancho);
  });

  it('la curva suave pasa por sus puntos y no se pasa de ninguno', () => {
    const f = curva([[0, 0], [1, 1], [2, 1], [3, 0.2]]);
    for (const [x, y] of [[0, 0], [1, 1], [2, 1], [3, 0.2]] as const) expect(f(x)).toBeCloseTo(y, 9);
    for (let x = -1; x < 4; x += 0.05) expect(f(x) >= -1e-9 && f(x) <= 1 + 1e-9).toBe(true);
  });
});
