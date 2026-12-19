// Nodo `cinta-transportadora` (F12, BL-T12-CINTA, D-96/D-106/D-108/D-109): mueve lo que se apoya sobre una cinta como si su superficie corriera.
// Rapier 0.21 no deja modificar contactos ni poner velocidad de superficie (RD-58), así que la cinta hace ella la fricción: a su collider se le pone fricción 0
// con la regla `Min` (Rapier usa la regla de mayor valor de las dos, y `Min` gana a `Average`, la de todas las piezas: el par queda con fricción 0), y en cada paso,
// a cada cuerpo que toca su cara de arriba, le da un impulso tangente que lo lleva hacia la velocidad de la lona, acotado por μ · impulso normal del contacto
// (`contactImpulse`, RD-60) y por lo que falta para llegar (masa · diferencia de velocidad: nunca pasa de largo). El mismo código sirve para la pieza del taller y
// para el elemento `cinta` del mundo. No importa `simulacion.ts` (D-108): el cierre de F12 crea `CintasFisica` con `?f12` y llama `antesDelPaso()` justo antes
// de `mundo.step()` (lee los contactos que resolvió el paso anterior). Sin la bandera no se crea, y la cinta pesa y choca como una pieza más (queda quieta).
import RAPIER from '@dimforge/rapier3d-compat';
import type { CintaPieza } from '../contratos/catalogo';
import { combinarCoeficientes, REGLA_FRICCION } from '../contratos/catalogo';
import type { Vec3 } from '../contratos/comunes';
import type { ElementoMundo } from '../contratos/mundo';
import { elementoBienFormado, FRICCION_MAX_ELEMENTO } from '../contratos/mundo';
import type { PiezaColocada } from '../contratos/vehiculo';
import { aplicarContacto, contactoDeElemento } from './contacto';
import { cuaternionDeGrados, GRUPO_OBJETOS } from './objetos';

/** Coseno del ángulo máximo entre la normal del contacto y el +Y de la cinta para que cuente como «apoyado encima» (45°). Lo que toca un costado no corre. */
export const COS_APOYO_ENCIMA = Math.SQRT1_2;
/** Por debajo de esta diferencia de velocidad, en m/s, el cuerpo ya va con la lona: no se empuja. */
export const DIFERENCIA_MINIMA_MS = 1e-4;

type V = { x: number; y: number; z: number };
const v3 = (x: number, y: number, z: number): V => ({ x, y, z });
const resta = (a: V, b: V): V => v3(a.x - b.x, a.y - b.y, a.z - b.z);
const suma = (a: V, b: V): V => v3(a.x + b.x, a.y + b.y, a.z + b.z);
const por = (a: V, k: number): V => v3(a.x * k, a.y * k, a.z * k);
const punto = (a: V, b: V): number => a.x * b.x + a.y * b.y + a.z * b.z;
const cruz = (a: V, b: V): V => v3(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
const largo = (a: V): number => Math.sqrt(punto(a, a));
/** La parte de `a` perpendicular a la normal unitaria `n` (la tangente al contacto). */
const tangente = (a: V, n: V): V => resta(a, por(n, punto(a, n)));

/** Gira el vector `v` con el cuaternión `q`. Pura. */
export function girar(v: V, q: { x: number; y: number; z: number; w: number }): V {
  const u = v3(q.x, q.y, q.z);
  const t = por(cruz(u, v), 2);
  return suma(suma(v, por(t, q.w)), cruz(u, t));
}

/**
 * El impulso tangente que la lona da a un cuerpo en un paso, en N·s, como vector del mundo. `diferenciaMs` es la velocidad del cuerpo menos la de la lona, ya en el
 * plano del contacto. Va contra la diferencia y su tamaño es el menor de μ · impulso normal (lo que la fricción alcanza) y masa · |diferencia| (lo que falta para
 * llegar: no pasa de largo). Sin diferencia, sin masa, sin μ o sin contacto, cero. Pura.
 */
export function impulsoDeCinta(diferenciaMs: Vec3, masaKg: number, mu: number, impulsoNormalNs: number): Vec3 {
  const d = v3(...diferenciaMs);
  const l = largo(d);
  if (!(l > DIFERENCIA_MINIMA_MS) || !(masaKg > 0) || !(mu > 0) || !(impulsoNormalNs > 0)) return [0, 0, 0];
  const j = Math.min(mu * impulsoNormalNs, masaKg * l);
  return [(-d.x / l) * j || 0, (-d.y / l) * j || 0, (-d.z / l) * j || 0];
}

/** μ del par lona–cuerpo con la regla del contrato (promedio, D-107): la fricción de la lona y la del collider que se apoya. Pura. */
export function friccionDelPar(friccionLona: number, friccionOtro: number): number {
  const a = Number.isFinite(friccionLona) ? Math.max(0, friccionLona) : 0;
  const b = Number.isFinite(friccionOtro) ? Math.max(0, friccionOtro) : 0;
  return combinarCoeficientes(a, b, REGLA_FRICCION);
}

/** La velocidad con que corre una cinta colocada, o el motivo por el que no se puede decir (sale «—» en pantalla, nunca 0). Pura. */
export type VelocidadCinta = { ok: true; velocidadMs: number } | { ok: false; motivo: string };

/**
 * La velocidad de la lona de una pieza colocada: la suya (`PiezaColocada.cinta.velocidadMs`, acotada al rango de su definición) o la `porDefectoMs` de su
 * definición. Si la definición no es una cinta, o la velocidad no es un número, el motivo. Pura.
 */
export function velocidadDeCinta(pieza: Pick<PiezaColocada, 'cinta'>, def: { cinta?: CintaPieza } | undefined): VelocidadCinta {
  if (!def?.cinta) return { ok: false, motivo: 'la pieza no es una cinta' };
  const propia = pieza.cinta?.velocidadMs;
  if (propia !== undefined && !(typeof propia === 'number' && Number.isFinite(propia))) return { ok: false, motivo: 'la velocidad de la cinta no es un número' };
  const v = propia ?? def.cinta.porDefectoMs;
  if (!Number.isFinite(v)) return { ok: false, motivo: 'la velocidad de la cinta no es un número' };
  const [min, max] = def.cinta.velocidadMs;
  return { ok: true, velocidadMs: Math.min(max, Math.max(min, v)) };
}

/** El texto corto de la velocidad de una cinta para la placa: «1,0 m/s ▸», «−1,0 m/s ◂ (atrás)», «0,0 m/s (quieta)», o «—» con el motivo. Pura. */
export function textoVelocidadCinta(v: VelocidadCinta): string {
  if (!v.ok) return `— (${v.motivo})`;
  const t = `${v.velocidadMs < 0 ? '−' : ''}${Math.abs(v.velocidadMs).toFixed(1).replace('.', ',')} m/s`;
  if (Math.abs(v.velocidadMs) < 0.05) return `${t} (quieta)`;
  return v.velocidadMs > 0 ? `${t} ▸` : `${t} ◂ (atrás)`;
}

/** Lo que una cinta lleva encima en este paso, para la placa de la prueba («la caja va a 0,9 m/s»). */
export interface LlevadoPorCinta {
  /** Handle del collider de Rapier que se apoya. */
  collider: number;
  /** Velocidad del cuerpo a lo largo de la lona (+ en el sentido de +Z de la cinta), en m/s, relativa a la cinta. */
  velocidadMs: number;
  /** El impulso tangente que le dio la lona este paso, en N·s. */
  impulsoNs: number;
  /** true si la fricción no alcanzó para llevarlo a la velocidad de la lona en este paso (patina). */
  patina: boolean;
}

export interface LecturaCinta {
  id: string;
  velocidadMs: number;
  llevados: LlevadoPorCinta[];
}

interface CintaRegistrada {
  id: string;
  collider: RAPIER.Collider;
  velocidadMs: number;
  friccion: number;
  lectura: LecturaCinta;
}

/**
 * Las cintas de una prueba. `agregar` toma un collider ya creado (de una pieza del vehículo o de un elemento del mundo) y le quita la fricción de Rapier;
 * `antesDelPaso` da los impulsos. Trabaja solo sobre el mundo de la prueba (D-11).
 */
export class CintasFisica {
  private readonly cintas = new Map<string, CintaRegistrada>();

  constructor(private readonly mundo: RAPIER.World) {}

  /**
   * Suma una cinta. `velocidadMs` a lo largo del +Z local del collider (negativa, al revés); `friccion` es la μ de la lona (la del material de la pieza o la del
   * elemento). Llamar después de `aplicarContacto` (contacto.ts): deja el collider con fricción 0 y regla `Min`.
   */
  agregar(id: string, collider: RAPIER.Collider, velocidadMs: number, friccion: number): void {
    collider.setFriction(0);
    collider.setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min);
    const v = Number.isFinite(velocidadMs) ? velocidadMs : 0;
    this.cintas.set(id, { id, collider, velocidadMs: v, friccion: Number.isFinite(friccion) ? Math.max(0, friccion) : 0, lectura: { id, velocidadMs: v, llevados: [] } });
  }

  /** Cambia la velocidad de una cinta ya sumada (desde la lógica o el panel en la prueba). Un valor no numérico se ignora. */
  cambiarVelocidad(id: string, velocidadMs: number): void {
    const c = this.cintas.get(id);
    if (c && Number.isFinite(velocidadMs)) (c.velocidadMs = velocidadMs), (c.lectura.velocidadMs = velocidadMs);
  }

  quitar(id: string): void {
    this.cintas.delete(id);
  }

  /**
   * La μ de la lona si `collider` es una cinta sumada (su collider de Rapier queda con fricción 0: la lona la hace la cinta); `undefined` si no lo es. La lee la rueda
   * de rayo de la física (BL-T12-ARREGLOS, pedido de BL-T12-CONTACTO): sin esto, una rueda sobre una cinta no tenía agarre.
   */
  friccionLona(collider: RAPIER.Collider): number | undefined {
    for (const c of this.cintas.values()) if (c.collider.handle === collider.handle) return c.friccion;
    return undefined;
  }

  get cantidad(): number {
    return this.cintas.size;
  }

  /** Lo que lleva cada cinta tras el último `antesDelPaso`. */
  lecturas(): LecturaCinta[] {
    return [...this.cintas.values()].map((c) => c.lectura);
  }

  /**
   * Justo antes de `mundo.step()`: para cada cinta y cada cuerpo dinámico que toca su cara de arriba, el impulso de `impulsoDeCinta` con el impulso normal
   * que resolvió el paso anterior. El impulso cambia la velocidad ya y el paso que sigue lo reparte con el resto de los contactos (una caja apilada sobre otra
   * recibe su parte por la fricción entre las dos en el mismo paso, así la pila no acelera de más). Si la cinta es de un cuerpo dinámico (una pieza del
   * vehículo), la lona lo empuja a él al revés (tercera ley). Un cuerpo dormido sobre una cinta que corre se despierta.
   */
  antesDelPaso(): void {
    for (const c of this.cintas.values()) {
      c.lectura.llevados = [];
      if (!c.collider.isValid()) continue;
      const cuerpoCinta = c.collider.parent();
      const q = c.collider.rotation();
      const arriba = girar(v3(0, 1, 0), q);
      const adelante = girar(v3(0, 0, 1), q);
      this.mundo.contactPairsWith(c.collider, (otro) => {
        const cuerpo = otro.parent();
        if (!cuerpo || !cuerpo.isDynamic() || otro.isSensor()) return;
        if (cuerpo.isSleeping()) {
          if (Math.abs(c.velocidadMs) > DIFERENCIA_MINIMA_MS) cuerpo.wakeUp();
          return;
        }
        let normalNs = 0;
        let n: V | null = null;
        let puntoSuma = v3(0, 0, 0);
        let puntos = 0;
        this.mundo.contactPair(c.collider, otro, (m, volteado) => {
          const k = m.numSolverContacts();
          if (k === 0) return;
          const nm = m.normal();
          // La normal de Rapier sale del primer collider del par; `volteado` dice que el primero es `otro`. Se deja apuntando de la cinta hacia el otro.
          const nn = volteado ? v3(-nm.x, -nm.y, -nm.z) : v3(nm.x, nm.y, nm.z);
          for (let i = 0; i < m.numContacts(); i++) normalNs += Math.max(0, m.contactImpulse(i));
          for (let i = 0; i < k; i++) {
            const p = m.solverContactPoint(i);
            if (p) (puntoSuma = suma(puntoSuma, p)), puntos++;
          }
          n = n ? suma(n, nn) : nn;
        });
        if (!n || puntos === 0 || !(normalNs > 0)) return;
        const ln = largo(n);
        if (!(ln > 0)) return;
        const normal = por(n, 1 / ln);
        if (punto(normal, arriba) < COS_APOYO_ENCIMA) return;
        const p = por(puntoSuma, 1 / puntos);
        // Velocidad de la superficie en el punto: la del cuerpo de la cinta en ese punto (sobre una pieza, la del vehículo) más la de la lona, en el plano del contacto.
        let base = v3(0, 0, 0);
        if (cuerpoCinta) {
          const com = cuerpoCinta.worldCom();
          base = suma(cuerpoCinta.linvel(), cruz(cuerpoCinta.angvel(), resta(p, com)));
        }
        const lona = tangente(por(adelante, c.velocidadMs), normal);
        const objetivo = suma(tangente(base, normal), lona);
        const vCuerpo = tangente(cuerpo.linvel(), normal);
        const diferencia = resta(vCuerpo, objetivo);
        const mu = friccionDelPar(c.friccion, otro.friction());
        const j = impulsoDeCinta([diferencia.x, diferencia.y, diferencia.z], cuerpo.mass(), mu, normalNs);
        const jv = v3(...j);
        const jl = largo(jv);
        if (jl > 0) {
          cuerpo.applyImpulse(jv, true);
          if (cuerpoCinta && cuerpoCinta.isDynamic()) cuerpoCinta.applyImpulseAtPoint(por(jv, -1), p, true);
        }
        const dirLona = largo(tangente(adelante, normal)) > 0 ? por(tangente(adelante, normal), 1 / largo(tangente(adelante, normal))) : adelante;
        const relativa = resta(cuerpo.linvel(), base);
        c.lectura.llevados.push({ collider: otro.handle, velocidadMs: punto(relativa, dirLona), impulsoNs: jl, patina: jl + 1e-9 < cuerpo.mass() * largo(diferencia) });
      });
    }
  }
}

/**
 * Crea en el mundo de la prueba el cuerpo fijo de un elemento `cinta` del mundo (caja orientada con su fricción) y lo suma a `cintas`. Devuelve su collider,
 * o el motivo si el elemento no es una cinta bien armada (no se crea nada). El grupo de colisión por defecto es el de los objetos (choca con todo).
 */
export function crearCintaDeElemento(
  mundo: RAPIER.World,
  cintas: CintasFisica,
  e: ElementoMundo,
  grupoColision: number = GRUPO_OBJETOS,
): { ok: true; collider: RAPIER.Collider } | { ok: false; motivo: string } {
  if (e.tipo !== 'cinta') return { ok: false, motivo: `el elemento es ${e.tipo}, no una cinta` };
  const b = elementoBienFormado(e);
  if (!b.ok) return b;
  const giro = cuaternionDeGrados(e.rotacion);
  const cuerpo = mundo.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(...e.posicion).setRotation(giro));
  const desc = RAPIER.ColliderDesc.cuboid(e.medidas[0] / 2, e.medidas[1] / 2, e.medidas[2] / 2).setCollisionGroups(grupoColision);
  // Rebote del elemento con las reglas de contacto.ts; la fricción la pone después `agregar` (0 y `Min`): la lona la hace la cinta.
  aplicarContacto(desc, contactoDeElemento(e));
  const collider = mundo.createCollider(desc, cuerpo);
  const mu = Math.min(FRICCION_MAX_ELEMENTO, Math.max(0, e.friccion));
  cintas.agregar(e.id, collider, e.cinta!.velocidadMs, mu);
  return { ok: true, collider };
}

/** Aviso A1 (`AvisosInteraccion.md`): lo llevado va bajo esta fracción de la velocidad de la lona… */
export const FRACCION_NO_ARRASTRA = 0.5;
/** …sostenido este tiempo, en s (umbral de BL-P10). */
export const NO_ARRASTRA_SOSTENIDO_S = 1.5;

/**
 * «La cinta no arrastra: falta fricción» (A1, BL-T12-CIERRE): misma forma que `EventoObjeto` de `objetos.ts` (tipo, título, cifra y «Qué hacer»), para que la
 * banda lea uno solo. `cinta` es el id de la cinta (elemento o pieza); `collider`, el handle del que resbala; `id`, el objeto suelto que resbala si se sabe.
 */
export interface EventoCinta {
  tipo: 'cinta-no-arrastra';
  titulo: string;
  cifra: string;
  queHacer: string;
  cinta: string;
  collider?: number;
  id?: string;
  velocidadMs: number;
  lonaMs: number;
}

const coma = (x: number, dec = 1) => x.toFixed(dec).replace('.', ',');

/** El evento A1 con sus cifras (velocidades absolutas en m/s). Pura. */
export function eventoCintaNoArrastra(cinta: string, velocidadMs: number, lonaMs: number, collider?: number): EventoCinta {
  return {
    tipo: 'cinta-no-arrastra',
    titulo: 'La cinta no arrastra: falta fricción.',
    cifra: `Lo que lleva resbala: va a ${coma(Math.abs(velocidadMs))} m/s y la cinta a ${coma(Math.abs(lonaMs))} m/s.`,
    queHacer: 'Cambia la caja o la lona a Acero (fricción 0,57), o baja la velocidad de la cinta.',
    cinta,
    ...(collider !== undefined ? { collider } : {}),
    velocidadMs,
    lonaMs,
  };
}

/**
 * BL-T12-ARREGLOS (BL-F12-VIVO 5): cuánto puede faltar algo de las lecturas de su cinta, en s, sin que se reinicie su cuenta. Un cuerpo quieto sobre la lona se
 * duerme cada ~0,5 s (Rapier) y `antesDelPaso` lo despierta sin leerlo en ese paso: esa lectura vacía reiniciaba la cuenta de 1,5 s y A1 no salía nunca.
 */
export const AUSENTE_SIN_REINICIAR_S = 0.25;

/**
 * Sigue lo que llevan las cintas paso a paso: si algo va bajo `FRACCION_NO_ARRASTRA` de la lona durante `NO_ARRASTRA_SOSTENIDO_S` seguidos, sale A1 una vez por
 * cinta hasta `reiniciar`. Una cinta quieta (|v| ≈ 0) no avisa. Puro (no toca Rapier): lee `CintasFisica.lecturas()`.
 */
export class SeguidorNoArrastra {
  private lento = new Map<string, number>();
  /** Cuánto lleva sin aparecer en las lecturas cada clave con cuenta (hasta `AUSENTE_SIN_REINICIAR_S`). */
  private ausente = new Map<string, number>();
  private avisadas = new Set<string>();
  private nuevos: EventoCinta[] = [];

  seguir(lecturas: readonly LecturaCinta[], dtS: number): void {
    const vistos = new Set<string>();
    /** Lo que sí se leyó y va bien (con la lona): su cuenta se borra ya, sin la espera de lo ausente. */
    const bien = new Set<string>();
    for (const l of lecturas) {
      if (this.avisadas.has(l.id) || Math.abs(l.velocidadMs) <= DIFERENCIA_MINIMA_MS) continue;
      for (const c of l.llevados) {
        const clave = `${l.id}:${c.collider}`;
        // La velocidad a lo largo de la lona, en el sentido en que corre (negativa = va al revés de la lona).
        const avance = Math.sign(l.velocidadMs) * c.velocidadMs;
        if (avance >= FRACCION_NO_ARRASTRA * Math.abs(l.velocidadMs)) {
          bien.add(clave);
          continue;
        }
        vistos.add(clave);
        const t = (this.lento.get(clave) ?? 0) + dtS;
        this.lento.set(clave, t);
        if (t >= NO_ARRASTRA_SOSTENIDO_S - 1e-9) {
          this.avisadas.add(l.id);
          this.nuevos.push(eventoCintaNoArrastra(l.id, c.velocidadMs, l.velocidadMs, c.collider));
          break;
        }
      }
    }
    for (const k of [...this.lento.keys()]) {
      if (vistos.has(k)) {
        this.ausente.delete(k);
        continue;
      }
      const fuera = (this.ausente.get(k) ?? 0) + dtS;
      if (bien.has(k) || fuera > AUSENTE_SIN_REINICIAR_S + 1e-9) {
        this.lento.delete(k);
        this.ausente.delete(k);
      } else this.ausente.set(k, fuera);
    }
  }

  /** Los eventos nuevos desde la última llamada. */
  tomarEventos(): EventoCinta[] {
    const n = this.nuevos;
    this.nuevos = [];
    return n;
  }

  reiniciar(): void {
    this.lento.clear();
    this.ausente.clear();
    this.avisadas.clear();
    this.nuevos = [];
  }
}
