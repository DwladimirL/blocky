// `src/render/escena/` · la geometría de cada pieza.
import { BoxGeometry, BufferGeometry, Color, CylinderGeometry, Float32BufferAttribute, SphereGeometry, Vector3, type BufferGeometry as Geo } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { esParametrica, geometriaForma, parametrosEfectivos } from '../../catalogo/parametricas/forma';
import type { DefinicionPieza, FormaCollider } from '../../contratos/catalogo';
import type { PiezaColocada } from '../../contratos/vehiculo';
import { medidaDeRuedaDibujada } from '../rueda-dibujo';
import { colliderEscalado, esculpidaDe } from '../../vehiculo/geometria';
import { geometriaDeMalla } from '../caja-control';
import { geometriaDeTransmision } from '../transmision';

/** La geometría con todos sus vértices de un color. Cambia `g`. */
export function pintada(g: BufferGeometry, color: Color): BufferGeometry {
  const n = g.getAttribute('position').count;
  const c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) color.toArray(c, i * 3);
  return g.setAttribute('color', new Float32BufferAttribute(c, 3));
}

export function geometriaDe(c: FormaCollider): Geo {
  if (c.tipo === 'caja') return new BoxGeometry(...c.medidas);
  if (c.tipo === 'esfera') return new SphereGeometry(c.radio, 20, 14);
  const g = new CylinderGeometry(c.radio, c.radio, c.alto, 24);
  if (c.eje === 'x') g.rotateZ(Math.PI / 2);
  if (c.eje === 'z') g.rotateX(Math.PI / 2);
  return g;
}

/**
 * Una rueda (BL-MOD parte 7): la goma y, si tiene llanta, el aro del centro un poco más ancho que la goma y la maza; así se lee como rueda y no
 * como un disco o un engranaje. Una sola geometría (un material): sus bordes dibujan los círculos de la llanta.
 */
export function geometriaRueda(radioM: number, anchoM: number, eje: 'x' | 'y' | 'z', llantaPct: number): Geo {
  const goma = geometriaDe({ tipo: 'cilindro', radio: radioM, alto: anchoM, eje });
  if (llantaPct <= 0) return goma;
  const r = (radioM * llantaPct) / 100;
  const aro = geometriaDe({ tipo: 'cilindro', radio: r, alto: anchoM * 1.08, eje });
  const maza = geometriaDe({ tipo: 'cilindro', radio: Math.max(r * 0.3, 0.005), alto: anchoM * 1.16, eje });
  return mergeGeometries([goma.toNonIndexed(), aro.toNonIndexed(), maza.toNonIndexed()]) ?? goma;
}

/** La malla de una pieza: toda forma nueva sale de una forma base con parámetros (`piezas-parametricas`). */
export function geometriaPieza(def: DefinicionPieza | undefined, p: PiezaColocada): Geo {
  // F19 (D-174): el acople, la caja, el cardán y el diferencial tienen su dibujo aparte de la definición.
  const deTransmision = geometriaDeTransmision(def, p);
  if (deTransmision) return deTransmision;
  // Una rueda con medida elegida se dibuja con ese radio y ese ancho (D-43), los mismos que usa la física.
  const rueda = medidaDeRuedaDibujada(def, p);
  if (rueda) return geometriaRueda(rueda.radioM, rueda.anchoM, rueda.eje, rueda.llantaPct);
  if (p.malla && p.malla.vertices.length > 0) return geometriaDeMalla(p.malla); // F11 (BL-T11-HOJAS): la pieza moldeada se dibuja con su malla.
  const esculpida = def ? esculpidaDe(def, p) : null;
  if (esculpida) return esculpida.malla();
  if (def && esParametrica(def)) return geometriaForma(def, parametrosEfectivos(def, p.parametros));
  return geometriaDe(def ? colliderEscalado(def, p) : { tipo: 'caja', medidas: [0.5, 0.5, 0.5] });
}

/** La escala del dibujo de una pieza: (−1, 1, 1) si está `espejada` (F10, D-92: reflejada en su X local), si no (1, 1, 1). */
export function escalaDeDibujo(p: Pick<PiezaColocada, 'espejada'>): Vector3 {
  return new Vector3(p.espejada ? -1 : 1, 1, 1);
}
