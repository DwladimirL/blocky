// F22 (relaciones): jalar un mecanismo en el taller.
import { Euler, Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { ejemplosDelTaller } from '../../../src/arranque/ejemplos';
import type { Uid, Vec3 } from '../../../src/contratos/comunes';
import type { GrafoVehiculo, Union } from '../../../src/contratos/vehiculo';
import { bielaManivela, desplazamientoTeorico, EJE_Y } from '../../../src/editor/ejemplos-mecanismos';
import { unir } from '../../../src/editor/unir';
import { Mecanismo } from '../../../src/relaciones/arrastre';
import type { Pose } from '../../../src/relaciones/tipos';
import { reloj } from '../mecanismos/engranajes-ayudas';
import { conVolante, motorAMano, UIDS } from '../motor-chico/ayudas';
import { def, escalado, grafo, pieza } from './ayudas';

const [R, L] = [0.2, 0.7];
/** Cuánto giró una pieza sobre un eje desde como se armó, en rad (−π a π). */
const giroDe = (g: GrafoVehiculo, poses: ReadonlyMap<Uid, Pose>, uid: Uid, eje: Vec3) => {
  const n = poses.get(uid);
  if (!n) return 0;
  const p = g.piezas.find((x) => x.uid === uid)!;
  const q0 = new Quaternion().setFromEuler(new Euler(...(p.rotacion.map((x) => (x * Math.PI) / 180) as Vec3), 'XYZ'));
  const q = new Quaternion(...n.giro).multiply(q0.invert());
  return 2 * Math.atan2(new Vector3(q.x, q.y, q.z).dot(new Vector3(...eje)), q.w);
};
const altura = (g: GrafoVehiculo, poses: ReadonlyMap<Uid, Pose>, uid: Uid) => (poses.get(uid)?.posicion[1] ?? g.piezas.find((p) => p.uid === uid)!.posicion[1]) - g.piezas.find((p) => p.uid === uid)!.posicion[1];

describe('biela y manivela', () => {
  const g = bielaManivela(def);
  /** Un punto de la manivela a R del eje, con la manivela a θ. */
  const pasador = (t: number): Vec3 => [1, EJE_Y + R * Math.cos(t), R * Math.sin(t)];

  it('girar la manivela una vuelta entera: el pistón va adonde dice la fórmula', () => {
    const m = new Mecanismo(g, def);
    expect(m.agarrar('c1', pasador(0))).toBe(true);
    for (let i = 1; i <= 24; i++) {
      const t = (i * Math.PI) / 12;
      const r = m.arrastrar(pasador(t));
      expect(r.llega).toBe(true);
      expect(altura(g, r.poses, 'p1')).toBeCloseTo(desplazamientoTeorico(R, L, t), 5);
    }
  });

  it('jalar el pistón: la manivela gira, pasa los puntos muertos y sigue para el mismo lado', () => {
    const m = new Mecanismo(g, def);
    const p = g.piezas.find((x) => x.uid === 'p1')!.posicion;
    expect(m.agarrar('p1', p)).toBe(true);
    let [antes, giro] = [0, 0];
    // El dedo se pasa un poco de los dos extremos, como en la pantalla.
    const bajar = [...Array(46).keys()].map((i) => 0.03 - i * 0.01);
    for (const y of [...bajar, ...[...bajar].reverse(), ...bajar, ...[...bajar].reverse()]) {
      const r = m.arrastrar([p[0], p[1] + y, p[2]]);
      expect(altura(g, r.poses, 'p1')).toBeCloseTo(Math.max(-0.4, Math.min(0, y)), 2);
      const t = giroDe(g, r.poses, 'c1', [1, 0, 0]);
      let d = t - antes;
      d -= 2 * Math.PI * Math.round(d / (2 * Math.PI));
      [antes, giro] = [t, giro + d];
    }
    expect(Math.abs(giro)).toBeGreaterThan(2 * 2 * Math.PI - 0.5);
  });

  it('más allá de lo que da: se queda en lo más cerca y dice cuánto falta', () => {
    const m = new Mecanismo(g, def);
    const p = g.piezas.find((x) => x.uid === 'p1')!.posicion;
    m.agarrar('p1', p);
    m.arrastrar([p[0], p[1] - 0.2, p[2]]);
    const r = m.arrastrar([p[0], p[1] - 0.7, p[2]]);
    expect(r).toMatchObject({ llega: false, tope: null });
    expect(r.faltaM).toBeCloseTo(0.3, 2);
  });

  it('con la guía corta, para en su tope y dice cuál', () => {
    const corta = bielaManivela(def, { recorrido: [-0.1, 0.05] });
    const m = new Mecanismo(corta, def);
    const p = corta.piezas.find((x) => x.uid === 'p1')!.posicion;
    m.agarrar('p1', p);
    const r = m.arrastrar([p[0], p[1] - 0.3, p[2]]);
    expect(altura(corta, r.poses, 'p1')).toBeCloseTo(-0.1, 5);
    expect(r.tope).toBe(corta.uniones.find((u) => u.tipo === 'corredera')!.uid);
    // Y se puede volver.
    expect(m.arrastrar([p[0], p[1] - 0.05, p[2]])).toMatchObject({ llega: true, tope: null });
  });

  it('dar una vuelta sin el dedo, desde cualquier pieza; con la guía corta se para', () => {
    const m = new Mecanismo(g, def);
    for (let i = 1; i <= 24; i++) {
      const r = m.girar(i % 2 ? 'c1' : 'p1', 15)!;
      expect(r.grados).toBeCloseTo(15, 6);
      expect(altura(g, r.poses, 'p1')).toBeCloseTo(desplazamientoTeorico(R, L, (i * Math.PI) / 12), 6);
    }
    const corta = bielaManivela(def, { recorrido: [-0.1, 0.05] });
    const r = new Mecanismo(corta, def).girar('c1', -360)!;
    expect(r.tope).toBe(corta.uniones.find((u) => u.tipo === 'corredera')!.uid);
    expect(r.grados).toBeLessThan(-30);
    expect(r.grados).toBeGreaterThan(-90);
    expect(m.girar('b1', 10)).toBeNull();
  });

  it('un solo movimiento; cada pieza sabe si gira o avanza, aun armada en el punto muerto', () => {
    const m = new Mecanismo(g, def);
    expect(m.movimientos('d1')).toBe(1);
    expect(m.libertad('c1')).toEqual({ total: 1, giros: 1, avances: 0 });
    expect(m.libertad('p1')).toEqual({ total: 1, giros: 0, avances: 1 });
    expect(m.libertad('b1').total).toBe(0);
    expect(m.esFija('e1')).toBe(true);
    expect(m.agarrar('b2', [0, 1, 0])).toBe(false);
  });

  it('no toca el plano, y volver lo deja como se armó', () => {
    const h = bielaManivela(def);
    const copia = structuredClone(h);
    const m = new Mecanismo(h, def);
    m.agarrar('c1', pasador(0));
    expect(m.arrastrar(pasador(1)).poses.size).toBe(3);
    m.volver();
    expect(m.poses().size).toBe(0);
    expect(h).toEqual(copia);
  });
});

describe('motor chico', () => {
  const g = conVolante(motorAMano());
  it('jalar el volante mueve cigüeñal, biela y pistón con su carrera de 50 mm', () => {
    const m = new Mecanismo(g, def);
    const v = g.piezas.find((p) => p.uid === UIDS.volante)!.posicion;
    const borde = (t: number): Vec3 => [v[0], v[1] + 0.07 * Math.cos(t), v[2] + 0.07 * Math.sin(t)];
    expect(m.agarrar(UIDS.volante, borde(0))).toBe(true);
    const alturas: number[] = [];
    for (let i = 1; i <= 24; i++) {
      const r = m.arrastrar(borde((i * Math.PI) / 12));
      expect(r.llega).toBe(true);
      alturas.push(altura(g, r.poses, UIDS.piston));
    }
    expect(Math.max(...alturas) - Math.min(...alturas)).toBeCloseTo(0.05, 4);
    expect(alturas[11]).toBeCloseTo(-0.05, 4);
  });
});

describe('engranajes', () => {
  const primero = ejemplosDelTaller(def)['primer-reloj']!();
  it('el reloj: todas las parejas engranadas giran con su relación, en vueltas enteras', () => {
    const m = new Mecanismo(primero, def);
    const acoples = primero.uniones.filter((u) => u.tipo === 'engranaje');
    expect(acoples.length).toBeGreaterThan(1);
    const uid = acoples[0]!.a.pieza;
    const p = primero.piezas.find((x) => x.uid === uid)!;
    const eje = new Vector3(0, 0, 1).applyQuaternion(new Quaternion().setFromEuler(new Euler(...(p.rotacion.map((x) => (x * Math.PI) / 180) as Vec3), 'XYZ')));
    const u = new Vector3(0, 1, 0).applyAxisAngle(eje, 0);
    const punto = (t: number): Vec3 => new Vector3(...p.posicion).addScaledVector(u.clone().applyAxisAngle(eje, t), 0.1).toArray();
    expect(m.agarrar(uid, punto(0))).toBe(true);
    for (let i = 1; i <= 20; i++) expect(m.arrastrar(punto(i * 0.4)).llega).toBe(true);
    // 8 rad en el primero.
    const giros = m.girosDeAcoples();
    expect(Math.abs(giros[0]!.a)).toBeCloseTo(8, 2);
    for (const x of giros) expect(x.b).toBeCloseTo(x.relacion * x.a, 6);
  });
});

describe('levas y cremalleras', () => {
  /** El punto del borde de la pieza `g1` con ella girada t sobre Z. */
  const borde = (g: GrafoVehiculo, t: number): Vec3 => {
    const p = g.piezas.find((x) => x.uid === 'g1')!.posicion;
    return [p[0] - 0.1 * Math.sin(t), p[1] + 0.1 * Math.cos(t), p[2]];
  };
  const girar = (g: GrafoVehiculo, uid: Uid, k: 0 | 1, hasta: number, ver: (t: number, avance: number, tope: string | null) => void) => {
    const m = new Mecanismo(g, def);
    expect(m.agarrar('g1', borde(g, 0))).toBe(true);
    const p0 = g.piezas.find((x) => x.uid === uid)!.posicion[k];
    for (let t = 0.2; t < hasta; t += 0.2) {
      const r = m.arrastrar(borde(g, t));
      ver(t, (r.poses.get(uid)?.posicion[k] ?? p0) - p0, r.tope);
    }
    return m;
  };

  it('la leva sube y baja al seguidor 0,16 m por vuelta', () => {
    let g = reloj({ ejes: 1 });
    g.piezas = g.piezas.map((p) => (p.uid === 'g1' ? { ...p, tipo: 'leva' } : p));
    g.piezas.push(pieza('s1', 'bloque', [-0.7, 1.45, 0.35], escalado([0.3, 0.3, 0.3])));
    g.uniones.push({ uid: 'us', tipo: 'corredera', a: { pieza: 'v1', punto: 'z+' }, b: { pieza: 's1', punto: 'z-' }, ancla: [-0.7, 1.45, 0.35], eje: [0, 1, 0], recorrido: [-0.5, 0.5] });
    const r = unir(g, def, 'g1', 's1', { tipo: 'leva' });
    if (!r.ok) throw new Error(r.motivo);
    g = r.grafo;
    const alturas: number[] = [];
    girar(g, 's1', 1, 2 * Math.PI, (t, y) => (alturas.push(y), expect(Math.abs(y)).toBeCloseTo(Math.abs(0.08 * Math.sin(t)), 4)));
    expect(Math.max(...alturas) - Math.min(...alturas)).toBeCloseTo(0.16, 2);
  });

  it('el piñón lleva la cremallera 2π·r por vuelta y se para en el tope de su guía; jalada, ella hace girar al piñón', () => {
    let g = reloj({ ejes: 1 });
    g.piezas = g.piezas.map((p) => (p.uid === 'g1' ? { ...p, tipo: 'engranaje-16' } : p));
    g.piezas.push(pieza('r1', 'cremallera', [-0.7, 1.1 - 0.2 - 0.05, 0.35]));
    g.uniones.push({ uid: 'uc', tipo: 'corredera', a: { pieza: 'v1', punto: 'z+' }, b: { pieza: 'r1', punto: 'z-' }, ancla: [-0.7, 0.85, 0.35], eje: [1, 0, 0], recorrido: [-0.3, 0.3] });
    const r = unir(g, def, 'g1', 'r1', { tipo: 'engranaje' });
    if (!r.ok) throw new Error(r.motivo);
    g = r.grafo;
    const m = girar(g, 'r1', 0, 2.5, (t, x, tope) => {
      expect(Math.abs(x)).toBeCloseTo(Math.min(0.3, 0.2 * t), 4);
      expect(tope).toBe(0.2 * t > 0.3 + 1e-6 ? 'uc' : null);
    });
    m.volver();
    m.agarrar('r1', [-0.7, 0.85, 0.35]);
    const p = m.arrastrar([-0.6, 0.85, 0.35]);
    expect(p.llega).toBe(true);
    expect(Math.abs(giroDe(g, p.poses, 'g1', [0, 0, 1]))).toBeCloseTo(0.5, 2);
  });
});

it('en todos los vehículos de la galería, jalar cualquier pieza no rompe nada', () => {
  const ej = ejemplosDelTaller(def);
  for (const id of ['primera-biela', 'primer-reloj', 'primer-motor', 'chasis-esculpido', 'tren', 'brazo']) {
    const g = ej[id]!();
    const m = new Mecanismo(g, def);
    for (const p of g.piezas) {
      if (!m.agarrar(p.uid, p.posicion)) continue;
      const r = m.arrastrar([p.posicion[0] + 0.1, p.posicion[1] - 0.15, p.posicion[2] + 0.2]);
      expect(r.faltaM).toBeLessThan(Math.hypot(0.1, 0.15, 0.2) + 1e-6);
      for (const n of r.poses.values()) for (const x of [...n.posicion, ...n.giro]) expect(Number.isFinite(x)).toBe(true);
      m.volver();
    }
  }
});

describe('actuadores y sueltos', () => {
  it('una bisagra con motor de recorrido limitado para en su tope', () => {
    const fija = (uid: string, a: string, pa: string, b: string, pb: string): Union => ({ uid, tipo: 'fija', a: { pieza: a, punto: pa }, b: { pieza: b, punto: pb } });
    const g = grafo(
      [pieza('b', 'bloque', [0, 0.25, 0]), pieza('m', 'bisagra-motor', [0, 0.625, 0]), pieza('c', 'bloque', [0, 1, 0])],
      [fija('u', 'b', 'y+', 'm', 'base'), fija('w', 'm', 'salida', 'c', 'y-')],
    );
    const [min, max] = def('bisagra-motor')!.actuador!.recorrido;
    const m = new Mecanismo({ ...g, anclaBanco: 'b' }, def);
    const a = (grados: number): Vec3 => [0.25 * Math.sin((grados * Math.PI) / 180), 1, 0.25 * Math.cos((grados * Math.PI) / 180)];
    expect(m.libertad('c')).toEqual({ total: 1, giros: 1, avances: 0 });
    m.agarrar('c', a(0));
    let r = m.arrastrar(a(0));
    for (let x = 10; x <= Math.min(max + 30, 170); x += 10) r = m.arrastrar(a(x));
    const giro = (giroDe(g, r.poses, 'c', [0, 1, 0]) * 180) / Math.PI;
    expect(giro).toBeCloseTo(Math.min(max, 170), 1);
    if (max < 170) expect(r.tope).toBe('m');
    expect(min).toBeLessThanOrEqual(0);
  });
  it('una pieza sin unir tiene 6 maneras de moverse, y va adonde se la lleve', () => {
    const m = new Mecanismo(grafo([pieza('a', 'bloque', [0, 0, 0], { material: 'acero' }), pieza('s', 'bloque', [3, 0, 0], { material: 'madera' })]), def, { fijo: 'a' });
    expect(m.libertad('s')).toEqual({ total: 6, giros: 3, avances: 3 });
    m.agarrar('s', [3, 0, 0]);
    expect(m.arrastrar([3.2, 0.5, 0]).llega).toBe(true);
  });
});

it('es rápido: una vuelta del motor chico, 60 movimientos del dedo', () => {
  const g = conVolante(motorAMano());
  const m = new Mecanismo(g, def);
  const v = g.piezas.find((p) => p.uid === UIDS.volante)!.posicion;
  m.agarrar(UIDS.volante, [v[0], v[1] + 0.07, v[2]]);
  const t = performance.now();
  for (let i = 1; i <= 60; i++) m.arrastrar([v[0], v[1] + 0.07 * Math.cos(i * 0.105), v[2] + 0.07 * Math.sin(i * 0.105)]);
  expect((performance.now() - t) / 60).toBeLessThan(16);
});
