// Nodos `actuadores` y `mecanismos` (D-39): una bisagra con motor o un pistón une dos cuerpos de Rapier y lleva el lado móvil al objetivo que se le pide,
// con fuerza limitada (el esfuerzo tope de la pieza) y a su velocidad máxima. La unión (revoluta o prismática) pone el eje y los topes del recorrido;
// el motor es un servo nuestro (velocidad pedida por el error, más un término integral sobre la diferencia de velocidad que sostiene la carga) que aplica el par o la fuerza como
// impulso a los dos cuerpos, en sentidos opuestos. No usa el peso como adelanto: el padre puede estar cayendo o rebotando y el servo mide lo relativo.
//
// ¿Por qué un servo propio y no el motor de posición de Rapier (REF-4)? Rapier 0.21 sí limita la fuerza del motor (`setMotorMaxForce`), pero no dice cuánta
// usó: sin esa cifra no hay «esfuerzo usado» en la telemetría ni «la carga pide X, la pieza da Y» (D-35). Con el servo propio la cifra sale de la misma cuenta
// que mueve el cuerpo: esfuerzo = lo que se aplicó (recortado al tope) y pedido = lo que la carga exige solo para sostenerse en la pose actual (peso y aire).
//
// Sin Rapier-JS más allá de cuerpos y uniones: lo usa `simulacion-fisica` en cada paso, antes de `world.step()`.
import RAPIER from '@dimforge/rapier3d-compat';
import { Quaternion, Vector3 } from 'three';
import type { Uid } from '../contratos/comunes';
import type { EstadoActuador, AvisoFisica } from '../contratos/fisica';
import type { RepartoEnergia } from '../contratos/energia';
import type { OrdenesPiezas } from '../contratos/ordenes';
// D-125 (BL-T14-CARGA): las tolerancias viven en `puras.ts` (sin Rapier); se vuelven a exportar aquí.
import { TOLERANCIA_GRADOS, TOLERANCIA_M } from './puras';
export { TOLERANCIA_GRADOS, TOLERANCIA_M } from './puras';

/** Velocidad que se pide por unidad de error (1/s): al acercarse al objetivo frena de forma suave, sin pasarse. */
const GANANCIA_POSICION_S = 8;
/**
 * Fracción de la diferencia de velocidad que el servo cierra en un paso. Con la inercia de todo el vehículo del lado base y de todo el brazo del lado móvil,
 * el lazo oscila (en cadenas con un padre liviano) por encima de ~0,45: el ruido de medida del ángulo relativo se amplifica por 1/(inercia·dt²). Se deja en 0,4.
 */
const RELAJACION = 0.4;
/** Ganancia del término integral sobre el error de velocidad (1/s²): con ella el servo carga con el peso de lo que mueve en unas décimas de segundo. */
const GANANCIA_INTEGRAL = 165;
/** La carga cuenta como «más de lo que da» solo pasado este margen, para que el redondeo no dispare el aviso. */
const MARGEN_CARGA = 1.001;
/** Fracción del par que sobra que se cuenta para frenar (el resto es margen), y mínimo de par de frenado como fracción del tope. */
const FRACCION_FRENO = 0.6;
const FRACCION_FRENO_MIN = 0.1;
const RAD = Math.PI / 180;

/** Estado de un actuador como lo publica la física: el del contrato más lo que la carga le pide (`pedido`, en N·m o en N). */
export interface EstadoActuadorFisica extends EstadoActuador {
  /** Esfuerzo que la carga exige solo para sostenerse (peso y aire sobre lo que mueve), en N·m o N. Si pasa de `esfuerzoMax`, no llega. */
  pedido: number;
}

/** Un aviso de un actuador concreto, para escribir el texto con su nombre y sus cifras. */
export interface AvisoActuador {
  aviso: AvisoFisica;
  uid: Uid;
}

/** Una fuerza del aire (u otra externa conocida) puesta sobre un cuerpo en este paso: el servo la cuenta como carga de lo que mueve. */
export interface FuerzaAplicada {
  cuerpo: number;
  fuerza: Vector3;
  punto: Vector3;
}

export interface EntradaActuador {
  uid: Uid;
  tipo: 'bisagra-motor' | 'piston';
  /** Cuerpo del lado base (el que no se mueve respecto del vehículo) y cuerpo del lado móvil. */
  padre: RAPIER.RigidBody;
  hijo: RAPIER.RigidBody;
  /** Punto de giro o de arranque de la corredera y su eje, en el marco del vehículo (los cuerpos nacen con el mismo origen y giro). */
  ancla: Vector3;
  eje: Vector3;
  /** Recorrido en la unidad de la pieza: grados en la bisagra, m en el pistón. */
  recorrido: [number, number];
  esfuerzoMax: number;
  /** °/s en la bisagra, m/s en el pistón. */
  velocidadMax: number;
  /**
   * BL-MEC: solo la bisagra con motor en giro continuo. rpm con signo (el sentido); sin topes de recorrido. Con la orden `actuador` en intensidad ≠ 0 gira a esas rpm
   * (sin pasar de `velocidadMax`); en 0, se para y sostiene donde quedó.
   */
  giroRpm?: number;
}

interface Actuador extends EntradaActuador {
  esBisagra: boolean;
  /** BL-MEC: giro continuo (sin topes), con el sentido de sus rpm (1 o −1). 0 si va de reposo a activo como siempre. */
  sentidoGiro: number;
  /** Recorrido y velocidad en la unidad interna (radianes o m). */
  minI: number;
  maxI: number;
  velMaxI: number;
  junta: RAPIER.ImpulseJoint;
  /** Cuerpos que el actuador carga: el hijo y los que cuelgan de él por otros actuadores. */
  carga: Set<number>;
  cuerpoCarga: RAPIER.RigidBody[];
  /** Todo lo demás del vehículo (cuerpos dinámicos que no cuelgan del actuador): el lado que recibe la reacción del motor. */
  cuerpoResto: RAPIER.RigidBody[];
  // Estado entre pasos.
  posI: number;
  objetivoI: number;
  posBloqueoI: number | null;
  /** Parte del esfuerzo que sostiene la carga (término integral), en N·m o N: con signo. */
  integral: number;
  /** false hasta el primer paso: sin orden, el actuador sostiene la posición con que nació. */
  iniciado: boolean;
  /** BL-MEC: si en el paso anterior estaba girando (al pararse, sostiene donde quedó). */
  girabaAntes: boolean;
  esfuerzo: number;
  pedido: number;
  avisoFuerza: boolean;
  avisoRecorte: boolean;
  avisoEnergia: boolean;
}

const v = (x: Vector3): RAPIER.Vector3 => new RAPIER.Vector3(x.x, x.y, x.z);
const aVec = (r: { x: number; y: number; z: number }): Vector3 => new Vector3(r.x, r.y, r.z);
const limitar = (x: number, min: number, max: number) => Math.max(min, Math.min(max, x));

/** Inercia de un cuerpo alrededor de un eje que pasa por `ancla` (la del cuerpo en su centro de masa más Steiner), en kg·m². */
function inerciaEnEje(cuerpo: RAPIER.RigidBody, eje: Vector3, ancla: Vector3): number {
  const m = cuerpo.effectiveAngularInertia();
  const cuadratica = m.m11 * eje.x * eje.x + m.m22 * eje.y * eje.y + m.m33 * eje.z * eje.z + 2 * (m.m12 * eje.x * eje.y + m.m13 * eje.x * eje.z + m.m23 * eje.y * eje.z);
  const r = aVec(cuerpo.worldCom()).sub(ancla);
  const perpendicular = r.clone().addScaledVector(eje, -r.dot(eje));
  return Math.max(1e-3, cuadratica + cuerpo.mass() * perpendicular.lengthSq());
}

export class Actuadores {
  private readonly items: Actuador[] = [];
  private avisos: AvisoActuador[] = [];

  constructor(mundo: RAPIER.World, entradas: EntradaActuador[]) {
    for (const e of entradas) {
      const esBisagra = e.tipo === 'bisagra-motor';
      const eje = e.eje.clone().normalize();
      const datos = esBisagra ? RAPIER.JointData.revolute(v(e.ancla), v(e.ancla), v(eje)) : RAPIER.JointData.prismatic(v(e.ancla), v(e.ancla), v(eje));
      const junta = mundo.createImpulseJoint(datos, e.padre, e.hijo, true);
      const k = esBisagra ? RAD : 1;
      const continuo = esBisagra && e.giroRpm !== undefined && e.giroRpm !== 0;
      if (!continuo) (junta as RAPIER.UnitImpulseJoint).setLimits(e.recorrido[0] * k, e.recorrido[1] * k);
      this.items.push({
        ...e,
        eje,
        esBisagra,
        sentidoGiro: continuo ? Math.sign(e.giroRpm!) : 0,
        minI: e.recorrido[0] * k,
        maxI: e.recorrido[1] * k,
        // En giro continuo la velocidad es la de sus rpm (6 °/s por rpm), sin pasar de la de la pieza.
        velMaxI: (continuo ? Math.min(e.velocidadMax, Math.abs(e.giroRpm!) * 6) : e.velocidadMax) * k,
        junta,
        carga: new Set([e.hijo.handle]),
        cuerpoCarga: [e.hijo],
        cuerpoResto: [],
        posI: 0,
        objetivoI: 0,
        posBloqueoI: null,
        integral: 0,
        iniciado: false,
        girabaAntes: false,
        esfuerzo: 0,
        pedido: 0,
        avisoFuerza: false,
        avisoRecorte: false,
        avisoEnergia: false,
      });
    }
    // Lo que cuelga de cada actuador: su hijo y, hacia abajo, los hijos de los actuadores que están montados en él.
    for (const a of this.items) {
      const pendientes = [a.hijo];
      while (pendientes.length > 0) {
        const c = pendientes.pop()!;
        for (const b of this.items) {
          if (b === a || b.padre.handle !== c.handle || a.carga.has(b.hijo.handle) || b.hijo.handle === a.padre.handle) continue;
          a.carga.add(b.hijo.handle);
          a.cuerpoCarga.push(b.hijo);
          pendientes.push(b.hijo);
        }
      }
    }
    const dinamicos: RAPIER.RigidBody[] = [];
    mundo.forEachRigidBody((c) => {
      if (c.isDynamic()) dinamicos.push(c);
    });
    for (const a of this.items) a.cuerpoResto = dinamicos.filter((c) => !a.carga.has(c.handle));
  }

  get cantidad(): number {
    return this.items.length;
  }

  /**
   * Posición relativa de los dos cuerpos a lo largo del eje, en radianes (o m), con el eje y el ancla en el mundo. La velocidad NO se lee de Rapier: con el padre
   * apoyado en el suelo, `linvel` trae un residuo del solver de contactos (décimas de m/s con el cuerpo quieto); se saca de la diferencia de posiciones.
   */
  private medir(a: Actuador): { pos: number; ejeMundo: Vector3; anclaMundo: Vector3 } {
    const rp = a.padre.rotation();
    const qp = new Quaternion(rp.x, rp.y, rp.z, rp.w);
    const ejeMundo = a.eje.clone().applyQuaternion(qp);
    const anclaMundo = a.ancla.clone().applyQuaternion(qp).add(aVec(a.padre.translation()));
    if (a.esBisagra) {
      const rh = a.hijo.rotation();
      const rel = qp.clone().invert().multiply(new Quaternion(rh.x, rh.y, rh.z, rh.w));
      let ang = 2 * Math.atan2(rel.x * a.eje.x + rel.y * a.eje.y + rel.z * a.eje.z, rel.w);
      // Misma orientación con otro signo del cuaternión: el ángulo más corto; y continuo respecto del paso anterior.
      while (ang - a.posI > Math.PI) ang -= 2 * Math.PI;
      while (ang - a.posI < -Math.PI) ang += 2 * Math.PI;
      return { pos: ang, ejeMundo, anclaMundo };
    }
    const rh = a.hijo.rotation();
    const hijoAncla = a.ancla.clone().applyQuaternion(new Quaternion(rh.x, rh.y, rh.z, rh.w)).add(aVec(a.hijo.translation()));
    const pos = hijoAncla.clone().sub(anclaMundo).dot(ejeMundo);
    return { pos, ejeMundo, anclaMundo };
  }

  /**
   * Un paso del servo de cada actuador, antes de `world.step()`. Mira la orden `actuador` de su pieza (si no hay, sostiene donde está), la recorta a su
   * recorrido, ve cuánta energía le llegó, y aplica el par o la fuerza que lleva el lado móvil al objetivo sin pasar del esfuerzo tope.
   * Devuelve los avisos que empiezan en este paso (cada uno sale una vez, cuando su causa empieza).
   */
  avanzar(ordenes: OrdenesPiezas, reparto: RepartoEnergia, aire: FuerzaAplicada[], gravedadMs2: number, dt: number): AvisoActuador[] {
    this.avisos = [];
    const g = new Vector3(0, -gravedadMs2, 0);
    for (const a of this.items) {
      const orden = ordenes.ordenes.find((o) => o.pieza === a.uid && o.tipo === 'actuador');
      const { pos, ejeMundo, anclaMundo } = this.medir(a);
      const vel = a.iniciado ? (pos - a.posI) / dt : 0;
      a.posI = pos;

      // BL-MEC, giro continuo: con la orden encendida gira a sus rpm; apagada, el objetivo es donde está y la sostiene ahí.
      const girando = a.sentidoGiro !== 0 && (orden?.intensidad ?? 0) !== 0;
      if (a.sentidoGiro !== 0) {
        if (girando || !a.iniciado || a.girabaAntes) a.objetivoI = pos;
        a.girabaAntes = girando;
        a.avisoRecorte = false;
      } else if (orden?.objetivo !== undefined && Number.isFinite(orden.objetivo)) {
        const k = a.esBisagra ? RAD : 1;
        const pedido = orden.objetivo * k;
        a.objetivoI = limitar(pedido, a.minI, a.maxI);
        this.aviso(a, 'avisoRecorte', Math.abs(pedido - a.objetivoI) > 1e-9, 'objetivo-recortado');
      } else {
        if (!a.iniciado) a.objetivoI = limitar(pos, a.minI, a.maxI);
        a.avisoRecorte = false;
      }
      a.iniciado = true;

      // Energía: sin nada, el actuador se queda donde estaba; con una parte, se mueve más despacio (la misma fuerza con menos potencia).
      const tol = (a.esBisagra ? TOLERANCIA_GRADOS * RAD : TOLERANCIA_M);
      const queMoverse = girando || Math.abs(a.objetivoI - pos) > tol;
      const fraccion = reparto.fracciones[a.uid] ?? 1;
      const sinEnergia = queMoverse && fraccion <= 0;
      this.aviso(a, 'avisoEnergia', sinEnergia, 'actuador-sin-energia');
      if (sinEnergia) a.posBloqueoI ??= pos;
      else a.posBloqueoI = null;

      // Carga: lo que el peso y el aire ponen sobre lo que cuelga de este actuador, a lo largo de su eje; el motor tiene que sostenerla.
      let carga = 0;
      for (const c of a.cuerpoCarga) {
        const peso = g.clone().multiplyScalar(c.mass());
        if (a.esBisagra) carga += ejeMundo.dot(new Vector3().crossVectors(aVec(c.worldCom()).sub(anclaMundo), peso));
        else carga += ejeMundo.dot(peso);
      }
      for (const f of aire) {
        if (!a.carga.has(f.cuerpo)) continue;
        carga += a.esBisagra ? ejeMundo.dot(new Vector3().crossVectors(f.punto.clone().sub(anclaMundo), f.fuerza)) : ejeMundo.dot(f.fuerza);
      }
      a.pedido = Math.abs(carga);
      this.aviso(a, 'avisoFuerza', a.pedido > a.esfuerzoMax * MARGEN_CARGA, 'actuador-sin-fuerza');

      // Servo: la velocidad que se quiere crece con el error hasta la máxima (menos si falta energía); el par corrige la diferencia de velocidad
      // y un término integral, que trabaja cerca del objetivo, termina de sostener el peso de lo que se mueve.
      const meta = a.posBloqueoI ?? a.objetivoI;
      const error = meta - pos;
      const velMax = a.velMaxI * limitar(fraccion, 0, 1);
      const { lazo: invEfectiva, freno: invFreno } = this.inversaEfectiva(a, ejeMundo, anclaMundo);
      // Perfil de frenado: no pedir más velocidad de la que el par que sobra (tope menos lo que ya pide la carga) alcanza a detener antes del objetivo.
      // Sin esto, un brazo con inercia llega rápido, no frena a tiempo y se pasa de largo.
      const sobra = Math.max(FRACCION_FRENO_MIN * a.esfuerzoMax, a.esfuerzoMax - a.pedido);
      const frenado = invFreno > 0 ? Math.sqrt(2 * FRACCION_FRENO * sobra * invFreno * Math.abs(error)) : velMax;
      const quiere = girando && !sinEnergia ? a.sentidoGiro * velMax : Math.sign(error) * Math.min(GANANCIA_POSICION_S * Math.abs(error), velMax, frenado);
      const dinamico = invEfectiva > 0 ? (RELAJACION * (quiere - vel)) / (invEfectiva * dt) : 0;
      const bruto = a.integral + dinamico;
      const aplicado = limitar(bruto, -a.esfuerzoMax, a.esfuerzoMax);
      // Integral de la diferencia de velocidad (con anti-windup: no crece mientras el motor ya da todo lo que tiene en ese sentido).
      if (invEfectiva > 0 && !(bruto !== aplicado && Math.sign(quiere - vel) === Math.sign(bruto))) {
        a.integral = limitar(a.integral + (GANANCIA_INTEGRAL * (quiere - vel) * dt) / invEfectiva, -a.esfuerzoMax, a.esfuerzoMax);
      }
      a.esfuerzo = Math.abs(aplicado);
      const impulso = ejeMundo.clone().multiplyScalar(aplicado * dt);
      if (a.esBisagra) {
        a.padre.applyTorqueImpulse(v(impulso.clone().negate()), true);
        a.hijo.applyTorqueImpulse(v(impulso), true);
      } else {
        a.padre.applyImpulseAtPoint(v(impulso.clone().negate()), v(anclaMundo), true);
        a.hijo.applyImpulseAtPoint(v(impulso), v(anclaMundo), true);
      }
    }
    return this.avisos;
  }

  /**
   * Cuánto cambia la velocidad relativa por unidad de impulso, a lo largo del eje: 1/I (o 1/m) del lado móvil más 1/I del lado base.
   * El lado móvil es TODO lo que cuelga del actuador (su hijo y lo que otros actuadores cargan en él) y el lado base es todo el resto del vehículo:
   * contar solo el cuerpo hijo y el cuerpo padre subestima la inercia de un brazo encadenado (una bisagra sobre otra, un pistón en la punta, un padre
   * liviano que cuelga de otra unión) y el servo acelera sin freno hasta pasarse del objetivo y no sostiene la carga. `freno` es solo el lado móvil:
   * la estimación que frena antes.
   */
  private inversaEfectiva(a: Actuador, ejeMundo: Vector3, anclaMundo: Vector3): { lazo: number; freno: number } {
    const inv = (cuerpos: RAPIER.RigidBody[]) => {
      let total = 0;
      for (const c of cuerpos) total += a.esBisagra ? inerciaEnEje(c, ejeMundo, anclaMundo) : Math.max(1e-3, c.mass());
      return total > 0 ? 1 / total : 0;
    };
    const movil = inv(a.cuerpoCarga);
    return { lazo: inv(a.cuerpoResto) + movil, freno: movil };
  }

  private aviso(a: Actuador, bandera: 'avisoFuerza' | 'avisoRecorte' | 'avisoEnergia', hay: boolean, aviso: AvisoFisica): void {
    if (hay && !a[bandera]) this.avisos.push({ aviso, uid: a.uid });
    a[bandera] = hay;
  }

  /** El estado de cada actuador después del paso, con la unidad de su pieza: grados y °/s en la bisagra, m y m/s en el pistón. */
  estados(dt: number): EstadoActuadorFisica[] {
    return this.items.map((a) => {
      const { pos } = this.medir(a);
      const vel = (pos - a.posI) / dt;
      const k = a.esBisagra ? 1 / RAD : 1;
      const tol = a.esBisagra ? TOLERANCIA_GRADOS : TOLERANCIA_M;
      return {
        uid: a.uid,
        unidad: a.esBisagra ? 'grados' : 'm',
        posicion: pos * k,
        objetivo: a.objetivoI * k,
        velocidad: vel * k,
        esfuerzo: a.esfuerzo,
        esfuerzoMax: a.esfuerzoMax,
        llego: Math.abs(a.objetivoI * k - pos * k) <= tol,
        pedido: a.pedido,
        esfuerzoPedido: a.pedido,
      };
    });
  }

  /** Para el banco (D-44): rpm, par en N·m y potencia en kW de cada actuador. Un pistón no gira: rpm y par 0, y su potencia es fuerza por velocidad. */
  ejesBanco(dt: number): { uid: string; rpm: number; parNm: number; potenciaKW: number }[] {
    return this.estados(dt).map((e) => {
      if (e.unidad === 'grados') {
        const omega = Math.abs(e.velocidad) * RAD;
        return { uid: e.uid, rpm: (omega * 60) / (2 * Math.PI), parNm: e.esfuerzo, potenciaKW: (e.esfuerzo * omega) / 1000 };
      }
      return { uid: e.uid, rpm: 0, parNm: 0, potenciaKW: (e.esfuerzo * Math.abs(e.velocidad)) / 1000 };
    });
  }
}
