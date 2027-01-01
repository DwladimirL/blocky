// `src/render/escena/` · el único lugar que da los materiales de una pieza (D-191): los de estudio en el taller (`src/render/estudio/`), el sombreado de siempre en la prueba y el mundo.
import { type Color, DoubleSide, LineBasicMaterial, type Material, MeshBasicMaterial, MeshToonMaterial } from 'three';
import type { DefinicionPieza } from '../../contratos/catalogo';
import type { PiezaColocada } from '../../contratos/vehiculo';
import { type AcabadoDibujado, acabadoDePieza } from '../estudio/colores';
import { bordeDeEstudio, type Marcada, materialDeEstudio } from '../estudio/materiales';

/** Dónde se dibuja la pieza: el aspecto técnico es solo del taller (D-186). El taller pide `'prueba'` cuando va con el dibujo de siempre (el modo Mundo, la calidad baja). */
export type DondeSeDibuja = 'taller' | 'prueba';

/**
 * Qué parte se pinta: `cuerpo`, la pieza; `agujeros`, los aros y los fondos (color por vértice); `raya`, la marca de una polea; `lente` y `cristal`, el objetivo de una cámara;
 * `detalle`, la muñequilla del cigüeñal y la pala de la hélice; `llevada`, lo que se está separando (color por vértice); `motor`, un motor propio (color por
 * vértice y dos caras: los tubos van abiertos).
 */
export type ParteDePieza = 'cuerpo' | 'agujeros' | 'raya' | 'lente' | 'cristal' | 'detalle' | 'llevada' | 'motor';

export interface PedidoDeMaterial {
  donde: DondeSeDibuja;
  parte: ParteDePieza;
  /** El color ya resuelto, con el tinte de lo elegido. Las partes con color por vértice no lo llevan. */
  color?: Color;
  /** La pieza y su definición, si se saben: de qué está hecha. Lo que se separa junta varias y no las lleva. */
  pieza?: PiezaColocada;
  def?: DefinicionPieza;
  /** En el taller: si `color` es un tinte o una marca, para que se lea sobre cualquier acabado. */
  marcada?: Marcada;
}

/** Lo que la escena necesita de un material de pieza: poder cambiarle el color. */
export type MaterialDePieza = Material & { color: Color };

/** Las partes que no llevan el acabado de su pieza. */
const ACABADO_DE_PARTE: Partial<Record<ParteDePieza, AcabadoDibujado>> = { raya: 'plastico', lente: 'plastico', cristal: 'vidrio', detalle: 'metal', llevada: 'plastico', motor: 'pintura' };

/** Un material nuevo para esa parte; quien lo pide lo libera. */
export function materialDePieza({ donde, parte, color, pieza, def, marcada }: PedidoDeMaterial): MaterialDePieza {
  if (donde === 'taller') {
    const acabado = ACABADO_DE_PARTE[parte] ?? acabadoDePieza(def, pieza ?? {});
    const porVertice = parte === 'agujeros' || parte === 'llevada' || parte === 'motor';
    return materialDeEstudio({ acabado, color: porVertice ? undefined : color, marcada, ...(parte === 'llevada' || parte === 'motor' ? { side: DoubleSide } : {}) });
  }
  if (parte === 'agujeros') return new MeshToonMaterial({ vertexColors: true });
  if (parte === 'llevada' || parte === 'motor') return new MeshToonMaterial({ vertexColors: true, side: DoubleSide });
  if (parte === 'raya' || parte === 'cristal') return new MeshBasicMaterial({ color });
  return new MeshToonMaterial({ color });
}

/** Un material nuevo para las aristas de una pieza o de una soldadura. */
export function materialDeBorde(donde: DondeSeDibuja, color: Color): LineBasicMaterial {
  return donde === 'taller' ? bordeDeEstudio(color) : new LineBasicMaterial({ color, transparent: true, opacity: 0.55 });
}
