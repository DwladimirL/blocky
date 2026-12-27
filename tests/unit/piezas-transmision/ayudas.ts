import { Quaternion, Vector3 } from 'three';
import { cargarCatalogo, CATALOGO_F13 } from '../../../src/catalogo';
import { chasisDeEscalera } from '../../../src/catalogo/transmision-armada/ejemplo';
import type { Vec3 } from '../../../src/contratos/comunes';
import type { ExtremoGiro } from '../../../src/contratos/transmision';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { alDiaTransmision } from '../../../src/editor/conectores/cadena';
import { ponerLoQueFalta } from '../../../src/editor/conectores/sitios-transmision';
import { kitDeFabrica } from '../../../src/primeros-pasos/kits';
import { grafoConPrefijo } from '../../../src/rieles/convoy';
import { arbolesDeGiro } from '../../../src/transmision';
import { cuaternionDe, gradosDe } from '../../../src/vehiculo/geometria';
import { ModeloVehiculo } from '../../../src/vehiculo/modelo';

export const def = cargarCatalogo(CATALOGO_F13).obtener;

/** El chasis con las cuatro puestas y todo unido. */
export const completo = (g: GrafoVehiculo = chasisDeEscalera(), motor = 'm1') => ponerLoQueFalta(g, def, motor, true).grafo;

/** El chasis con un motor armado a mano, de lado: su volante da el giro hacia atrás. El motor se llama `qm1`. */
export function conMotorArmado(): GrafoVehiculo {
  const g = chasisDeEscalera();
  const chico = grafoConPrefijo(kitDeFabrica('kit-motor')!.crear(), 'q');
  const q = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 2);
  const v = chico.piezas.find((p) => p.tipo === 'motor-volante')!;
  const t = new Vector3(0, 0.7, 0.7).sub(new Vector3(...v.posicion).applyQuaternion(q));
  const r6 = (x: Vector3) => x.toArray().map((n) => Math.round(n * 1e6) / 1e6 || 0) as Vec3;
  const llevar = (p: Vec3) => r6(new Vector3(...p).applyQuaternion(q).add(t));
  const piezas = chico.piezas.filter((p) => p.uid !== 'qt1').map(({ conjunto: _c, ...p }) => ({ ...p, posicion: llevar(p.posicion), rotacion: gradosDe(q.clone().multiply(cuaternionDe(p.rotacion)), 0.001) as Vec3 }));
  const uniones = chico.uniones
    .filter((u) => u.a.pieza !== 'qt1' && u.b.pieza !== 'qt1')
    .map((u) => ({ ...u, ...(u.ancla ? { ancla: llevar(u.ancla) } : {}), ...(u.eje ? { eje: r6(new Vector3(...u.eje).applyQuaternion(q)) } : {}) }));
  const sinM1 = (x: string) => x !== 'm1';
  return {
    ...g,
    piezas: [...g.piezas.filter((p) => sinM1(p.uid)), ...piezas],
    uniones: [...g.uniones.filter((u) => sinM1(u.b.pieza)), ...uniones, { uid: 'u99', tipo: 'fija', a: { pieza: 'b1', punto: 'y+' }, b: { pieza: 'qm1', punto: 'base' } }],
    cables: [],
    controles: g.controles.filter((c) => sinM1(c.pieza)),
  };
}

/** Un modelo que lleva la transmisión al día en cada cambio, como en el juego. */
export function modeloCon(g: GrafoVehiculo): ModeloVehiculo {
  const m = new ModeloVehiculo(g);
  m.ponerFiltro((_antes, despues) => ({ ok: true, grafo: alDiaTransmision(despues, def) }));
  return m;
}

export const pieza = (g: Pick<GrafoVehiculo, 'piezas'>, tipo: string) => g.piezas.find((p) => p.tipo === tipo)!;
const papelDe = (g: GrafoVehiculo, e: ExtremoGiro) => `${g.piezas.find((p) => p.uid === e.pieza)!.tipo}.${e.brida}`;
/** Los giros dichos por tipo de pieza: no dependen de los uids. */
export const girosDichos = (g: GrafoVehiculo): string[] => (g.giros ?? []).map((x) => [papelDe(g, x.a), papelDe(g, x.b)].sort().join(' – ')).sort();
export const llega = (g: GrafoVehiculo): boolean => arbolesDeGiro(g, def).some((a) => !a.falta && a.ruedas.length === 2);
