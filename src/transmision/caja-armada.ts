// Nodo `caja-armada` (F19, D-177): reconoce una caja de cambios armada engranaje por engranaje y la deja ver como una caja más de la transmisión.
// - El eje del collarín es la salida. A cada lado del collarín, el primer engranaje que gira suelto en ese eje es una marcha si sus dientes llegan hasta el eje de la otra brida; de ahí sale
//   su relación. Uno de paso en medio da vuelta el giro: esa es la reversa.
// - `leerCaja` da la caja o lo que le falta (`LecturaDeCaja`), una vez por grafo. `conCajasArmadas` cambia el vehículo para las cuentas: la brida de entrada hace de caja entera. Así el
//   árbol, las medidas y la prueba la tratan como a la comprada, sin más cuerpos en la física.
// Puro: no cambia el grafo que recibe.
import { Vector3 } from 'three';
import type { DefinicionPieza } from '../contratos/catalogo';
import type { Uid, Vec3 } from '../contratos/comunes';
import { NEUTRO, REVERSA, type CajaArmada, type CasiCaja, type ConfigTransmision, type LecturaDeCaja, type MarchaDeCaja } from '../contratos/transmision';
import type { GrafoVehiculo, PiezaColocada, Union } from '../contratos/vehiculo';
import { parCajaNm } from '../taller-motores/transmision/caja';
import { relacionAcople } from '../vehiculo/acoples';
import { colliderEscalado, cuaternionDe, medidasLocales, type BuscarDef } from '../vehiculo/geometria';
import { cuerposDelGrafo } from '../vehiculo/reconocer-mecanismos';

export const TIPO_COLLARIN = 'collarin';
export const TIPO_BRIDA_CHICA = 'brida-chica';
export const TIPO_EJE_CHICO = 'eje-chico';

/** De la cara del collarín a la del engranaje, lo más lejos que lo alcanza, en m (D-177). */
export const ALCANCE_COLLARIN_M = 0.06;
/** Más cerca que esto, el collarín lo tiene agarrado, en m. */
export const AGARRA_M = 0.004;
/** Con menos sitio que esto entre los dos engranajes, el collarín no se puede correr, en m. */
const SIN_SITIO_M = 0.012;
/** Lo que tarda en cambiar: a mano y sin sincronizar, más que la comprada. */
const CAMBIO_MS = 350;

/** Cómo va una pieza en un eje: la unión que la tiene, y si gira con él. */
export interface EnEje {
  union: Union;
  pieza: Uid;
  eje: Uid;
  fijo: boolean;
}
/** Una pieza en su eje, y dónde: el centro y medio grueso a lo largo de él, en m. */
interface EnLinea extends EnEje {
  z: number;
  medio: number;
}

/** Una caja reconocida, con lo que el juego necesita saber de ella además de lo del contrato. */
export interface DatosDeCaja {
  caja: CajaArmada;
  ejeEntrada: Uid;
  ejeSalida: Uid;
  /** Las piezas que la hacen: ejes, engranajes, collarín, bridas y lo que sostiene los ejes. */
  piezas: Uid[];
  /** Entre los ejes, la distancia más corta de sus marchas, y el ancho de sus dientes. */
  tamanoMm: number;
  anchoMm: number;
  /** El collarín está apretado entre los dos engranajes: no hay neutro. */
  sinSitio: boolean;
  /** Hay más collarines: solo cuenta el de esta caja. */
  otrosCollarines: number;
  /** Alguna de sus uniones está rota. */
  rota: boolean;
}
export type LecturaConDatos = { datos: DatosDeCaja; casi?: undefined } | { datos?: undefined; casi: CasiCaja } | null;

/** La unión de una pieza por su agujero con un eje, dicha desde la pieza; null si no es de esas. Pura. */
export function enEje(u: Union): EnEje | null {
  const c = u.conector;
  if (!c || (u.tipo !== 'fija' && u.tipo !== 'bisagra')) return null;
  const [pieza, eje] = c.a.clase === 'agujero' && c.b.clase === 'eje' ? [u.a.pieza, u.b.pieza] : c.b.clase === 'agujero' && c.a.clase === 'eje' ? [u.b.pieza, u.a.pieza] : [null, null];
  return pieza === null || eje === null ? null : { union: u, pieza, eje, fijo: u.tipo === 'fija' };
}

/** Todo lo que se mira de un grupo de piezas, listo para preguntar. */
class Grupo {
  readonly porUid: Map<Uid, PiezaColocada>;
  readonly ejes = new Map<Uid, EnLinea[]>();
  readonly deLaPieza: Map<Uid, number>;
  /** Por cuerpo, los engranes que salen de sus piezas. */
  readonly engranes = new Map<number, { de: Uid; a: Uid }[]>();
  /** Los cuerpos que sostienen ejes: el bastidor, que no gira. */
  readonly bastidor = new Set<number>();

  constructor(readonly grafo: GrafoVehiculo, readonly def: BuscarDef, readonly piezas: ReadonlySet<Uid>) {
    const suyas = grafo.piezas.filter((p) => piezas.has(p.uid));
    this.porUid = new Map(suyas.map((p) => [p.uid, p]));
    const uniones = grafo.uniones.filter((u) => piezas.has(u.a.pieza) && piezas.has(u.b.pieza));
    this.deLaPieza = cuerposDelGrafo({ ...grafo, piezas: suyas, uniones }, def).deLaPieza;
    for (const u of uniones) {
      const e = enEje(u);
      if (e) this.sumarEnEje(e);
      if (u.tipo !== 'engranaje') continue;
      for (const [de, a] of [[u.a.pieza, u.b.pieza], [u.b.pieza, u.a.pieza]] as const) {
        const c = this.deLaPieza.get(de)!;
        this.engranes.set(c, [...(this.engranes.get(c) ?? []), { de, a }]);
      }
    }
    for (const l of this.ejes.values()) {
      l.sort((a, b) => a.z - b.z || (a.pieza < b.pieza ? -1 : 1));
      for (const x of l) if (!x.fijo && !this.esEngranaje(x.pieza) && !this.esDe(x.pieza, TIPO_COLLARIN) && !this.esDe(x.pieza, TIPO_BRIDA_CHICA)) this.bastidor.add(this.deLaPieza.get(x.pieza)!);
    }
  }

  private sumarEnEje(e: EnEje): void {
    const [p, eje] = [this.porUid.get(e.pieza)!, this.porUid.get(e.eje)!];
    const d = this.def(p.tipo);
    if (!d) return;
    const dir = this.direccion(e.eje);
    const m = medidasLocales(colliderEscalado(d, p));
    const suyo = new Vector3(0, 0, 1).applyQuaternion(cuaternionDe(p.rotacion));
    const grueso = Math.abs(suyo.dot(dir)) > 0.9 ? m[2] : Math.min(...m);
    this.ejes.set(e.eje, [...(this.ejes.get(e.eje) ?? []), { ...e, z: new Vector3(...p.posicion).sub(new Vector3(...eje.posicion)).dot(dir), medio: grueso / 2 }]);
  }

  /** Hacia dónde va un eje, unitario. */
  direccion(eje: Uid): Vector3 {
    return new Vector3(1, 0, 0).applyQuaternion(cuaternionDe(this.porUid.get(eje)!.rotacion));
  }
  esDe(uid: Uid, tipo: string): boolean {
    return this.porUid.get(uid)?.tipo === tipo;
  }
  esEngranaje(uid: Uid): boolean {
    return this.def(this.porUid.get(uid)?.tipo ?? '')?.acople?.clase === 'engranaje';
  }
  de(tipo: string): Uid[] {
    return [...this.porUid.values()].filter((p) => p.tipo === tipo).map((p) => p.uid).sort();
  }
  enElEje(eje: Uid): EnLinea[] {
    return this.ejes.get(eje) ?? [];
  }
  ejeDe(pieza: Uid): EnLinea | null {
    for (const l of this.ejes.values()) for (const x of l) if (x.pieza === pieza) return x;
    return null;
  }
  distanciaM(a: Uid, b: Uid): number {
    const [p, q] = [a, b].map((u) => new Vector3(...this.porUid.get(u)!.posicion)) as [Vector3, Vector3];
    const d = q.sub(p);
    const eje = new Vector3(0, 0, 1).applyQuaternion(cuaternionDe(this.porUid.get(a)!.rotacion));
    return d.addScaledVector(eje, -d.dot(eje)).length();
  }
}

/** Un camino de dientes: a qué eje llega, cuántas vueltas da él por cada una del engranaje de donde sale, y por cuántos engranes pasa. */
interface Camino {
  eje: Uid;
  vueltas: number;
  engranes: number;
  piezas: Uid[];
  /** Entre los centros del primer engrane, en m. */
  ejesM: number;
}
/** Sigue los dientes desde un engranaje suelto hasta los ejes que mueve. El más corto primero. */
function caminosDesde(g: Grupo, desde: Uid, salida: Uid): Camino[] {
  const prohibidos = new Set([...g.bastidor, g.deLaPieza.get(salida)!]);
  const inicio = g.deLaPieza.get(desde)!;
  const vistos = new Set([inicio]);
  let capa: { cuerpo: number; vueltas: number; piezas: Uid[]; ejesM: number }[] = [{ cuerpo: inicio, vueltas: 1, piezas: [desde], ejesM: 0 }];
  const r: Camino[] = [];
  for (let engranes = 1; capa.length; engranes++) {
    const sigue: typeof capa = [];
    for (const c of capa) {
      for (const { de, a } of g.engranes.get(c.cuerpo) ?? []) {
        const cuerpo = g.deLaPieza.get(a)!;
        if (vistos.has(cuerpo) || prohibidos.has(cuerpo)) continue;
        const rel = relacionAcople(g.grafo, g.def, de, a, 'engranaje');
        if (!rel.ok) continue;
        vistos.add(cuerpo);
        const n = { cuerpo, vueltas: c.vueltas * Math.abs(rel.relacion), piezas: [...c.piezas, ...(c.piezas.includes(de) ? [] : [de]), a], ejesM: c.ejesM || g.distanciaM(de, a) };
        sigue.push(n);
        for (const [eje] of g.ejes) if (g.deLaPieza.get(eje) === cuerpo) r.push({ eje, vueltas: n.vueltas, engranes, piezas: n.piezas, ejesM: n.ejesM });
      }
    }
    capa = sigue;
  }
  return r;
}

/**
 * El engranaje suelto que deja a otro sin quien lo mueva: sus dientes llegan hasta uno que gira suelto en otro eje, y con ese fijo ya sería una marcha. Se prefiere el del eje con brida, y si
 * no el del eje con más engranajes (el de paso va solo en el suyo). null: no engrana con ninguno así.
 */
function sueltoQueLoMueve(g: Grupo, desde: Uid, salida: Uid): EnLinea | null {
  const vistos = new Set([g.deLaPieza.get(desde)!]);
  const sueltos: EnLinea[] = [];
  for (const cuerpo of vistos) {
    for (const { a } of g.engranes.get(cuerpo) ?? []) {
      if (vistos.has(g.deLaPieza.get(a)!)) continue;
      const x = g.ejeDe(a);
      if (!x || x.fijo || x.eje === salida) continue;
      vistos.add(g.deLaPieza.get(a)!);
      sueltos.push(x);
    }
  }
  const engranajes = (eje: Uid) => g.enElEje(eje).filter((x) => g.esEngranaje(x.pieza)).length;
  return sueltos.sort((x, y) => Number(!!bridaDeEje(g, y.eje)) - Number(!!bridaDeEje(g, x.eje)) || engranajes(y.eje) - engranajes(x.eje))[0] ?? null;
}

const casi = (codigo: CasiCaja['codigo'], pieza: Uid, arreglo: CasiCaja['arreglo'] = null): LecturaConDatos => ({ casi: { codigo, pieza, arreglo } });
const r4 = (x: number) => Math.round(x * 1e4) / 1e4;

/** La brida de un eje: puesta y fija, puesta pero suelta, o ninguna. */
function bridaDeEje(g: Grupo, eje: Uid): { uid: Uid; suelta: Union | null } | null {
  const suyas = g.enElEje(eje).filter((x) => g.esDe(x.pieza, TIPO_BRIDA_CHICA));
  const x = suyas.find((s) => s.fijo) ?? suyas[0];
  return x ? { uid: x.pieza, suelta: x.fijo ? null : x.union } : null;
}
const sinBrida = (cual: 'entrada' | 'salida', eje: Uid, b: ReturnType<typeof bridaDeEje>): LecturaConDatos =>
  casi(`falta-brida-${cual}`, b ? b.uid : eje, b?.suelta ? { que: 'fijar', union: b.suelta.uid } : { que: 'poner', tipo: TIPO_BRIDA_CHICA, eje });

/** Sin collarín: lo parece si tiene una brida y un eje con dos engranajes sueltos movidos por otro eje. */
function sinCollarin(g: Grupo): LecturaConDatos {
  if (!g.de(TIPO_BRIDA_CHICA).length) return null;
  for (const [eje, l] of g.ejes) {
    const sueltos = l.filter((x) => !x.fijo && g.esEngranaje(x.pieza) && caminosDesde(g, x.pieza, eje).length);
    if (sueltos.length >= 2) return casi('falta-collarin', eje, { que: 'poner', tipo: TIPO_COLLARIN, eje });
  }
  return null;
}

function leerConCollarin(g: Grupo, collarin: Uid, otrosCollarines: number): LecturaConDatos {
  const c = g.ejeDe(collarin);
  if (!c) return casi('sin-marchas', collarin);
  if (!c.fijo) return casi('collarin-suelto', collarin, { que: 'fijar', union: c.union.uid });
  const l = g.enElEje(c.eje);
  const i = l.findIndex((x) => x.pieza === collarin);
  // El primero a cada lado: lo que esté detrás no lo toca.
  const lados = [l[i - 1], l[i + 1]].flatMap((x) => (x && g.esEngranaje(x.pieza) ? [{ ...x, hueco: Math.max(0, Math.abs(x.z - c.z) - x.medio - c.medio) }] : [])).filter((x) => x.hueco <= ALCANCE_COLLARIN_M + 1e-6);
  const fijo = lados.find((x) => x.fijo);
  if (fijo) return casi('engranaje-fijo', fijo.pieza, { que: 'soltar', union: fijo.union.uid });

  const caminos = lados.map((x) => ({ x, van: caminosDesde(g, x.pieza, c.eje) }));
  // Recién armada a mano, los del otro eje quedan sueltos: se dice cuál hay que fijar, también si el otro lado ya es una marcha.
  for (const { x, van } of caminos) {
    const suelto = van.length ? null : sueltoQueLoMueve(g, x.pieza, c.eje);
    if (suelto) return casi('sin-marchas', suelto.pieza, { que: 'fijar', union: suelto.union.uid });
  }
  // La entrada es el eje con brida al que llegan más marchas; sin brida, el que las mueve a todas, el de menos engranes primero.
  const ejes = new Map<Uid, { marchas: number; engranes: number }>();
  for (const { van } of caminos) for (const v of van) ejes.set(v.eje, { marchas: (ejes.get(v.eje)?.marchas ?? 0) + 1, engranes: (ejes.get(v.eje)?.engranes ?? 0) + v.engranes });
  const orden = [...ejes].sort(([a, x], [b, y]) => Number(!!bridaDeEje(g, b)) - Number(!!bridaDeEje(g, a)) || y.marchas - x.marchas || x.engranes - y.engranes || (a < b ? -1 : 1));
  const ejeEntrada = orden[0]?.[0];
  if (ejeEntrada === undefined) return casi('sin-marchas', collarin);
  const entrada = bridaDeEje(g, ejeEntrada);
  if (!entrada || entrada.suelta) return sinBrida('entrada', ejeEntrada, entrada);
  const salida = bridaDeEje(g, c.eje);
  if (!salida || salida.suelta) return sinBrida('salida', c.eje, salida);

  const van = caminos.flatMap(({ x, van }) => {
    const v = van.find((y) => y.eje === ejeEntrada);
    return v ? [{ x, v }] : [];
  });
  // Un engrane más da vuelta el giro: la de menos engranes manda, y la que va al revés que ella es la reversa.
  const base = Math.min(...van.map(({ v }) => v.engranes));
  const agarrado = van.filter(({ x }) => x.hueco <= AGARRA_M).sort((a, b) => a.x.hueco - b.x.hueco)[0]?.x.pieza;
  const ancho = Math.min(...van.map(({ x }) => 2 * x.medio)) * 1000;
  const marcha = ({ x, v }: (typeof van)[number], n: number): MarchaDeCaja => {
    const relacion = r4(v.vueltas);
    const t = { engranes: 'rectos', engraneAnchoMm: 2000 * x.medio, engraneTamanoMm: 1000 * v.ejesM } as const;
    return { marcha: n, relacion, engranaje: x.pieza, aguantaNm: parCajaNm(t, relacion) * relacion, puesta: x.pieza === agarrado };
  };
  const adelante = van.filter(({ v }) => (v.engranes - base) % 2 === 0).sort((a, b) => b.v.vueltas - a.v.vueltas || a.x.z - b.x.z);
  const marchas = [...adelante.map((m, n) => marcha(m, n + 1)), ...van.filter((m) => !adelante.includes(m)).map((m) => marcha(m, REVERSA))];

  const sostienen = [ejeEntrada, c.eje].flatMap((e) => g.enElEje(e).filter((x) => g.bastidor.has(g.deLaPieza.get(x.pieza)!)).map((x) => x.pieza));
  const piezas = [...new Set([ejeEntrada, c.eje, collarin, entrada.uid, salida.uid, ...van.flatMap(({ v }) => v.piezas), ...sostienen])];
  const hacen = new Set(piezas);
  return {
    datos: {
      caja: { entrada: entrada.uid, salida: salida.uid, collarin, marchas },
      ejeEntrada,
      ejeSalida: c.eje,
      piezas,
      tamanoMm: Math.round(1000 * Math.min(...van.map(({ v }) => v.ejesM)) * 10) / 10,
      anchoMm: Math.round(ancho * 10) / 10,
      sinSitio: lados.length === 2 && lados[0]!.hueco + lados[1]!.hueco < SIN_SITIO_M,
      otrosCollarines,
      rota: g.grafo.uniones.some((u) => u.rota === true && hacen.has(u.a.pieza) && hacen.has(u.b.pieza)),
    },
  };
}

/** Lo que da mirar esas piezas. Con varios collarines vale el que ya cambia marchas; los demás solo se cuentan. */
function mirar(grafo: GrafoVehiculo, def: BuscarDef, piezas: ReadonlySet<Uid>): LecturaConDatos {
  const suyas = grafo.piezas.filter((p) => piezas.has(p.uid));
  if (!suyas.some((p) => p.tipo === TIPO_COLLARIN || p.tipo === TIPO_BRIDA_CHICA)) return null;
  const g = new Grupo(grafo, def, piezas);
  const collarines = g.de(TIPO_COLLARIN);
  if (!collarines.length) return sinCollarin(g);
  const lecturas = collarines.map((c) => leerConCollarin(g, c, collarines.length - 1));
  return lecturas.sort((a, b) => (b?.datos?.caja.marchas.length ?? 0) - (a?.datos?.caja.marchas.length ?? 0) || Number(a?.casi?.codigo === 'sin-marchas') - Number(b?.casi?.codigo === 'sin-marchas'))[0]!;
}

/** A dónde se puede correr el collarín de una caja: contra cada engranaje que lo espera, y al medio. En m, a lo largo de su eje y desde donde está. */
export interface TramoDeCollarin {
  /** Hacia dónde va el eje, unitario. */
  hacia: Vec3;
  /** Lo que hay que correrlo para quedar en cada marcha; el neutro es la 0. En el orden en que se leen: la más baja, el neutro y la otra. */
  sitios: { marcha: number; dz: number }[];
}

/** Por dónde corre el collarín de esa caja. Pura. */
export function tramoDelCollarin(grafo: GrafoVehiculo, def: BuscarDef, d: DatosDeCaja): TramoDeCollarin {
  const g = new Grupo(grafo, def, new Set(d.piezas));
  const c = g.ejeDe(d.caja.collarin)!;
  const contra = d.caja.marchas.map((m) => {
    const x = g.enElEje(d.ejeSalida).find((y) => y.pieza === m.engranaje)!;
    const lado = Math.sign(x.z - c.z);
    return { marcha: m.marcha, lado, dz: x.z - lado * (x.medio + c.medio) - c.z };
  });
  const [a, b] = contra;
  const carreraM = def(TIPO_COLLARIN)?.collarin?.carreraM ?? 0.025;
  const medio = a && b ? (a.dz + b.dz) / 2 : a ? a.dz - a.lado * carreraM : 0;
  const enOrden = contra.sort((x, y) => (x.marcha === REVERSA ? Infinity : x.marcha) - (y.marcha === REVERSA ? Infinity : y.marcha)).map(({ marcha, dz }) => ({ marcha, dz }));
  return { hacia: g.direccion(d.ejeSalida).toArray() as Vec3, sitios: [enOrden[0]!, { marcha: NEUTRO, dz: medio }, ...enOrden.slice(1)] };
}

const SIN_CONJUNTO = '';
type PorDef<T> = WeakMap<BuscarDef, T>;
const memoLecturas = new WeakMap<object, PorDef<Map<string, LecturaConDatos>>>();
const memoCuentas = new WeakMap<object, PorDef<VehiculoConCajas>>();
function recordar<T>(memo: WeakMap<object, PorDef<T>>, grafo: object, def: BuscarDef, hacer: () => T): T {
  let porDef = memo.get(grafo);
  if (!porDef) memo.set(grafo, (porDef = new WeakMap()));
  let r = porDef.get(def);
  if (r === undefined) porDef.set(def, (r = hacer()));
  return r;
}

/** La lectura de cada conjunto con un collarín o una brida chica, una vez por grafo. Lo que no es de ningún conjunto cuenta como uno, con la clave ''. */
export function lecturasDeCajas(grafo: GrafoVehiculo, def: BuscarDef): ReadonlyMap<string, LecturaConDatos> {
  return recordar(memoLecturas, grafo, def, () => {
    const r = new Map<string, LecturaConDatos>();
    const deCaja = new Set(grafo.piezas.flatMap((p) => (p.tipo === TIPO_COLLARIN || p.tipo === TIPO_BRIDA_CHICA ? [p.conjunto ?? SIN_CONJUNTO] : [])));
    for (const id of deCaja) r.set(id, mirar(grafo, def, new Set(grafo.piezas.filter((p) => (p.conjunto ?? SIN_CONJUNTO) === id).map((p) => p.uid))));
    return r;
  });
}
/** La lectura de un conjunto de la mesa, con sus datos. null: no se parece a una caja. */
export const leerCajaDe = (grafo: GrafoVehiculo, def: BuscarDef, conjunto: string | null): LecturaConDatos => lecturasDeCajas(grafo, def).get(conjunto ?? SIN_CONJUNTO) ?? null;

/** Lo que da mirar un conjunto (`LecturaDeCaja` del contrato). `conjunto` null: las piezas que no son de ninguno. */
export function leerCaja(grafo: GrafoVehiculo, def: BuscarDef, conjunto: string | null = null): LecturaDeCaja {
  const r = leerCajaDe(grafo, def, conjunto);
  return r?.datos ? { caja: r.datos.caja } : (r as LecturaDeCaja);
}

/** Las cajas armadas del vehículo, enteras. Pura. */
export const cajasArmadas = (grafo: GrafoVehiculo, def: BuscarDef): DatosDeCaja[] => [...lecturasDeCajas(grafo, def).values()].flatMap((l) => l?.datos ?? []);
/** La caja armada de la que es esa pieza, o null. */
export const cajaDePieza = (grafo: GrafoVehiculo, def: BuscarDef, uid: Uid): DatosDeCaja | null => cajasArmadas(grafo, def).find((c) => c.piezas.includes(uid)) ?? null;

// — La que va en el carro y aún no es una caja (BL-T19-ARREGLOS, H6) —

/** Una caja propia puesta en el carro a la que le falta algo: ni se olvida ni se tapa con una comprada. */
export interface CajaAMedias {
  /** Su conjunto en la mesa; null si sus piezas no son de ninguno. */
  conjunto: string | null;
  piezas: Uid[];
  casi: CasiCaja;
}

/** Las cajas a medias que ya van en el carro: algo de afuera de su conjunto está unido a una de sus piezas. Pura. */
export function cajasAMedias(grafo: GrafoVehiculo, def: BuscarDef): CajaAMedias[] {
  return [...lecturasDeCajas(grafo, def)].flatMap(([id, l]) => {
    if (l?.datos) return [];
    const suyas = grafo.piezas.filter((p) => (p.conjunto ?? SIN_CONJUNTO) === id);
    const uids = new Set(suyas.map((p) => p.uid));
    const cruza = (a: Uid, b: Uid) => uids.has(a) !== uids.has(b);
    const chica = suyas.find((p) => p.tipo === TIPO_BRIDA_CHICA);
    const enElCarro =
      id === SIN_CONJUNTO
        ? // Las piezas sin conjunto son el carro entero: vale que una brida chica lleve algo de la transmisión.
          grafo.uniones.some((u) => {
            const [a, b] = [u.a, u.b].map((e) => grafo.piezas.find((p) => p.uid === e.pieza)?.tipo ?? '') as [string, string];
            return (a === TIPO_BRIDA_CHICA && !!def(b)?.piezaTransmision) || (b === TIPO_BRIDA_CHICA && !!def(a)?.piezaTransmision);
          })
        : grafo.uniones.some((u) => cruza(u.a.pieza, u.b.pieza)) || (grafo.giros ?? []).some((g) => cruza(g.a.pieza, g.b.pieza));
    if (!enElCarro) return [];
    const collarin = suyas.find((p) => p.tipo === TIPO_COLLARIN);
    // Tan desarmada que ya no se parece a una: se dice por dónde empezar.
    const casi: CasiCaja = l?.casi ?? (collarin ? { codigo: 'sin-marchas', pieza: collarin.uid, arreglo: null } : { codigo: 'falta-collarin', pieza: chica!.uid, arreglo: null });
    return [{ conjunto: id === SIN_CONJUNTO ? null : id, piezas: suyas.map((p) => p.uid), casi }];
  });
}

const FALTA_EN_CAJA: Record<CasiCaja['codigo'], string> = {
  'engranaje-fijo': 'Un engranaje de tu caja está fijo',
  'collarin-suelto': 'El collarín de tu caja está suelto',
  'falta-collarin': 'A tu caja le falta el collarín',
  'falta-brida-entrada': 'A tu caja le falta la brida de entrada',
  'falta-brida-salida': 'A tu caja le falta la brida de salida',
  'sin-marchas': 'Tu caja aún no tiene marchas',
};
/** ¿Está puesta la brida que se echa de menos, pero sin fijar a su eje? Pura. */
export const bridaSuelta = (c: CasiCaja): boolean => c.codigo.startsWith('falta-brida') && c.arreglo?.que === 'fijar';
/** Qué le falta, en una frase sin punto. Pura. */
export const loQueFaltaEnCaja = (c: CasiCaja): string => (bridaSuelta(c) ? 'Una brida de tu caja está suelta' : FALTA_EN_CAJA[c.codigo]);

/** Lo que pondría en sus ajustes una caja comprada igual. Sin reversa armada, 0. Pura. */
export function configDeCaja(d: DatosDeCaja): ConfigTransmision {
  const { marchas } = d.caja;
  return {
    marchas: marchas.filter((m) => m.marcha > 0).map((m) => m.relacion),
    reversa: marchas.find((m) => m.marcha === REVERSA)?.relacion ?? 0,
    cambioMs: CAMBIO_MS,
    engranes: 'rectos',
    engraneTamanoMm: d.tamanoMm,
    engraneAnchoMm: d.anchoMm,
  };
}

// — Para las cuentas —

const DE_CAJA = '@caja:';
const BRIDA = 'brida';
export const SALIDA_DE_CAJA = 'salida';
interface VehiculoConCajas {
  grafo: GrafoVehiculo;
  def: BuscarDef;
}

/**
 * El mismo vehículo, con cada caja armada unida por una de sus bridas vuelta una pieza de la transmisión: la brida de entrada pasa a ser la caja, y lo unido a la de salida pasa a su
 * otra punta, con la misma unión. Para las cuentas, no para guardar. Sin ninguna, los mismos dos objetos. Pura.
 */
export function conCajasArmadas(grafo: GrafoVehiculo, def: BuscarDef): VehiculoConCajas {
  if (!grafo.piezas.some((p) => p.tipo === TIPO_COLLARIN)) return { grafo, def };
  return recordar(memoCuentas, grafo, def, () => {
    const enBrida = new Set([
      ...grafo.uniones.flatMap((u) => [...(u.conector?.a.clase === 'brida' ? [u.a.pieza] : []), ...(u.conector?.b.clase === 'brida' ? [u.b.pieza] : [])]),
      ...(grafo.giros ?? []).flatMap((g) => [g.a.pieza, g.b.pieza]),
    ]);
    const cajas = cajasArmadas(grafo, def).filter((c) => enBrida.has(c.caja.entrada) || enBrida.has(c.caja.salida));
    if (!cajas.length) return { grafo, def };
    const deEntrada = new Map(cajas.map((c) => [c.caja.entrada, c]));
    const deSalida = new Map(cajas.map((c) => [c.caja.salida, c]));
    const propias = new Map<string, DefinicionPieza>();
    const piezas = grafo.piezas.map((p) => {
      const c = deEntrada.get(p.uid);
      if (!c) return p;
      const fabrica = configDeCaja(c);
      const tipo = `${p.tipo}${DE_CAJA}${p.uid}`;
      propias.set(tipo, { ...def(p.tipo)!, piezaTransmision: { papel: 'caja', entrada: BRIDA, salidas: [SALIDA_DE_CAJA], fabrica } as DefinicionPieza['piezaTransmision'] });
      return { ...p, tipo, transmision: fabrica };
    });
    const rota = (pieza: Uid) => deEntrada.get(pieza)?.rota === true;
    const uniones = grafo.uniones.map((u) => {
      if (u.conector?.a.clase !== 'brida' || u.conector.b.clase !== 'brida') return u;
      const [a, b] = [deSalida.get(u.a.pieza), deSalida.get(u.b.pieza)];
      const corta = rota(u.a.pieza) || rota(u.b.pieza);
      if (!a && !b && !corta) return u;
      return {
        ...u,
        ...(corta ? { rota: true as const } : {}),
        a: a ? { ...u.a, pieza: a.caja.entrada } : u.a,
        b: b ? { ...u.b, pieza: b.caja.entrada } : u.b,
        conector: { ...u.conector, a: a ? { ...u.conector.a, id: SALIDA_DE_CAJA } : u.conector.a, b: b ? { ...u.conector.b, id: SALIDA_DE_CAJA } : u.conector.b },
      };
    });
    const punta = <T extends { pieza: Uid; brida: string }>(e: T): T => {
      const c = deSalida.get(e.pieza);
      return c ? { ...e, pieza: c.caja.entrada, brida: SALIDA_DE_CAJA } : e;
    };
    const giros = grafo.giros?.map((g) => ({ ...g, a: punta(g.a), b: punta(g.b) }));
    return { grafo: { ...grafo, piezas, uniones, ...(giros ? { giros } : {}) }, def: (tipo) => propias.get(tipo) ?? def(tipo) };
  });
}

/** ¿Lleva el vehículo una caja de cambios, comprada o armada, que pueda ir en un camino? */
export function llevaCaja(entrada: GrafoVehiculo, catalogo: BuscarDef): boolean {
  const { grafo, def } = conCajasArmadas(entrada, catalogo);
  return grafo.piezas.some((p) => def(p.tipo)?.piezaTransmision?.papel === 'caja');
}

/** Las uniones de dentro de las cajas armadas, también las que van a medias: van por fórmula, y al manejar ninguna se simula (D-172). */
export function unionesDeCajas(grafo: GrafoVehiculo, def: BuscarDef): Uid[] {
  if (!grafo.piezas.some((p) => p.tipo === TIPO_COLLARIN || p.tipo === TIPO_BRIDA_CHICA)) return [];
  const suyas = new Set([...cajasArmadas(grafo, def), ...cajasAMedias(grafo, def).filter((c) => c.conjunto !== null)].flatMap((c) => c.piezas));
  return grafo.uniones.filter((u) => suyas.has(u.a.pieza) && suyas.has(u.b.pieza)).map((u) => u.uid);
}
