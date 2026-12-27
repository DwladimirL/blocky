// Taller de motores (F21) · la forma del escape: los tubos de cada cilindro bajan a un haz, entran apretados en un colector (merge collector) que se afina hasta el diámetro de la
// cola y, si hay turbo, suben por un codo al caracol. Todo soldado a una sola pieza: sin huecos en las uniones. En todas, `uv.x` corre a lo largo, de la culata a la punta.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const VUELTA = 64;

/** Dónde entra cada tubo en la boca del colector: en rueda; con siete o más, unos van por dentro. De arriba a abajo. */
export function haz(n: number, r: number): { x: number; y: number }[] {
  const dentro = n < 7 ? 0 : n < 9 ? 1 : n < 11 ? 2 : 3;
  const rueda = (k: number, minimo: number) => {
    const R = k < 2 ? minimo : Math.max(minimo, (r * 1.04) / Math.sin(Math.PI / k));
    return Array.from({ length: k }, (_, i) => {
      const a = (2 * Math.PI * (i + 0.5)) / k;
      return { x: R * Math.sin(a), y: R * Math.cos(a) };
    });
  };
  const l = rueda(dentro, 0);
  const R = dentro === 0 ? 0 : Math.hypot(l[0]!.x, l[0]!.y) + 2.08 * r;
  return [...l, ...rueda(n - dentro, n - dentro === 1 ? 0 : R)].sort((a, b) => b.y - a.y || a.x - b.x);
}

/** Lo que mide el haz por fuera, del centro al borde. */
export const radioHaz = (tubos: readonly { x: number; y: number }[], r: number): number => Math.max(...tubos.map((t) => Math.hypot(t.x, t.y))) + r;

/** El borde de la boca del colector, que abraza el haz: sigue la forma de los tubos sin dejar aire entre ellos. */
export function bordeHaz(tubos: readonly { x: number; y: number }[], r: number): number[] {
  const g = r * 1.12;
  let b = Array.from({ length: VUELTA }, (_, i) => {
    const a = (2 * Math.PI * i) / VUELTA;
    let v = 0;
    for (const t of tubos) {
      const p = t.x * Math.sin(a) + t.y * Math.cos(a);
      const q = g * g - (t.x * t.x + t.y * t.y - p * p);
      if (q >= 0) v = Math.max(v, p + Math.sqrt(q));
    }
    return v;
  });
  // Los valles entre tubos se rellenan, como la chapa que los une.
  for (let k = 0; k < 6; k++) b = b.map((v, i) => Math.max(v, 0.5 * (b[(i + 1) % VUELTA]! + b[(i + VUELTA - 1) % VUELTA]!)));
  return b;
}

/** El colector: mira hacia −Z, con la boca en el origen y la salida, redonda y de radio `sale`, en −`largo`. */
export function geoColector(tubos: readonly { x: number; y: number }[], r: number, sale: number, largo: number): THREE.BufferGeometry {
  const borde = bordeHaz(tubos, r);
  const pos: number[] = [];
  const uv: number[] = [];
  const caras: number[] = [];
  // La tapa de atrás, un labio, y el cono que se afina. La tapa y el labio no comparten vértices para que la arista se vea viva.
  const anillos: { z: number; de: (i: number) => number }[] = [
    { z: 0, de: () => 0 },
    { z: 0, de: (i) => borde[i]! * 1.03 },
    { z: 0, de: (i) => borde[i]! * 1.03 },
    { z: 0.1, de: (i) => borde[i]! * 1.03 },
    { z: 0.12, de: (i) => borde[i]! },
  ];
  for (let k = 1; k <= 14; k++) {
    const t = k / 14;
    const s = t * t * (3 - 2 * t);
    anillos.push({ z: 0.12 + 0.88 * t, de: (i) => borde[i]! * (1 - s) + sale * s });
  }
  anillos.forEach((a, j) => {
    for (let i = 0; i <= VUELTA; i++) {
      const w = (2 * Math.PI * i) / VUELTA;
      const R = a.de(i % VUELTA);
      pos.push(R * Math.sin(w), R * Math.cos(w), -a.z * largo);
      uv.push(a.z, i / VUELTA);
      if (j && j !== 2 && i) {
        const q = j * (VUELTA + 1) + i;
        const p = q - VUELTA - 1;
        caras.push(p - 1, q - 1, p, p, q - 1, q);
      }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(caras);
  g.computeVertexNormals();
  return g;
}

/** Deja `uv.x` entre `a` y `b`: el tramo del tubo que le toca a esta pieza. */
export function tramo(g: THREE.BufferGeometry, a: number, b: number): THREE.BufferGeometry {
  const uv = g.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setX(i, a + (b - a) * uv.getX(i));
  return g;
}

/** Un tubo por esos puntos, sin las barrigas que hace la curva cuando están a distancias muy distintas. */
export const geoTubo = (puntos: THREE.Vector3[], r: number, largo = 32, vuelta = 12): THREE.BufferGeometry => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(puntos, false, 'centripetal'), largo, r, vuelta);

/** Engorda o adelgaza un tubo de `geoTubo` a lo largo: `forma(t)` multiplica su radio, con `t` de 0 a 1. */
export function engordar(g: THREE.BufferGeometry, puntos: THREE.Vector3[], forma: (t: number) => number): THREE.BufferGeometry {
  const curva = new THREE.CatmullRomCurve3(puntos, false, 'centripetal');
  const pos = g.attributes.position as THREE.BufferAttribute;
  const uv = g.attributes.uv as THREE.BufferAttribute;
  const p = new THREE.Vector3();
  const c = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    curva.getPointAt(uv.getX(i), c);
    p.fromBufferAttribute(pos, i).sub(c).multiplyScalar(forma(uv.getX(i))).add(c);
    pos.setXYZ(i, p.x, p.y, p.z);
  }
  g.computeVertexNormals();
  return g;
}

/** La panza de un escape de dos tiempos (cámara de expansión): se abre para chupar, y se cierra para devolver la onda que empuja la mezcla adentro. */
export function panza(t: number): number {
  const pasos = [
    [0, 1],
    [0.3, 1.05],
    [0.52, 2.5],
    [0.68, 2.5],
    [0.84, 0.72],
    [1, 0.72],
  ] as const;
  const k = Math.max(1, pasos.findIndex((x) => x[0] >= t));
  const [a, va] = pasos[k - 1]!;
  const [b, vb] = pasos[k]!;
  return va + ((vb - va) * (t - a)) / (b - a);
}

/** Una brida o abrazadera: un anillo macizo en `p`, con el eje hacia `eje`. */
export function geoBrida(p: THREE.Vector3, eje: THREE.Vector3, r: number, grueso: number, donde: number): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(r, r, grueso, 24);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), eje.clone().normalize())).translate(p.x, p.y, p.z);
  return tramo(g, donde, donde);
}

export function juntar(l: THREE.BufferGeometry[]): THREE.BufferGeometry {
  // Unas traen índice y otras no: mezcladas no se pueden soldar.
  const mezcla = l.some((x) => x.index) && l.some((x) => !x.index);
  const g = mergeGeometries(mezcla ? l.map((x) => (x.index ? x.toNonIndexed() : x)) : l);
  for (const x of l) x.dispose();
  return g;
}
