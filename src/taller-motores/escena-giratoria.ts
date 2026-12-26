// Taller de motores (F21) · lo que solo tiene una estrella que gira entera, en 3D: el cigüeñal hueco agarrado a su poste, por donde traga; los tubos de cobre que llevan la mezcla a cada
// culata, y la estela de los cilindros, que a la velocidad de verdad se ven como un disco. 1 unidad = 100 mm.
import * as THREE from 'three';
import type { ConfigMotor } from './modelo';
import { ACERO, HIERRO } from './escena-luz';
import type { CilindroEncendido } from './encendido';
import { geoTubo, juntar } from './escape-forma';

const RAD = Math.PI / 180;
/** Copias de la estrella entre un cilindro y el siguiente. */
const COPIAS = 8;

type Pinta = (token: string, extra?: THREE.MeshStandardMaterialParameters) => THREE.MeshStandardMaterial;

/** Medidas del motor que se arma: diámetro del pistón, radio del cigüeñal, del cárter y de la punta del pistón, y lo que ocupa a lo largo. */
export interface SitioGiratoria {
  d: number;
  r: number;
  carter: number;
  arriba: number;
  /** Altura de la culata y lo que sobresale con sus balancines. */
  techo: number;
  punta: number;
  largo: number;
  paso: number;
  z: (e: CilindroEncendido) => number;
}

/** Por dónde soplan los cilindros: abren el escape al bajar, siempre en el mismo lugar visto desde fuera. Grados desde arriba, en el sentido en que gira. */
const SOPLAN = [128, 158, 190, 230];

export class GiratoriaEnEscena {
  /** Lo que da vueltas con el motor y se hace transparente al volverse estela. */
  private funden: THREE.Material[] = [];
  private copias: THREE.InstancedMesh[] = [];
  private disco: THREE.Mesh | null = null;
  private sombras: THREE.Mesh[] = [];
  private entre = 40;
  private readonly m = new THREE.Matrix4();

  vaciar(): void {
    this.funden = [];
    this.copias = [];
    this.disco = null;
    this.sombras = [];
  }

  /** El agarre del cigüeñal y la boca por la que traga: quietos. Devuelve a qué distancia va el poste. */
  agarrar(c: ConfigMotor, s: SitioGiratoria, ciguenal: THREE.Group, pin: number, mat: Pinta): number {
    const { d, largo } = s;
    const acero = mat('--riel', ACERO);
    const donde = largo / 2 + d * 0.85;
    const eje = (r1: number, r2: number, l: number, z: number) => new THREE.CylinderGeometry(r2, r1, l, 24).rotateX(Math.PI / 2).translate(0, 0, z);
    const barra = new THREE.Mesh(eje(pin * 1.1, pin * 1.1, d * 0.95, largo / 2 + d * 0.72), acero);
    const abraza = new THREE.Mesh(juntar([eje(pin * 1.9, pin * 1.9, d * 0.3, donde), new THREE.BoxGeometry(pin * 4.6, pin * 0.7, d * 0.3).translate(0, 0, donde)]), mat('--accent'));
    const tornillos = new THREE.Mesh(juntar([-1, 1].map((k) => new THREE.CylinderGeometry(pin * 0.28, pin * 0.28, pin * 1.3, 6).translate(k * pin * 2, 0, donde))), mat('--piece-wheel', HIERRO));
    const trompeta = c.toma === 'trompetas';
    const zb = largo / 2 + d * (trompeta ? 1.5 : 1.38);
    const boca = new THREE.Mesh(
      trompeta ? new THREE.CylinderGeometry(d * 0.46, pin * 1.15, d * 0.7, 28, 1, true).rotateX(Math.PI / 2).translate(0, 0, zb) : juntar([eje(pin * 1.4, pin * 1.4, d * 0.42, zb), ...[-0.1, 0, 0.1].map((k) => eje(pin * 1.7, pin * 1.7, d * 0.04, zb + d * k))]),
      mat(trompeta ? '--piece-battery' : '--piece-wheel', { metalness: 0.5, roughness: 0.35, side: THREE.DoubleSide }),
    );
    for (const o of [barra, abraza, tornillos, boca]) {
      o.castShadow = true;
      ciguenal.add(o);
    }
    return donde;
  }

  /** El tubo de cobre que sube la mezcla del cárter a la culata, y las aletas que enfría el aire. `g`: el cilindro, que mira hacia +Y; `lado`: hacia dónde le queda la admisión. */
  vestir(g: THREE.Group, lado: number, s: SitioGiratoria, cobre: THREE.Material, aleta: THREE.Material): void {
    const { d, carter, techo, arriba, paso } = s;
    const x = lado * d;
    const p = (a: number, y: number, z: number) => new THREE.Vector3(x * a, y, z * paso);
    const tubo = new THREE.Mesh(geoTubo([p(0.3, carter * 0.96, 0.4), p(0.5, carter + d * 0.3, 0.43), p(0.7, (carter + techo) / 2, 0.4), p(0.68, techo, 0.24), p(0.48, techo + d * 0.16, 0.06)], d * 0.085, 30), cobre);
    tubo.castShadow = true;
    const n = 9;
    const desde = carter + d * 0.12;
    const alto = arriba - d * 0.05 - desde;
    const aletas = new THREE.Mesh(juntar(Array.from({ length: n }, (_, k) => new THREE.CylinderGeometry(d * 0.61, d * 0.61, d * 0.03, 28, 1, true).translate(0, desde + (alto * k) / (n - 1), 0))), aleta);
    aletas.renderOrder = 3;
    g.add(tubo, aletas);
  }

  /** Se llama con todo puesto. `giran`: los cilindros, con lo que llevan encima; `fijos`: materiales que ya cambian por su cuenta. */
  terminar(c: ConfigMotor, es: readonly CilindroEncendido[], s: SitioGiratoria, motor: THREE.Group, giran: readonly THREE.Object3D[], fijos: ReadonlySet<THREE.Material>, mat: Pinta): void {
    const { d, carter, techo, punta } = s;
    const filas = c.cilindros > 9 ? 2 : 1;
    this.entre = (360 * filas) / c.cilindros;
    const suyos = new Set<THREE.Material>();
    for (const g of giran)
      g.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        if (m.castShadow) this.sombras.push(m);
        for (const x of Array.isArray(m.material) ? m.material : [m.material]) if (!fijos.has(x)) suyos.add(x);
      });
    this.funden = [...suyos];
    // «Transparentes» desde el principio, aunque se vean macizos: cambiarlo en marcha obliga a compilar.
    for (const m of this.funden) m.transparent = true;
    const gira = (l: (e: CilindroEncendido) => THREE.BufferGeometry) => juntar(es.map((e) => l(e).rotateZ(-e.inclinacion * RAD).translate(0, 0, s.z(e))));
    const vela = (g: THREE.BufferGeometry, token: string, opacidad: number) => {
      const o = new THREE.InstancedMesh(g, mat(token, { transparent: true, opacity: 0, depthWrite: false }), COPIAS);
      o.frustumCulled = false;
      o.visible = false;
      o.renderOrder = 2;
      o.userData.opacidad = opacidad;
      this.copias.push(o);
      motor.add(o);
    };
    vela(gira(() => new THREE.CylinderGeometry(d * 0.56, d * 0.56, techo - carter, 14, 1, true).translate(0, (techo + carter) / 2, 0)), '--riel', 0.1);
    vela(gira(() => new THREE.BoxGeometry(d * 1.05, punta - techo, s.paso * 0.7).translate(0, (punta + techo) / 2, 0)), '--piece-motor', 0.15);
    // La sombra de un disco, para que la del motor no parpadee.
    const nada = mat('--riel', { transparent: true, depthWrite: false, colorWrite: false });
    this.disco = new THREE.Mesh(new THREE.CylinderGeometry(punta * 0.94, punta * 0.94, d * 0.5, 48).rotateX(Math.PI / 2), nada);
    this.disco.visible = false;
    motor.add(this.disco);
  }

  bocas(s: SitioGiratoria): { p: THREE.Vector3; v: THREE.Vector3 }[] {
    return SOPLAN.map((g) => {
      const [x, y] = [Math.sin(g * RAD), Math.cos(g * RAD)];
      // El gas sale con la velocidad del cilindro que lo suelta, y el viento lo lleva hacia atrás.
      return { p: new THREE.Vector3(x * s.techo, y * s.techo, -s.d * 0.3), v: new THREE.Vector3(0.75 * y + 0.3 * x, -0.75 * x + 0.3 * y, -0.55).normalize() };
    });
  }

  /** Los grados que tiene que avanzar en un cuadro para verse borroso: con nueve cilindros, pasada media separación ya parecería que gira al revés. */
  estela(avance: number): number {
    return THREE.MathUtils.smoothstep(avance, this.entre * 0.2, this.entre * 1.1);
  }

  /** `grados`: dónde está dibujado el motor; `hasta`: dónde está de verdad, y `barre`: lo que avanzó en el cuadro. */
  velar(estela: number, grados: number, hasta: number, barre: number, calma: boolean): void {
    if (!this.disco) return;
    const se = estela > 0.01;
    const queda = 1 - 0.82 * estela;
    for (const m of this.funden) m.opacity = queda;
    const borroso = estela > 0.5;
    this.disco.visible = this.disco.castShadow = borroso;
    for (const o of this.sombras) o.castShadow = !borroso;
    for (const o of this.copias) {
      o.visible = se;
      (o.material as THREE.Material).opacity = estela * o.userData.opacidad;
      if (!se) continue;
      for (let k = 0; k < COPIAS; k++) o.setMatrixAt(k, this.m.makeRotationZ((grados - hasta + ((k + (calma ? 0.5 : Math.random())) / COPIAS) * Math.min(this.entre, barre)) * RAD));
      o.instanceMatrix.needsUpdate = true;
    }
  }
}
