// Taller de motores (F21) · «Manejar»: la cabina vista por quien maneja: tablero, relojes, volante, postes, espejos y cofre. En metros, con X a la izquierda del carro, Y arriba y Z adelante; quien
// maneja va a la izquierda. Inventada: no copia la de ningún carro.
import * as THREE from 'three';
import { V3, armador, bulto, costura, extruir, fundirPorMaterial, loft, rango, redondo, soltarGrupo, suave, tubo, type P3 } from './formas';
import type { Jala } from '../pulso';
import { UNIDADES } from '../unidades';
import { Colgante } from './colgante';
import { Guantes } from './guantes';
import { CENTRAL, CENTRO, COLOR_LUZ, LUCES, anguloAguja, colorAguja, cuadroFijo, cuadroVivo, lucesDe, luzEn, mapaDe, pintarCentro, type Escala, type EstiloReloj, type Lectura, type Mapa } from './relojes';
import { carbono, cuero, guante, lienzo, tex } from './texturas';

/** Dónde va cada cosa. */
export const VOLANTE = { x: 0.36, y: 0.879, z: 0.405, r: 0.181, inclina: 0.42 } as const;
export const OJO = V3(0.36, 1.195, -0.02);
const CUADRO = { y: 0.846, z: 0.735, inclina: 0.33, ancho: 0.338, alto: 0.169 } as const;
/** El centro de los relojes, en el carro. */
export const EN_RELOJES = V3(VOLANTE.x, CUADRO.y, CUADRO.z);

/** Color de la carrocería y del hilo de las costuras, según el carácter del motor. */
const TRAJE: Record<EstiloReloj, { pintura: string; hilo: string }> = {
  clasico: { pintura: '#9097a0', hilo: '#d8d8d6' },
  americano: { pintura: '#c00c08', hilo: '#d2342a' },
  aluminio: { pintura: '#6f787f', hilo: '#b9bcc0' },
};

export function materiales(estilo: EstiloReloj) {
  const { pintura, hilo } = TRAJE[estilo];
  const gr = cuero();
  const tela = guante(hilo);
  const cb = carbono();
  cb.repeat.set(9, 9);
  const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, envMapIntensity: 0.32, ...o });
  return {
    piel: std({ color: '#2b2b2e', envMapIntensity: 0.5, roughness: 0.6, bumpMap: gr, bumpScale: 1.1 }),
    pielLisa: std({ color: '#222226', envMapIntensity: 0.5, roughness: 0.46, bumpMap: gr, bumpScale: 0.5 }),
    ante: new THREE.MeshPhysicalMaterial({ color: '#25262a', roughness: 1, sheen: 1, sheenColor: new THREE.Color('#5a606a'), sheenRoughness: 0.55, side: THREE.DoubleSide, envMapIntensity: 0.25 }),
    plastico: std({ color: '#1b1c1f', envMapIntensity: 0.5, roughness: 0.7 }),
    goma: std({ color: '#0a0a0b', roughness: 0.88 }),
    negro: std({ color: '#060607', roughness: 0.12, metalness: 0.2, envMapIntensity: 0.5 }),
    aluminio: std({ color: '#aeb4b8', roughness: 0.3, metalness: 1, envMapIntensity: 0.75 }),
    aluOscuro: std({ color: '#5b6064', roughness: 0.38, metalness: 1, envMapIntensity: 0.6 }),
    carbono: new THREE.MeshPhysicalMaterial({ map: cb, roughness: 0.42, clearcoat: 1, clearcoatRoughness: 0.07, envMapIntensity: 0.42, side: THREE.DoubleSide }),
    hilo: std({ color: hilo, roughness: 0.8 }),
    guante: std({ map: tela.mapa, normalMap: tela.normal, envMapIntensity: 0.45, roughness: 0.8 }),
    placa: std({ color: new THREE.Color(hilo).lerp(new THREE.Color('#33363b'), 0.8), envMapIntensity: 0.4, roughness: 0.6 }),
    tela: std({ color: '#2a2d33', roughness: 0.95 }),
    rojo: std({ color: '#c8261c', roughness: 0.6 }),
    fondo: std({ color: '#050506', roughness: 1, envMapIntensity: 0.05 }),
    marca: std({ color: '#cfd4d8', roughness: 0.7 }),
    pintura: new THREE.MeshPhysicalMaterial({ color: pintura, metalness: 0.25, roughness: 0.42, clearcoat: 0.45, clearcoatRoughness: 0.05, envMapIntensity: 0.55, specularIntensity: 0.4, side: THREE.DoubleSide }),
  };
}
export type Materiales = ReturnType<typeof materiales>;

const suelto = <T extends THREE.Object3D>(o: T): T => {
  o.userData.suelto = true;
  return o;
};
/** Lo que se ve tal cual, sin que la luz lo cambie: pantallas y espejos. */
const pantalla = (t: THREE.Texture, mas: THREE.MeshBasicMaterialParameters = {}) => new THREE.MeshBasicMaterial({ map: t, toneMapped: false, ...mas });

/** Por dónde pasa el aro, achatado abajo, a cada ángulo del volante. */
function aro(a: number): [number, number] {
  const R = VOLANTE.r;
  const [c, s] = [Math.cos(a), Math.sin(a)];
  const PISO = -0.148;
  const r = s * R < PISO ? (PISO / s) * 0.75 + R * 0.25 : R;
  return [c * r, s * r];
}

/** El volante: aro achatado abajo con agarres, tres rayos, botones, levas de cambio y su marca de centro. Devuelve lo que gira y cada leva: la izquierda baja y la derecha sube. */
function volante(M: Materiales): { eje: THREE.Group; gira: THREE.Group; levas: [THREE.Object3D, THREE.Object3D] } {
  const g = new THREE.Group();
  const { pon } = armador(g);
  const R = VOLANTE.r;
  const RAD = Math.PI / 180;
  const parte = (d: number, h: number, m: THREE.Material, extra = 0) => {
    const n = Math.max(6, Math.round((150 * (h - d)) / 360));
    const secs = rango(d * RAD, h * RAD, n).map((a) => {
      const [x, y] = aro(a);
      const [x1, y1] = aro(a + 0.01);
      const l = Math.hypot(x1 - x, y1 - y);
      const [nx, ny] = [(y1 - y) / l, (x - x1) / l];
      const agarra = bulto(Math.abs(a > Math.PI ? a - 2 * Math.PI : a > Math.PI / 2 ? Math.PI - a : a), 0.62, 0.34);
      const w = 0.0158 + 0.0026 * agarra + extra;
      const p = 0.0182 + 0.0022 * agarra + extra;
      return rango(0, 2 * Math.PI, 18).map((b): P3 => {
        const q = Math.cos(b) * w * (1 - 0.1 * agarra * Math.cos(3 * b));
        return [x + nx * q, y + ny * q, Math.sin(b) * p];
      });
    });
    pon(loft(secs, [0.6, (h - d) * RAD * 1.1]), m);
  };
  parte(52, 87.6, M.pielLisa);
  parte(92.4, 128, M.pielLisa);
  parte(87.6, 92.4, M.rojo, 0.0004);
  parte(-28, 52, M.ante, 0.0002);
  parte(128, 208, M.ante, 0.0002);
  parte(208, 332, M.pielLisa);
  // La costura, por dentro del aro y hacia quien maneja.
  pon(costura(rango(0, 2 * Math.PI, 72).map((a) => {
    const [x, y] = aro(a);
    const k = 1 - 0.0125 / Math.hypot(x, y);
    return V3(x * k, y * k, -0.0125);
  })), M.hilo);
  const centro = new THREE.Shape();
  centro.moveTo(-0.058, 0.04);
  centro.quadraticCurveTo(0, 0.056, 0.058, 0.04);
  centro.quadraticCurveTo(0.07, 0.01, 0.05, -0.035);
  centro.quadraticCurveTo(0, -0.062, -0.05, -0.035);
  centro.quadraticCurveTo(-0.07, 0.01, -0.058, 0.04);
  pon(extruir(centro, 0.022, 0.011, 6), M.piel).position.z = -0.006;
  pon(costura(rango(0.18, 0.82, 26).map((t) => {
    const p = centro.getPoint(t);
    return V3(p.x * 0.93, p.y * 0.93, -0.0288);
  }), 0.0075, 0.0009), M.hilo);
  pon(new THREE.CylinderGeometry(0.0125, 0.0125, 0.004, 40).rotateX(Math.PI / 2), M.aluminio).position.z = -0.0295;
  pon(new THREE.TorusGeometry(0.0125, 0.0012, 8, 40), M.aluOscuro).position.z = -0.031;
  const levas = [1, -1].map((s) => {
    const rayo = new THREE.Shape();
    rayo.moveTo(s * 0.05, 0.03);
    rayo.quadraticCurveTo(s * 0.11, 0.026, s * 0.172, 0.036);
    rayo.lineTo(s * 0.174, -0.012);
    rayo.quadraticCurveTo(s * 0.12, -0.03, s * 0.056, -0.03);
    rayo.closePath();
    pon(extruir(rayo, 0.008, 0.004), M.negro).position.z = 0.002;
    const filo = new THREE.Shape();
    filo.moveTo(s * 0.064, -0.027);
    filo.quadraticCurveTo(s * 0.12, -0.027, s * 0.17, -0.0105);
    filo.lineTo(s * 0.17, -0.019);
    filo.quadraticCurveTo(s * 0.12, -0.038, s * 0.062, -0.037);
    filo.closePath();
    pon(extruir(filo, 0.006, 0.002), M.aluminio).position.z = -0.006;
    for (const [bx, by] of [[0.088, 0.013], [0.116, 0.012], [0.144, 0.016], [0.094, -0.012], [0.124, -0.009]] as const) {
      pon(extruir(redondo(0.02, 0.0135, 0.004), 0.004, 0.0015), M.plastico).position.set(s * bx, by, -0.0075);
      pon(new THREE.BoxGeometry(0.0075, 0.0011, 0.0002), M.marca).position.set(s * bx, by, -0.0123);
    }
    const leva = suelto(new THREE.Group());
    g.add(leva);
    const pa = new THREE.Shape();
    pa.moveTo(s * 0.088, 0.02);
    pa.quadraticCurveTo(s * 0.125, 0.05, s * 0.133, 0.088);
    pa.quadraticCurveTo(s * 0.142, 0.098, s * 0.149, 0.084);
    pa.quadraticCurveTo(s * 0.157, 0.045, s * 0.147, 0.006);
    pa.quadraticCurveTo(s * 0.12, 0, s * 0.09, 0.004);
    pa.closePath();
    pon(extruir(pa, 0.003, 0.0016), M.aluOscuro, leva).position.z = 0.027;
    for (const [w, h] of s > 0 ? [[0.013, 0.0026]] : [[0.013, 0.0026], [0.0026, 0.013]]) pon(new THREE.BoxGeometry(w, h, 0.0004), M.marca, leva).position.set(s * 0.141, 0.072, 0.0231);
    return leva;
  }) as unknown as [THREE.Object3D, THREE.Object3D];
  const abajo = new THREE.Shape();
  for (const [i, [x, y]] of ([[-0.034, -0.045], [-0.022, -0.14], [0.022, -0.14], [0.034, -0.045]] as const).entries()) i ? abajo.lineTo(x, y) : abajo.moveTo(x, y);
  abajo.holes.push(new THREE.Path([[-0.017, -0.07], [-0.01, -0.128], [0.01, -0.128], [0.017, -0.07]].map(([x, y]) => new THREE.Vector2(x, y))));
  pon(extruir(abajo, 0.006, 0.0025), M.aluOscuro);
  pon(new THREE.CylinderGeometry(0.036, 0.05, 0.2, 32).rotateX(Math.PI / 2), M.plastico).position.z = 0.13;
  fundirPorMaterial(g);
  for (const l of levas) l.traverse((o) => (o.castShadow = o.receiveShadow = true));
  const eje = suelto(new THREE.Group());
  eje.add(g);
  eje.rotation.x = VOLANTE.inclina;
  eje.position.set(VOLANTE.x, VOLANTE.y, VOLANTE.z);
  return { eje, gira: g, levas };
}

/** El cofre: dos lomos, sus orillas altas y la caída de adelante. Cae lo bastante para que se vea el asfalto desde 7 m: de ahí para acá es donde más corre, y donde más se siente la velocidad. */
export function altoCofre(x: number, z: number): number {
  const t = (z - 1.24) / 1.36;
  const a = Math.abs(x);
  return 0.945 - 0.012 * t - 0.05 * suave(0, 0.42, t) - 0.115 * t * t - 0.9 * Math.max(0, t - 0.86) ** 1.5 - 0.03 * (a / 0.8) ** 2 + 0.03 * bulto(a, 0.3, 0.15) * suave(-0.05, 0.12, t) * (1 - 0.6 * t) + 0.042 * bulto(a, 0.74, 0.16) * suave(0.02, 0.3, t);
}

export class Cabina {
  readonly grupo = new THREE.Group();
  /** Lo que se quita al ocultar la carrocería, y lo que va por fuera del parabrisas. */
  private readonly forro = new THREE.Group();
  private readonly fuera = new THREE.Group();
  private readonly tablero = new THREE.Group();
  private readonly gira: THREE.Group;
  private readonly levas: [THREE.Object3D, THREE.Object3D];
  private readonly guantes: Guantes;
  private readonly colgante: Colgante;
  private readonly agujas: THREE.Object3D[] = [];
  private readonly luces: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>[] = [];
  private readonly vivo = lienzo(1024, 512);
  private readonly tVivo = tex(this.vivo, true, false);
  private readonly central = lienzo(CENTRAL.w, CENTRAL.h);
  private readonly tCentral = tex(this.central, true, false);
  /** Las caras con sus números: solo cambian si se lee en otra unidad. */
  private tFija!: THREE.CanvasTexture;
  private readonly mapa: Mapa;
  private antes = '';
  private toca: [number, number] = [0, 0];

  /** `espejos`: las imágenes de atrás, en orden izquierdo, centro y derecho. */
  constructor(private escala: Escala, readonly M: Materiales, pista: Parameters<typeof mapaDe>[0], espejos: readonly THREE.Texture[]) {
    const { grupo, forro, fuera, tablero } = this;
    grupo.add(forro, fuera, tablero);
    this.mapa = mapaDe(pista);
    this.colgante = new Colgante(M);
    this.armarTablero();
    this.armarForro(espejos[1]!);
    this.armarFuera(espejos[0]!, espejos[2]!);
    const v = volante(M);
    this.gira = v.gira;
    this.levas = v.levas;
    grupo.add(v.eje);
    this.guantes = new Guantes(M, aro, VOLANTE.inclina);
    v.eje.add(this.guantes.grupo);
    for (const g of [forro, fuera, tablero]) fundirPorMaterial(g);
    for (const t of [this.tVivo, this.tCentral]) {
      t.generateMipmaps = false;
      t.minFilter = THREE.LinearFilter;
    }
  }

  // — Los relojes: la cara fija, lo que cambia encima, y las agujas y las luces de verdad —
  private armarTablero(): void {
    const { M, escala: e, tablero: g } = this;
    g.position.set(VOLANTE.x, CUADRO.y, CUADRO.z);
    g.rotation.x = CUADRO.inclina;
    const { pon } = armador(g);
    const marco = redondo(0.376, 0.194, 0.067);
    marco.holes.push(new THREE.Path(redondo(0.332, 0.16, 0.053).getPoints(16).reverse()));
    pon(extruir(marco, 0.03, 0.005, 4), M.plastico).position.z = -0.008;
    const { ancho: W, alto: H } = CUADRO;
    const fija = (this.tFija = tex(cuadroFijo(1024, e), true, false));
    fija.anisotropy = 16;
    const plano = new THREE.PlaneGeometry(W, H).rotateY(Math.PI);
    suelto(pon(plano, pantalla(fija)));
    const encima = suelto(pon(plano.clone(), pantalla(this.tVivo, { transparent: true, depthWrite: false })));
    encima.position.z = -0.0004;
    encima.renderOrder = 1;
    // Sobre el cuadro: la X del dibujo crece hacia la derecha de quien mira, que es la X negativa del carro.
    const en = (x: number, y: number, z: number): P3 => [-(x - 1) * H, (0.5 - y) * H, z];
    const R = CENTRO.radio * H;
    const color = new THREE.MeshBasicMaterial({ color: colorAguja(e.estilo), toneMapped: false });
    for (const cx of [CENTRO.izq, CENTRO.der]) {
      const a = suelto(new THREE.Group());
      a.position.set(...en(cx, CENTRO.y, -0.002));
      g.add(a);
      const punta = new THREE.Shape([[-0.2, -0.026], [0.84, -0.0075], [0.84, 0.0075], [-0.2, 0.026]].map(([x, y]) => new THREE.Vector2(x! * R, y! * R)));
      const m = pon(new THREE.ShapeGeometry(punta).rotateY(Math.PI), color, a);
      m.renderOrder = 2;
      pon(new THREE.CylinderGeometry(R * 0.1, R * 0.115, 0.003, 32).rotateX(Math.PI / 2), M.plastico, a).position.z = -0.001;
      this.agujas.push(a);
    }
    for (let i = 0; i < LUCES; i++) {
      const o = suelto(pon(new THREE.CircleGeometry(0.0165 * H, 20).rotateY(Math.PI), new THREE.MeshBasicMaterial({ color: COLOR_LUZ(i), toneMapped: false }))) as (typeof this.luces)[number];
      o.position.set(...en(...luzEn(i), -0.001));
      this.luces.push(o);
    }
  }

  private armarForro(atras: THREE.Texture): void {
    const { M, forro: g } = this;
    const { pon, caja } = armador(g);
    const cx = VOLANTE.x;
    const xs = rango(0.8, -0.8, 120);
    const hondo = (x: number) => 0.05 * bulto(x, 0, 0.26) - 0.02 * (x / 0.8) ** 2;
    const hueco = (x: number) => hondo(x) + 0.0 - 0.13 * (1 - suave(0.2, 0.216, Math.abs(x - cx)));
    const alto = (x: number) => 0.922 - 0.012 * (x / 0.74) ** 2 - 0.02 * bulto(x, -0.02, 0.2);
    // La parte de arriba, forrada, con su hueco para los relojes.
    const perfil = (x: number): P3[] => {
      const y = alto(x);
      const d = hueco(x);
      return ([[1.3, y - 0.05], [1.18, y - 0.012], [1.02, y], [0.88, y + 0.002], [0.79 - d, y - 0.004], [0.755 - d, y - 0.012], [0.735 - d, y - 0.03], [0.732 - d, y - 0.046]] as const).map(([z, q]) => [x, q, z]);
    };
    pon(loft(xs.map(perfil), [2.2, 6], true), M.piel);
    pon(costura(xs.map((x) => {
      const p = perfil(x)[4]!;
      return V3(x, p[1] + 0.003, p[2] + 0.012);
    })), M.hilo);
    // La moldura de carbono entre dos filos de metal, y la parte baja.
    pon(loft(xs.map((x) => rango(0, 1, 6).map((t): P3 => [x, alto(x) - 0.046 - 0.05 * t, 0.73 - hueco(x) - 0.007 * Math.sin(t * Math.PI)])), [0.6, 14], true), M.carbono);
    pon(loft(xs.map((x): P3[] => {
      const [y, d] = [alto(x), hueco(x)];
      return [[x, y - 0.096, 0.732 - d], [x, y - 0.13, 0.725 - d], [x, y - 0.24, 0.75], [x, y - 0.42, 0.86]];
    }), [2, 6], true), M.piel);
    for (const q of [0.0465, 0.0955]) pon(tubo(xs.map((x) => V3(x, alto(x) - q, 0.73 - hueco(x))), 0.0017, 120, 6), M.aluminio);
    // La visera de los relojes.
    const arco = ([z, k, h, baja]: readonly [number, number, number, number]): P3[] => {
      const e = (v: number, p: number) => Math.sign(v) * Math.abs(v) ** p;
      return rango(0, Math.PI, 36).map((t) => [cx + e(Math.cos(t), 0.62) * k, baja + e(Math.sin(t), 0.62) * h, z]);
    };
    pon(loft(([[1.06, 0.1, 0.005, 0.915], [0.98, 0.16, 0.045, 0.905], [0.88, 0.2, 0.078, 0.885], [0.76, 0.214, 0.118, 0.85], [0.655, 0.219, 0.134, 0.838], [0.645, 0.2175, 0.133, 0.838], [0.64, 0.213, 0.129, 0.838], [0.645, 0.2075, 0.124, 0.838]] as const).map(arco), [5, 2]), M.piel);
    pon(loft(([[0.645, 0.2075, 0.124, 0.838], [0.74, 0.196, 0.108, 0.846]] as const).map(arco)), M.fondo);
    pon(costura(arco([0.672, 0.2195, 0.1335, 0.8385]).slice(2, -2).map((p) => V3(p[0], p[1] + 0.0012, p[2]))), M.hilo);
    // Salidas de aire redondas, con aletas.
    for (const [x, y, r] of [[0.665, 0.841, 0.04], [-0.655, 0.841, 0.04], [-0.29, 0.841, 0.036]] as const) {
      const v = new THREE.Group();
      v.position.set(x, y, 0.722 - hondo(x));
      g.add(v);
      pon(new THREE.TorusGeometry(r, 0.0052, 12, 44), M.aluminio, v);
      pon(new THREE.CircleGeometry(r, 36).rotateY(Math.PI), M.fondo, v).position.z = 0.012;
      for (let i = -2; i <= 2; i++) caja(2 * Math.sqrt(r * r - (i * 0.0135) ** 2) - 0.004, 0.0022, 0.016, 0, i * 0.0135, 0.002, M.negro, v);
      pon(new THREE.CylinderGeometry(0.008, 0.008, 0.012, 24).rotateX(Math.PI / 2), M.aluOscuro, v).position.z = -0.006;
    }
    // El piso con su alfombra, que sube por delante de los pies y a los lados, y los pedales: con la pantalla parada se alcanzan a ver.
    pon(loft(rango(0.78, -0.78, 20).map((x): P3[] => {
      const sube = 0.14 * suave(0.66, 0.78, Math.abs(x));
      return [[x, 0.56, 1.02], [x, 0.36 + sube, 1.06], [x, 0.25 + sube, 1.0], [x, 0.2 + sube, 0.84], [x, 0.19 + sube, 0.4], [x, 0.19 + sube, -0.7]];
    }), [6, 8], true), M.tela);
    for (const s of [1, -1]) pon(loft(rango(1.1, -0.7, 8).map((z): P3[] => [[s * 0.77, 0.52, z], [s * 0.775, 0.3, z]])), M.piel);
    for (const [x, w, h] of [[0.25, 0.055, 0.15], [0.36, 0.085, 0.075]] as const) {
      const pie = new THREE.Group();
      pie.position.set(x, h > 0.1 ? 0.33 : 0.37, 0.9);
      pie.rotation.x = 0.5;
      g.add(pie);
      pon(extruir(redondo(w, h, 0.01), 0.006, 0.002), M.aluOscuro, pie);
      for (let i = 0; i < 4; i++) caja(w * 0.74, 0.007, 0.004, 0, (i - 1.5) * h * 0.22, -0.006, M.goma, pie);
      pon(tubo([V3(x, pie.position.y + 0.02, 0.915), V3(x, 0.5, 0.98)], 0.008, 6, 8), M.fondo);
    }
    // La pantalla del centro, sus botones, la consola y la palanca.
    const pc = new THREE.Group();
    // Como en un carro de quien maneja, mira hacia su asiento: gira unos dos tercios de lo que haría falta para verla de frente.
    pc.position.set(-0.005, 0.972, 0.672);
    pc.rotation.set(0.21, -0.32, 0, 'YXZ');
    g.add(pc);
    pon(extruir(redondo(0.262, 0.152, 0.012), 0.008, 0.003), M.negro, pc);
    const pp = suelto(pon(new THREE.PlaneGeometry(0.25, 0.14).rotateY(Math.PI), pantalla(this.tCentral), pc));
    pp.position.z = -0.0077;
    for (let i = 0; i < 7; i++) pon(extruir(redondo(0.024, 0.017, 0.003), 0.006, 0.0015), M.negro).position.set(-0.095 + i * 0.03, 0.789, 0.668);
    pon(loft(rango(0.7, -0.2, 14).map((z): P3[] => {
      const y = 0.72 - 0.2 * suave(0.7, 0.35, z) + 0.05 * suave(0.1, -0.1, z);
      return [[0.15, y - 0.2, z], [0.146, y - 0.02, z], [0.13, y, z], [0, y + 0.004, z], [-0.13, y, z], [-0.146, y - 0.02, z], [-0.15, y - 0.2, z]];
    }), [2, 5]), M.piel);
    pon(new THREE.CylinderGeometry(0.008, 0.01, 0.09, 20), M.aluminio).position.set(0.01, 0.58, 0.31);
    pon(new THREE.SphereGeometry(0.026, 28, 20).scale(0.85, 1.15, 1), M.pielLisa).position.set(0.01, 0.642, 0.31);
    // Postes, marco del parabrisas y techo.
    for (const s of [1, -1]) {
      const c = new THREE.CatmullRomCurve3(([[0.755, 0.86, 1.2], [0.735, 1.02, 0.98], [0.695, 1.225, 0.68], [0.65, 1.372, 0.4], [0.62, 1.42, 0.12]] as const).map(([x, y, z]) => V3(x * s, y, z)));
      pon(loft(rango(0, 1, 26).map((t) => {
        const p = c.getPoint(t);
        const a = 0.042 - 0.01 * t;
        const e = (v: number) => Math.sign(v) * Math.abs(v) ** 0.7;
        return rango(0, 2 * Math.PI, 18).map((q): P3 => [p.x + s * e(Math.cos(q)) * 0.025, p.y + e(Math.sin(q)) * a * 0.55, p.z + e(Math.sin(q)) * a * 0.5]);
      }), [0.6, 3]), M.ante);
    }
    pon(loft(rango(0.7, -0.7, 20).map((x): P3[] => {
      const b = 0.02 * (x / 0.7) ** 2;
      return [[x, 1.395 - b, 0.42], [x, 1.387 - b, 0.4], [x, 1.39 - b, 0.3], [x, 1.41 - b, -0.3], [x, 1.395, -1]];
    }), [4, 4], true), M.ante);
    // Retrovisor.
    const rv = new THREE.Group();
    // Un espejo apunta a la mitad entre los ojos de quien maneja y lo que refleja: el vidrio de atrás.
    rv.position.set(0.03, 1.312, 0.475);
    rv.rotation.set(-0.1, -0.3, 0, 'YXZ');
    rv.scale.setScalar(0.9);
    g.add(rv);
    pon(extruir(redondo(0.236, 0.066, 0.024), 0.018, 0.008, 5), M.plastico, rv);
    const luna = new THREE.ShapeGeometry(redondo(0.232, 0.062, 0.022), 16).rotateY(Math.PI);
    const [P, U] = [luna.getAttribute('position'), luna.getAttribute('uv')];
    for (let i = 0; i < P.count; i++) U.setXY(i, 0.5 + P.getX(i) / 0.232, 0.5 + P.getY(i) / 0.062);
    suelto(pon(luna, new THREE.MeshBasicMaterial({ map: atras }), rv)).position.z = -0.0173;
    pon(new THREE.CylinderGeometry(0.009, 0.013, 0.09, 20).rotateX(0.7), M.plastico, rv).position.set(0, 0.055, 0.035);
    // Del pie del espejo, a la derecha de quien maneja: no tapa la pista de enfrente.
    this.colgante.grupo.position.set(-0.012, 1.289, 0.487);
    g.add(suelto(this.colgante.grupo));
    // Las puertas.
    for (const s of [1, -1]) {
      const orilla = (z: number) => 0.9 + 0.008 * Math.sin(z * 2);
      pon(loft(rango(1.16, -0.7, 20).map((z): P3[] => {
        const y = orilla(z);
        return [[s * 0.86, y - 0.012, z], [s * 0.815, y + 0.006, z], [s * 0.775, y + 0.003, z], [s * 0.755, y - 0.018, z], [s * 0.752, y - 0.06, z], [s * 0.772, y - 0.12, z], [s * 0.77, y - 0.4, z]];
      }), [2, 5]), M.piel);
      pon(costura(rango(1.1, -0.2, 16).map((z) => V3(s * 0.764, orilla(z) - 0.004, z))), M.hilo);
    }
  }

  // — Lo que se ve por el parabrisas: cofre con salidas de aire, limpiaparabrisas y los espejos de las puertas —
  private armarFuera(izq: THREE.Texture, der: THREE.Texture): void {
    const { M, fuera: g } = this;
    const { pon } = armador(g);
    const y = altoCofre;
    pon(loft(rango(1.24, 2.6, 56).map((z) => rango(-0.83, 0.83, 72).map((x): P3 => [x * (1 - 0.1 * suave(1.9, 2.6, z)), y(x, z), z])), [1, 1], true), M.pintura);
    for (const s of [1, -1]) {
      const en = (d: number, z: number) => s * (0.3 + 0.02 * (z - 1.7)) + d;
      pon(loft(rango(1.68, 2.08, 20).map((z) => rango(-0.052, 0.052, 6).map((d): P3 => [en(d, z), y(en(d, z), z) + 0.0016, z]))), M.fondo);
      for (const z of rango(1.72, 2.04, 9)) pon(loft([0, 1].map((k) => rango(-0.05, 0.05, 6).map((d): P3 => [en(d, z), y(en(d, z), z) + 0.002 + k * 0.008, z + k * 0.024]))), M.pintura);
      pon(tubo(rango(1.25, 2.52, 20).map((z) => V3(s * 0.62 * (1 - 0.05 * suave(1.9, 2.6, z)), y(0.62, z) + 0.0004, z)), 0.0028, 40, 6), M.fondo);
    }
    // La rejilla al pie del parabrisas: nace metida debajo del tablero y termina debajo del cofre, de lado a lado, para que por ahí nunca se vea el piso.
    pon(loft(rango(0.87, -0.87, 40).map((x): P3[] => {
      const [b, c] = [0.03 * (x / 0.8) ** 2, y(Math.min(0.83, Math.abs(x)), 1.27)];
      return [[x, 0.7, 1.05], [x, 0.885 - b, 1.07], [x, 0.9 - b, 1.13], [x, 0.9 - b, 1.2], [x, c - 0.012, 1.245], [x, c - 0.006, 1.3], [x, 0.7, 1.32]];
    }), [1, 1], true), M.goma);
    for (const z of [1.145, 1.165, 1.185]) pon(tubo(rango(0.72, -0.72, 30).map((x) => V3(x, 0.902 - 0.03 * (x / 0.8) ** 2, z)), 0.0035, 40, 5), M.fondo);
    for (const [a, b] of [[0.62, 0.02], [-0.05, -0.62]] as const) {
      pon(tubo([V3(a, 0.925, 1.21), V3((a + b) / 2, 0.955, 1.185), V3(b, 0.96, 1.175)], 0.0052, 30, 8), M.goma);
      pon(tubo([V3(a - 0.02, 0.935, 1.24), V3((a + b) / 2 - 0.02, 0.968, 1.2)], 0.006, 16, 8), M.plastico);
    }
    for (const [s, t] of [[1, izq], [-1, der]] as const) {
      const e = new THREE.Group();
      e.position.set(s * 0.965, 0.985, 0.8);
      e.rotation.y = s > 0 ? 0.42 : -0.62;
      g.add(e);
      const f = new THREE.SphereGeometry(1, 36, 24, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2);
      const P = f.getAttribute('position');
      const q = (v: number) => Math.sign(v) * Math.abs(v) ** 0.72;
      for (let j = 0; j < P.count; j++) P.setXYZ(j, q(P.getX(j)) * 0.105, q(P.getY(j)) * 0.066, P.getZ(j) * 0.085);
      f.computeVertexNormals();
      pon(f, M.pintura, e);
      pon(extruir(redondo(0.204, 0.126, 0.045), 0.004, 0.003), M.plastico, e);
      const luna = new THREE.PlaneGeometry(0.184, 0.106).rotateY(Math.PI);
      const U = luna.getAttribute('uv');
      for (let j = 0; j < U.count; j++) U.setX(j, 1 - U.getX(j));
      suelto(pon(luna, new THREE.MeshBasicMaterial({ map: t }), e)).position.z = -0.0055;
      pon(loft(([[0.8, 0.905, 0.86], [0.88, 0.955, 0.83], [0.93, 0.965, 0.82]] as const).map(([x, y0, z]) => rango(0, 6.2832, 14).map((k): P3 => [s * x, y0 + Math.sin(k) * 0.016, z + Math.cos(k) * 0.036]))), M.plastico);
    }
  }

  // — En marcha —
  /** Qué se ve: con carrocería, sin ella (quedan volante y relojes) o nada; `afuera`: desde el cofre, sin el interior. */
  ver(modo: 'completa' | 'desnuda' | 'motor', afuera = false): void {
    this.grupo.visible = modo !== 'motor';
    this.forro.visible = modo === 'completa' && !afuera;
    this.fuera.visible = modo === 'completa';
    this.tablero.visible = !afuera;
    this.gira.parent!.visible = !afuera;
  }

  /** Quien maneja jala una leva, y vuelve sola. */
  cambio(sube: boolean): void {
    this.toca[sube ? 1 : 0] = 1;
    this.guantes.jalar(sube ? 1 : 0);
  }

  /** Lo que va girado el volante, y si una mano está jalando una leva. */
  get giro(): number {
    return -this.gira.rotation.z;
  }
  get jala(): boolean {
    return this.toca[0] > 0 || this.toca[1] > 0;
  }

  /** `giro`: lo que va girado el volante, en radianes, positivo a la izquierda. */
  cuadro(dtS: number, giro: number, d: Lectura, jala: Omit<Jala, 'giro'> & { cuesta: number; giraRadS: number; cuelga: boolean }): void {
    // Quien maneja mira hacia Z: girar a la izquierda es a favor de su Z negativa.
    this.gira.rotation.z = -giro;
    this.guantes.cuadro(dtS, giro, jala);
    this.colgante.grupo.visible = jala.cuelga;
    if (jala.cuelga) this.colgante.cuadro(dtS, { ...jala, carga: 1 + jala.brincoG }, jala.cuanto);
    this.levas.forEach((l, i) => {
      this.toca[i] = Math.max(0, this.toca[i]! - dtS * 6);
      l.rotation.y = (i ? 1 : -1) * -0.1 * Math.sin(this.toca[i]! * Math.PI);
    });
    const e = this.escala;
    this.agujas[0]!.rotation.z = anguloAguja(d.rpm / 1000, e.rpmMax);
    this.agujas[1]!.rotation.z = anguloAguja(d.kmh, e.kmhMax);
    const n = lucesDe(e, d.rpm);
    this.luces.forEach((l, i) => (l.visible = i < n));
  }

  /** Los mismos relojes, leídos en otra unidad. */
  conEscala(e: Escala): void {
    this.escala = e;
    this.antes = '';
    (this.tFija.image as HTMLCanvasElement).getContext('2d')!.drawImage(cuadroFijo(1024, e), 0, 0);
    this.tFija.needsUpdate = true;
  }

  /** Lo escrito, que no hace falta cambiar en cada cuadro: mandarlo a la tarjeta cuesta. */
  escribir(d: Lectura): void {
    const dice = [d.marcha, Math.round(d.kmh * UNIDADES[this.escala.unidad].porKmh), d.rpm > this.escala.potenciaRpm, d.bar.toFixed(1), Math.round(d.agarre / 2), Math.round(d.aceiteC), Math.round(d.aguaC)].join();
    if (dice !== this.antes) {
      this.antes = dice;
      cuadroVivo(this.vivo.getContext('2d')!, 512, this.escala, d);
      this.tVivo.needsUpdate = true;
    }
  }

  /** La pantalla del centro: por dónde va y cuánto jala. */
  ubicar(aqui: { x: number; z: number; ladoG: number; ejeG: number }): void {
    if (!this.forro.visible) return;
    pintarCentro(this.central.getContext('2d')!, this.mapa, aqui);
    this.tCentral.needsUpdate = true;
  }

  soltar(): void {
    for (const o of [this.tVivo, this.tCentral]) o.dispose();
    this.grupo.traverse((o) => {
      const t = ((o as THREE.Mesh).material as THREE.MeshBasicMaterial | undefined)?.map;
      // Los espejos son de quien los dibuja.
      if (t instanceof THREE.CanvasTexture) t.dispose();
    });
    soltarGrupo(this.grupo);
  }
}
