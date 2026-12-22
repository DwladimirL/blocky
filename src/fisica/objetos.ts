// Nodo `objetos-mundo` (F12, BL-T12-OBJETOS, D-96/D-107/D-108): los objetos sueltos que se empujan y los cuerpos cinemáticos que siguen un recorrido.
// Trabaja solo sobre la copia de la prueba (D-11): recibe el mundo de Rapier de la prueba y los elementos del escenario, no toca el grafo ni los elementos de entrada.
// No importa `simulacion.ts` (D-108): el cierre de F12 crea `ObjetosMundo` tras crear el suelo y el vehículo, y llama `antesDelPaso` justo antes de `mundo.step()`
// y `despuesDelPaso` justo después. Los tipos que no son `suelto` ni `cinematico` se ignoran (el suelo, las rampas y la cinta los pone otro).
import RAPIER from '@dimforge/rapier3d-compat';
import type { Vec3 } from '../contratos/comunes';
import type { ElementoMundo, RecorridoElemento } from '../contratos/mundo';
import { elementoBienFormado } from '../contratos/mundo';
// D-125 (BL-T14-CARGA): `SUELTOS_AVISO_FPS` vive en `puras.ts` (sin Rapier); se vuelve a exportar aquí.
import { SUELTOS_AVISO_FPS } from './puras';
export { SUELTOS_AVISO_FPS } from './puras';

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

// — Umbrales de los avisos de F12 (BL-T12-AVISOS). BL-P10 los dejó como `TODO(spec)` (`AvisosInteraccion.md`); aquí quedan fijados con su porqué. —

/**
 * «Rebota de más» cuando un objeto sube, tras un golpe, más de esta fracción de la caída que lo llevó al golpe. 0,7 es lo que propuso BL-P10. La altura devuelta
 * va con el cuadrado del rebote (Rapier, regla del mayor): salta desde un rebote de ≈ 0,84 (0,85 → 73 %, 0,9 → 82 %, 0,8 → 64 % no avisa; medido en
 * `tests/unit/f12/avisos/rebote.test.ts`), así que lo que aconseja el aviso (0,4 o menos, 16 %) queda muy por debajo.
 */
export const FRACCION_REBOTE_DE_MAS = 0.7;
/** Caída mínima para juzgar un rebote, en m: por debajo, los saltitos de un objeto que se asienta o que empuja el vehículo no cuentan. */
export const CAIDA_MIN_REBOTE_M = 0.3;
/** Velocidad vertical que separa subir de bajar, en m/s: el temblor de un objeto apoyado queda por debajo y no cuenta como golpe. */
const VY_SENTIDO_MS = 0.05;
/**
 * «Fluidez baja con sueltos» cuando los FPS quedan bajo este valor. Es menor que `META_FPS` (60, `src/rendimiento/medidor.ts`) para que el temblor de la medida
 * de 1 s (58–59 FPS) no lo dispare: ese caso ya lo dice el aviso de fluidez de siempre.
 */
export const FPS_BAJO_SUELTOS = 50;
/**
 * BL-T12-ARREGLOS (BL-F12-VIVO, umbral de A4): cuánto tienen que bajar los FPS respecto a los de base (la prueba sin sueltos) para culpar a los sueltos, como
 * fracción (0,1 = 10 %). Un equipo que ya iba bajo 50 FPS sin sueltos no recibe el aviso por ir igual de lento con ellos.
 */
export const CAIDA_FPS_SUELTOS = 0.1;

/**
 * El umbral de «Fluidez baja con sueltos» para unos FPS de base (los de la prueba sin sueltos en este equipo): el menor entre `FPS_BAJO_SUELTOS` y la base menos
 * `CAIDA_FPS_SUELTOS`. Sin base conocida (0, NaN o ausente) queda `FPS_BAJO_SUELTOS`. Pura.
 */
export function umbralFpsSueltos(fpsBase?: number): number {
  if (!(fpsBase !== undefined && Number.isFinite(fpsBase) && fpsBase > 0)) return FPS_BAJO_SUELTOS;
  return Math.min(FPS_BAJO_SUELTOS, fpsBase * (1 - CAIDA_FPS_SUELTOS));
}
/** Cuánto tiempo seguido tienen que estar bajos los FPS antes del aviso, en s: un tirón al arrancar o al reiniciar no avisa. */
export const FPS_BAJO_SOSTENIDO_S = 2;

export type MotivoAvisoObjeto = 'subido' | 'no-aparece' | 'cayo-fuera' | 'mal-armado';

/** Un aviso para la interfaz: qué le pasó a un objeto y cuánto (cifra con unidad cuando la hay). */
export interface AvisoObjeto {
  id: string;
  motivo: MotivoAvisoObjeto;
  /** Texto para el aviso, con unidad. */
  texto: string;
}

/** Dónde está un objeto ahora, para dibujarlo (posición en m y giro como cuaternión) y para su placa (velocidad, O2/O3 de `ObjetosMundo.md`). */
export interface PoseObjeto {
  id: string;
  tipo: 'suelto' | 'cinematico';
  posicion: Vec3;
  cuaternion: { x: number; y: number; z: number; w: number };
  /** Velocidad ahora, en m/s (marco del mundo): la de Rapier en los sueltos, la de su recorrido en los cinemáticos. Para la flecha de la placa. */
  velocidadMs: Vec3;
  /** Rapidez ahora, en m/s (el largo de `velocidadMs`). Para la cifra de la placa. */
  rapidezMs: number;
}

/** Cómo se llama la forma de un objeto en los avisos: caja, pelota (esfera) o cilindro. */
export type NombreObjeto = 'caja' | 'pelota' | 'cilindro';

interface BaseEvento {
  /** Título del aviso, en negrita en la banda (`AvisosInteraccion.md`). */
  titulo: string;
  /** La cifra que lo explica, con su unidad. */
  cifra: string;
  /** El texto de «Qué hacer:». */
  queHacer: string;
}

/** Lo que le pasa a un objeto suelto durante la prueba, con su motivo y su cifra, para la banda de avisos de F12. Cada uno sale una vez por objeto y por prueba. */
export type EventoObjeto =
  | (BaseEvento & { tipo: 'cayo-fuera'; id: string; nombre: NombreObjeto; numero: number })
  | (BaseEvento & { tipo: 'aparecia-dentro'; id: string; nombre: NombreObjeto; numero: number; subidoM: number })
  | (BaseEvento & {
      tipo: 'rebota-de-mas';
      id: string;
      nombre: NombreObjeto;
      numero: number;
      /** El rebote del objeto (0–1); con la regla del mayor, el que manda al chocar. */
      rebote: number;
      alturaCaidaM: number;
      alturaReboteM: number;
      /** alturaReboteM / alturaCaidaM. */
      fraccion: number;
    })
  | (BaseEvento & { tipo: 'fps-sueltos'; fps: number; sueltos: number });

export type TipoEventoObjeto = EventoObjeto['tipo'];

/** Un número con coma decimal y `dec` decimales. */
const coma = (x: number, dec = 1) => x.toFixed(dec).replace('.', ',');
const NOMBRE_FORMA: Record<string, NombreObjeto> = { caja: 'caja', esfera: 'pelota', cilindro: 'cilindro' };
const LA: Record<NombreObjeto, string> = { caja: 'La caja', pelota: 'La pelota', cilindro: 'El cilindro' };
const UNA: Record<NombreObjeto, string> = { caja: 'Una caja', pelota: 'Una pelota', cilindro: 'Un cilindro' };

/** El evento «cayó fuera» de un objeto (A5). Pura. */
export function eventoCayoFuera(id: string, nombre: NombreObjeto, numero: number): EventoObjeto {
  return {
    tipo: 'cayo-fuera', id, nombre, numero,
    titulo: `${UNA[nombre]} cayó fuera del mundo.`,
    cifra: 'Se quitó de esta prueba y vuelve al reiniciar.',
    queHacer: 'Reinicia la prueba, o aléjala del borde en el modo Escenario.',
  };
}

/** El evento «aparecía dentro» de un objeto que subió `subidoM` m hasta quedar libre (A7). Pura. */
export function eventoApareciaDentro(id: string, nombre: NombreObjeto, numero: number, subidoM: number): EventoObjeto {
  return {
    tipo: 'aparecia-dentro', id, nombre, numero, subidoM,
    titulo: `${LA[nombre]} ${numero} aparecía dentro de otro objeto.`,
    cifra: `Se subió ${coma(subidoM)} m hasta quedar libre.`,
    queHacer: 'Muévela fuera de lo que toca en el modo Escenario.',
  };
}

/** El evento «rebota de más» (A2): subió `alturaReboteM` de los `alturaCaidaM` m que cayó. Pura. */
export function eventoRebotaDeMas(id: string, nombre: NombreObjeto, numero: number, rebote: number, alturaCaidaM: number, alturaReboteM: number): EventoObjeto {
  return {
    tipo: 'rebota-de-mas', id, nombre, numero, rebote, alturaCaidaM, alturaReboteM, fraccion: alturaReboteM / alturaCaidaM,
    titulo: `${LA[nombre]} ${numero} rebota de más.`,
    cifra: `Rebote ${String(Math.round(rebote * 100) / 100).replace('.', ',')}: sube a ${coma(alturaReboteM)} m de los ${coma(alturaCaidaM)} m de la caída (más del ${Math.round(FRACCION_REBOTE_DE_MAS * 100)} %).`,
    queHacer: 'Baja su rebote a 0,4 o menos en el modo Escenario.',
  };
}

/** El evento «fluidez baja con sueltos» (A4). Pura. */
export function eventoFpsSueltos(fps: number, sueltos: number): EventoObjeto {
  return {
    tipo: 'fps-sueltos', fps, sueltos,
    titulo: `Fluidez baja: ${Math.round(fps)} FPS con ${sueltos} objetos sueltos.`,
    cifra: 'Cada objeto suelto suma cálculo en cada paso.',
    queHacer: 'Quita sueltos en el modo Escenario o reinicia.',
  };
}

export interface OpcionesObjetos {
  /** Límites del escenario (`EscenarioMundo.limites`): lo que sale de aquí se quita de la prueba hasta reiniciar. Sin límites, nada se quita. */
  limites?: { radioM: number; alturaMinM: number };
  /** Grupo de colisión; por defecto `GRUPO_OBJETOS`. */
  grupoColision?: number;
}

/** Seguimiento de los golpes de un suelto, para «rebota de más». */
interface Rebote {
  sube: boolean;
  /** Lo más alto antes de la bajada de ahora (al salir, su altura de salida), en m. */
  cimaM: number;
  /** Lo más bajo de la bajada de ahora, en m. */
  pisoM: number;
  /** Lo más alto de la subida de ahora, en m. */
  picoM: number;
}

interface Objeto {
  e: ElementoMundo;
  tipo: 'suelto' | 'cinematico';
  /** Cómo se lo nombra en los avisos y su número (orden entre los sueltos, desde 1). */
  nombre: NombreObjeto;
  numero: number;
  rebote: Rebote | null;
  /** Tipos de evento que ya salieron de este objeto en esta prueba. */
  avisado: Set<TipoEventoObjeto>;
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
  /**
   * Eventos con motivo y cifra para la banda de avisos de F12 (`AvisosInteraccion.md`), en orden de llegada, desde que se creó o reinició. Ninguno se repite:
   * uno por objeto y tipo, y «fps-sueltos» uno por prueba. `tomarEventos()` da solo los nuevos.
   */
  readonly eventos: EventoObjeto[] = [];
  private entregados = 0;
  private ultimoDtS = 0;
  private fpsBajoS = 0;
  private fpsAvisado = false;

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
      const numero = tipo === 'suelto' ? this.lista.filter((o) => o.tipo === 'suelto').length + 1 : 0;
      const nombre = NOMBRE_FORMA[e.forma ?? 'caja'] ?? 'caja';
      this.lista.push({ e, tipo, nombre, numero, rebote: null, avisado: new Set(), inicio, giro: cuaternionDeGrados(e.rotacion), cuerpo: null, camino });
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
    this.ultimoDtS = dtS;
    for (const o of this.lista) {
      if (o.tipo !== 'cinematico' || !o.cuerpo || !o.camino) continue;
      const p = puntoEnRecorrido(o.camino, this.tS);
      o.cuerpo.setNextKinematicTranslation({ x: p[0], y: p[1], z: p[2] });
    }
  }

  /** Quita de la prueba lo que salió de los límites (con aviso) y sigue los golpes para «rebota de más». Llamar justo después de `mundo.step()`. */
  despuesDelPaso(): void {
    const l = this.opciones.limites;
    for (const o of this.lista) {
      if (!o.cuerpo || o.tipo !== 'suelto') continue;
      const t = o.cuerpo.translation();
      const fuera = !!l && (t.y < l.alturaMinM || Math.hypot(t.x, t.z) > l.radioM);
      if (!fuera) {
        this.seguirRebote(o, t.y, o.cuerpo.linvel().y);
        continue;
      }
      this.mundo.removeRigidBody(o.cuerpo);
      o.cuerpo = null;
      this.avisos.push({ id: o.e.id, motivo: 'cayo-fuera', texto: `${o.e.id}: cayó fuera del mundo; vuelve al reiniciar la prueba` });
      this.emitir(o, eventoCayoFuera(o.e.id, o.nombre, o.numero));
    }
  }

  /**
   * Los FPS de ahora (los de `MedidorFps.fps`) y cuánto duró el cuadro, en s. Si quedan bajo `umbralFpsSueltos(fpsBase)` durante `FPS_BAJO_SOSTENIDO_S` seguidos con al
   * menos `SUELTOS_AVISO_FPS` sueltos en la prueba, sale una vez el evento «fps-sueltos». `fpsBase`: los FPS del equipo en la prueba sin sueltos (el umbral es
   * relativo a ellos); sin base, 50 FPS. Lo llama el cierre de F12 una vez por cuadro.
   */
  informarFps(fps: number, dtS: number, fpsBase?: number): void {
    if (this.fpsAvisado) return;
    const sueltos = this.sueltosEnPrueba;
    if (!(fps > 0 && fps < umbralFpsSueltos(fpsBase) && sueltos >= SUELTOS_AVISO_FPS)) {
      this.fpsBajoS = 0;
      return;
    }
    this.fpsBajoS += dtS;
    if (this.fpsBajoS + 1e-9 < FPS_BAJO_SOSTENIDO_S) return;
    this.fpsAvisado = true;
    this.eventos.push(eventoFpsSueltos(fps, sueltos));
  }

  /** Cuántos sueltos hay ahora en la prueba (los que cayeron fuera no cuentan). */
  get sueltosEnPrueba(): number {
    return this.lista.filter((o) => o.tipo === 'suelto' && o.cuerpo).length;
  }

  /** Los eventos que llegaron desde la última llamada (para la banda de avisos, que los muestra uno a la vez). */
  tomarEventos(): EventoObjeto[] {
    const nuevos = this.eventos.slice(this.entregados);
    this.entregados = this.eventos.length;
    return nuevos;
  }

  private emitir(o: Objeto, ev: EventoObjeto): void {
    if (o.avisado.has(ev.tipo)) return;
    o.avisado.add(ev.tipo);
    this.eventos.push(ev);
  }

  /** Sigue la altura de un suelto: al pasar de bajar a subir anota el golpe; al pasar de subir a bajar compara lo que subió con lo que cayó. */
  private seguirRebote(o: Objeto, y: number, vy: number): void {
    const r = (o.rebote ??= { sube: false, cimaM: y, pisoM: y, picoM: y });
    if (!r.sube) {
      r.pisoM = Math.min(r.pisoM, y);
      if (vy > VY_SENTIDO_MS) {
        r.sube = true;
        r.picoM = y;
      }
      return;
    }
    r.picoM = Math.max(r.picoM, y);
    if (vy >= -VY_SENTIDO_MS) return;
    const caidaM = r.cimaM - r.pisoM;
    const reboteM = r.picoM - r.pisoM;
    if (caidaM >= CAIDA_MIN_REBOTE_M && reboteM > FRACCION_REBOTE_DE_MAS * caidaM) {
      this.emitir(o, eventoRebotaDeMas(o.e.id, o.nombre, o.numero, o.e.rebote ?? 0, caidaM, reboteM));
    }
    r.sube = false;
    r.cimaM = r.picoM;
    r.pisoM = y;
  }

  /** Todo vuelve a su lugar de salida, quieto, y el reloj de los recorridos a 0 (al reiniciar la prueba). Los que cayeron fuera vuelven. */
  reiniciar(): void {
    for (const o of this.lista) {
      if (o.cuerpo) this.mundo.removeRigidBody(o.cuerpo);
      o.cuerpo = null;
    }
    this.avisos.length = 0;
    this.eventos.length = 0;
    this.entregados = 0;
    this.fpsBajoS = 0;
    this.fpsAvisado = false;
    for (const o of this.lista) {
      o.avisado.clear();
      o.rebote = null;
    }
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
      const v = this.velocidadDe(o);
      r.push({ id: o.e.id, tipo: o.tipo, posicion: [t.x, t.y, t.z], cuaternion: { x: q.x, y: q.y, z: q.z, w: q.w }, velocidadMs: v, rapidezMs: Math.hypot(...v) });
    }
    return r;
  }

  /** F15: qué objetos tiene la prueba, en el orden de `escribirPoses` (también los que cayeron fuera). */
  get identidades(): readonly { id: string; tipo: 'suelto' | 'cinematico' }[] {
    return this.lista.map((o) => ({ id: o.e.id, tipo: o.tipo }));
  }

  private readonly lecturaPos = new RAPIER.Vector3(0, 0, 0);
  private readonly lecturaRot = new RAPIER.Quaternion(0, 0, 0, 1);

  /**
   * F15 (D-130): escribe la pose de cada objeto, en el orden de `identidades`, a partir de la pose `desde`: 3 números en `posiciones` y 4 (x, y, z, w) en
   * `rotaciones`. El que no está en la prueba lleva la posición en NaN. No crea objetos: la repetición lo llama en cada paso.
   */
  escribirPoses(posiciones: Float64Array, rotaciones: Float32Array, desde: number): void {
    const t = this.lecturaPos;
    const q = this.lecturaRot;
    for (let i = 0; i < this.lista.length; i++) {
      const p = (desde + i) * 3;
      const cuerpo = this.lista[i]!.cuerpo;
      if (!cuerpo) {
        posiciones[p] = posiciones[p + 1] = posiciones[p + 2] = NaN;
        continue;
      }
      cuerpo.translation(t);
      cuerpo.rotation(q);
      posiciones[p] = t.x;
      posiciones[p + 1] = t.y;
      posiciones[p + 2] = t.z;
      const r = (desde + i) * 4;
      rotaciones[r] = q.x;
      rotaciones[r + 1] = q.y;
      rotaciones[r + 2] = q.z;
      rotaciones[r + 3] = q.w;
    }
  }

  /** Velocidad de un objeto en m/s: la de Rapier en un suelto; en un cinemático, la de su recorrido en el último paso (antes del primero, la de salida). */
  private velocidadDe(o: Objeto): Vec3 {
    if (o.tipo === 'suelto' || !o.camino) {
      const v = o.cuerpo!.linvel();
      return [v.x, v.y, v.z];
    }
    const dt = this.ultimoDtS > 0 ? this.ultimoDtS : 1e-3;
    const t1 = this.ultimoDtS > 0 ? this.tS : dt;
    const a = puntoEnRecorrido(o.camino, t1 - dt);
    const b = puntoEnRecorrido(o.camino, t1);
    return [(b[0] - a[0]) / dt, (b[1] - a[1]) / dt, (b[2] - a[2]) / dt];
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
        this.emitir(o, eventoApareciaDentro(o.e.id, o.nombre, o.numero, subidoM));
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
