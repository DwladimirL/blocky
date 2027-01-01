// Nodo `relaciones` (F22): jalar una pieza de un mecanismo en el taller y que lo demás la siga por sus uniones (cinemática inversa): bisagras, correderas, rótulas, bisagras con
// motor, pistones, engranajes, correas, cremalleras y levas. Es una postura de paso: devuelve dónde se ve cada pieza y nunca escribe el plano, porque el recorrido de una
// corredera o de un pistón se cuenta desde como se armó. Puro: sin física ni escena.
//
// Cada cuerpo (lo unido sin pasar por una articulación) tiene seis incógnitas, y cada articulación, sus ecuaciones. Un paso acerca lo agarrado al dedo y después se corrige hasta
// que todas las uniones cierran otra vez; si no cierran, el paso se achica o no se da.
import { Quaternion, Vector3 } from 'three';
import { esUnionAcople } from '../contratos/catalogo';
import type { Uid, Vec3 } from '../contratos/comunes';
import { unionesSinRomper, type GrafoVehiculo } from '../contratos/vehiculo';
import { gruposFijos } from '../fisica/puras';
import { masaPiezaKg } from '../fisica/ruedas';
import { esUnionDeBridas } from '../transmision';
import { relacionAcople } from '../vehiculo/acoples';
import { cajaPieza, cuaternionDe, puntosEnVehiculo, type BuscarDef } from '../vehiculo/geometria';
import { nucleoUnido } from '../vehiculo/unido';
import { deTraves } from './ecuaciones';
import { autovectores, errorDe, pasoAmortiguado, rangoYLibres, type Fila } from './nucleo/minimos';
import { libertadDe } from './resolver';
import type { Libertad, Pose } from './tipos';

/** Las uniones cierran si su error total es menor que esto, relativo al tamaño del mecanismo. */
const CIERRA = 1e-8;
/** Lo que pesan las uniones frente al dedo mientras se busca el paso. */
const PESO_UNION = 100;
const AMORTIGUACION = 1e-8;
/** Lo más que gira o avanza un cuerpo en un paso, en rad o relativo al tamaño: más, y una biela podría saltar al otro lado. */
const PASO_MAX = 0.2;
const PASOS = 60;
/** Lo que se empuja para salir de un punto muerto, en rad. */
const EMPUJON = 0.08;
/** Cerca de un punto muerto: lo agarrado avanza menos que esto por lo que gira o avanza lo demás, relativo al tamaño. */
const CASI_MUERTO = 0.08;

type TipoArticulacion = 'bisagra' | 'corredera' | 'rotula';

/** Una articulación entre dos cuerpos, con su eje y su ancla como se armó. */
interface Articulacion {
  /** La unión, o la pieza si es un actuador. */
  uid: Uid;
  tipo: TipoArticulacion;
  a: number;
  b: number;
  eje: Vector3;
  ancla: Vector3;
  /** Los topes de su coordenada (de b respecto de a), en rad o en m. */
  topes?: [number, number];
  /** Su lugar en `coordenadas`; −1 en una rótula. */
  coordenada: number;
}
/** Cuánto giró o avanzó `b` respecto de `a` desde como se armó: en rad (cuenta las vueltas) o en m. */
interface Coordenada {
  a: number;
  b: number;
  eje: Vector3;
  ancla: Vector3;
  desliza: boolean;
}
interface Tope {
  uid: Uid;
  coordenada: number;
  min: number;
  max: number;
}
interface Acople {
  a: number;
  b: number;
  relacion: number;
  perfil?: { amplitudM: number; fase: number };
}

interface Estado {
  giros: Quaternion[];
  /** Lo que se corrió el centro de cada cuerpo. */
  avances: Vector3[];
  coordenadas: number[];
}

/** Lo que se puede mover junto: los cuerpos a los que se llega por articulaciones sin pasar por el que está quieto. */
interface Tramo {
  cuerpos: number[];
  /** Por cuerpo, su lugar en las incógnitas; −1 si está quieto. */
  lugar: Map<number, number>;
  articulaciones: Articulacion[];
  acoples: Acople[];
  topes: Tope[];
  tamanoM: number;
}

export interface ResultadoArrastre {
  /** Dónde se ve cada pieza que ya no está como se armó. Las demás, donde dice el plano. */
  poses: Map<Uid, Pose>;
  /** true si lo agarrado llegó al dedo (a menos de 1 mm). */
  llega: boolean;
  /** Lo que le faltó, en m. */
  faltaM: number;
  /** La corredera, la bisagra con motor o el pistón que llegó a su tope y no deja seguir; null si no es por eso. Es el uid de la unión o de la pieza actuador. */
  tope: Uid | null;
}

export interface OpcionesMecanismo {
  /** La pieza que se queda quieta. Sin esto, la que sujeta el banco o el núcleo del vehículo. */
  fijo?: Uid;
}

export class Mecanismo {
  private readonly cuerpoDe = new Map<Uid, number>();
  private readonly piezasDe: Uid[][];
  private readonly centros: Vector3[];
  private readonly masas: number[];
  private readonly articulaciones: Articulacion[] = [];
  private readonly coordenadas: Coordenada[] = [];
  private readonly topes: Tope[] = [];
  private readonly acoples: Acople[] = [];
  private readonly quieto: number;
  /** Los cuerpos que solo giran sobre un eje fijo en ellos: por mucho que giren en un paso, no se salen de sitio. */
  private readonly giraEnSuSitio: boolean[];
  private readonly tramos = new Map<number, Tramo>();
  private estado: Estado;
  private agarre: { cuerpo: number; tramo: Tramo; punto: Vector3 } | null = null;
  /** Hacia dónde se movió todo en el último paso: con esto se pasa un punto muerto sin dar la vuelta. */
  private inercia: { tramo: Tramo; x: number[] } | null = null;

  /**
   * Lee el mecanismo del plano; no lo cambia ni lo guarda. Si el plano cambia, se hace otro. Las bridas de la transmisión no pasan el giro aquí: lo de cada lado se mueve por su
   * cuenta. Las uniones rotas no cuentan.
   */
  constructor(
    private readonly grafo: GrafoVehiculo,
    private readonly def: BuscarDef,
    op: OpcionesMecanismo = {},
  ) {
    const g: GrafoVehiculo = { ...grafo, uniones: unionesSinRomper(grafo.uniones).filter((u) => !esUnionDeBridas(u)) };
    this.piezasDe = gruposFijos(g, def);
    this.piezasDe.forEach((l, i) => l.forEach((u) => this.cuerpoDe.set(u, i)));
    const pieza = new Map(grafo.piezas.map((p) => [p.uid, p]));
    this.masas = this.piezasDe.map((l) => l.reduce((s, u) => (def(pieza.get(u)!.tipo) ? s + masaPiezaKg(def(pieza.get(u)!.tipo)!, pieza.get(u)!) : s), 0));
    this.centros = this.piezasDe.map((l) => l.reduce((c, u) => c.add(new Vector3(...pieza.get(u)!.posicion)), new Vector3()).divideScalar(l.length));
    const fijo = [op.fijo, grafo.anclaBanco, nucleoUnido(grafo, def)].find((u) => u != null && this.cuerpoDe.has(u));
    this.quieto = fijo != null ? this.cuerpoDe.get(fijo)! : -1;
    this.leerArticulaciones(g);
    this.leerAcoples(g);
    this.giraEnSuSitio = this.piezasDe.map((_, c) => {
      const suyas = this.articulaciones.filter((j) => j.a === c || j.b === c);
      const primera = suyas[0];
      if (!primera || !suyas.every((j) => j.tipo === 'bisagra' && mismaLinea(j, primera))) return false;
      this.centros[c] = primera.ancla.clone();
      return true;
    });
    this.estado = this.armado();
  }

  private armado(): Estado {
    return { giros: this.piezasDe.map(() => new Quaternion()), avances: this.piezasDe.map(() => new Vector3()), coordenadas: this.coordenadas.map(() => 0) };
  }

  private leerArticulaciones(g: GrafoVehiculo): void {
    const pieza = new Map(g.piezas.map((p) => [p.uid, p]));
    const agregar = (x: Omit<Articulacion, 'coordenada'>) => {
      const j: Articulacion = { ...x, coordenada: x.tipo === 'rotula' ? -1 : this.coordenada({ a: x.a, b: x.b, eje: x.eje, ancla: x.ancla, desliza: x.tipo === 'corredera' }) };
      this.articulaciones.push(j);
      // El 0 siempre cabe: así se armó.
      if (j.topes) this.topes.push({ uid: j.uid, coordenada: j.coordenada, min: Math.min(0, j.topes[0]), max: Math.max(0, j.topes[1]) });
    };
    // El ancla, el eje y su signo, como los pone la física al armar la prueba (`simulacion.ts`).
    for (const u of g.uniones) {
      if (u.tipo !== 'bisagra' && u.tipo !== 'corredera' && u.tipo !== 'rotula') continue;
      const [a, b] = [this.cuerpoDe.get(u.a.pieza), this.cuerpoDe.get(u.b.pieza)];
      if (a === undefined || b === undefined || a === b) continue;
      const pa = pieza.get(u.a.pieza)!;
      const da = this.def(pa.tipo);
      const punto = da && puntosEnVehiculo(da, pa).find((x) => x.id === u.a.punto);
      // La bisagra de una rueda en un punto cualquiera de una cara (D-90) no guarda su eje: es el de la rueda, de través a esa cara.
      const normal = punto?.normal ?? (u.a.normal ? new Vector3(...u.a.normal) : undefined);
      if (!punto && (!u.ancla || (!u.eje && !normal && u.tipo !== 'rotula'))) continue;
      const eje = u.eje ? new Vector3(...u.eje) : (normal?.clone() ?? new Vector3(0, 1, 0));
      if (!u.eje && pa.espejada && u.tipo !== 'corredera') eje.negate();
      agregar({ uid: u.uid, tipo: u.tipo, a, b, eje: eje.normalize(), ancla: u.ancla ? new Vector3(...u.ancla) : punto!.posicion.clone(), ...(u.tipo === 'corredera' ? { topes: u.recorrido ?? [0, 0.5] } : {}) });
    }
    for (const p of g.piezas) {
      const d = this.def(p.tipo);
      const act = d?.actuador;
      if (!d || !act) continue;
      const u = g.uniones.find((x) => x.tipo === 'fija' && ((x.a.pieza === p.uid && x.a.punto !== 'base') || (x.b.pieza === p.uid && x.b.punto !== 'base')));
      if (!u) continue;
      const [punto, colgada] = u.a.pieza === p.uid ? [u.a.punto, u.b.pieza] : [u.b.punto, u.a.pieza];
      const [a, b] = [this.cuerpoDe.get(p.uid)!, this.cuerpoDe.get(colgada)];
      const pu = puntosEnVehiculo(d, p).find((x) => x.id === punto);
      if (b === undefined || a === b || !pu) continue;
      const desliza = act.tipo === 'piston';
      const eje = pu.normal.clone().normalize();
      if (p.espejada && !desliza) eje.negate();
      const aRad = desliza ? 1 : Math.PI / 180;
      agregar({ uid: p.uid, tipo: desliza ? 'corredera' : 'bisagra', a, b, eje, ancla: new Vector3(...p.posicion), ...(p.actuador?.giro ? {} : { topes: [act.recorrido[0] * aRad, act.recorrido[1] * aRad] }) });
    }
  }

  private coordenada(c: Coordenada): number {
    return this.coordenadas.push(c) - 1;
  }

  /** Los engranajes, correas, cremalleras y levas, cada lado medido contra lo que lo sostiene, como en la física (`armarAcoples`). */
  private leerAcoples(g: GrafoVehiculo): void {
    const ladoDe = (uid: Uid, ejePieza: Vector3, desliza: boolean): number | null => {
      const c = this.cuerpoDe.get(uid);
      const p = g.piezas.find((x) => x.uid === uid);
      if (c === undefined || !p) return null;
      let mejor: { j: Articulacion; d: number } | null = null;
      for (const j of this.articulaciones) {
        if ((j.a !== c && j.b !== c) || j.tipo === 'rotula' || (j.tipo === 'corredera') !== desliza || Math.abs(j.eje.dot(ejePieza)) < 0.99) continue;
        const d = desliza ? 0 : fueraDe(new Vector3(...p.posicion), j);
        if (!mejor || d < mejor.d) mejor = { j, d };
      }
      if (!mejor) return null;
      const { j } = mejor;
      let otro = j.a === c ? j.b : j.a;
      if (!desliza && this.def(p.tipo)?.acople?.dientesAjustables) otro = this.soporteDelEje(g, j, otro, c) ?? otro;
      return this.coordenada({ a: otro, b: c, eje: j.eje.clone().multiplyScalar(Math.sign(j.eje.dot(ejePieza))), ancla: j.ancla, desliza });
    };
    for (const u of g.uniones) {
      if (!esUnionAcople(u.tipo)) continue;
      const r = relacionAcople(g, this.def, u.a.pieza, u.b.pieza, u.tipo);
      if (!r.ok) continue;
      const [a, b] = [ladoDe(u.a.pieza, r.ejeA, r.deslizaA), ladoDe(u.b.pieza, r.ejeB, r.deslizaB)];
      if (a !== null && b !== null) this.acoples.push({ a, b, relacion: r.relacion, ...(r.perfil ? { perfil: r.perfil } : {}) });
    }
  }

  /** El cuerpo que sostiene al Eje en el que va un engranaje chico: otro sobre la misma línea que tiene además alguna articulación fuera de ella (D-153). */
  private soporteDelEje(g: GrafoVehiculo, en: Articulacion, eje: number, engranaje: number): number | null {
    const enLinea = (j: Articulacion) => j.tipo === 'bisagra' && mismaLinea(j, en);
    const engranado = (c: number) => g.piezas.some((p) => this.cuerpoDe.get(p.uid) === c && this.def(p.tipo)?.acople);
    for (const j of this.articulaciones) {
      const otro = j.a === eje ? j.b : j.b === eje ? j.a : null;
      if (otro === null || otro === engranaje || !enLinea(j)) continue;
      if (this.articulaciones.some((y) => (y.a === otro || y.b === otro) && !enLinea(y)) && !engranado(otro)) return otro;
    }
    return null;
  }

  private tramoDe(cuerpo: number): Tramo {
    const hecho = this.tramos.get(cuerpo);
    if (hecho) return hecho;
    const dentro = new Set([cuerpo]);
    const enlaces = [
      ...this.articulaciones.map((j) => [j.a, j.b]),
      ...this.acoples.map((x) => [x.a, x.b].flatMap((k) => [this.coordenadas[k]!.a, this.coordenadas[k]!.b])),
    ];
    for (let crece = true; crece; ) {
      crece = false;
      for (const l of enlaces) {
        const libres = l.filter((c) => c !== this.quieto);
        if (libres.some((c) => dentro.has(c)) && !libres.every((c) => dentro.has(c))) {
          for (const c of libres) dentro.add(c);
          crece = true;
        }
      }
    }
    const toca = (c: number) => dentro.has(c);
    const articulaciones = this.articulaciones.filter((j) => toca(j.a) || toca(j.b));
    const cuerpos = [...dentro].sort((x, y) => x - y);
    // Sin nada que lo sujete a lo quieto, se queda el más pesado: jalar una pieza mueve las demás respecto de él.
    const sujeto = articulaciones.some((j) => j.a === this.quieto || j.b === this.quieto);
    const base = sujeto || cuerpos.length < 2 ? -1 : cuerpos.reduce((m, c) => (this.masas[c]! > this.masas[m]! ? c : m));
    const lugar = new Map<number, number>();
    for (const c of cuerpos) if (c !== base) lugar.set(c, lugar.size);
    const puntos = [...articulaciones.map((j) => j.ancla), ...cuerpos.map((c) => this.centros[c]!)];
    // Una pieza sola no tiene anclas: su tamaño es el suyo.
    if (!articulaciones.length) {
      for (const p of this.grafo.piezas) {
        const d = this.def(p.tipo);
        if (!d || !toca(this.cuerpoDe.get(p.uid)!)) continue;
        const caja = cajaPieza(d, p);
        puntos.push(caja.min, caja.max);
      }
    }
    const medio = puntos.reduce((s, p) => s.add(p), new Vector3()).divideScalar(puntos.length);
    const t: Tramo = {
      cuerpos,
      lugar,
      articulaciones,
      acoples: this.acoples.filter((x) => toca(this.coordenadas[x.a]!.b) || toca(this.coordenadas[x.b]!.b)),
      topes: this.topes.filter((x) => toca(this.coordenadas[x.coordenada]!.a) || toca(this.coordenadas[x.coordenada]!.b)),
      tamanoM: Math.max(0.01, ...puntos.map((p) => p.distanceTo(medio))),
    };
    for (const c of cuerpos) this.tramos.set(c, t);
    return t;
  }

  // — Lo que se ve de un cuerpo en un estado —
  private centroEn(e: Estado, c: number): Vector3 {
    return this.centros[c]!.clone().add(e.avances[c]!);
  }
  private puntoEn(e: Estado, c: number, armado: Vector3): Vector3 {
    return armado.clone().sub(this.centros[c]!).applyQuaternion(e.giros[c]!).add(this.centroEn(e, c));
  }

  private avanzar(e: Estado, t: Tramo, x: readonly number[], k: number): Estado {
    const n: Estado = { giros: [...e.giros], avances: [...e.avances], coordenadas: [...e.coordenadas] };
    const giroDe = (c: number) => {
      const i = t.lugar.get(c);
      return i === undefined ? new Vector3() : new Vector3(x[6 * i + 3], x[6 * i + 4], x[6 * i + 5]).multiplyScalar(k);
    };
    for (const [c, i] of t.lugar) {
      n.avances[c] = e.avances[c]!.clone().addScaledVector(new Vector3(x[6 * i], x[6 * i + 1], x[6 * i + 2]), k * t.tamanoM);
      const w = giroDe(c);
      const angulo = w.length();
      if (angulo > 1e-15) n.giros[c] = new Quaternion().setFromAxisAngle(w.divideScalar(angulo), angulo).multiply(e.giros[c]!).normalize();
    }
    this.coordenadas.forEach((c, i) => {
      if (!t.lugar.has(c.a) && !t.lugar.has(c.b)) return;
      const eje = c.eje.clone().applyQuaternion(n.giros[c.a]!);
      if (c.desliza) n.coordenadas[i] = this.puntoEn(n, c.b, c.ancla).sub(this.puntoEn(n, c.a, c.ancla)).dot(eje);
      else {
        const q = n.giros[c.a]!.clone().invert().multiply(n.giros[c.b]!);
        const crudo = 2 * Math.atan2(new Vector3(q.x, q.y, q.z).dot(c.eje), q.w);
        // La vuelta que toca: la más cercana a lo que se esperaba.
        const espera = e.coordenadas[i]! + giroDe(c.b).sub(giroDe(c.a)).dot(eje);
        n.coordenadas[i] = crudo + 2 * Math.PI * Math.round((espera - crudo) / (2 * Math.PI));
      }
    });
    return n;
  }

  // — Ecuaciones —
  /** Una fila en blanco y cómo le suma cada cuerpo: `gp`, lo que cambia con un punto suyo en `en`; `gw`, con su giro. */
  private fila(t: Tramo, e: Estado, r: number, partes: readonly { c: number; gp?: Vector3; en?: Vector3; gw?: Vector3 }[]): Fila {
    const j = new Array<number>(6 * t.lugar.size).fill(0);
    for (const { c, gp, en, gw } of partes) {
      const i = t.lugar.get(c);
      if (i === undefined) continue;
      const w = gw ? gw.clone() : new Vector3();
      if (gp) {
        j[6 * i]! += gp.x;
        j[6 * i + 1]! += gp.y;
        j[6 * i + 2]! += gp.z;
        w.addScaledVector(en!.clone().sub(this.centroEn(e, c)).cross(gp), 1 / t.tamanoM);
      }
      j[6 * i + 3]! += w.x;
      j[6 * i + 4]! += w.y;
      j[6 * i + 5]! += w.z;
    }
    return { r, j };
  }

  /** La coordenada (en rad, o relativa al tamaño si desliza) menos `valor`, por `k`. */
  private partesDeCoordenada(e: Estado, i: number, k: number): { c: number; gp?: Vector3; en?: Vector3; gw?: Vector3 }[] {
    const c = this.coordenadas[i]!;
    const eje = c.eje.clone().applyQuaternion(e.giros[c.a]!).multiplyScalar(k);
    const menos = eje.clone().negate();
    if (!c.desliza) return [{ c: c.a, gw: menos }, { c: c.b, gw: eje }];
    // Medida en el punto de `b`: así un giro de `a` también cuenta.
    const en = this.puntoEn(e, c.b, c.ancla);
    return [{ c: c.a, gp: menos, en }, { c: c.b, gp: eje, en }];
  }
  private unidad = (t: Tramo, i: number) => (this.coordenadas[i]!.desliza ? t.tamanoM : 1);

  private filasDeUniones(t: Tramo, e: Estado, activos: ReadonlyMap<Tope, number>): Fila[] {
    const filas: Fila[] = [];
    const L = t.tamanoM;
    for (const j of t.articulaciones) {
      const [qa, qb] = [e.giros[j.a]!, e.giros[j.b]!];
      const [pa, pb] = [this.puntoEn(e, j.a, j.ancla), this.puntoEn(e, j.b, j.ancla)];
      const d = pb.clone().sub(pa);
      const u0 = deTraves(j.eje);
      const deTravesA = [u0, j.eje.clone().cross(u0)].map((v) => v.applyQuaternion(qa));
      if (j.tipo !== 'corredera') for (const k of EJES) filas.push(this.fila(t, e, d.dot(k) / L, [{ c: j.a, gp: k.clone().negate(), en: pa }, { c: j.b, gp: k, en: pb }]));
      if (j.tipo === 'bisagra') {
        const ejeB = j.eje.clone().applyQuaternion(qb);
        for (const u of deTravesA) filas.push(this.fila(t, e, u.dot(ejeB), [{ c: j.a, gw: u.clone().cross(ejeB) }, { c: j.b, gw: ejeB.clone().cross(u) }]));
      }
      if (j.tipo === 'corredera') {
        const q = qb.clone().multiply(qa.clone().invert());
        const giro = new Vector3(q.x, q.y, q.z).multiplyScalar(q.w < 0 ? -2 : 2);
        for (const k of EJES) filas.push(this.fila(t, e, giro.dot(k), [{ c: j.a, gw: k.clone().negate() }, { c: j.b, gw: k }]));
        for (const u of deTravesA) filas.push(this.fila(t, e, d.dot(u) / L, [{ c: j.a, gp: u.clone().negate(), en: pb }, { c: j.b, gp: u, en: pb }]));
      }
    }
    for (const x of t.acoples) {
      const [ya, yb] = [e.coordenadas[x.a]!, e.coordenadas[x.b]!];
      const f = x.perfil;
      const debe = f ? f.amplitudM * (Math.cos(ya + f.fase) - Math.cos(f.fase)) : x.relacion * ya;
      const cambia = f ? -f.amplitudM * Math.sin(ya + f.fase) : x.relacion;
      const [ua, ub] = [this.unidad(t, x.a), this.unidad(t, x.b)];
      const ka = (cambia * ua) / ub;
      // Una relación grande no debe pesar más que las demás uniones.
      const k = 1 / Math.hypot(1, f ? 0 : ka);
      filas.push(this.fila(t, e, ((yb - debe) / ub) * k, [...this.partesDeCoordenada(e, x.b, k), ...this.partesDeCoordenada(e, x.a, -ka * k)]));
    }
    for (const [x, valor] of activos) filas.push(this.fila(t, e, (e.coordenadas[x.coordenada]! - valor) / this.unidad(t, x.coordenada), this.partesDeCoordenada(e, x.coordenada, 1)));
    return filas;
  }

  /** El estado más cercano en el que todas las uniones cierran, o null. */
  private cerrar(t: Tramo, e: Estado, activos: ReadonlyMap<Tope, number>): Estado | null {
    let filas = this.filasDeUniones(t, e, activos);
    let error = errorDe(filas);
    for (let i = 0; i < 12 && error > CIERRA; i++) {
      e = this.avanzar(e, t, pasoAmortiguado(filas, 6 * t.lugar.size, 1e-10), 1);
      filas = this.filasDeUniones(t, e, activos);
      const nuevo = errorDe(filas);
      if (!(nuevo < error * 0.9)) return null;
      error = nuevo;
    }
    return error <= CIERRA ? e : null;
  }

  /** Da el paso `x` (recortado) y cierra las uniones; lo que se pase de un tope se queda en él. null si no cierra. */
  private pasoCerrado(t: Tramo, e: Estado, pedir: (activos: ReadonlyMap<Tope, number>) => number[], k: number): { estado: Estado; activos: Map<Tope, number> } | null {
    const activos = new Map<Tope, number>();
    for (let intento = 0; intento <= t.topes.length; intento++) {
      const x = pedir(activos);
      let mayor = 0;
      for (const [c, i] of t.lugar) for (let m = 0; m < (this.giraEnSuSitio[c] ? 3 : 6); m++) mayor = Math.max(mayor, Math.abs(x[6 * i + m]!));
      const n = this.cerrar(t, this.avanzar(e, t, x, k * (t.articulaciones.length ? Math.min(1, PASO_MAX / Math.max(mayor, 1e-300)) : 1)), activos);
      if (!n) return null;
      const pasado = t.topes.filter((y) => !activos.has(y) && (n.coordenadas[y.coordenada]! < y.min - 1e-7 || n.coordenadas[y.coordenada]! > y.max + 1e-7));
      if (!pasado.length) return { estado: n, activos };
      for (const y of pasado) activos.set(y, n.coordenadas[y.coordenada]! < y.min ? y.min : y.max);
    }
    return null;
  }

  // — Lo que se usa —
  /** true si la pieza es parte de lo que se queda quieto. */
  esFija(uid: Uid): boolean {
    const c = this.cuerpoDe.get(uid);
    return c === undefined || !this.tramoDe(c).lugar.has(c) || c === this.quieto;
  }

  /**
   * Cuánto se puede mover una pieza por sus uniones, sin contar los topes: 0, está fija; 6, está suelta. En un punto muerto cuenta lo que se mueve apenas sale de él: un pistón
   * arriba del todo se puede jalar.
   */
  libertad(uid: Uid): Libertad {
    const c = this.cuerpoDe.get(uid);
    if (c === undefined || this.esFija(uid)) return { total: 0, giros: 0, avances: 0 };
    const t = this.tramoDe(c);
    const suyas = (e: Estado, libres: number[][]): Libertad => {
      const i = t.lugar.get(c)!;
      const partes = libres.map((l) => l.slice(6 * i, 6 * i + 6));
      const cuadro = [0, 1, 2, 3, 4, 5].map((x) => [0, 1, 2, 3, 4, 5].map((y) => partes.reduce((s, p) => s + p[x]! * p[y]!, 0)));
      const { valores, vectores } = autovectores(cuadro);
      return libertadDe(vectores.filter((_, k) => valores[k]! > 1e-10));
    };
    const libres = this.libresDe(t, this.estado);
    const aqui = suyas(this.estado, libres);
    if (!libres.length) return aqui;
    // Un empujón que mezcla todos los movimientos en partes distintas: así ninguno queda en su punto muerto.
    const mezcla = libres[0]!.map((_, i) => libres.reduce((s, l, k) => s + l[i]! * (1 + 0.37 * k), 0));
    const n = this.cerrar(t, this.avanzar(this.estado, t, mezcla, EMPUJON / Math.max(...mezcla.map(Math.abs))), new Map());
    const alla = n && suyas(n, this.libresDe(t, n));
    return alla && alla.total > aqui.total ? alla : aqui;
  }

  /** De cuántas maneras independientes se mueve el mecanismo de una pieza: 1 en una biela con su manivela. */
  movimientos(uid: Uid): number {
    const c = this.cuerpoDe.get(uid);
    return c === undefined || this.esFija(uid) ? 0 : this.libresDe(this.tramoDe(c), this.estado).length;
  }

  private libresDe(t: Tramo, e: Estado): number[][] {
    return rangoYLibres(this.filasDeUniones(t, e, new Map()), 6 * t.lugar.size).libres;
  }

  /** Agarra una pieza por un punto (en el marco del vehículo, donde se ve ahora). false si está fija. */
  agarrar(uid: Uid, punto: Vec3): boolean {
    const c = this.cuerpoDe.get(uid);
    this.agarre = null;
    if (c === undefined || this.esFija(uid)) return false;
    const p = new Vector3(...punto).sub(this.centroEn(this.estado, c)).applyQuaternion(this.estado.giros[c]!.clone().invert()).add(this.centros[c]!);
    this.agarre = { cuerpo: c, tramo: this.tramoDe(c), punto: p };
    return true;
  }

  /** Lleva lo agarrado lo más cerca que se pueda de `destino`. Si nada se puede mover, todo queda como estaba. */
  arrastrar(destino: Vec3): ResultadoArrastre {
    const a = this.agarre;
    if (!a) return { poses: this.poses(), llega: false, faltaM: 0, tope: null };
    const meta = new Vector3(...destino);
    const falta = (e: Estado) => this.puntoEn(e, a.cuerpo, a.punto).distanceTo(meta);
    const antes = this.estado;
    const venia = this.inercia?.tramo === a.tramo ? this.inercia.x : null;
    /** Un empujón en una dirección y desde ahí hacia el dedo; null si las uniones no lo dejan. */
    const empujar = (desde: Estado, l: readonly number[]) => {
      const largo = Math.max(...l.map(Math.abs));
      const p = largo > 1e-9 ? this.pasoCerrado(a.tramo, desde, () => l.map((x) => (x * EMPUJON) / largo), 1) : null;
      return p && this.acercar(a, p.estado, meta);
    };
    // Casi en un punto muerto, sigue para donde venía si así también llega: un pistón que se sube y se baja hace dar vueltas a su manivela.
    let r = venia && this.casiMuerto(a, antes, meta, venia) ? empujar(antes, venia) : null;
    if (!r || falta(r.estado) > 1e-3) {
      const directo = this.acercar(a, antes, meta);
      if (!r || falta(directo.estado) <= falta(r.estado)) r = directo;
    }
    if (falta(r.estado) > 1e-3 && !r.tope) {
      // Atascado: puede ser un punto muerto. Se prueba hacia los dos lados de cada movimiento que queda.
      const desde = r.estado;
      const haceFalta = falta(desde) - Math.max(1e-4, falta(desde) * 1e-3);
      // Con muchos movimientos libres (un tren) no hay punto muerto que valga: algún otro cede.
      const pocos = 6 * a.tramo.lugar.size - this.filasDeUniones(a.tramo, desde, new Map()).length <= 6;
      for (const l of pocos ? this.libresDe(a.tramo, desde).slice(0, 6).flatMap((x) => [x, x.map((y) => -y)]) : []) {
        const s = empujar(desde, l);
        if (s && falta(s.estado) < haceFalta) {
          r = s;
          break;
        }
      }
    }
    this.estado = r.estado;
    this.anotarInercia(a.tramo, antes, r.estado);
    const faltaM = falta(r.estado);
    return { poses: this.poses(), llega: faltaM < 1e-3, faltaM, tope: faltaM < 1e-3 ? null : r.tope };
  }

  /** ¿Lo agarrado casi no se mueve hacia el dedo aunque el mecanismo siga como venía? */
  private casiMuerto(a: { cuerpo: number; tramo: Tramo; punto: Vector3 }, e: Estado, meta: Vector3, x: readonly number[]): boolean {
    const p = this.puntoEn(e, a.cuerpo, a.punto);
    if (p.distanceTo(meta) < 1e-3) return false;
    const largo = Math.max(...x.map(Math.abs));
    const n = this.pasoCerrado(a.tramo, e, () => x.map((y) => (y * 0.01) / largo), 1);
    return n !== null && this.puntoEn(n.estado, a.cuerpo, a.punto).distanceTo(p) < 0.01 * a.tramo.tamanoM * CASI_MUERTO;
  }

  private acercar(a: { cuerpo: number; tramo: Tramo; punto: Vector3 }, e: Estado, meta: Vector3): { estado: Estado; tope: Uid | null } {
    const t = a.tramo;
    const n = 6 * t.lugar.size;
    let tope: Uid | null = null;
    for (let i = 0; i < PASOS; i++) {
      const p = this.puntoEn(e, a.cuerpo, a.punto);
      const antes = p.distanceTo(meta);
      if (antes < 1e-6) break;
      const dedo = EJES.map((k) => this.fila(t, e, p.clone().sub(meta).dot(k) / t.tamanoM, [{ c: a.cuerpo, gp: k, en: p }]));
      const pedir = (activos: ReadonlyMap<Tope, number>) => {
        const uniones = this.filasDeUniones(t, e, activos).map((f) => ({ r: f.r * PESO_UNION, j: f.j.map((x) => x * PESO_UNION) }));
        return pasoAmortiguado([...dedo, ...uniones], n, AMORTIGUACION);
      };
      let dado = false;
      for (let k = 1; k > 0.01 && !dado; k /= 3) {
        const s = this.pasoCerrado(t, e, pedir, k);
        if (!s) continue;
        tope = [...s.activos.keys()][0]?.uid ?? null;
        const ahora = this.puntoEn(s.estado, a.cuerpo, a.punto).distanceTo(meta);
        if (ahora < antes - Math.max(1e-7, antes * 1e-5)) [e, dado] = [s.estado, true];
      }
      if (!dado) break;
    }
    return { estado: e, tope };
  }

  private anotarInercia(t: Tramo, antes: Estado, ahora: Estado): void {
    const x = new Array<number>(6 * t.lugar.size).fill(0);
    for (const [c, i] of t.lugar) {
      const q = ahora.giros[c]!.clone().multiply(antes.giros[c]!.clone().invert());
      const s = q.w < 0 ? -2 : 2;
      const v = ahora.avances[c]!.clone().sub(antes.avances[c]!).divideScalar(t.tamanoM);
      [v.x, v.y, v.z, q.x * s, q.y * s, q.z * s].forEach((y, k) => (x[6 * i + k] = y));
    }
    if (Math.max(...x.map(Math.abs)) > 1e-4) this.inercia = { tramo: t, x };
  }

  /** La bisagra que hace girar al mecanismo de una pieza: la suya si gira sobre lo que está quieto, o la primera que lo haga. */
  private motriz(uid: Uid): { t: Tramo; j: Articulacion; signo: 1 | -1 } | null {
    const c = this.cuerpoDe.get(uid);
    if (c === undefined || this.esFija(uid)) return null;
    const t = this.tramoDe(c);
    const giran = t.articulaciones.filter((j) => j.tipo === 'bisagra' && t.lugar.has(j.a) !== t.lugar.has(j.b));
    const j = giran.find((x) => x.a === c || x.b === c) ?? giran.find((x) => !x.topes) ?? giran[0];
    return j ? { t, j, signo: t.lugar.has(j.b) ? 1 : -1 } : null;
  }

  /**
   * Gira el mecanismo de una pieza unos grados desde donde está, sin el dedo: para «Dar una vuelta» y las flechas. Se para en un tope o si algo no deja seguir. `grados`: lo que
   * giró de verdad. null si ahí nada gira sobre lo que está quieto.
   */
  girar(uid: Uid, grados: number): { poses: Map<Uid, Pose>; grados: number; tope: Uid | null } | null {
    const m = this.motriz(uid);
    if (!m) return null;
    const { t, j, signo } = m;
    const antes = this.estado;
    const desde = antes.coordenadas[j.coordenada]!;
    const total = (signo * grados * Math.PI) / 180;
    const n = Math.max(1, Math.ceil(Math.abs(total) / 0.1));
    let tope: Uid | null = null;
    for (let i = 1; i <= n && !tope; i++) {
      const valor = desde + (total * i) / n;
      const e = this.cerrar(t, this.estado, new Map([[{ uid: j.uid, coordenada: j.coordenada, min: valor, max: valor }, valor]]));
      if (!e) break;
      const pasado = t.topes.find((y) => e.coordenadas[y.coordenada]! < y.min - 1e-6 || e.coordenadas[y.coordenada]! > y.max + 1e-6);
      if (pasado) tope = pasado.uid;
      else this.estado = e;
    }
    this.anotarInercia(t, antes, this.estado);
    return { poses: this.poses(), grados: (signo * (this.estado.coordenadas[j.coordenada]! - desde) * 180) / Math.PI, tope };
  }

  soltar(): void {
    this.agarre = null;
  }

  /** Todo como se armó. */
  volver(): void {
    this.estado = this.armado();
    this.agarre = null;
    this.inercia = null;
  }

  /** Cuánto llevan girado (rad, con sus vueltas) o avanzado (m) los dos lados de cada engranaje, correa, cremallera o leva desde como se armó, y su relación. */
  girosDeAcoples(): { a: number; b: number; relacion: number }[] {
    return this.acoples.map((x) => ({ a: this.estado.coordenadas[x.a]!, b: this.estado.coordenadas[x.b]!, relacion: x.relacion }));
  }

  /** Dónde se ve cada pieza que ya no está como se armó. */
  poses(): Map<Uid, Pose> {
    const r = new Map<Uid, Pose>();
    for (const p of this.grafo.piezas) {
      const c = this.cuerpoDe.get(p.uid)!;
      const giro = this.estado.giros[c]!;
      if (Math.abs(giro.w) > 1 - 1e-14 && this.estado.avances[c]!.length() < 1e-7) continue;
      const v = this.puntoEn(this.estado, c, new Vector3(...p.posicion));
      const q = giro.clone().multiply(cuaternionDe(p.rotacion));
      r.set(p.uid, { posicion: [v.x, v.y, v.z], giro: [q.x, q.y, q.z, q.w] });
    }
    return r;
  }
}

const EJES = [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)] as const;

function fueraDe(p: Vector3, j: Articulacion): number {
  const d = p.clone().sub(j.ancla);
  return d.addScaledVector(j.eje, -d.dot(j.eje)).length();
}
const mismaLinea = (x: Articulacion, y: Articulacion) => Math.abs(x.eje.dot(y.eje)) > 0.99 && fueraDe(x.ancla, y) < 1e-3;
