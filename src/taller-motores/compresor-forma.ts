// Taller de motores (F21) · las piezas de los compresores: rotores de lóbulos y de tornillo que engranan sin tocarse, su caja, la correa que los mueve y la rueda del centrífugo.
import * as THREE from 'three';

/** Un par de rotores. `p1` y `p2`: radio donde uno rueda sobre el otro. `sube`: cuánto asoman los lóbulos. */
export interface ParRotores {
  n1: number;
  n2: number;
  p1: number;
  p2: number;
  sube: number;
  /** Grados que se retuerce el primero de punta a punta. */
  tuerce: number;
}

/** Los de lóbulos son iguales y casi rectos; en los de tornillo, uno de cuatro filos entra en otro de seis. `ancho`: de lado a lado de los dos juntos. */
export function parRotores(tipo: 'lobulos' | 'tornillo', ancho: number): ParRotores {
  const [n1, n2, tuerce, k] = tipo === 'lobulos' ? [3, 3, 50, 0.46] : [4, 6, 210, 0.26];
  // ancho = 2·p1 + 2·p2 + 2·sube, con los radios en la proporción de los lóbulos.
  const p1 = ancho / 2 / (1 + n2 / n1 + k);
  return { n1, n2, p1, p2: (p1 * n2) / n1, sube: k * p1, tuerce };
}

/** Radio del rotor en el ángulo `a`: donde uno sube el otro baja lo mismo, y por eso nunca se tocan. */
export const radioRotor = (n: number, p: number, sube: number, a: number): number => p + sube * Math.cos(n * a);

/** Un rotor a lo largo de Z, retorcido `tuerce` grados de punta a punta. */
export function geoRotorLobulado(n: number, p: number, sube: number, largo: number, tuerce: number): THREE.BufferGeometry {
  const vuelta = n * 16;
  const pasos = Math.max(2, Math.ceil(Math.abs(tuerce) / 12));
  const pos: number[] = [];
  const idx: number[] = [];
  for (let k = 0; k <= pasos; k++) {
    const u = k / pasos;
    for (let i = 0; i < vuelta; i++) {
      const a = (i / vuelta) * 2 * Math.PI;
      const r = radioRotor(n, p, sube, a);
      const g = a + (tuerce * (u - 0.5) * Math.PI) / 180;
      pos.push(r * Math.cos(g), r * Math.sin(g), (u - 0.5) * largo);
      if (k === pasos) continue;
      const j = (i + 1) % vuelta;
      const [A, B, C, D] = [k * vuelta + i, k * vuelta + j, (k + 1) * vuelta + i, (k + 1) * vuelta + j];
      idx.push(A, B, D, A, D, C);
    }
  }
  const cuerpo = new THREE.BufferGeometry();
  cuerpo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  cuerpo.setIndex(idx);
  // Las tapas llevan sus propias esquinas: así el borde queda vivo.
  const tapas = [0, pasos].map((k) => {
    const g = new THREE.BufferGeometry();
    const q = [0, 0, k === 0 ? -largo / 2 : largo / 2, ...pos.slice(k * vuelta * 3, (k + 1) * vuelta * 3)];
    g.setAttribute('position', new THREE.Float32BufferAttribute(q, 3));
    g.setIndex(Array.from({ length: vuelta }, (_, i) => (k === 0 ? [0, 1 + ((i + 1) % vuelta), 1 + i] : [0, 1 + i, 1 + ((i + 1) % vuelta)])).flat());
    return g;
  });
  return unir([cuerpo, ...tapas]);
}

function unir(l: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  for (const x of l) {
    x.computeVertexNormals();
    const g = x.toNonIndexed();
    pos.push(...(g.getAttribute('position').array as Float32Array));
    nor.push(...(g.getAttribute('normal').array as Float32Array));
    for (let i = 0; i < g.getAttribute('position').count; i++) uv.push(0, 0);
  }
  const r = new THREE.BufferGeometry();
  r.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  r.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  r.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return r;
}

export interface Rueda {
  x: number;
  y: number;
  r: number;
}

/** El contorno que abraza dos círculos, separado `fuera` de ellos: la correa tensa, o la caja de dos rotores. */
export function abraza(a: Rueda, b: Rueda, fuera: number, vuelta = 24): THREE.Vector2[] {
  const d = Math.hypot(b.x - a.x, b.y - a.y);
  const eje = Math.atan2(b.y - a.y, b.x - a.x);
  // Donde la tangente común deja cada círculo.
  const t = Math.acos(Math.min(1, Math.max(-1, (a.r - b.r) / d)));
  const arco = (c: Rueda, de: number, hasta: number) => Array.from({ length: vuelta + 1 }, (_, i) => {
    const g = de + ((hasta - de) * i) / vuelta;
    return new THREE.Vector2(c.x + (c.r + fuera) * Math.cos(g), c.y + (c.r + fuera) * Math.sin(g));
  });
  return [...arco(a, eje + t, eje + 2 * Math.PI - t), ...arco(b, eje - t, eje + t)];
}

/** Una pieza con el contorno que abraza dos círculos, a lo largo de Z y centrada. Con `hueco`, es una cinta. */
export function geoAbraza(a: Rueda, b: Rueda, fuera: number, ancho: number, hueco = false): THREE.BufferGeometry {
  const s = new THREE.Shape(abraza(a, b, fuera));
  if (hueco) s.holes.push(new THREE.Path(abraza(a, b, 0).reverse()));
  return new THREE.ExtrudeGeometry(s, { depth: ancho, bevelEnabled: false, curveSegments: 1 }).translate(0, 0, -ancho / 2);
}
