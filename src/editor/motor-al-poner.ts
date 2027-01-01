// Nodo `motor-en-taller` (F24) · lo que pasa al dejar un motor propio en el vehículo: toma el nombre que le puso el jugador y el cable del tanque, en el mismo paso de Deshacer. Puro.
// Baja con la pantalla del motor (`src/ui/motor-propio/enganche.ts`), que se lo da al taller: no va en la carga inicial.
import type { Uid } from '../contratos/comunes';
import { LARGO_MAX_NOMBRE_PIEZA } from '../contratos/nombres';
import type { GrafoVehiculo, PiezaColocada } from '../contratos/vehiculo';
import type { BuscarDef } from '../vehiculo/geometria';
import { comprobarNombrePieza } from '../vehiculo/nombres-pieza';
import { grafoConCable } from './candidata';

/** El nombre del motor para su pieza: recortado a lo que cabe y, si ya hay una pieza que se llama así, con número. Sin ninguno que sirva, el que ya tenía. */
export function nombreParaMotor(g: GrafoVehiculo, p: PiezaColocada, def: BuscarDef): string | undefined {
  const entero = p.motorPropio?.config.nombre ?? '';
  for (let n = 1; n < 20; n++) {
    const cola = n === 1 ? '' : ` ${n}`;
    const r = comprobarNombrePieza(g, p.uid, `${entero.slice(0, LARGO_MAX_NOMBRE_PIEZA - cola.length).trimEnd()}${cola}`, def);
    if (r.ok) return r.nombre;
  }
  return p.nombre;
}

/** El vehículo con el motor unido por cable a su primer tanque; el mismo si no hay tanque o ya tiene cable. */
export function conTanque(g: GrafoVehiculo, motor: Uid, def: BuscarDef): GrafoVehiculo {
  const esTanque = (uid: Uid) => def(g.piezas.find((p) => p.uid === uid)?.tipo ?? '')?.categoria === 'tanque';
  if (g.cables.some((c) => c.hasta === motor && esTanque(c.desde))) return g;
  const tanque = g.piezas.find((p) => esTanque(p.uid));
  return tanque ? grafoConCable(g, tanque.uid, motor) : g;
}

/** El vehículo con ese motor recién puesto, con su nombre y su cable. No toca el que recibe. */
export function alPonerMotor(g: GrafoVehiculo, motor: Uid, def: BuscarDef): GrafoVehiculo {
  const p = g.piezas.find((x) => x.uid === motor);
  const nombre = p && nombreParaMotor(g, p, def);
  return conTanque(nombre ? { ...g, piezas: g.piezas.map((x) => (x === p ? { ...x, nombre } : x)) } : g, motor, def);
}
