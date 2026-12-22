// Nodo `rasgos-pieza` (F16 · BL-T16-RASGOS): las letras y cifras del sello, dibujadas a trazos para el juego (sin fuentes de terceros). Cada una es una lista de
// trazos en una caja de alto 10 (la línea de base en y = 0) y ancho 6 o el que pida; el grueso lo pone `formas.ts`. Una curva es un arco de `a`. Puro.
import type { PuntoCara } from '../../../contratos/rasgos';

/** Un arco de elipse como puntos: centro, radios y ángulos en grados (antihorario si `hasta` > `desde`). */
function a(cx: number, cy: number, rx: number, ry: number, desde: number, hasta: number): PuntoCara[] {
  const pasos = Math.max(2, Math.round(Math.abs(hasta - desde) / 30));
  return Array.from({ length: pasos + 1 }, (_, i) => {
    const g = ((desde + ((hasta - desde) * i) / pasos) * Math.PI) / 180;
    return [cx + rx * Math.cos(g), cy + ry * Math.sin(g)] as PuntoCara;
  });
}

/** Un trazo; `cerrado` si su última punta se une con la primera (que no se repite). */
export interface TrazoLetra {
  p: PuntoCara[];
  cerrado?: true;
}
const t = (...p: PuntoCara[]): TrazoLetra => ({ p });
const anillo = (cx: number, cy: number, rx: number, ry: number): TrazoLetra => ({ p: a(cx, cy, rx, ry, 0, 360).slice(0, -1), cerrado: true });

const N: TrazoLetra[] = [t([0, 0], [0, 10], [6, 0], [6, 10])];

export const LETRAS: Record<string, TrazoLetra[]> = {
  A: [t([0, 0], [3, 10], [6, 0]), t([1.05, 3.5], [4.95, 3.5])],
  B: [{ p: [[0, 0], [0, 10], ...a(3.2, 7.6, 2.4, 2.4, 90, -90), ...a(3.4, 2.6, 2.6, 2.6, 90, -90)], cerrado: true }, t([0, 5.2], [3.2, 5.2])],
  C: [t(...a(3.2, 5, 3.2, 5, 45, 315))],
  D: [{ p: [[0, 0], [0, 10], ...a(2, 5, 4, 5, 90, -90)], cerrado: true }],
  E: [t([5.5, 0], [0, 0], [0, 10], [5.5, 10]), t([0, 5.2], [4.6, 5.2])],
  F: [t([0, 0], [0, 10], [5.5, 10]), t([0, 5.2], [4.6, 5.2])],
  G: [t(...a(3.2, 5, 3.2, 5, 45, 360), [3.6, 5])],
  H: [t([0, 0], [0, 10]), t([6, 0], [6, 10]), t([0, 5], [6, 5])],
  I: [t([0, 0], [0, 10])],
  J: [t([5, 10], ...a(2.5, 2.8, 2.5, 2.8, 0, -160))],
  K: [t([0, 0], [0, 10]), t([5.8, 10], [0, 4], [5.8, 0])],
  L: [t([0, 10], [0, 0], [5.4, 0])],
  M: [t([0, 0], [0, 10], [3.6, 3.6], [7.2, 10], [7.2, 0])],
  N,
  Ñ: [t([0, 0], [0, 7.2], [6, 0], [6, 7.2]), t([1, 9.2], [2.2, 10], [3.8, 9.2], [5, 10])],
  O: [anillo(3.4, 5, 3.4, 5)],
  P: [t([0, 0], [0, 10], ...a(3.2, 7.4, 2.6, 2.6, 90, -90), [0, 4.8])],
  Q: [anillo(3.4, 5, 3.4, 5), t([4, 2.6], [6.8, -0.6])],
  R: [t([0, 0], [0, 10], ...a(3.2, 7.4, 2.6, 2.6, 90, -90), [0, 4.8]), t([2.8, 4.8], [5.8, 0])],
  S: [t(...a(3, 7.4, 2.8, 2.6, 35, 270), ...a(3, 2.4, 3, 2.4, 90, -145).slice(1))],
  T: [t([0, 10], [6.4, 10]), t([3.2, 10], [3.2, 0])],
  U: [t([0, 10], ...a(3, 3, 3, 3, 180, 360), [6, 10])],
  V: [t([0, 10], [3, 0], [6, 10])],
  W: [t([0, 10], [2.2, 0], [4.4, 8], [6.6, 0], [8.8, 10])],
  X: [t([0, 0], [6, 10]), t([0, 10], [6, 0])],
  Y: [t([0, 10], [3.2, 4.6], [6.4, 10]), t([3.2, 4.6], [3.2, 0])],
  Z: [t([0, 10], [5.8, 10], [0, 0], [5.8, 0])],
  0: [anillo(3, 5, 3, 5)],
  1: [t([0, 7.6], [2.4, 10], [2.4, 0])],
  2: [t(...a(2.9, 7.2, 2.9, 2.8, 165, -35), [0, 0], [5.8, 0])],
  3: [t(...a(2.7, 7.6, 2.6, 2.4, 150, -90), ...a(2.7, 2.6, 3, 2.6, 90, -150).slice(1))],
  4: [t([4.4, 0], [4.4, 10], [0, 3], [6.2, 3])],
  5: [t([5.2, 10], [0.6, 10], [0.2, 5.4], ...a(2.8, 3.1, 3, 3.1, 110, -145))],
  6: [anillo(3, 3, 3, 3), t([4.8, 10], [1.8, 6.4], [0.1, 3.6])],
  7: [t([0, 10], [5.8, 10], [2, 0])],
  8: [anillo(3, 7.6, 2.5, 2.4), anillo(3, 2.6, 3, 2.6)],
  9: [anillo(3, 7, 3, 3), t([1.2, 0], [4.2, 3.6], [5.9, 6.4])],
};
