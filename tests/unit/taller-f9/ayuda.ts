// F9 · BL-T9-EDITOR: armar vehículos de prueba con la API del editor (la misma candidata que usa el taller al colocar), sin pantalla.
import { Vector3 } from 'three';
import { cargarCatalogo } from '../../../src/catalogo';
import type { Uid } from '../../../src/contratos/comunes';
import { grafoVacio } from '../../../src/contratos/vehiculo';
import { candidataEnPunto, candidataEnSuelo, puntosLibres } from '../../../src/editor/candidata';
import { EditorGizmo } from '../../../src/editor/gizmo';
import { EditorSeleccion } from '../../../src/editor/seleccion';
import { ModeloVehiculo } from '../../../src/vehiculo/modelo';

export const def = cargarCatalogo().obtener;

/** Coloca una pieza como lo hace el taller al confirmar la candidata: en el suelo (la primera) o en el punto libre `punto` de `en`. Devuelve su uid. */
export function poner(modelo: ModeloVehiculo, tipo: string, en?: { pieza: Uid; punto: string }, giro: [number, number, number] = [0, 0, 0]): Uid {
  const g = modelo.grafo;
  const c = en
    ? candidataEnPunto(g, def, tipo, puntosLibres(g, def).find((p) => p.pieza === en.pieza && p.id === en.punto)!, giro)
    : candidataEnSuelo(g, def, tipo, new Vector3(0, 0, 0), giro);
  if (!c || !c.valida) throw new Error(`no se puede poner ${tipo}: ${c?.motivo ?? 'sin punto'}`);
  modelo.colocar(c.pieza, c.uniones, c.controles);
  return c.pieza.uid;
}

/** Un modelo con su editor de selección y su gizmo. */
export function taller(nombre = 'Prueba F9') {
  const modelo = new ModeloVehiculo(grafoVacio(nombre));
  const sel = new EditorSeleccion(modelo, def);
  const gizmo = new EditorGizmo(modelo, def, sel);
  return { modelo, sel, gizmo };
}

/** Tres bloques en fila en Z (b1 al centro, b2 adelante, b3 atrás) y una rueda a la izquierda de b1. */
export function fila() {
  const t = taller();
  const b1 = poner(t.modelo, 'bloque');
  const b2 = poner(t.modelo, 'bloque', { pieza: b1, punto: 'z+' });
  const b3 = poner(t.modelo, 'bloque', { pieza: b1, punto: 'z-' });
  const r = poner(t.modelo, 'rueda', { pieza: b1, punto: 'x+' });
  return { ...t, b1, b2, b3, r };
}

export const pieza = (modelo: ModeloVehiculo, uid: Uid) => modelo.vista.piezas.find((p) => p.uid === uid)!;
