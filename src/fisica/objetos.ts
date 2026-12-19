// Nodo `objetos-mundo` (F12, BL-T12-OBJETOS, D-96/D-107/D-108): los objetos sueltos que se empujan y los cuerpos cinemáticos que siguen un recorrido.
// Trabaja solo sobre la copia de la prueba (D-11): recibe el mundo de Rapier de la prueba y los elementos del escenario, no toca el grafo ni los elementos de entrada.
// No importa `simulacion.ts` (D-108): el cierre de F12 crea `ObjetosMundo` tras crear el suelo y el vehículo, y llama `antesDelPaso` justo antes de `mundo.step()`
// y `despuesDelPaso` justo después. Los tipos que no son `suelto` ni `cinematico` se ignoran (el suelo, las rampas y la cinta los pone otro).
import RAPIER from '@dimforge/rapier3d-compat';
import type { Vec3 } from '../contratos/comunes';
import type { ElementoMundo, RecorridoElemento } from '../contratos/mundo';
import { elementoBienFormado } from '../contratos/mundo';

/**
 * Grupo de colisión de los objetos: el mismo que el suelo de la prueba (miembro del grupo 1, choca con todos), así el vehículo (que solo choca con el grupo 1)
 * los empuja y ellos chocan con el suelo y entre sí. Copia de `GRUPO_MUNDO` de `simulacion.ts`, que no se importa (D-108).
 */
export const GRUPO_OBJETOS = (0x0001 << 16) | 0xffff;
/** Cuánto sube un objeto por intento cuando aparece dentro de otro, en m. */
export const PASO_SUBIR_M = 0.1;
/** Lo más que sube un objeto buscando sitio libre antes de no aparecer, en m. */
export const SUBIDA_MAX_M = 5;
/** Margen con que se encoge la forma al buscar si aparece dentro de otro, en m: apoyado sobre el suelo no cuenta como dentro. */
const HOLGURA_M = 0.01;

export type MotivoAvisoObjeto = 'subido' | 'no-aparece' | 'cayo-fuera' | 'mal-armado';

/** Un aviso para la interfaz: qué le pasó a un objeto y cuánto (cifra con unidad cuando la hay). */
export interface AvisoObjeto {
  id: string;
  motivo: MotivoAvisoObjeto;
  /** Texto para el aviso, con unidad. */
  texto: string;
}

/** Dónde está un objeto ahora, para dibujarlo (posición en m y giro como cuaternión). */
export interface PoseObjeto {
  id: string;
  tipo: 'suelto' | 'cinematico';
  posicion: Vec3;
  cuaternion: { x: number; y: number; z: number; w: number };
}

export interface OpcionesObjetos {
  /** Límites del escenario (`EscenarioMundo.limites`): lo que sale de aquí se quita de la prueba hasta reiniciar. Sin límites, nada se quita. */
  limites?: { radioM: number; alturaMinM: number };
  /** Grupo de colisión; por defecto `GRUPO_OBJETOS`. */
  grupoColision?: number;
}

interface Objeto {
  e: ElementoMundo;
  tipo: 'suelto' | 'cinematico';
  /** Posición de salida (ya subida si aparecía dentro de otro) y giro. */
  inicio: Vec3;
  giro: { x: number; y: number; z: number; w: number };
  cuerpo: RAPIER.RigidBody | null;
  camino: Camino | null;
}

/** Un recorrido preparado: tramos con su largo acumulado. */
interface Camino {
  puntos: Vec3[];
  /** Largo acumulado al empezar cada tramo; el último valor es el largo total. */
  acum: number[];
  largoM: number;
  velocidadMs: number;
  vaiven: boolean;
}

const dist = (a: Vec3, b: Vec3) => Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);

/**
 * Prepara un recorrido. Con `vaiven`, ida por los puntos y vuelta por el mismo camino. Sin él, bucle cerrado: del último punto vuelve al primero por la recta que
 * los une (sin salto brusco: un cinemático que se teletransporta lanzaría lo que toca). Pura.
 */
export function prepararCamino(r: RecorridoElemento): Camino {
  const puntos = r.vaiven ? r.puntos.slice() : [...r.puntos, r.puntos[0]!];
  const acum = [0];
  for (let i = 1; i < puntos.length; i++) acum.push(acum[i - 1]! + dist(puntos[i - 1]!, puntos[i]!));
  return { puntos, acum, largoM: acum[acum.length - 1]!, velocidadMs: r.velocidadMs, vaiven: r.vaiven };
}

/** Cuánto tarda una vuelta entera del recorrido, en s: ida y vuelta con vaivén, el bucle cerrado sin él. Infinity si el camino no tiene largo. Pura. */
export function periodoRecorridoS(r: RecorridoElemento): number {
  const c = prepararCamino(r);
  if (c.largoM <= 0) return Infinity;
  return ((c.vaiven ? 2 : 1) * c.largoM) / c.velocidadMs;
}

/** Dónde está un cinemático a los `tS` segundos de empezar, en m (marco del mundo). Pura. */
export function puntoEnRecorrido(r: RecorridoElemento | Camino, tS: number): Vec3 {
  const c = 'acum' in r ? r : prepararCamino(r);
  if (c.largoM <= 0) return [...c.puntos[0]!];
  let s = Math.max(0, tS) * c.velocidadMs;
  if (c.vaiven) {
    s %= 2 * c.largoM;
    if (s > c.largoM) s = 2 * c.largoM - s;
  } else {
    s %= c.largoM;
  }
  let i = 1;
  while (i < c.acum.length - 1 && c.acum[i]! < s) i++;
  const a = c.puntos[i - 1]!;
  const b = c.puntos[i]!;
  const tramo = c.acum[i]! - c.acum[i - 1]!;
  const f = tramo > 0 ? (s - c.acum[i - 1]!) / tramo : 0;
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
}

/** Giro en grados (Euler XYZ, como `ElementoMundo.rotacion`) a cuaternión. Pura. */
export function cuaternionDeGrados(g: Vec3): { x: number; y: number; z: number; w: number } {
  const [x, y, z] = g.map((d) => (d * Math.PI) / 360) as [number, number, number];
  const c1 = Math.cos(x), c2 = Math.cos(y), c3 = Math.cos(z);
  const s1 = Math.sin(x), s2 = Math.sin(y), s3 = Math.sin(z);
  return {
    x: s1 * c2 * c3 + c1 * s2 * s3,
    y: c1 * s2 * c3 - s1 * c2 * s3,
    z: c1 * c2 * s3 + s1 * s2 * c3,
    w: c1 * c2 * c3 - s1 * s2 * s3,
  };
}

/** La forma de Rapier de un elemento, encogida `holgura` m por lado (para buscar si aparece dentro de otro). */
function formaDe(e: ElementoMundo, holgura = 0): RAPIER.Shape {
  const m = e.medidas;
  const h = (x: number) => Math.max(x / 2 - holgura, 0.001);
  if (e.forma === 'esfera') return new RAPIER.Ball(h(m[0]));
  if (e.forma === 'cilindro') return new RAPIER.Cylinder(h(m[1]), h(m[0]));
  return new RAPIER.Cuboid(h(m[0]), h(m[1]), h(m[2]));
}

function colliderDe(e: ElementoMundo, grupo: number): RAPIER.ColliderDesc {
  const m = e.medidas;
  const d =
    e.forma === 'esfera'
      ? RAPIER.ColliderDesc.ball(m[0] / 2)
      : e.forma === 'cilindro'
        ? RAPIER.ColliderDesc.cylinder(m[1] / 2, m[0] / 2)
        : RAPIER.ColliderDesc.cuboid(m[0] / 2, m[1] / 2, m[2] / 2);
  d.setFriction(e.friccion)
    .setRestitution(e.rebote ?? 0)
    // D-107: rebote con la regla del mayor (REGLA_REBOTE); la fricción queda en el promedio, la de hoy (REGLA_FRICCION).
    .setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Max)
    .setCollisionGroups(grupo);
  if (e.tipo === 'suelto') d.setMass(e.masaKg!);
  return d;
}

/**
 * Los objetos sueltos y cinemáticos de una prueba. Se crean una vez con el mundo de la prueba y viven lo que vive la prueba.
 *
 * Uso por el cierre de F12 (con la bandera `?f12` encendida):
 * ```ts
 * const objetos = new ObjetosMundo(sim.mundo, escenario.geometria, { limites: escenario.limites });
 * // en cada paso fijo:
 * objetos.antesDelPaso(PASO_FISICA_S); sim.mundo.step(); objetos.despuesDelPaso();
 * // al reiniciar la prueba: objetos.reiniciar();  · para dibujar: objetos.poses()  · avisos: objetos.avisos
 * ```
 */
export class ObjetosMundo {
  private readonly lista: Objeto[] = [];
  private tS = 0;
  private readonly grupo: number;
  /** Avisos de lo que pasó desde que se creó o reinició (aparecer subido, no aparecer, caer fuera, mal armado). */
  readonly avisos: AvisoObjeto[] = [];

  constructor(
    private readonly mundo: RAPIER.World,
    elementos: readonly ElementoMundo[],
    private readonly opciones: OpcionesObjetos = {},
  ) {
    this.grupo = opciones.grupoColision ?? GRUPO_OBJETOS;
    for (const original of elementos) {
      if (original.tipo !== 'suelto' && original.tipo !== 'cinematico') continue;
      const r = elementoBienFormado(original);
      if (!r.ok) {
        this.avisos.push({ id: original.id, motivo: 'mal-armado', texto: `${original.id}: no aparece (${r.motivo})` });
        continue;
      }
      // D-11: una copia; los elementos del escenario no cambian.
      const e = structuredClone(original) as ElementoMundo;
      const tipo = original.tipo;
      const camino = tipo === 'cinematico' ? prepararCamino(e.recorrido!) : null;
      const inicio: Vec3 = camino ? [...camino.puntos[0]!] : [...e.posicion];
      this.lista.push({ e, tipo, inicio, giro: cuaternionDeGrados(e.rotacion), cuerpo: null, camino });
    }
    this.crearTodos();
  }

  /** Cuántos objetos hay en la prueba ahora (los que cayeron fuera o no aparecieron no cuentan). */
  get enPrueba(): number {
    return this.lista.filter((o) => o.cuerpo).length;
  }

  /** El cuerpo de Rapier de un objeto, o undefined si no está en la prueba (para pruebas y para el cierre). */
  cuerpoDe(id: string): RAPIER.RigidBody | undefined {
    return this.lista.find((o) => o.e.id === id)?.cuerpo ?? undefined;
  }

  /** Mueve los cinemáticos a donde tienen que estar al final de este paso. Llamar justo antes de `mundo.step()`. */
  antesDelPaso(dtS: number): void {
    this.tS += dtS;
    for (const o of this.lista) {
      if (o.tipo !== 'cinematico' || !o.cuerpo || !o.camino) continue;
      const p = puntoEnRecorrido(o.camino, this.tS);
      o.cuerpo.setNextKinematicTranslation({ x: p[0], y: p[1], z: p[2] });
    }
  }

  /** Quita de la prueba lo que salió de los límites (con aviso). Llamar justo después de `mundo.step()`. */
  despuesDelPaso(): void {
    const l = this.opciones.limites;
    if (!l) return;
    for (const o of this.lista) {
      if (!o.cuerpo || o.tipo !== 'suelto') continue;
      const t = o.cuerpo.translation();
      const fuera = t.y < l.alturaMinM || Math.hypot(t.x, t.z) > l.radioM;
      if (!fuera) continue;
      this.mundo.removeRigidBody(o.cuerpo);
      o.cuerpo = null;
      this.avisos.push({ id: o.e.id, motivo: 'cayo-fuera', texto: `${o.e.id}: cayó fuera del mundo; vuelve al reiniciar la prueba` });
    }
  }

  /** Todo vuelve a su lugar de salida, quieto, y el reloj de los recorridos a 0 (al reiniciar la prueba). Los que cayeron fuera vuelven. */
  reiniciar(): void {
    for (const o of this.lista) {
      if (o.cuerpo) this.mundo.removeRigidBody(o.cuerpo);
      o.cuerpo = null;
    }
    this.avisos.length = 0;
    this.tS = 0;
    this.crearTodos();
  }

  /** Dónde está cada objeto, para dibujarlo. */
  poses(): PoseObjeto[] {
    const r: PoseObjeto[] = [];
    for (const o of this.lista) {
      if (!o.cuerpo) continue;
      const t = o.cuerpo.translation();
      const q = o.cuerpo.rotation();
      r.push({ id: o.e.id, tipo: o.tipo, posicion: [t.x, t.y, t.z], cuaternion: { x: q.x, y: q.y, z: q.z, w: q.w } });
    }
    return r;
  }

  /** Quita todos los cuerpos del mundo (al terminar la prueba, si el mundo sigue vivo). */
  quitar(): void {
    for (const o of this.lista) if (o.cuerpo) this.mundo.removeRigidBody(o.cuerpo);
    for (const o of this.lista) o.cuerpo = null;
  }

  private crearTodos(): void {
    for (const o of this.lista) this.crear(o);
  }

  /** ¿La forma del objeto en `p` queda dentro de algún collider que ya está en el mundo? Recorre los colliders uno por uno (la consulta del mundo no ve lo recién creado). */
  private ocupado(o: Objeto, p: Vec3): boolean {
    const forma = formaDe(o.e, HOLGURA_M);
    const pos = { x: p[0], y: p[1], z: p[2] };
    let choca = false;
    this.mundo.forEachCollider((c) => {
      if (choca || c.isSensor()) return;
      if (c.intersectsShape(forma, pos, o.giro)) choca = true;
    });
    return choca;
  }

  private crear(o: Objeto): void {
    let p: Vec3 = [...o.inicio];
    // Los cinemáticos atraviesan lo que haga falta (los mueve su recorrido); solo los sueltos buscan sitio libre.
    if (o.tipo === 'suelto') {
      let subidoM = 0;
      while (this.ocupado(o, p)) {
        subidoM += PASO_SUBIR_M;
        if (subidoM > SUBIDA_MAX_M + 1e-9) {
          this.avisos.push({ id: o.e.id, motivo: 'no-aparece', texto: `${o.e.id}: no aparece, está dentro de otro hasta ${SUBIDA_MAX_M} m más arriba` });
          return;
        }
        p = [o.inicio[0], o.inicio[1] + subidoM, o.inicio[2]];
      }
      if (subidoM > 0) {
        this.avisos.push({ id: o.e.id, motivo: 'subido', texto: `${o.e.id}: aparecía dentro de otro; subió ${subidoM.toFixed(1).replace('.', ',')} m` });
      }
    }
    const desc = (o.tipo === 'suelto' ? RAPIER.RigidBodyDesc.dynamic() : RAPIER.RigidBodyDesc.kinematicPositionBased())
      .setTranslation(p[0], p[1], p[2])
      .setRotation(o.giro)
      .setCanSleep(true);
    if (o.tipo === 'suelto') desc.setCcdEnabled(true);
    const cuerpo = this.mundo.createRigidBody(desc);
    this.mundo.createCollider(colliderDe(o.e, this.grupo), cuerpo);
    o.cuerpo = cuerpo;
  }
}
