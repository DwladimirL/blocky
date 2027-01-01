// Ayudas de BL-T24-DIBUJO: el motor suelto del taller de motores en Node (sin hoja de estilos), su molde hecho de una vez y dónde queda cada vértice de lo que se dibuja.
import { Box3, InstancedMesh, Matrix4, type Mesh, type Object3D, SkinnedMesh, Vector3 } from 'three';
import { vi } from 'vitest';
import type { DibujoMotorPropio } from '../../../src/render/motor-propio/dibujo';
import { armarMolde, type Molde } from '../../../src/render/motor-propio/molde';
import { dibujarMotor } from '../../../src/taller-motores/armado';
import { DE_FABRICA, normalizar } from '../../../src/taller-motores/modelo';

/** Un color distinto por token: dos partes de otro color no se confunden. */
const colorDe = (t: string): string => `#${([...t].reduce((a, c) => (a * 31 + c.charCodeAt(0)) & 0xffffff, 7) | 0x202020).toString(16).padStart(6, '0')}`;

/** Lo que el taller de motores le pide a la página. Se pone solo mientras se arma: la escena corre sin documento, como en las demás pruebas. */
export function conEstilos(): void {
  vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: colorDe }));
  vi.stubGlobal('document', { documentElement: {}, addEventListener: () => {}, dispatchEvent: () => true, querySelector: () => null });
}

export const suelto = (id: string) => dibujarMotor(normalizar(DE_FABRICA.find((m) => m.id === id)!.config));

export function moldeDe(id: string): Molde {
  const pasos = armarMolde(() => suelto(id));
  for (;;) {
    const r = pasos.next();
    if (r.done) return r.value;
  }
}

const v = new Vector3();
const m = new Matrix4();

/** Recorre cada vértice que se dibuja, donde queda, como lo haría la tarjeta de video. */
export function cadaVertice(raiz: Object3D, ver: (p: Vector3, o: Mesh) => void): void {
  raiz.updateWorldMatrix(true, true);
  raiz.traverse((o) => {
    const x = o as Mesh;
    if (!x.isMesh || !x.visible) return;
    const p = x.geometry.getAttribute('position');
    const copias = x instanceof InstancedMesh ? x.count : 1;
    for (let k = 0; k < copias; k++) {
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i);
        if (x instanceof SkinnedMesh) {
          const h = x.geometry.getAttribute('skinIndex').getX(i);
          v.applyMatrix4(m.multiplyMatrices(x.skeleton.bones[h]!.matrixWorld, x.skeleton.boneInverses[h]!));
        } else if (x instanceof InstancedMesh) {
          x.getMatrixAt(k, m);
          v.applyMatrix4(m);
        }
        ver(v.applyMatrix4(x.matrixWorld), x);
      }
    }
  });
}

export interface Bulto {
  caja: Box3;
  centro: Vector3;
  /** La media de los cuadrados por eje: con el centro, dice cómo está repartido. */
  reparto: Vector3;
}
export function bultoDe(raiz: Object3D): Bulto {
  const b: Bulto = { caja: new Box3(), centro: new Vector3(), reparto: new Vector3() };
  let n = 0;
  cadaVertice(raiz, (p, o) => {
    // Las cámaras del rotor están en cero hasta que el taller de motores las pinta; el humo no es del motor.
    if ((o.material as { type: string }).type === 'MeshBasicMaterial') return;
    b.caja.expandByPoint(p);
    b.centro.add(p);
    b.reparto.add(new Vector3(p.x * p.x, p.y * p.y, p.z * p.z));
    n++;
  });
  b.centro.divideScalar(n);
  b.reparto.divideScalar(n);
  return b;
}

/** Lo que gasta un dibujo en un cuadro, con la pasada de sombra. */
export function gastoDe(d: DibujoMotorPropio): { llamadas: number; triangulos: number } {
  let [llamadas, triangulos] = [0, 0];
  d.grupo.traverse((o) => {
    const x = o as Mesh;
    if (!x.isMesh) return;
    const pasadas = x.castShadow ? 2 : 1;
    llamadas += pasadas;
    triangulos += pasadas * ((x.geometry.index?.count ?? x.geometry.getAttribute('position').count) / 3) * (x instanceof InstancedMesh ? x.count : 1);
  });
  return { llamadas, triangulos };
}
