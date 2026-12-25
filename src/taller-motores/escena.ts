// Taller de motores (F21) · el motor en 3D: pistones, bielas, cigüeñal, levas, válvulas, turbos y escape, hechos con las medidas elegidas. Giran a la
// velocidad de verdad, con los mismos grados que se oyen; cuando dan más de un cuarto de vuelta por cuadro dejan estela (motion blur), como los vería el ojo. 1 unidad = 100 mm.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { ConfigMotor } from './modelo';
import { cilindradaCm3 } from './calculo';
import { encendidos, llenaCiclo, type CilindroEncendido } from './encendido';
import { CalorEscape, type EntradaCalor } from './calor';
import type { Humo } from './emisiones';
import { HumoEscape, Llama, MetalCaliente } from './escape-vivo';
import { geoBrida, geoColector, geoTubo, haz, juntar, radioHaz, tramo } from './escape-forma';
import { TrenEnEscena, type CuadroTren } from './escena-tren';
import type { Meneo } from './vibracion';

const RAD = Math.PI / 180;
const MM = 0.01;
/** Copias de cada pieza en la estela. */
const ESTELA = 7;

interface Parte {
  e: CilindroEncendido;
  grupo: THREE.Group;
  piston: THREE.Object3D;
  biela: THREE.Object3D;
  fuego: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  valvulas: [THREE.Object3D, THREE.Object3D];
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
  arriba: number;
  largo: number;
  esRadial: boolean;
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
  bar: number;
  roto: boolean;
  calor: EntradaCalor;
  humo: Humo;
  /** Óxido nitroso saliendo encendido, de 0 a 1. */
  fuego: number;
  tren: Pick<CuadroTren, 'rpmEntra' | 'rpmSale' | 'marcha' | 'roto' | 'latigo'>;
}

/** Cuánto baja el pistón desde arriba, en las mismas unidades que `r` y `l`, con el muñón a `a` radianes del eje del cilindro. */
export function bajaPiston(a: number, r: number, l: number): number {
  return r + l - (r * Math.cos(a) + Math.sqrt(l * l - (r * Math.sin(a)) ** 2));
}

/** Cuánto abre una válvula (0 a 1) a `g` grados del ciclo, con su punto más alto en `centro` y `dura` grados abierta. */
export function abreValvula(g: number, centro: number, dura: number): number {
  const d = Math.abs((((g - centro) % 720) + 1080) % 720 - 360);
  return d < dura / 2 ? Math.cos((Math.PI * d) / dura) ** 2 : 0;
}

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

/** Todo lo de adentro en una sola malla, sin el grupo: así se repite barato. */
function fundir(de: THREE.Object3D): THREE.BufferGeometry {
  de.updateMatrixWorld(true);
  const quita = de.matrixWorld.clone().invert();
  const l: THREE.BufferGeometry[] = [];
  de.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) l.push(m.geometry.clone().applyMatrix4(m.matrixWorld.clone().premultiply(quita)));
  });
  const junta = mergeGeometries(l);
  for (const g of l) g.dispose();
  return junta;
}

export class EscenaMotor {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly escena = new THREE.Scene();
  private readonly camara = new THREE.PerspectiveCamera(36, 1, 0.1, 200);
  private readonly orbita: OrbitControls;
  /** Lo que se sacude: gira alrededor del cigüeñal sobre sus soportes de goma. */
  private readonly soporte = new THREE.Group();
  private readonly patas = new THREE.Group();
  private motor = new THREE.Group();
  private readonly tren = new TrenEnEscena();
  private conTren = false;
  private sitioLlama = false;
  private estelas: { piston: THREE.InstancedMesh; biela: THREE.InstancedMesh; ciguenal: THREE.InstancedMesh } | null = null;
  private moviles: THREE.MeshStandardMaterial[] = [];
  private ciguenal = new THREE.Group();
  private partes: Parte[] = [];
  private levas: THREE.Object3D[] = [];
  private turbinas: THREE.Object3D[] = [];
  private rotores: THREE.Object3D[] = [];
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
  private bocas: { p: THREE.Vector3; v: THREE.Vector3 }[] = [];
  private radioBoca = 0.3;
  private tocaLado = 0;
  /** Lo del motor anterior: se tira cuando el nuevo ya está listo, para no volver a compilar lo mismo. */
  private viejos: { dispose(): void }[] = [];
  private cuadroN = 0;
  private lentos = 0;
  private bloque: THREE.Material[] = [];
  private trozos: Trozo[] | null = null;
  private humo: THREE.Points;
  private humoEdad = 9;
  private grados = 0;
  /** Grados del dibujo sin el salto de la estela. */
  private lenta = 0;
  private c: ConfigMotor | null = null;
  private radio = 0;
  private biela = 1;
  private tam = 0;
  private cerrado = false;
  /** Cámara lenta: el dibujo gira como mucho a algo más de una vuelta por segundo. */
  lento = false;
  /** Por cuánto se está frenando el dibujo ahora mismo (1 = velocidad real). */
  factor = 1;

  constructor(lienzo: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas: lienzo, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.shadowMap.enabled = true;
    this.escena.add(new THREE.HemisphereLight(0xffffff, 0x77808a, 1.7));
    const sol = new THREE.DirectionalLight(0xffffff, 2.4);
    sol.position.set(14, 22, 16);
    sol.castShadow = true;
    sol.shadow.mapSize.set(1024, 1024);
    Object.assign(sol.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, far: 80 });
    this.escena.add(sol);
    const piso = new THREE.Mesh(new THREE.CircleGeometry(60, 48), new THREE.ShadowMaterial({ opacity: 0.18 }));
    piso.rotation.x = -Math.PI / 2;
    piso.name = 'piso';
    piso.receiveShadow = true;
    this.soporte.add(this.motor);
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
    return new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.15, forceSinglePass: true, ...extra });
  }

  medir(ancho: number, alto: number): void {
    if (ancho < 2 || alto < 2) return;
    this.humoEscape.medir(alto * this.renderer.getPixelRatio() * 0.5);
    this.renderer.setSize(ancho, alto, false);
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
    this.soporte.position.set(0, 0, 0);
    this.soporte.rotation.set(0, 0, 0);
    this.soporte.updateMatrixWorld(true);
    this.trozos = null;
    this.humoEdad = 9;
    this.levas = [];
    this.turbinas = [];
    this.rotores = [];
    this.colas = [];
    this.metalTubos = [];
    this.colectores = [];
    this.turbos = [];
    this.gomas = [];
    this.calientes = [];
    this.bloque = [];
    const es = encendidos(c);
    const d = c.diametroMm * MM;
    const r = (c.carreraMm * MM) / 2;
    const l = r * 2 * 1.65;
    const esRadial = c.disposicion === 'radial';
    // En estrella los cilindros no caben tan cerca del eje: se alejan hasta que no se pisan.
    const aleja = esRadial ? Math.max(0, d * 0.62 / Math.sin(Math.PI / (c.cilindros > 9 ? c.cilindros / 2 : c.cilindros)) - l) : 0;
    const L = l + aleja;
    const altoP = Math.max(d * 0.5, 0.25);
    const arriba = r + L;
    const paso = d * 1.18;
    const puestos = Math.max(...es.map((e) => e.puesto)) + 1;
    const largo = puestos * paso;
    const z = (p: number, b: number) => (p - (puestos - 1) / 2) * paso + (c.disposicion === 'boxer' || c.disposicion === 'v' ? (b ? 0.11 : -0.11) * d : 0);
    const acero = this.mat('--riel', { metalness: 0.6, roughness: 0.35 });
    const oscuro = this.mat('--piece-wheel', { metalness: 0.4 });
    const claro = this.mat('--piece-wing');
    const naranja = this.mat('--piece-motor');
    const munon = this.mat('--riel', { metalness: 0.6, roughness: 0.35 });
    const brazos = this.mat('--piece-wheel', { metalness: 0.4 });
    this.moviles = [claro, naranja, munon, brazos];
    // Siempre «transparentes», aunque se vean macizas: pasar de una cosa a la otra al subir de vueltas obligaba a compilar y el dibujo se trababa.
    for (const m of this.moviles) m.transparent = true;
    const tapa = this.mat('--piece-motor', { transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide });
    const camisa = this.mat('--piece-structure', { transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide });
    this.bloque.push(tapa, camisa);
    // — Cigüeñal —
    this.ciguenal = new THREE.Group();
    const radioPin = Math.max(0.12, d * 0.2);
    const pines = new Set<string>();
    for (const e of es) {
      const a = (e.inclinacion - e.enciende) * RAD;
      const zz = z(e.puesto, e.bancada);
      const clave = `${e.puesto}:${Math.round(e.enciende - e.inclinacion + 720) % 360}`;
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
      this.ciguenal.add(g);
    }
    const eje = this.malla(new THREE.CylinderGeometry(radioPin * 1.1, radioPin * 1.1, largo + d * 0.9, 20), acero);
    eje.rotation.x = Math.PI / 2;
    const radioVol = Math.min(arriba * 0.75, r * 1.5 + 0.25 + 0.02 * c.volanteKg);
    const volante = this.malla(new THREE.CylinderGeometry(radioVol, radioVol, 0.08 + 0.012 * c.volanteKg, 40), oscuro);
    volante.rotation.x = Math.PI / 2;
    volante.position.z = -largo / 2 - d * 0.42;
    const marca = this.malla(new THREE.BoxGeometry(radioVol * 0.16, radioVol * 0.6, 0.02), this.mat('--accent'));
    marca.position.set(0, radioVol * 0.6, volante.position.z - 0.05 - 0.006 * c.volanteKg);
    this.ciguenal.add(eje, volante, marca);
    this.motor.add(this.ciguenal);
    const geoCiguenal = fundir(this.ciguenal);
    // — Cilindros —
    const rVal = d * 0.17;
    const bronce = this.mat('--piece-battery', { metalness: 0.5, roughness: 0.3, side: THREE.DoubleSide });
    const altoCamisa = r * 2 + altoP * 1.1;
    this.partes = es.map((e) => {
      const g = new THREE.Group();
      g.rotation.z = -e.inclinacion * RAD;
      g.position.z = z(e.puesto, e.bancada);
      const piston = new THREE.Group();
      const cuerpo = this.malla(new THREE.CylinderGeometry(d * 0.485, d * 0.485, altoP, 32), claro);
      piston.add(cuerpo);
      for (let k = 0; k < 2; k++) {
        const aro = this.malla(new THREE.TorusGeometry(d * 0.486, d * 0.013, 6, 32), oscuro, false);
        aro.rotation.x = Math.PI / 2;
        aro.position.y = altoP * (0.34 - k * 0.13);
        piston.add(aro);
      }
      const biela = new THREE.Group();
      const vara = this.malla(new THREE.BoxGeometry(radioPin * 0.95, L, d * 0.13), naranja);
      vara.position.y = L / 2;
      const ojo = this.malla(new THREE.CylinderGeometry(radioPin * 1.5, radioPin * 1.5, d * 0.17, 20), naranja);
      ojo.rotation.x = Math.PI / 2;
      const ojo2 = this.malla(new THREE.CylinderGeometry(radioPin * 1, radioPin * 1, d * 0.17, 18), naranja);
      ojo2.rotation.x = Math.PI / 2;
      ojo2.position.y = L;
      biela.add(vara, ojo, ojo2);
      const cam = this.vidrio(new THREE.CylinderGeometry(d * 0.53, d * 0.53, altoCamisa, 32, 1, true), camisa);
      const pistonArriba = arriba + altoP * 0.5;
      cam.position.y = pistonArriba + 0.05 - altoCamisa / 2;
      const techo = pistonArriba + d * 0.07;
      const culata = this.vidrio(new THREE.BoxGeometry(d * 1.12, d * 0.5, paso * 0.98), tapa);
      culata.position.y = techo + d * 0.27;
      const fuego = new THREE.Mesh(new THREE.SphereGeometry(d * 0.42, 16, 10), new THREE.MeshBasicMaterial({ color: this.mat('--flujo-combustible').color, transparent: true, opacity: 0, depthWrite: false }));
      fuego.scale.y = 0.55;
      fuego.position.y = techo - d * 0.02;
      const valvula = (lado: number, m: THREE.Material) => {
        // De 2 a 5 por cilindro; con las impares, la de más es de admisión.
        const cuantas = lado === -fuera ? Math.ceil(c.valvulas / 2) : Math.floor(c.valvulas / 2);
        const rv = rVal * (cuantas === 1 ? 1.15 : cuantas === 2 ? 0.92 : 0.7);
        const haz = new THREE.Group();
        for (let q = 0; q < cuantas; q++) {
          const zv = (q - (cuantas - 1) / 2) * rv * 2.2;
          const plato = new THREE.Mesh(new THREE.CylinderGeometry(rv * 0.5, rv, d * 0.06, 16));
          const vastago = new THREE.Mesh(new THREE.CylinderGeometry(rv * 0.17, rv * 0.17, d * 0.62, 8));
          plato.position.z = zv;
          vastago.position.set(0, d * 0.31, zv);
          haz.add(plato, vastago);
        }
        const v = this.unaSola(haz, m);
        v.position.set(lado * d * 0.23, techo, 0);
        v.userData.y = techo;
        g.add(v);
        return v;
      };
      // El escape sale hacia afuera; en la bancada izquierda, por el lado contrario.
      const fuera = e.bancada === 0 && c.disposicion !== 'linea' && !esRadial ? -1 : 1;
      const valvulas: [THREE.Object3D, THREE.Object3D] = [valvula(-fuera, this.mat('--aire-1')), valvula(fuera, this.mat('--forma-herramienta', { color: this.mat('--force-thrust').color }))];
      for (const lado of [-1, 1]) {
        // Cada válvula con su leva: la punta la empuja cuando abre.
        const haz = new THREE.Group();
        const base = this.malla(new THREE.CylinderGeometry(rVal * 0.75, rVal * 0.75, paso * 0.2, 18), acero, false);
        base.rotation.x = Math.PI / 2;
        const alza = Math.min(d * 0.25, c.levaAlzadaMm * MM * 1.4);
        const punta = this.malla(new THREE.CylinderGeometry(rVal * 0.34, rVal * 0.34, paso * 0.2, 12), acero, false);
        punta.rotation.x = Math.PI / 2;
        punta.position.y = -(rVal * 0.4 + alza);
        const lomo = this.malla(new THREE.BoxGeometry(rVal * 0.9, rVal * 0.5 + alza, paso * 0.2), acero, false);
        lomo.position.y = -(rVal * 0.2 + alza * 0.5);
        haz.add(base, punta, lomo);
        const leva = this.unaSola(haz, acero);
        leva.position.set(lado * d * 0.23, techo + d * 0.62 + rVal * 0.8, 0);
        const centro = lado === fuera ? 360 - c.levaSeparacionGrados : 360 + c.levaSeparacionGrados;
        leva.userData = { enciende: e.enciende, centro };
        this.levas.push(leva);
        g.add(leva);
      }
      if (c.toma === 'trompetas' && c.aspiracion === 'natural') {
        const boca = this.malla(new THREE.CylinderGeometry(d * 0.24, d * 0.13, d * 0.75, 20, 1, true), bronce, false);
        boca.position.set(-fuera * d * 0.62, techo + d * 0.5, 0);
        boca.rotation.z = fuera * 0.45;
        g.add(boca);
      }
      // — Tubo de escape de este cilindro —
      const metal = new MetalCaliente(this.mat('--riel', { metalness: 0.45, roughness: 0.36, side: THREE.DoubleSide }));
      this.metalTubos.push(metal);
      const sale = new THREE.Vector3(fuera * d * 0.5, techo + d * 0.12, 0);
      const medio = sale.clone().add(new THREE.Vector3(fuera * d * (0.5 + (c.tubosParejos ? 0 : 0.12 * (e.puesto % 3))), d * 0.03, 0));
      const aqui = (p: THREE.Vector3) => p.sub(g.position).applyAxisAngle(new THREE.Vector3(0, 0, 1), e.inclinacion * RAD);
      const medidas = { d, arriba, largo, esRadial };
      const puntos = [sale, medio];
      let gr = Math.max(0.09, Math.min(d * 0.2, c.escapeDiametroMm * MM * 0.28));
      if (esRadial) {
        const local = aqui(this.puntoColector(c, e, medidas));
        puntos.push(local.clone().lerp(medio, 0.35), local);
      } else {
        // Baja a su lugar en el haz, corre derecho junto a los otros y entra en el colector. El de atrás va arriba; los de adelante pasan por debajo.
        const lado = c.disposicion === 'linea' ? 1 : e.bancada ? 1 : -1;
        const ruta = this.rutaEscape(c, es, lado, medidas);
        gr = ruta.r;
        const suyos = es.filter((x) => c.disposicion === 'linea' || (x.bancada ? 1 : -1) === lado).sort((a, b) => b.puesto - a.puesto);
        const h = ruta.tubos[suyos.findIndex((x) => x.numero === e.numero)]!;
        const zP = g.position.z;
        const zc = ruta.boca.z;
        for (const zz of [Math.min(zP - d * 0.12, Math.max(zc + d * 0.42, zP - d * 0.75)), zc + d * 0.1, zc - gr * 0.9]) puntos.push(aqui(new THREE.Vector3(ruta.boca.x + h.x, ruta.boca.y + h.y, zz)));
      }
      const tubo = this.malla(juntar([geoTubo(puntos, gr, 36), geoBrida(sale, new THREE.Vector3(1, 0, 0), Math.min(gr * 1.55, d * 0.3), d * 0.07, 0)]), metal.material);
      g.add(piston, biela, cam, culata, fuego, tubo);
      this.motor.add(g);
      return { e, grupo: g, piston, biela, fuego, valvulas };
    });
    this.ponerEstelas(this.partes[0]!, geoCiguenal);
    // — Cárter —
    if (!esRadial) {
      const carter = this.vidrio(new THREE.BoxGeometry((r + radioPin) * 2.5, (r + radioPin) * 2.3, largo + d * 0.25), tapa);
      this.motor.add(carter);
    } else {
      const carter = this.vidrio(new THREE.CylinderGeometry(r * 1.6 + 0.2, r * 1.6 + 0.2, largo, 40), tapa);
      carter.rotation.x = Math.PI / 2;
      this.motor.add(carter);
    }
    const lados = esRadial ? [] : [...new Set(es.map((e) => (c.disposicion === 'linea' ? 1 : e.bancada ? 1 : -1)))];
    this.calor.configurar(es.map((e) => (esRadial ? 9 : lados.indexOf(c.disposicion === 'linea' ? 1 : e.bancada ? 1 : -1))), lados.length, nuevo);
    this.ponerEscape(c, es, lados, { d, arriba, largo, esRadial });
    this.ponerSoplador(c, es, { d, arriba, largo, esRadial });
    this.radio = r;
    this.biela = L;
    this.verCerrado(this.cerrado);
    const caja = new THREE.Box3().setFromObject(this.motor);
    // Sobre un banco: el cárter queda en alto aunque el escape no lo levante.
    const bajoCarter = esRadial ? -arriba : -(r + radioPin) * 1.15;
    this.motor.position.y = Math.max(-caja.min.y + d * 0.06, d * 0.5 - bajoCarter);
    const centro = caja.getCenter(new THREE.Vector3());
    this.motor.position.z = -centro.z;
    this.motor.position.x = -centro.x;
    if (esRadial) for (const b of this.bocas) b.p.add(this.motor.position);
    const tam = caja.getSize(new THREE.Vector3());
    const mide = Math.hypot(tam.x, tam.y, tam.z) / 2;
    const cambio = !antes || Math.abs(mide / this.tam - 1) > 0.12 || antes.disposicion !== c.disposicion || antes.nitrosoHp > 0 !== c.nitrosoHp > 0;
    this.tam = mide;
    this.ponerPatas(esRadial, bajoCarter, (r + radioPin) * 0.95, largo * 0.38, d, paso);
    this.tren.construir(c, -largo / 2 - d * 0.5 - 0.006 * c.volanteKg, (t, x) => this.mat(t, x));
    // La caja sigue el eje del motor. Las ruedas llegan más abajo que el banco: el piso baja con ellas.
    this.tren.grupo.position.copy(this.motor.position);
    this.escena.add(this.tren.grupo);
    this.ponerBotella(c, tam.x / 2, tam.z / 2);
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

  /** Las piezas que se mueven, repetidas y casi transparentes: juntas pintan el recorrido de un cuadro. */
  private ponerEstelas(una: Parte, ciguenal: THREE.BufferGeometry): void {
    const [claro, naranja, , brazos] = this.moviles as [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];
    const haz = (g: THREE.BufferGeometry, m: THREE.MeshStandardMaterial, n: number) => {
      const velo = m.clone();
      Object.assign(velo, { transparent: true, depthWrite: false, opacity: 0 });
      const o = new THREE.InstancedMesh(g, velo, n);
      o.frustumCulled = false;
      o.visible = false;
      this.motor.add(o);
      return o;
    };
    const n = this.partes.length * ESTELA;
    this.estelas = { piston: haz(fundir(una.piston), claro, n), biela: haz(fundir(una.biela), naranja, n), ciguenal: haz(ciguenal, brazos, ESTELA) };
  }

  /** El banco: patas fijas con tacos de goma. Contra ellas se ve cuánto se mueve el bloque. */
  private ponerPatas(esRadial: boolean, bajo: number, x: number, z: number, d: number, paso: number): void {
    const pata = this.mat('--piece-wheel', { metalness: 0.4 });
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
    else for (const sx of [-1, 1]) for (const sz of [-1, 1]) pone(m.x + sx * x, m.z + sz * z, m.y + bajo);
  }

  private puntoColector(c: ConfigMotor, e: CilindroEncendido, m: Medidas): THREE.Vector3 {
    if (m.esRadial) {
      const a = (e.inclinacion + 180 / (c.cilindros > 9 ? c.cilindros / 2 : c.cilindros)) * RAD;
      return new THREE.Vector3(Math.sin(a) * m.arriba, Math.cos(a) * m.arriba, -m.d * 0.9);
    }
    const lado = c.disposicion === 'linea' ? 1 : e.bancada ? 1 : -1;
    const abre = c.disposicion === 'v' ? Math.sin((c.anguloV / 2) * RAD) * m.arriba * 0.75 : c.disposicion === 'boxer' ? m.arriba * 0.72 : 0;
    return new THREE.Vector3(lado * (abre + m.d * 1.35), c.disposicion === 'boxer' ? -m.d * 1.05 : m.d * 0.1, -m.largo * 0.5 - m.d * 0.25);
  }

  private rutaEscape(c: ConfigMotor, es: readonly CilindroEncendido[], lado: number, m: Medidas): RutaEscape {
    const enLinea = c.disposicion === 'linea';
    const n = enLinea ? es.length : es.filter((e) => (e.bancada ? 1 : -1) === lado).length;
    const r = Math.max(0.09, Math.min(m.d * 0.2, c.escapeDiametroMm * MM * 0.28));
    const tubos = haz(n, r);
    const R = radioHaz(tubos, r);
    const boca = this.puntoColector(c, { ...es[0]!, bancada: lado > 0 ? 1 : 0 }, m);
    boca.x += lado * Math.max(0, R - m.d * 0.4);
    const cuantos = c.aspiracion !== 'turbo' ? 0 : enLinea ? c.turbos : Array.from({ length: c.turbos }, (_, k) => (k % 2 ? 1 : -1)).filter((s) => s === lado).length;
    // Del tamaño que pide el aire de este motor, repartido entre los turbos.
    const rt = (0.32 + 0.0075 * c.turboTamano) * Math.cbrt(cilindradaCm3(c) / Math.max(1, c.turbos) / 2000) ** 0.9;
    const cola = c.escapeDiametroMm * MM * 0.5;
    const sale = cuantos ? Math.min(cola, rt * 0.32) : cola;
    const cono = Math.min(m.d * 1.7, Math.max(m.d * 0.55, 2.4 * Math.abs(R - sale)));
    const fin = boca.clone().setZ(boca.z - cono);
    // El codo sube por fuera y entra de lado al caracol: el gas hace girar la turbina.
    const alto = Math.max(rt * 1.95, R + rt * 1.35);
    const turbinas = Array.from({ length: cuantos }, (_, k) => new THREE.Vector3(fin.x + lado * rt * 0.75, fin.y + alto + k * rt * 2.75, fin.z - sale * 1.7));
    return { boca, tubos, r, sale, cono, rt, turbinas, cola: cuantos ? turbinas[0]!.clone().setZ(turbinas[0]!.z - rt * 0.3) : fin };
  }

  private ponerEscape(c: ConfigMotor, es: CilindroEncendido[], lados: readonly number[], m: Medidas): void {
    this.radioBoca = Math.max(0.12, c.escapeDiametroMm * MM * (m.esRadial ? 0.3 : 0.5));
    // En estrella no hay cola: cada tubo sopla solo. Humean unos pocos, repartidos.
    this.bocas = m.esRadial ? es.filter((_, i) => i % Math.ceil(es.length / 4) === 0).map((e) => ({ p: this.puntoColector(c, e, m), v: new THREE.Vector3(0, 0, -1) })) : lados.map(() => ({ p: new THREE.Vector3(), v: new THREE.Vector3() }));
    if (m.esRadial) return;
    const gr = c.escapeDiametroMm * MM * 0.5;
    const largo = Math.min(9, 1 + c.escapeLargoM * 1.6);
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
      const caliente = new MetalCaliente(this.mat('--riel', { metalness: 0.45, roughness: 0.36, side: THREE.DoubleSide }));
      const colector = this.malla(juntar(piezas), caliente.material);
      colector.position.copy(boca);
      this.motor.add(colector);
      this.colectores.push({ m: caliente, tubo: es.findIndex((e) => c.disposicion === 'linea' || (e.bancada ? 1 : -1) === lado), lado: k });
      // — La cola —
      const p = ruta.cola;
      const bajo = Math.min(boca.y, 0) - m.d * 0.25 - p.y;
      const metal = new MetalCaliente(this.mat('--riel', { metalness: 0.45, roughness: 0.36, side: THREE.DoubleSide }));
      // Todo cuelga de la boca del colector: de ahí se mece.
      const g = new THREE.Group();
      g.position.copy(p);
      const baja = Math.max(largo * 0.24, Math.min(largo * 0.45, Math.abs(bajo) * 0.9));
      const puntos = [new THREE.Vector3(0, 0, gr * 0.2), new THREE.Vector3(0, 0, -gr * 0.9), new THREE.Vector3(0, bajo, -baja), new THREE.Vector3(0, bajo, -largo * 0.6), new THREE.Vector3(0, bajo, -largo)];
      const tubos = [geoTubo(puntos, gr, 48, 16)];
      // El segundo turbo de este lado suelta su gas en la misma cola.
      for (const t of turbinas.slice(1)) {
        const y = t.y - p.y;
        tubos.push(tramo(geoTubo([new THREE.Vector3(0, y, 0), new THREE.Vector3(0, y, -rt * 0.9), new THREE.Vector3(0, y * 0.5, -rt * 1.5), new THREE.Vector3(0, 0, -gr * 1.1), new THREE.Vector3(0, -gr * 0.4, -gr * 1.3)], gr * 0.85), 0, 0.1));
      }
      g.add(this.malla(juntar(tubos), metal.material));
      let lata: MetalCaliente | null = null;
      if (c.silenciador > 0) {
        lata = new MetalCaliente(this.mat('--piece-wheel', { metalness: 0.4 }));
        const s = this.malla(new THREE.CylinderGeometry(gr * (1.4 + c.silenciador / 90), gr * (1.4 + c.silenciador / 90), largo * (0.12 + c.silenciador / 400), 24), lata.material);
        s.rotation.x = Math.PI / 2;
        s.position.set(0, bajo, -largo * 0.74);
        g.add(s);
      }
      const llama = new Llama(gr);
      llama.grupo.position.set(0, bajo, -largo);
      g.add(llama.grupo);
      this.patas.add(llama.suelo);
      if (k === 1 && c.cruce !== 'separados') {
        const cruza = new MetalCaliente(this.mat('--riel', { metalness: 0.45, roughness: 0.36, side: THREE.DoubleSide }));
        this.calientes.push({ m: cruza, lado: k, donde: 0.42, turbo: false });
        const zc = -largo * 0.42;
        // Los dos lados pueden no ser iguales: con un solo turbo, una cola empieza en otra parte.
        const otra = this.rutaEscape(c, es, lados[0]!, m).cola;
        const une = (z1: number, z2: number) => g.add(this.malla(new THREE.TubeGeometry(new THREE.LineCurve3(new THREE.Vector3(0, bajo, zc + z1), new THREE.Vector3(otra.x - p.x, bajo, zc + z2)), 2, gr * 0.85, 12), cruza.material));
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
    if (c.aspiracion === 'natural') return;
    const lata = this.mat('--piece-battery', { metalness: 0.3 });
    const acero = this.mat('--riel', { metalness: 0.6, roughness: 0.3 });
    if (c.aspiracion === 'turbo') {
      const { rt } = this.rutaEscape(c, es, 1, m);
      const dosLados = c.disposicion === 'v' || c.disposicion === 'boxer';
      for (let k = 0; k < c.turbos; k++) {
        const g = new THREE.Group();
        const caracol = this.malla(new THREE.TorusGeometry(rt * 0.85, rt * 0.38, 14, 32), lata);
        const boca = this.malla(new THREE.CylinderGeometry(rt * 0.62, rt * 0.55, rt * 0.9, 24, 1, true), acero);
        boca.rotation.x = Math.PI / 2;
        boca.position.z = rt * 0.5;
        const caliente = new MetalCaliente(this.mat('--riel', { metalness: 0.4 }));
        this.calientes.push({ m: caliente, lado: dosLados && c.disposicion !== 'linea' ? k % 2 : 0, donde: 0, turbo: true });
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
        const lado = dosLados ? (k % 2 ? 1 : -1) : 1;
        if (m.esRadial) g.position.set(0, this.puntoColector(c, es[0]!, m).y + rt * 0.5, -m.d * 1.6);
        else {
          const t = this.rutaEscape(c, es, lado, m).turbinas[Math.floor(dosLados ? k / 2 : k)]!;
          g.position.set(t.x, t.y, t.z + rt * 1.15);
        }
        this.motor.add(g);
      }
      return;
    }
    // Compresor: una caja con dos rotores encima del motor.
    const g = new THREE.Group();
    const largo = Math.max(m.d, m.largo * 0.75);
    const alto = m.d * 0.75;
    const caja = this.mat('--piece-battery', { transparent: true, opacity: 0.3, depthWrite: false });
    this.bloque.push(caja);
    g.add(this.vidrio(new THREE.BoxGeometry(alto * 1.9, alto, largo), caja));
    for (const s of [-1, 1]) {
      const rotor = new THREE.Group();
      for (let q = 0; q < 3; q++) {
        const aspa = this.malla(new THREE.BoxGeometry(alto * 0.16, alto * 0.44, largo * 0.9), acero, false);
        aspa.position.y = alto * 0.2;
        const w = new THREE.Group();
        w.rotation.z = (q * 2 * Math.PI) / 3 + (s > 0 ? Math.PI / 3 : 0);
        w.add(aspa);
        rotor.add(w);
      }
      rotor.position.x = s * alto * 0.42;
      rotor.userData.s = s;
      this.rotores.push(rotor);
      g.add(rotor);
    }
    const toma = this.malla(new THREE.CylinderGeometry(alto * 0.42, alto * 0.5, alto * 0.5, 24), lata);
    toma.position.y = alto * 0.72;
    g.add(toma);
    const base = c.disposicion === 'v' ? Math.cos((c.anguloV / 2) * RAD) * m.arriba * 0.95 + (c.anguloV < 70 ? m.d * 1.1 : m.d * 0.35) : c.disposicion === 'boxer' ? m.d * 1.3 : 0;
    g.position.set(c.disposicion === 'linea' ? -m.d * 1.6 : 0, c.disposicion === 'linea' ? m.arriba * 0.9 : m.esRadial ? 0 : base, m.esRadial ? m.d * 1.3 : 0);
    this.motor.add(g);
  }

  /** Mirar la transmisión o el motor. Al cambiar, la cámara se acomoda sola. */
  verTren(si: boolean, acomoda = si !== this.conTren, primera = false): void {
    this.conTren = si;
    this.tren.grupo.visible = si;
    for (const o of this.colas) o.g.visible = !si;
    if (!this.tam) return;
    const centro = this.cajaVista().getCenter(new THREE.Vector3());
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
    const caja = new THREE.Box3().setFromObject(this.motor).union(new THREE.Box3().setFromObject(this.patas));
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
        borde = Math.max(borde, Math.abs(p.x) / 0.96, Math.abs(p.y) / 0.84);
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

  /** Vuela en pedazos: los pistones y las bielas salen disparados y sale humo. */
  reventar(): void {
    if (this.trozos) return;
    this.velar(0, 0, true);
    const cosas: THREE.Object3D[] = [];
    for (const p of this.partes) cosas.push(p.piston, p.biela, p.valvulas[0], p.valvulas[1]);
    this.trozos = cosas.map((o, i) => {
      this.motor.attach(o);
      const a = i * 2.4;
      const f = this.tam * (0.9 + 0.5 * Math.sin(i * 7.3));
      return { o, v: new THREE.Vector3(Math.cos(a) * f * 0.7, f * (1.3 + 0.4 * Math.sin(i * 3.1)), Math.sin(a) * f * 0.7), w: new THREE.Vector3(Math.sin(i) * 7, Math.cos(i * 2) * 7, Math.sin(i * 3) * 7) };
    });
    this.humoEdad = 0;
    const p = this.humo.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) p.setXYZ(i, Math.sin(i * 12.9) * this.tam * 0.25, this.tam * 0.4 + Math.sin(i * 4.1) * this.tam * 0.2, Math.sin(i * 7.7) * this.tam * 0.3);
    p.needsUpdate = true;
    (this.humo.material as THREE.PointsMaterial).size = this.tam * 0.42;
  }

  /** Altura del pistón y ángulo de su biela con el cigüeñal a `a` radianes de su cilindro. */
  private brazo(a: number): { y: number; x: number; m: number; giro: number } {
    const { radio: r, biela: l } = this;
    return { y: r + l - bajaPiston(a, r, l), x: r * Math.sin(a), m: r * Math.cos(a), giro: Math.asin((r * Math.sin(a)) / l) };
  }

  private posar(): void {
    const c = this.c!;
    this.ciguenal.rotation.z = -this.grados * RAD;
    if (this.trozos) return;
    const alzada = c.levaAlzadaMm * MM * 1.4;
    for (const p of this.partes) {
      const ciclo = (((this.grados - p.e.enciende) % 720) + 720) % 720;
      const b = this.brazo(ciclo * RAD);
      p.piston.position.y = b.y;
      p.biela.position.set(b.x, b.m, 0);
      p.biela.rotation.z = b.giro;
      const esc = abreValvula(ciclo, 360 - c.levaSeparacionGrados, c.levaDuracionGrados);
      const adm = abreValvula(ciclo, 360 + c.levaSeparacionGrados, c.levaDuracionGrados);
      p.valvulas[0].position.y = p.valvulas[0].userData.y - adm * alzada;
      p.valvulas[1].position.y = p.valvulas[1].userData.y - esc * alzada;
    }
    for (const v of this.levas) {
      const ciclo = this.grados - v.userData.enciende - v.userData.centro;
      v.rotation.z = (-ciclo / 2) * RAD;
    }
  }

  private readonly m1 = new THREE.Matrix4();
  private readonly m2 = new THREE.Matrix4();

  /** Las copias de la estela, repartidas por lo que se movió cada pieza en el cuadro. */
  private velar(estela: number, barre: number, calma: boolean): void {
    const v = this.estelas;
    if (!v) return;
    const se = estela > 0.01;
    for (const m of this.moviles) m.opacity = 1 - estela * (calma ? 1 : 0.62);
    for (const o of [v.piston, v.biela, v.ciguenal]) {
      o.visible = se;
      (o.material as THREE.Material).opacity = estela * 0.3;
    }
    if (!se) return;
    const { m1, m2 } = this;
    let i = 0;
    for (let k = 0; k < ESTELA; k++) {
      const g = (this.lenta - ((k + (calma ? 0.5 : Math.random())) / ESTELA) * Math.min(360, barre)) * RAD;
      v.ciguenal.setMatrixAt(k, m1.makeRotationZ(-g));
      for (const p of this.partes) {
        const b = this.brazo(g - p.e.enciende * RAD);
        v.piston.setMatrixAt(i, m2.multiplyMatrices(p.grupo.matrix, m1.makeTranslation(0, b.y, 0)));
        v.biela.setMatrixAt(i, m2.multiplyMatrices(p.grupo.matrix, m1.makeRotationZ(b.giro).setPosition(b.x, b.m, 0)));
        i++;
      }
    }
    for (const o of [v.piston, v.biela, v.ciguenal]) o.instanceMatrix.needsUpdate = true;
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
    const lenta = rps > 0 ? Math.min(1, (0.35 + 0.95 * Math.min(1, e.rpm / Math.max(1, this.c?.rpmCorte ?? 7000))) / rps) : 1;
    this.factor = this.lento ? lenta : 1;
    // Grados que da en este cuadro. Pasado un cuarto de vuelta, la pieza ya no se ve: se ve su recorrido.
    const avance = rps * 360 * this.factor * dtS;
    const estela = this.lento || this.trozos ? 0 : THREE.MathUtils.smoothstep(avance, 45, 170);
    if (this.lento) this.lenta += avance;
    else this.lenta = e.grados;
    const barre = Math.min(720, avance);
    // Un punto al azar del recorrido: si fuera siempre el mismo, a 3 600 rpm y 60 cuadros por segundo los pistones se verían quietos (efecto rueda de carreta).
    if (!e.roto) this.grados = this.lenta - (e.calma ? 0.5 : Math.random()) * barre * estela ** 2;
    this.posar();
    this.velar(estela, barre, e.calma);
    this.menear(e.meneo, dtS);
    if (!this.trozos) {
      const seguido = 0.22 * (0.35 + 0.65 * e.gas);
      for (const p of this.partes) {
        const g = this.lenta - p.e.enciende;
        const vuelta = Math.floor(g / 720);
        const ciclo = g - vuelta * 720;
        const destello = ciclo < 110 && llenaCiclo(vuelta, this.partes.indexOf(p), e.temblor, e.gas) > 0.3 ? (1 - ciclo / 110) * (0.35 + 0.65 * e.gas) : 0;
        const o = e.chispa && e.rpm > 300 ? destello * (1 - estela) + seguido * estela * (e.calma ? 1 : 0.7 + 0.6 * Math.random()) : 0;
        p.fuego.material.opacity = o;
        p.fuego.visible = o > 0.01;
      }
    } else {
      const piso = -this.motor.position.y;
      for (const t of this.trozos) {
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
    for (const t of this.turbinas) t.rotation.z -= dtS * (1 + 26 * Math.min(1, e.bar)) * (e.rpm > 50 ? 1 : 0);
    for (const t of this.rotores) t.rotation.z += dtS * rps * this.factor * 2 * Math.PI * 2 * t.userData.s;
    this.tren.cuadro({ dtS, rpmMotor: e.rpm, factor: this.factor, calma: e.calma, ...e.tren });
    this.orbita.update();
    this.afinarNitidez(dtS, e.gas < 0.05);
    this.renderer.shadowMap.needsUpdate = this.cuadroN++ % 2 === 0;
    this.renderer.render(this.escena, this.camara);
  }

  /** El calor corre por los tubos, y por la punta salen el humo y las llamas. */
  private escapar(dtS: number, e: CuadroEscena): void {
    const { calor } = this;
    calor.avanzar(dtS, e.calor);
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
    const porSeg = (e.rpm / 120) * this.partes.length;
    const pulso = porSeg > 14 || e.calma ? 0.5 : Math.sin((this.lenta * this.partes.length * Math.PI) / 720) ** 6 * 1.6;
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
