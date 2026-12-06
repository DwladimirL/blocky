// F10 · BL-T10-SIMETRIA: el dibujo de las piezas espejadas (escala −1 en X local, caras hacia afuera) y el plano X = 0 del modo espejo.
import { BoxGeometry, BufferGeometry, Color, Matrix3, Mesh, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { PiezaColocada } from '../../../src/contratos/vehiculo';
import { moverPunto } from '../../../src/editor/esculpir';
import { duplicarVolteado } from '../../../src/editor/simetria';
import { dibujoPlanoEspejo, escalaDeDibujo, MARGEN_PLANO_ESPEJO_M } from '../../../src/render/escena';
import { cajaVehiculo, cuaternionDe, esculpidaDe } from '../../../src/vehiculo/geometria';
import { CENTRO_Y_LADO, def } from './ayuda';

/** La malla de una pieza como la arma `Escena.mallaPieza`: posición, giro y escala de dibujo. */
function malla(geo: BufferGeometry, p: PiezaColocada): Mesh {
  const m = new Mesh(geo);
  m.position.set(...p.posicion);
  m.quaternion.copy(cuaternionDe(p.rotacion));
  m.scale.copy(escalaDeDibujo(p));
  m.updateMatrixWorld(true);
  return m;
}

/** Comprueba, en el marco del mundo, que la normal de cada vértice apunta hacia afuera del centro de la malla y que el orden de los vértices de cada triángulo, tal como lo dibuja three.js, da caras hacia afuera. */
function carasHaciaAfuera(m: Mesh): { normales: number; triangulos: number; total: number } {
  const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry;
  g.computeVertexNormals();
  const pos = g.getAttribute('position');
  const nor = g.getAttribute('normal');
  const nm = new Matrix3().getNormalMatrix(m.matrixWorld);
  const centro = new Vector3();
  g.computeBoundingBox();
  g.boundingBox!.getCenter(centro).applyMatrix4(m.matrixWorld);
  // three.js dibuja con el frente en el sentido horario cuando el determinante del objeto es negativo (WebGLRenderer, `frontFaceCW`).
  const horario = m.matrixWorld.determinant() < 0;
  let normales = 0;
  let triangulos = 0;
  for (let i = 0; i < pos.count; i += 3) {
    const v = [0, 1, 2].map((k) => new Vector3(pos.getX(i + k), pos.getY(i + k), pos.getZ(i + k)).applyMatrix4(m.matrixWorld));
    const medio = v[0]!.clone().add(v[1]!).add(v[2]!).divideScalar(3);
    const haciaAfuera = medio.clone().sub(centro);
    for (let k = 0; k < 3; k++) {
      const n = new Vector3(nor.getX(i + k), nor.getY(i + k), nor.getZ(i + k)).applyMatrix3(nm).normalize();
      if (n.dot(haciaAfuera) > 0) normales++;
    }
    const cara = new Vector3().subVectors(v[1]!, v[0]!).cross(new Vector3().subVectors(v[2]!, v[0]!));
    if ((horario ? -1 : 1) * cara.dot(haciaAfuera) > 0) triangulos++;
  }
  return { normales, triangulos, total: pos.count / 3 };
}

describe('dibujo de una pieza espejada', () => {
  it('la escala de dibujo es −1 en X solo con la marca', () => {
    expect(escalaDeDibujo({ espejada: true }).toArray()).toEqual([-1, 1, 1]);
    expect(escalaDeDibujo({}).toArray()).toEqual([1, 1, 1]);
  });

  it('una caja girada y espejada tiene sus normales y sus caras hacia afuera', () => {
    const p: PiezaColocada = { uid: 'x', tipo: 'bloque', posicion: [-0.6, 0.4, 0.2], rotacion: [15, -30, 45], enGrilla: false, espejada: true };
    const m = malla(new BoxGeometry(0.5, 0.3, 0.2), p);
    expect(m.matrixWorld.determinant()).toBeLessThan(0);
    const r = carasHaciaAfuera(m);
    expect(r.normales).toBe(r.total * 3);
    expect(r.triangulos).toBe(r.total);
  });

  it('la gemela de una pieza esculpida tiene sus normales y sus caras hacia afuera, igual que la original', () => {
    const g = duplicarVolteado(CENTRO_Y_LADO, def, ['d1']).grafo;
    const e = moverPunto(g, def, 'd1', 'v6', [0.25, 0.375, -0.25], { vecinas: 'quietas' });
    const p = e.grafo.piezas.find((x) => x.uid === 'd1')!;
    // La gemela con la misma forma (lo que hace el espejo en vivo).
    const gem = { ...g.piezas.find((x) => x.uid === p.gemela)!, esculpido: structuredClone(p.esculpido) };
    for (const q of [p, gem]) {
      const geo = esculpidaDe(def(q.tipo)!, q)!.malla();
      const r = carasHaciaAfuera(malla(geo, q));
      expect(r.normales / (r.total * 3)).toBeGreaterThan(0.95);
      expect(r.triangulos).toBe(r.total);
    }
  });
});

describe('plano X = 0 del modo espejo', () => {
  const color = new Color('#b8332a');

  it('es una franja en X = 0 del color del eje X al 16 % con borde discontinuo, que envuelve al vehículo', () => {
    const caja = cajaVehiculo(CENTRO_Y_LADO, def);
    const g = dibujoPlanoEspejo(caja, color);
    expect(g.name).toBe('bl-plano-espejo');
    const franja = g.getObjectByName('bl-plano-espejo-franja') as Mesh;
    const mat = franja.material as import('three').MeshBasicMaterial;
    expect(mat.color.getHexString()).toBe('b8332a');
    expect(mat.opacity).toBeCloseTo(0.16);
    g.updateMatrixWorld(true);
    const p = franja.geometry.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const v = new Vector3(p.getX(i), p.getY(i), p.getZ(i)).applyMatrix4(franja.matrixWorld);
      expect(Math.abs(v.x)).toBeLessThan(1e-6);
      expect(v.z).toBeGreaterThanOrEqual(caja.min.z - MARGEN_PLANO_ESPEJO_M - 1e-6);
      expect(v.z).toBeLessThanOrEqual(caja.max.z + MARGEN_PLANO_ESPEJO_M + 1e-6);
    }
    const borde = g.getObjectByName('bl-plano-espejo-borde')!;
    expect((borde as unknown as { material: { type: string } }).material.type).toBe('LineDashedMaterial');
  });

  it('sin vehículo se ve sobre el suelo (SM7)', () => {
    const g = dibujoPlanoEspejo(null, color);
    expect(g.getObjectByName('bl-plano-espejo-franja')).toBeTruthy();
  });
});
