// Taller de motores (F21) · el motor rotativo en 3D: la carcasa en forma de ocho (epitrocoide), el rotor de tres puntas, el eje con sus excéntricas y las tres cámaras que se agrandan y
// se achican. Las formas salen de las medidas: con la excentricidad y el radio, las tres puntas tocan la carcasa siempre. Visto de frente, todo gira como las agujas del reloj: las
// bujías van a la izquierda y los puertos a la derecha, el de escape arriba.
import * as THREE from 'three';
import { ROTOR_K } from './calculo';
import { juntar } from './escape-forma';

const RAD = Math.PI / 180;

export interface MedidasRotor {
  /** Del centro del rotor a una punta. */
  R: number;
  /** Lo que se aparta el centro del rotor del eje. */
  e: number;
  /** Ancho del rotor. */
  b: number;
  pared: number;
  /** La placa entre dos rotores. */
  placa: number;
}

export function medidasRotor(diametro: number, ancho: number): MedidasRotor {
  const R = diametro / 2;
  return { R, e: R / ROTOR_K, b: ancho, pared: R * 0.17, placa: R * 0.4 };
}

/** Dónde está el rotor `g` grados después de encender: su centro da la vuelta con el eje y él gira a un tercio. */
export function poseRotor(g: number, e: number): { x: number; y: number; giro: number } {
  return { x: -e * Math.cos(g * RAD), y: e * Math.sin(g * RAD), giro: (-g / 3) * RAD };
}

/** Un punto de la carcasa por dentro; `a` (en grados) es hacia dónde apunta la punta que lo toca. `mas` lo aleja del rotor. */
export function carcasa(m: MedidasRotor, a: number, mas = 0): THREE.Vector2 {
  const t = (a - 90) * RAD;
  const p = new THREE.Vector2(-(m.e * Math.sin(3 * t) + m.R * Math.sin(t)), m.e * Math.cos(3 * t) + m.R * Math.cos(t));
  if (!mas) return p;
  // La normal: la tangente girada un cuarto de vuelta.
  const tx = -(3 * m.e * Math.cos(3 * t) + m.R * Math.cos(t));
  const ty = -(3 * m.e * Math.sin(3 * t) + m.R * Math.sin(t));
  const n = Math.hypot(tx, ty);
  return p.add(new THREE.Vector2((ty / n) * mas, (-tx / n) * mas));
}

const contorno = (m: MedidasRotor, mas: number, n = 96) => Array.from({ length: n }, (_, i) => carcasa(m, (360 * i) / n, mas));

/** El lado del rotor que mira a `180 + 120 · j` grados, con `t` de 0 a 1: un arco que en medio pasa justo por la cintura de la carcasa. */
export function lado(m: MedidasRotor, j: number, t: number): THREE.Vector2 {
  const medio = m.R - 2 * m.e;
  const h = m.R * Math.sin(60 * RAD);
  const s = medio - m.R / 2;
  const ro = (h * h + s * s) / (2 * s);
  const g = (2 * t - 1) * Math.asin(h / ro);
  return new THREE.Vector2(medio - ro + ro * Math.cos(g), ro * Math.sin(g)).rotateAround(new THREE.Vector2(), (180 + 120 * j) * RAD);
}

const empuja = (f: THREE.Shape, alto: number) => new THREE.ExtrudeGeometry(f, { depth: alto, bevelEnabled: false, curveSegments: 24 }).translate(0, 0, -alto / 2);
const redondo = (r: number) => new THREE.Path().absarc(0, 0, r, 0, 2 * Math.PI, true);

/** Una rueda dentada, por fuera o (como hueco) por dentro. */
function dientes(r: number, n: number, alto: number): THREE.Vector2[] {
  return Array.from({ length: n * 4 }, (_, i) => {
    const a = ((i + 0.5) / (n * 4)) * 2 * Math.PI;
    const q = r + (i % 4 < 2 ? alto : -alto);
    return new THREE.Vector2(q * Math.cos(a), q * Math.sin(a));
  });
}

export const geoCarcasa = (m: MedidasRotor): THREE.BufferGeometry => {
  const f = new THREE.Shape(contorno(m, m.pared));
  f.holes.push(new THREE.Path(contorno(m, m.R * 0.012).reverse()));
  return empuja(f, m.b * 1.02);
};

export const geoPlaca = (m: MedidasRotor, alto: number): THREE.BufferGeometry => {
  const f = new THREE.Shape(contorno(m, m.pared));
  f.holes.push(redondo(m.R * 0.3));
  return empuja(f, alto);
};

/** El rotor: tres lados curvos, con una cazuela en cada uno, y el hueco donde entra la excéntrica. */
export function geoRotor(m: MedidasRotor): THREE.BufferGeometry {
  const puntos = [0, 1, 2].flatMap((j) => Array.from({ length: 24 }, (_, i) => lado(m, j, (i + 0.5) / 24)));
  const cuerpo = new THREE.Shape(puntos);
  cuerpo.holes.push(redondo(3 * m.e * 1.06));
  // El surco de los sellos de los costados: tres arcos que se ven en la cara del rotor.
  const surco = [0, 1, 2].map((j) => {
    const curva = new THREE.CatmullRomCurve3(Array.from({ length: 13 }, (_, i) => new THREE.Vector3(...lado(m, j, 0.06 + (0.88 * i) / 12).multiplyScalar(0.9).toArray(), m.b * 0.482)));
    return new THREE.TubeGeometry(curva, 24, m.R * 0.012, 6).toNonIndexed();
  });
  return juntar([empuja(cuerpo, m.b * 0.96), ...surco]);
}

/** La corona dentada de adentro del rotor: 3 dientes por cada 2 del piñón fijo. */
export function geoCorona(m: MedidasRotor): THREE.BufferGeometry {
  const f = new THREE.Shape().absarc(0, 0, 3 * m.e * 1.12, 0, 2 * Math.PI, false);
  f.holes.push(new THREE.Path(dientes(3 * m.e, 36, m.e * 0.12).reverse()));
  return empuja(f, m.b * 0.22).translate(0, 0, m.b * 0.38);
}

/** El piñón fijo a la placa: contra él rueda el rotor. */
export function geoPinon(m: MedidasRotor): THREE.BufferGeometry {
  const f = new THREE.Shape(dientes(2 * m.e, 24, m.e * 0.12));
  f.holes.push(redondo(m.e * 1.5));
  return empuja(f, m.b * 0.24).translate(0, 0, m.b * 0.39);
}

export const geoExcentrica = (m: MedidasRotor): THREE.BufferGeometry => new THREE.CylinderGeometry(3 * m.e * 1.02, 3 * m.e * 1.02, m.b * 0.66, 36).rotateX(Math.PI / 2).translate(0, 0, -m.b * 0.14);

/** El sello de una punta: la barra que roza la carcasa. */
export function geoSello(m: MedidasRotor, j: number): THREE.BufferGeometry {
  return new THREE.BoxGeometry(m.R * 0.09, m.R * 0.035, m.b).translate(m.R * 0.958, 0, 0).rotateZ(120 * j * RAD);
}

const PASOS = 20;

/** Las tres cámaras de un rotor, pintadas según lo que hacen: traga y aprieta, explota y saca. */
export class Camaras {
  readonly malla: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly pos: THREE.BufferAttribute;
  private readonly color: THREE.BufferAttribute;
  private readonly mezcla = new THREE.Color();

  constructor(private readonly m: MedidasRotor, private readonly colores: { aire: THREE.Color; fuego: THREE.Color; escape: THREE.Color }) {
    const n = 3 * (PASOS + 1) * 2;
    this.pos = new THREE.BufferAttribute(new Float32Array(n * 3), 3);
    this.color = new THREE.BufferAttribute(new Float32Array(n * 4), 4);
    const caras: number[] = [];
    for (let j = 0; j < 3; j++)
      for (let i = 0; i < PASOS; i++) {
        const q = (j * (PASOS + 1) + i) * 2;
        caras.push(q, q + 1, q + 2, q + 2, q + 1, q + 3);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', this.pos);
    g.setAttribute('color', this.color);
    g.setIndex(caras);
    this.malla = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true }));
    this.malla.frustumCulled = false;
    this.malla.renderOrder = 1;
  }

  /** `g`: grados desde que encendió. `ve`, de 0 a 1: girando rápido los colores se confunden. */
  pintar(g: number, prendido: boolean, ve: number): void {
    const { m, pos, color, colores, mezcla } = this;
    const c = poseRotor(g, m.e);
    const z = m.b * 0.3;
    for (let j = 0; j < 3; j++) {
      // En qué va esta cámara: enciende en 0, saca desde 200, traga desde 590 y aprieta hasta 1080.
      const va = (((g - 360 * j) % 1080) + 1080) % 1080;
      let a: number;
      if (va < 590 && prendido) {
        mezcla.copy(colores.fuego).lerp(colores.escape, Math.min(1, va / 240));
        a = va < 200 ? 0.85 - va / 500 : 0.45 - (va - 200) / 1600;
      } else {
        mezcla.copy(colores.aire);
        a = va < 590 ? 0.12 : 0.22 + 0.4 * Math.max(0, (va - 800) / 280);
      }
      const hacia = 180 + 120 * j - g / 3;
      for (let i = 0; i <= PASOS; i++) {
        const t = i / PASOS;
        const q = (j * (PASOS + 1) + i) * 2;
        const fuera = carcasa(m, hacia - 60 + 120 * t);
        const dentro = lado(m, j, t).rotateAround(CERO, c.giro);
        pos.setXYZ(q, fuera.x, fuera.y, z);
        pos.setXYZ(q + 1, dentro.x + c.x, dentro.y + c.y, z);
        color.setXYZW(q, mezcla.r, mezcla.g, mezcla.b, a * ve);
        color.setXYZW(q + 1, mezcla.r, mezcla.g, mezcla.b, a * ve);
      }
    }
    pos.needsUpdate = color.needsUpdate = true;
  }
}
const CERO = new THREE.Vector2();
