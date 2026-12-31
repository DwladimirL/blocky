// Contrato del nodo `vista-piezas` y de las poses pasajeras del taller (F20, F22, D-189, D-190, D-195, BL-T20-CONTRATOS). Nada de aquí se guarda, entra en Deshacer ni cambia masa, cifras o
// prueba: es de la sesión, y al tocar «Probar» todo vuelve a verse en su sitio. Solo tipos, constantes y funciones puras.
import type { Uid, Vec3 } from './comunes';

/** Cómo se ve una pieza. `normal`: maciza, con su material y sus bordes. `transparente`: el toque la atraviesa y elige lo macizo de detrás. `oculta`: ni se ve ni se toca. */
export type ModoVista = 'normal' | 'transparente' | 'lineas' | 'oculta';
export const MODOS_VISTA = ['normal', 'transparente', 'lineas', 'oculta'] as const satisfies readonly ModoVista[];
export const NOMBRE_MODO_VISTA: Record<ModoVista, string> = { normal: 'Maciza', transparente: 'Transparente', lineas: 'Líneas', oculta: 'Oculta' };

/** El corte: un solo plano, perpendicular a un eje del vehículo (X a su izquierda, Y arriba, Z adelante). */
export interface PlanoCorte {
  eje: 'x' | 'y' | 'z';
  /** Dónde corta ese eje, en m, en el marco del vehículo. */
  sitioM: number;
  /** Qué lado queda a la vista: 1, el de las coordenadas mayores que `sitioM`; −1, el otro. «Voltear el corte» le cambia el signo. */
  lado: 1 | -1;
  /** Con tapa rayada donde corta una pieza maciza. Una malla abierta se corta sin ella aunque sea true. */
  tapa: boolean;
  /** «Elegido entero»: lo elegido no se corta. */
  elegidoEntero: boolean;
}

/** Lo que se ve del vehículo en el taller. */
export interface VistaPiezas {
  /** Cómo se ve todo lo que no tiene modo propio. Nunca `oculta`. */
  todo: Exclude<ModoVista, 'oculta'>;
  /** Con los bordes de cada pieza dibujados. */
  bordes: boolean;
  /** Las piezas con un modo propio, que manda sobre `todo`. */
  modos: ReadonlyMap<Uid, ModoVista>;
  /** null: sin cortar. */
  corte: PlanoCorte | null;
}
export const VISTA_INICIAL: VistaPiezas = { todo: 'normal', bordes: true, modos: new Map(), corte: null };

/** Cómo se ve ahora esa pieza. Pura. */
export const modoDePieza = (v: Pick<VistaPiezas, 'todo' | 'modos'>, uid: Uid): ModoVista => v.modos.get(uid) ?? v.todo;
/** El modo de varias piezas, o null si no coinciden («Mezcla») o no hay ninguna. Pura. */
export function modoComun(v: Pick<VistaPiezas, 'todo' | 'modos'>, uids: readonly Uid[]): ModoVista | null {
  const modos = new Set(uids.map((u) => modoDePieza(v, u)));
  return modos.size === 1 ? [...modos][0]! : null;
}
/** De las piezas del vehículo, las que no se muestran por estar ocultas (para «23 sin mostrar»). Pura. */
export const ocultasDe = (v: Pick<VistaPiezas, 'todo' | 'modos'>, piezas: readonly { uid: Uid }[]): Uid[] => piezas.filter((p) => modoDePieza(v, p.uid) === 'oculta').map((p) => p.uid);

/** Quien manda en la vista de las piezas (`ctx.ver`): lo llena `src/arranque/ver.ts` y lo usan el ojo del árbol, la sección «Ver» y la barra. */
export interface VerEnJuego {
  readonly vista: VistaPiezas;
  fijarModo(uids: readonly Uid[], modo: ModoVista): void;
  /** «Solo esto»: oculta lo demás. */
  soloEsto(uids: readonly Uid[]): void;
  mostrarTodo(): void;
  /** null quita el corte. */
  fijarCorte(corte: PlanoCorte | null): void;
  /** Avisa de cada cambio; devuelve cómo dejar de oírlo. */
  alCambiar(f: (v: VistaPiezas) => void): () => void;
}

// — Poses pasajeras —

/** Dónde se dibuja una pieza en el taller, en el marco del vehículo: posición en m y giro como cuaternión unitario x, y, z, w. */
export interface PoseTaller {
  posicion: Vec3;
  giro: readonly [number, number, number, number];
}
/**
 * Mover el mecanismo y la vista explotada, sin tocar el vehículo: la pose de cada pieza que no está en su sitio. La que falta sigue como está armada. Una `Pose` de `relaciones.ts` vale aquí.
 * Solo una de las dos manda a la vez (la escena cierra la que estaba) y cualquier cambio del vehículo la cierra.
 */
export type PosesTaller = ReadonlyMap<Uid, PoseTaller>;
/** Quién puede poner poses pasajeras. */
export type DuenoPoses = 'mover-mecanismo' | 'explotar';
