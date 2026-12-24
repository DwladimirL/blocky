// Ayudas de BL-T17-MESA (D-148): un vehículo con un motor chico armado como conjunto, montado o suelto a un lado.
import type { DefinicionPieza } from '../../../src/contratos/catalogo';
import type { Vec3 } from '../../../src/contratos/comunes';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { ManoEncaje, type PunteroMano } from '../../../src/editor/conectores/mano';
import { basesDeConjunto, defEnLaMano, montarConjunto, TIPO_CONJUNTO, type MontajeConjunto } from '../../../src/editor/mesa/montar';
import { moverGrupo } from '../../../src/editor/grupo';
import { armar, def } from '../motor-chico/ayudas';

export { def };
export const ID = 'conjunto-1';
export const ORDEN = ['bloque', 'ciguenal', 'biela', 'piston', 'culata'] as const;

/** El motor armado con el encaje sobre el chasis, con sus cinco piezas en el conjunto 1. */
export function conMotorMontado(): GrafoVehiculo {
  const g = armar(ORDEN).grafo;
  return { ...g, piezas: g.piezas.map((p) => (p.uid === 'b1' ? p : { ...p, conjunto: ID })), conjuntos: [{ id: ID, nombre: 'Motor', posicion: [0, 0.5, 0], rotacion: [0, 0, 0] }] };
}
export const delMotor = (g: GrafoVehiculo) => g.piezas.filter((p) => p.conjunto === ID).map((p) => p.uid);

/** El mismo motor, suelto a 2 m del chasis. */
export function conMotorSuelto(): GrafoVehiculo {
  const g = conMotorMontado();
  const r = moverGrupo(g, def, delMotor(g), [2, -0.5, 0]);
  if (!r.ok) throw new Error(r.motivo);
  return r.grafo;
}

/** El conjunto entero en la mano, apuntado como en el taller. */
export function montarApuntando(g: GrafoVehiculo, puntero: PunteroMano, op: { suelto?: boolean; gira?: 'x' | 'y' | 'z' } = {}, id = ID): MontajeConjunto | null {
  const base = basesDeConjunto(g, def, id)[0]!;
  const enMano = defEnLaMano(g, def, id, base, 'Motor')!;
  const conAlias = (t: string): DefinicionPieza | undefined => (t === TIPO_CONJUNTO ? enMano.def : def(t));
  const vista = { ...g, piezas: g.piezas.filter((p) => p.conjunto !== id) };
  const mano = new ManoEncaje(() => vista, conAlias);
  mano.tomar(TIPO_CONJUNTO, enMano.extras);
  if (op.gira) for (let i = 0; i < 6; i++) mano.girar(15, op.gira);
  const c = mano.apuntar(puntero).candidata;
  return c ? montarConjunto(g, def, id, base, c, op) : null;
}
export const desdeArriba = (x: number, y: number, z: number): [Vec3, Vec3] => [[x, y, z], [0.15, 1, 0.25]];
