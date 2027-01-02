// Taller de motores (F21) · «Manejar»: el carro visto de afuera. Un cupé ancho propio, hecho de dos superficies por secciones (los costados con la trompa y la cola, y la cabina) y, pegado a ellas, lo
// demás: luces, rejillas, juntas, alerón, difusor y escapes. Pocas piezas: todo lo que comparte material va en una sola malla. Puro: no dibuja nada.
import * as THREE from 'three';
import { armador, bulto, extruir, fundirPorMaterial, loft, rango, redondo, suave, tubo, V3, type P3 } from './formas';

/** Los ejes, las ruedas y los huecos en que van, en metros. */
export const RUEDAS = { z: [1.38, -1.38], x: [0.765, 0.785], r: 0.335, hueco: 0.385 } as const;
/** Por dónde salen los escapes. */
export const ESCAPES: readonly P3[] = [0.56, 0.44, -0.44, -0.56].map((x): P3 => [x, 0.335, -2.47]);

/** Curva suave por unos puntos, sin pasarse de ninguno (monotone cubic). */
export function curva(pts: readonly (readonly [number, number])[]): (x: number) => number {
  const q = [...pts].sort((a, b) => a[0] - b[0]);
  const m = q.slice(1).map((p, i) => (p[1] - q[i]![1]) / (p[0] - q[i]![0]));
  const t = q.map((_, i) => (i === 0 ? m[0]! : i === q.length - 1 ? m[i - 1]! : m[i - 1]! * m[i]! <= 0 ? 0 : (2 * m[i - 1]! * m[i]!) / (m[i - 1]! + m[i]!)));
  return (x) => {
    if (x <= q[0]![0]) return q[0]![1];
    if (x >= q[q.length - 1]![0]) return q[q.length - 1]![1];
    const i = q.findIndex((p) => p[0] > x) - 1;
    const [a, b] = [q[i]!, q[i + 1]!];
    const h = b[0] - a[0];
    const u = (x - a[0]) / h;
    return a[1] + (b[1] - a[1]) * u * u * (3 - 2 * u) + h * (t[i]! * u * (1 - u) ** 2 - t[i + 1]! * u * u * (1 - u));
  };
}

/** El contorno de arriba, de la mitad izquierda, de la punta de la trompa a la de la cola. */
const CONTORNO = new THREE.CatmullRomCurve3(
  ([[0, 2.3], [0.36, 2.275], [0.64, 2.17], [0.8, 1.98], [0.88, 1.7], [0.912, 1.38], [0.895, 1.02], [0.872, 0.65], [0.868, 0], [0.876, -0.55], [0.916, -0.98], [0.95, -1.38], [0.925, -1.78], [0.85, -2.12], [0.715, -2.34], [0.42, -2.44], [0, -2.46]] as const).map(([x, z]) => V3(x, 0, z)),
  false,
  'centripetal',
);
/** La altura del hombro y la del centro, a lo largo. */
const hombro = curva([[2.3, 0.7], [2.1, 0.745], [1.8, 0.8], [1.38, 0.862], [1, 0.9], [0.6, 0.928], [0, 0.94], [-0.6, 0.955], [-1.1, 0.985], [-1.6, 1.01], [-2.1, 1.02], [-2.46, 1.02]]);
const medio = curva([[2.3, 0.715], [2.1, 0.785], [1.8, 0.855], [1.38, 0.918], [1, 0.965], [0, 1], [-1.2, 1.03], [-1.7, 1.06], [-2.2, 1.065], [-2.46, 1.05]]);
const PISO = curva([[2.3, 0.15], [1.9, 0.14], [1.2, 0.155], [-1.2, 0.165], [-1.77, 0.22], [-2.0, 0.34], [-2.3, 0.385], [-2.46, 0.36]]);
const FILETE = 0.065;

/** En qué punto del contorno está cada z. */
function enZ(z: number): number {
  let [a, b] = [0, 1];
  for (let i = 0; i < 30; i++) {
    const t = (a + b) / 2;
    if (CONTORNO.getPoint(t).z > z) a = t;
    else b = t;
  }
  return (a + b) / 2;
}
/** Lo ancho del contorno, de la mitad, a cada z. */
const ancho = curva(rango(0, 1, 90).map((t) => CONTORNO.getPoint(t)).filter((p, i, l) => !i || p.z < l[i - 1]!.z - 1e-4).map((p) => [p.z, p.x] as const));

/** Dónde termina abajo: en el piso del carro, o en el arco de la rueda. */
function abajo(z: number): number {
  for (const e of RUEDAS.z) {
    const d = Math.abs(z - e);
    if (d < RUEDAS.hueco) return RUEDAS.r + Math.sqrt(RUEDAS.hueco ** 2 - d * d);
  }
  return PISO(z);
}

/** Lo que el costado se mete contra el contorno a cada altura: panza, hombro, trompa echada atrás, labio de la cola y salpicaderas que abrazan la rueda. */
function mete(z: number, y: number): number {
  const alto = hombro(z);
  const trompa = suave(1.75, 2.25, z);
  const cola = suave(-2.0, -2.38, z);
  const lado = (1 - trompa) * (1 - cola);
  let m = lado * (0.05 * (Math.max(0, y - 0.6) / 0.35) ** 2 + 0.035 * (Math.max(0, 0.42 - y) / 0.25) ** 2 - 0.007 * bulto(y, alto - 0.15, 0.05));
  m += trompa * (0.17 * (Math.max(0, y - 0.45) / 0.27) ** 1.6 + 0.05 * bulto(y, 0.33, 0.1) - 0.02 * bulto(y, 0.17, 0.05));
  m += cola * (0.055 * suave(0.6, 0.68, y) - 0.045 * suave(0.9, 0.985, y) + 0.05 * suave(0.42, 0.24, y));
  for (const e of RUEDAS.z) m -= 0.026 * Math.exp(-(((Math.hypot(z - e, y - RUEDAS.r) - RUEDAS.hueco - 0.015) / 0.055) ** 2)) * (1 - suave(alto - 0.1, alto, y));
  return m;
}

/** Un punto del costado: por dónde va en el contorno, a qué altura, y cuánto asoma hacia afuera. */
function costado(t: number, y: number, asoma = 0): P3 {
  const p = CONTORNO.getPoint(t);
  const d = CONTORNO.getTangent(t);
  const k = mete(p.z, y) - asoma;
  // Hacia afuera: a la izquierda de quien va de la trompa a la cola.
  return [Math.max(0, p.x + d.z * k), y, p.z - d.x * k];
}

/** La altura del cofre y de la cajuela: comba, y con dos lomos en el cofre. */
function encima(x: number, z: number): number {
  const a = Math.min(1, Math.abs(x) / Math.max(0.2, ancho(z) - 0.1));
  const lomos = 0.02 * bulto(Math.abs(x), 0.3, 0.17) * suave(0.95, 1.15, z) * (1 - suave(1.75, 2.1, z));
  return hombro(z) + (medio(z) - hombro(z)) * (1 - a * a) ** 0.9 + lomos;
}

type Malla = readonly (readonly P3[])[];
/** Una superficie entera con sus normales suaves, repartida en mallas según el material de cada cuadro; y su espejo. */
function repartir(g: THREE.Group, filas: Malla, de: (i: number, j: number) => THREE.Material | null): void {
  const n = filas[0]!.length;
  const todo = loft(filas, [1, 1], true);
  const P = todo.getAttribute('position') as THREE.BufferAttribute;
  const N = todo.getAttribute('normal') as THREE.BufferAttribute;
  const por = new Map<THREE.Material, number[]>();
  for (let i = 0; i + 1 < filas.length; i++)
    for (let j = 0; j + 1 < n; j++) {
      const m = de(i, j);
      if (!m) continue;
      const [a, b, c, d] = [i * n + j, i * n + j + 1, (i + 1) * n + j, (i + 1) * n + j + 1];
      (por.get(m) ?? por.set(m, []).get(m)!).push(a, c, b, b, c, d);
    }
  for (const [m, idx] of por)
    for (const s of [1, -1]) {
      const de2 = new Map<number, number>();
      const [p, q, uv, I]: number[][] = [[], [], [], []];
      for (const v of idx) {
        if (!de2.has(v)) {
          de2.set(v, de2.size);
          // En el plano del medio la superficie sigue del otro lado: su normal no mira a ninguno.
          const enMedio = P.getX(v) < 1e-5;
          const w = new THREE.Vector3(enMedio ? 0 : N.getX(v), N.getY(v), N.getZ(v)).normalize();
          p!.push(s * P.getX(v), P.getY(v), P.getZ(v));
          q!.push(s * w.x, w.y, w.z);
          uv!.push(P.getX(v), P.getZ(v));
        }
        I!.push(de2.get(v)!);
      }
      if (s < 0) for (let k = 0; k < I!.length; k += 3) [I![k], I![k + 1]] = [I![k + 1]!, I![k]!];
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(p!, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(q!, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv!, 2));
      geo.setIndex(I!);
      g.add(new THREE.Mesh(geo, m));
    }
  todo.dispose();
}

/** Cada columna de la cabina: dónde nace en la carrocería (x, z) y dónde llega al techo (x, y, z); del centro del parabrisas al del vidrio de atrás. */
const CABINA = [
  [0, 1.03, 0, 1.345, 0.2],
  [0.36, 0.995, 0.3, 1.338, 0.185],
  [0.64, 0.82, 0.5, 1.315, 0.1],
  [0.7, 0.68, 0.545, 1.302, -0.01],
  [0.742, 0.25, 0.572, 1.318, -0.24],
  [0.75, -0.25, 0.576, 1.32, -0.46],
  [0.738, -0.7, 0.56, 1.3, -0.72],
  [0.71, -1.05, 0.535, 1.268, -0.94],
  [0.61, -1.52, 0.475, 1.225, -1.1],
  [0.33, -1.74, 0.28, 1.25, -1.15],
  [0, -1.78, 0, 1.257, -1.165],
] as const;
const espina = curva([[0.2, 1.352], [0, 1.375], [-0.35, 1.383], [-0.75, 1.36], [-1.165, 1.265]]);

export interface MaterialesCarro {
  pintura: THREE.Material;
  vidrio: THREE.Material;
  /** Plástico negro, rejillas, hule y todo lo de abajo. */
  negro: THREE.Material;
  carbono: THREE.Material;
  metal: THREE.Material;
  /** Las calaveras, que se encienden al frenar; los faros. */
  rojo: THREE.Material;
  faro: THREE.Material;
}

/** La carrocería entera, sin ruedas, en el marco del carro: una malla por material. */
export function armarCarroceria(M: MaterialesCarro): THREE.Group {
  const g = new THREE.Group();
  const { pon, caja } = armador(g);
  const espejo = (geo: THREE.BufferGeometry, m: THREE.Material): void => {
    pon(geo, m);
    const o = geo.clone().scale(-1, 1, 1);
    // Al reflejarla, las caras quedan al revés.
    const I = o.index!;
    for (let k = 0; k < I.count; k += 3) {
      const a = I.getX(k);
      I.setX(k, I.getX(k + 1));
      I.setX(k + 1, a);
    }
    pon(o, m);
  };

  // — Costados, trompa, cola, cofre y cajuela: cada columna sube del piso al hombro y de ahí va al centro —
  const zs: number[] = [];
  for (const e of RUEDAS.z) {
    for (const a of rango(0, Math.PI, 14)) zs.push(e + Math.cos(a) * RUEDAS.hueco * 0.9999);
    for (const d of [0.002, 0.04, 0.09, 0.16]) zs.push(e + RUEDAS.hueco + d, e - RUEDAS.hueco - d);
  }
  zs.push(...rango(0.78, -0.78, 9));
  const ts = [...rango(0, enZ(1.94), 15), ...zs.sort((a, b) => b - a).map(enZ), ...rango(enZ(-1.95), 1, 15)];
  const SUBE = [0, 0.045, 0.12, 0.22, 0.34, 0.47, 0.6, 0.72, 0.82, 0.91, 1];
  const DOBLA = [0.25, 0.5, 0.75, 1];
  const ENTRA = [0.06, 0.15, 0.27, 0.4, 0.53, 0.66, 0.8, 0.9, 1];
  const cuerpo = ts.map((t): P3[] => {
    const z = CONTORNO.getPoint(t).z;
    const [y0, y1] = [abajo(z), hombro(z) - FILETE];
    const sube = SUBE.map((r) => costado(t, y0 + (y1 - y0) * r));
    const dobla = DOBLA.map((r): P3 => {
      const a = (r * Math.PI) / 2;
      const [x, , zz] = costado(t, y1, -FILETE * (1 - Math.cos(a)));
      return [x, y1 + FILETE * Math.sin(a), zz];
    });
    const [px, py, pz] = dobla[3]!;
    // En la trompa y la cola, las columnas corren por el centro: así no se juntan todas en un punto.
    const cz = pz > 1.3 ? 1.3 + 0.55 * Math.tanh((pz - 1.3) / 0.75) : pz < -1.5 ? -1.5 - 0.5 * Math.tanh((-1.5 - pz) / 0.7) : pz;
    const salto = py - encima(px, pz);
    return [...sube, ...dobla, ...ENTRA.map((w): P3 => {
      const [x, zz] = [px * (1 - w), pz + (cz - pz) * w];
      return [x, encima(x, zz) + salto * (1 - w) ** 3, zz];
    })];
  });
  const enArco = (t: number) => abajo(CONTORNO.getPoint(t).z) > 0.3;
  repartir(g, cuerpo, (i, j) => {
    // Bajo la cabina no se ve nada.
    const z = CONTORNO.getPoint(ts[i]!).z;
    if (j > SUBE.length + DOBLA.length + 1 && z < 0.5 && z > -1.35) return null;
    return j < 2 && !(enArco(ts[i]!) && enArco(ts[i + 1]!)) ? M.negro : M.pintura;
  });

  // — La cabina: sube del cuerpo al techo y ahí dobla al centro —
  const col = (q: number, k: number): number => {
    const i = Math.min(CABINA.length - 2, Math.floor(k));
    const u = k - i;
    const [a, b, c, d] = [i - 1, i, i + 1, i + 2].map((n) => {
      // Más allá del centro, lo mismo reflejado.
      const r = n < 0 ? -n : n > CABINA.length - 1 ? 2 * (CABINA.length - 1) - n : n;
      const x = CABINA[r]![q]!;
      return r !== n && (q === 0 || q === 2) ? -x : x;
    }) as [number, number, number, number];
    return b + 0.5 * u * (c - a + u * (2 * a - 5 * b + 4 * c - d + u * (3 * (b - c) + d - a)));
  };
  const ks = [0, 0.5, 1, 1.5, 1.93, 2.1, 2.5, 2.9, 3.12, 3.5, 4, 4.5, 4.94, 5.06, 5.5, 6, 6.45, 6.8, 7.05, 7.5, 8, 8.16, 8.6, 9.1, 9.55, 10];
  const ALTO = [0, 0.06, 0.13, 0.3, 0.5, 0.7, 0.84, 0.9];
  const TECHO = [0.25, 0.5, 0.75, 1];
  const cabina = ks.map((k): P3[] => {
    const B: P3 = [col(0, k), 0, col(1, k)];
    const R: P3 = [col(2, k), col(3, k), col(4, k)];
    const b: P3 = [B[0], encima(B[0], B[2]) - 0.012, B[2]];
    const S: P3 = [0, 0, Math.max(-1.02, Math.min(0.02, R[2]))];
    const s: P3 = [0, espina(S[2]), S[2]];
    // Los vidrios no son planos: panza hacia afuera.
    const fuera = Math.hypot(R[0], (R[2] + 0.4) * 0.6) || 1;
    const panza = (v: number) => 0.03 * Math.sin(Math.PI * Math.min(1, v));
    const sube = ALTO.map((v): P3 => [b[0] + (R[0] - b[0]) * v + (panza(v) * R[0]) / fuera, b[1] + (R[1] - b[1]) * v + panza(v) * 0.35, b[2] + (R[2] - b[2]) * v + (panza(v) * (R[2] + 0.4) * 0.6) / fuera]);
    const a = sube[sube.length - 1]!;
    const mezcla = (p: P3, q: P3, u: number): P3 => [p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u, p[2] + (q[2] - p[2]) * u];
    // La orilla del techo es redonda: una curva con el filo como punto de control.
    const fin = mezcla(R, s, 0.16);
    const dobla = TECHO.map((u) => mezcla(mezcla(a, R, u), mezcla(R, fin, u), u));
    return [...sube, ...dobla, ...[0.2, 0.42, 0.68, 1].map((w): P3 => {
      const [x, , z] = mezcla(fin, s, w);
      return [x, s[1] + (fin[1] - s[1]) * (1 - w) ** 2, z];
    })];
  });
  repartir(g, cabina, (i, j) => {
    const k = (ks[i]! + ks[i + 1]!) / 2;
    const alto = j < ALTO.length - 1;
    const orilla = j < 1 || j >= ALTO.length - 2;
    if (k < 1.93) return alto ? (orilla ? M.negro : M.vidrio) : M.pintura;
    if (k > 3.12 && k < 6.8) return alto ? (orilla || (k > 4.94 && k < 5.06) ? M.negro : M.vidrio) : M.pintura;
    if (k > 8.16) return alto ? (orilla ? M.negro : M.vidrio) : M.pintura;
    return k < 2.1 || (k > 2.9 && k < 3.12) || (k > 6.8 && k < 7.05) || (k > 8 && k < 8.16) ? (alto ? M.negro : M.pintura) : M.pintura;
  });

  // — Lo que va pegado al costado: un parche que sigue su forma —
  const parche = (t0: number, t1: number, n: number, bajo: (u: number) => number, alto: (u: number) => number, m: THREE.Material, asoma: number, filas = 4): void =>
    espejo(loft(rango(0, 1, n).map((u) => rango(0, 1, filas).map((v) => costado(t0 + (t1 - t0) * u, bajo(u) + (alto(u) - bajo(u)) * v, asoma))), [1, 1], t1 > t0), m);
  const T = { frente: enZ(2.29), faro: enZ(2.19), faroFin: enZ(1.72), cola: enZ(-2.445), calavera: enZ(-2.4), calaveraFin: enZ(-2.06) };
  // Parrilla con sus barras, la boca de abajo y las dos de los frenos.
  parche(0, enZ(2.215), 10, () => 0.47, (u) => 0.645 - 0.03 * u ** 4, M.negro, 0.006);
  for (const y of [0.525, 0.585]) parche(0, enZ(2.222), 10, () => y - 0.006, () => y + 0.006, M.metal, 0.012, 1);
  parche(0, enZ(2.25), 8, (u) => 0.2 + 0.02 * u ** 4, (u) => 0.36 - 0.03 * u ** 4, M.negro, 0.01);
  parche(enZ(2.2), enZ(1.97), 6, (u) => 0.2 + 0.02 * u, (u) => 0.38 - 0.05 * u, M.negro, 0.012, 8);
  // Faros: caja negra, lente y la ceja que va siempre encendida.
  const faro = (u: number) => 0.6 + 0.035 * u;
  parche(T.faro, T.faroFin, 12, (u) => faro(u) - 0.045 + 0.05 * u ** 2, (u) => faro(u) + 0.065 + 0.03 * u, M.vidrio, 0.004);
  parche(T.faro + 0.004, T.faroFin - 0.02, 12, (u) => faro(u) + 0.045 + 0.03 * u, (u) => faro(u) + 0.057 + 0.03 * u, M.faro, 0.007, 1);
  // Calaveras: marco negro y dos tiras rojas que doblan la esquina.
  const cala = (u: number) => 0.8 + 0.02 * u;
  parche(T.calavera, T.calaveraFin, 14, (u) => cala(u) - 0.062 + 0.03 * u ** 3, (u) => cala(u) + 0.07 - 0.02 * u ** 3, M.vidrio, 0.004);
  parche(T.calavera + 0.004, T.calaveraFin - 0.008, 14, (u) => cala(u) + 0.022, (u) => cala(u) + 0.054 - 0.016 * u ** 3, M.rojo, 0.008, 1);
  parche(T.calavera + 0.004, T.calaveraFin - 0.03, 12, (u) => cala(u) - 0.05 + 0.02 * u ** 3, (u) => cala(u) - 0.02, M.rojo, 0.008, 1);
  const junta = (pts: P3[]): void => espejo(tubo(pts.map((p) => V3(...p)), 0.0035, pts.length * 3, 4), M.negro);
  // Placa, y el difusor con sus aletas.
  parche(enZ(-2.452), 1, 4, () => 0.63, () => 0.79, M.negro, 0.003);
  parche(enZ(-2.4), 1, 8, () => 0.35, (u) => 0.43 + 0.03 * suave(0.2, 0.7, u), M.negro, 0.006);
  // Los dobleces de la lámina: donde la tapa de la cajuela se junta con la defensa.
  junta(rango(0, 1, 16).map((u) => costado(enZ(-2.0) + (1 - enZ(-2.0)) * u, 0.615 - 0.02 * suave(0.5, 0, u), -0.001)));
  // Las rendijas de las esquinas, por donde sale el aire de las ruedas.
  for (const y of [0.46, 0.5, 0.54]) parche(enZ(-2.24), enZ(-2.06), 5, (u) => y + 0.012 * u, (u) => y + 0.022 + 0.002 * u, M.negro, 0.005, 1);
  caja(0.44, 0.1, 0.008, 0, 0.705, -2.428, M.metal);
  pon(loft([-0.6, 0.6].map((x): P3[] => [[x, 0.18, -1.8], [x, 0.24, -2.15], [x, 0.36, -2.44]]), [1, 1], true), M.negro);
  for (const x of [-0.3, -0.15, 0, 0.15, 0.3]) caja(0.012, 0.12, 0.34, x, 0.26, -2.27, M.negro).rotation.x = 0.32;
  // Juntas de la puerta y del cofre.
  const puerta = (z: number, abre: number) => rango(0.25, hombro(z) - 0.03, 8).map((y) => costado(enZ(z + abre * (y - 0.25)), y, -0.001));
  junta(puerta(0.72, -0.05));
  junta(puerta(-0.55, -0.12));
  junta(rango(0.72, -0.55, 8).map((z) => costado(enZ(z), 0.25, -0.001)));
  junta(rango(1.02, 2.02, 10).map((z): P3 => [0.68 - 0.1 * suave(1.5, 2.1, z), encima(0.68 - 0.1 * suave(1.5, 2.1, z), z) + 0.001, z]));
  junta(rango(-1.84, -2.3, 6).map((z): P3 => [0.66, encima(0.66, z) + 0.001, z]));
  // Salida de aire detrás de la rueda y las del cofre.
  parche(enZ(0.94), enZ(0.8), 3, (u) => 0.52 + 0.04 * u, (u) => 0.7 - 0.02 * u, M.negro, 0.003);
  for (const z of [1.5, 1.57, 1.64]) espejo(loft(rango(0, 1, 5).map((u) => [0, 1].map((v): P3 => {
    const [x, zz] = [0.2 + 0.2 * u, z - 0.03 * u + 0.026 * v];
    return [x, encima(x, zz) + 0.003, zz];
  }))), M.negro);

  // — Abajo: el piso, el labio de adelante y el interior de los arcos —
  caja(1.1, 0.03, 3.9, 0, 0.19, 0.15, M.negro);
  for (const [a, b] of [[0.98, -0.98], [2.2, 1.78]] as const) caja(1.62 - 0.3 * Number(a > 2), 0.03, a - b, 0, 0.19, (a + b) / 2, M.negro);
  espejo(loft(rango(0, enZ(1.9), 12).map((t): P3[] => {
    const [x, , z] = costado(t, 0.15, 0);
    const [fx, , fz] = costado(t, 0.15, 0.045);
    return [[x * 0.92, 0.158, z - 0.05], [fx, 0.142, fz], [fx, 0.128, fz], [x * 0.92, 0.128, z - 0.05]];
  })), M.carbono);
  for (const e of RUEDAS.z) {
    const arco = rango(0, Math.PI, 14).map((a): P3 => {
      const z = e + Math.cos(a) * RUEDAS.hueco * 0.998;
      const y = RUEDAS.r + Math.sin(a) * RUEDAS.hueco * 0.998;
      return costado(enZ(z), y, -0.002);
    });
    const cae = (p: P3): P3 => [p[0], 0.17, p[2]];
    const perfil = [cae(arco[0]!), ...arco, cae(arco[14]!)];
    espejo(loft(perfil.map((p): P3[] => [p, [p[0] - 0.05, p[1], p[2]], [0.4, p[1], p[2]]])), M.negro);
    espejo(loft(perfil.map((p): P3[] => [[0.42, p[1], p[2]], [0.42, 0.17, p[2]]])), M.negro);
  }

  // — Encima: espejos, alerón y escapes —
  const esp = new THREE.SphereGeometry(1, 18, 12).scale(0.1, 0.062, 0.075);
  espejo(esp.translate(0.94, 1.03, 0.58), M.pintura);
  espejo(new THREE.CircleGeometry(1, 20).scale(0.082, 0.047, 1).rotateY(Math.PI).translate(0.945, 1.03, 0.512), M.vidrio);
  espejo(tubo([V3(0.75, 0.95, 0.6), V3(0.83, 0.985, 0.59), V3(0.9, 1.0, 0.585)], 0.016, 6, 6), M.negro);
  // El ala: plana abajo y gorda adelante, un poco caída en las puntas.
  const ALA = [[0.13, 0], [0.1, 0.017], [0.03, 0.022], [-0.06, 0.016], [-0.13, 0.006], [-0.155, 0.012], [-0.155, 0.006], [-0.06, -0.004], [0.06, -0.008], [0.12, -0.007], [0.13, 0]] as const;
  pon(loft(rango(-0.76, 0.76, 18).map((x) => ALA.map(([z, y]): P3 => [x, 1.215 + y * 1.2 - 0.03 * (Math.abs(x) / 0.76) ** 4 - z * 0.14, -2.26 + z - 0.04 * (x / 0.76) ** 2]))), M.carbono);
  for (const s of [1, -1]) {
    pon(extruir(redondo(0.3, 0.085, 0.02), 0.006, 0.002, 1).rotateY(Math.PI / 2), M.carbono).position.set(s * 0.762, 1.18, -2.3);
    const pata = pon(extruir(redondo(0.13, 0.17, 0.02), 0.008, 0.002, 1).rotateY(Math.PI / 2), M.negro);
    pata.position.set(s * 0.43, 1.125, -2.23);
    pata.rotation.x = 0.16;
  }
  // La tercera luz de freno, arriba del vidrio de atrás.
  caja(0.22, 0.012, 0.01, 0, 1.243, -1.2, M.rojo);
  for (const [x, y, z] of ESCAPES) {
    pon(new THREE.CylinderGeometry(0.047, 0.045, 0.16, 20, 1, true).rotateX(Math.PI / 2).scale(1.08, 0.86, 1), M.metal).position.set(x, y, z + 0.08);
    pon(new THREE.CylinderGeometry(0.04, 0.04, 0.15, 16, 1, true).rotateX(Math.PI / 2).scale(1.08, 0.86, 1), M.negro).position.set(x, y, z + 0.078);
    pon(new THREE.CircleGeometry(0.041, 16).rotateY(Math.PI).scale(1.08, 0.86, 1), M.negro).position.set(x, y, z + 0.06);
  }
  return fundirPorMaterial(g);
}

/** El perfil de la llanta con su rin, de la cara de afuera a la de adentro: radio y qué tan afuera va. */
const LLANTA = [[0.001, 0.07], [0.05, 0.072], [0.19, 0.05], [0.212, 0.082], [0.236, 0.098], [0.24, 0.112], [0.266, 0.13], [0.305, 0.128], [0.326, 0.11], [0.335, 0.075], [0.335, -0.09], [0.32, -0.128], [0.24, -0.12]] as const;
/** La rueda, con el eje a lo largo de X y su cara hacia +X. */
export const geoRueda = (): THREE.BufferGeometry => new THREE.LatheGeometry(LLANTA.map(([r, x]) => new THREE.Vector2(r, x)).reverse(), 44).rotateZ(-Math.PI / 2);
