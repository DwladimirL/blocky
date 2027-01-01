// Taller de motores (F21) · «Manejar»: los guantes y los antebrazos de quien maneja, sobre el aro del volante. Van en el marco del volante sin girar: X a la izquierda, Y hacia arriba del aro y Z
// hacia el tablero. Inventados, sin piel ni marcas.
import * as THREE from 'three';
import { Manos, SITIO } from '../manos';
import { Pulso, type Jala } from '../pulso';
import { GUANTE } from './texturas';
import { V3, armador, costura, fundirPorMaterial, loft, rango, tubo, type P3 } from './formas';
import type { Materiales } from './cabina';

/** Medio grueso del aro donde van las manos, y el de un dedo con guante. */
const ARO_R = 0.0195;
const DEDO_R = 0.0098;
/** Dónde queda la muñeca contra el aro, con la mano cerrada: hacia afuera, hacia arriba y hacia el tablero. */
const MUNECA = V3(0.046, -0.02, -0.062);
const ANTEBRAZO_M = 0.27;
/** Hacia dónde baja cada antebrazo: el codo, en el marco del carro, contra el centro del volante. */
const CODO = { x: 0.3, y: -0.27, z: -0.36 };
const RAD = Math.PI / 180;

/** Acomoda el dibujo de una pieza en su lugar de la lámina del guante. */
function enLamina<T extends THREE.BufferGeometry>(g: T, parte: keyof typeof GUANTE): T {
  const [x, y, w, h] = GUANTE[parte];
  const U = g.getAttribute('uv');
  // Un punto adentro de la orilla: con el dibujo visto de lejos no se cuela el de junto.
  for (let i = 0; i < U.count; i++) U.setXY(i, x + w * (0.01 + 0.98 * U.getX(i)), y + h * (0.01 + 0.98 * U.getY(i)));
  return g;
}

/** Un dedo por esos puntos: el ancho baja hacia la punta y se abulta en los nudillos. Todos salen con los mismos vértices, para pasar de una postura a otra. */
function dedo(pts: readonly P3[], grueso: number): THREE.BufferGeometry {
  const c = new THREE.CatmullRomCurve3(pts.map((p) => V3(...p)), false, 'centripetal');
  const b = V3(0, 1, 0);
  // La yema, redonda: media esfera del ancho de la punta.
  const yema = (grueso * 0.86) / c.getLength();
  const cortes: [number, number][] = [...rango(0, 1 - yema, 17).map((t): [number, number] => [t, 1]), ...rango(0.25, 1.5, 5).map((a): [number, number] => [1 - yema * (1 - Math.sin(a)), Math.cos(a)]), [1, 0.001]];
  const secs = cortes.map(([t, punta]): P3[] => {
    const p = c.getPointAt(t);
    const u = c.getTangentAt(t);
    const q = new THREE.Vector3().crossVectors(u, b).normalize();
    const nudillo = 1 + 0.09 * Math.exp(-(((t - 0.36) / 0.06) ** 2)) + 0.07 * Math.exp(-(((t - 0.66) / 0.05) ** 2));
    const r = grueso * (1.06 - 0.2 * t) * nudillo * punta;
    return rango(0, 2 * Math.PI, 12).map((a): P3 => [p.x + Math.cos(a) * r * q.x, p.y + Math.sin(a) * r, p.z + Math.cos(a) * r * q.z]);
  });
  return enLamina(loft(secs), 'dedo');
}
/** Alrededor del aro: 0° es afuera, 90° el lado del tablero y 180° adentro. */
const enrosca = (y: number, de: number, a: number, r: number): P3[] => rango(de, a, 8).map((g): P3 => [Math.cos(g * RAD) * r, y, Math.sin(g * RAD) * r]);

function pulgar(): THREE.BufferGeometry {
  const c = new THREE.CatmullRomCurve3([V3(0.041, -0.02, -0.045), V3(0.036, 0.002, -0.0475), V3(0.0185, 0.0255, -0.0375), V3(0.0035, 0.046, -0.0295), V3(-0.0045, 0.0615, -0.0285)], false, 'centripetal');
  const GRUESO = [0.0165, 0.0158, 0.0138, 0.0122, 0.0123, 0.0118, 0.0112, 0.0104];
  const yema = 0.1;
  const cortes: [number, number][] = [...rango(0, 1 - yema, 18).map((t): [number, number] => [t, 1]), ...rango(0.3, 1.5, 5).map((a): [number, number] => [1 - yema * (1 - Math.sin(a)), Math.cos(a)]), [1, 0.001]];
  const ve = V3(0, 0, 1);
  return enLamina(loft(cortes.map(([t, punta]): P3[] => {
    const [p, u] = [c.getPointAt(t), c.getTangentAt(t)];
    const q = new THREE.Vector3().crossVectors(u, ve).normalize();
    const n = new THREE.Vector3().crossVectors(q, u);
    const k = Math.min(GRUESO.length - 1.001, t * (GRUESO.length - 1));
    const r = (GRUESO[Math.floor(k)]! + (GRUESO[Math.floor(k) + 1]! - GRUESO[Math.floor(k)]!) * (k % 1)) * punta;
    // Del lado de la uña, más plano hacia la punta.
    const plano = 1 - 0.16 * t;
    return rango(0, 2 * Math.PI, 16).map((a): P3 => {
      const [x, y] = [Math.cos(a) * r, Math.sin(a) * r * plano];
      return [p.x + q.x * x + n.x * y, p.y + q.y * x + n.y * y, p.z + q.z * x + n.z * y];
    });
  })), 'pulgar');
}

/** Los cuatro dedos, cerrados sobre el aro; abiertos, para soltarlo; y con el índice estirado hasta la leva. */
function dedos(): THREE.BufferGeometry {
  const r = ARO_R + DEDO_R * 0.92;
  const todos = (postura: 'cerrada' | 'abierta' | 'leva') =>
    [0.034, 0.0115, -0.0115, -0.0335].map((y, i) => {
      const g = DEDO_R * [1, 1.05, 1, 0.9][i]!;
      const base: P3 = [0.037, y * 0.96, -0.004];
      if (postura === 'leva' && i === 0) return dedo([base, [0.026, y, 0.025], [0, y + 0.002, 0.043], [-0.03, y + 0.004, 0.047], [-0.066, y + 0.004, 0.041]], g);
      if (postura === 'abierta') return dedo([base, ...enrosca(y * 1.08, 28, 75, r + 0.008), [-0.012, y * 1.12, 0.052], [-0.036, y * 1.12, 0.056]], g);
      return dedo([base, ...enrosca(y, 28, [206, 214, 210, 200][i]!, r)], g);
    });
  const junta = (l: THREE.BufferGeometry[], k: string) => new THREE.Float32BufferAttribute(l.flatMap((q) => [...(q.getAttribute(k).array as Float32Array)]), 3);
  const [cerrada, abierta, leva] = [todos('cerrada'), todos('abierta'), todos('leva')];
  const g = new THREE.BufferGeometry();
  for (const k of ['position', 'normal']) {
    g.setAttribute(k, junta(cerrada, k));
    g.morphAttributes[k as 'position'] = [junta(abierta, k), junta(leva, k)];
  }
  const de = cerrada[0]!.getAttribute('position').count;
  g.setAttribute('uv', new THREE.Float32BufferAttribute(cerrada.flatMap((q) => [...(q.getAttribute('uv').array as Float32Array)]), 2));
  g.setIndex(cerrada.flatMap((q, i) => [...q.index!.array].map((v) => v + i * de)));
  for (const q of [...cerrada, ...abierta, ...leva]) q.dispose();
  return g;
}

interface Par {
  mano: THREE.Group;
  dedos: THREE.Mesh;
  brazo: THREE.Group;
}

export class Guantes {
  readonly grupo = new THREE.Group();
  readonly manos = new Manos();
  private readonly pulso = new Pulso();
  private readonly par: [Par, Par];
  private readonly codo: THREE.Vector3;
  private readonly tira: [number, number] = [0, 0];

  /** `aro`: el punto del aro a cada ángulo del volante; `inclina`, lo que va echado para atrás. */
  constructor(private readonly M: Materiales, private readonly aro: (a: number) => [number, number], inclina: number) {
    const suyos = dedos();
    this.par = [1, -1].map((s) => this.armar(s, suyos)) as [Par, Par];
    this.codo = V3(CODO.x, CODO.y, CODO.z).applyAxisAngle(V3(1, 0, 0), -inclina);
    this.grupo.traverse((o) => (o.castShadow = o.receiveShadow = true));
  }

  private armar(s: number, suyos: THREE.BufferGeometry): Par {
    const { M } = this;
    const fija = new THREE.Group();
    const { pon } = armador(fija);
    // El dorso: de los nudillos a la muñeca, por fuera del aro. Hacia la muñeca se angosta y se hace redondo.
    const DORSO: readonly (readonly [number, number, number, number])[] = [[0.02, 0.034, 0.002, 0.004], [0.016, 0.0365, 0.0095, 0.038], [0.004, 0.0385, 0.0145, 0.0445], [-0.016, 0.0395, 0.0175, 0.044], [-0.036, 0.0425, 0.0205, 0.0385], [-0.05, 0.045, 0.0225, 0.033], [-0.062, 0.046, 0.0235, 0.03], [-0.076, 0.0465, 0.019, 0.025], [-0.084, 0.0465, 0.002, 0.003]];
    const suave = new THREE.CatmullRomCurve3(DORSO.map(([z, x, w]) => V3(x, w, z)));
    const altos = new THREE.CatmullRomCurve3(DORSO.map(([z, , , h], k) => V3(k, h, z)));
    pon(enLamina(loft(rango(0, 1, 32).map((t) => {
      const [p, a] = [suave.getPoint(t), altos.getPoint(t)];
      const baja = -0.017 * Math.min(1, Math.max(0, (0.01 - p.z) / 0.07));
      return rango(0, 2 * Math.PI, 28).map((g): P3 => {
        const e = (v: number, q: number) => Math.sign(v) * Math.abs(v) ** q;
        return [p.x + e(Math.cos(g), 0.85) * p.y, baja + e(Math.sin(g), 0.85) * a.y, p.z];
      });
    }), [1, 1], true), 'dorso'), M.guante);
    for (const [i, y] of [0.033, 0.011, -0.011, -0.032].entries()) pon(enLamina(new THREE.SphereGeometry(0.0122 - 0.0006 * i, 16, 12), 'liso'), M.guante).position.set(0.0395, y, 0.003);
    // La placa de arriba, del color del hilo: se ve de qué lado está la mano.
    pon(loft(rango(-0.9, 0.9, 10).map((a) => rango(-0.05, 0.004, 8).map((z): P3 => [0.0555 - 0.0052 * a * a - 0.15 * Math.max(0, z + 0.012) + 0.08 * Math.max(0, -0.03 - z), -0.003 + a * 0.028, z]))), M.placa);
    // El pulgar, sobre la cara que mira a quien maneja: sale gordo de la palma, se dobla en su nudillo y se aplana en la yema.
    pon(pulgar(), M.guante);
    pon(enLamina(new THREE.SphereGeometry(0.0185, 18, 14).scale(1, 1.25, 1), 'liso'), M.guante).position.set(0.0375, -0.008, -0.045);
    pon(costura(rango(-0.9, 0.9, 12).map((a) => V3(0.0562 - 0.0052 * a * a, -0.003 + a * 0.03, -0.006)), 0.006, 0.0007), M.hilo);
    fundirPorMaterial(fija);
    const mano = new THREE.Group();
    const d = new THREE.Mesh(suyos, M.guante);
    d.frustumCulled = false;
    mano.add(fija, d);
    mano.scale.x = s;
    // El antebrazo sale de la muñeca hacia Z: puño del guante, su correa y la manga.
    const brazo = new THREE.Group();
    const b = armador(brazo);
    type Corte = readonly [number, number, number];
    const tramo = (l: readonly Corte[], arruga = 0) =>
      loft(l.map(([z, w, h]) => rango(0, 2 * Math.PI, 24).map((a): P3 => {
        // La manga no es un tubo: hace pliegues que dan la vuelta al brazo, más cerca del puño y del codo.
        const k = 1 + arruga * Math.sin(z * 210 + 2.2 * Math.sin(a + z * 30)) * (0.6 + 0.4 * Math.sin(a * 2 + 1));
        return [Math.cos(a) * w * k, Math.sin(a) * h * k, z];
      })));
    b.pon(enLamina(tramo([[0.002, 0.0215, 0.028], [0.004, 0.0255, 0.0315], [0.012, 0.0275, 0.0325], [0.03, 0.03, 0.033], [0.062, 0.0365, 0.0385], [0.066, 0.036, 0.038], [0.064, 0.033, 0.035]]), 'puno'), M.guante);
    b.pon(tramo([[0.022, 0.0296, 0.0336], [0.0235, 0.0312, 0.0352], [0.0355, 0.0328, 0.0362], [0.037, 0.0312, 0.0346]]), M.placa);
    const MANGA: readonly Corte[] = [[0.055, 0.031, 0.0325], [0.1, 0.037, 0.038], [0.17, 0.0435, 0.0445], [ANTEBRAZO_M, 0.049, 0.0505]];
    const manga = new THREE.CatmullRomCurve3(MANGA.map(([z, w, h]) => V3(w, h, z)));
    b.pon(tramo([...rango(0, 1, 26).map((t): Corte => {
      const p = manga.getPoint(t);
      return [p.z, p.x, p.y];
    }), [ANTEBRAZO_M + 0.03, 0.038, 0.04], [ANTEBRAZO_M + 0.045, 0.001, 0.001]], 0.022), M.tela);
    for (const a of [0, Math.PI]) b.pon(costura(rango(0.07, ANTEBRAZO_M, 10).map((z) => V3(Math.cos(a) * (0.0322 + 0.066 * (z - 0.055)) * 1.02, 0.001, z)), 0.009, 0.0009), M.hilo);
    fundirPorMaterial(brazo);
    this.grupo.add(mano, brazo);
    return { mano, dedos: d, brazo };
  }

  /** Jala la leva de ese lado, si la mano está donde la alcanza. */
  jalar(i: 0 | 1): void {
    if (this.manos.alcanzaLeva(i)) this.tira[i] = 1;
  }

  private readonly W = new THREE.Vector3();
  private readonly D = new THREE.Vector3();
  cuadro(dt: number, giro: number, jala: Omit<Jala, 'giro'>): void {
    const { pulso } = this;
    this.manos.avanzar(dt, giro);
    pulso.avanzar(dt, { ...jala, giro });
    const { W, D } = this;
    this.manos.manos.forEach((m, i) => {
      const s = i ? -1 : 1;
      const { mano, dedos: d, brazo } = this.par[i]!;
      // El aro es plano abajo: su radio depende de qué parte del volante agarra.
      const [x, y] = this.aro(i ? Math.PI - m.rad + giro : m.rad + giro);
      const r = Math.hypot(x, y) + 0.02 * m.suelta;
      mano.position.set(s * Math.cos(m.rad) * r, Math.sin(m.rad) * r, -0.045 * m.suelta);
      mano.rotation.z = s * m.rad;
      this.tira[i] = Math.max(0, this.tira[i]! - dt * 5);
      const tira = Math.min(1, 1.6 * Math.sin(this.tira[i]! * Math.PI));
      // Apretando, los dedos se meten un poco en el aro.
      d.morphTargetInfluences![0] = m.suelta + (1 - m.suelta) * (pulso.afloja[i]! - 0.12 * pulso.aprieta);
      d.morphTargetInfluences![1] = Math.max(0, tira) * (1 - m.suelta);
      mano.updateMatrix();
      W.copy(MUNECA).applyMatrix4(mano.matrix);
      // Con la mano arriba, el codo sube y se abre: el antebrazo entra por el costado y deja ver los relojes.
      const arriba = Math.max(0, Math.sin(m.rad) - Math.sin(SITIO));
      const [cx, cy, cz] = pulso.codo[i]!;
      D.set(s * (this.codo.x + 0.2 * arriba) + cx, this.codo.y + 0.2 * arriba + cy, this.codo.z + cz).sub(W).normalize();
      brazo.position.copy(W);
      brazo.quaternion.setFromUnitVectors(ADELANTE, D);
    });
  }
}
const ADELANTE = new THREE.Vector3(0, 0, 1);
