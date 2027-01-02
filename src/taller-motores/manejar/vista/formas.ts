// Taller de motores (F21) · «Manejar»: herramientas para dar forma a la cabina y al chasis: superficies por secciones, rectángulos redondeados, costuras, y juntar en una sola malla todo lo que
// comparte material, que es lo que hace barato dibujarlo.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export type P3 = readonly [number, number, number];
export const V3 = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
export const suave = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** Una loma de ancho `w` alrededor de `c`: 1 en medio y 0 en la orilla. */
export const bulto = (x: number, c: number, w: number): number => {
  const t = Math.abs(x - c) / w;
  return t >= 1 ? 0 : (1 - t * t) ** 2;
};
export const rango = (a: number, b: number, n: number): number[] => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);

/** Superficie por secciones: cada una es una fila de puntos. */
export function loft(secs: readonly (readonly P3[])[], uv: readonly [number, number] = [1, 1], voltea = false): THREE.BufferGeometry {
  const n = secs[0]!.length;
  const [P, U, I]: number[][] = [[], [], []];
  secs.forEach((s, i) =>
    s.forEach((p, j) => {
      P!.push(...p);
      U!.push((j / (n - 1)) * uv[0], (i / (secs.length - 1)) * uv[1]);
      if (!i || !j) return;
      const a = (i - 1) * n + j - 1;
      const c = i * n + j - 1;
      I!.push(...(voltea ? [a, c, a + 1, a + 1, c, c + 1] : [a, a + 1, c, a + 1, c + 1, c]));
    }),
  );
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P!, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(U!, 2));
  g.setIndex(I!);
  g.computeVertexNormals();
  return g;
}

export function redondo(w: number, h: number, r: number): THREE.Shape {
  const s = new THREE.Shape();
  const [x, y] = [w / 2, h / 2];
  s.moveTo(-x + r, -y);
  s.lineTo(x - r, -y);
  s.quadraticCurveTo(x, -y, x, -y + r);
  s.lineTo(x, y - r);
  s.quadraticCurveTo(x, y, x - r, y);
  s.lineTo(-x + r, y);
  s.quadraticCurveTo(-x, y, -x, y - r);
  s.lineTo(-x, -y + r);
  s.quadraticCurveTo(-x, -y, -x + r, -y);
  return s;
}
export const extruir = (s: THREE.Shape, fondo: number, bisel = 0.004, pasos = 3): THREE.BufferGeometry =>
  new THREE.ExtrudeGeometry(s, { depth: fondo, bevelEnabled: true, bevelSize: bisel, bevelThickness: bisel, bevelSegments: pasos, curveSegments: 14 }).translate(0, 0, -fondo / 2);

/** Un tubo que pasa por esos puntos. */
export const tubo = (pts: readonly THREE.Vector3[], r: number, n = 40, lados = 10, tension?: number): THREE.BufferGeometry =>
  new THREE.TubeGeometry(tension === undefined ? new THREE.CatmullRomCurve3([...pts]) : new THREE.CatmullRomCurve3([...pts], false, 'catmullrom', tension), n, r, lados);

/** Puntadas sueltas a lo largo de una línea. */
export function costura(pts: readonly THREE.Vector3[], paso = 0.0085, r = 0.0011): THREE.BufferGeometry {
  const c = new THREE.CatmullRomCurve3([...pts]);
  const n = Math.floor(c.getLength() / paso);
  // Un palito de cuatro caras sin tapas: a medio metro de los ojos mide tres puntos de ancho y no se distingue de uno redondo.
  const una = new THREE.CylinderGeometry(r, r, paso * 0.55 + 1.5 * r, 4, 1, true);
  const q = new THREE.Quaternion();
  const M = new THREE.Matrix4();
  const arriba = V3(0, 1, 0);
  return mergeGeometries(
    Array.from({ length: n }, (_, i) => {
      const t = (i + 0.5) / n;
      return una.clone().applyMatrix4(M.compose(c.getPointAt(t), q.setFromUnitVectors(arriba, c.getTangentAt(t)), V3(1, 1, 1)));
    }),
  );
}

/** Con qué se arma: pone mallas en un grupo. */
export function armador(g: THREE.Object3D) {
  const pon = (geo: THREE.BufferGeometry, m: THREE.Material, en: THREE.Object3D = g): THREE.Mesh => {
    const o = new THREE.Mesh(geo, m);
    en.add(o);
    return o;
  };
  const caja = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material, en: THREE.Object3D = g): THREE.Mesh => {
    const o = pon(new THREE.BoxGeometry(w, h, d), m, en);
    o.position.set(x, y, z);
    return o;
  };
  return { pon, caja };
}

/** Junta en una malla por material todo lo quieto de un grupo. Lo marcado con `userData.suelto` se queda como está. */
export function fundirPorMaterial(g: THREE.Group): THREE.Group {
  g.updateMatrixWorld(true);
  const raiz = g.matrixWorld.clone().invert();
  const por = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const quita: THREE.Mesh[] = [];
  const mira = (o: THREE.Object3D): void => {
    if (o.userData.suelto) return;
    const m = o as THREE.Mesh;
    if (m.isMesh) {
      const q = m.geometry.clone().applyMatrix4(raiz.clone().multiply(m.matrixWorld));
      for (const a of Object.keys(q.attributes)) if (!['position', 'normal', 'uv'].includes(a)) q.deleteAttribute(a);
      if (!q.index) q.setIndex(Array.from({ length: q.getAttribute('position').count }, (_, i) => i));
      const mat = m.material as THREE.Material;
      (por.get(mat) ?? por.set(mat, []).get(mat)!).push(q);
      quita.push(m);
    }
    for (const h of [...o.children]) mira(h);
  };
  mira(g);
  for (const m of quita) {
    m.geometry.dispose();
    m.removeFromParent();
  }
  for (const [m, l] of por) {
    const o = new THREE.Mesh(mergeGeometries(l), m);
    for (const q of l) q.dispose();
    o.castShadow = o.receiveShadow = true;
    g.add(o);
  }
  return g;
}

/** Suelta de la tarjeta de video todo lo de un grupo. */
export function soltarGrupo(g: THREE.Object3D): void {
  g.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    m.geometry.dispose();
    if (m instanceof THREE.InstancedMesh) m.dispose();
    for (const x of [m.material].flat()) x.dispose();
  });
}
