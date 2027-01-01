// Taller de motores (F21) · «Manejar»: lo que queda al quitar la carrocería: largueros, jaula, radiador con su abanico, suspensión, frenos y ruedas que doblan, giran y suben con los baches.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { V3, armador, fundirPorMaterial, soltarGrupo, tubo } from './formas';

const EJE = 1.38;
const RUEDA = 0.33;
const VIA = 0.79;

interface Rueda {
  lado: 1 | -1;
  /** Sube y dobla; dentro, lo que gira. */
  cubo: THREE.Group;
  gira: THREE.Group;
  resorte: THREE.Group;
}

const suelto = <T extends THREE.Object3D>(o: T): T => {
  o.userData.suelto = true;
  return o;
};

export class Chasis {
  readonly grupo = new THREE.Group();
  /** Pedales y columna: estorban cuando solo se mira el motor. */
  private readonly mandos = new THREE.Group();
  private readonly ruedas: Rueda[] = [];
  private readonly abanico: THREE.Group;
  private readonly disco: THREE.MeshStandardMaterial;
  private calor = 0;

  constructor(private readonly radioRuedaM: number) {
    const g = this.grupo;
    const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ envMapIntensity: 0.7, side: THREE.DoubleSide, ...o });
    const fierro = std({ color: '#30353a', metalness: 0.75, roughness: 0.42 });
    const blanco = std({ color: '#c9cdd0', metalness: 0.35, roughness: 0.4 });
    const goma = std({ color: '#151517', roughness: 0.92, envMapIntensity: 0.3 });
    const surco = std({ color: '#050506', roughness: 1, envMapIntensity: 0.05 });
    const rin = std({ color: '#565b60', metalness: 0.95, roughness: 0.26 });
    const disco = (this.disco = std({ color: '#8b8f92', metalness: 0.95, roughness: 0.34, emissive: '#ff3a08', emissiveIntensity: 0 }));
    const oro = std({ color: '#b8892b', metalness: 0.85, roughness: 0.35 });
    const rojo = std({ color: '#b3261d', metalness: 0.3, roughness: 0.35 });
    const alu = std({ color: '#a9afb3', metalness: 0.9, roughness: 0.38 });
    const piso = std({ color: '#25282b', metalness: 0.6, roughness: 0.55 });
    const panal = std({ color: '#1a1d20', metalness: 0.6, roughness: 0.6 });
    const { pon, caja } = armador(g);
    const caño = (pts: THREE.Vector3[], r: number, m: THREE.Material, n = 40, en: THREE.Object3D = g) => pon(tubo(pts, r, n, 12, 0.12), m, en);

    for (const s of [1, -1]) {
      caño([V3(s * 0.4, 0.24, -0.9), V3(s * 0.4, 0.24, 0.55), V3(s * 0.36, 0.36, 0.95), V3(s * 0.36, 0.4, 2.3)], 0.034, fierro, 60);
      // Jaula: poste, arco y barra de puerta.
      caño([V3(s * 0.7, 0.26, 0.55), V3(s * 0.72, 0.82, 1.02), V3(s * 0.66, 1.3, 0.38), V3(s * 0.6, 1.4, -0.1), V3(s * 0.58, 1.36, -0.8)], 0.0185, blanco, 70);
      caño([V3(s * 0.71, 0.82, 1.02), V3(s * 0.4, 0.62, 1.4), V3(s * 0.37, 0.43, 2.25)], 0.016, blanco);
      caño([V3(s * 0.72, 0.26, 0.9), V3(s * 0.74, 0.55, -0.6)], 0.018, blanco);
      caño([V3(s * 0.4, 0.24, 0.5), V3(s * 0.72, 0.26, 0.5)], 0.028, fierro);
    }
    caño([V3(0.6, 1.35, 0.14), V3(-0.6, 1.35, 0.14)], 0.0185, blanco);
    caño([V3(0.36, 0.4, 2.3), V3(-0.36, 0.4, 2.3)], 0.034, fierro);
    caño([V3(0.4, 0.2, 1.06), V3(-0.4, 0.2, 1.06)], 0.028, fierro);
    caño([V3(0.37, 0.74, EJE), V3(0, 0.79, EJE - 0.03), V3(-0.37, 0.74, EJE)], 0.015, blanco);
    caja(1.42, 0.012, 1.5, 0, 0.19, -0.1, piso);
    caja(0.34, 0.19, 1.5, 0, 0.29, -0.15, piso);
    // Radiador.
    const r = new THREE.Group();
    r.position.set(0, 0.5, 2.24);
    g.add(r);
    caja(0.68, 0.36, 0.035, 0, 0, 0, panal, r);
    for (let i = 0; i < 28; i++) caja(0.66, 0.0022, 0.038, 0, -0.17 + i * 0.0126, -0.001, alu, r);
    for (const s of [1, -1]) caja(0.045, 0.39, 0.05, s * 0.36, 0, 0, alu, r);
    pon(new THREE.TorusGeometry(0.155, 0.01, 10, 48), goma, r).position.z = -0.04;
    this.abanico = suelto(new THREE.Group());
    this.abanico.position.set(0, 0.5, 2.195);
    g.add(this.abanico);
    for (let i = 0; i < 7; i++) {
      const h = new THREE.Group();
      h.rotation.z = (i * 2 * Math.PI) / 7;
      this.abanico.add(h);
      caja(0.045, 0.13, 0.004, 0, 0.085, 0, goma, h).rotation.y = 0.5;
    }
    pon(new THREE.CylinderGeometry(0.035, 0.035, 0.025, 24).rotateX(Math.PI / 2), goma, this.abanico);
    fundirPorMaterial(this.abanico);
    caño([V3(-0.3, 0.66, 2.2), V3(-0.27, 0.72, 2.02), V3(-0.1, 0.71, 1.9)], 0.02, goma);
    caño([V3(0.31, 0.36, 2.2), V3(0.28, 0.32, 2.0), V3(0.1, 0.4, 1.88)], 0.02, goma);
    for (const s of [1, -1] as const) this.ruedas.push(this.armarRueda(s, { fierro, blanco, goma, surco, rin, disco, oro, rojo, alu }));
    // Pedales y columna.
    const m = suelto(this.mandos);
    g.add(m);
    for (const [x, w] of [[0.24, 0.05], [0.36, 0.075]] as const) {
      caja(w, 0.1, 0.008, x, 0.36, 0.72, alu, m).rotation.x = 0.5;
      caño([V3(x, 0.4, 0.73), V3(x, 0.55, 0.9)], 0.007, fierro, 8, m);
    }
    caño([V3(0.71, 0.8, 1.02), V3(0.44, 0.8, 1.0), V3(0.36, 0.8, 0.86)], 0.014, blanco, 40, m);
    caño([V3(0.36, 0.76, 0.58), V3(0.36, 0.62, 0.95), V3(0.33, 0.36, 1.2)], 0.013, fierro, 40, m);
    caño([V3(0.36, 0.77, 0.74), V3(0.36, 0.8, 0.9), V3(0.4, 0.84, 1.02)], 0.012, blanco, 40, m);
    for (const x of [0.2, 0.52]) caño([V3(x, 0.8, 0.76), V3(x, 0.84, 1.02)], 0.01, blanco, 8, m);
    fundirPorMaterial(m);
    fundirPorMaterial(g);
  }

  private armarRueda(s: 1 | -1, m: Record<'fierro' | 'blanco' | 'goma' | 'surco' | 'rin' | 'disco' | 'oro' | 'rojo' | 'alu', THREE.Material>): Rueda {
    const g = this.grupo;
    const { pon, caja } = armador(g);
    const caño = (pts: THREE.Vector3[], r: number, mat: THREE.Material, n = 12, en: THREE.Object3D = g) => pon(tubo(pts, r, n, 10, 0.12), mat, en);
    const c = V3(s * (VIA - 0.12), RUEDA, EJE);
    for (const [y, z, r] of [[0.23, 0.17, 0.014], [0.23, -0.17, 0.014], [0.5, 0.12, 0.011], [0.5, -0.12, 0.011]] as const) caño([V3(s * 0.38, y, EJE + z), V3(c.x, y < 0.3 ? 0.21 : 0.47, EJE)], r, m.alu);
    caño([V3(s * 0.36, 0.3, EJE - 0.12), V3(c.x, 0.3, EJE - 0.11)], 0.009, m.fierro);
    caja(0.12, 0.03, 0.17, s * 0.4, 0.75, EJE, m.blanco);
    // El amortiguador con su resorte: se aprieta desde abajo.
    const [a, b] = [V3(s * 0.56, 0.25, EJE), V3(s * 0.43, 0.76, EJE)];
    const eje = a.clone().sub(b);
    const L = eje.length();
    const am = suelto(new THREE.Group());
    am.position.copy(b);
    am.quaternion.setFromUnitVectors(V3(0, 1, 0), eje.normalize());
    g.add(am);
    pon(new THREE.CylinderGeometry(0.02, 0.02, L * 0.55, 20), m.oro, am).position.y = L * 0.72;
    pon(new THREE.CylinderGeometry(0.009, 0.009, L, 14), m.alu, am).position.y = L * 0.5;
    const helice = Array.from({ length: 121 }, (_, i) => V3(Math.cos((i / 120) * 44) * 0.043, L * (0.04 + (0.76 * i) / 120), Math.sin((i / 120) * 44) * 0.043));
    pon(tubo(helice, 0.0062, 260, 7), m.rojo, am);
    pon(new THREE.CylinderGeometry(0.058, 0.058, 0.014, 28), m.alu, am).position.y = L * 0.02;
    fundirPorMaterial(am);
    // La rueda.
    const w = suelto(new THREE.Group());
    w.position.set(s * VIA, RUEDA, EJE);
    g.add(w);
    const perfil = ([[0.236, -0.118], [0.262, -0.128], [0.3, -0.126], [0.322, -0.112], [0.33, -0.09], [0.331, 0], [0.33, 0.09], [0.322, 0.112], [0.3, 0.126], [0.262, 0.128], [0.236, 0.118]] as const).map(([r, x]) => new THREE.Vector2(r, x));
    pon(new THREE.LatheGeometry(perfil, 72).rotateZ(Math.PI / 2), m.goma, w);
    for (const x of [-0.06, -0.02, 0.02, 0.06]) pon(new THREE.TorusGeometry(0.3312, 0.0028, 5, 72).rotateY(Math.PI / 2), m.surco, w).position.x = x;
    pon(new THREE.LatheGeometry(([[0.236, -0.122], [0.226, -0.112], [0.214, -0.05], [0.216, 0.09], [0.236, 0.122]] as const).map(([r, x]) => new THREE.Vector2(r, x)), 64).rotateZ(Math.PI / 2), m.rin, w);
    pon(new THREE.CylinderGeometry(0.1, 0.1, 0.05, 36).rotateZ(Math.PI / 2), m.alu, w).position.x = -s * 0.025;
    const cal = pon(new THREE.TorusGeometry(0.165, 0.034, 12, 24, 1.1), m.rojo, w);
    cal.rotation.set(0, Math.PI / 2, -0.55, 'YXZ');
    cal.scale.z = 1.35;
    cal.position.x = -s * 0.03;
    const gira = suelto(new THREE.Group());
    w.add(gira);
    pon(mergeGeometries(Array.from({ length: 10 }, (_, i) => new THREE.BoxGeometry(0.016, 0.19, 0.022).translate(s * 0.1, 0.125, 0).rotateX((i * Math.PI) / 5))), m.rin, gira);
    pon(new THREE.CylinderGeometry(0.045, 0.045, 0.03, 30).rotateZ(Math.PI / 2), m.rin, gira).position.x = s * 0.1;
    pon(new THREE.CylinderGeometry(0.186, 0.186, 0.03, 60, 1).rotateZ(Math.PI / 2), m.disco, gira).position.x = -s * 0.03;
    fundirPorMaterial(gira);
    fundirPorMaterial(w);
    return { lado: s, cubo: w, gira, resorte: am };
  }

  verMandos(si: boolean): void {
    this.mandos.visible = si;
  }

  /** `dobla`: el ángulo de las ruedas; `hunde`: lo que se aprieta cada lado de la suspensión, en metros, de izquierda a derecha; `frena`: de 0 a 1. */
  cuadro(dtS: number, e: { velMs: number; dobla: number; hunde: readonly [number, number]; frena: number; rpm: number }): void {
    // El disco se pone rojo al frenar fuerte y rápido, y tarda en enfriarse.
    const pide = Math.min(1, e.frena * (Math.abs(e.velMs) / 45) ** 1.5 * 1.6);
    this.calor += (pide - this.calor) * Math.min(1, dtS / (pide > this.calor ? 1.4 : 5));
    this.disco.emissiveIntensity = 1.7 * this.calor ** 1.6;
    for (const [i, r] of this.ruedas.entries()) {
      const sube = Math.max(-0.07, Math.min(0.08, e.hunde[i]!));
      r.cubo.position.y = RUEDA + sube;
      r.cubo.rotation.y = e.dobla;
      r.gira.rotation.x += (e.velMs / this.radioRuedaM) * dtS;
      r.resorte.scale.y = 1 - sube * 1.7;
    }
    this.abanico.rotation.z += (20 + e.rpm / 60) * dtS;
  }

  soltar(): void {
    soltarGrupo(this.grupo);
  }
}
