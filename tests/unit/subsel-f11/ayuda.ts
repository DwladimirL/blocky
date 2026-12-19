// F11 · BL-T11-SUBSEL: un taller sin pantalla con un Bloque pasado a malla (`aMalla`, ids deterministas: vértices 0–7 por z, y, x; caras 8–13).
import { aMalla } from '../../../src/catalogo/malla';
import type { Uid } from '../../../src/contratos/comunes';
import type { MallaPieza } from '../../../src/contratos/malla';
import type { ContextoAcciones } from '../../../src/contratos/seleccion';
import { grafoVacio } from '../../../src/contratos/vehiculo';
import { EditorGizmo, type OpcionesGizmo } from '../../../src/editor/gizmo';
import { EditorSeleccion } from '../../../src/editor/seleccion';
import { ModeloVehiculo } from '../../../src/vehiculo/modelo';
import { def, poner } from '../taller-f9/ayuda';

export { def };

/** Un Bloque de 0,5 m pasado a malla (en el suelo, en el centro) con Modelar abierto, su selección y su gizmo. */
export function bloqueConMalla(op: { tecnico?: boolean; gizmo?: OpcionesGizmo; rotacion?: [number, number, number]; espejada?: boolean } = {}) {
  const modelo = new ModeloVehiculo(grafoVacio('Prueba F11'));
  const uid = poner(modelo, 'bloque');
  const g = modelo.grafo;
  const p = g.piezas.find((x) => x.uid === uid)!;
  if (op.rotacion) p.rotacion = op.rotacion;
  if (op.espejada) p.espejada = true;
  const r = aMalla(p, def(p.tipo));
  if (!r.ok) throw new Error(r.motivo);
  p.malla = r.malla;
  modelo.reemplazar(g);
  const f10: ContextoAcciones['f10'] = { listas: ['espejo', 'modoTecnico'], espejo: false, modoTecnico: !!op.tecnico };
  const sel = new EditorSeleccion(modelo, def, { contextoF10: () => f10 });
  const gizmo = new EditorGizmo(modelo, def, sel, op.gizmo ?? {});
  sel.elegir({ tipo: 'pieza', pieza: uid });
  const abierta = sel.abrirHerramienta('modelar');
  if (!abierta.ok) throw new Error(abierta.motivo);
  return { modelo, sel, gizmo, uid, f10 };
}

export const malla = (modelo: ModeloVehiculo, uid: Uid): MallaPieza => modelo.vista.piezas.find((p) => p.uid === uid)!.malla!;
export const vertice = (m: MallaPieza, id: number) => m.vertices.find((v) => v.id === id)!.p;
/** El id de la cara cuya normal mira a +Y (la de arriba). */
export const caraDeArriba = (m: MallaPieza) => m.caras.find((c) => c.v.every((i) => vertice(m, i)[1] > 0))!.id;
