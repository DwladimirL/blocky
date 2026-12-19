// BL-VR-7: el carro de ejemplo con sus 4 ruedas unidas con «Unir» (bisagra con `ancla` en la cara del bloque), para las pruebas unitarias y la de punta a punta.
import type { Vec3 } from '../../../src/contratos/comunes';
import { CARRO_EJEMPLO } from '../../../src/contratos/ejemplos';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { unir } from '../../../src/editor/unir';
import type { BuscarDef } from '../../../src/vehiculo/geometria';

/** `desdeRueda`: el primer toque de «Unir» es la rueda (si no, el bloque). `separacionM`: la rueda corrida hacia afuera, sin tocar el chasis. */
export function carroConUnir(def: BuscarDef, desdeRueda = false, separacionM = 0): GrafoVehiculo {
  let g = structuredClone(CARRO_EJEMPLO);
  g.nombre = 'Carro con ruedas de «Unir»';
  for (const [r, bloque] of [['r1', 'b1'], ['r2', 'b2'], ['r3', 'b5'], ['r4', 'b6']] as const) {
    g.uniones = g.uniones.filter((u) => u.a.pieza !== r && u.b.pieza !== r);
    const p = g.piezas.find((x) => x.uid === r)!;
    const lado = Math.sign(p.posicion[0]);
    p.posicion = [p.posicion[0] + lado * separacionM, p.posicion[1], p.posicion[2]];
    const ancla: Vec3 = [lado * 0.5, 0.25, p.posicion[2]];
    const res = desdeRueda ? unir(g, def, r, bloque, { tipo: 'bisagra', ancla }) : unir(g, def, bloque, r, { tipo: 'bisagra', ancla });
    if (!res.ok) throw new Error(res.motivo);
    g = res.grafo;
  }
  return g;
}
