// Nodo `materiales-estudio` (F20, `AspectoEstudio.md`, «Cómo se marca lo elegido»): el contorno grueso de lo elegido mientras se prueba un color, para verlo sin tinte. Una línea de WebGL mide
// 1 px siempre: esta son tiras que miran a la cámara (*fat lines*).
import type { BufferGeometry, Color } from 'three';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';

const ANCHO_PX = 3.5;

/** El contorno de una pieza, para colgarlo de su malla. `bordes`: pares de puntos en su marco. No se toca y no hace sombra. */
export function contornoGrueso(bordes: BufferGeometry, color: Color): LineSegments2 {
  const g = new LineSegmentsGeometry();
  g.setPositions(bordes.getAttribute('position').array as Float32Array);
  const l = new LineSegments2(g, new LineMaterial({ color: color.getHex(), linewidth: ANCHO_PX, toneMapped: false }));
  l.name = 'bl-contorno-elegida';
  l.userData.contornoElegida = true;
  l.raycast = () => {};
  l.renderOrder = 2;
  return l;
}
