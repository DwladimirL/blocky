// BL-VR-31: los bordes que se recuerdan son los mismos que se sacarían de nuevo, y cambian con la forma de la pieza.
import { BoxGeometry, EdgesGeometry } from 'three';
import { expect, it } from 'vitest';
import type { PiezaColocada } from '../../../src/contratos/vehiculo';
import { bordesDePieza } from '../../../src/render/bordes';
import { def } from '../motor-chico/ayudas';

const pieza = (uid: string, mas: Partial<PiezaColocada> = {}): PiezaColocada => ({ uid, tipo: 'bloque', posicion: [0, 0, 0], rotacion: [0, 0, 0], enGrilla: true, ...mas });
const puntos = (g: { getAttribute(n: string): { array: ArrayLike<number> } }) => [...(g.getAttribute('position').array as Float32Array)];

it('se recuerdan por forma, no por pieza ni por lugar', () => {
  const uno = new BoxGeometry(0.5, 0.5, 0.5);
  const otro = new BoxGeometry(1, 0.5, 0.5);
  const a = bordesDePieza(def('bloque'), pieza('a'), uno);
  expect(puntos(a)).toEqual(puntos(new EdgesGeometry(uno, 30)));
  const b = bordesDePieza(def('bloque'), pieza('b', { posicion: [3, 0, 0] }), uno);
  expect(puntos(b)).toEqual(puntos(a));
  // Cada quien suelta la suya: no comparten memoria.
  expect(b.getAttribute('position').array).not.toBe(a.getAttribute('position').array);
  const c = bordesDePieza(def('bloque'), pieza('a', { medidas: { ancho: 1000 } }), otro);
  expect(puntos(c)).toEqual(puntos(new EdgesGeometry(otro, 30)));
});
