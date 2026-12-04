// Nodo `simulacion-fisica` (BL-MEC parte 2, D-40): acopla el giro (o el avance) de dos cuerpos por una relación, sin dientes que choquen.
// Cada acople es una restricción de velocidad entre dos «ejes»: el giro de un cuerpo respecto de su soporte alrededor de su eje (revoluta), o su avance a lo
// largo de su guía (prismática). En cada paso, antes de `world.step()`, se aplica el impulso que deja vel(b) = relación × vel(a), repartido entre los cuatro
// cuerpos con su masa efectiva (lo que empuja un lado lo frena el otro: el par pasa a la carga). Una corrección de posición (Baumgarte) mantiene el ángulo
// acumulado de b en relación × el de a: el reloj no se desfasa con el tiempo. El impulso se limita con el par que aguantan los dientes (D-17: patina, no se rompe).
import RAPIER from '@dimforge/rapier3d-compat';
import { Quaternion, Vector3 } from 'three';

/** Un eje de un acople: `cuerpo` gira (o desliza) respecto de `otro` sobre `eje`, que en el marco de los cuerpos es el del vehículo (todos nacen con el mismo giro). */
export interface EjeAcople {
  cuerpo: RAPIER.RigidBody;
  otro: RAPIER.RigidBody;
  /** Unitario, en el marco del vehículo (= marco local de los dos cuerpos). */
  eje: Vector3;
  /** Un punto del eje, en el marco del vehículo (para el avance de una prismática). */
  ancla: Vector3;
  desliza: boolean;
}

export interface EntradaAcople {
  uid: string;
  a: EjeAcople;
  b: EjeAcople;
  /** Cuánto se mueve b por cada unidad de a, medidos sobre sus `eje` (rad/rad, m/rad o rad/m). */
  relacion: number;
  /** El esfuerzo máximo del acople del lado de b (N·m si gira, N si desliza). */
  esfuerzoMaxB: number;
  /** Solo leva (parte 3): b va a `amplitudM · (cos(θa + fase) − cos fase)`; la relación de cada paso es su derivada. */
  perfil?: { amplitudM: number; fase: number };
}

/** Fracción del error de posición que se corrige en cada paso. */
const BAUMGARTE = 0.2;

const aV = (r: { x: number; y: number; z: number }) => new Vector3(r.x, r.y, r.z);
const aQ = (r: { x: number; y: number; z: number; w: number }) => new Quaternion(r.x, r.y, r.z, r.w);
const rv = (x: Vector3): RAPIER.Vector3 => new RAPIER.Vector3(x.x, x.y, x.z);

/** Lo que un eje aporta a un cuerpo en la restricción: dirección lineal y angular (J). */
interface Fila {
  cuerpo: RAPIER.RigidBody;
  lin: Vector3;
  ang: Vector3;
}

/** Estado de un eje: su posición acumulada (rad o m, sin saltos de ±π). */
class Medidor {
  private previo = 0;
  private vueltas = 0;
  constructor(readonly e: EjeAcople) {}

  /** Ángulo (rad, acumulado) o avance (m) de `cuerpo` respecto de `otro`. */
  posicion(): number {
    const qo = aQ(this.e.otro.rotation());
    const qoInv = qo.clone().invert();
    if (this.e.desliza) {
      const d = aV(this.e.cuerpo.translation()).sub(aV(this.e.otro.translation())).applyQuaternion(qoInv);
      return d.dot(this.e.eje);
    }
    const rel = qoInv.multiply(aQ(this.e.cuerpo.rotation()));
    const giro = 2 * Math.atan2(rel.x * this.e.eje.x + rel.y * this.e.eje.y + rel.z * this.e.eje.z, rel.w);
    // El cuaternión puede cambiar de signo (doble cubrimiento): el salto entre pasos se lleva a (−π, π].
    let delta = giro - this.previo;
    delta -= 2 * Math.PI * Math.round(delta / (2 * Math.PI));
    this.previo = giro;
    this.vueltas += delta;
    return this.vueltas;
  }

  /** Las filas de la restricción para este eje, con un factor (1 en b, −relación en a). */
  filas(factor: number): Fila[] {
    const n = this.e.eje.clone().applyQuaternion(aQ(this.e.otro.rotation()));
    if (!this.e.desliza) {
      return [
        { cuerpo: this.e.cuerpo, lin: new Vector3(), ang: n.clone().multiplyScalar(factor) },
        { cuerpo: this.e.otro, lin: new Vector3(), ang: n.clone().multiplyScalar(-factor) },
      ];
    }
    const p = this.e.ancla.clone().applyQuaternion(aQ(this.e.otro.rotation())).add(aV(this.e.otro.translation()));
    const rc = p.clone().sub(aV(this.e.cuerpo.worldCom()));
    const ro = p.clone().sub(aV(this.e.otro.worldCom()));
    return [
      { cuerpo: this.e.cuerpo, lin: n.clone().multiplyScalar(factor), ang: rc.cross(n).multiplyScalar(factor) },
      { cuerpo: this.e.otro, lin: n.clone().multiplyScalar(-factor), ang: ro.cross(n).multiplyScalar(-factor) },
    ];
  }
}

interface Acople {
  uid: string;
  a: Medidor;
  b: Medidor;
  relacion: number;
  esfuerzoMaxB: number;
  perfil?: { amplitudM: number; fase: number };
  /** Posición de cada lado al empezar (siempre 0: los cuerpos nacen juntos; se guarda por si un día no). */
  ceroA: number;
  ceroB: number;
  /** Último error de posición (rad o m del lado de b), para las pruebas y el panel. */
  error: number;
  /** Impulso del último paso, en N·m·s o N·s del lado de b. */
  impulso: number;
}

export class Acoples {
  private readonly items: Acople[];

  constructor(entradas: EntradaAcople[]) {
    this.items = entradas.map((e) => {
      const a = new Medidor(e.a);
      const b = new Medidor(e.b);
      return { uid: e.uid, a, b, relacion: e.relacion, esfuerzoMaxB: e.esfuerzoMaxB, ...(e.perfil ? { perfil: e.perfil } : {}), ceroA: a.posicion(), ceroB: b.posicion(), error: 0, impulso: 0 };
    });
  }

  get cuantos(): number {
    return this.items.length;
  }

  /** Aplica los impulsos del paso (antes de `world.step()`). */
  aplicar(dt: number): void {
    for (const it of this.items) {
      // Con perfil (leva), la relación cambia con el giro: es la pendiente del perfil donde está ahora la leva.
      const thetaA = it.a.posicion() - it.ceroA;
      if (it.perfil) it.relacion = -it.perfil.amplitudM * Math.sin(thetaA + it.perfil.fase);
      const filas = [...it.b.filas(1), ...it.a.filas(-it.relacion)];
      // Junta las filas de un mismo cuerpo (dos engranajes en el mismo soporte) y quita las de cuerpos que no se mueven.
      const porCuerpo = new Map<number, Fila>();
      for (const f of filas) {
        if (!f.cuerpo.isDynamic()) continue;
        const prev = porCuerpo.get(f.cuerpo.handle);
        if (prev) prev.lin.add(f.lin), prev.ang.add(f.ang);
        else porCuerpo.set(f.cuerpo.handle, { cuerpo: f.cuerpo, lin: f.lin.clone(), ang: f.ang.clone() });
      }
      let vel = 0;
      let k = 0;
      for (const f of porCuerpo.values()) {
        const c = f.cuerpo;
        vel += f.lin.dot(aV(c.linvel())) + f.ang.dot(aV(c.angvel()));
        const im = aV(c.effectiveInvMass());
        const I = c.effectiveWorldInvInertia();
        const w = f.ang;
        const Iw = new Vector3(I.m11 * w.x + I.m12 * w.y + I.m13 * w.z, I.m12 * w.x + I.m22 * w.y + I.m23 * w.z, I.m13 * w.x + I.m23 * w.y + I.m33 * w.z);
        k += f.lin.x * f.lin.x * im.x + f.lin.y * f.lin.y * im.y + f.lin.z * f.lin.z * im.z + w.dot(Iw);
      }
      if (!(k > 1e-12)) continue;
      const objetivoB = it.perfil ? it.perfil.amplitudM * (Math.cos(thetaA + it.perfil.fase) - Math.cos(it.perfil.fase)) : it.relacion * thetaA;
      it.error = it.b.posicion() - it.ceroB - objetivoB;
      const max = it.esfuerzoMaxB * dt;
      const lambda = Math.max(-max, Math.min(max, -(vel + (BAUMGARTE / dt) * it.error) / k));
      it.impulso = lambda;
      for (const f of porCuerpo.values()) {
        if (f.lin.lengthSq() > 0) f.cuerpo.applyImpulse(rv(f.lin.clone().multiplyScalar(lambda)), true);
        f.cuerpo.applyTorqueImpulse(rv(f.ang.clone().multiplyScalar(lambda)), true);
      }
    }
  }

  /** Para pruebas y para el banco: posición acumulada de cada lado y el error. */
  estados(): { uid: string; posA: number; posB: number; error: number; impulso: number }[] {
    return this.items.map((it) => ({ uid: it.uid, posA: it.a.posicion() - it.ceroA, posB: it.b.posicion() - it.ceroB, error: it.error, impulso: it.impulso }));
  }
}
