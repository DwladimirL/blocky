// Nodo `piezas-transmision` (F19, D-173): los giros en una copia. Una unión y un giro se copian igual: con las dos piezas en la copia, y con uid nuevo. Puro.
import type { Uid } from '../../contratos/comunes';
import type { ExtremoGiro, Giro } from '../../contratos/transmision';
import type { GrafoVehiculo } from '../../contratos/vehiculo';

/** Suma a `destino` los giros que van entre piezas de `mapa` (la de antes → su copia). `uidNuevo`: uno libre en `destino`. */
export function copiarGiros(destino: GrafoVehiculo, giros: readonly Giro[] | undefined, mapa: ReadonlyMap<Uid, Uid>, uidNuevo: (g: GrafoVehiculo) => Uid): void {
  const en = (e: ExtremoGiro): ExtremoGiro | null => (mapa.has(e.pieza) ? { ...e, pieza: mapa.get(e.pieza)! } : null);
  for (const x of giros ?? []) {
    const [a, b] = [en(x.a), en(x.b)];
    if (a && b) destino.giros = [...(destino.giros ?? []), { ...x, uid: uidNuevo(destino), a, b }];
  }
}

/** Los giros de adentro de un grupo de piezas, para guardarlos con ellas; ausente si no hay. */
export function girosDeAdentro(giros: readonly Giro[] | undefined, grupo: ReadonlySet<Uid>): { giros?: Giro[] } {
  const suyos = (giros ?? []).filter((x) => grupo.has(x.a.pieza) && grupo.has(x.b.pieza));
  return suyos.length ? { giros: structuredClone(suyos) } : {};
}
