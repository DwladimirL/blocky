// Entrada pura del editor para la familia de extruir y el boceto (F11 · BL-T11-OPS-A, criterio 14, D-97): extruir una cara, el hueco ciego o que atraviesa,
// barrer por un trazo y el boceto en vista exacta, sobre una pieza colocada. Cada una devuelve la vista previa (`VistaPreviaMalla`: masa y volumen antes →
// después, o el motivo por el que no se aplica) y la pieza nueva; con el modo espejo, `operarConEspejo` de `./booleanas` la repite en la gemela.
// La pieza pasa a malla con la primera operación (aviso una vez, `pasoAMalla`); deshacer la devuelve de fábrica (`sinMalla`). No toca el grafo.
import { boceto, type PedidoBocetoConAtravesar } from '../../catalogo/malla/operaciones/boceto';
import { barrer, extruir, MARGEN_HUECO_POR_DEFECTO_MM, type PedidoExtruirConMargen } from '../../catalogo/malla/operaciones/extruir';
import type { DefinicionPieza } from '../../contratos/catalogo';
import type { IdCara, PedidoBarrer } from '../../contratos/malla';
import type { PiezaColocada } from '../../contratos/vehiculo';
import { vistaPreviaMoldear, type VistaPreviaPieza } from './booleanas';

type Opciones = { topeTriangulos?: number };

/** Extruir (distancia > 0) o hueco (distancia < 0, con margen; `atravesar` para la resta de lado a lado) sobre una pieza. Pura. */
export function extruirPieza(
  pieza: PiezaColocada,
  def: DefinicionPieza | undefined,
  pedido: PedidoExtruirConMargen,
  opciones: Opciones = {},
): VistaPreviaPieza {
  return vistaPreviaMoldear(pieza, def, (m) => extruir(m, pedido), opciones);
}

/**
 * El hueco de la hoja (BL-P9 `Malla.md` 8): `hondoMm` positivo hacia adentro de las caras elegidas, con `margenMm` (por defecto 100 mm) y el interruptor
 * Atravesar. Es extruir con la distancia negativa (D-97). Pura.
 */
export function huecoEnPieza(
  pieza: PiezaColocada,
  def: DefinicionPieza | undefined,
  pedido: { caras: IdCara[]; hondoMm: number; margenMm?: number; atravesar?: boolean },
  opciones: Opciones = {},
): VistaPreviaPieza {
  const p: PedidoExtruirConMargen = { caras: pedido.caras, distanciaMm: -pedido.hondoMm, margenMm: pedido.margenMm ?? MARGEN_HUECO_POR_DEFECTO_MM };
  if (pedido.atravesar) p.atravesar = true;
  return extruirPieza(pieza, def, p, opciones);
}

/** Barrer las caras elegidas por un trazo de puntos en mm (marco de la pieza; el primero sobre la cara). Pura. */
export function barrerPieza(pieza: PiezaColocada, def: DefinicionPieza | undefined, pedido: PedidoBarrer, opciones: Opciones = {}): VistaPreviaPieza {
  return vistaPreviaMoldear(pieza, def, (m) => barrer(m, pedido), opciones);
}

/** El boceto en vista exacta: extruir (une) o cortar (resta) el contorno sobre la pieza. Pura. */
export function bocetoEnPieza(
  pieza: PiezaColocada,
  def: DefinicionPieza | undefined,
  pedido: PedidoBocetoConAtravesar,
  opciones: Opciones = {},
): VistaPreviaPieza {
  return vistaPreviaMoldear(pieza, def, (m) => boceto(m, pedido), opciones);
}
