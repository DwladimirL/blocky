// D-40 · prueba de deriva de engranajes (REF-4). Cuatro ejes, cada uno en una unión revoluta con motor de velocidad;
// el eje 0 va a ritmo fijo y cada eje siguiente se fija en cada paso a relación × giro del anterior (1:2, 2:3, 1:4).
// Se mide cuánto se aparta cada eje de la relación teórica tras 10 minutos simulados a paso fijo (1/60 s).
import { beforeAll, describe, expect, it } from 'vitest';
import RAPIER from '@dimforge/rapier3d-compat';
import { iniciarRapier } from './ayudas';

const RELACIONES = [1 / 2, 2 / 3, 1 / 4];
const RPM_EJE_0 = 60;
const PASOS = 60 * 600;

interface Medida {
  readonly desfaseGrados: readonly number[];
  readonly acumuladoGrados: readonly number[];
  readonly milisegundos: number;
}

function medir(conCorreccion: boolean): Medida {
  const t0 = performance.now();
  const mundo = new RAPIER.World(new RAPIER.Vector3(0, 0, 0));
  mundo.timestep = 1 / 60;
  const suelo = mundo.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  const n = RELACIONES.length + 1;
  const cuerpos: RAPIER.RigidBody[] = [];
  const juntas: RAPIER.RevoluteImpulseJoint[] = [];
  for (let i = 0; i < n; i++) {
    const b = mundo.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(i * 0.6, 0, 0).setAngularDamping(0));
    mundo.createCollider(
      RAPIER.ColliderDesc.cylinder(0.05, 0.25 / (i + 1)).setRotation({ x: Math.SQRT1_2, y: 0, z: 0, w: Math.SQRT1_2 }).setDensity(100).setCollisionGroups(0),
      b,
    );
    const junta = mundo.createImpulseJoint(
      RAPIER.JointData.revolute(new RAPIER.Vector3(0, 0, 0), new RAPIER.Vector3(i * 0.6, 0, 0), new RAPIER.Vector3(0, 0, 1)),
      b,
      suelo,
      true,
    ) as RAPIER.RevoluteImpulseJoint;
    cuerpos.push(b);
    juntas.push(junta);
  }
  const omega0 = (RPM_EJE_0 * 2 * Math.PI) / 60;
  const acumulado = new Array<number>(n).fill(0);
  const previo = cuerpos.map((c) => ({ ...c.rotation() }));
  const R = [1];
  for (const r of RELACIONES) R.push(R[R.length - 1]! * r);
  for (let k = 0; k < PASOS; k++) {
    juntas[0]!.configureMotorVelocity(-omega0, 1e4);
    for (let i = 1; i < n; i++) {
      let objetivo = -RELACIONES[i - 1]! * cuerpos[i - 1]!.angvel().z;
      if (conCorreccion) objetivo -= 10 * (RELACIONES[i - 1]! * acumulado[i - 1]! - acumulado[i]!);
      juntas[i]!.configureMotorVelocity(objetivo, 1e4);
    }
    mundo.step();
    for (let i = 0; i < n; i++) {
      const r = cuerpos[i]!.rotation();
      const p = previo[i]!;
      const dw = r.w * p.w + r.x * p.x + r.y * p.y + r.z * p.z;
      const dz = r.z * p.w - r.w * p.z + r.x * p.y - r.y * p.x;
      acumulado[i]! += 2 * Math.atan2(dz, dw);
      previo[i] = { x: r.x, y: r.y, z: r.z, w: r.w };
    }
  }
  const aGrados = (rad: number): number => (rad * 180) / Math.PI;
  return {
    desfaseGrados: acumulado.map((a, i) => aGrados(a - R[i]! * acumulado[0]!)),
    acumuladoGrados: acumulado.map(aGrados),
    milisegundos: performance.now() - t0,
  };
}

describe('deriva de engranajes (D-40)', () => {
  beforeAll(async () => {
    await iniciarRapier();
  });

  it('sin corrección, tras 10 min el desfase de cada eje frente a la relación teórica es pequeño y se mide', () => {
    const m = medir(false);
    // eje 0 gira 60 rpm: 216 000° en 10 min; se mide frente al giro real del eje 0
    expect(Math.abs(m.acumuladoGrados[0]!)).toBeGreaterThan(215_000);
    expect(m.desfaseGrados[0]).toBeCloseTo(0, 6);
    for (const d of m.desfaseGrados) expect(Math.abs(d)).toBeLessThan(5);
    expect(m.milisegundos).toBeLessThan(30_000);
    console.log(`deriva sin corregir (°): ${m.desfaseGrados.map((d) => d.toFixed(3)).join(' | ')} · ${m.milisegundos.toFixed(0)} ms`);
  });

  it('con corrección de fase la deriva cae por debajo de una décima de grado', () => {
    const m = medir(true);
    for (const d of m.desfaseGrados) expect(Math.abs(d)).toBeLessThan(0.1);
    console.log(`deriva corregida (°): ${m.desfaseGrados.map((d) => d.toFixed(3)).join(' | ')} · ${m.milisegundos.toFixed(0)} ms`);
  });
});
