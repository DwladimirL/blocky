// Contrato del nodo `manejo-vehiculo` (MAPA.md): órdenes por pieza activa en cada paso.
import type { Uid } from './comunes';
import type { PedidoMarcha } from './transmision';

/** `actuador` (F4, D-39): lleva una bisagra con motor o un pistón a `objetivo`. `marcha` (F19, D-179): cambia la marcha de una caja (`OrdenPieza.marcha`). */
export type TipoOrden = 'acelerar' | 'frenar' | 'girar' | 'empujar' | 'cabeceo' | 'guinada' | 'actuador' | 'marcha';

export interface OrdenPieza {
  pieza: Uid;
  tipo: TipoOrden;
  /** De -1 a 1 (frenar: de 0 a 1). */
  intensidad: number;
  /** Energía que pide esta orden, en W (0 si la pieza no consume). */
  demandaW: number;
  /**
   * Solo en órdenes `actuador` (D-39): la posición a la que va el actuador, en grados en una bisagra con motor y en m en un pistón,
   * dentro del recorrido de su definición (si se pide fuera, la física la recorta y avisa `objetivo-recortado`).
   */
  objetivo?: number;
  /**
   * De dónde viene la orden (F5, D-38): `directa` es la acción del jugador (un eje, un control, un botón de grupo) y `logica` la manda una salida de su lógica; el HUD dice «la regla manda» en esta última.
   * Ausente = `directa`: lo que genera `manejo-vehiculo` hoy no cambia.
   */
  origen?: 'directa' | 'logica';
  /**
   * Solo en el banco con dinamómetro (F6, aditivo): la carga que el freno variable pone al eje del motor anclado, en N·m (0 o más). Va en una orden `frenar` cuya `pieza`
   * es ese motor; con ella la `intensidad` no cuenta. La pide el jugador desde el panel del banco (tecla o toque, por `src/entrada/`) y la física la aplica tal cual.
   * Ausente: el banco frena como antes de F6.
   */
  cargaNm?: number;
  /** Solo en órdenes `marcha` (F19, D-179): subir, bajar o la marcha que se pone. Cuenta una vez, en el paso en que llega. La `intensidad` no cuenta. */
  marcha?: PedidoMarcha;
}

export interface OrdenesPiezas {
  paso: number;
  ordenes: OrdenPieza[];
  /** Suma de `demandaW`, en W. */
  demandaTotalW: number;
}

export type ResultadoManejo = { ok: true } | { ok: false; motivo: string };
