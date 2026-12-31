// Nodo `render-escena` (BL-VR-31): los bordes de una pieza de catálogo, con memoria. Sacarlos (`EdgesGeometry`) es lo más caro de rehacer el taller, y al mover o cambiar una pieza
// los de las demás son los mismos.
import { BufferGeometry, EdgesGeometry, Float32BufferAttribute, type TypedArray } from 'three';
import type { DefinicionPieza } from '../contratos/catalogo';
import type { PiezaColocada } from '../contratos/vehiculo';

/** Formas distintas que se recuerdan por tipo de pieza: estirar una con el asa pasa por muchas. */
const MAX_FORMAS = 64;
/** Desde qué ángulo entre dos caras hay borde (`AspectoEstudio.md`): las de un cilindro de 24 lados no llegan. */
export const ANGULO_BORDE_GRADOS = 32;
const RECUERDOS = new WeakMap<DefinicionPieza, Map<string, TypedArray>>();

/** Los bordes de `geometria`, que es la de esa pieza en su marco, sin abollar. La geometría que devuelve es de quien la pide: la puede soltar. */
export function bordesDePieza(def: DefinicionPieza | undefined, p: PiezaColocada, geometria: BufferGeometry): BufferGeometry {
  // Una pieza moldeada o esculpida tiene bordes propios, y compararla cuesta casi lo que sacarlos.
  if (!def || p.malla || p.esculpido || p.rasgos) return new EdgesGeometry(geometria, ANGULO_BORDE_GRADOS);
  const { uid: _u, posicion: _p, rotacion: _r, enGrilla: _g, nombre: _n, conjunto: _c, soldadura: _s, gemela: _m, dano: _d, color: _k, acabado: _a, ...forma } = p;
  const clave = JSON.stringify(forma);
  let suyas = RECUERDOS.get(def);
  if (!suyas) RECUERDOS.set(def, (suyas = new Map()));
  let puntos = suyas.get(clave);
  if (!puntos) {
    const nueva = new EdgesGeometry(geometria, ANGULO_BORDE_GRADOS);
    puntos = nueva.getAttribute('position').array as TypedArray;
    nueva.dispose();
    if (suyas.size >= MAX_FORMAS) suyas.delete(suyas.keys().next().value!);
    suyas.set(clave, puntos);
  }
  return new BufferGeometry().setAttribute('position', new Float32BufferAttribute(puntos, 3));
}
