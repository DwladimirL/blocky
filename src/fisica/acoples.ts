// Nodo `simulacion-fisica` (BL-MEC parte 2, D-40): acopla el giro (o el avance) de dos cuerpos por una relación, sin dientes que choquen.
// Cada acople es una restricción de velocidad entre dos «ejes»: el giro de un cuerpo respecto de su soporte alrededor de su eje (revoluta), o su avance a lo
// largo de su guía (prismática). En cada paso, antes de `world.step()`, se aplica el impulso que deja vel(b) = relación × vel(a), repartido entre los cuatro
// cuerpos con su masa efectiva (lo que empuja un lado lo frena el otro: el par pasa a la carga). Una corrección de posición (Baumgarte) mantiene el ángulo
// acumulado de b en relación × el de a: el reloj no se desfasa con el tiempo. El impulso se limita con el par que aguantan los dientes (D-17: patina, no se rompe).
// F6 (D-50, D-64): un escape regula su propio eje con la misma restricción, contra su soporte: lo deja girar un diente por período del péndulo, ni más ni menos,
// y por sus engranajes arrastra al resto. Con más carga de la que sostiene, se para (no se pone al día después) y no se rompe.
import RAPIER from '@dimforge/rapier3d-compat';
import { Quaternion, Vector3 } from 'three';
import { GRAVEDAD_PENDULO_MS2, periodoPenduloS, type DefinicionPieza } from '../contratos/catalogo';
import type { Telemetria } from '../contratos/fisica';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import { escapeDePieza } from '../vehiculo/acoples';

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

/** Un escape (F6): la pieza `uid` gira sobre `eje` respecto de su soporte, un diente de su rueda de escape por cada período del péndulo. */
export interface EntradaEscape {
  uid: string;
  eje: EjeAcople;
  /** Largo del péndulo (m) y dientes de la rueda de escape, ya dentro de `RANGOS_ESCAPE`. */
  largoPenduloM: number;
  dientes: number;
  /** El par que sostiene el escape, en N·m: con más carga, el reloj se para. */
  parMaxNm: number;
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

/** wᵀ·I⁻¹·w del cuerpo (su inercia inversa en el mundo) para una dirección angular w. */
function masaAngular(c: RAPIER.RigidBody, w: Vector3): number {
  const I = c.effectiveWorldInvInertia();
  const Iw = new Vector3(I.m11 * w.x + I.m12 * w.y + I.m13 * w.z, I.m12 * w.x + I.m22 * w.y + I.m23 * w.z, I.m13 * w.x + I.m23 * w.y + I.m33 * w.z);
  return w.dot(Iw);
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

interface Escape {
  uid: string;
  m: Medidor;
  largoPenduloM: number;
  dientes: number;
  parMaxNm: number;
  cero: number;
  /** Adónde debería haber llegado el eje (rad, desde el cero): crece 2π ÷ (dientes × T) por segundo; si el eje se queda atrás, lo espera (no se pone al día). */
  objetivo: number;
  periodoS: number;
  /** Lo más lejos que llegó el eje (rad, desde el cero): de ahí no retrocede. */
  tope: number;
  error: number;
  impulso: number;
  parado: boolean;
}

/** Cuántas veces el par que sostiene un escape aguantan sus paletas al frenar: la rueda no se deja llevar ni hacia atrás ni más rápido. */
const TRABA_ESCAPE = 10;

/** Cuánto puede retroceder el eje de lo más lejos que llegó antes de que las paletas lo traben, en dientes. */
const MARGEN_TRABA_DIENTES = 0.1;

/** Cuánto puede quedarse atrás (o adelante) el eje de su objetivo antes de contar como parado, en dientes. */
const HOLGURA_DIENTES = 0.5;

export class Acoples {
  private readonly items: Acople[];
  private readonly escapes: Escape[];

  constructor(entradas: EntradaAcople[], escapes: EntradaEscape[] = []) {
    this.escapes = [];
    this.agregarEscapes(escapes);
    this.items = entradas.map((e) => {
      const a = new Medidor(e.a);
      const b = new Medidor(e.b);
      return { uid: e.uid, a, b, relacion: e.relacion, esfuerzoMaxB: e.esfuerzoMaxB, ...(e.perfil ? { perfil: e.perfil } : {}), ceroA: a.posicion(), ceroB: b.posicion(), error: 0, impulso: 0 };
    });
  }

  /** Suma escapes (F6). Cuentan desde ahora: el giro de su eje empieza en 0. */
  agregarEscapes(escapes: EntradaEscape[]): void {
    for (const e of escapes) {
      const m = new Medidor(e.eje);
      const periodoS = periodoPenduloS(e.largoPenduloM);
      this.escapes.push({ uid: e.uid, m, largoPenduloM: e.largoPenduloM, dientes: e.dientes, parMaxNm: e.parMaxNm, cero: m.posicion(), objetivo: 0, periodoS, tope: 0, error: 0, impulso: 0, parado: false });
    }
  }

  get cuantos(): number {
    return this.items.length;
  }

  get cuantosEscapes(): number {
    return this.escapes.length;
  }

  /**
   * Aplica los impulsos del paso (antes de `world.step()`): primero los escapes (fijan el paso del reloj), después los acoples (lo llevan al resto del tren).
   * `gravedadMs2`: la del escenario, para el período de los péndulos (por defecto, la de la Tierra).
   */
  aplicar(dt: number, gravedadMs2: number = GRAVEDAD_PENDULO_MS2): void {
    for (const e of this.escapes) this.aplicarEscape(e, dt, gravedadMs2);
    this.aplicarAcoples(dt);
  }

  private aplicarEscape(e: Escape, dt: number, g: number): void {
    const T = periodoPenduloS(e.largoPenduloM, g);
    if (!(T > 0)) return;
    e.periodoS = T;
    const paso = (2 * Math.PI) / e.dientes;
    const omega = paso / T;
    const pos = e.m.posicion() - e.cero;
    // Más atrás (o adelante) que la holgura: el escape no lo alcanza; el objetivo espera al eje y el reloj queda parado, sin ponerse al día después.
    const holgura = HOLGURA_DIENTES * paso;
    e.parado = Math.abs(pos - e.objetivo) > holgura;
    if (pos < e.objetivo - holgura) e.objetivo = pos + holgura;
    else if (pos > e.objetivo + holgura) e.objetivo = pos - holgura;
    e.error = pos - e.objetivo;
    let vel = 0;
    let k = 0;
    const filas = e.m.filas(1).filter((f) => f.cuerpo.isDynamic());
    for (const f of filas) {
      vel += f.ang.dot(aV(f.cuerpo.angvel()));
      k += masaAngular(f.cuerpo, f.ang);
    }
    if (!(k > 1e-12)) return;
    // Empuja hacia adelante con el par que sostiene; frena (las paletas traban la rueda) con `TRABA_ESCAPE` veces ese par.
    const empuje = e.parMaxNm * dt;
    let lambda = Math.max(-TRABA_ESCAPE * empuje, Math.min(empuje, -(vel - omega + (BAUMGARTE / dt) * e.error) / k));
    // Hacia atrás no se deja llevar: si la carga lo hizo retroceder más de `MARGEN_TRABA_DIENTES` de lo más lejos que llegó, las paletas lo traban (con
    // `TRABA_ESCAPE` veces su par). El margen evita que el temblor de cada paso empuje el eje hacia adelante (un trinquete que rectifica el ruido).
    e.tope = Math.max(e.tope, pos);
    const traba = e.tope - MARGEN_TRABA_DIENTES * paso;
    if (pos < traba) {
      const velTraba = (BAUMGARTE / dt) * (traba - pos);
      if (vel + lambda * k < velTraba) lambda = Math.min(TRABA_ESCAPE * empuje, (velTraba - vel) / k);
    }
    e.impulso = lambda;
    // El objetivo del paso siguiente: un paso más de giro.
    e.objetivo += omega * dt;
    for (const f of filas) f.cuerpo.applyTorqueImpulse(rv(f.ang.clone().multiplyScalar(lambda)), true);
  }

  private aplicarAcoples(dt: number): void {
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
        k += f.lin.x * f.lin.x * im.x + f.lin.y * f.lin.y * im.y + f.lin.z * f.lin.z * im.z + masaAngular(c, f.ang);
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

  /** Lo que el banco muestra de cada escape (`Telemetria.escapesBanco`): su período en este paso (s) y cuántos dientes avanzó desde que empezó la prueba. */
  escapesBanco(): NonNullable<Telemetria['escapesBanco']> {
    return this.escapes.map((e) => ({ uid: e.uid, periodoS: e.periodoS, dientesAvanzados: Math.max(0, Math.floor((e.m.posicion() - e.cero) / ((2 * Math.PI) / e.dientes) + 1e-9)) }));
  }

  /** Para pruebas: giro acumulado de cada escape (rad), su desfase con el objetivo (rad), el impulso del último paso (N·m·s) y si está parado por carga. */
  estadosEscapes(): { uid: string; pos: number; error: number; impulso: number; parado: boolean; periodoS: number }[] {
    return this.escapes.map((e) => ({ uid: e.uid, pos: e.m.posicion() - e.cero, error: e.error, impulso: e.impulso, parado: e.parado, periodoS: e.periodoS }));
  }

  /** Para pruebas y para el banco: posición acumulada de cada lado y el error. */
  estados(): { uid: string; posA: number; posB: number; error: number; impulso: number }[] {
    return this.items.map((it) => ({ uid: it.uid, posA: it.a.posicion() - it.ceroA, posB: it.b.posicion() - it.ceroB, error: it.error, impulso: it.impulso }));
  }
}

/**
 * Los escapes del grafo (F6): cada pieza con `acople.escape`, con el escape ajustado de la pieza (recortado a `RANGOS_ESCAPE`) y el eje de su junta.
 * `ejeDe(uid, ejePieza)` da la junta que deja girar a la pieza sobre su eje (la misma búsqueda que para los acoples); una pieza sin esa junta no regula nada.
 * Devuelve también los avisos de los escapes recortados, para mostrarlos una vez.
 */
export function entradasEscape(
  grafo: GrafoVehiculo,
  def: (tipo: string) => DefinicionPieza | undefined,
  ejeDe: (uid: string, ejePieza: Vector3) => EjeAcople | null,
): { escapes: EntradaEscape[]; avisos: string[] } {
  const escapes: EntradaEscape[] = [];
  const avisos: string[] = [];
  for (const p of grafo.piezas) {
    const d = def(p.tipo);
    const e = d && escapeDePieza(p, d);
    if (!d || !e) continue;
    if (e.aviso) avisos.push(e.aviso);
    const eje = ejeDe(p.uid, e.ejePieza);
    if (!eje) continue;
    escapes.push({ uid: p.uid, eje, largoPenduloM: e.escape.largoPenduloM, dientes: e.escape.dientes, parMaxNm: d.acople!.parMaxNm });
  }
  return { escapes, avisos };
}
