// Taller de motores (F21) · las válvulas en 3D y lo que las mueve: resortes, levas arriba o en el bloque con varillas y balancines, o un actuador por válvula. Todo con el mismo giro que se oye.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { levaEn } from './calculo';
import { adelantos, rpmFlota, sinLevas } from './valvulas';
import type { ConfigMotor } from './modelo';
import type { CilindroEncendido } from './encendido';

const RAD = Math.PI / 180;
const MM = 0.01;
/** Lo que abren se dibuja algo exagerado, para que se vea. */
const SE_VE = 1.4;

/** Cuánto abre una válvula (0 a 1) a `g` grados del ciclo, con su punto más alto en `centro` y `dura` grados abierta. */
export function abreValvula(g: number, centro: number, dura: number): number {
  const d = Math.abs((((g - centro) % 720) + 1080) % 720 - 360);
  return d < dura / 2 ? Math.cos((Math.PI * d) / dura) ** 2 : 0;
}
/** La misma, según quién la mueva y si ya flota: un actuador la abre de golpe y la sostiene; flotando se despega de la leva, cierra tarde y rebota en su asiento. */
export function abreDeVerdad(g: number, centro: number, dura: number, flota: number, suelta: boolean): number {
  const sigue = abreValvula(g, centro, dura);
  if (suelta) return Math.min(1, sigue * 2.4);
  if (flota <= 0) return sigue;
  const tarde = abreValvula(g, centro + dura * 0.16 * flota, dura * (1 + 0.38 * flota));
  const rebota = abreValvula(g, centro + dura * (0.78 + 0.1 * flota), dura * 0.3) * 0.3 * flota;
  return Math.max(sigue, tarde, rebota);
}

class Helice extends THREE.Curve<THREE.Vector3> {
  constructor(
    private readonly radio: number,
    private readonly alto: number,
    private readonly vueltas: number,
  ) {
    super();
  }
  override getPoint(t: number, p = new THREE.Vector3()): THREE.Vector3 {
    const a = 2 * Math.PI * this.vueltas * t;
    return p.set(this.radio * Math.cos(a), this.alto * t, this.radio * Math.sin(a));
  }
}
const helice = (radio: number, alto: number, vueltas: number, grueso: number) => new THREE.TubeGeometry(new Helice(radio, alto, vueltas), Math.round(Math.abs(vueltas) * 8), grueso, 4);
const caja = (x: number, y: number, z: number) => new THREE.BoxGeometry(x, y, z);
const juntas = (l: THREE.BufferGeometry[]): THREE.BufferGeometry => {
  const r = mergeGeometries(l.map((g) => (g.index ? g.toNonIndexed() : g)));
  for (const g of l) g.dispose();
  return r;
};
const acostado = (radio: number, largo: number, lados = 18) => new THREE.CylinderGeometry(radio, radio, largo, lados).rotateX(Math.PI / 2);

export interface MaterialesValvulas {
  aire: THREE.Material;
  gas: THREE.Material;
  acero: THREE.Material;
  oscuro: THREE.Material;
  viva: THREE.Material;
}
export interface SitioValvulas {
  /** Diámetro del pistón, y lo que hay de un cilindro al siguiente. */
  d: number;
  paso: number;
  /** Dónde empieza la culata, contando desde el centro del cigüeñal, y el radio del cigüeñal. */
  techo: number;
  radio: number;
  /** Hacia qué lado sale el escape. */
  fuera: 1 | -1;
  /** ¿Es el primero de su banco, el que mira al frente? */
  frente: boolean;
}

interface Mueve {
  e: CilindroEncendido;
  /** 0: admisión. 1: escape. */
  cual: 0 | 1;
  valvula: THREE.Object3D;
  y: number;
  resortes: [number, number];
  /** Varilla (la mueve en su dirección) y balancín. */
  varilla: { o: THREE.Object3D; de: THREE.Vector3; hacia: THREE.Vector3 } | null;
  balancin: { o: THREE.Object3D; medio: number; s: number } | null;
  leva: THREE.Object3D | null;
  /** Hacia dónde apunta la leva cuando abre del todo. */
  apunta: number;
  corona: THREE.Object3D | null;
}

export class ValvulasEnEscena {
  private mueven: Mueve[] = [];
  private nidos: { g: THREE.Object3D; p: THREE.Vector3 }[] = [];
  private bases: THREE.Matrix4[] = [];
  private malla: THREE.InstancedMesh | null = null;
  private alto = 1;
  private flotan = 1e9;
  private readonly m = new THREE.Matrix4();

  empezar(c: ConfigMotor): void {
    this.mueven = [];
    this.nidos = [];
    this.bases = [];
    this.malla = null;
    this.flotan = rpmFlota(c);
  }

  /** Las de un cilindro, colgadas de su grupo. Devuelve los dos haces: admisión y escape. */
  armar(c: ConfigMotor, e: CilindroEncendido, g: THREE.Group, s: SitioValvulas, m: MaterialesValvulas): [THREE.Object3D, THREE.Object3D] {
    const { d, techo, fuera } = s;
    this.alto = d * 0.3;
    const una = (cual: 0 | 1): THREE.Object3D => {
      const lado = cual ? fuera : -fuera;
      // De 2 a 5 por cilindro; con las impares, la de más es de admisión.
      const cuantas = cual ? Math.floor(c.valvulas / 2) : Math.ceil(c.valvulas / 2);
      const rv = d * 0.17 * (cuantas === 1 ? 1.15 : cuantas === 2 ? 0.92 : 0.7) * (c.valvulaPct / 100);
      const l: THREE.BufferGeometry[] = [];
      const desde = this.nidos.length;
      for (let q = 0; q < cuantas; q++) {
        const zv = (q - (cuantas - 1) / 2) * rv * 2.2;
        l.push(new THREE.CylinderGeometry(rv * 0.5, rv, d * 0.06, 16).translate(0, 0, zv), new THREE.CylinderGeometry(rv * 0.17, rv * 0.17, d * 0.62, 8).translate(0, d * 0.31, zv));
        // El retén: el resorte empuja contra él. Sin resorte, es el collar del que jala la otra leva.
        if (!sinLevas(c)) l.push(new THREE.CylinderGeometry(rv * 0.5, rv * 0.4, d * 0.035, 12).translate(0, d * 0.605, zv));
        if (!sinLevas(c) && c.resortes !== 'sin') this.nidos.push({ g, p: new THREE.Vector3(lado * d * 0.23, techo + d * 0.3, zv) });
      }
      if (c.resortes === 'sin') l.push(caja(d * 0.2, d * 0.05, d * 0.09).translate(lado * d * 0.12, d * 0.54, s.paso * 0.17), caja(d * 0.05, d * 0.05, s.paso * 0.2).translate(0, d * 0.54, s.paso * 0.09));
      const v = new THREE.Mesh(juntas(l), cual ? m.gas : m.aire);
      v.position.set(lado * d * 0.23, techo, 0);
      g.add(v);
      const x: Mueve = { e, cual, valvula: v, y: techo, resortes: [desde, this.nidos.length], varilla: null, balancin: null, leva: null, apunta: 0, corona: null };
      if (sinLevas(c)) this.actuadores(g, x, cuantas, rv, lado, s, m);
      else this.mando(c, g, x, lado, s, m);
      this.mueven.push(x);
      return v;
    };
    return [una(0), una(1)];
  }

  /** Un pistón de aire por válvula, con su tapa y el cable que lo manda. */
  private actuadores(g: THREE.Group, _x: Mueve, cuantas: number, rv: number, lado: number, s: SitioValvulas, m: MaterialesValvulas): void {
    const { d, techo } = s;
    const [cuerpos, tapas]: [THREE.BufferGeometry[], THREE.BufferGeometry[]] = [[], []];
    const x = lado * d * 0.23;
    for (let q = 0; q < cuantas; q++) {
      const zv = (q - (cuantas - 1) / 2) * rv * 2.2;
      cuerpos.push(new THREE.CylinderGeometry(rv * 0.72, rv * 0.8, d * 0.34, 16).translate(x, techo + d * 0.7, zv));
      tapas.push(new THREE.CylinderGeometry(rv * 0.5, rv * 0.5, d * 0.05, 12).translate(x, techo + d * 0.89, zv));
    }
    tapas.push(new THREE.CylinderGeometry(d * 0.025, d * 0.025, s.paso * 0.99, 8).rotateX(Math.PI / 2).translate(x + lado * d * 0.2, techo + d * 0.86, 0));
    g.add(new THREE.Mesh(juntas(cuerpos), m.oscuro), new THREE.Mesh(juntas(tapas), m.viva));
  }

  /** La leva de estas válvulas y, si va en el bloque, su varilla y su balancín. */
  private mando(c: ConfigMotor, g: THREE.Group, x: Mueve, lado: number, s: SitioValvulas, m: MaterialesValvulas): void {
    const { d, techo, fuera, paso } = s;
    const rVal = d * 0.17;
    const abajo = c.mando === 'varillas';
    const alza = Math.min(d * 0.25, c.levaAlzadaMm * MM * SE_VE);
    const grueso = abajo ? 0.12 : 0.2;
    const l = [acostado(rVal * 0.75, paso * grueso), acostado(rVal * 0.34, paso * grueso, 12).translate(0, -(rVal * 0.4 + alza), 0), caja(rVal * 0.9, rVal * 0.5 + alza, paso * grueso).translate(0, -(rVal * 0.2 + alza * 0.5), 0)];
    // El árbol que las une; en una estrella cada cilindro mira a otro lado y no hay con quién.
    l.push(acostado(rVal * 0.3, paso * (c.disposicion === 'radial' ? 0.3 : 0.99), 10));
    if (c.levaDoble) {
      // La brava va en medio, más angosta y más alta.
      const altaB = Math.min(d * 0.3, c.levaAltaMm * MM * SE_VE);
      l.push(acostado(rVal * 0.4, paso * 0.09, 12).translate(0, -(rVal * 0.4 + altaB), paso * 0.17), caja(rVal * 1.1, rVal * 0.5 + altaB, paso * 0.09).translate(0, -(rVal * 0.2 + altaB * 0.5), paso * 0.17));
    }
    // La que cierra: un disco ancho con el hueco donde la otra tiene la punta.
    if (c.resortes === 'sin') l.push(acostado(rVal * 0.95, paso * 0.07, 20).translate(0, rVal * 0.25, paso * 0.17));
    const leva = new THREE.Mesh(juntas(l), m.acero);
    leva.position.set(lado * d * 0.23, techo + d * 0.62 + rVal * 0.8, 0);
    x.leva = leva;
    g.add(leva);
    if (abajo) this.varilla(c, g, x, lado, s, m, rVal);
    if (c.levaVariable !== 'fija' && s.frente && (abajo ? x.cual === 0 : x.cual === 0 || c.levaVariable === 'ambas')) {
      // El variador: por fuera la corona, que va con el cigüeñal; por dentro el rotor, que gira con la leva y se adelanta o se atrasa.
      const rc = d * 0.17;
      const zf = paso * 0.5 + d * 0.07;
      const dentro = new THREE.Mesh(juntas([acostado(rc * 0.42, d * 0.09, 16), ...[0, 1, 2].map((k) => caja(rc * 0.34, rc * 0.95, d * 0.08).translate(0, rc * 0.5, 0).rotateZ((k * 2 * Math.PI) / 3))]).translate(0, 0, zf), m.viva);
      leva.add(dentro);
      const dientes = Array.from({ length: 14 }, (_, k) => caja(rc * 0.2, rc * 0.24, d * 0.07).translate(0, rc * 1.22, 0).rotateZ((k * Math.PI) / 7));
      const corona = new THREE.Mesh(juntas([new THREE.TorusGeometry(rc * 1.08, rc * 0.11, 6, 28), ...[0, 1, 2].map((k) => caja(rc * 0.2, rc * 0.36, d * 0.07).translate(0, rc * 0.86, 0).rotateZ(((k + 0.5) * 2 * Math.PI) / 3)), ...dientes]), m.oscuro);
      corona.position.copy(leva.position).z += zf + s.d * 0;
      x.corona = corona;
      g.add(corona);
    }
    // En una H la leva de abajo no tiene hacia dónde mirar distinto: apunta igual que las demás.
    void fuera;
  }

  private varilla(c: ConfigMotor, g: THREE.Group, x: Mueve, lado: number, s: SitioValvulas, m: MaterialesValvulas, rVal: number): void {
    const { d, techo, fuera, paso, radio } = s;
    const z = lado * fuera * paso * 0.15;
    // El árbol va en el bloque; en una V, en medio de los dos bancos, justo encima del cigüeñal.
    const b = radio * 1.5 + d * 0.3;
    const tan = c.disposicion === 'v' ? Math.tan(Math.min(80, Math.abs(x.e.inclinacion)) * RAD) : 0;
    const abajo = new THREE.Vector3(-fuera * Math.min(d * 1.2, Math.max(d * 0.66, b * tan)), b, z);
    const arriba = new THREE.Vector3(-fuera * d * 0.62, techo + d * 0.68, z);
    const hacia = arriba.clone().sub(abajo);
    const largo = hacia.length() - rVal * 0.75;
    hacia.normalize();
    x.leva!.position.copy(abajo);
    x.apunta = Math.atan2(hacia.x, -hacia.y);
    const varilla = new THREE.Mesh(juntas([new THREE.CylinderGeometry(d * 0.028, d * 0.028, largo, 8), new THREE.CylinderGeometry(rVal * 0.42, rVal * 0.42, d * 0.16, 12).translate(0, -largo / 2 + d * 0.08, 0)]), m.acero);
    varilla.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), hacia);
    const de = abajo.clone().addScaledVector(hacia, rVal * 0.75 + largo / 2);
    varilla.position.copy(de);
    const xv = lado * d * 0.23;
    const medio = Math.abs(xv - arriba.x) / 2;
    const balancin = new THREE.Mesh(juntas([caja(medio * 2 + d * 0.08, d * 0.07, paso * 0.1), acostado(d * 0.06, paso * 0.16, 12), caja(d * 0.09, d * 0.05, Math.abs(z) + paso * 0.1).translate(Math.sign(xv - arriba.x) * medio, -d * 0.03, -z / 2)]), m.oscuro);
    balancin.position.set((xv + arriba.x) / 2, techo + d * 0.69, z);
    g.add(varilla, balancin);
    x.varilla = { o: varilla, de, hacia };
    x.balancin = { o: balancin, medio, s: Math.sign(xv - arriba.x) };
  }

  /** Los resortes de todo el motor en una sola malla: se aplastan con su válvula. */
  terminar(c: ConfigMotor, motor: THREE.Object3D, acero: THREE.Material, aire: THREE.Material): void {
    if (!this.nidos.length) return;
    const d = c.diametroMm * MM;
    const cuantas = Math.ceil(c.valvulas / 2);
    const rv = d * 0.17 * (cuantas === 1 ? 1.15 : cuantas === 2 ? 0.92 : 0.7) * (c.valvulaPct / 100);
    const h = this.alto;
    const geo =
      c.resortes === 'aire'
        ? juntas([new THREE.CylinderGeometry(rv * 0.5, rv * 0.5, h, 14), ...[0.2, 0.5, 0.8].map((q) => new THREE.TorusGeometry(rv * 0.5, rv * 0.07, 5, 14).rotateX(Math.PI / 2).translate(0, h * (q - 0.5), 0))]).translate(0, h / 2, 0)
        : c.resortes === 'dobles'
          ? juntas([helice(rv * 0.5, h, 4.5, rv * 0.085), helice(rv * 0.31, h, -5.5, rv * 0.06)])
          : helice(rv * 0.43, h, 5, rv * 0.07);
    const malla = new THREE.InstancedMesh(geo, c.resortes === 'aire' ? aire : acero, this.nidos.length);
    malla.frustumCulled = false;
    motor.updateMatrixWorld(true);
    const quita = motor.matrixWorld.clone().invert();
    this.bases = this.nidos.map(({ g, p }) => quita.clone().multiply(g.matrixWorld).multiply(new THREE.Matrix4().makeTranslation(p)));
    this.bases.forEach((b, i) => malla.setMatrixAt(i, b));
    motor.add(malla);
    this.malla = malla;
  }

  /** Quita de la vista los resortes de un cilindro que ya no está. */
  quitar(e: CilindroEncendido): void {
    if (!this.malla) return;
    for (const x of this.mueven) if (x.e === e) for (let i = x.resortes[0]; i < x.resortes[1]; i++) this.malla.setMatrixAt(i, this.m.makeScale(0, 0, 0));
    this.malla.instanceMatrix.needsUpdate = true;
  }

  /** `quieto`: a ese cilindro sus levas le pasan por encima sin empujar. */
  posar(c: ConfigMotor, grados: number, rpm: number, quieto: (e: CilindroEncendido) => boolean): void {
    if (!this.mueven.length) return;
    const suelta = sinLevas(c);
    const leva = levaEn(c, rpm);
    const alzada = leva.levaAlzadaMm * MM * SE_VE;
    const flota = Math.min(1, Math.max(0, rpm / this.flotan - 0.995) / 0.06);
    const mueve = adelantos(c, rpm);
    const { m } = this;
    for (const x of this.mueven) {
      const g = grados - x.e.enciende;
      const nominal = 360 + (x.cual ? -1 : 1) * leva.levaSeparacionGrados;
      const centro = nominal - (x.cual ? mueve.escape : mueve.admision);
      const baja = quieto(x.e) ? 0 : abreDeVerdad(((g % 720) + 720) % 720, centro, leva.levaDuracionGrados, flota, suelta) * alzada;
      x.valvula.position.y = x.y - baja;
      if (x.leva) x.leva.rotation.z = x.apunta - ((g - centro) / 2) * RAD;
      if (x.corona) x.corona.rotation.z = x.apunta - ((g - nominal) / 2) * RAD;
      if (x.varilla) x.varilla.o.position.copy(x.varilla.de).addScaledVector(x.varilla.hacia, baja);
      if (x.balancin) x.balancin.o.rotation.z = -x.balancin.s * Math.asin(Math.min(0.7, baja / x.balancin.medio));
      if (!this.malla) continue;
      const k = Math.max(0.2, 1 - baja / this.alto);
      for (let i = x.resortes[0]; i < x.resortes[1]; i++) {
        m.copy(this.bases[i]!);
        for (let q = 4; q < 7; q++) m.elements[q]! *= k;
        this.malla.setMatrixAt(i, m);
      }
    }
    if (this.malla) this.malla.instanceMatrix.needsUpdate = true;
  }
}
