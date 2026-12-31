// Nodo `mover-mecanismo` (F22, D-195, D-201, `MoverYExplotar.md`): qué pasa al jalar una pieza ya elegida, y el mecanismo movido a mano. Puro: ni escena ni pantalla.
// Mover es una postura de paso (`Mecanismo`): nunca escribe el vehículo. Solo una pieza suelta con relaciones se desliza de verdad, por lo que le queda libre (`deslizar`).
import { Quaternion, Vector3 } from 'three';
import type { Uid, Vec3 } from '../contratos/comunes';
import { papelDeTipo } from '../contratos/motor-chico';
import type { GrafoVehiculo, Union } from '../contratos/vehiculo';
import type { PoseTaller } from '../contratos/vista-piezas';
import { Mecanismo } from '../relaciones/arrastre';
import { loQueSeAcomoda, piezasEnPoses, resolverRelaciones } from '../relaciones/resolver';
import { cajaPieza, cuaternionDe, type BuscarDef } from '../vehiculo/geometria';
import { nucleoUnido, partesUnidas } from '../vehiculo/unido';
import type { MovidoPorRelacion } from '../vehiculo/modelo';
import { nombreCortoDe } from './conectores/nombres';

export interface Rayo {
  origen: Vec3;
  /** Unitaria. */
  dir: Vec3;
}

/** `mueve`: la lleva por su movimiento libre. `base`: no se mueve, y dice por qué. `desliza`: suelta y con relaciones. `separa`: como siempre (D-164). */
export type AlJalar = 'mueve' | 'base' | 'desliza' | 'separa';

/** Con más movimientos libres que estos la pieza va colgando (un vagón de otro): jalarla la separa. */
const LIBERTAD_MAX = 3;

/** Lo que va unido a esa pieza: de otro grupo suelto no depende su movimiento. En la mesa, solo su conjunto. */
function parteDe(g: GrafoVehiculo, uid: Uid, mesa: string | null): GrafoVehiculo {
  const suyo = mesa === null ? g : soloPiezas(g, g.piezas.filter((p) => p.conjunto === mesa).map((p) => p.uid));
  const partes = partesUnidas(suyo);
  const n = partes.get(uid);
  return soloPiezas(suyo, suyo.piezas.filter((p) => partes.get(p.uid) === n).map((p) => p.uid));
}

export function soloPiezas(g: GrafoVehiculo, uids: Iterable<Uid>): GrafoVehiculo {
  const van = new Set(uids);
  if (van.size === g.piezas.length) return g;
  return { ...g, piezas: g.piezas.filter((p) => van.has(p.uid)), uniones: g.uniones.filter((u) => van.has(u.a.pieza) && van.has(u.b.pieza)) };
}

/** Lo que se queda quieto. `esBase`: es la base de verdad (la que sujeta el banco, el bloque de un motor o, en la mesa, la estructura que sostiene lo demás), no solo lo que más pesa. */
export function baseDe(g: GrafoVehiculo, def: BuscarDef, mesa: string | null): { uid: Uid | null; esBase: boolean } {
  if (g.anclaBanco && g.piezas.some((p) => p.uid === g.anclaBanco)) return { uid: g.anclaBanco, esBase: true };
  const nucleo = nucleoUnido(g, def);
  const soloMotor = g.piezas.every((p) => p.conjunto === g.piezas[0]!.conjunto);
  const bloque = soloMotor ? g.piezas.find((p) => papelDeTipo(p.tipo) === 'bloque') : undefined;
  if (bloque) return { uid: bloque.uid, esBase: true };
  if (mesa === null) return { uid: nucleo, esBase: false };
  const articuladas = (uid: Uid) => g.uniones.filter((u) => u.tipo === 'bisagra' && (u.a.pieza === uid || u.b.pieza === uid)).length;
  const sosten = g.piezas.filter((p) => def(p.tipo)?.categoria === 'estructura' && articuladas(p.uid)).sort((a, b) => articuladas(b.uid) - articuladas(a.uid))[0];
  return sosten ? { uid: sosten.uid, esBase: true } : { uid: nucleo, esBase: false };
}

// — Un movimiento, visto desde el punto agarrado —

/** Por dónde va el punto agarrado: una línea, un círculo, otra curva plana, o cualquier lado. */
type Camino =
  | { tipo: 'linea'; punto: Vector3; dir: Vector3; min: number; max: number }
  | { tipo: 'circulo'; centro: Vector3; eje: Vector3; radioM: number }
  | { tipo: 'plano'; punto: Vector3; normal: Vector3 }
  | { tipo: 'libre' };

/** El recorrido del punto agarrado, para dibujarlo. */
export interface Recorrido {
  puntos: Vec3[];
  cerrado: boolean;
}

interface Medido {
  camino: Camino;
  /** El punto agarrado, donde quedaría en el vehículo armado. */
  armado: Vector3;
  puntos: Vector3[];
  /** Los pasos que faltan por mirar; null: ya está todo. */
  sigue: (() => boolean) | null;
  cerrado: boolean;
}

const PASO_GIRO = 10;
/** Menos que esto no es un movimiento, en m. */
const NADA_M = 1e-6;
/** Más cerca del eje que esto, agarrar no da brazo: se gira con el dedo alrededor del eje. */
const BRAZO_MIN_M = 0.004;
const LEJOS_M = 20;
/** Lo que gira «Dar una vuelta», en grados por segundo, y lo que tarda una corredera en ir de punta a punta. */
const GIRO_POR_S = 100;
const IDA_S = 1.4;
/** Una pulsación de ← o →. */
export const PASO_FLECHA_GRADOS = 5;

const v3 = (v: Vec3) => new Vector3(...v);
const aVec = (v: Vector3): Vec3 => [v.x, v.y, v.z];
const entre = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

function masCercaDelRayo(r: Rayo, p: Vector3): Vector3 {
  const [o, d] = [v3(r.origen), v3(r.dir)];
  return o.addScaledVector(d, Math.max(0, p.clone().sub(o).dot(d)));
}
/** Dónde corta el rayo ese plano; null si va casi de lado. */
function enPlano(r: Rayo, punto: Vector3, normal: Vector3): Vector3 | null {
  const [o, d] = [v3(r.origen), v3(r.dir)];
  const c = d.dot(normal);
  if (Math.abs(c) < 0.15) return null;
  const t = punto.clone().sub(o).dot(normal) / c;
  return t > 0 ? o.addScaledVector(d, t) : null;
}

export class SesionMover {
  /** Lo que se ve. */
  private readonly mec: Mecanismo;
  /** Otro igual, para medir recorridos sin mover lo que se ve. */
  private readonly guia: Mecanismo;
  private readonly fijo: Uid | null;
  private readonly esBase: boolean;
  private readonly libres = new Map<Uid, number>();
  private agarre: { uid: Uid; medido: Medido; sinBrazo: boolean } | null = null;
  private vuelta: { uid: Uid; llevado: number; fase: 0 | 1 | 2; meta: { a: Vector3; b: Vector3; dura: number } | null } | null = null;
  private poses_: Map<Uid, PoseTaller> = new Map();
  /** El giro que lleva cada pieza, con sus vueltas. */
  private readonly giros = new Map<Uid, { eje: Vector3; grados: number }>();
  /** Los topes de un movimiento en línea, ya medidos. */
  private readonly medidos = new Map<Uid, Medido>();

  /** `parte`: lo que se mueve junto (`sesionPara`). */
  constructor(
    readonly parte: GrafoVehiculo,
    private readonly def: BuscarDef,
    mesa: string | null,
  ) {
    const b = baseDe(parte, def, mesa);
    [this.fijo, this.esBase] = [b.uid, b.esBase];
    const op = b.uid === null ? {} : { fijo: b.uid };
    this.mec = new Mecanismo(parte, def, op);
    this.guia = new Mecanismo(parte, def, op);
  }

  tiene(uid: Uid): boolean {
    return this.parte.piezas.some((p) => p.uid === uid);
  }

  /** ¿Tiene un movimiento libre que valga la pena llevar con el dedo? */
  mueve(uid: Uid): boolean {
    let n = this.libres.get(uid);
    if (n === undefined) this.libres.set(uid, (n = this.guia.libertad(uid).total));
    return n > 0 && n <= LIBERTAD_MAX;
  }

  /** ¿Es la pieza que sostiene a las que se mueven? */
  esLaBase(uid: Uid): boolean {
    return this.esBase && uid === this.fijo && this.parte.piezas.some((p) => this.mueve(p.uid));
  }

  /** «Fijo: es la base. Jala un pistón o el cigüeñal», con lo que aquí se puede jalar. */
  get motivoBase(): string {
    const nombres: string[] = [];
    const papeles = new Map(this.parte.piezas.filter((p) => this.mueve(p.uid)).map((p) => [papelDeTipo(p.tipo) ?? p.tipo, p]));
    if (papeles.has('piston')) nombres.push('un pistón');
    if (papeles.has('ciguenal')) nombres.push('el cigüeñal');
    if (!nombres.length) for (const p of [...papeles.values()].slice(0, 2)) nombres.push(`«${nombreAlMover(this.parte, this.def, p.uid)}»`);
    return `Fijo: es la base. Jala ${nombres.join(' o ')}`;
  }

  get poses(): ReadonlyMap<Uid, PoseTaller> {
    return this.poses_;
  }
  /** ¿Hay algo fuera de su sitio? */
  get movido(): boolean {
    return this.poses_.size > 0;
  }

  private poner(poses: Map<Uid, PoseTaller>): void {
    this.poses_ = poses;
    // El giro de cada pieza sigue contando al pasar de media vuelta.
    for (const p of this.parte.piezas) {
      const pose = poses.get(p.uid);
      const antes = this.giros.get(p.uid);
      if (!pose && !antes) continue;
      const q = pose ? new Quaternion(...pose.giro).multiply(cuaternionDe(p.rotacion).invert()) : new Quaternion();
      const parteEje = new Vector3(q.x, q.y, q.z);
      if (!antes && parteEje.length() < 1e-5) continue;
      const g = antes ?? { eje: positivo(parteEje.clone().normalize()), grados: 0 };
      const crudo = (2 * Math.atan2(parteEje.dot(g.eje), q.w) * 180) / Math.PI;
      this.giros.set(p.uid, { eje: g.eje, grados: crudo + 360 * Math.round((g.grados - crudo) / 360) });
    }
  }

  // ——— Con el dedo ———

  private corrida(uid: Uid): { q: Quaternion; armada: Vector3; ahora: Vector3 } {
    const p = this.parte.piezas.find((x) => x.uid === uid)!;
    const pose = this.poses_.get(uid);
    return { armada: v3(p.posicion), ahora: v3(pose?.posicion ?? p.posicion), q: pose ? new Quaternion(...pose.giro).multiply(cuaternionDe(p.rotacion).invert()) : new Quaternion() };
  }
  /** Dónde está ahora un punto que en el vehículo armado iba en `armado`. */
  private ahoraDe(uid: Uid, armado: Vector3): Vector3 {
    const c = this.corrida(uid);
    return armado.clone().sub(c.armada).applyQuaternion(c.q).add(c.ahora);
  }

  /** Agarra una pieza por donde se tocó (como se ve ahora). false si no se mueve. */
  agarrar(uid: Uid, punto: Vec3): boolean {
    this.parar();
    if (!this.mueve(uid)) return false;
    const c = this.corrida(uid);
    const armado = v3(punto).sub(c.ahora).applyQuaternion(c.q.clone().invert()).add(c.armada);
    const medido = this.medir(uid, armado);
    this.agarre = { uid, medido, sinBrazo: medido.camino.tipo === 'circulo' && medido.camino.radioM < BRAZO_MIN_M };
    return this.mec.agarrar(uid, punto);
  }

  get agarrada(): Uid | null {
    return this.agarre?.uid ?? null;
  }

  /** Lleva lo agarrado a donde señala el rayo, hasta donde se pueda. Devuelve dónde quedó el punto agarrado. */
  llevar(rayo: Rayo): Vec3 | null {
    const a = this.agarre;
    if (!a) return null;
    const { camino, armado } = a.medido;
    if (camino.tipo === 'circulo') {
      const p = enPlano(rayo, camino.centro, camino.eje) ?? sinEje(masCercaDelRayo(rayo, camino.centro), camino.centro, camino.eje);
      const hacia = p.sub(camino.centro);
      if (hacia.length() < BRAZO_MIN_M) return aVec(this.ahoraDe(a.uid, armado));
      hacia.normalize();
      if (a.sinBrazo) {
        // Por el eje no hay de dónde jalar: desde aquí se lleva por un brazo que apunta al dedo.
        a.sinBrazo = false;
        const brazo = camino.centro.clone().addScaledVector(hacia, 0.05);
        this.mec.agarrar(a.uid, aVec(brazo));
        const c = this.corrida(a.uid);
        a.medido = { ...a.medido, armado: brazo.clone().sub(c.ahora).applyQuaternion(c.q.clone().invert()).add(c.armada), camino: { ...camino, radioM: 0.05 }, puntos: circulo(camino.centro, camino.eje, hacia, 0.05), cerrado: true, sigue: null };
        return aVec(brazo);
      }
      this.poner(this.mec.arrastrar(aVec(camino.centro.clone().addScaledVector(hacia, camino.radioM))).poses);
    } else if (camino.tipo === 'linea') {
      // El punto de la línea más cerca del rayo, sin pasar de sus puntas.
      const [w, d] = [camino.punto.clone().sub(v3(rayo.origen)), v3(rayo.dir)];
      const b = camino.dir.dot(d);
      const s = 1 - b * b < 1e-3 ? 0 : (b * d.dot(w) - camino.dir.dot(w)) / (1 - b * b);
      this.poner(this.mec.arrastrar(aVec(camino.punto.clone().addScaledVector(camino.dir, entre(s, camino.min, camino.max)))).poses);
    } else {
      // Se acerca al rayo en unos pasos: el punto del rayo más cercano cambia al moverse.
      const veces = camino.tipo === 'plano' ? 1 : 3;
      for (let i = 0; i < veces; i++) {
        const aqui = this.ahoraDe(a.uid, armado);
        const meta = (camino.tipo === 'plano' ? enPlano(rayo, camino.punto, camino.normal) : null) ?? masCercaDelRayo(rayo, aqui);
        if (meta.distanceTo(aqui) < 1e-4) break;
        this.poner(this.mec.arrastrar(aVec(meta)).poses);
      }
    }
    return aVec(this.ahoraDe(a.uid, a.medido.armado));
  }

  /** Suelta el dedo: todo queda donde está. */
  soltar(): void {
    this.agarre = null;
    this.mec.soltar();
  }

  // ——— Solo, y con las flechas ———

  /** Mueve el mecanismo de esa pieza un paso: 5° o, si nada gira, una veinteava parte de su recorrido. false si no se pudo. */
  paso(uid: Uid, sentido: 1 | -1): boolean {
    this.parar();
    if (!this.mueve(uid)) return false;
    const antes = this.poses_;
    const r = this.mec.girar(uid, sentido * PASO_FLECHA_GRADOS);
    if (r) {
      this.poner(r.poses);
      return Math.abs(r.grados) > 1e-3;
    }
    const linea = this.lineaDe(uid);
    if (!linea) return false;
    const { a, b } = linea;
    const t = this.lugarEn(uid, linea) + sentido / 20;
    this.irA(uid, a.clone().lerp(b, entre(t, 0, 1)));
    return antes !== this.poses_ && t > -0.049 && t < 1.049;
  }

  /** «Dar una vuelta»: desde aquí, hasta volver aquí. Con un tope va hasta él, vuelve al otro y regresa. false si no se mueve. */
  darVuelta(uid: Uid): boolean {
    this.soltar();
    if (!this.mueve(uid)) return false;
    let meta: { a: Vector3; b: Vector3; dura: number } | null = null;
    if (!this.mec.girar(uid, 0)) {
      const linea = this.lineaDe(uid);
      if (!linea) return false;
      meta = { ...linea, dura: IDA_S };
    }
    this.vuelta = { uid, llevado: meta ? this.lugarEn(uid, meta) : 0, fase: 0, meta };
    this.desde = this.vuelta.llevado;
    return true;
  }
  private desde = 0;

  get dandoVuelta(): boolean {
    return this.vuelta !== null;
  }
  parar(): void {
    this.vuelta = null;
  }

  /** Avanza la vuelta `s` segundos. false cuando terminó. */
  avanzar(s: number): boolean {
    const v = this.vuelta;
    if (!v) return false;
    if (v.meta) {
      // De punta a punta: a `b`, a `a`, y a donde empezó.
      const hacia = [1, 0, this.desde][v.fase]!;
      const d = hacia - v.llevado;
      const paso = Math.min(Math.abs(d), s / v.meta.dura);
      v.llevado += Math.sign(d) * paso;
      this.irA(v.uid, v.meta.a.clone().lerp(v.meta.b, v.llevado));
      if (Math.abs(hacia - v.llevado) < 1e-6) v.fase === 2 ? this.parar() : v.fase++;
      return this.vuelta !== null;
    }
    const pide = v.fase === 0 ? Math.min(GIRO_POR_S * s, 360 - v.llevado) : v.fase === 1 ? -GIRO_POR_S * s : Math.min(GIRO_POR_S * s, -v.llevado);
    const r = this.mec.girar(v.uid, pide)!;
    this.poner(r.poses);
    v.llevado += r.grados;
    const topo = Math.abs(r.grados) < Math.abs(pide) * 0.5;
    if (v.fase === 0 && v.llevado >= 360 - 1e-3) this.parar();
    else if (v.fase === 2 && (topo || v.llevado >= -1e-3)) this.parar();
    else if (topo) v.fase++;
    if (v.fase === 2 && v.llevado >= 0) this.parar();
    return this.vuelta !== null;
  }

  /** «Volver a como estaba». */
  volver(): void {
    this.parar();
    this.agarre = null;
    this.mec.volver();
    this.poses_ = new Map();
    this.giros.clear();
  }

  private irA(uid: Uid, meta: Vector3): void {
    const p = this.parte.piezas.find((x) => x.uid === uid)!;
    this.mec.agarrar(uid, aVec(this.ahoraDe(uid, v3(p.posicion))));
    this.poner(this.mec.arrastrar(aVec(meta)).poses);
    this.mec.soltar();
  }
  /** Las puntas por donde corre el centro de una pieza que va en línea. */
  private lineaDe(uid: Uid): { a: Vector3; b: Vector3 } | null {
    const m = this.medirCentro(uid);
    if (m.camino.tipo !== 'linea') return null;
    const { punto, dir, min, max } = m.camino;
    return { a: punto.clone().addScaledVector(dir, min), b: punto.clone().addScaledVector(dir, max) };
  }
  private lugarEn(uid: Uid, l: { a: Vector3; b: Vector3 }): number {
    const p = this.ahoraDe(uid, v3(this.parte.piezas.find((x) => x.uid === uid)!.posicion));
    const d = l.b.clone().sub(l.a);
    return entre(p.sub(l.a).dot(d) / d.lengthSq(), 0, 1);
  }

  // ——— Medir el recorrido ———

  private medirCentro(uid: Uid): Medido {
    let m = this.medidos.get(uid);
    if (!m) this.medidos.set(uid, (m = this.medir(uid, v3(this.parte.piezas.find((x) => x.uid === uid)!.posicion))));
    while (m.sigue?.()) continue;
    return m;
  }

  /** Mira por dónde va un punto de la pieza. Lo primero basta para seguir al dedo; el resto del recorrido se mide de a poco (`medirMas`). */
  private medir(uid: Uid, armado: Vector3): Medido {
    const g = this.guia;
    g.volver();
    const libre: Medido = { camino: { tipo: 'libre' }, armado, puntos: [], sigue: null, cerrado: false };
    if (g.movimientos(uid) !== 1) return libre;
    const p = this.parte.piezas.find((x) => x.uid === uid)!;
    const [q0, centro] = [cuaternionDe(p.rotacion).invert(), v3(p.posicion)];
    const mirar = (poses: ReadonlyMap<Uid, PoseTaller>) => {
      const pose = poses.get(uid);
      const q = pose ? new Quaternion(...pose.giro).multiply(q0) : new Quaternion();
      const pos = pose ? v3(pose.posicion) : centro;
      return { q, punto: armado.clone().sub(centro).applyQuaternion(q).add(pos) };
    };
    const r1 = g.girar(uid, PASO_GIRO);
    if (!r1) return this.medirCorredera(uid, armado, libre);
    // Junto a un tope, los primeros pasos van para el otro lado.
    let sentido = 1;
    let m1 = mirar(r1.poses);
    if (Math.abs(r1.grados) < PASO_GIRO / 2) {
      g.volver();
      sentido = -1;
      m1 = mirar(g.girar(uid, -PASO_GIRO)!.poses);
    }
    const m2 = mirar(g.girar(uid, sentido * PASO_GIRO)!.poses);
    const puntos = [armado.clone(), m1.punto, m2.punto];
    const medido: Medido = { camino: caminoDe(puntos, m1.q, m2.q), armado, puntos, sigue: null, cerrado: false };
    const medidas = () => {
      const c = medido.camino;
      if (c.tipo !== 'linea') return;
      const s = medido.puntos.map((x) => x.clone().sub(c.punto).dot(c.dir));
      [c.min, c.max] = [Math.min(...s), Math.max(...s)];
    };
    // La guía se comparte: si alguien midió otra cosa mientras, se vuelve a llevar a donde iba.
    let llevado = 2 * sentido * PASO_GIRO;
    let hacia = sentido;
    const topes: number[] = [];
    // Mientras no se sepa dónde terminan, las puntas no frenan.
    if (medido.camino.tipo === 'linea') [medido.camino.min, medido.camino.max] = [-LEJOS_M, LEJOS_M];
    let duena = {};
    this.duenaDeGuia = duena;
    medido.sigue = () => {
      if (this.duenaDeGuia !== duena) {
        this.duenaDeGuia = duena = {};
        g.volver();
        g.girar(uid, llevado);
      }
      const r = g.girar(uid, hacia * PASO_GIRO)!;
      llevado += r.grados;
      const x = mirar(r.poses).punto;
      if (hacia === sentido) puntos.push(x);
      else puntos.unshift(x);
      const cierra = Math.abs(llevado) >= 360 - 1e-3;
      if (Math.abs(r.grados) < PASO_GIRO / 2) {
        topes.push(llevado);
        if (topes.length === 1) {
          g.volver();
          [hacia, llevado] = [-sentido, 0];
          return true;
        }
      } else if (!cierra) return true;
      medido.cerrado = cierra;
      medido.sigue = null;
      medidas();
      return false;
    };
    return medido;
  }
  private duenaDeGuia: object = {};

  /** Lo que solo corre: se jala lejos por cada lado, y donde para está la punta. */
  private medirCorredera(uid: Uid, armado: Vector3, libre: Medido): Medido {
    const g = this.guia;
    this.duenaDeGuia = {};
    const hasta = (dir: Vector3, lejos: number): Vector3 => {
      g.volver();
      g.agarrar(uid, aVec(armado));
      const pose = g.arrastrar(aVec(armado.clone().addScaledVector(dir, lejos))).poses.get(uid);
      return pose ? armado.clone().add(v3(pose.posicion).sub(v3(this.parte.piezas.find((x) => x.uid === uid)!.posicion))) : armado.clone();
    };
    for (const eje of [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)]) {
      for (const s of [1, -1]) {
        const corrido = hasta(eje.clone().multiplyScalar(s), 0.01).sub(armado);
        if (corrido.length() < 1e-4) continue;
        const dir = corrido.normalize();
        const [a, b] = [hasta(dir, -LEJOS_M), hasta(dir, LEJOS_M)];
        const camino: Camino = { tipo: 'linea', punto: armado.clone(), dir, min: a.clone().sub(armado).dot(dir), max: b.clone().sub(armado).dot(dir) };
        return { camino, armado, puntos: [a, b], sigue: null, cerrado: false };
      }
    }
    return libre;
  }

  /** Sigue midiendo el recorrido de lo agarrado, hasta `ms`. true si quedó completo ahora. */
  medirMas(ms: number): boolean {
    const m = this.agarre?.medido;
    if (!m?.sigue) return false;
    const fin = performance.now() + ms;
    while (m.sigue) if (!m.sigue() || performance.now() > fin) break;
    return m.sigue === null;
  }

  /** El recorrido del punto agarrado, ya medido entero; null si va por cualquier lado o todavía se mide. */
  get recorrido(): Recorrido | null {
    const m = this.agarre?.medido;
    return m && !m.sigue && m.puntos.length > 1 ? { puntos: m.puntos.map(aVec), cerrado: m.cerrado } : null;
  }

  // ——— Lo que se lee ———

  /** «Pistón 4 · bajó 80 de 80 mm», «Cigüeñal · 124°» (hacia atrás, «−34°»). Con más de un movimiento libre, los grados si giró y los mm si solo se corrió. */
  texto(uid: Uid): string {
    const nombre = nombreAlMover(this.parte, this.def, uid);
    const m = this.agarre?.uid === uid ? this.agarre.medido : null;
    const camino = m?.camino;
    const grados = this.giros.get(uid)?.grados ?? 0;
    const mm = (x: number) => Math.round(x * 1000);
    if (camino?.tipo === 'linea') {
      const s = this.ahoraDe(uid, m!.armado).sub(camino.punto).dot(camino.dir);
      if (m!.sigue) return nombre;
      const total = mm(camino.max - camino.min);
      // Vertical: desde lo más alto. De lado: desde donde empieza su recorrido.
      const vertical = Math.abs(camino.dir.y) > 0.7;
      const desdeAlto = vertical === camino.dir.y > 0 ? camino.max - s : s - camino.min;
      return `${nombre} · ${vertical ? 'bajó' : 'corrió'} ${mm(desdeAlto)} de ${total} mm`;
    }
    const giro = Math.round(grados) % 360;
    if (camino?.tipo === 'circulo' || Math.abs(Math.round(grados)) >= 1) return `${nombre} · ${giro < 0 ? '−' : ''}${Math.abs(giro)}°`;
    const c = this.corrida(uid);
    return `${nombre} · corrió ${mm(c.ahora.distanceTo(c.armada))} mm`;
  }
}

/** «Pistón 4», no «Pistón de motor 4»: aquí se ve de qué es. */
export const nombreAlMover = (g: GrafoVehiculo, def: BuscarDef, uid: Uid): string => nombreCortoDe(g, def, uid).replace(/ de motor\b/, '');

/** Un eje y su contrario son el mismo giro: el que apunta hacia lo positivo. */
function positivo(e: Vector3): Vector3 {
  const mayor = [e.x, e.y, e.z].reduce((m, x) => (Math.abs(x) > Math.abs(m) + 1e-6 ? x : m), 0);
  return mayor < 0 ? e.negate() : e;
}
const sinEje = (p: Vector3, centro: Vector3, eje: Vector3): Vector3 => p.addScaledVector(eje, -p.clone().sub(centro).dot(eje));

function circulo(centro: Vector3, eje: Vector3, hacia: Vector3, radioM: number): Vector3[] {
  return Array.from({ length: 37 }, (_, i) => hacia.clone().applyAxisAngle(eje, (i * Math.PI) / 18).multiplyScalar(radioM).add(centro));
}

/** Qué camino es, por cómo se movió la pieza en dos pasos: gira en un mismo eje, va recta o va por un plano. */
function caminoDe([p0, p1, p2]: Vector3[], q1: Quaternion, q2: Quaternion): Camino {
  const giro = (a: Vector3, b: Vector3, q: Quaternion) => {
    const eje = new Vector3(q.x, q.y, q.z);
    const seno = eje.length();
    if (seno < 1e-5) return null;
    eje.divideScalar(seno);
    // El punto que no se mueve: en la mediatriz de lo que se corrió, a la distancia que da el giro.
    const c = a.clone().add(b).multiplyScalar(0.5).add(eje.clone().cross(b.clone().sub(a)).multiplyScalar(q.w / (2 * seno)));
    return { eje, c };
  };
  const [g1, g2] = [giro(p0!, p1!, q1), giro(p0!, p2!, q2)];
  if (g1 && g2 && g1.c.distanceTo(g2.c) < 1e-5) return { tipo: 'circulo', centro: g1.c, eje: positivo(g1.eje), radioM: g1.c.distanceTo(p0!) };
  const [d1, d2] = [p1!.clone().sub(p0!), p2!.clone().sub(p0!)];
  if (d2.length() < NADA_M) return { tipo: 'libre' };
  const normal = d1.clone().cross(d2);
  if (normal.length() <= 1e-4 * d1.length() * d2.length()) return { tipo: 'linea', punto: p0!.clone(), dir: d2.normalize(), min: -LEJOS_M, max: LEJOS_M };
  return { tipo: 'plano', punto: p0!.clone(), normal: normal.normalize() };
}

// ——— Qué pasa al jalar ———

/** La sesión del mecanismo de esa pieza. Con el mismo vehículo se guarda y se vuelve a usar: armarla cuesta. */
export const sesionPara = (g: GrafoVehiculo, def: BuscarDef, uid: Uid, mesa: string | null): SesionMover => new SesionMover(parteDe(g, uid, mesa), def, mesa);

/** ¿Está suelta y atada por alguna relación encendida a lo que no se mueve con ella? */
export function puedeDeslizar(g: GrafoVehiculo, def: BuscarDef, uid: Uid): boolean {
  const suyas = new Set(loQueSeAcomoda(g, uid));
  const nucleo = nucleoUnido(g, def);
  if (nucleo === null || suyas.has(nucleo)) return false;
  return !!g.relaciones?.some((r) => !r.apagada && suyas.has(r.a.pieza) !== suyas.has(r.b.pieza));
}

/** Qué hace jalar esa pieza. Pura. */
export function queHaceAlJalar(s: SesionMover, g: GrafoVehiculo, def: BuscarDef, uid: Uid): AlJalar {
  if (s.mueve(uid)) return 'mueve';
  if (s.esLaBase(uid)) return 'base';
  return puedeDeslizar(g, def, uid) ? 'desliza' : 'separa';
}

// ——— Deslizar una suelta por lo que le dejan sus relaciones ———

export interface Deslizada {
  poses: ReadonlyMap<Uid, PoseTaller>;
  movido: MovidoPorRelacion;
}

/** Corre lo suelto de `uid` por `corrida` y lo deja en lo más cerca que cumple sus relaciones; null si no hay cómo o quedaría bajo el suelo. Pura. */
export function deslizar(g: GrafoVehiculo, def: BuscarDef, uid: Uid, corrida: Vec3): Deslizada | null {
  const mueve = new Set(loQueSeAcomoda(g, uid));
  const corridas = g.piezas.map((p) => (mueve.has(p.uid) ? { ...p, posicion: p.posicion.map((x, i) => x + corrida[i]!) as Vec3 } : p));
  const r = resolverRelaciones({ ...g, piezas: corridas }, def, g.relaciones ?? [], { mueve: [...mueve] });
  if (!r.ok) return null;
  const { poses } = r;
  const piezas = piezasEnPoses(g, poses).filter((p) => mueve.has(p.uid));
  if (piezas.some((p) => def(p.tipo) && cajaPieza(def(p.tipo)!, p).min.y < -1e-3)) return null;
  const antes = g.piezas.find((p) => p.uid === uid)!;
  const q = new Quaternion(...poses.get(uid)!.giro).multiply(cuaternionDe(antes.rotacion).invert());
  const [de, a] = [v3(antes.posicion), v3(poses.get(uid)!.posicion)];
  const llevar = (v: Vec3) => aVec(v3(v).sub(de).applyQuaternion(q).add(a));
  const uniones = g.uniones
    .filter((u) => mueve.has(u.a.pieza) && (u.ancla || u.eje))
    .map((u): Union => ({ ...u, ...(u.ancla ? { ancla: llevar(u.ancla) } : {}), ...(u.eje ? { eje: aVec(v3(u.eje).applyQuaternion(q)) } : {}) }));
  return { poses, movido: { poses: new Map(piezas.map((p) => [p.uid, p])), uniones } };
}
