// Taller de motores (F21) · la transmisión en 3D, detrás del motor: embrague o convertidor, engranes con sus dientes de verdad, cardán, diferencial y ruedas. Cada pieza con
// las medidas elegidas y girando a lo suyo. Solo el largo del cardán va acortado para que quepa. 1 unidad = 100 mm.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { ConfigMotor } from './modelo';
import { ACERO, HIERRO } from './escena-luz';
import { DIENTES_PAR, dientes, type IdEslabon } from './transmision';

const MM = 0.01;
const RAD = Math.PI / 180;
/** El cardán se dibuja a este tanto de su largo. */
const ACORTA = 0.45;

type Pinta = (token: string, extra?: THREE.MeshStandardMaterialParameters) => THREE.MeshStandardMaterial;

/** Una rueda dentada a lo largo de Z. `tuerce`: cuánto gira el diente de una cara a la otra (inclinados). */
export function engrane(n: number, radio: number, ancho: number, tuerce: number, hueco: number): THREE.BufferGeometry {
  const alto = (radio * 2.1) / n;
  const f = new THREE.Shape();
  for (let i = 0; i < n; i++) {
    for (const [a, r] of [[-0.27, radio - alto], [-0.13, radio + alto], [0.13, radio + alto], [0.27, radio - alto]] as const) {
      const g = ((i + a) / n) * 2 * Math.PI;
      if (i === 0 && a === -0.27) f.moveTo(Math.cos(g) * r, Math.sin(g) * r);
      else f.lineTo(Math.cos(g) * r, Math.sin(g) * r);
    }
  }
  const h = new THREE.Path();
  h.absarc(0, 0, Math.min(hueco, (radio - alto) * 0.7), 0, 2 * Math.PI, true);
  f.holes.push(h);
  const g = new THREE.ExtrudeGeometry(f, { depth: ancho, steps: tuerce ? 3 : 1, bevelEnabled: false, curveSegments: 14 });
  g.translate(0, 0, -ancho / 2);
  if (tuerce) {
    const p = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const a = (p.getZ(i) / ancho) * tuerce;
      const [x, y] = [p.getX(i), p.getY(i)];
      p.setXY(i, x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a));
    }
    g.computeVertexNormals();
  }
  return g;
}

const cilindroZ = (r: number, l: number, z: number, lados = 28): THREE.BufferGeometry => new THREE.CylinderGeometry(r, r, l, lados).rotateX(Math.PI / 2).translate(0, 0, z);

export interface CuadroTren {
  dtS: number;
  /** Vueltas a la entrada y a la salida de la caja. */
  rpmEntra: number;
  rpmSale: number;
  rpmMotor: number;
  marcha: number;
  roto: IdEslabon | null;
  latigo: number;
  factor: number;
  calma: boolean;
}

export class TrenEnEscena {
  readonly grupo = new THREE.Group();
  private entrada = new THREE.Group();
  private motorDisco = new THREE.Group();
  private pares: { a: THREE.Mesh; b: THREE.Mesh; vela: THREE.Mesh; razon: number }[] = [];
  private salida = new THREE.Group();
  private cardan = new THREE.Group();
  private tubo: THREE.Mesh | null = null;
  private corona: THREE.Mesh | null = null;
  private ruedas = new THREE.Group();
  /** Lo que va atornillado al motor y se mece con él. */
  private caja = new THREE.Group();
  private quieto!: THREE.MeshStandardMaterial;
  private activo!: THREE.MeshStandardMaterial;
  private rojo!: THREE.MeshStandardMaterial;
  private partes: Partial<Record<IdEslabon, THREE.Mesh[]>> = {};
  private de = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();
  private roto: IdEslabon | null = null;
  private final = 3;
  private entra = 0;
  private sale = 0;
  private motor = 0;
  private yCardan = 0;

  /** `z0`: dónde acaba el motor por detrás. */
  construir(c: ConfigMotor, z0: number, pinta: Pinta): void {
    this.grupo.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      for (const x of Array.isArray(m.material) ? m.material : m.material ? [m.material] : []) x.dispose();
    });
    this.grupo.clear();
    this.pares = [];
    this.partes = {};
    this.de.clear();
    this.roto = null;
    this.final = c.relacionFinal;
    const acero = pinta('--riel', ACERO);
    const oscuro = pinta('--piece-wheel', HIERRO);
    const goma = pinta('--piece-wheel', { roughness: 0.9, side: THREE.DoubleSide });
    const aceite = pinta('--piece-battery', { transparent: true, opacity: 0.35, depthWrite: false });
    this.quieto = pinta('--piece-structure', { metalness: 0.35, roughness: 0.4 });
    this.activo = pinta('--piece-control', { metalness: 0.35, roughness: 0.35 });
    this.rojo = pinta('--piece-thruster', { roughness: 0.6 });
    const malla = (g: THREE.BufferGeometry, m: THREE.Material, en: THREE.Object3D): THREE.Mesh => {
      const o = new THREE.Mesh(g, m);
      o.castShadow = !m.transparent;
      en.add(o);
      return o;
    };
    [this.entrada, this.motorDisco, this.salida, this.cardan, this.ruedas, this.caja] = [new THREE.Group(), new THREE.Group(), new THREE.Group(), new THREE.Group(), new THREE.Group(), new THREE.Group()];
    let z = z0 - 0.25;
    // — Embrague o convertidor —
    if (c.acople === 'embrague') {
      const r = c.embragueDiametroMm * MM * 0.5;
      const discos: THREE.Mesh[] = [];
      for (let k = 0; k < c.embragueDiscos; k++) {
        const zk = z - k * 0.34;
        // Plato de acero que gira con el motor; disco con su forro que gira con la caja.
        malla(mergeGeometries([cilindroZ(r * 1.06, 0.1, zk), cilindroZ(r * 0.1, 0.1, zk + 0.04).translate(r * 0.9, 0, 0)]), oscuro, this.motorDisco);
        discos.push(malla(mergeGeometries([cilindroZ(r, 0.09, zk - 0.15), new THREE.BoxGeometry(r * 0.5, r * 0.12, 0.13).translate(r * 0.45, 0, zk - 0.15)]), k % 2 ? this.quieto : pinta('--piece-motor'), this.entrada));
      }
      this.partes.embrague = discos;
      z -= c.embragueDiscos * 0.34 + 0.35;
    } else {
      const r = c.convertidorDiametroMm * MM * 0.5;
      const aspas = (en: THREE.Group, lado: number, cuantas: number) => {
        const l: THREE.BufferGeometry[] = [];
        for (let k = 0; k < cuantas; k++) l.push(new THREE.BoxGeometry(r * 0.62, 0.05, r * 0.3).rotateX(lado * 0.5).translate(r * 0.62, 0, 0).rotateZ((k * 2 * Math.PI) / cuantas).translate(0, 0, z - r * 0.45 + lado * r * 0.2));
        malla(mergeGeometries(l), lado > 0 ? this.activo : acero, en);
      };
      // La bomba gira con el motor y la turbina con la caja; entre las dos solo hay aceite.
      aspas(this.motorDisco, 1, 15);
      aspas(this.entrada, -1, 13);
      malla(new THREE.SphereGeometry(r * 1.04, 32, 18).scale(1, 1, 0.45).translate(0, 0, z - r * 0.45), aceite, this.motorDisco);
      z -= r * 0.95 + 0.35;
    }
    // — Caja: el eje de arriba entra, el de abajo sale —
    const a = c.engraneTamanoMm * MM;
    const ancho = c.engraneAnchoMm * MM;
    const cada = ancho * 1.35 + 0.08;
    const largo = c.marchas.length * cada;
    const eje = Math.max(0.07, a * 0.14);
    malla(cilindroZ(eje, largo + 0.7 + (z0 - z), (z0 + z) / 2 - largo / 2 - 0.1, 18), acero, this.entrada);
    malla(cilindroZ(eje, largo + 0.5, z - largo / 2 - 0.15, 18), acero, this.salida);
    this.salida.position.y = -a;
    const tuerce = c.engranes === 'rectos' ? 0 : 0.34;
    c.marchas.forEach((relacion, k) => {
      const d = dientes(relacion);
      const zk = z - (k + 0.5) * cada;
      const r1 = (a * d.entra) / DIENTES_PAR;
      const r2 = (a * d.sale) / DIENTES_PAR;
      const p1 = new THREE.Group();
      const p2 = new THREE.Group();
      p1.position.z = zk;
      p2.position.set(0, -a, zk);
      const g1 = malla(engrane(d.entra, r1, ancho, tuerce / (r1 / a) / 2, eje), this.quieto, p1);
      const g2 = malla(engrane(d.sale, r2, ancho, -tuerce / (r2 / a) / 2, eje), this.quieto, p2);
      const vela = malla(mergeGeometries([cilindroZ(r1 * 1.03, ancho * 0.98, 0), cilindroZ(r2 * 1.03, ancho * 0.98, 0).translate(0, -a, 0)]), pinta('--riel', { transparent: true, opacity: 0, depthWrite: false }), p1);
      this.caja.add(p1, p2);
      this.pares.push({ a: g1, b: g2, vela, razon: d.entra / d.sale });
    });
    z -= largo + 0.4;
    // — Cardán, con sus dos crucetas —
    const rc = c.cardanDiametroMm * MM * 0.5;
    const lc = Math.max(1, c.cardanLargoM * 10 * ACORTA);
    const token = { acero: '--riel', aluminio: '--piece-wing', carbono: '--piece-wheel' }[c.cardanMaterial];
    // Con muchos anillos para que se vea doblarse al latiguear, y una raya para verlo girar.
    this.tubo = malla(mergeGeometries([new THREE.CylinderGeometry(rc, rc, lc, 24, 16).rotateX(Math.PI / 2), new THREE.BoxGeometry(rc * 0.3, rc * 0.12, lc * 0.8, 1, 1, 16).translate(0, rc, 0)]), pinta(token, { metalness: 0.5, roughness: 0.4 }), this.cardan);
    this.tubo.userData.base = (this.tubo.geometry.attributes.position as THREE.BufferAttribute).array.slice();
    this.tubo.userData.largo = lc;
    for (const s of [-1, 1]) {
      malla(new THREE.BoxGeometry(rc * 2.2, rc * 0.5, rc * 0.5).translate(0, 0, (s * lc) / 2 + s * rc * 0.4), oscuro, this.cardan);
      malla(new THREE.BoxGeometry(rc * 0.5, rc * 2.2, rc * 0.5).translate(0, 0, (s * lc) / 2 + s * rc * 0.4), oscuro, this.cardan);
    }
    this.cardan.position.set(0, -a, z - lc / 2 - rc * 0.6);
    this.partes.cardan = this.partes.latigo = [this.tubo];
    z -= lc + rc * 1.2;
    // — Diferencial y ruedas —
    const rk = c.coronaMm * MM * 0.5;
    const nk = 41;
    this.corona = malla(engrane(nk, rk, rk * 0.28, 0, rk * 0.45).rotateY(Math.PI / 2), pinta('--piece-mechanism', { metalness: 0.4, roughness: 0.4 }), this.ruedas);
    this.partes.diferencial = [this.corona];
    const rp = Math.max(0.12, rk / c.relacionFinal);
    malla(new THREE.CylinderGeometry(rp * 0.6, rp, rk * 0.5, 14, 1).rotateX(-Math.PI / 2), acero, this.cardan).position.set(0, 0, -(lc / 2 + rc * 0.9 + rk * 0.25));
    const rr = c.radioRuedaM * 10;
    const via = Math.max(rk * 1.6, rr * 0.95);
    malla(new THREE.CylinderGeometry(eje * 1.2, eje * 1.2, via * 2, 16).rotateZ(Math.PI / 2), acero, this.ruedas);
    if (c.diferencial !== 'abierto') malla(new THREE.CylinderGeometry(rk * 0.42, rk * 0.42, rk * 0.9, 20).rotateZ(Math.PI / 2), c.diferencial === 'bloqueado' ? this.activo : oscuro, this.ruedas);
    else malla(new THREE.BoxGeometry(rk * 0.7, rk * 0.5, rk * 0.5), oscuro, this.ruedas);
    const an = Math.min(2.6, 1.2 + 0.7 * c.agarre);
    for (const s of [-1, 1]) {
      // La llanta de una pieza: banda plana, hombros redondos y el aro por dentro.
      const h = an / 2;
      const perfil = [[0.66, -h * 0.8], [0.84, -h], [0.95, -h * 0.94], [1, -h * 0.72], [1, h * 0.72], [0.95, h * 0.94], [0.84, h], [0.66, h * 0.8], [0.66, -h * 0.8]].map(([k, y]) => new THREE.Vector2(rr * k!, y!));
      malla(new THREE.LatheGeometry(perfil, 44).rotateZ(Math.PI / 2).translate(s * (via + h), 0, 0), goma, this.ruedas);
      const l: THREE.BufferGeometry[] = [];
      for (let k = 0; k < 5; k++) l.push(new THREE.BoxGeometry(0.16, rr * 0.62, rr * 0.14).translate(0, rr * 0.32, 0).rotateX((k * 2 * Math.PI) / 5).translate(s * (via + an * 0.5), 0, 0));
      malla(mergeGeometries(l), acero, this.ruedas);
    }
    this.ruedas.position.set(0, -a, z - rk * 0.55 - rp);
    this.caja.add(this.motorDisco, this.entrada, this.salida);
    this.grupo.add(this.caja, this.cardan, this.ruedas);
    this.yCardan = -a;
  }

  /** La caja va atornillada al bloque y se mece con él; las ruedas están en el piso. El cardán queda en medio. */
  mecer(ladeo: number, x: number, y: number): void {
    this.caja.rotation.z = ladeo;
    this.caja.position.set(x, y, 0);
    this.cardan.position.x = x * 0.5 - (ladeo * this.yCardan) / 2;
    this.cardan.position.y = this.yCardan + y * 0.5;
  }

  cuadro(e: CuadroTren): void {
    if (!this.grupo.visible || !this.tubo || !this.corona) return;
    const g = (rpm: number) => rpm * 6 * RAD * e.dtS * e.factor;
    this.motor += g(e.rpmMotor);
    this.entra += g(e.rpmEntra);
    this.sale += g(e.rpmSale);
    // Pasado medio diente por cuadro ya no se siguen: se ven como un disco. El punto al azar evita que parezcan quietos o al revés.
    const borra = (paso: number, cada: number) => THREE.MathUtils.smoothstep(Math.abs(paso), cada * 0.3, cada * 1.2);
    const azar = (b: number) => (e.calma ? 0 : (Math.random() - 0.5) * b);
    this.motorDisco.rotation.z = -this.motor - azar(borra(g(e.rpmMotor), 1.2)) * 2;
    this.entrada.rotation.z = -this.entra;
    this.salida.rotation.z = this.sale;
    this.cardan.rotation.z = this.sale + azar(borra(g(e.rpmSale), 1.5)) * 2;
    this.ruedas.rotation.x = this.sale / this.final;
    this.pares.forEach((p, k) => {
      const va = k === e.marcha - 1;
      const paso = g(e.rpmEntra);
      const b = borra(paso, (2 * Math.PI) / DIENTES_PAR / 0.5);
      const giro = this.entra + azar(b) * 0.4;
      p.a.rotation.z = -giro;
      // El de abajo engrana con el de arriba: gira al revés y según los dientes.
      p.b.rotation.z = giro * p.razon + Math.PI * p.razon;
      const m = va ? (this.roto === 'caja' ? this.rojo : this.activo) : this.quieto;
      p.a.material = p.b.material = m;
      const v = p.vela.material as THREE.MeshStandardMaterial;
      v.color.copy(m.color);
      v.opacity = b * 0.45;
      p.vela.visible = b > 0.02;
    });
    if (e.roto !== this.roto) this.marcar(e.roto);
    this.doblar(e.roto === 'latigo' || e.roto === 'cardan' ? 1.6 : e.latigo, e.roto !== null);
  }

  private marcar(que: IdEslabon | null): void {
    for (const [m, x] of this.de) m.material = x;
    this.de.clear();
    this.roto = que;
    for (const m of (que && this.partes[que]) || []) {
      this.de.set(m, m.material);
      m.material = this.rojo;
    }
  }

  /** El cardán se arquea al latiguear; partido, se queda doblado. */
  private doblar(cuanto: number, roto: boolean): void {
    const t = this.tubo!;
    if (cuanto === t.userData.cuanto) return;
    t.userData.cuanto = cuanto;
    const p = t.geometry.attributes.position as THREE.BufferAttribute;
    const base = t.userData.base as Float32Array;
    const l = t.userData.largo as number;
    for (let i = 0; i < p.count; i++) {
      const u = base[i * 3 + 2]! / l;
      p.setY(i, base[i * 3 + 1]! + cuanto * l * 0.05 * (roto ? 1 - 2 * Math.abs(u) : Math.cos(Math.PI * u)));
    }
    p.needsUpdate = true;
  }
}
