// Ayudas de las pruebas de F22: piezas del catálogo real puestas a mano.
import { Euler, Quaternion, Vector3 } from 'three';
import { cargarCatalogo, CATALOGO_F13 } from '../../../src/catalogo';
import type { Uid, Vec3 } from '../../../src/contratos/comunes';
import { grafoVacio, type GrafoVehiculo, type PiezaColocada, type Union } from '../../../src/contratos/vehiculo';
import type { ReferenciaPuesta } from '../../../src/relaciones/referencia';
import { referenciasDe } from '../../../src/relaciones/referencia';
import { resolverRelaciones, type RelacionesResueltas, type ResultadoRelaciones } from '../../../src/relaciones/resolver';
import type { ClaseReferencia, Pose, RelacionPosicion } from '../../../src/relaciones/tipos';

export const def = cargarCatalogo(CATALOGO_F13).obtener;

export const pieza = (uid: Uid, tipo: string, posicion: Vec3, mas: Partial<PiezaColocada> = {}): PiezaColocada => ({ uid, tipo, posicion, rotacion: [0, 0, 0], enGrilla: false, ...mas });
export const escalado = (escala: Vec3): Partial<PiezaColocada> => ({ parametros: { escala, ahusado: 0, densidadKgM3: 500 } });
export const grafo = (piezas: PiezaColocada[], uniones: Union[] = []): GrafoVehiculo => ({ ...grafoVacio(), piezas, uniones });
export const fija = (uid: string, a: string, b: string): Union => ({ uid, tipo: 'fija', a: { pieza: a, punto: 'y+' }, b: { pieza: b, punto: 'y-' } });

/** La cara (o el borde, el eje) de una pieza que mira hacia `dir` en el vehículo; de varias, la más grande. */
export function ref(g: GrafoVehiculo, uid: Uid, clase: ClaseReferencia, dir?: Vec3, cerca?: Vec3): ReferenciaPuesta {
  let l = referenciasDe(g, def, uid, clase);
  if (dir) {
    const d = new Vector3(...dir).normalize();
    l = l.filter((r) => (clase === 'cara' ? r.direccion!.dot(d) : Math.abs(r.direccion!.dot(d))) > 0.999);
  }
  if (cerca) l.sort((a, b) => a.punto.distanceTo(new Vector3(...cerca)) - b.punto.distanceTo(new Vector3(...cerca)));
  else l.sort((a, b) => (b.areaM2 ?? 0) - (a.areaM2 ?? 0));
  if (!l[0]) throw new Error(`${uid} no tiene ${clase} hacia ${dir}`);
  return l[0];
}

export const resuelto = (r: ResultadoRelaciones): RelacionesResueltas => {
  if (!r.ok) throw new Error(`${r.codigo}: ${r.motivo}`);
  return r;
};
export const resolver = (g: GrafoVehiculo, rs: RelacionPosicion[]) => resuelto(resolverRelaciones(g, def, rs));

/** Una referencia puesta, después de mover su pieza a `poses`. */
export function movida(g: GrafoVehiculo, r: ReferenciaPuesta, poses: ReadonlyMap<Uid, Pose>): { punto: Vector3; direccion: Vector3 | null } {
  const n = poses.get(r.ref.pieza);
  const p = g.piezas.find((x) => x.uid === r.ref.pieza)!;
  if (!n) return r;
  const q0 = new Quaternion().setFromEuler(new Euler(...(p.rotacion.map((x) => (x * Math.PI) / 180) as Vec3), 'XYZ'));
  const dq = new Quaternion(...n.giro).multiply(q0.invert());
  return { punto: r.punto.clone().sub(new Vector3(...p.posicion)).applyQuaternion(dq).add(new Vector3(...n.posicion)), direccion: r.direccion && r.direccion.clone().applyQuaternion(dq) };
}
