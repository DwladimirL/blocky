// Taller de motores (F21) · el motor eléctrico en 3D: bobinas de cobre alrededor, imanes rojos y azules que giran con el cigüeñal, y la batería en el piso con su carga a la vista.
// Las bobinas se encienden con la fuerza que hacen. 1 unidad = 100 mm.
import * as THREE from 'three';
import { llevaElectrico } from './electrico';
import type { ConfigMotor } from './modelo';
import { geoTubo, juntar } from './escape-forma';

const POLOS = 8;
const BOBINAS = 12;
const CELDAS = 5;

type Pinta = (token: string, extra?: THREE.MeshStandardMaterialParameters) => THREE.MeshStandardMaterial;

/** Radio y ancho del motor: con el doble de par, un cuarto más de radio. */
export function medidasElectrico(c: ConfigMotor): { radio: number; ancho: number } | null {
  if (!llevaElectrico(c)) return null;
  return { radio: 1.32 * Math.cbrt(c.electricoNm / 320), ancho: Math.max(0.35, 0.62 * Math.sqrt(c.electricoKw / 150)) };
}

/** Un trozo de corona visto de frente, con su ancho a lo largo de Z. */
function gajo(r1: number, r2: number, desde: number, hasta: number, ancho: number): THREE.BufferGeometry {
  const f = new THREE.Shape();
  f.absarc(0, 0, r2, desde, hasta, false);
  f.absarc(0, 0, r1, hasta, desde, true);
  return new THREE.ExtrudeGeometry(f, { depth: ancho, bevelEnabled: false, curveSegments: 10 }).translate(0, 0, -ancho / 2);
}

export class ElectricoEnEscena {
  private bobinas: THREE.MeshStandardMaterial | null = null;
  private celdas: THREE.Mesh[] = [];
  private empuja = new THREE.Color();
  private recarga = new THREE.Color();

  /** Pone las piezas quietas en `fijo` y las que giran en `gira`, centradas en `z`. */
  construir(c: ConfigMotor, z: number, fijo: THREE.Group, gira: THREE.Group, mat: Pinta, tapa: THREE.Material): void {
    this.bobinas = null;
    this.celdas = [];
    const m = medidasElectrico(c);
    if (!m) return;
    const { radio: R, ancho } = m;
    const vuelta = 2 * Math.PI;
    const pon = (g: THREE.Group, geo: THREE.BufferGeometry, material: THREE.Material, sombra = true) => {
      const o = new THREE.Mesh(geo.translate(0, 0, z), material);
      o.castShadow = sombra;
      g.add(o);
      return o;
    };
    // — Quieto: carcasa, hierro y bobinas —
    const casa = pon(fijo, juntar([new THREE.CylinderGeometry(R, R, ancho * 1.16, 48, 1, true).rotateX(Math.PI / 2)]), tapa, false);
    casa.renderOrder = 3;
    pon(fijo, juntar([gajo(R * 0.9, R * 0.97, 0, vuelta, ancho), ...Array.from({ length: BOBINAS }, (_, i) => gajo(R * 0.7, R * 0.92, ((i - 0.2) / BOBINAS) * vuelta, ((i + 0.2) / BOBINAS) * vuelta, ancho * 0.9))]), mat('--piece-wheel', { metalness: 0.6, roughness: 0.4 }));
    this.bobinas = mat('--objeto-suelto', { metalness: 0.65, roughness: 0.32 });
    pon(fijo, juntar(Array.from({ length: BOBINAS }, (_, i) => gajo(R * 0.74, R * 0.88, ((i - 0.36) / BOBINAS) * vuelta, ((i + 0.36) / BOBINAS) * vuelta, ancho * 1.02))), this.bobinas);
    this.empuja.copy(mat('--accent').color);
    this.recarga.copy(mat('--ghost-valid').color);
    // — Gira con el cigüeñal: el disco y sus imanes, un polo norte y uno sur —
    pon(gira, new THREE.CylinderGeometry(R * 0.56, R * 0.56, ancho * 0.7, 36).rotateX(Math.PI / 2), mat('--riel', { metalness: 0.6, roughness: 0.4 }));
    for (const [par, token] of [[0, '--piece-thruster'], [1, '--piece-cable']] as const)
      pon(gira, juntar(Array.from({ length: POLOS / 2 }, (_, i) => gajo(R * 0.55, R * 0.67, ((2 * i + par + 0.05) / POLOS) * vuelta, ((2 * i + par + 0.95) / POLOS) * vuelta, ancho * 0.92))), mat(token, { roughness: 0.4 }));
  }

  /** La batería, en el piso, a la izquierda del motor, y el cable naranja de alta tensión hasta `borna`. */
  ponerBateria(c: ConfigMotor, lado: number, frente: number, borna: THREE.Vector3, en: THREE.Group, mat: Pinta): void {
    if (!llevaElectrico(c)) return;
    // Unos 7 litros por kWh, con su caja y su refrigeración.
    const t = Math.cbrt(7 * c.bateriaKwh);
    const [largo, ancho, alto] = [1.75 * t, 1.1 * t, 0.52 * t];
    const x = lado + ancho / 2 + 0.5;
    const z = Math.min(frente - largo / 2, 0);
    const caja = new THREE.Mesh(juntar([new THREE.BoxGeometry(ancho, alto, largo), new THREE.BoxGeometry(ancho * 1.06, alto * 0.12, largo * 1.04).translate(0, alto * 0.18, 0), ...[-0.36, -0.18, 0, 0.18].map((q) => new THREE.BoxGeometry(ancho * 0.05, alto * 0.1, largo * 0.88).translate(ancho * q, alto * 0.52, 0))]), mat('--piece-battery', { metalness: 0.3, roughness: 0.45 }));
    caja.position.set(x, alto / 2, z);
    caja.castShadow = true;
    en.add(caja);
    const apagada = mat('--piece-wheel');
    const viva = mat('--accent', { emissive: mat('--accent').color, emissiveIntensity: 0.55 });
    for (let i = 0; i < CELDAS; i++) {
      const zz = z + largo * (-0.38 + (0.76 * i) / (CELDAS - 1));
      const placa = (alza: number, m: THREE.Material) => {
        const o = new THREE.Mesh(new THREE.BoxGeometry(ancho * 0.12, alto * 0.06, largo * 0.13).translate(x + ancho * 0.37, alto * (1.03 + alza), zz), m);
        en.add(o);
        return o;
      };
      placa(0, apagada);
      this.celdas.push(placa(0.04, viva));
    }
    const sale = new THREE.Vector3(x - ancho * 0.3, alto * 0.7, z - largo / 2);
    const cable = new THREE.Mesh(geoTubo([sale, sale.clone().add(new THREE.Vector3(0, 0, -0.4)), new THREE.Vector3((sale.x + borna.x) / 2, Math.max(0.3, borna.y * 0.35), (sale.z + borna.z) / 2 - 0.4), borna.clone().add(new THREE.Vector3(0.5, -0.2, 0)), borna], 0.1, 40, 10), mat('--piece-motor', { roughness: 0.6 }));
    cable.castShadow = true;
    en.add(cable);
  }

  /** `fuerza`: de −1 (frena y recarga) a 1 (empuja). `carga`: la batería, de 0 a 1. */
  cuadro(fuerza: number, carga: number): void {
    if (!this.bobinas) return;
    this.bobinas.emissive.copy(fuerza < 0 ? this.recarga : this.empuja);
    this.bobinas.emissiveIntensity = 0.85 * Math.min(1, Math.abs(fuerza)) ** 0.7;
    this.celdas.forEach((o, i) => (o.visible = carga > (i + 0.05) / CELDAS));
  }
}
