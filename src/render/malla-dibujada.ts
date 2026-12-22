// Nodo `render-escena` · F16 (A2 de la puerta): lo que la tarjeta gráfica necesita de una malla de la vista previa (triángulos, normales, bordes y qué números
// son del piso), ya en arreglos. Lo arma el worker de la vista previa, así el cuadro que la recibe solo la pone. Usa lo mismo con que la escena dibuja una pieza
// que ya es malla (`geometriaDeMalla` y `EdgesGeometry`): lo que se ve al jalar es lo que queda al soltar. Puro salvo three.
import { BufferGeometry, EdgesGeometry, Float32BufferAttribute } from 'three';
import type { MoldeHondo } from '../catalogo/malla/rasgos';
import { MM_POR_M, type MallaPieza } from '../contratos/malla';
import { geometriaDeMalla } from './caja-control';

/** Desde este ángulo entre dos caras se dibuja su borde, como en la escena. */
export const BORDE_GRADOS = 30;

export interface CalcoMolde {
  molde: MoldeHondo;
  /** De cada geometría, los números de su `position` que son la altura de un vértice del piso, y cuánto valen con el hondo del molde (m). */
  partes: { geo: BufferGeometry; lugares: ArrayLike<number>; base: number }[];
}

/** Los números de `position` que son la altura de un vértice del piso del molde. Pura. */
export function lugaresDelPiso({ eje, fondo, malla }: MoldeHondo, position: ArrayLike<number>): number[] {
  const mm = (k: number) => Math.round(position[k]! * MM_POR_M);
  const suyos = new Set([...fondo].map((i) => malla.vertices[i]!.p.join()));
  const alturas = new Set([...fondo].map((i) => malla.vertices[i]!.p[eje]));
  const lugares: number[] = [];
  // Casi todos los vértices están a otra altura: solo de los demás se arma la clave.
  for (let k = 0; k < position.length; k += 3) if (alturas.has(mm(k + eje)) && suyos.has(`${mm(k)},${mm(k + 1)},${mm(k + 2)}`)) lugares.push(k + eje);
  return lugares;
}

/** Cuánto vale la altura del piso en el molde (m). */
export const baseDelPiso = ({ eje, fondo, malla }: MoldeHondo): number => malla.vertices[[...fondo][0]!]!.p[eje] / MM_POR_M;

/** Qué se corre en unas geometrías hechas con la malla del molde (la de la pieza y la de sus bordes). Pura. */
export function calcoDe(molde: MoldeHondo, geos: readonly BufferGeometry[]): CalcoMolde {
  const base = baseDelPiso(molde);
  return { molde, partes: geos.map((geo) => ({ geo, lugares: lugaresDelPiso(molde, geo.getAttribute('position').array), base })) };
}

export interface MallaDibujada {
  puntos: Float32Array;
  normales: Float32Array;
  /** Los segmentos de sus bordes. */
  bordes: Float32Array;
  /** Qué números de `puntos` y de `bordes` se corren con el hondo, si hay molde. */
  piso: { puntos: Uint32Array; bordes: Uint32Array } | null;
}

/** La malla lista para dibujar. Con molde, `malla` es la del molde. Pura. */
export function dibujarMalla(malla: Pick<MallaPieza, 'vertices' | 'caras'>, molde: MoldeHondo | null): MallaDibujada {
  const geo = geometriaDeMalla(malla);
  const puntos = geo.getAttribute('position').array as Float32Array;
  const bordes = new EdgesGeometry(geo, BORDE_GRADOS).getAttribute('position').array as Float32Array;
  return {
    puntos,
    normales: geo.getAttribute('normal').array as Float32Array,
    bordes,
    piso: molde && { puntos: Uint32Array.from(lugaresDelPiso(molde, puntos)), bordes: Uint32Array.from(lugaresDelPiso(molde, bordes)) },
  };
}

/** Los arreglos de una malla dibujada, para pasarlos de un hilo a otro sin copiarlos. */
export const buffersDe = (d: MallaDibujada): ArrayBufferLike[] => [d.puntos, d.normales, d.bordes, ...(d.piso ? [d.piso.puntos, d.piso.bordes] : [])].map((a) => a.buffer);

/** Las dos geometrías de una malla dibujada: la de la pieza y la de sus bordes. Copian los arreglos, que el hondo corre después. */
export function geometriasDe(d: MallaDibujada): { pieza: BufferGeometry; bordes: BufferGeometry } {
  const pieza = new BufferGeometry();
  pieza.setAttribute('position', new Float32BufferAttribute(d.puntos, 3));
  pieza.setAttribute('normal', new Float32BufferAttribute(d.normales, 3));
  const bordes = new BufferGeometry();
  bordes.setAttribute('position', new Float32BufferAttribute(d.bordes, 3));
  return { pieza, bordes };
}
