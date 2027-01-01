// Taller de motores (F21) · el motor en 3D: pistones, bielas, cigüeñal, levas, válvulas, turbos y escape, hechos con las medidas elegidas. Giran a la
// velocidad de verdad, con los mismos grados que se oyen; cuando dan más de un cuarto de vuelta por cuadro dejan estela (motion blur), como los vería el ojo. 1 unidad = 100 mm.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CADENA } from './a-sonido';
import { ACERO, ALUMINIO, HIERRO, TUBO, LuzDeTaller } from './escena-luz';
import { deCarter, dosCiguenales, esDosTiempos, esGiratoria, esOpuesto, esRotativo, esTriangulo, llevaCompresor, llevaTurbo, type ConfigMotor } from './modelo';
import { geoAbraza, geoRotorLobulado, parRotores } from './compresor-forma';
import { cilindradaCm3, puertoGrados } from './calculo';
import { bancoX, cicloGrados, cojeraDe, encendidos, filaTriangulo, giraHacia, llenaCiclo, pistones, type CilindroEncendido, type Eje, type Piston } from './encendido';
import { CalorEscape, type EntradaCalor } from './calor';
import type { Humo } from './emisiones';
import { Numeros } from './numeros';
import { HumoEscape, Llama, MetalCaliente } from './escape-vivo';
import { engordar, geoBrida, geoColector, geoTubo, haz, juntar, panza, radioHaz, tramo } from './escape-forma';
import { Camaras, carcasa, geoCarcasa, geoCorona, geoExcentrica, geoPinon, geoPlaca, geoRotor, geoSello, medidasRotor, poseRotor, type MedidasRotor } from './escena-rotor';
import { TrenEnEscena, engrane, type CuadroTren } from './escena-tren';
import { ElectricoEnEscena, medidasElectrico } from './escena-electrico';
import { GiratoriaEnEscena, type SitioGiratoria } from './escena-giratoria';
import { ValvulasEnEscena } from './escena-valvulas';
import type { Meneo } from './vibracion';

const RAD = Math.PI / 180;
const MM = 0.01;
/** Copias de cada pieza en la estela. */
const ESTELA = 7;

/** Un pistón (o un rotor) con su biela. `grupo` está en el centro de su cigüeñal y mira hacia donde apunta el cilindro. */
interface Embolo {
  grupo: THREE.Group;
  piston: THREE.Object3D;
  biela: THREE.Object3D | null;
  enciende: number;
  /** Hacia dónde gira su cigüeñal: 1, como el motor. */
  s: 1 | -1;
}

/** Algo que da vueltas con el motor: un cigüeñal o uno de los engranes que unen a dos. `s`: hacia dónde. */
interface Giro {
  g: THREE.Group;
  s: 1 | -1;
}

interface Parte {
  e: CilindroEncendido;
  grupo: THREE.Group;
  /** Uno, o los dos de un cilindro de pistones opuestos. */
  embolos: Embolo[];
  fuego: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  valvulas: [THREE.Object3D, THREE.Object3D] | null;
  /** Los sellos y las tres cámaras de un rotor. */
  rotor?: { sellos: THREE.Object3D[]; camaras: Camaras };
}

/** Una cola de escape: cuelga de gomas y se mece por su cuenta, con su metal, su silenciador y su llama. */
interface Cola {
  g: THREE.Group;
  tubo: MetalCaliente;
  lata: MetalCaliente | null;
  llama: Llama;
  /** Lo que se mece arriba y abajo, y a los lados. */
  y: Resorte;
  x: Resorte;
}

/** Una pieza colgada: sigue de lejos lo que le hacen y se queda vibrando a su propio compás. */
class Resorte {
  v = 0;
  d = 0;
  constructor(private readonly hz: number, private readonly freno: number) {}
  paso(dt: number, empuja: number): number {
    const w = 2 * Math.PI * this.hz;
    for (let q = Math.max(1, Math.ceil(dt / 0.004)), h = dt / q; q > 0; q--) {
      this.v += (w * w * (empuja - this.d) - 2 * this.freno * w * this.v) * h;
      this.d += this.v * h;
    }
    return this.d;
  }
}

/** Lo que mide el motor que se está armando. */
interface Medidas {
  d: number;
  r: number;
  /** Con dos cigüeñales, lo que hay del centro a cada uno. */
  h: number;
  arriba: number;
  largo: number;
  /** Sin cola de escape: una estrella o un triángulo. */
  suelto: boolean;
  /** Si el motor entero da vueltas. */
  giratoria: SitioGiratoria | null;
  /** Su lugar a lo largo del cigüeñal. */
  z: (e: CilindroEncendido) => number;
}

/** Por dónde va el escape de un lado: el haz de tubos, el colector y, si lleva, sus turbos. */
interface RutaEscape {
  /** Boca del colector. Los tubos llegan de +Z y sale hacia −Z. */
  boca: THREE.Vector3;
  tubos: { x: number; y: number }[];
  /** Radio de los tubos de cada cilindro y de la salida del colector. */
  r: number;
  sale: number;
  cono: number;
  rt: number;
  /** Centro de la turbina de cada turbo de este lado. */
  turbinas: THREE.Vector3[];
  /** Donde empieza la cola. */
  cola: THREE.Vector3;
}

interface Trozo {
  o: THREE.Object3D;
  v: THREE.Vector3;
  w: THREE.Vector3;
  /** Lo que su centro queda sobre el piso, ya caído. */
  alto?: number;
}

export interface CuadroEscena {
  rpm: number;
  /** Los grados del cigüeñal, los mismos del sonido. */
  grados: number;
  temblor: number;
  meneo: Meneo;
  /** «Menos movimiento» del sistema: estela pareja, sin destellos. */
  calma: boolean;
  gas: number;
  chispa: boolean;
  /** ¿Descansa la mitad de los cilindros? */
  descanso: boolean;
  /** Presión del turbo, en bar, y cuánto agarra el embrague del compresor, de 0 a 1. */
  turbo: number;
  compresor: number;
  roto: boolean;
  calor: EntradaCalor;
  humo: Humo;
  /** Óxido nitroso saliendo encendido, de 0 a 1. */
  fuego: number;
  /** Fuerza del motor eléctrico, de −1 (recarga) a 1 (empuja), y lo que queda en la batería, de 0 a 1. */
  electrico: number;
  bateria: number;
  tren: Pick<CuadroTren, 'rpmEntra' | 'rpmSale' | 'marcha' | 'roto' | 'latigo'>;
}

export interface Prestamo {
  readonly renderer: THREE.WebGLRenderer;
  /** El motor con sus tubos, sobre sus soportes: 1 unidad son 100 mm. */
  readonly motor: THREE.Group;
  /** Quien lo usa dice si se ve: si no, solo sigue corriendo el calor. */
  seVe: boolean;
  /** Lo que ocupa el motor, sin las colas del escape. */
  caja(): THREE.Box3;
}

/** Cuánto baja el pistón desde arriba, en las mismas unidades que `r` y `l`, con el muñón a `a` radianes del eje del cilindro. */
export function bajaPiston(a: number, r: number, l: number): number {
  return r + l - (r * Math.cos(a) + Math.sqrt(l * l - (r * Math.sin(a)) ** 2));
}

export { abreValvula } from './escena-valvulas';

/** Una bola de bordes suaves para el humo. */
function bolaDeHumo(): THREE.DataTexture {
  const n = 32;
  const d = new Uint8Array(n * n * 4).fill(255);
  for (let i = 0; i < n * n; i++) {
    const r = Math.hypot((i % n) - n / 2 + 0.5, Math.floor(i / n) - n / 2 + 0.5) / (n / 2);
    d[i * 4 + 3] = 255 * Math.max(0, 1 - r) ** 0.8;
  }
  const t = new THREE.DataTexture(d, n, n);
  t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

/** Todo lo de adentro en una sola malla, sin el grupo: así se repite barato. `solo`: cuáles. */
function fundir(de: THREE.Object3D, solo: (m: THREE.Mesh) => boolean = () => true): THREE.BufferGeometry {
  de.updateMatrixWorld(true);
  const quita = de.matrixWorld.clone().invert();
  const l: THREE.BufferGeometry[] = [];
  de.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && solo(m)) l.push(m.geometry.clone().applyMatrix4(m.matrixWorld.clone().premultiply(quita)));
  });
  // Unas traen los vértices numerados y otras no: para juntarlas, todas igual.
  if (l.some((g) => !g.index)) for (const g of l) if (!g.index) g.setIndex(Array.from({ length: g.attributes.position!.count }, (_, i) => i));
  const junta = mergeGeometries(l);
  for (const g of l) g.dispose();
  return junta;
}

const BLANCO = new THREE.Color(1, 1, 1);

/** Junta las mallas de un grupo que llevan el mismo material. No se mueven entre sí, así que se ven igual y se dibujan de un golpe. */
function compactar(g: THREE.Group): void {
  const son: THREE.Mesh[] = [];
  g.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) son.push(o as THREE.Mesh);
  });
  const juntas = [...new Set(son.map((m) => m.material as THREE.Material))].flatMap((material) =>
    [true, false].flatMap((sombra) => {
      const mias = (m: THREE.Mesh) => m.material === material && m.castShadow === sombra;
      if (!son.some(mias)) return [];
      const o = new THREE.Mesh(fundir(g, mias), material);
      o.castShadow = sombra;
      return [o];
    }),
  );
  for (const m of son) m.geometry.dispose();
  g.clear();
  g.add(...juntas);
}

/** Los que tienen un solo lado de escape lo llevan a la derecha. En una H los lados son arriba (1) y abajo (−1). */
const unSoloLado = (c: ConfigMotor) => c.disposicion === 'linea' || esOpuesto(c) || esRotativo(c);
const enH = (c: ConfigMotor) => c.disposicion === 'h';
const ladoDe = (c: ConfigMotor, e: Pick<CilindroEncendido, 'bancada'>): 1 | -1 => (enH(c) ? (e.bancada ? -1 : 1) : unSoloLado(c) || e.bancada ? 1 : -1);
const conValle = (c: ConfigMotor) => c.disposicion === 'v' || c.disposicion === 'w' || c.disposicion === 'x';
const dosBancadas = (c: ConfigMotor) => conValle(c) || c.disposicion === 'boxer' || enH(c);
/** Los que no llevan cola: cada tubo sopla por su lado. */
const sinCola = (c: ConfigMotor) => c.disposicion === 'radial' || esTriangulo(c);
/** Con dos lados, los turbos se turnan. El primero de una H va arriba: abajo quedaría colgando. */
const ladoTurbo = (c: ConfigMotor, k: number): 1 | -1 => (k % 2 === 0 === enH(c) ? 1 : -1);
/** Hacia qué costado de su cilindro sale el escape, para que el tubo no pase por encima del motor. */
function fueraDe(c: ConfigMotor, e: CilindroEncendido): 1 | -1 {
  // Dando vueltas, por detrás: el viento se lleva el gas.
  if (esGiratoria(c)) return -1;
  if (enH(c)) return e.inclinacion > 0 === (e.eje === 1) ? 1 : -1;
  if (esTriangulo(c)) return -1;
  // En una X, los dos bancos de cada costado echan el gas al valle que queda entre ellos.
  if (c.disposicion === 'x') return e.bancada === 1 === Math.cos(e.inclinacion * RAD) > 0 ? 1 : -1;
  return e.bancada === 0 && c.disposicion !== 'linea' && c.disposicion !== 'radial' && !esOpuesto(c) ? -1 : 1;
}

/** Hacia dónde queda, visto desde el centro, la fila de un cilindro de un triángulo: arriba, a la derecha abajo y a la izquierda abajo. */
const afueraTri = (e: Pick<CilindroEncendido, 'eje'>) => new THREE.Vector3(Math.sin(e.eje * 120 * RAD), Math.cos(e.eje * 120 * RAD), 0);

export class EscenaMotor {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly escena = new THREE.Scene();
  private readonly camara = new THREE.PerspectiveCamera(36, 1, 0.1, 200);
  private readonly orbita: OrbitControls;
  private readonly luz: LuzDeTaller;
  /** Lo que se sacude: gira alrededor del cigüeñal sobre sus soportes de goma. */
  private readonly soporte = new THREE.Group();
  private readonly patas = new THREE.Group();
  private motor = new THREE.Group();
  private readonly tren = new TrenEnEscena();
  private readonly electrico = new ElectricoEnEscena();
  private readonly giratoria = new GiratoriaEnEscena();
  /** Si el que gira es el motor: lo lejos que llegan sus cilindros. 0: el motor está quieto y gira el cigüeñal, como en todos los demás. */
  private alcance = 0;
  private conTren = false;
  private sitioLlama = false;
  private estelas: { piston: THREE.InstancedMesh; biela: THREE.InstancedMesh | null; giros: THREE.InstancedMesh[] } | null = null;
  private moviles: THREE.MeshStandardMaterial[] = [];
  /** El primero es el cigüeñal; si hay dos, el de arriba. */
  private giros: Giro[] = [];
  /** Hacia dónde giran los cigüeñales. En una H, al revés que la salida: entre ellos y la salida hay un solo engrane. */
  private sentido: 1 | -1 = 1;
  private partes: Parte[] = [];
  private embolos: Embolo[] = [];
  private readonly valvulas = new ValvulasEnEscena();
  private turbinas: THREE.Object3D[] = [];
  private rotores: THREE.Object3D[] = [];
  private poleas: THREE.Object3D[] = [];
  private colas: Cola[] = [];
  private metalTubos: MetalCaliente[] = [];
  /** Los colectores, con el cilindro y la cola entre los que van. */
  private colectores: { m: MetalCaliente; tubo: number; lado: number }[] = [];
  /** Caracoles de turbo y tubos de cruce: a la temperatura de un punto del escape. */
  private calientes: { m: MetalCaliente; lado: number; donde: number; turbo: boolean }[] = [];
  private turbos: { g: THREE.Group; r: Resorte }[] = [];
  private gomas: { o: THREE.Mesh; x: number; alto: number }[] = [];
  private readonly humoEscape = new HumoEscape();
  readonly calor = new CalorEscape();
  private readonly numeros = new Numeros();
  private conNumeros = false;
  private descanso = false;
  private bocas: { p: THREE.Vector3; v: THREE.Vector3 }[] = [];
  private radioBoca = 0.3;
  private tocaLado = 0;
  /** Lo del motor anterior: se tira cuando el nuevo ya está listo, para no volver a compilar lo mismo. */
  private viejos: { dispose(): void }[] = [];
  private cuadroN = 0;
  private lentos = 0;
  private bloque: THREE.Material[] = [];
  private trozos: Trozo[] | null = null;
  /** El pistón y la biela de este motor, de donde salen todos. */
  private molde: { piston: THREE.Group; biela: THREE.Group } | null = null;
  private humo: THREE.Points;
  private humoEdad = 9;
  private grados = 0;
  /** Grados del dibujo sin el salto de la estela. */
  private lenta = 0;
  private c: ConfigMotor | null = null;
  private radio = 0;
  private biela = 1;
  private rpm = 0;
  private tam = 0;
  /** La parte de la vista que los botones no tapan. */
  private libre = 1;
  private cerrado = false;
  /** Cámara lenta: el dibujo gira como mucho a algo más de una vuelta por segundo. */
  lento = false;
  /** Por cuánto se está frenando el dibujo ahora mismo (1 = velocidad real). */
  factor = 1;

  constructor(lienzo: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas: lienzo, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.luz = new LuzDeTaller(this.renderer, this.escena);
    const piso = new THREE.Mesh(new THREE.CircleGeometry(60, 48), new THREE.ShadowMaterial({ opacity: 0.18 }));
    piso.rotation.x = -Math.PI / 2;
    piso.name = 'piso';
    piso.receiveShadow = true;
    this.soporte.add(this.motor, this.numeros.grupo);
    this.escena.add(piso, this.patas, this.soporte, this.humoEscape.puntos);
    // Las sombras van un cuadro sí y uno no: cuestan casi como dibujar el motor otra vez.
    this.renderer.shadowMap.autoUpdate = false;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(120 * 3), 3));
    this.humo = new THREE.Points(g, new THREE.PointsMaterial({ color: 0x5a626b, map: bolaDeHumo(), size: 1.6, transparent: true, opacity: 0, depthWrite: false }));
    this.humo.frustumCulled = false;
    this.escena.add(this.humo);
    this.orbita = new OrbitControls(this.camara, lienzo);
    this.orbita.enableDamping = true;
    this.orbita.enablePan = false;
    this.orbita.maxPolarAngle = Math.PI * 0.52;
  }

  private mat(token: string, extra: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial {
    const color = getComputedStyle(document.documentElement).getPropertyValue(token).trim() || 'gray';
    // Lo transparente de dos caras se dibuja en una sola pasada: en dos, el navegador rehace el material dos veces por cuadro.
    const m = new THREE.MeshStandardMaterial({ color, roughness: 0.42, metalness: 0, forceSinglePass: true, ...extra });
    // El color de un metal es lo que refleja: el acero pulido devuelve más de la mitad de la luz.
    if (m.metalness > 0.8) m.color.lerp(BLANCO, 0.3);
    return m;
  }

  /** `barra`: lo que tapan arriba los botones, en puntos. El motor se centra en lo que queda libre. */
  medir(ancho: number, alto: number, barra = 0): void {
    if (ancho < 2 || alto < 2 || this.prestada) return;
    this.libre = 1 - Math.min(0.4, barra / alto);
    this.humoEscape.medir(alto * this.renderer.getPixelRatio() * 0.5);
    this.renderer.setSize(ancho, alto, false);
    this.camara.setViewOffset(1, 1, 0, (this.libre - 1) / 2, 1, 1);
    this.camara.aspect = ancho / alto;
    this.camara.updateProjectionMatrix();
    if (this.tam) this.encuadrar(false);
  }

  verCerrado(si: boolean): void {
    this.cerrado = si;
    for (const m of this.bloque) {
      m.opacity = si ? 1 : 0.16;
      m.depthWrite = si;
    }
  }

  /** Los números de los cilindros, sobre el motor. */
  verNumeros(si: boolean): void {
    this.conNumeros = si;
  }

  private duerme(e: CilindroEncendido): boolean {
    return e.duerme === 'siempre' || (e.duerme === 'a-ratos' && this.descanso);
  }

  /** Lo que deja ver adentro: se pinta después de lo de adentro. */
  private vidrio(g: THREE.BufferGeometry, m: THREE.Material): THREE.Mesh {
    const o = new THREE.Mesh(g, m);
    o.renderOrder = 3;
    return o;
  }

  private malla(g: THREE.BufferGeometry, m: THREE.Material, sombra = true): THREE.Mesh {
    const o = new THREE.Mesh(g, m);
    o.castShadow = sombra;
    return o;
  }

  /** `nuevo`: es otro motor, con el escape frío y sin colores del calor. */
  construir(c: ConfigMotor, nuevo = false): void {
    // Prestado, se arma en su banco y se devuelve a donde estaba: aquí se mide contra el piso.
    const casa = this.prestada && this.soporte.parent;
    if (casa) this.escena.add(this.soporte);
    const antes = this.c;
    this.c = c;
    for (const g of [this.motor, this.patas]) {
      g.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.geometry) this.viejos.push(m.geometry);
        if (o instanceof THREE.InstancedMesh) this.viejos.push(o);
        if (m.material) this.viejos.push(...(Array.isArray(m.material) ? m.material : [m.material]));
      });
      g.clear();
    }
    this.tren.grupo.position.set(0, 0, 0);
    this.motor.position.set(0, 0, 0);
    this.motor.rotation.z = this.numeros.grupo.rotation.z = 0;
    this.soporte.position.set(0, 0, 0);
    this.soporte.rotation.set(0, 0, 0);
    this.soporte.updateMatrixWorld(true);
    this.trozos = null;
    this.molde = null;
    this.humoEdad = 9;
    this.valvulas.empezar(c);
    this.giratoria.vaciar();
    this.turbinas = [];
    this.rotores = [];
    this.poleas = [];
    this.colas = [];
    this.metalTubos = [];
    this.colectores = [];
    this.turbos = [];
    this.gomas = [];
    this.calientes = [];
    this.bloque = [];
    const es = encendidos(c);
    const rotor = esRotativo(c) ? medidasRotor(c.diametroMm * MM, c.carreraMm * MM) : null;
    // En un rotativo, `d` solo da la talla de lo que va alrededor: ejes, patas y tubos.
    const d = rotor ? rotor.R * 0.85 : c.diametroMm * MM;
    const r = rotor ? rotor.e : (c.carreraMm * MM) / 2;
    const l = r * 2 * 1.65;
    const esRadial = c.disposicion === 'radial';
    const tri = esTriangulo(c);
    const suelto = sinCola(c);
    const entera = esGiratoria(c);
    const esW = c.disposicion === 'w';
    const esX = c.disposicion === 'x';
    const dosT = esDosTiempos(c);
    const opuesto = esOpuesto(c);
    const altoP = Math.max(d * 0.5, 0.25);
    const radioPin = Math.max(0.12, d * 0.2);
    // En estrella los cilindros no caben tan cerca del eje: se alejan hasta que no se pisan. En W, para que las dos filas quepan una al lado de la otra; en X, según lo que se abren los bancos.
    const abreX = Math.max(40, Math.min(c.anguloV, 180 - c.anguloV)) * RAD;
    const aleja = esX ? Math.max(0, r + altoP * 0.6 + (d * 0.56) / Math.tan(abreX / 2) - l) : esRadial ? Math.max(0, d * 0.62 / Math.sin(Math.PI / (c.cilindros > 9 ? c.cilindros / 2 : c.cilindros)) - l) : esW ? d * 0.5 : 0;
    const L = l + aleja;
    const arriba = rotor ? rotor.R + rotor.e + rotor.pared : r + L;
    const paso = rotor ? rotor.b + rotor.placa : d * (esW ? 0.84 : 1.18);
    const puestos = Math.max(...es.map((e) => e.puesto)) + 1;
    const largo = puestos * paso;
    const enPuesto = (p: number) => (p - (puestos - 1) / 2) * paso;
    /** Las bielas que comparten muñón van una al lado de la otra: dos en una V, cuatro en una X. */
    const z = (e: Piston) => enPuesto(e.puesto) + (esX ? (bancoX(c.cilindros, e.numero) - 1.5) * 0.13 * d : tri ? (filaTriangulo(c.cilindros, e.numero) - 1) * 0.13 * d : enH(c) ? Math.sign(e.inclinacion) * 0.11 * d : dosBancadas(c) ? (e.bancada ? 0.11 : -0.11) * d : 0);
    // — Dónde queda cada cigüeñal —
    const doble = dosCiguenales(c);
    const h = opuesto ? r + L + altoP * 0.5 + d * 0.06 : enH(c) ? Math.max(d * 0.74, (r + radioPin) * 1.12) : 0;
    /** Con tres, las esquinas de un triángulo: arriba a la izquierda, arriba a la derecha y abajo. */
    const enEje = (eje: Eje) => (tri ? new THREE.Vector2([-h, h, 0][eje], (eje === 2 ? -2 : 1) * (h / Math.sqrt(3))) : new THREE.Vector2(0, doble ? (eje ? -h : h) : 0));
    /** Lo que baja el cigüeñal de más abajo. */
    const baja = tri ? (2 * h) / Math.sqrt(3) : h;
    // Si gira la estrella, visto desde ella el cigüeñal va al revés: así, desde fuera, queda quieto.
    this.sentido = enH(c) || entera ? -1 : 1;
    const acero = this.mat('--riel', ACERO);
    const oscuro = this.mat('--piece-wheel', HIERRO);
    const claro = this.mat('--piece-wing', ALUMINIO);
    const naranja = this.mat('--piece-motor');
    const viva = this.mat('--accent');
    const munon = this.mat('--riel', ACERO);
    const brazos = this.mat('--piece-wheel', HIERRO);
    this.moviles = entera ? [claro, naranja] : [claro, naranja, munon, brazos];
    // Siempre «transparentes», aunque se vean macizas: pasar de una cosa a la otra al subir de vueltas obligaba a compilar y el dibujo se trababa.
    for (const m of this.moviles) m.transparent = true;
    const tapa = this.mat('--piece-motor', { transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide });
    const camisa = this.mat('--piece-structure', { transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide });
    this.bloque.push(tapa, camisa);
    /** Lo del cárter, que siendo redondo no deja estela aunque gire. */
    const tapaCarter = entera ? this.mat('--piece-motor', { transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide }) : tapa;
    if (entera) this.bloque.push(tapaCarter);
    const aceroEje = entera ? this.mat('--riel', ACERO) : acero;
    // — Cigüeñal —
    const gira = (eje: Eje) => (this.sentido * giraHacia(c, eje)) as 1 | -1;
    const giros: Giro[] = (tri ? ([0, 1, 2] as const) : doble ? ([0, 1] as const) : ([0] as const)).map((eje) => {
      const g = new THREE.Group();
      g.position.copy(new THREE.Vector3(...enEje(eje).toArray(), 0));
      return { g, s: gira(eje) };
    });
    this.giros = giros;
    const todos = pistones(c);
    const pines = new Set<string>();
    for (const e of rotor ? [] : todos) {
      const s = gira(e.eje);
      const a = (e.inclinacion - s * e.enciende) * RAD;
      const zz = esX || tri ? enPuesto(e.puesto) : z(e);
      const clave = `${e.eje}:${e.puesto}:${Math.round(e.enciende - s * e.inclinacion + 720) % 360}`;
      if (pines.has(clave)) continue;
      pines.add(clave);
      const g = new THREE.Group();
      const pin = this.malla(new THREE.CylinderGeometry(radioPin, radioPin, paso * 0.5, 18), munon);
      pin.rotation.x = Math.PI / 2;
      pin.position.y = r;
      g.add(pin);
      for (const s of [-1, 1]) {
        const brazo = this.malla(new THREE.BoxGeometry(radioPin * 2.6, r * 1.9 + radioPin * 2, paso * 0.13), brazos);
        brazo.position.set(0, r * 0.05, s * paso * 0.3);
        const peso = this.malla(new THREE.CylinderGeometry(r * 0.95 + radioPin, r * 0.95 + radioPin, paso * 0.13, 24, 1, false, Math.PI / 2, Math.PI), brazos);
        peso.rotation.x = Math.PI / 2;
        peso.position.set(0, -radioPin * 0.4, s * paso * 0.3);
        g.add(brazo, peso);
      }
      // El giro va en −Z visto de frente; el muñón queda apuntando a su cilindro justo cuando enciende.
      g.rotation.z = -a;
      g.position.z = zz;
      giros[e.eje]!.g.add(g);
    }
    if (rotor)
      for (const e of es) {
        // La excéntrica empuja al centro del rotor hacia las bujías justo cuando enciende.
        const leva = this.malla(geoExcentrica(rotor), munon);
        const a = (180 + e.enciende) * RAD;
        leva.position.set(rotor.e * Math.cos(a), rotor.e * Math.sin(a), z(e));
        giros[0]!.g.add(leva);
      }
    for (const { g } of giros) {
      const eje = this.malla(new THREE.CylinderGeometry(radioPin * 1.1, radioPin * 1.1, largo + d * (entera ? 0.2 : 0.9), 20), aceroEje);
      eje.rotation.x = Math.PI / 2;
      g.add(eje);
    }
    /** Lo que ocupan, detrás del motor, los engranes que unen dos cigüeñales. */
    const zEngranes = -largo / 2 - d * 0.34;
    const electrico = medidasElectrico(c);
    const atrasEngranes = doble ? d * 0.34 : 0;
    /** Lo que se corre hacia atrás el volante, con la caja, para que quepan los engranes y el motor eléctrico. */
    const atras = atrasEngranes + (electrico ? electrico.ancho * 1.3 : 0);
    /** Lo que mueve a la caja. Con el cigüeñal quieto, el cárter. */
    const salida = entera ? this.motor : tri ? this.unirTres(h, zEngranes, d, munon) : doble ? this.unirCiguenales(c, h, zEngranes, d, munon) : giros[0]!.g;
    for (const x of this.giros) compactar(x.g);
    // Una estrella giratoria no lleva volante, solo un plato que la une con la caja.
    const volanteKg = entera ? 4 : c.volanteKg;
    const radioVol = rotor ? rotor.R * (0.7 + 0.008 * volanteKg) : Math.min(arriba * 0.75, r * (dosT || entera ? 1.15 : 1.5) + (dosT ? 0.1 : 0.25) + 0.02 * volanteKg);
    const volante = this.malla(new THREE.CylinderGeometry(radioVol, radioVol, 0.08 + 0.012 * volanteKg, 40), entera ? this.mat('--piece-wheel', HIERRO) : oscuro);
    volante.rotation.x = Math.PI / 2;
    volante.position.z = -largo / 2 - d * 0.42 - atras;
    const marca = this.malla(new THREE.BoxGeometry(radioVol * 0.16, radioVol * 0.6, 0.02), this.mat('--accent'));
    marca.position.set(0, radioVol * 0.6, volante.position.z - 0.05 - 0.006 * volanteKg);
    salida.add(volante, marca);
    if (entera) salida.add(this.malla(new THREE.CylinderGeometry(radioPin * 1.5, radioPin * 1.5, d * 0.44 + atras, 28).rotateX(Math.PI / 2).translate(0, 0, -largo / 2 - (d * 0.44 + atras) / 2), aceroEje));
    const zElectrico = -largo / 2 - d * 0.42 - atrasEngranes - (electrico ? electrico.ancho * 0.58 : 0);
    // Con el motor dando vueltas, las bobinas se agarran del cigüeñal, que es lo quieto.
    this.electrico.construir(c, zElectrico, entera ? giros[0]!.g : this.motor, salida, (t, x) => this.mat(t, x), tapaCarter);
    this.motor.add(...this.giros.map((x) => x.g));
    const geoGiros = entera ? [] : this.giros.map((x) => fundir(x.g));
    // — Cilindros —
    const rVal = d * 0.17;
    const bronce = this.mat('--piece-battery', { metalness: 0.5, roughness: 0.3, side: THREE.DoubleSide });
    const altoCamisa = r * 2 + altoP * 1.1;
    const techoCulata = arriba + altoP * 0.5 + d * 0.07;
    const sitio: SitioGiratoria | null = entera ? { d, r, carter: r * 1.6 + 0.2, arriba, techo: techoCulata, punta: techoCulata + d * 0.95, largo, paso, z } : null;
    this.alcance = sitio ? sitio.punta : 0;
    const cobre = sitio && this.mat('--objeto-suelto', { metalness: 0.65, roughness: 0.32 });
    const medidas: Medidas = { d, r, h, arriba, largo, suelto, z, giratoria: sitio };
    if (rotor) this.partes = es.map((e) => this.armarRotor(c, es, e, rotor, z(e), medidas, { claro, oscuro, acero, bronce, tapa, camisa }));
    else this.partes = es.map((e) => {
      const embolos = todos.filter((p) => p.numero === e.numero).map((p) => this.armarEmbolo(p, enEje(p.eje), gira(p.eje), z(p), { d, L, altoP, radioPin, ancho: esX || tri ? 0.7 : 1 }, { claro, oscuro, naranja }));
      // Todo lo demás del cilindro cuelga del de abajo.
      const g = embolos[0]!.grupo;
      const pistonArriba = arriba + altoP * 0.5;
      const cam = this.vidrio(new THREE.CylinderGeometry(d * 0.53, d * 0.53, opuesto ? altoCamisa * 2 : altoCamisa, 32, 1, true), camisa);
      cam.position.y = opuesto ? h : pistonArriba + 0.05 - altoCamisa / 2;
      const techo = opuesto ? h : pistonArriba + d * 0.07;
      const culata = this.vidrio(opuesto ? new THREE.BoxGeometry(d * 1.2, altoCamisa * 1.9, paso * 0.98) : dosT ? this.aletas(d, paso) : new THREE.BoxGeometry(d * 1.12, d * 0.5, paso * 0.98), tapa);
      culata.position.y = opuesto ? h : techo + d * 0.27;
      const fuego = new THREE.Mesh(new THREE.SphereGeometry(d * 0.42, 16, 10), new THREE.MeshBasicMaterial({ color: this.mat('--flujo-combustible').color, transparent: true, opacity: 0, depthWrite: false }));
      fuego.scale.y = 0.55;
      fuego.position.y = techo - d * 0.02;
      const fuera = fueraDe(c, e);
      const deAire = this.mat('--aire-1');
      const deGas = this.mat('--forma-herramienta', { color: this.mat('--force-thrust').color });
      const valvulas: Parte['valvulas'] = dosT ? null : this.valvulas.armar(c, e, g, { d, paso, techo, radio: r, fuera, frente: z(e) >= Math.max(...es.filter((x) => x.bancada === e.bancada && Math.abs(x.inclinacion - e.inclinacion) < 1).map(z)) - 0.01 }, { aire: deAire, gas: deGas, acero, oscuro, viva });
      /** Lo alto que está el puerto de escape de un dos tiempos: el pistón lo empieza a destapar ahí. */
      let salida = techo + d * 0.12;
      if (dosT) {
        const baja = (grados: number) => pistonArriba - bajaPiston((180 - grados / 2) * RAD, r, L);
        const abajo = pistonArriba - 2 * r;
        const abre = puertoGrados(c.levaDuracionGrados);
        salida = (baja(abre) + abajo) / 2;
        if (opuesto) {
          // Abajo, todo el contorno es escape; arriba, todo es entrada. El aire empuja al gas quemado de punta a punta.
          g.add(...this.anillo(d, abajo, baja(abre), deGas));
          embolos[1]!.grupo.add(...this.anillo(d, abajo, baja(abre * 0.82), deAire));
        } else g.add(...this.puertos(d, fuera, abajo, baja(abre), baja(abre * 0.72), deAire, deGas));
        const bujia = this.malla(juntar([new THREE.CylinderGeometry(d * 0.05, d * 0.05, d * 0.34, 12), new THREE.CylinderGeometry(d * 0.075, d * 0.075, d * 0.09, 6).translate(0, d * 0.05, 0)]), bronce, false);
        if (opuesto) {
          // Entra por el costado: arriba y abajo hay pistones.
          bujia.rotation.z = Math.PI / 2;
          bujia.position.set(-d * 0.72, techo, 0);
        } else bujia.position.y = techo + d * 0.62;
        g.add(bujia);
      }
      if (sitio) this.giratoria.vestir(g, -fuera, sitio, cobre!, camisa);
      if (c.toma === 'trompetas' && c.aspiracion === 'natural' && !sitio) {
        const boca = this.malla(new THREE.CylinderGeometry(d * 0.24, d * 0.13, d * 0.75, 20, 1, true), bronce, false);
        // En un dos tiempos el aire entra por el cárter, abajo y del lado contrario al escape.
        if (opuesto) boca.position.set(-d * 1.25, techo + this.yEntrada(medidas), 0);
        else if (dosT) boca.position.set(-fuera * d * 0.95, r * 0.4 + d * 0.3, 0);
        // En una H los dos planos no dejan sitio en medio: sale por la punta, entre las levas.
        else if (enH(c)) boca.position.set(0, techo + d, 0);
        else boca.position.set(-fuera * d * 0.62, techo + d * 0.5, 0);
        boca.rotation.z = opuesto ? Math.PI / 2 : enH(c) ? 0 : fuera * (dosT ? 1.15 : 0.45);
        g.add(boca);
      }
      const tubo = this.tuboDe(c, es, e, g, new THREE.Vector3(fuera * d * 0.5, salida, 0), new THREE.Vector3(fuera, 0, 0), medidas);
      g.add(cam, culata, fuego, tubo);
      return { e, grupo: g, embolos, fuego, valvulas };
    });
    this.embolos = this.partes.flatMap((p) => p.embolos);
    this.ponerEstelas(this.embolos[0]!, geoGiros);
    if (!dosT && !rotor) this.valvulas.terminar(c, this.motor, acero, this.mat('--aire-1', { metalness: 0.4, roughness: 0.3 }));
    if (sitio) this.giratoria.terminar(c, es, sitio, this.motor, this.partes.map((p) => p.grupo), new Set<THREE.Material>([claro, naranja, tapa, camisa, ...this.partes.map((p) => p.fuego.material)]), (t, x) => this.mat(t, x));
    // — Cárter —
    if (rotor) {
      // Una placa a cada lado de cada rotor.
      for (let p = 0; p <= puestos; p++) {
        const orilla = p === 0 || p === puestos;
        const placa = this.vidrio(geoPlaca(rotor, rotor.placa * (orilla ? 0.3 : 0.98)), tapa);
        placa.position.z = enPuesto(p) - paso / 2 + (orilla ? (p ? -1 : 1) * rotor.placa * 0.35 : 0);
        this.motor.add(placa);
      }
    } else if (!esRadial && !esX) {
      // En una H los dos cigüeñales van en la misma caja; en uno de pistones opuestos, uno en cada punta.
      if (tri)
        for (const x of this.giros.slice(0, 3)) {
          const carter = this.vidrio(new THREE.CylinderGeometry((r + radioPin) * 1.32, (r + radioPin) * 1.32, largo + d * 0.25, 40), tapa);
          carter.rotation.x = Math.PI / 2;
          carter.position.copy(x.g.position);
          this.motor.add(carter);
        }
      else for (const y of opuesto ? [h, -h] : [0]) {
        const carter = this.vidrio(new THREE.BoxGeometry((r + radioPin) * 2.5, (r + radioPin) * 2.3 + (enH(c) ? 2 * h : 0), largo + d * 0.25), tapa);
        carter.position.y = y;
        this.motor.add(carter);
      }
      if (tri) {
        const casa = this.vidrio(new THREE.CylinderGeometry(baja * 1.5, baja * 1.5, d * 0.3, 3).rotateX(Math.PI / 2), tapa);
        casa.position.z = zEngranes;
        this.motor.add(casa);
      } else if (doble) {
        const re = (enH(c) ? h / 2 : h / 4) * 1.15;
        const casa = this.vidrio(new THREE.BoxGeometry(re * 2, 2 * (h + re), d * 0.3), tapa);
        casa.position.z = zEngranes;
        this.motor.add(casa);
      }
    } else {
      const rc = esX ? (r + radioPin) * 1.2 : r * 1.6 + 0.2;
      const carter = this.vidrio(new THREE.CylinderGeometry(rc, rc, largo, 40), tapaCarter);
      carter.rotation.x = Math.PI / 2;
      this.motor.add(carter);
    }
    const lados = suelto ? [] : [...new Set(es.map((e) => ladoDe(c, e)))];
    this.calor.configurar(es.map((e) => (suelto ? 9 : lados.indexOf(ladoDe(c, e)))), lados.length, nuevo);
    this.ponerEscape(c, es, lados, medidas);
    this.ponerSoplador(c, es, medidas);
    this.radio = r;
    // En un rotor, `biela` es lo lejos que va el fuego de su centro.
    this.biela = rotor ? rotor.R * 0.8 : L;
    this.verCerrado(this.cerrado);
    const caja = new THREE.Box3().setFromObject(this.motor);
    // Sobre un banco: el cárter queda en alto aunque el escape no lo levante.
    const bajoCarter = rotor ? -arriba * 0.8 : sitio ? -sitio.punta - d * 0.3 : esRadial ? -arriba : -baja - (r + radioPin) * (tri ? 1.28 : 1.15);
    this.motor.position.y = Math.max(-caja.min.y + d * 0.06, d * 0.5 - bajoCarter);
    const centro = caja.getCenter(new THREE.Vector3());
    this.motor.position.z = -centro.z;
    // La que gira se centra en su eje.
    this.motor.position.x = entera ? 0 : -centro.x;
    if (suelto) for (const b of this.bocas) b.p.add(this.motor.position);
    // Los números van aparte, con el motor pero fuera de él: no cuentan para encuadrarlo.
    const altoN = rotor ? arriba + d * 0.45 : opuesto ? h + r + radioPin + d * 0.7 : arriba + altoP * 0.5 + d * (dosT ? 1.25 : enH(c) && c.toma === 'trompetas' ? 1.9 : 1.35);
    this.numeros.grupo.position.copy(this.motor.position);
    this.numeros.armar(es.map((e) => ({ numero: e.numero, p: tri ? afueraTri(e).multiplyScalar(h / Math.sqrt(3) + d * 1.05).setZ(z(e)) : new THREE.Vector3(altoN * Math.sin(e.inclinacion * RAD), altoN * Math.cos(e.inclinacion * RAD) + (enH(c) ? enEje(e.eje).y : 0), z(e)) })), Math.min(d * 0.95, paso * 0.92));
    const tam = caja.getSize(new THREE.Vector3());
    const mide = Math.hypot(tam.x, tam.y, tam.z) / 2;
    const cambio = !antes || Math.abs(mide / this.tam - 1) > 0.12 || antes.disposicion !== c.disposicion || antes.giraEntera !== c.giraEntera || antes.nitrosoHp > 0 !== c.nitrosoHp > 0 || antes.electricoKw > 0 !== c.electricoKw > 0;
    this.tam = mide;
    if (sitio) this.ponerPoste(this.giratoria.agarrar(c, sitio, giros[0]!.g, radioPin, (t, x) => this.mat(t, x)), d, radioPin);
    else this.ponerPatas(esRadial, bajoCarter, rotor ? rotor.R * 0.68 : esX ? 0 : (r + radioPin) * 0.95, largo * 0.38, d, paso);
    this.tren.construir(c, -largo / 2 - d * 0.5 - atras - 0.006 * volanteKg, (t, x) => this.mat(t, x));
    // La caja sigue el eje del motor. Las ruedas llegan más abajo que el banco: el piso baja con ellas.
    this.tren.grupo.position.copy(this.motor.position);
    this.escena.add(this.tren.grupo);
    this.ponerBotella(c, tam.x / 2, tam.z / 2);
    if (electrico) this.electrico.ponerBateria(c, tam.x / 2, tam.z / 2, new THREE.Vector3(electrico.radio * 0.96, -0.1, zElectrico).add(this.motor.position), this.patas, (t, x) => this.mat(t, x));
    this.verTren(this.conTren, cambio, !antes);
    this.posar();
    this.humoEscape.vaciar();
    // Todo compilado antes de que haga falta, también lo que aún no se ve: la primera llama ya no traba el dibujo.
    this.renderer.compile(this.escena, this.camara);
    this.ensayar();
    this.renderer.shadowMap.needsUpdate = true;
    for (const x of this.viejos) x.dispose();
    this.viejos = [];
    this.lentos = -120;
    casa?.add(this.soporte);
  }

  /** Con qué se dibuja, para el que mide los cortes. */
  equipo(): string {
    const gl = this.renderer.getContext();
    const x = gl.getExtension('WEBGL_debug_renderer_info');
    const l = this.renderer.domElement;
    return `${l.width} × ${l.height} puntos · ${x ? String(gl.getParameter(x.UNMASKED_RENDERER_WEBGL)) : 'tarjeta sin decir'}`;
  }

  private ensayados = '';
  /**
   * Compilar no basta: muchas tarjetas de video terminan de armar cada material la primera vez que lo dibujan. Aquí se dibuja todo una vez, también lo escondido, en una esquina de
   * 2 × 2 puntos que el cuadro de verdad tapa enseguida. Así la primera llama, el primer humo y la primera estela no traban nada.
   */
  private ensayar(): void {
    const { renderer: r, escena } = this;
    const lista = (r.info.programs ?? []).map((p) => (p as { id?: number }).id).join();
    if (lista === this.ensayados) return;
    this.ensayados = lista;
    const eran: [THREE.Object3D, boolean, boolean][] = [];
    escena.traverse((o) => {
      eran.push([o, o.visible, o.frustumCulled]);
      o.visible = true;
      o.frustumCulled = false;
    });
    const mide = r.getSize(new THREE.Vector2());
    r.setViewport(0, 0, 2, 2);
    r.shadowMap.needsUpdate = true;
    r.render(escena, this.camara);
    r.setViewport(0, 0, mide.x, mide.y);
    for (const [o, visible, recorta] of eran) [o.visible, o.frustumCulled] = [visible, recorta];
  }

  /** Funde un grupo de un solo material en una malla: con 24 cilindros, dibujar pieza por pieza saldría caro. */
  private unaSola(g: THREE.Group, m: THREE.Material): THREE.Mesh {
    const geo = fundir(g);
    for (const o of g.children) (o as THREE.Mesh).geometry.dispose();
    return this.malla(geo, m, false);
  }

  /** La botella de óxido nitroso, parada junto al motor, con su tamaño de verdad (unos 0,75 kg por litro). */
  private ponerBotella(c: ConfigMotor, lado: number, frente: number): void {
    if (c.nitrosoHp <= 0) return;
    const r = 0.92 * Math.cbrt(c.botellaKg / 4.5);
    const alto = r * 4.4;
    const g = new THREE.Group();
    const cuerpo = new THREE.Mesh(new THREE.CylinderGeometry(r, r, alto, 28));
    const hombro = new THREE.Mesh(new THREE.SphereGeometry(r, 28, 10, 0, 2 * Math.PI, 0, Math.PI / 2));
    hombro.position.y = alto / 2;
    const llave = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.22, r * 0.22, r * 0.9, 12));
    llave.position.y = alto / 2 + r * 1.2;
    g.add(cuerpo, hombro, llave);
    const o = this.unaSola(g, this.mat('--aire-1', { metalness: 0.3, roughness: 0.35 }));
    o.castShadow = true;
    o.position.set(-(lado + r * 1.4), alto / 2, frente - r);
    this.patas.add(o);
  }

  /** Un pistón con sus aros y su biela, listos para moverse. `ancho`: cuánto de la biela normal; con cuatro en un muñón van más angostas. */
  private armarEmbolo(p: Piston, en: THREE.Vector2, s: 1 | -1, z: number, { d, L, altoP, radioPin, ancho }: Record<'d' | 'L' | 'altoP' | 'radioPin' | 'ancho', number>, de: Record<'claro' | 'oscuro' | 'naranja', THREE.Material>): Embolo {
    const g = new THREE.Group();
    g.rotation.z = -p.inclinacion * RAD;
    g.position.set(en.x, en.y, z);
    // Todos los de un motor son iguales: se hacen una vez y los demás los copian.
    if (!this.molde) {
      const piston = new THREE.Group();
      piston.add(this.malla(new THREE.CylinderGeometry(d * 0.485, d * 0.485, altoP, 32), de.claro));
      for (let k = 0; k < 2; k++) {
        const aro = this.malla(new THREE.TorusGeometry(d * 0.486, d * 0.013, 6, 32), de.oscuro, false);
        aro.rotation.x = Math.PI / 2;
        aro.position.y = altoP * (0.34 - k * 0.13);
        piston.add(aro);
      }
      const biela = new THREE.Group();
      const vara = this.malla(new THREE.BoxGeometry(radioPin * 0.95, L, d * 0.13 * ancho), de.naranja);
      vara.position.y = L / 2;
      const ojo = this.malla(new THREE.CylinderGeometry(radioPin * 1.5, radioPin * 1.5, d * 0.17 * ancho, 20), de.naranja);
      ojo.rotation.x = Math.PI / 2;
      const ojo2 = this.malla(new THREE.CylinderGeometry(radioPin * 1, radioPin * 1, d * 0.17 * ancho, 18), de.naranja);
      ojo2.rotation.x = Math.PI / 2;
      ojo2.position.y = L;
      biela.add(vara, ojo, ojo2);
      compactar(piston);
      compactar(biela);
      this.molde = { piston, biela };
    }
    const piston = this.molde.piston.clone();
    const biela = this.molde.biela.clone();
    g.add(piston, biela);
    this.motor.add(g);
    return { grupo: g, piston, biela, enciende: p.enciende, s };
  }

  /** La culata de un dos tiempos: una pila de aletas que se enfrían con el aire. */
  private aletas(d: number, paso: number): THREE.BufferGeometry {
    return juntar(Array.from({ length: 5 }, (_, k) => new THREE.BoxGeometry(d * (1.2 - 0.04 * k), d * 0.045, paso * 0.98).translate(0, d * (-0.2 + 0.11 * k), 0)));
  }

  /** Las ventanas de un cilindro de dos tiempos: la de escape hacia afuera y, a los costados y un poco más abajo, las que meten la mezcla. El pistón las tapa y las destapa. */
  private puertos(d: number, fuera: number, abajo: number, altoEscape: number, altoAire: number, aire: THREE.Material, gas: THREE.Material): THREE.Mesh[] {
    const ventana = (hacia: number, ancho: number, tope: number, m: THREE.Material) => {
      const alto = Math.max(d * 0.04, tope - abajo);
      const o = new THREE.Mesh(new THREE.CylinderGeometry(d * 0.525, d * 0.525, alto, 16, 1, true, hacia - ancho / 2, ancho), m);
      m.side = THREE.DoubleSide;
      o.position.y = abajo + alto / 2;
      return o;
    };
    // En el cilindro de three.js el ángulo 0 mira a +Z y un cuarto de vuelta, a +X.
    const a = (fuera * Math.PI) / 2;
    return [ventana(a, 1.15, altoEscape, gas), ventana(a + Math.PI * 0.62, 0.85, altoAire, aire), ventana(a - Math.PI * 0.62, 0.85, altoAire, aire), ventana(a + Math.PI, 0.6, altoAire, aire)];
  }

  /** Un rotor con su carcasa, sus sellos, sus bujías, su toma de aire y su tubo de escape. */
  private armarRotor(c: ConfigMotor, es: readonly CilindroEncendido[], e: CilindroEncendido, m: MedidasRotor, z: number, medidas: Medidas, de: Record<'claro' | 'oscuro' | 'acero' | 'bronce' | 'tapa' | 'camisa', THREE.MeshStandardMaterial>): Parte {
    const g = new THREE.Group();
    g.position.z = z;
    const piston = new THREE.Group();
    const cuerpo = this.malla(geoRotor(m), de.claro);
    const corona = this.malla(geoCorona(m), de.oscuro, false);
    const sellos = [0, 1, 2].map((j) => this.malla(geoSello(m, j), de.oscuro, false));
    piston.add(cuerpo, corona, ...sellos);
    const casa = this.vidrio(geoCarcasa(m), de.camisa);
    const pinon = this.malla(geoPinon(m), de.acero, false);
    const color = (t: string) => this.mat(t).color;
    const camaras = new Camaras(m, { aire: color('--aire-1'), fuego: color('--flujo-combustible'), escape: color('--force-thrust') });
    const fuego = new THREE.Mesh(new THREE.SphereGeometry(m.R * 0.3, 16, 10), new THREE.MeshBasicMaterial({ color: color('--flujo-combustible'), transparent: true, opacity: 0, depthWrite: false }));
    fuego.scale.set(0.35, 1.3, m.b / m.R);
    // Dos bujías por rotor: una enciende un poco después que la otra.
    const cintura = carcasa(m, 180, m.pared);
    const bujias = this.malla(juntar([-1, 1].flatMap((s) => [new THREE.CylinderGeometry(m.R * 0.04, m.R * 0.04, m.R * 0.42, 12), new THREE.CylinderGeometry(m.R * 0.06, m.R * 0.06, m.R * 0.08, 6)].map((x, k) => x.rotateZ(Math.PI / 2).translate(cintura.x - m.R * (0.06 + 0.06 * k), s * m.R * 0.15, 0)))), de.bronce, false);
    const puerto = (a: number) => {
      const p = carcasa(m, a, m.pared);
      const n = p.clone().sub(carcasa(m, a)).normalize();
      return { p: new THREE.Vector3(p.x, p.y, 0), n: new THREE.Vector3(n.x, n.y, 0) };
    };
    // El aire entra por abajo a la derecha; con trompeta si la lleva.
    const entra = puerto(-31);
    const trompeta = c.toma === 'trompetas' && c.aspiracion === 'natural';
    const largo = m.R * (trompeta ? 0.62 : 0.3);
    const boca = this.malla(new THREE.CylinderGeometry(m.R * (trompeta ? 0.27 : 0.15), m.R * 0.15, largo, 20, 1, true), trompeta ? de.bronce : de.oscuro, false);
    boca.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), entra.n);
    boca.position.copy(entra.p).addScaledVector(entra.n, largo * 0.45);
    if (trompeta) boca.material = de.bronce;
    const sale = puerto(31);
    const tubo = this.tuboDe(c, es, e, g, sale.p, sale.n, medidas);
    g.add(piston, casa, pinon, camaras.malla, fuego, bujias, boca, tubo);
    this.motor.add(g);
    return { e, grupo: g, embolos: [{ grupo: g, piston, biela: null, enciende: e.enciende, s: 1 }], fuego, valvulas: null, rotor: { sellos, camaras } };
  }

  /** El tubo de escape de un cilindro o de un rotor: sale en `sale` hacia `eje` (en las medidas de su grupo) y llega a su lugar en el colector. */
  private tuboDe(c: ConfigMotor, es: readonly CilindroEncendido[], e: CilindroEncendido, g: THREE.Group, sale: THREE.Vector3, eje: THREE.Vector3, m: Medidas): THREE.Mesh {
    const { d } = m;
    const metal = new MetalCaliente(this.mat('--riel', TUBO));
    this.metalTubos.push(metal);
    const medio = sale.clone().addScaledVector(eje, d * (0.5 + (c.tubosParejos ? 0 : 0.12 * (e.puesto % 3)))).add(new THREE.Vector3(0, d * 0.03, 0));
    const aqui = (p: THREE.Vector3) => p.sub(g.position).applyAxisAngle(new THREE.Vector3(0, 0, 1), e.inclinacion * RAD);
    const puntos = [sale, medio];
    if (m.giratoria) puntos.splice(1, 1, sale.clone().addScaledVector(eje, d * 0.24), sale.clone().addScaledVector(eje, d * 0.36).add(new THREE.Vector3(0, d * 0.06, -d * 0.24)));
    let gr = Math.max(0.09, Math.min(d * 0.2, c.escapeDiametroMm * MM * 0.28));
    if (m.giratoria) gr *= 1.25;
    else if (m.suelto) {
      const local = aqui(this.puntoColector(c, e, m));
      puntos.push(local.clone().lerp(medio, 0.35), local);
    } else {
      // Baja a su lugar en el haz, corre derecho junto a los otros y entra en el colector. El de atrás va arriba; los de adelante pasan por debajo.
      const lado = ladoDe(c, e);
      const ruta = this.rutaEscape(c, es, lado, m);
      gr = ruta.r;
      const suyos = es.filter((x) => ladoDe(c, x) === lado).sort((a, b) => b.puesto - a.puesto);
      const h = ruta.tubos[suyos.findIndex((x) => x.numero === e.numero)]!;
      const zP = g.position.z;
      const zc = ruta.boca.z;
      for (const zz of [Math.min(zP - d * 0.12, Math.max(zc + d * 0.42, zP - d * 0.75)), zc + d * 0.1, zc - gr * 0.9]) puntos.push(aqui(new THREE.Vector3(ruta.boca.x + h.x, ruta.boca.y + h.y, zz)));
    }
    return this.malla(juntar([geoTubo(puntos, gr, 36), geoBrida(sale, eje, Math.min(gr * 1.55, d * 0.3), d * 0.07, 0)]), metal.material);
  }

  /** Las ventanas de una punta de un cilindro de pistones opuestos: seis, alrededor. */
  private anillo(d: number, abajo: number, tope: number, m: THREE.Material): THREE.Mesh[] {
    const alto = Math.max(d * 0.04, tope - abajo);
    m.side = THREE.DoubleSide;
    const o = new THREE.Mesh(juntar(Array.from({ length: 6 }, (_, k) => new THREE.CylinderGeometry(d * 0.535, d * 0.535, alto, 8, 1, true, (k * Math.PI) / 3, 0.7))), m);
    o.position.y = abajo + alto / 2;
    return [o];
  }

  /** En uno de pistones opuestos, a qué altura del centro está la entrada de aire (el escape, a la misma pero hacia abajo). */
  private yEntrada(m: Medidas): number {
    return m.r * 1.65 + m.d * 0.1;
  }

  /** Los engranes que unen dos cigüeñales con la salida, que va en el centro: en una H basta uno en medio; con pistones opuestos hace falta otro a cada lado para llegar. Devuelve la salida. */
  private unirCiguenales(c: ConfigMotor, h: number, zz: number, d: number, m: THREE.Material): THREE.Group {
    const { dientes } = esOpuesto(c) ? CADENA.opuestos : CADENA.h;
    const pasos = esOpuesto(c) ? 4 : 2;
    const radio = h / pasos;
    const [arriba, abajo] = this.giros as [Giro, Giro];
    let salida = arriba;
    for (let i = 0; i <= pasos; i++) {
      const y = -h + 2 * radio * i;
      let giro = i === 0 ? abajo : arriba;
      if (i > 0 && i < pasos) {
        giro = { g: new THREE.Group(), s: i % 2 ? (-this.sentido as 1 | -1) : this.sentido };
        giro.g.position.y = y;
        this.giros.push(giro);
        if (i === pasos / 2) salida = giro;
        else giro.g.add(this.malla(new THREE.CylinderGeometry(radio * 0.24, radio * 0.24, d * 0.3, 18).rotateX(Math.PI / 2).translate(0, 0, zz), m));
      }
      // Cada uno mete sus dientes en los huecos del anterior: medio diente corrido.
      const rueda = this.malla(engrane(dientes, radio, d * 0.18, 0, radio * 0.24), m);
      rueda.rotation.z = i % 2 ? -Math.PI / dientes : 0;
      rueda.position.z = zz;
      giro.g.add(rueda);
    }
    salida.g.add(this.malla(new THREE.CylinderGeometry(radio * 0.26, radio * 0.26, d * 0.7, 18).rotateX(Math.PI / 2).translate(0, 0, zz - d * 0.18), m));
    return salida.g;
  }

  /** Los nueve engranes de un triángulo, todos iguales: el de cada cigüeñal, los que lo unen con la salida, que va en el centro, y el de ella. Los de arriba llegan con uno en medio; el de abajo, que gira al revés, con dos, haciendo codo. */
  private unirTres(h: number, zz: number, d: number, m: THREE.Material): THREE.Group {
    const { dientes } = CADENA.triangulo;
    const radio = h / Math.sqrt(3) / 2;
    const diente = (2 * Math.PI) / dientes;
    const pone = (giro: Giro, fase: number) => {
      const rueda = this.malla(engrane(dientes, radio, d * 0.18, 0, radio * 0.24), m);
      rueda.rotation.z = fase;
      rueda.position.z = zz;
      giro.g.add(rueda);
    };
    /** El que engrana con `de`: gira al revés y mete sus dientes en los huecos del otro. */
    const fase = (de: THREE.Vector3, suya: number, a: THREE.Vector3) => 2 * Math.atan2(a.y - de.y, a.x - de.x) + Math.PI - suya - diente / 2;
    const salida: Giro = { g: new THREE.Group(), s: this.sentido };
    pone(salida, 0);
    const [izquierda, derecha, abajo] = this.giros as [Giro, Giro, Giro];
    const cadenas: [Giro, THREE.Vector3[]][] = [izquierda, derecha].map((x) => [x, [x.g.position.clone().multiplyScalar(0.5)]]);
    // El codo: el primero a 35° del camino derecho, para no tocar a los de arriba; el segundo, a un engrane de distancia de los dos y hacia adentro.
    const uno = new THREE.Vector3(Math.cos(-55 * RAD), Math.sin(-55 * RAD), 0).multiplyScalar(2 * radio);
    const medio = uno.clone().add(abajo.g.position).multiplyScalar(0.5);
    const va = abajo.g.position.clone().sub(uno);
    const fuera = new THREE.Vector3(-va.y, va.x, 0).normalize().multiplyScalar(Math.sqrt(4 * radio * radio - va.lengthSq() / 4));
    cadenas.push([abajo, [uno, medio.add(fuera.x < 0 ? fuera : fuera.negate())]]);
    for (const [ciguenal, l] of cadenas) {
      let [antes, suya, s] = [new THREE.Vector3(), 0, this.sentido];
      for (const donde of l) {
        s = -s as 1 | -1;
        suya = fase(antes, suya, donde);
        antes = donde;
        const x: Giro = { g: new THREE.Group(), s };
        x.g.position.copy(donde);
        pone(x, suya);
        x.g.add(this.malla(new THREE.CylinderGeometry(radio * 0.24, radio * 0.24, d * 0.3, 18).rotateX(Math.PI / 2).translate(0, 0, zz), m));
        this.giros.push(x);
      }
      pone(ciguenal, fase(antes, suya, ciguenal.g.position));
    }
    this.giros.push(salida);
    salida.g.add(this.malla(new THREE.CylinderGeometry(radio * 0.26, radio * 0.26, d * 0.7, 18).rotateX(Math.PI / 2).translate(0, 0, zz - d * 0.18), m));
    return salida.g;
  }

  /** Las piezas que se mueven, repetidas y casi transparentes: juntas pintan el recorrido de un cuadro. */
  private ponerEstelas(una: Embolo, giros: THREE.BufferGeometry[]): void {
    const [claro, naranja, , brazos] = this.moviles as [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial?, THREE.MeshStandardMaterial?];
    const haz = (g: THREE.BufferGeometry, m: THREE.MeshStandardMaterial, n: number) => {
      const velo = m.clone();
      Object.assign(velo, { transparent: true, depthWrite: false, opacity: 0 });
      const o = new THREE.InstancedMesh(g, velo, n);
      o.frustumCulled = false;
      o.visible = false;
      this.motor.add(o);
      return o;
    };
    const n = this.embolos.length * ESTELA;
    this.estelas = { piston: haz(fundir(una.piston), claro, n), biela: una.biela && haz(fundir(una.biela), naranja, n), giros: giros.map((g) => haz(g, brazos!, ESTELA)) };
  }

  /** El banco: patas fijas con tacos de goma. Contra ellas se ve cuánto se mueve el bloque. */
  private ponerPoste(z: number, d: number, pin: number): void {
    const m = this.motor.position;
    const alto = m.y - pin * 1.5;
    const pie = this.malla(juntar([new THREE.BoxGeometry(d * 0.3, alto, d * 0.24).translate(0, alto / 2, 0), new THREE.BoxGeometry(d * 1.7, d * 0.14, d * 0.7).translate(0, d * 0.07, 0)]), this.mat('--piece-wheel', HIERRO));
    pie.position.set(m.x, 0, m.z + z);
    this.patas.add(pie);
  }

  private ponerPatas(esRadial: boolean, bajo: number, x: number, z: number, d: number, paso: number): void {
    const pata = this.mat('--piece-wheel', HIERRO);
    const goma = this.mat('--accent');
    const m = this.motor.position;
    const pone = (px: number, pz: number, tope: number) => {
      const alto = tope - d * 0.16;
      const p = this.malla(new THREE.BoxGeometry(d * 0.26, alto, d * 0.26), pata);
      p.position.set(px, alto / 2, pz);
      const g = this.malla(new THREE.CylinderGeometry(d * 0.17, d * 0.17, d * 0.16, 20).translate(0, d * 0.08, 0), goma);
      g.position.set(px, tope - d * 0.16, pz);
      this.gomas.push({ o: g, x: px - m.x, alto: d * 0.16 });
      this.patas.add(p, g);
    };
    if (esRadial) pone(m.x, m.z - paso * 0.95, m.y + d * 0.1);
    else for (const sx of x ? [-1, 1] : [0]) for (const sz of [-1, 1]) pone(m.x + sx * x, m.z + sz * z, m.y + bajo);
  }

  private puntoColector(c: ConfigMotor, e: CilindroEncendido, m: Medidas): THREE.Vector3 {
    if (esTriangulo(c)) {
      // De cada fila, por fuera y cerca de la esquina que la mueve: el tubo sale derecho y mira un poco hacia atrás.
      const fila = (e.inclinacion * Math.PI) / 180;
      const enFila = m.h - this.yEntrada(m);
      const k = e.eje;
      const p = new THREE.Vector3([-m.h, m.h, 0][k]! + Math.sin(fila) * enFila, (k === 2 ? -2 : 1) * (m.h / Math.sqrt(3)) + Math.cos(fila) * enFila, m.z(e) - m.d * 0.3);
      return p.addScaledVector(afueraTri(e), m.d * 1.55);
    }
    if (m.suelto) {
      const a = (e.inclinacion + 180 / (c.cilindros > 9 ? c.cilindros / 2 : c.cilindros)) * RAD;
      return new THREE.Vector3(Math.sin(a) * m.arriba, Math.cos(a) * m.arriba, -m.d * 0.9);
    }
    const lado = ladoDe(c, e);
    const zz = -m.largo * 0.5 - m.d * 0.25;
    // Uno encima y otro debajo: entre los dos planos no cabe nada.
    if (enH(c)) return new THREE.Vector3(0, lado * (m.h + m.d * 1.5), zz);
    if (c.disposicion === 'x') return new THREE.Vector3(lado * (Math.sin((c.anguloV / 2) * RAD) * m.arriba + m.d * 0.9), 0, zz);
    if (esOpuesto(c)) return new THREE.Vector3(m.d * 1.35, -this.yEntrada(m) - m.d * 0.9, zz);
    if (esRotativo(c)) return new THREE.Vector3(m.arriba * 1.12, m.arriba * 0.42, -m.largo * 0.5 - m.d * 0.25);
    const abre = c.disposicion === 'v' || c.disposicion === 'w' ? Math.sin((c.anguloV / 2) * RAD) * m.arriba * 0.75 : c.disposicion === 'boxer' ? m.arriba * 0.72 : 0;
    return new THREE.Vector3(lado * (abre + m.d * 1.35), c.disposicion === 'boxer' ? -m.d * 1.05 : m.d * 0.1, -m.largo * 0.5 - m.d * 0.25);
  }

  private rutaEscape(c: ConfigMotor, es: readonly CilindroEncendido[], lado: number, m: Medidas): RutaEscape {
    const enLinea = unSoloLado(c);
    const n = es.filter((e) => ladoDe(c, e) === lado).length;
    const r = Math.max(0.09, Math.min(m.d * 0.2, c.escapeDiametroMm * MM * 0.28));
    const tubos = haz(n, r);
    const R = radioHaz(tubos, r);
    const boca = this.puntoColector(c, { ...es[0]!, bancada: lado > 0 === enH(c) ? 0 : 1 }, m);
    if (enH(c)) boca.y += lado * Math.max(0, R - m.d * 0.4);
    else boca.x += lado * Math.max(0, R - m.d * 0.4);
    const cuantos = !llevaTurbo(c) ? 0 : enLinea ? c.turbos : Array.from({ length: c.turbos }, (_, k) => ladoTurbo(c, k)).filter((s) => s === lado).length;
    // Del tamaño que pide el aire de este motor, repartido entre los turbos.
    const rt = (0.32 + 0.0075 * c.turboTamano) * Math.cbrt(cilindradaCm3(c) / Math.max(1, c.turbos) / 2000) ** 0.9;
    const cola = c.escapeDiametroMm * MM * 0.5;
    const sale = cuantos ? Math.min(cola, rt * 0.32) : cola;
    const cono = Math.min(m.d * 1.7, Math.max(m.d * 0.55, 2.4 * Math.abs(R - sale)));
    const fin = boca.clone().setZ(boca.z - cono);
    // El codo sube por fuera y entra de lado al caracol: el gas hace girar la turbina.
    const alto = Math.max(rt * 1.95, R + rt * 1.35);
    const turbinas = Array.from({ length: cuantos }, (_, k) => new THREE.Vector3(fin.x + lado * rt * 0.75, fin.y + (enH(c) ? lado : 1) * (alto + k * rt * 2.75), fin.z - sale * 1.7));
    return { boca, tubos, r, sale, cono, rt, turbinas, cola: cuantos ? turbinas[0]!.clone().setZ(turbinas[0]!.z - rt * 0.3) : fin };
  }

  private ponerEscape(c: ConfigMotor, es: CilindroEncendido[], lados: readonly number[], m: Medidas): void {
    this.radioBoca = Math.max(0.12, c.escapeDiametroMm * MM * (m.suelto ? 0.3 : 0.5));
    // En estrella no hay cola: cada tubo sopla solo. Humean unos pocos, repartidos.
    this.bocas = m.giratoria ? this.giratoria.bocas(m.giratoria) : m.suelto ? es.filter((_, i) => i % Math.ceil(es.length / 4) === 0).map((e) => ({ p: this.puntoColector(c, e, m), v: esTriangulo(c) ? afueraTri(e) : new THREE.Vector3(0, 0, -1) })) : lados.map(() => ({ p: new THREE.Vector3(), v: new THREE.Vector3() }));
    if (m.suelto) return;
    const gr = c.escapeDiametroMm * MM * 0.5;
    const dosT = deCarter(c);
    const largo = Math.min(9, dosT ? m.d * 2.2 + c.escapeLargoM * 2.2 : 1 + c.escapeLargoM * 1.6);
    /** A qué altura corre la cola. En una H la de arriba sigue arriba. */
    const corre = (boca: THREE.Vector3) => (boca.y > m.h ? boca.y : Math.min(boca.y, 0) - m.d * 0.25);
    lados.forEach((lado, k) => {
      const ruta = this.rutaEscape(c, es, lado, m);
      const { boca, sale, cono, rt, turbinas } = ruta;
      // — El colector y, con turbo, el codo que sube al caracol: soldados al bloque —
      const conTurbo = turbinas.length > 0;
      const piezas = [tramo(geoColector(ruta.tubos, ruta.r, sale, cono), 0, conTurbo ? 0.5 : 1), geoBrida(new THREE.Vector3(0, 0, -cono), new THREE.Vector3(0, 0, 1), sale * 1.28, m.d * 0.08, conTurbo ? 0.5 : 1)];
      if (conTurbo) {
        const sube = turbinas.at(-1)!.y - boca.y;
        const zt = turbinas[0]!.z - boca.z;
        piezas.push(tramo(geoTubo([new THREE.Vector3(0, 0, -cono), new THREE.Vector3(0, sale * 0.25, (zt - cono) / 2 - sale * 0.3), new THREE.Vector3(0, sale * 1.6, zt), new THREE.Vector3(0, sube * 0.6, zt), new THREE.Vector3(0, sube, zt)], sale), 0.5, 1));
      }
      const caliente = new MetalCaliente(this.mat('--riel', TUBO));
      const colector = this.malla(juntar(piezas), caliente.material);
      colector.position.copy(boca);
      this.motor.add(colector);
      this.colectores.push({ m: caliente, tubo: es.findIndex((e) => ladoDe(c, e) === lado), lado: k });
      // — La cola —
      const p = ruta.cola;
      const bajo = corre(boca) - p.y;
      const metal = new MetalCaliente(this.mat('--riel', TUBO));
      // Todo cuelga de la boca del colector: de ahí se mece.
      const g = new THREE.Group();
      g.position.copy(p);
      const baja = Math.max(largo * 0.24, Math.min(largo * 0.45, Math.abs(bajo) * 0.9));
      const puntos = [new THREE.Vector3(0, 0, gr * 0.2), new THREE.Vector3(0, 0, -gr * 0.9), new THREE.Vector3(0, bajo, -baja), new THREE.Vector3(0, bajo, -largo * 0.6), new THREE.Vector3(0, bajo, -largo)];
      const tubos = [dosT ? engordar(geoTubo(puntos, gr, 72, 24), puntos, panza) : geoTubo(puntos, gr, 48, 16)];
      // El segundo turbo de este lado suelta su gas en la misma cola.
      for (const t of turbinas.slice(1)) {
        const y = t.y - p.y;
        tubos.push(tramo(geoTubo([new THREE.Vector3(0, y, 0), new THREE.Vector3(0, y, -rt * 0.9), new THREE.Vector3(0, y * 0.5, -rt * 1.5), new THREE.Vector3(0, 0, -gr * 1.1), new THREE.Vector3(0, -gr * 0.4, -gr * 1.3)], gr * 0.85), 0, 0.1));
      }
      g.add(this.malla(juntar(tubos), metal.material));
      let lata: MetalCaliente | null = null;
      if (c.silenciador > 0) {
        lata = new MetalCaliente(this.mat('--piece-wheel', HIERRO));
        const rs = gr * ((dosT ? 1.05 : 1.4) + c.silenciador / 90);
        const s = this.malla(new THREE.CylinderGeometry(rs, rs, largo * (0.12 + c.silenciador / 400), 24), lata.material);
        s.rotation.x = Math.PI / 2;
        s.position.set(0, bajo, -largo * (dosT ? 0.92 - c.silenciador / 1600 : 0.74));
        g.add(s);
      }
      const llama = new Llama(gr);
      llama.grupo.position.set(0, bajo, -largo);
      g.add(llama.grupo);
      this.patas.add(llama.suelo);
      if (k === 1 && c.cruce !== 'separados') {
        const cruza = new MetalCaliente(this.mat('--riel', TUBO));
        this.calientes.push({ m: cruza, lado: k, donde: 0.42, turbo: false });
        const zc = -largo * 0.42;
        // Los dos lados pueden no ser iguales: con un solo turbo, una cola empieza en otra parte.
        const otra = this.rutaEscape(c, es, lados[0]!, m);
        const une = (z1: number, z2: number) => g.add(this.malla(new THREE.TubeGeometry(new THREE.LineCurve3(new THREE.Vector3(0, bajo, zc + z1), new THREE.Vector3(otra.cola.x - p.x, corre(otra.boca) - p.y, zc + z2)), 2, gr * 0.85, 12), cruza.material));
        if (c.cruce === 'x') {
          une(0.5, -0.5);
          une(-0.5, 0.5);
        } else une(0, 0);
      }
      this.motor.add(g);
      this.colas.push({ g, tubo: metal, lata, llama, y: new Resorte(9 + k, 0.09), x: new Resorte(7.5 + k, 0.1) });
    });
  }

  private ponerSoplador(c: ConfigMotor, es: readonly CilindroEncendido[], m: Medidas): void {
    if (llevaTurbo(c)) this.ponerTurbos(c, es, m);
    if (llevaCompresor(c)) this.ponerCompresor(c, m);
    // Uno de pistones opuestos no respira sin soplador: lleva uno chico aunque no apriete el aire.
    else if (esOpuesto(c)) this.ponerCompresor({ ...c, compresorTipo: esTriangulo(c) ? 'centrifugo' : 'tornillo', presionBar: 0.1 }, m);
    if (esTriangulo(c)) {
      // Las tres galerías van por dentro del triángulo, junto a las ventanas de la entrada.
      const lata = this.mat('--piece-battery', HIERRO);
      for (const p of this.partes.filter((x) => x.e.puesto === 0)) {
        const caja = this.malla(new THREE.BoxGeometry(m.d * 0.36, m.d * 0.62, m.largo * 0.98), lata);
        caja.position.set(m.d * 0.74, m.h + this.yEntrada(m), -p.grupo.position.z);
        p.grupo.add(caja);
      }
    } else if (esOpuesto(c)) {
      // La galería que reparte el aire a las ventanas de arriba.
      const caja = this.malla(new THREE.BoxGeometry(m.d * 0.4, m.d * 0.62, m.largo * 0.98), this.mat('--piece-battery', HIERRO));
      caja.position.set(-m.d * 0.74, this.yEntrada(m), 0);
      this.motor.add(caja);
    }
  }

  private ponerTurbos(c: ConfigMotor, es: readonly CilindroEncendido[], m: Medidas): void {
    const lata = this.mat('--piece-battery', HIERRO);
    const acero = this.mat('--riel', ACERO);
    const { rt } = this.rutaEscape(c, es, 1, m);
    const dosLados = dosBancadas(c);
    for (let k = 0; k < c.turbos; k++) {
      const g = new THREE.Group();
      const caracol = this.malla(new THREE.TorusGeometry(rt * 0.85, rt * 0.38, 14, 32), lata);
      const boca = this.malla(new THREE.CylinderGeometry(rt * 0.62, rt * 0.55, rt * 0.9, 24, 1, true), acero);
      boca.rotation.x = Math.PI / 2;
      boca.position.z = rt * 0.5;
      const caliente = new MetalCaliente(this.mat('--riel', ACERO));
      this.calientes.push({ m: caliente, lado: dosLados ? k % 2 : 0, donde: 0, turbo: true });
      this.turbos.push({ g, r: new Resorte(17 + 3 * k, 0.07) });
      const turbina = this.malla(new THREE.TorusGeometry(rt * 0.75, rt * 0.34, 14, 32), caliente.material);
      turbina.position.z = -rt * 1.15;
      // El cuerpo del centro, con el eje que une las dos ruedas, y la salida de la turbina.
      const centro = this.malla(juntar([new THREE.CylinderGeometry(rt * 0.44, rt * 0.44, rt * 1.15, 20).rotateX(Math.PI / 2).translate(0, 0, -rt * 0.58), new THREE.CylinderGeometry(rt * 0.8, rt * 0.8, rt * 0.1, 28).rotateX(Math.PI / 2).translate(0, 0, -rt * 0.42), new THREE.CylinderGeometry(rt * 0.8, rt * 0.8, rt * 0.1, 28).rotateX(Math.PI / 2).translate(0, 0, -rt * 0.86)]), acero);
      const rueda = new THREE.Group();
      for (let q = 0; q < 8; q++) {
        const aspa = this.malla(new THREE.BoxGeometry(rt * 0.08, rt * 0.52, rt * 0.3), acero, false);
        aspa.position.y = rt * 0.28;
        const w = new THREE.Group();
        w.rotation.z = (q * Math.PI) / 4;
        aspa.rotation.y = 0.5;
        w.add(aspa);
        rueda.add(w);
      }
      rueda.position.z = rt * 0.45;
      g.add(caracol, boca, turbina, centro, rueda);
      this.turbinas.push(rueda);
      const lado = dosLados ? ladoTurbo(c, k) : 1;
      const enFila = (k - (c.turbos - 1) / 2) * rt * 2.7;
      if (esTriangulo(c)) g.position.set(enFila, m.h / Math.sqrt(3) + m.d * 1.5 + rt, -m.largo * 0.2);
      else if (m.suelto) g.position.set(enFila, this.puntoColector(c, es[0]!, m).y + rt * 0.5, -m.d * 1.6);
      else {
        const t = this.rutaEscape(c, es, lado, m).turbinas[Math.floor(dosLados ? k / 2 : k)]!;
        g.position.set(t.x, t.y, t.z + rt * 1.15);
      }
      this.motor.add(g);
    }
  }

  /** El compresor va atado al cigüeñal con una correa: encima de una V, al costado de uno en línea y en la nariz de una estrella, movido por engranes. */
  private ponerCompresor(c: ConfigMotor, m: Medidas): void {
    const { d } = m;
    const lata = this.mat('--piece-battery', HIERRO);
    const acero = this.mat('--riel', ACERO);
    const oscuro = this.mat('--piece-wheel', HIERRO);
    const centrifugo = c.compresorTipo === 'centrifugo';
    const g = new THREE.Group();
    const frente = m.largo / 2 + d * 0.36;
    // Más grande cuanto más aire tiene que meter.
    const talla = Math.min(1.5, 0.82 + 0.2 * c.presionBar);
    const alto = d * 0.78 * talla;
    const enV = conValle(c);
    const deLado = c.disposicion === 'linea' || (esOpuesto(c) && !m.suelto);
    /** El cigüeñal que lo mueve: con dos, el de arriba. */
    const yPolea = m.h;
    const encima = enH(c) ? m.h + d * 2.6 : enV ? Math.cos((c.anguloV / 2) * RAD) * m.arriba * 0.95 + (c.anguloV < 70 ? d * 1.1 : d * 0.35) : c.disposicion === 'boxer' ? d * 1.3 : 0;
    const donde = new THREE.Vector2(deLado ? -d * 1.35 - alto * 0.5 : 0, m.suelto ? 0 : esOpuesto(c) ? this.yEntrada(m) : c.disposicion === 'linea' ? m.arriba * 0.72 : esRotativo(c) ? m.arriba + alto * 0.62 : encima + alto * 0.12);
    let polea = d * 0.24;
    if (centrifugo) {
      // Un caracol como el del turbo, movido por la correa.
      const rc = d * 0.5 * talla * (m.suelto ? 1.5 : 1);
      // En una V cabe en el valle; en los demás va a un costado.
      if (enV) donde.set(0, encima + rc * 0.35);
      else if (enH(c)) donde.set(0, encima - d * 0.2);
      else if (!m.suelto) donde.set(-d * (deLado ? 1.5 : 1.25), Math.max(donde.y, rc * 1.6));
      const atras = m.suelto ? rc * 0.6 : -rc * 1.25;
      const caracol = new THREE.TorusGeometry(rc * 0.85, rc * 0.36, 14, 36);
      const salida = new THREE.CylinderGeometry(rc * 0.33, rc * 0.36, rc * 1.3, 20).translate(-rc * 0.85, rc * 0.65, 0);
      const cuerpo = this.malla(juntar([caracol, salida]), lata);
      const plato = this.malla(juntar([new THREE.CylinderGeometry(rc * 0.86, rc * 0.86, rc * 0.14, 32).rotateX(Math.PI / 2).translate(0, 0, rc * 0.34), new THREE.CylinderGeometry(rc * 0.34, rc * 0.42, rc * 0.9, 24).rotateX(Math.PI / 2).translate(0, 0, rc * 0.75)]), acero);
      const boca = this.malla(new THREE.CylinderGeometry(rc * 0.62, rc * 0.52, rc * 0.8, 28, 1, true).rotateX(-Math.PI / 2).translate(0, 0, -rc * 0.55), this.mat('--riel', { metalness: 0.6, roughness: 0.3, side: THREE.DoubleSide }));
      const rueda = this.malla(juntar(Array.from({ length: 10 }, (_, q) => new THREE.BoxGeometry(rc * 0.06, rc * 0.44, rc * 0.42).rotateY(0.55).translate(0, rc * 0.29, 0).rotateZ((q * Math.PI) / 5))), acero, false);
      rueda.position.z = -rc * 0.3;
      rueda.userData.vueltas = -7;
      this.rotores.push(rueda);
      for (const x of [cuerpo, plato, boca, rueda]) x.position.z += atras;
      g.add(cuerpo, plato, boca, rueda);
      g.position.set(donde.x, donde.y, frente);
      // En la estrella la boca mira hacia adelante, como en los aviones.
      if (m.suelto) {
        g.rotation.y = Math.PI;
        g.position.z = m.largo / 2 + d * 0.95;
      }
      polea = rc * 0.36;
    } else {
      const largo = Math.max(d, m.largo * (c.compresorTipo === 'lobulos' ? 0.78 : 0.66));
      const p = parRotores(c.compresorTipo === 'lobulos' ? 'lobulos' : 'tornillo', alto * 1.75);
      const [x1, x2] = [-p.p2, p.p1];
      const caja = this.mat('--piece-battery', { transparent: true, opacity: 0.3, depthWrite: false });
      this.bloque.push(caja);
      const holgura = alto * 0.05;
      const [r1, r2] = [{ x: x1, y: 0, r: p.p1 + p.sube }, { x: x2, y: 0, r: p.p2 + p.sube }];
      g.add(this.vidrio(geoAbraza(r1, r2, holgura * 2.4, largo), caja));
      // Las dos tapas, y costillas por encima que sueltan el calor.
      const tapa = (z: number, grueso: number) => geoAbraza(r1, r2, holgura * 3.4, grueso).translate(0, 0, z);
      const techo = p.p1 + p.sube + holgura * 2.4;
      const costillas = Array.from({ length: 7 }, (_, q) => new THREE.BoxGeometry(alto * 1.1, alto * 0.07, largo * 0.022).translate(0, techo, (q - 3) * largo * 0.13));
      g.add(this.malla(juntar([tapa(largo / 2 + alto * 0.05, alto * 0.13), tapa(-largo / 2 - alto * 0.05, alto * 0.13), ...costillas]), lata));
      const pone = (n: number, radio: number, x: number, tuerce: number, vueltas: number, fase: number) => {
        const o = this.malla(geoRotorLobulado(n, radio, p.sube, largo * 0.97, tuerce), acero);
        o.position.x = x;
        o.rotation.z = fase;
        o.userData.vueltas = vueltas;
        this.rotores.push(o);
        g.add(o);
      };
      // El filo de uno entra en el valle del otro; giran al revés, en la proporción de sus filos.
      pone(p.n1, p.p1, x1, p.tuerce, -2, 0);
      pone(p.n2, p.p2, x2, (-p.tuerce * p.n1) / p.n2, (2 * p.n1) / p.n2, Math.PI + Math.PI / p.n2);
      if (c.compresorTipo === 'lobulos') {
        // La toma alta de los arrancones: tres bocas que miran al frente, con sus mariposas.
        const h = alto * 0.62;
        const w = alto * 1.45;
        const f = largo * 0.5;
        const toma = juntar([new THREE.BoxGeometry(w * 0.92, h * 0.4, f).translate(0, techo + h * 0.2, 0), new THREE.CylinderGeometry(h * 0.5, h * 0.5, w, 28, 1).rotateZ(Math.PI / 2).translate(0, techo + h * 0.82, -f * 0.12), new THREE.BoxGeometry(w, h, f * 0.55).translate(0, techo + h * 0.82, f * 0.16)]);
        const bocas = juntar([-1, 0, 1].map((k) => new THREE.CylinderGeometry(h * 0.36, h * 0.36, f * 0.03, 24).rotateX(Math.PI / 2).scale(w * 0.27 / (h * 0.72), 1, 1).translate(k * w * 0.31, techo + h * 0.82, f * 0.44)));
        const mariposas = juntar([-1, 0, 1].map((k) => new THREE.BoxGeometry(w * 0.25, h * 0.05, f * 0.03).translate(k * w * 0.31, techo + h * 0.82, f * 0.455)));
        g.add(this.malla(toma, lata), this.malla(bocas, oscuro, false), this.malla(mariposas, acero, false));
      } else {
        const toma = new THREE.CylinderGeometry(alto * 0.3, alto * 0.36, alto * 0.6, 24).rotateX(-Math.PI / 2 - 0.5).translate(0, techo * 0.75, -largo * 0.5 - alto * 0.12);
        g.add(this.malla(toma, lata));
      }
      g.position.set(donde.x, donde.y, 0);
      donde.x += x1;
      polea = Math.min(p.p1 * 0.95, d * 0.3);
      if (!m.suelto) g.add(this.malla(new THREE.CylinderGeometry(polea * 0.45, polea * 0.55, frente - largo / 2, 16).rotateX(Math.PI / 2).translate(x1, 0, (frente + largo / 2) / 2), acero));
      else g.position.z = m.largo / 2 + largo / 2 + d * 0.35;
      if (deLado) {
        // El aire pasa de lado a la culata.
        const hasta = -d * 0.5;
        const desde = g.position.x + x2 + p.p2;
        const sube = esOpuesto(c) ? 0 : m.arriba * 0.9 + d * 0.35 - donde.y;
        g.add(this.malla(new THREE.BoxGeometry(Math.max(0.05, hasta - desde), alto * 0.3 + Math.abs(sube), largo * 0.8).translate((hasta + desde) / 2 - g.position.x, sube / 2, 0), lata));
      }
    }
    this.motor.add(g);
    if (m.suelto) return;
    // — La correa y sus dos poleas —
    const ancho = d * 0.16 * talla;
    const grande = { x: 0, y: yPolea, r: polea * (centrifugo ? 1.9 : 1.45) };
    const chica = { x: donde.x, y: donde.y, r: polea };
    const correa = this.malla(geoAbraza(grande, chica, d * 0.035, ancho, true), oscuro);
    correa.position.z = frente;
    this.motor.add(correa);
    const poleaDe = (r: number) => {
      const o = new THREE.Group();
      const marca = this.malla(new THREE.BoxGeometry(r * 0.2, r * 0.7, ancho * 0.1), this.mat('--accent'), false);
      marca.position.set(0, r * 0.5, ancho * 0.62);
      o.add(this.malla(juntar([new THREE.CylinderGeometry(r, r, ancho * 1.1, 28).rotateX(Math.PI / 2), new THREE.CylinderGeometry(r * 0.3, r * 0.3, ancho * 1.5, 18).rotateX(Math.PI / 2)]), acero), marca);
      return o;
    };
    const abajo = poleaDe(grande.r);
    abajo.position.z = frente;
    this.giros[0]!.g.add(abajo);
    const arriba = poleaDe(chica.r);
    arriba.position.set(chica.x, chica.y, frente);
    arriba.userData.vueltas = -grande.r / chica.r;
    this.poleas.push(arriba);
    this.motor.add(arriba);
  }

  /** Lo que se está usando en «Manejar»: el lienzo y el motor armado. Mientras tanto se mueve, pero no se dibuja aquí. */
  private prestada: Prestamo | null = null;
  private nitidezPropia = 1;
  /** Presta el lienzo y el motor. Las patas del banco y la transmisión se quedan. */
  prestar(): Prestamo {
    if (this.prestada) return this.prestada;
    this.nitidezPropia = this.renderer.getPixelRatio();
    this.soporte.removeFromParent();
    this.prestada = { renderer: this.renderer, motor: this.soporte, seVe: false, caja: () => this.cajaMotor() };
    return this.prestada;
  }

  /** Todo vuelve a su banco. Después hay que llamar a `medir`. */
  devolver(): void {
    if (!this.prestada) return;
    this.prestada = null;
    const r = this.renderer;
    r.setRenderTarget(null);
    r.setPixelRatio(this.nitidezPropia);
    r.toneMapping = THREE.NeutralToneMapping;
    r.toneMappingExposure = 1;
    r.autoClear = true;
    this.escena.add(this.soporte);
    this.lentos = -120;
  }

  /** Lo que ocupa el motor, sin las colas del escape, medido en su soporte. */
  private cajaMotor(): THREE.Box3 {
    const { soporte } = this;
    const casa = soporte.parent;
    soporte.removeFromParent();
    soporte.updateMatrixWorld(true);
    const caja = new THREE.Box3();
    for (const o of this.motor.children) if (!this.colas.some((k) => k.g === o)) caja.expandByObject(o);
    caja.applyMatrix4(soporte.matrixWorld.clone().invert());
    casa?.add(soporte);
    return caja;
  }

  /** Mirar la transmisión o el motor. Al cambiar, la cámara se acomoda sola. */
  verTren(si: boolean, acomoda = si !== this.conTren, primera = false): void {
    this.conTren = si;
    this.tren.grupo.visible = si;
    for (const o of this.colas) o.g.visible = !si;
    if (!this.tam) return;
    const caja = this.cajaVista();
    const centro = caja.getCenter(new THREE.Vector3());
    this.luz.recibir(this.motor, this.patas, this.tren.grupo);
    this.luz.ajustar(caja, [this.patas, this.soporte, this.tren.grupo]);
    this.orbita.target.set(si ? centro.x : 0, centro.y, si || this.sitioLlama ? centro.z : 0);
    if (acomoda) this.encuadrar(primera);
  }

  /** Con el modo llamas se mira desde atrás, con sitio para el fuego. */
  verLlamas(si: boolean): void {
    this.sitioLlama = si;
    if (this.conTren || !this.bocas.length) return;
    if (si && this.camara.position.z > this.orbita.target.z) this.camara.position.set(this.orbita.target.x + this.tam * 1.7, this.orbita.target.y + this.tam * 0.95, this.orbita.target.z - this.tam * 1.5);
    this.verTren(false, true);
  }

  private cajaVista(): THREE.Box3 {
    this.soporte.updateMatrixWorld(true);
    this.tren.grupo.updateMatrixWorld(true);
    if (this.conTren) return new THREE.Box3().setFromObject(this.tren.grupo);
    const caja = new THREE.Box3().setFromObject(this.patas);
    if (this.alcance) {
      // Lo que barre al girar, esté donde esté ahora.
      const { x, y, z } = this.motor.position;
      const R = this.alcance;
      caja.union(new THREE.Box3(new THREE.Vector3(x - R, y - R, z - R * 0.4), new THREE.Vector3(x + R, y + R, z + R * 0.4)));
    } else caja.union(new THREE.Box3().setFromObject(this.motor));
    if (this.sitioLlama) caja.min.z -= this.radioBoca * 12;
    return caja;
  }

  /** Acerca la cámara hasta que el motor entero llena la vista, sin cambiar desde dónde se mira. */
  private encuadrar(primera: boolean): void {
    const dir = (primera ? new THREE.Vector3(0.85, 0.5, 1) : this.camara.position.clone().sub(this.orbita.target)).normalize();
    const caja = this.cajaVista();
    let lejos = this.tam * 3;
    const p = new THREE.Vector3();
    for (let vuelta = 0; vuelta < 5; vuelta++) {
      this.camara.position.copy(this.orbita.target).addScaledVector(dir, lejos);
      this.camara.near = lejos / 60;
      this.camara.far = lejos * 6;
      this.camara.lookAt(this.orbita.target);
      this.camara.updateProjectionMatrix();
      this.camara.updateMatrixWorld(true);
      let borde = 0;
      for (let i = 0; i < 8; i++) {
        p.set(i & 1 ? caja.max.x : caja.min.x, i & 2 ? caja.max.y : caja.min.y, i & 4 ? caja.max.z : caja.min.z).project(this.camara);
        // La mitad de arriba termina donde empiezan los botones: el centro va más abajo.
        borde = Math.max(borde, Math.abs(p.x) / 0.96, Math.abs(p.y + 1 - this.libre) / (0.9 * this.libre));
      }
      lejos *= Math.max(0.4, borde);
    }
    this.camara.position.copy(this.orbita.target).addScaledVector(dir, lejos);
    this.orbita.minDistance = lejos * 0.25;
    this.orbita.maxDistance = lejos * 2.2;
  }

  /** Una explosión en el escape: `llama`, de 0 a 1, dice cuánta sale ardiendo; el resto es humo. Los lados se turnan y las grandes salen por los dos. */
  petardo(fuerza: number, llama: number): void {
    if (this.conTren || this.trozos) return;
    const n = this.bocas.length;
    if (!n) return;
    this.tocaLado = (this.tocaLado + 1) % n;
    this.bocas.forEach((b, k) => {
      if (k !== this.tocaLado && fuerza < 0.85) return;
      if (llama > 0.03) this.colas[k]?.llama.soltar(Math.min(1, llama));
      this.humoEscape.bocanada(b, this.radioBoca, Math.min(1, fuerza));
    });
  }

  /** Arranca el cilindro que iba subiendo, con lo suyo, y lo deja colgado de su propio centro para que dé vueltas sobre sí mismo. */
  private soltar(): THREE.Object3D {
    const lejos = (q: { e: CilindroEncendido }) => Math.abs(((q.e.inclinacion % 360) + 360) % 360 - 280);
    const p = this.partes.reduce((a, b) => (lejos(b) < lejos(a) ? b : a));
    const va = new THREE.Group();
    new THREE.Box3().setFromObject(p.grupo).getCenter(va.position);
    this.motor.worldToLocal(va.position);
    this.motor.add(va);
    va.updateWorldMatrix(true, false);
    for (const o of [p.grupo, ...p.embolos.flatMap((q) => (q.biela ? [q.piston, q.biela] : [q.piston])), ...(p.valvulas ?? [])]) va.attach(o);
    this.valvulas.quitar(p.e);
    return va;
  }

  /** Vuela en pedazos: los pistones y las bielas salen disparados y sale humo. `suelto`: a una estrella giratoria se le va un cilindro entero, y los demás se quedan. */
  reventar(suelto = false): void {
    if (this.trozos) return;
    this.velar(0, 0, true);
    if (this.alcance) {
      // Los pedazos caen derecho: la estrella se para donde empezó.
      this.grados = 0;
      this.posar();
      this.motor.updateWorldMatrix(true, true);
    }
    const cosas: THREE.Object3D[] = [];
    const uno = suelto && this.alcance ? this.soltar() : null;
    for (const p of uno ? [] : this.partes) {
      cosas.push(...(p.rotor?.sellos ?? []), ...p.embolos.flatMap((q) => (q.biela ? [q.piston, q.biela] : [q.piston])), ...(p.valvulas ?? []));
      if (p.rotor) p.rotor.camaras.malla.visible = false;
    }
    this.trozos = cosas.map((o, i) => {
      this.motor.attach(o);
      const a = i * 2.4;
      const f = this.tam * (0.9 + 0.5 * Math.sin(i * 7.3));
      return { o, v: new THREE.Vector3(Math.cos(a) * f * 0.7, f * (1.3 + 0.4 * Math.sin(i * 3.1)), Math.sin(a) * f * 0.7), w: new THREE.Vector3(Math.sin(i) * 7, Math.cos(i * 2) * 7, Math.sin(i * 3) * 7) };
    });
    // Sale por donde iba: a la izquierda, que es por donde subía.
    if (uno) this.trozos.push({ o: uno, v: new THREE.Vector3(-this.tam * 0.22, this.tam * 1.9, this.tam * 0.12), w: new THREE.Vector3(1.5, 0.8, -6), alto: (this.c?.diametroMm ?? 0) / 170 });
    this.humoEdad = 0;
    const p = this.humo.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) p.setXYZ(i, Math.sin(i * 12.9) * this.tam * 0.25, this.tam * 0.4 + Math.sin(i * 4.1) * this.tam * 0.2, Math.sin(i * 7.7) * this.tam * 0.3);
    p.needsUpdate = true;
    (this.humo.material as THREE.PointsMaterial).size = this.tam * 0.42;
  }

  /** Altura del pistón y ángulo de su biela con el cigüeñal a `a` radianes de su cilindro. */
  private brazo(a: number, s: 1 | -1): { y: number; x: number; m: number; giro: number } {
    const { radio: r, biela: l } = this;
    return { y: r + l - bajaPiston(a, r, l), x: s * r * Math.sin(a), m: r * Math.cos(a), giro: s * Math.asin((r * Math.sin(a)) / l) };
  }

  private posar(): void {
    const c = this.c!;
    for (const x of this.giros) x.g.rotation.z = -x.s * this.grados * RAD;
    if (this.alcance) this.motor.rotation.z = this.numeros.grupo.rotation.z = -this.grados * RAD;
    if (this.trozos) return;
    for (const q of this.embolos) {
      if (!q.biela) continue;
      const b = this.brazo(((((this.grados - q.enciende) % 720) + 720) % 720) * RAD, q.s);
      q.piston.position.y = b.y;
      q.biela.position.set(b.x, b.m, 0);
      q.biela.rotation.z = b.giro;
    }
    for (const p of this.partes) {
      const g = this.grados - p.e.enciende;
      if (p.rotor) {
        const q = poseRotor(g, this.radio);
        const { piston } = p.embolos[0]!;
        piston.position.set(q.x, q.y, 0);
        piston.rotation.z = q.giro;
        // El fuego viaja con la cámara que acaba de encender.
        const va = 180 * RAD - ((((g % 360) + 360) % 360) / 3) * RAD;
        p.fuego.position.set(q.x + this.biela * Math.cos(va), q.y + this.biela * Math.sin(va), 0);
        p.fuego.rotation.z = va;
        continue;
      }
    }
    this.valvulas.posar(c, this.grados, this.rpm, (e) => this.duerme(e));
  }

  private readonly m1 = new THREE.Matrix4();
  private readonly m2 = new THREE.Matrix4();
  private readonly m3 = new THREE.Matrix4();

  /** Las copias de la estela, repartidas por lo que se movió cada pieza en el cuadro. */
  private velar(estela: number, barre: number, calma: boolean): void {
    const v = this.estelas;
    if (!v) return;
    const se = estela > 0.01;
    const entera = this.alcance > 0;
    if (entera) {
      this.giratoria.velar(estela, this.grados, this.lenta, barre, calma);
      for (const m of this.bloque.slice(0, 2)) m.opacity = (this.cerrado ? 1 : 0.16) * (1 - 0.82 * estela);
    }
    for (const m of this.moviles) m.opacity = 1 - estela * (calma ? 1 : 0.62);
    const lista = [v.piston, ...(v.biela ? [v.biela] : []), ...v.giros];
    for (const o of lista) {
      o.visible = se;
      (o.material as THREE.Material).opacity = estela * 0.3;
    }
    if (!se) return;
    const { m1, m2 } = this;
    let i = 0;
    for (let k = 0; k < ESTELA; k++) {
      const g = (this.lenta - ((k + (calma ? 0.5 : Math.random())) / ESTELA) * Math.min(360, barre)) * RAD;
      v.giros.forEach((o, j) => {
        const x = this.giros[j]!;
        o.setMatrixAt(k, m1.makeRotationZ(-x.s * g).setPosition(x.g.position.x, x.g.position.y, 0));
      });
      // Con la estrella girando, cada copia va en el lugar por donde pasó su cilindro.
      const base = entera ? this.m3.makeRotationZ(this.grados * RAD - g) : null;
      for (const p of this.embolos) {
        if (!p.biela) {
          const q = poseRotor(g / RAD - p.enciende, this.radio);
          v.piston.setMatrixAt(i++, m2.multiplyMatrices(p.grupo.matrix, m1.makeRotationZ(q.giro).setPosition(q.x, q.y, 0)));
          continue;
        }
        const b = this.brazo(g - p.enciende * RAD, p.s);
        m2.multiplyMatrices(p.grupo.matrix, m1.makeTranslation(0, b.y, 0));
        v.piston.setMatrixAt(i, base ? m2.premultiply(base) : m2);
        m2.multiplyMatrices(p.grupo.matrix, m1.makeRotationZ(b.giro).setPosition(b.x, b.m, 0));
        v.biela?.setMatrixAt(i, base ? m2.premultiply(base) : m2);
        i++;
      }
    }
    for (const o of lista) o.instanceMatrix.needsUpdate = true;
  }

  /** Mueve el bloque entero alrededor del cigüeñal. */
  private menear(m: Meneo, dt: number): void {
    const { x, y } = this.motor.position;
    const a = m.ladeo * RAD;
    const s = Math.sin(a);
    const c = Math.cos(a);
    this.soporte.rotation.set(m.cabeceo * RAD, 0, a);
    const mx = m.x * this.tam;
    const my = m.y * this.tam;
    this.soporte.position.set(x - (x * c - y * s) + mx, y - (x * s + y * c) + my, 0);
    // Lo colgado: la boca de cada cola se mueve con el bloque y la punta, en sus gomas, tiende a quedarse donde estaba.
    for (const k of this.colas) {
      const p = k.g.position;
      k.g.rotation.x = k.y.paso(dt, (a * p.x + my) * -0.09);
      k.g.rotation.y = k.x.paso(dt, (-a * p.y + mx) * -0.09);
    }
    // Los turbos van en voladizo en su soporte: tiemblan más rápido y más corto que el bloque.
    for (const t of this.turbos) t.g.rotation.z = t.r.paso(dt, a * 0.35) - a * 0.35;
    // Los tacos de goma se aplastan y se estiran: es lo que aguanta al motor.
    for (const g of this.gomas) {
      g.o.scale.y = Math.min(1.6, Math.max(0.5, 1 + (a * g.x + my) / g.alto));
      g.o.rotation.z = -Math.max(-0.3, Math.min(0.3, mx / g.alto));
    }
    this.tren.mecer(a, mx, my);
  }

  cuadro(dtS: number, e: CuadroEscena): void {
    const rps = e.rpm / 60;
    this.rpm = e.rpm;
    if (this.prestada?.seVe === false && !this.trozos) {
      this.lenta = e.grados;
      this.calor.avanzar(dtS, e.calor, (i) => this.partes[i] !== undefined && this.duerme(this.partes[i].e));
      return;
    }
    const lenta = rps > 0 ? Math.min(1, (0.35 + 0.95 * Math.min(1, e.rpm / Math.max(1, this.c?.rpmCorte ?? 7000))) / rps) : 1;
    this.factor = this.lento ? lenta : 1;
    // Grados que da en este cuadro. Pasado un cuarto de vuelta, la pieza ya no se ve: se ve su recorrido.
    const avance = rps * 360 * this.factor * dtS;
    const estela = this.lento || this.trozos ? 0 : this.alcance ? this.giratoria.estela(avance) : THREE.MathUtils.smoothstep(avance, 45, 170);
    if (this.lento) this.lenta += avance;
    else this.lenta = e.grados;
    const barre = Math.min(720, avance);
    // Un punto al azar del recorrido: si fuera siempre el mismo, a 3 600 rpm y 60 cuadros por segundo los pistones se verían quietos (efecto rueda de carreta).
    this.descanso = e.descanso;
    this.numeros.grupo.visible = this.conNumeros && !this.trozos && !(this.alcance && estela > 0.3);
    if (!e.roto) this.grados = this.lenta - (e.calma ? 0.5 : Math.random()) * barre * estela ** 2;
    this.posar();
    this.velar(estela, barre, e.calma);
    this.menear(e.meneo, dtS);
    if (!this.trozos) {
      const seguido = 0.22 * (0.35 + 0.65 * e.gas);
      const dura = cicloGrados(this.c!);
      const cojera = cojeraDe(this.c!);
      const son = this.partes.length;
      this.partes.forEach((p, i) => {
        const g = this.lenta - p.e.enciende;
        const vuelta = Math.floor(g / dura);
        const ciclo = g - vuelta * dura;
        // El mismo golpe que se oye: con un encendido por vuelta, la segunda del par es otro golpe de la lista.
        const llena = dura === 720 ? llenaCiclo(vuelta, i, e.temblor, e.gas) : llenaCiclo(vuelta >> 1, vuelta & 1 ? i + son : i, e.temblor, e.gas, cojera);
        const destello = ciclo < 110 && llena > 0.3 ? (1 - ciclo / 110) * (0.35 + 0.65 * e.gas) : 0;
        const quieto = this.duerme(p.e);
        // Con la estrella girando, cada explosión se ve donde pasa: siempre arriba.
        const arriba = this.alcance ? (((this.grados - p.e.enciende) % 720) + 720) % 720 : 0;
        const o = this.alcance ? (!quieto && e.chispa && e.rpm > 60 && arriba < 90 && llena > 0.3 ? (1 - arriba / 90) * (0.35 + 0.65 * e.gas) : 0) : !quieto && e.chispa && e.rpm > 300 ? destello * (1 - estela) + seguido * estela * (e.calma ? 1 : 0.7 + 0.6 * Math.random()) : 0;
        p.fuego.material.opacity = o;
        p.fuego.visible = o > 0.01;
        this.numeros.pintar(i, quieto || e.calma || !e.chispa || llena < 0.3 || ciclo > 150 ? 0 : Math.min(1, 2.4 * (1 - ciclo / 150)) * (1 - estela), quieto);
        p.rotor?.camaras.pintar(this.grados - p.e.enciende, !quieto && e.chispa && e.rpm > 300, 1 - 0.72 * estela);
      });
    } else {
      for (const t of this.trozos) {
        const piso = (t.alto ?? 0) - this.motor.position.y;
        t.v.y -= this.tam * 3.2 * dtS;
        t.o.position.addScaledVector(t.v, dtS);
        if (t.o.position.y < piso) {
          t.o.position.y = piso;
          t.v.multiplyScalar(0.35);
          t.v.y = Math.abs(t.v.y);
          t.w.multiplyScalar(0.4);
        }
        t.o.rotation.x += t.w.x * dtS;
        t.o.rotation.y += t.w.y * dtS;
        t.o.rotation.z += t.w.z * dtS;
      }
      for (const p of this.partes) p.fuego.visible = false;
    }
    this.humoEdad += dtS;
    const mh = this.humo.material as THREE.PointsMaterial;
    mh.opacity = this.humoEdad < 5 ? 0.35 * (1 - this.humoEdad / 5) : 0;
    this.humo.visible = mh.opacity > 0;
    if (this.humo.visible) {
      const p = this.humo.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) * (1 + dtS * 0.3), p.getY(i) + dtS * this.tam * 0.35, p.getZ(i) * (1 + dtS * 0.3));
      p.needsUpdate = true;
    }
    this.escapar(dtS, e);
    for (const t of this.turbinas) t.rotation.z -= dtS * (1 + 26 * Math.min(1, e.turbo)) * (e.rpm > 50 ? 1 : 0);
    // Si el turbo ya hace el trabajo, el embrague del compresor lo suelta: la polea sigue y los rotores se paran.
    const giran = dtS * rps * this.factor * 2 * Math.PI * this.sentido;
    // El soplador que barre un motor de pistones opuestos no se suelta nunca.
    const sopla = this.c && esOpuesto(this.c) && !llevaCompresor(this.c) ? 1 : e.compresor;
    for (const t of this.rotores) t.rotation.z += giran * sopla * t.userData.vueltas;
    for (const t of this.poleas) t.rotation.z += giran * t.userData.vueltas;
    this.electrico.cuadro(e.electrico, e.bateria);
    if (this.prestada) return;
    this.tren.cuadro({ dtS, rpmMotor: e.rpm, factor: this.factor, calma: e.calma, ...e.tren });
    this.orbita.update();
    this.afinarNitidez(dtS, e.gas < 0.05);
    this.renderer.shadowMap.needsUpdate = this.cuadroN++ % 2 === 0;
    this.renderer.render(this.escena, this.camara);
  }

  /** El calor corre por los tubos, y por la punta salen el humo y las llamas. */
  private escapar(dtS: number, e: CuadroEscena): void {
    const { calor } = this;
    calor.avanzar(dtS, e.calor, (i) => this.partes[i] !== undefined && this.duerme(this.partes[i].e));
    this.metalTubos.forEach((m, i) => m.poner(calor.tubos[i]!));
    for (const k of this.colectores) k.m.ponerEntre(calor.tubos[k.tubo]!, calor.colas[k.lado]!);
    this.colas.forEach((k, i) => {
      k.tubo.poner(calor.colas[i]!);
      k.lata?.ponerPunto(calor.colas[i]!, 0.74, 0.4);
    });
    for (const x of this.calientes) {
      const cola = calor.colas[x.lado];
      if (cola) x.m.ponerPunto(cola, x.donde);
      else if (calor.tubos[0]) x.m.ponerPunto(calor.tubos[0], 1);
    }
    // En cámara lenta, el fuego y el humo también van despacio.
    const dt = dtS * Math.max(0.12, this.factor);
    this.colas.forEach((k, i) => {
      k.llama.sostener(e.fuego);
      k.llama.cuadro(dt, this.camara, !this.conTren && !this.trozos);
      k.llama.grupo.updateWorldMatrix(true, false);
      const b = this.bocas[i]!;
      b.p.setFromMatrixPosition(k.llama.grupo.matrixWorld);
      b.v.set(0, 0, -1).transformDirection(k.llama.grupo.matrixWorld);
    });
    const giro = this.c ? cicloGrados(this.c) : 720;
    const porSeg = ((e.rpm * 6) / giro) * this.partes.length;
    const pulso = porSeg > 14 || e.calma ? 0.5 : Math.sin((this.lenta * this.partes.length * Math.PI) / giro) ** 6 * 1.6;
    this.humoEscape.avanzar(dt, this.conTren || this.trozos ? [] : this.bocas, e.humo, this.radioBoca, pulso);
  }

  /** Si la máquina no alcanza, se baja un poco la nitidez antes que la fluidez. Nunca por debajo de un punto por punto. Rehacer el lienzo también traba: se espera a que sueltes el gas, salvo que ya vaya muy lento. */
  private afinarNitidez(dtS: number, tranquilo: boolean): void {
    this.lentos = dtS > 0.022 ? this.lentos + 1 : Math.max(this.lentos < 0 ? this.lentos + 1 : 0, this.lentos - 2);
    const ahora = this.renderer.getPixelRatio();
    if (this.lentos < (tranquilo ? 40 : 240) || ahora <= 1) return;
    this.lentos = -60;
    this.renderer.setPixelRatio(Math.max(1, ahora * 0.8));
  }
}
