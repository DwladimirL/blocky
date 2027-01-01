// Taller de motores (F21) · el motor en 3D, sin lienzo, cámara ni luces: bloque, pistones, bielas, cigüeñal, levas, válvulas, turbos y escape, hechos con las medidas elegidas. `EscenaMotor` lo pone en
// su banco y le da vida; `dibujarMotor` lo entrega listo para ponerlo en otra parte. Aquí 1 unidad = 100 mm.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CADENA } from './a-sonido';
import { ACERO, ALUMINIO, HIERRO, TUBO } from './metales';
import { deCarter, dosCiguenales, esDosTiempos, esGiratoria, esOpuesto, esTriangulo, llevaCompresor, llevaTurbo, type ConfigMotor } from './modelo';
import { geoAbraza, geoRotorLobulado } from './compresor-forma';
import { puertoGrados } from './calculo';
import { encendidos, giraHacia, pistones, type CilindroEncendido, type Eje, type Piston } from './encendido';
import { CalorEscape } from './calor';
import { Llama, MetalCaliente } from './escape-vivo';
import { engordar, geoBrida, geoColector, geoTubo, juntar, panza, tramo } from './escape-forma';
import { Camaras, carcasa, geoCarcasa, geoCorona, geoExcentrica, geoPinon, geoPlaca, geoRotor, geoSello, poseRotor } from './escena-rotor';
import { engrane } from './escena-tren';
import { ElectricoEnEscena } from './escena-electrico';
import { GiratoriaEnEscena, type SitioGiratoria } from './escena-giratoria';
import { ValvulasEnEscena } from './escena-valvulas';
import { M_POR_UNIDAD, medidasMotorM } from './medidas';
import { MM, dosBancadas, enH, fueraDe, ladoDe, ladoTurbo, parRotores, puntoColector, rutaEscape, sinCola, sitioCompresor, tallaCompresor, trazoDe, yEntrada, type MedidasRotor, type Punto } from './trazo';

const RAD = Math.PI / 180;
/** Copias de cada pieza en la estela. */
export const ESTELA = 7;

/** Un pistón (o un rotor) con su biela. `grupo` está en el centro de su cigüeñal y mira hacia donde apunta el cilindro. */
export interface Embolo {
  grupo: THREE.Group;
  piston: THREE.Object3D;
  biela: THREE.Object3D | null;
  enciende: number;
  /** Hacia dónde gira su cigüeñal: 1, como el motor. */
  s: 1 | -1;
}

/** Algo que da vueltas con el motor: un cigüeñal o uno de los engranes que unen a dos. `s`: hacia dónde. */
export interface Giro {
  g: THREE.Group;
  s: 1 | -1;
}

export interface Parte {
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
export interface Cola {
  g: THREE.Group;
  tubo: MetalCaliente;
  lata: MetalCaliente | null;
  llama: Llama;
  /** Lo que se mece arriba y abajo, y a los lados. */
  y: Resorte;
  x: Resorte;
}

/** Una pieza colgada: sigue de lejos lo que le hacen y se queda vibrando a su propio compás. */
export class Resorte {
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
  z: (e: Piston) => number;
}

export interface Trozo {
  o: THREE.Object3D;
  v: THREE.Vector3;
  w: THREE.Vector3;
  /** Lo que su centro queda sobre el piso, ya caído. */
  alto?: number;
}

/** Cuánto baja el pistón desde arriba, en las mismas unidades que `r` y `l`, con el muñón a `a` radianes del eje del cilindro. */
export function bajaPiston(a: number, r: number, l: number): number {
  return r + l - (r * Math.cos(a) + Math.sqrt(l * l - (r * Math.sin(a)) ** 2));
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

const enEspacio = (p: Punto) => new THREE.Vector3(p.x, p.y, p.z);

/** Hacia dónde queda, visto desde el centro, la fila de un cilindro de un triángulo: arriba, a la derecha abajo y a la izquierda abajo. */
export const afueraTri = (e: Pick<CilindroEncendido, 'eje'>) => new THREE.Vector3(Math.sin(e.eje * 120 * RAD), Math.cos(e.eje * 120 * RAD), 0);

export class ArmadoMotor {
  /** Aquí queda armado, con el eje del cigüeñal en el origen (con dos o tres, en medio de ellos) y adelante en +Z. */
  protected motor = new THREE.Group();
  /** Lo que se queda en el piso aunque el motor se mueva. */
  protected readonly patas = new THREE.Group();
  protected readonly electrico = new ElectricoEnEscena();
  protected readonly giratoria = new GiratoriaEnEscena();
  /** Si el que gira es el motor: lo lejos que llegan sus cilindros. 0: el motor está quieto y gira el cigüeñal, como en todos los demás. */
  protected alcance = 0;
  protected estelas: { piston: THREE.InstancedMesh; biela: THREE.InstancedMesh | null; giros: THREE.InstancedMesh[] } | null = null;
  protected moviles: THREE.MeshStandardMaterial[] = [];
  /** El primero es el cigüeñal; si hay dos, el de arriba. */
  protected giros: Giro[] = [];
  /** Hacia dónde giran los cigüeñales. En una H, al revés que la salida: entre ellos y la salida hay un solo engrane. */
  protected sentido: 1 | -1 = 1;
  protected partes: Parte[] = [];
  protected embolos: Embolo[] = [];
  protected readonly valvulas = new ValvulasEnEscena();
  protected turbinas: THREE.Object3D[] = [];
  protected rotores: THREE.Object3D[] = [];
  protected poleas: THREE.Object3D[] = [];
  protected colas: Cola[] = [];
  protected metalTubos: MetalCaliente[] = [];
  /** Los colectores, con el cilindro y la cola entre los que van. */
  protected colectores: { m: MetalCaliente; tubo: number; lado: number }[] = [];
  /** Caracoles de turbo y tubos de cruce: a la temperatura de un punto del escape. */
  protected calientes: { m: MetalCaliente; lado: number; donde: number; turbo: boolean }[] = [];
  protected turbos: { g: THREE.Group; r: Resorte }[] = [];
  readonly calor = new CalorEscape();
  protected descanso = false;
  protected bocas: { p: THREE.Vector3; v: THREE.Vector3 }[] = [];
  protected radioBoca = 0.3;
  /** Lo del motor anterior: se tira cuando el nuevo ya está listo, para no volver a compilar lo mismo. */
  protected viejos: { dispose(): void }[] = [];
  protected bloque: THREE.Material[] = [];
  protected trozos: Trozo[] | null = null;
  /** El pistón y la biela de este motor, de donde salen todos. */
  protected molde: { piston: THREE.Group; biela: THREE.Group } | null = null;
  protected grados = 0;
  protected c: ConfigMotor | null = null;
  protected radio = 0;
  protected biela = 1;
  protected rpm = 0;
  protected cerrado = false;

  /** `entero`: con la cola del escape y las copias de la estela. Un motor puesto en otra parte no las lleva. */
  constructor(protected readonly entero = true) {}

  protected mat(token: string, extra: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial {
    const color = getComputedStyle(document.documentElement).getPropertyValue(token).trim() || 'gray';
    // Lo transparente de dos caras se dibuja en una sola pasada: en dos, el navegador rehace el material dos veces por cuadro.
    const m = new THREE.MeshStandardMaterial({ color, roughness: 0.42, metalness: 0, forceSinglePass: true, ...extra });
    // El color de un metal es lo que refleja: el acero pulido devuelve más de la mitad de la luz.
    if (m.metalness > 0.8) m.color.lerp(BLANCO, 0.3);
    return m;
  }

  verCerrado(si: boolean): void {
    this.cerrado = si;
    for (const m of this.bloque) {
      m.opacity = si ? 1 : 0.16;
      m.depthWrite = si;
    }
  }

  protected duerme(e: CilindroEncendido): boolean {
    return e.duerme === 'siempre' || (e.duerme === 'a-ratos' && this.descanso);
  }

  /** Lo que deja ver adentro: se pinta después de lo de adentro. */
  protected vidrio(g: THREE.BufferGeometry, m: THREE.Material): THREE.Mesh {
    const o = new THREE.Mesh(g, m);
    o.renderOrder = 3;
    return o;
  }

  protected malla(g: THREE.BufferGeometry, m: THREE.Material, sombra = true): THREE.Mesh {
    const o = new THREE.Mesh(g, m);
    o.castShadow = sombra;
    return o;
  }

  /** Quita todo; las geometrías y los materiales quedan en `viejos` hasta que alguien los suelte. */
  protected vaciar(): void {
    for (const g of [this.motor, this.patas]) {
      g.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.geometry) this.viejos.push(m.geometry);
        if (o instanceof THREE.InstancedMesh) this.viejos.push(o);
        if (m.material) this.viejos.push(...(Array.isArray(m.material) ? m.material : [m.material]));
      });
      g.clear();
    }
  }

  /** Arma el motor en `motor` con las medidas elegidas; lo del anterior queda en `viejos`. `nuevo`: es otro motor, con el escape frío. Devuelve las medidas con que lo armó. */
  protected armar(c: ConfigMotor, nuevo: boolean) {
    this.c = c;
    this.vaciar();
    this.motor.position.set(0, 0, 0);
    this.motor.rotation.z = 0;
    this.motor.updateMatrixWorld(true);
    this.trozos = null;
    this.molde = null;
    this.valvulas.empezar(c);
    this.giratoria.vaciar();
    this.turbinas = [];
    this.rotores = [];
    this.poleas = [];
    this.colas = [];
    this.metalTubos = [];
    this.colectores = [];
    this.turbos = [];
    this.calientes = [];
    this.bloque = [];
    const es = encendidos(c);
    const t = trazoDe(c, es);
    const { rotor, d, r, L, altoP, radioPin, arriba, paso, puestos, largo, h, baja, z, enPuesto } = t;
    const enEje = (eje: Eje) => new THREE.Vector2(...t.enEje(eje));
    const esRadial = c.disposicion === 'radial';
    const tri = esTriangulo(c);
    const suelto = sinCola(c);
    const entera = esGiratoria(c);
    const esX = c.disposicion === 'x';
    const dosT = esDosTiempos(c);
    const opuesto = esOpuesto(c);
    const doble = dosCiguenales(c);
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
    const { electrico, zEngranes, zElectrico, volante: vol } = t;
    /** Lo que mueve a la caja. Con el cigüeñal quieto, el cárter. */
    const salida = entera ? this.motor : tri ? this.unirTres(h, zEngranes, d, munon) : doble ? this.unirCiguenales(c, h, zEngranes, d, munon) : giros[0]!.g;
    for (const x of this.giros) compactar(x.g);
    const volante = this.malla(new THREE.CylinderGeometry(vol.radio, vol.radio, vol.ancho, 40), entera ? this.mat('--piece-wheel', HIERRO) : oscuro);
    volante.rotation.x = Math.PI / 2;
    volante.position.z = vol.z;
    const marca = this.malla(new THREE.BoxGeometry(vol.radio * 0.16, vol.radio * 0.6, 0.02), this.mat('--accent'));
    marca.position.set(0, vol.radio * 0.6, vol.z - 0.05 - 0.006 * vol.kg);
    salida.add(volante, marca);
    if (entera) salida.add(this.malla(new THREE.CylinderGeometry(radioPin * 1.5, radioPin * 1.5, d * 0.44 + t.atras, 28).rotateX(Math.PI / 2).translate(0, 0, -largo / 2 - (d * 0.44 + t.atras) / 2), aceroEje));
    // Con el motor dando vueltas, las bobinas se agarran del cigüeñal, que es lo quieto.
    this.electrico.construir(c, zElectrico, entera ? giros[0]!.g : this.motor, salida, (t, x) => this.mat(t, x), tapaCarter);
    this.motor.add(...this.giros.map((x) => x.g));
    const geoGiros = entera || !this.entero ? [] : this.giros.map((x) => fundir(x.g));
    // — Cilindros —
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
        if (opuesto) boca.position.set(-d * 1.25, techo + yEntrada(medidas), 0);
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
    if (this.entero) this.ponerEstelas(this.embolos[0]!, geoGiros);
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
    return { es, rotor, d, r, h, arriba, altoP, radioPin, paso, largo, z, enEje, baja, esRadial, esX, dosT, opuesto, tri, entera, suelto, sitio, electrico, zElectrico, giros, zTren: -largo / 2 - d * 0.5 - t.atras - 0.006 * vol.kg };
  }

  /** Funde un grupo de un solo material en una malla: con 24 cilindros, dibujar pieza por pieza saldría caro. */
  protected unaSola(g: THREE.Group, m: THREE.Material): THREE.Mesh {
    const geo = fundir(g);
    for (const o of g.children) (o as THREE.Mesh).geometry.dispose();
    return this.malla(geo, m, false);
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

  private puntoColector(c: ConfigMotor, e: CilindroEncendido, m: Medidas): THREE.Vector3 {
    return enEspacio(puntoColector(c, e, m));
  }

  private rutaEscape(c: ConfigMotor, es: readonly CilindroEncendido[], lado: number, m: Medidas) {
    const r = rutaEscape(c, es, lado, m);
    return { ...r, boca: enEspacio(r.boca), cola: enEspacio(r.cola), turbinas: r.turbinas.map(enEspacio) };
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
      if (!this.entero) return;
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
        caja.position.set(m.d * 0.74, m.h + yEntrada(m), -p.grupo.position.z);
        p.grupo.add(caja);
      }
    } else if (esOpuesto(c)) {
      // La galería que reparte el aire a las ventanas de arriba.
      const caja = this.malla(new THREE.BoxGeometry(m.d * 0.4, m.d * 0.62, m.largo * 0.98), this.mat('--piece-battery', HIERRO));
      caja.position.set(-m.d * 0.74, yEntrada(m), 0);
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
    const { talla, alto } = tallaCompresor(c, d);
    const { deLado, rc, ...va } = sitioCompresor(c, m);
    const donde = new THREE.Vector2(va.x, va.y);
    /** El cigüeñal que lo mueve: con dos, el de arriba. */
    const yPolea = m.h;
    let polea = d * 0.24;
    if (centrifugo) {
      // Un caracol como el del turbo, movido por la correa.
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

  /** Altura del pistón y ángulo de su biela con el cigüeñal a `a` radianes de su cilindro. */
  protected brazo(a: number, s: 1 | -1): { y: number; x: number; m: number; giro: number } {
    const { radio: r, biela: l } = this;
    return { y: r + l - bajaPiston(a, r, l), x: s * r * Math.sin(a), m: r * Math.cos(a), giro: s * Math.asin((r * Math.sin(a)) / l) };
  }

  protected posar(): void {
    const c = this.c!;
    for (const x of this.giros) x.g.rotation.z = -x.s * this.grados * RAD;
    if (this.alcance) this.motor.rotation.z = -this.grados * RAD;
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
}

/** Un motor para ponerlo en otra parte: sin lienzo, cámara ni luces. */
export interface MotorDibujado {
  /** En metros: adelante es +Z, y el origen es el centro de la caja de `medidasMotorM`. */
  readonly grupo: THREE.Group;
  /** Lo pone como va a esos grados del cigüeñal. `rpm`: las vueltas que trae; con levas variables cambian las válvulas. */
  poner(grados: number, rpm?: number): void;
  /** Macizo, o con el bloque transparente para ver adentro. */
  verCerrado(si: boolean): void;
  /** Lo saca de donde esté y suelta lo que ocupaba en la tarjeta de video. */
  liberar(): void;
}

class MotorSuelto extends ArmadoMotor implements MotorDibujado {
  readonly grupo = new THREE.Group();

  constructor(c: ConfigMotor, cerrado: boolean) {
    super(false);
    this.armar(c, true);
    this.verCerrado(cerrado);
    for (const p of this.partes) p.fuego.visible = false;
    const m = medidasMotorM(c);
    this.motor.scale.setScalar(M_POR_UNIDAD);
    this.motor.position.set(0, m.ciguenalM - m.altoM / 2, -m.medioZM);
    this.grupo.add(this.motor);
    this.poner(0);
  }

  poner(grados: number, rpm = 0): void {
    const giran = (grados - this.grados) * RAD * this.sentido;
    for (const t of [...this.rotores, ...this.poleas]) t.rotation.z += giran * t.userData.vueltas;
    for (const t of this.turbinas) t.rotation.z -= giran * 2;
    this.grados = grados;
    this.rpm = rpm;
    this.posar();
  }

  liberar(): void {
    this.grupo.removeFromParent();
    this.vaciar();
    for (const x of this.viejos) x.dispose();
    this.viejos = [];
  }
}

/** Arma un motor con sus medidas. Tarda de unas decenas a unos cientos de milisegundos: se hace al ponerlo o al cambiarlo, no en cada cuadro. */
export const dibujarMotor = (c: ConfigMotor, cerrado = false): MotorDibujado => new MotorSuelto(c, cerrado);
