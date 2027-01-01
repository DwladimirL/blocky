// Nodo `guia-motor` (F17, D-152): qué le falta a un motor armado con las seis piezas de `D-151` para girar, en el orden en que se arregla. Lee el grafo: no guarda estado.
// - Las piezas de cada bloque se buscan por sus uniones (bloque, cigüeñal, biela, pistón y culata); una suelta cuenta para el bloque más cercano al que le falte.
// - Las medidas salen de los conectores de cada pieza con sus medidas elegidas y de las anclas con que se armó, no de lo que diga el reconocimiento.
// - `listo` pide además que `motoresArmados` lo reconozca.
// Puro.
import { Matrix4, Quaternion, Vector3 } from 'three';
import { tanquesCableados } from '../catalogo/motor/armado';
import { triangularMalla } from '../catalogo/malla/nucleo/triangular';
import { medidaDe, type DefinicionPieza, type MedidasPieza } from '../contratos/catalogo';
import type { Uid, Vec3 } from '../contratos/comunes';
import type { Conector } from '../contratos/conectores';
import {
  CODIGOS_FALTA,
  CONECTORES_MOTOR,
  ESLABONES_MOTOR,
  MEDIDAS_MOTOR,
  NOMBRE_DE_PAPEL,
  papelDeTipo,
  rangoBielaMm,
  RELACION_BIELA_MOTOR,
  TIPO_DE_PAPEL,
  type CodigoFalta,
  type DiagnosticarMotor,
  type DiagnosticoMotor,
  type EslabonMotor,
  type FaltaMotor,
  type OfertaCompletar,
  type PapelMotor,
} from '../contratos/motor-chico';
import { unionesSinRomper, type GrafoVehiculo, type PiezaColocada, type Union } from '../contratos/vehiculo';
import { cajaOrientada, cajasOrientadasSolapan, colliderEscalado, cuaternionDe, defAjustada, esculpidaDe, v3, type BuscarDef, type CajaOrientada } from './geometria';
import { cifrasBielaManivela, conectorEn, cuerposDelGrafo, culataEnTapa, motoresArmados, type ConectorPuesto } from './reconocer-mecanismos';

const K = CONECTORES_MOTOR;
/** Lo que se perdona en las medidas armadas, en m: el redondeo de las posiciones que se guardan (0,1 mm) y el de los giros. */
export const HOLGURA_MOTOR_M = 5e-4;
/** Cuánto se tiene que meter una pieza en el paso del cigüeñal para decir que choca, en m. */
const CHOQUE_M = 0.002;

const r6 = (x: number) => Math.round(x * 1e6) / 1e6 || 0;
const mm = (m: number) => Math.round(m * 1000);
const redondo = (v: Vector3): Vec3 => v3(v).map(r6) as Vec3;

// — Los conectores de una pieza puesta —

export { conectorEn, type ConectorPuesto };

// — La cuenta del lazo desde las medidas —

/** Lo que las medidas de las cuatro piezas dicen del lazo, a lo largo del cilindro y desde el eje del cigüeñal, en m. */
export interface MedidasLazo {
  /** De la muñequilla al eje del cigüeñal. */
  radioM: number;
  /** Del agujero del pie al de la cabeza. */
  largoM: number;
  /** Hasta dónde puede ir el bulón sin que el pistón asome del cilindro. */
  bulon: [number, number];
}
export type MedidasDePapel = Partial<Record<PapelMotor, MedidasPieza | undefined>>;

const local = (d: DefinicionPieza | undefined, medidas: MedidasPieza | undefined, id: string): Conector | undefined => d && defAjustada(d, medidas ? { medidas } : {}).conectores?.find((c) => c.id === id);

/** Las medidas del lazo que dan esas cuatro piezas armadas; null si a una le falta un conector. Lo que no se diga vale lo de fábrica. Pura. */
export function lazoDeMedidas(def: BuscarDef, m: MedidasDePapel): MedidasLazo | null {
  const de = (papel: PapelMotor, id: string) => local(def(TIPO_DE_PAPEL[papel]), m[papel], id);
  const [apoyo, camisa] = [de('bloque', K.bloque.apoyo), de('bloque', K.bloque.cilindro)];
  const [munon, munequilla] = [de('ciguenal', K.ciguenal.munon), de('ciguenal', K.ciguenal.munequilla)];
  const [pie, cabeza] = [de('biela', K.biela.pie), de('biela', K.biela.cabeza)];
  const [bulon, costado] = [de('piston', K.piston.bulon), de('piston', K.piston.costado)];
  if (!apoyo || !camisa || !munon || !munequilla || !pie || !cabeza || !bulon || !costado) return null;
  const v = (c: Conector) => new Vector3(...c.posicion);
  const brazo = v(munequilla).sub(v(munon));
  brazo.addScaledVector(new Vector3(...munon.eje), -brazo.dot(new Vector3(...munon.eje)));
  const centro = v(camisa).sub(v(apoyo)).dot(new Vector3(...camisa.eje));
  const sube = v(costado).sub(v(bulon)).dot(new Vector3(...costado.eje));
  const libre = (camisa.largoM - costado.largoM) / 2;
  return { radioM: brazo.length(), largoM: v(cabeza).distanceTo(v(pie)), bulon: [centro - sube - libre, centro - sube + libre] };
}

/** ¿La biela mide al menos 1,6 veces la carrera (D-151) y alcanza para dar la vuelta con ese desfase? Pura. */
export function daLaVuelta(l: Pick<MedidasLazo, 'radioM' | 'largoM'>, desfaseM = 0): boolean {
  return l.radioM > 1e-3 && l.largoM >= RELACION_BIELA_MOTOR[0] * 2 * l.radioM - HOLGURA_MOTOR_M && cifrasBielaManivela(l.radioM, l.largoM, desfaseM).daLaVuelta;
}

/** ¿Cabe el pistón en su cilindro toda la vuelta? Pura. */
export function cabeLaCarrera(l: MedidasLazo): boolean {
  return l.largoM - l.radioM >= l.bulon[0] - HOLGURA_MOTOR_M && l.largoM + l.radioM <= l.bulon[1] + HOLGURA_MOTOR_M;
}

/** Los valores de una medida que cumplen, del más cercano a `cerca` al más lejano. */
function valores(papel: PapelMotor, id: string, cerca: number, sirve: (v: number) => boolean): number[] {
  const m = MEDIDAS_MOTOR[papel].find((x) => x.id === id)!;
  const r: number[] = [];
  for (let v = m.min; v <= m.max + 1e-6; v += m.paso) if (sirve(v)) r.push(v);
  return r.sort((a, b) => Math.abs(a - cerca) - Math.abs(b - cerca) || a - b);
}

/** Los largos de biela (mm) que dan la vuelta y no sacan el pistón del cilindro, del más cercano a `cercaMm` (por defecto, 2 veces la carrera). Pura. */
export function bielasQueSirven(def: BuscarDef, m: MedidasDePapel, cercaMm?: number): number[] {
  const base = lazoDeMedidas(def, m);
  if (!base) return [];
  const rango = rangoBielaMm(base.radioM * 2000);
  if (!rango) return [];
  return valores('biela', 'largo', cercaMm ?? base.radioM * 4000, (largo) => {
    const l = largo >= rango[0] && largo <= rango[1] ? lazoDeMedidas(def, { ...m, biela: { ...m.biela, largo } }) : null;
    return !!l && daLaVuelta(l) && cabeLaCarrera(l);
  });
}

/** Una sola medida que arregla el lazo: primero el largo de la biela, después el alto del bloque y por último la carrera. null si ninguna basta. */
function arregloDeUna(def: BuscarDef, m: MedidasDePapel): { papel: PapelMotor; medida: string; valor: number } | null {
  const actual = (papel: PapelMotor, id: string) => medidaDe(MEDIDAS_MOTOR[papel].find((x) => x.id === id)!, m[papel] ? { medidas: m[papel]! } : undefined);
  const biela = bielasQueSirven(def, m, actual('biela', 'largo'))[0];
  if (biela !== undefined) return { papel: 'biela', medida: 'largo', valor: biela };
  for (const [papel, medida] of [['bloque', 'alto'], ['ciguenal', 'carrera']] as const) {
    const valor = valores(papel, medida, actual(papel, medida), (v) => {
      const l = lazoDeMedidas(def, { ...m, [papel]: { ...m[papel], [medida]: v } });
      const rango = l && rangoBielaMm(l.radioM * 2000);
      return !!l && !!rango && l.largoM * 1000 <= rango[1] + 0.5 && daLaVuelta(l) && cabeLaCarrera(l);
    })[0];
    if (valor !== undefined) return { papel, medida, valor };
  }
  return null;
}

// — Las piezas de cada bloque —

/** Las uniones del motor de un bloque: cada una une dos piezas de papel conocido. */
interface Eslabones {
  apoyo?: Union;
  munequilla?: Union;
  bulon?: Union;
  cilindro?: Union;
}
export interface PiezasDelTramo extends Eslabones {
  bloque: PiezaColocada;
  ciguenal?: PiezaColocada;
  biela?: PiezaColocada;
  piston?: PiezaColocada;
  culata?: PiezaColocada;
  /** La culata está fija a este bloque. */
  tapado: boolean;
}

interface Lectura {
  grafo: GrafoVehiculo;
  def: BuscarDef;
  pieza: Map<Uid, PiezaColocada>;
  uniones: Map<Uid, Union[]>;
  cuerpo: Map<Uid, number>;
  tramos: PiezasDelTramo[];
}

const otra = (u: Union, uid: Uid): Uid => (u.a.pieza === uid ? u.b.pieza : u.a.pieza);
const lejos = (a: PiezaColocada, b: PiezaColocada) => new Vector3(...a.posicion).distanceTo(new Vector3(...b.posicion));

/**
 * ¿Entra ese cigüeñal en el apoyo por su muñón? Por la muñequilla también cabe, pero así gira sobre la biela y el pistón no se mueve: hay motores guardados de esa manera.
 */
function porElMunon(def: BuscarDef, bloque: PiezaColocada, ciguenal: PiezaColocada): boolean {
  const apoyo = conectorEn(def(bloque.tipo), bloque, K.bloque.apoyo);
  const [munon, munequilla] = [K.ciguenal.munon, K.ciguenal.munequilla].map((id) => conectorEn(def(ciguenal.tipo), ciguenal, id));
  if (!apoyo || !munon || !munequilla) return true;
  const alEje = (c: ConectorPuesto) => c.posicion.clone().sub(apoyo.posicion).cross(apoyo.eje).length();
  return alEje(munon) <= alEje(munequilla);
}

/** Lee los motores del vehículo: cada bloque con las piezas que tiene unidas y, en lo que le falte, las sueltas más cercanas. Una unión rota no une. */
function leer(entrada: GrafoVehiculo, def: BuscarDef): Lectura | null {
  if (!entrada.piezas.some((p) => papelDeTipo(p.tipo) === 'bloque')) return null;
  const grafo = entrada.uniones.some((u) => u.rota) ? { ...entrada, uniones: unionesSinRomper(entrada.uniones) } : entrada;
  const pieza = new Map(grafo.piezas.map((p) => [p.uid, p]));
  const papel = new Map(grafo.piezas.map((p) => [p.uid, papelDeTipo(p.tipo)]));
  const uniones = new Map<Uid, Union[]>();
  for (const u of grafo.uniones) for (const uid of [u.a.pieza, u.b.pieza]) if (papel.get(uid)) uniones.set(uid, [...(uniones.get(uid) ?? []), u]);
  const cuerpo = cuerposDelGrafo(grafo, def).deLaPieza;
  const usadas = new Set<Uid>();
  /** La primera unión de ese tipo de `uid` con una pieza libre de ese papel. */
  const unida = (uid: Uid, tipo: Union['tipo'], busco: PapelMotor): [Union, PiezaColocada] | null => {
    for (const u of uniones.get(uid) ?? []) {
      const o = otra(u, uid);
      if (u.tipo === tipo && papel.get(o) === busco && !usadas.has(o)) return [u, pieza.get(o)!];
    }
    return null;
  };
  const usar = (p: PiezaColocada) => (usadas.add(p.uid), p);
  const tramos: PiezasDelTramo[] = grafo.piezas.filter((p) => papel.get(p.uid) === 'bloque').map((bloque) => ({ bloque, tapado: false }));
  // 1. Lo unido, desde el bloque: el cigüeñal en su apoyo y el pistón en su cilindro; la biela, desde cualquiera de los dos; y el pistón, desde la biela.
  for (const t of tramos) {
    const c = unida(t.bloque.uid, 'bisagra', 'ciguenal');
    if (c) t.ciguenal = usar(c[1]);
    if (c && porElMunon(def, t.bloque, c[1])) t.apoyo = c[0];
    const p = unida(t.bloque.uid, 'corredera', 'piston');
    if (p) [t.cilindro, t.piston] = [p[0], usar(p[1])];
  }
  for (const t of tramos) {
    const delPiston = t.piston && unida(t.piston.uid, 'bisagra', 'biela');
    const delCiguenal = t.ciguenal && unida(t.ciguenal.uid, 'bisagra', 'biela');
    if (delPiston) [t.bulon, t.biela] = [delPiston[0], usar(delPiston[1])];
    else if (delCiguenal) [t.munequilla, t.biela] = [delCiguenal[0], usar(delCiguenal[1])];
    if (!t.biela) continue;
    if (!t.ciguenal) {
      const c = unida(t.biela.uid, 'bisagra', 'ciguenal');
      if (c) [t.munequilla, t.ciguenal] = [c[0], usar(c[1])];
    } else t.munequilla ??= (uniones.get(t.biela.uid) ?? []).find((u) => u.tipo === 'bisagra' && otra(u, t.biela!.uid) === t.ciguenal!.uid);
    if (!t.piston) {
      const p = unida(t.biela.uid, 'bisagra', 'piston');
      if (p) [t.bulon, t.piston] = [p[0], usar(p[1])];
    }
  }
  // 2. La culata: la que cubre el cilindro. Una pegada a un costado es suya, pero no lo tapa: hay que llevarla a su lugar.
  for (const t of tramos) {
    const puesta = culataEnTapa(grafo.piezas, def, cuerpo, t.bloque);
    if (puesta) [t.culata, t.tapado] = [usar(puesta), true];
  }
  for (const t of tramos) if (!t.culata) t.culata = unida(t.bloque.uid, 'fija', 'culata')?.[1];
  for (const t of tramos) if (t.culata) usar(t.culata);
  // 3. Las sueltas, a lo que le falte al bloque más cercano.
  for (const busco of ['ciguenal', 'biela', 'piston', 'culata'] as const) {
    const parejas = grafo.piezas
      .filter((p) => papel.get(p.uid) === busco && !usadas.has(p.uid))
      .flatMap((p) => tramos.filter((t) => !t[busco]).map((t) => ({ p, t, d: lejos(p, t.bloque) })))
      .sort((a, b) => a.d - b.d);
    for (const { p, t } of parejas) if (!t[busco] && !usadas.has(p.uid)) t[busco] = usar(p);
  }
  return { grafo, def, pieza, uniones, cuerpo, tramos };
}

/** Las piezas del tramo de un bloque, unidas o las sueltas que le tocan; null si no es un bloque de motor. Pura. */
export function tramoDe(grafo: GrafoVehiculo, def: BuscarDef, bloque: Uid): PiezasDelTramo | null {
  return leer(grafo, def)?.tramos.find((t) => t.bloque.uid === bloque) ?? null;
}

/** Los tramos de todos los motores del vehículo, uno por bloque. Pura. */
export function tramosDe(grafo: GrafoVehiculo, def: BuscarDef): PiezasDelTramo[] {
  return leer(grafo, def)?.tramos ?? [];
}

/** El tramo del que es parte una pieza (o que le tocaría a una suelta), o null. Pura. */
export function tramoConPieza(grafo: GrafoVehiculo, def: BuscarDef, uid: Uid): PiezasDelTramo | null {
  return leer(grafo, def)?.tramos.find((t) => [t.bloque, t.ciguenal, t.biela, t.piston, t.culata].some((p) => p?.uid === uid)) ?? null;
}

/** Los tramos que son un mismo motor: los que comparten el giro del cigüeñal o tienen los bloques pegados uno al otro. */
function agrupar(l: Lectura): PiezasDelTramo[][] {
  const grupo = l.tramos.map((_, i) => i);
  const raiz = (i: number): number => (grupo[i] === i ? i : raiz(grupo[i]!));
  for (let i = 0; i < l.tramos.length; i++)
    for (let j = i + 1; j < l.tramos.length; j++) {
      const [a, b] = [l.tramos[i]!, l.tramos[j]!];
      const giranJuntos = a.ciguenal && b.ciguenal && l.cuerpo.get(a.ciguenal.uid) === l.cuerpo.get(b.ciguenal.uid);
      const pegados = (l.uniones.get(a.bloque.uid) ?? []).some((u) => u.tipo === 'fija' && otra(u, a.bloque.uid) === b.bloque.uid);
      if (giranJuntos || pegados) grupo[raiz(j)] = raiz(i);
    }
  const grupos = new Map<number, PiezasDelTramo[]>();
  l.tramos.forEach((t, i) => grupos.set(raiz(i), [...(grupos.get(raiz(i)) ?? []), t]));
  return [...grupos.values()];
}

/** Los motores del vehículo, cada uno con sus bloques, en el orden en que se pusieron. Pura. */
export function motoresDe(grafo: GrafoVehiculo, def: BuscarDef): Uid[][] {
  const l = leer(grafo, def);
  return l ? agrupar(l).map((ts) => ts.map((t) => t.bloque.uid)) : [];
}

// — Las medidas, como quedó armado —

/** El lazo cerrado tal como se armó: las anclas de sus uniones y los conectores del bloque. null si no está cerrado. */
interface LazoArmado extends MedidasLazo {
  desfaseM: number;
  /** El bulón ahora. */
  bulonM: number;
  /** Lo que la corredera deja subir y bajar desde como se armó, hacia afuera del cilindro; null si no tiene topes. */
  recorrido: [number, number] | null;
}

function lazoArmado(l: Lectura, t: PiezasDelTramo): LazoArmado | null {
  if (!t.apoyo?.ancla || !t.munequilla?.ancla || !t.bulon?.ancla || !t.cilindro || !t.piston) return null;
  const camisa = conectorEn(l.def(t.bloque.tipo), t.bloque, K.bloque.cilindro);
  const apoyo = conectorEn(l.def(t.bloque.tipo), t.bloque, K.bloque.apoyo);
  const costado = conectorEn(l.def(t.piston.tipo), t.piston, K.piston.costado);
  const bulonP = conectorEn(l.def(t.piston.tipo), t.piston, K.piston.bulon);
  if (!camisa || !apoyo || !costado || !bulonP) return null;
  const n = (t.apoyo.eje ? new Vector3(...t.apoyo.eje) : apoyo.eje).normalize();
  const u = camisa.eje.clone().addScaledVector(n, -camisa.eje.dot(n)).normalize();
  const w = n.clone().cross(u);
  const O = new Vector3(...t.apoyo.ancla);
  const [m, b] = [t.munequilla.ancla, t.bulon.ancla].map((x) => new Vector3(...x!).sub(O)) as [Vector3, Vector3];
  const centro = camisa.posicion.clone().sub(O).dot(u);
  const sube = costado.posicion.clone().sub(bulonP.posicion).dot(u);
  const libre = (camisa.largoM - costado.largoM) / 2;
  const r = t.cilindro.recorrido;
  // La corredera mide lo que se corre `b` respecto de `a`, sobre su propio eje.
  const s = (t.cilindro.eje ? Math.sign(new Vector3(...t.cilindro.eje).dot(u)) : 1) * (t.cilindro.b.pieza === t.piston.uid ? 1 : -1);
  return {
    radioM: Math.hypot(m.dot(u), m.dot(w)),
    largoM: Math.hypot(b.dot(u) - m.dot(u), b.dot(w) - m.dot(w)),
    bulon: [centro - sube - libre, centro - sube + libre],
    desfaseM: b.dot(w),
    bulonM: b.dot(u),
    recorrido: r ? (s > 0 ? [r[0], r[1]] : [-r[1], -r[0]]) : null,
  };
}

/** ¿Sube y baja el pistón armado sin pegar con un tope ni salirse del cilindro? */
function correLibre(a: LazoArmado): boolean {
  const c = cifrasBielaManivela(a.radioM, a.largoM, a.desfaseM);
  if (c.xMin < a.bulon[0] - HOLGURA_MOTOR_M || c.xMax > a.bulon[1] + HOLGURA_MOTOR_M) return false;
  return !a.recorrido || (c.xMin - a.bulonM >= a.recorrido[0] - HOLGURA_MOTOR_M && c.xMax - a.bulonM <= a.recorrido[1] + HOLGURA_MOTOR_M);
}

// — Dónde va cada pieza para cerrar el lazo: lo usan el encaje (`src/editor/motor-chico/`) y «Completar» —

/** El motor visto desde su bloque y su cigüeñal ya unido: el giro, el cilindro y la muñequilla, en el marco del vehículo. */
export interface MarcoMotor {
  /** Unitarios: el eje del cigüeñal, el del cilindro hacia la culata y el que cruza a los dos. */
  n: Vector3;
  u: Vector3;
  w: Vector3;
  /** Un punto del eje del cigüeñal a la altura del cilindro. */
  centro: Vector3;
  camisa: ConectorPuesto;
  /** null sin cigüeñal. */
  munequilla: ConectorPuesto | null;
}

/** El marco de un bloque, con o sin cigüeñal; null si el bloque no tiene apoyo y cilindro. Pura. */
export function marcoDeMotor(def: BuscarDef, bloque: PiezaColocada, ciguenal: PiezaColocada | undefined): MarcoMotor | null {
  const apoyo = conectorEn(def(bloque.tipo), bloque, K.bloque.apoyo);
  const camisa = conectorEn(def(bloque.tipo), bloque, K.bloque.cilindro);
  if (!apoyo || !camisa) return null;
  const n = apoyo.eje;
  const u = camisa.eje.clone().addScaledVector(n, -camisa.eje.dot(n)).normalize();
  const centro = apoyo.posicion.clone().addScaledVector(n, camisa.posicion.clone().sub(apoyo.posicion).dot(n));
  return { n, u, w: n.clone().cross(u), centro, camisa, munequilla: ciguenal ? conectorEn(def(ciguenal.tipo), ciguenal, K.ciguenal.munequilla) : null };
}

/** Dónde queda el bulón, sobre el eje del cilindro, con una biela de `largoM` en la muñequilla; null si no lo alcanza. Pura. */
export function bulonConBiela(m: MarcoMotor, largoM: number): Vector3 | null {
  if (!m.munequilla) return null;
  const brazo = m.munequilla.posicion.clone().sub(m.centro);
  const q = largoM * largoM - brazo.dot(m.w) ** 2;
  return q > 0 ? m.centro.clone().addScaledVector(m.u, brazo.dot(m.u) + Math.sqrt(q)) : null;
}

export interface PosePieza {
  posicion: Vector3;
  giro: Quaternion;
}

/** El giro que lleva dos ejes de la pieza (perpendiculares) a otros dos del vehículo. */
function giroEntre(a: Vec3, b: Vec3, A: Vector3, B: Vector3): Quaternion {
  const base = (x: Vector3, y: Vector3) => {
    const e1 = x.clone().normalize();
    const e2 = y.clone().addScaledVector(e1, -y.dot(e1)).normalize();
    return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(e1, e2, e1.clone().cross(e2)));
  };
  return base(A, B).multiply(base(new Vector3(...a), new Vector3(...b)).invert());
}

/** La pose de una biela con el pie en `pie` y la cabeza hacia `bulon`. null si la pieza no es una biela. Pura. */
export function poseDeBiela(d: DefinicionPieza, medidas: MedidasPieza | undefined, m: MarcoMotor, pie: Vector3, bulon: Vector3): PosePieza | null {
  const [a, b] = [local(d, medidas, K.biela.pie), local(d, medidas, K.biela.cabeza)];
  if (!a || !b) return null;
  const alLargo = new Vector3(...b.posicion).sub(new Vector3(...a.posicion));
  const hacia = bulon.clone().sub(pie);
  const giro = giroEntre(a.eje, v3(alLargo), m.n, hacia);
  return { giro, posicion: pie.clone().sub(new Vector3(...a.posicion).applyQuaternion(giro)) };
}

/** La pose de un pistón con el bulón en `bulon`, derecho en su cilindro. null si la pieza no es un pistón. Pura. */
export function poseDePiston(d: DefinicionPieza, medidas: MedidasPieza | undefined, m: MarcoMotor, bulon: Vector3): PosePieza | null {
  const [a, b] = [local(d, medidas, K.piston.bulon), local(d, medidas, K.piston.costado)];
  if (!a || !b) return null;
  const giro = giroEntre(a.eje, b.eje, m.n, m.u);
  return { giro, posicion: bulon.clone().sub(new Vector3(...a.posicion).applyQuaternion(giro)) };
}

// — El paso del cigüeñal —

/** Los triángulos de una pieza tallada o con malla, en su marco; null si es la forma de su collider. */
function triangulosTallados(d: DefinicionPieza, p: PiezaColocada): Vec3[][] | null {
  if (p.malla) {
    const { posiciones: x, indices } = triangularMalla(p.malla, { enMetros: true });
    const en = (i: number): Vec3 => [x[i * 3]!, x[i * 3 + 1]!, x[i * 3 + 2]!];
    return Array.from({ length: indices.length / 3 }, (_, k) => [en(indices[k * 3]!), en(indices[k * 3 + 1]!), en(indices[k * 3 + 2]!)]);
  }
  return esculpidaDe(d, p)?.triangulos ?? null;
}

/** ¿Pasa este triángulo por dentro de un cilindro de eje X, centrado en el origen? Se recorta a su largo y se mide lo que queda visto de frente. */
function triEnCilindro(tri: Vector3[], radio: number, mitad: number): boolean {
  let poli = tri;
  for (const s of [1, -1]) {
    const dentro: Vector3[] = [];
    poli.forEach((a, i) => {
      const b = poli[(i + 1) % poli.length]!;
      const [da, db] = [mitad - s * a.x, mitad - s * b.x];
      if (da >= 0) dentro.push(a);
      if (da >= 0 !== db >= 0) dentro.push(a.clone().lerp(b, da / (da - db)));
    });
    poli = dentro;
    if (!poli.length) return false;
  }
  let signos = 0;
  let cerca = Infinity;
  poli.forEach((a, i) => {
    const b = poli[(i + 1) % poli.length]!;
    const [ey, ez] = [b.y - a.y, b.z - a.z];
    const l2 = ey * ey + ez * ez;
    const t = l2 > 0 ? Math.min(1, Math.max(0, -(a.y * ey + a.z * ez) / l2)) : 0;
    cerca = Math.min(cerca, Math.hypot(a.y + t * ey, a.z + t * ez));
    signos += Math.sign(a.y * b.z - a.z * b.y);
  });
  return cerca < radio || Math.abs(signos) === poli.length;
}

/** La caja de una pieza y, si es un cilindro, la misma girada sobre su eje: lo que queda dentro de todas es el cilindro sin las esquinas de su caja. */
function encierran(d: DefinicionPieza, p: PiezaColocada): CajaOrientada[] {
  const caja = cajaOrientada(d, p);
  const c = colliderEscalado(d, p);
  if (c.tipo !== 'cilindro' || p.malla) return [caja];
  const eje = caja.ejes['xyz'.indexOf(c.eje)]!;
  return [0, 22.5, 45, 67.5].map((g) => ({ ...caja, ejes: caja.ejes.map((x) => x.clone().applyAxisAngle(eje, (g * Math.PI) / 180)) as CajaOrientada['ejes'] }));
}

/** ¿Se meten una en la otra? Las piezas talladas, por la caja que las envuelve. */
export function seMeten(da: DefinicionPieza, a: PiezaColocada, db: DefinicionPieza, b: PiezaColocada): boolean {
  const deB = encierran(db, b);
  return encierran(da, a).every((x) => deB.every((y) => cajasOrientadasSolapan(x, y, CHOQUE_M)));
}

/** La primera pieza que no es del motor y está en el paso del cigüeñal, o null. Lo que gira con él no estorba. */
function enElPaso(l: Lectura, ciguenal: PiezaColocada, delMotor: ReadonlySet<Uid>): PiezaColocada | null {
  const d = l.def(ciguenal.tipo);
  const c = d && colliderEscalado(d, ciguenal);
  if (!d || !c || c.tipo !== 'cilindro') return null;
  const alEje = cuaternionDe(ciguenal.rotacion).multiply(new Quaternion().setFromUnitVectors(new Vector3(1, 0, 0), new Vector3(c.eje === 'x' ? 1 : 0, c.eje === 'y' ? 1 : 0, c.eje === 'z' ? 1 : 0))).invert();
  const centro = new Vector3(...ciguenal.posicion);
  const alcance = Math.hypot(c.radio, c.alto / 2);
  const gira = l.cuerpo.get(ciguenal.uid);
  for (const p of l.grafo.piezas) {
    if (delMotor.has(p.uid) || l.cuerpo.get(p.uid) === gira) continue;
    const dp = l.def(p.tipo);
    if (!dp) continue;
    const caja = cajaOrientada(dp, p);
    if (caja.centro.distanceTo(centro) > alcance + Math.hypot(...caja.mitad)) continue;
    // Una pieza tallada se mide por su cara de verdad: una caja ahuecada con el motor dentro no estorba.
    const tallada = triangulosTallados(dp, p);
    if (tallada) {
      const q = cuaternionDe(p.rotacion);
      const s = p.espejada ? -1 : 1;
      const o = new Vector3(...p.posicion);
      const enCiguenal = (v: Vec3) => new Vector3(s * v[0], v[1], v[2]).applyQuaternion(q).add(o).sub(centro).applyQuaternion(alEje);
      if (tallada.some((t) => triEnCilindro(t.map(enCiguenal), c.radio - CHOQUE_M, c.alto / 2 - CHOQUE_M))) return p;
    } else if (seMeten(d, ciguenal, dp, p)) return p;
  }
  return null;
}

// — Lo que se dice —

const mayuscula = (s: string) => s[0]!.toUpperCase() + s.slice(1);
const A_PAPEL: Record<PapelMotor, string> = { bloque: 'al bloque', ciguenal: 'al cigüeñal', biela: 'a la biela', piston: 'al pistón', culata: 'a la culata', volante: 'al volante' };
const nombreDe = (l: Lectura, p: PiezaColocada) => p.nombre ?? l.def(p.tipo)?.nombre ?? p.tipo;
const medidasDelTramo = (t: PiezasDelTramo): MedidasDePapel => ({ bloque: t.bloque.medidas, ciguenal: t.ciguenal?.medidas, biela: t.biela?.medidas, piston: t.piston?.medidas });
const elegida = (papel: PapelMotor, id: string, p: PiezaColocada | undefined) => medidaDe(MEDIDAS_MOTOR[papel].find((m) => m.id === id)!, p);

/** Dónde se marca un conector de una pieza: en él, o en el centro de la pieza si no lo tiene. */
const marcar = (l: Lectura, p: PiezaColocada, id: string | null): Vec3 => redondo((id ? conectorEn(l.def(p.tipo), p, id)?.posicion : undefined) ?? new Vector3(...p.posicion));

/** Lo que ofrece «Completar» para una falta; undefined si esa no se completa sola (solo pone biela y pistón, D-152). */
export type PreguntarCompletar = (grafo: GrafoVehiculo, def: BuscarDef, falta: FaltaMotor, tramo: PiezasDelTramo) => OfertaCompletar | undefined;

type FaltaDeTramo = FaltaMotor & { eslabon: EslabonMotor; tramo: PiezasDelTramo; /** Las dos ya están donde van: solo falta unirlas. */ enSuSitio?: true };

function faltasDelTramo(l: Lectura, t: PiezasDelTramo, delMotor: ReadonlySet<Uid>, reconocido: boolean): FaltaDeTramo[] {
  const r: FaltaDeTramo[] = [];
  const di = (eslabon: EslabonMotor, codigo: CodigoFalta, pieza: PiezaColocada, con: PiezaColocada | null, conector: string | null, titulo: string, texto: string, accion?: FaltaMotor['accion'], punto?: Vec3) =>
    r.push({ codigo, pieza: pieza.uid, con: con?.uid ?? null, conector, punto: punto ?? marcar(l, pieza, conector), titulo, texto, ...(accion ? { accion } : {}), eslabon, tramo: t });
  const { bloque, ciguenal, biela, piston, culata } = t;

  const juntar = (eslabon: EslabonMotor, a: PiezaColocada, ca: string, b: PiezaColocada, cb: string) => {
    const [pa, pb] = [papelDeTipo(a.tipo)!, papelDeTipo(b.tipo)!];
    const [xa, xb] = [conectorEn(l.def(a.tipo), a, ca), conectorEn(l.def(b.tipo), b, cb)];
    const hueco = xa && xb ? mm(xa.posicion.distanceTo(xb.posicion)) : 0;
    // El pistón se desliza en su cilindro: a cualquier altura está en su sitio.
    const corrido = xa && xb && (eslabon === 'cilindro' ? mm(xb.posicion.clone().sub(xa.posicion).cross(xa.eje).length()) : hueco);
    const titulo = `Falta unir ${NOMBRE_DE_PAPEL[pa]} ${A_PAPEL[pb]}`;
    const anchoP = elegida('piston', 'diametro', b);
    const anchoC = elegida('bloque', 'diametro', a);
    if (eslabon === 'cilindro' && anchoP > anchoC) {
      di(eslabon, 'sin-unir', a, b, ca, titulo, `El pistón no entra en el cilindro: mide ${anchoP} mm y el cilindro, ${anchoC}. Ponlo de ${anchoC} mm.`, { tipo: 'ajustar', pieza: b.uid, medida: 'diametro', valor: anchoC });
    } else if (eslabon === 'culata' && l.cuerpo.get(a.uid) === l.cuerpo.get(b.uid)) {
      di(eslabon, 'sin-unir', a, b, ca, 'La culata no tapa el cilindro', 'La culata no tapa el cilindro: está pegada en otro lado. Va arriba del bloque; sin ella ahí, el gas se escapa y no empuja.', { tipo: 'juntar' });
    } else di(eslabon, 'sin-unir', a, b, ca, titulo, `${titulo}. ${hueco > 0 ? `Están a ${hueco} mm una de la otra.` : 'Están juntas, pero sueltas.'}`, { tipo: 'juntar' });
    // Sin el bulón, lo del pistón es la biela: esa falta se dice antes.
    if (corrido === 0 && (eslabon !== 'cilindro' || t.bulon)) r[r.length - 1]!.enSuSitio = true;
  };

  // El cigüeñal.
  if (ciguenal && !t.apoyo) {
    const alReves = (l.uniones.get(bloque.uid) ?? []).some((u) => u.tipo === 'bisagra' && otra(u, bloque.uid) === ciguenal.uid);
    if (alReves) {
      di('apoyo', 'sin-unir', bloque, ciguenal, K.bloque.apoyo, 'El cigüeñal está puesto por la muñequilla', 'El cigüeñal está puesto por la muñequilla, que es donde va la biela: así no mueve el pistón. En el apoyo del bloque va su eje del medio.', { tipo: 'juntar' });
    } else juntar('apoyo', bloque, K.bloque.apoyo, ciguenal, K.ciguenal.munon);
  }

  // Piezas.
  if (!ciguenal) di('apoyo', 'sin-ciguenal', bloque, null, K.bloque.apoyo, 'Falta el cigüeñal', 'Falta el cigüeñal: entra en el apoyo del bloque y es lo que gira.', { tipo: 'tomar', papel: 'ciguenal' });
  if (!biela) {
    const rango = ciguenal && rangoBielaMm(elegida('ciguenal', 'carrera', ciguenal));
    const [donde, conector] = ciguenal ? ([ciguenal, K.ciguenal.munequilla] as const) : ([bloque, K.bloque.apoyo] as const);
    di('munequilla', 'sin-biela', donde, null, conector, 'Falta la biela', `Falta la biela: va entre el cigüeñal y el pistón.${rango ? ` Con esta carrera, de ${rango[0]} a ${rango[1]} mm.` : ''}`, { tipo: 'tomar', papel: 'biela' });
  }
  if (!piston) {
    const [donde, conector] = biela ? ([biela, K.biela.cabeza] as const) : ([bloque, K.bloque.cilindro] as const);
    di('bulon', 'sin-piston', donde, null, conector, 'Falta el pistón', `Falta el pistón: entra en el cilindro y se une a la biela. De ${elegida('bloque', 'diametro', bloque)} mm, como el cilindro.`, { tipo: 'tomar', papel: 'piston' });
  }
  if (!culata) di('culata', 'sin-culata', bloque, null, K.bloque.tapa, 'Falta la culata', 'Falta la culata: tapa el cilindro por arriba. Sin ella, el gas se escapa y no empuja.', { tipo: 'tomar', papel: 'culata' });

  // Uniones.
  if (ciguenal && biela && !t.munequilla) juntar('munequilla', ciguenal, K.ciguenal.munequilla, biela, K.biela.pie);
  if (biela && piston && !t.bulon) juntar('bulon', biela, K.biela.cabeza, piston, K.piston.bulon);
  if (piston && (!t.cilindro || elegida('piston', 'diametro', piston) > elegida('bloque', 'diametro', bloque))) juntar('cilindro', bloque, K.bloque.cilindro, piston, K.piston.costado);
  if (culata && !t.tapado) juntar('culata', bloque, K.bloque.tapa, culata, K.culata.base);

  // Medidas: solo con el lazo cerrado se sabe si da la vuelta.
  const a = lazoArmado(l, t);
  if (a && ciguenal && biela && piston) {
    const largo = mm(a.largoM);
    const carrera = mm(2 * a.radioM);
    if (!daLaVuelta(a, a.desfaseM)) {
      const sirve = bielasQueSirven(l.def, medidasDelTramo(t), largo)[0];
      const rango = rangoBielaMm(2000 * a.radioM);
      const otroAlto = sirve === undefined && rango ? altoPara(l.def, medidasDelTramo(t), rango[0]) : undefined;
      di(
        'munequilla',
        'biela-no-da-la-vuelta',
        biela,
        ciguenal,
        K.biela.pie,
        'La biela no deja dar la vuelta',
        `La biela mide ${largo} mm y con esta carrera (${carrera} mm) pide ${rango ? `${rango[0]} mm o más` : 'otra carrera'}: el pistón pegaría con el cigüeñal al bajar.${sirve !== undefined ? ` Ponla de ${sirve} mm.` : otroAlto !== undefined ? ` Con esa biela, el bloque pide ${otroAlto} mm de alto.` : ''}`,
        sirve !== undefined ? { tipo: 'ajustar', pieza: biela.uid, medida: 'largo', valor: sirve } : rango ? { tipo: 'ajustar', pieza: biela.uid, medida: 'largo', valor: rango[0] } : undefined,
      );
    } else if (!correLibre(a)) {
      const arreglo = arregloDeUna(l.def, medidasDelTramo(t));
      const porArriba = a.largoM + a.radioM > a.bulon[1];
      const quien = arreglo && { bloque, ciguenal, biela, piston, culata, volante: undefined }[arreglo.papel];
      const nombre = arreglo?.papel === 'biela' ? 'Pon la biela de' : arreglo?.papel === 'bloque' ? 'Sube el bloque a' : 'Pon la carrera de';
      // Ninguna medida lo arregla sola: primero la biela más parecida con la que sirve algún bloque, y después el alto de ese bloque.
      const otraBiela = arreglo ? undefined : valores('biela', 'largo', largo, (v) => v >= RELACION_BIELA_MOTOR[0] * carrera).find((v) => altoPara(l.def, medidasDelTramo(t), v) !== undefined);
      const suAlto = otraBiela === undefined ? undefined : altoPara(l.def, medidasDelTramo(t), otraBiela);
      const igual = arreglo && quien && elegida(arreglo.papel, arreglo.medida, quien) === arreglo.valor;
      di(
        'cilindro',
        'tope-corta-la-carrera',
        bloque,
        piston,
        K.bloque.cilindro,
        'El pistón pega antes de terminar',
        `El pistón pega antes de terminar la vuelta: con carrera de ${carrera} mm y biela de ${largo} mm ${porArriba ? 'sale por arriba' : 'no cabe entero en'} ${porArriba ? 'del' : 'el'} cilindro.${arreglo && !igual ? ` ${nombre} ${arreglo.valor} mm.` : igual ? ' Quita el pistón y vuelve a ponerlo: la medida sirve, el tope quedó de antes.' : otraBiela === largo ? ` Pon el bloque de ${suAlto} mm de alto.` : otraBiela !== undefined ? ` Pon la biela de ${otraBiela} mm y el bloque de ${suAlto} mm de alto.` : ' Cambia la biela y el alto del bloque.'}`,
        arreglo && quien && !igual ? { tipo: 'ajustar', pieza: quien.uid, medida: arreglo.medida, valor: arreglo.valor } : suAlto !== undefined && otraBiela === largo ? { tipo: 'ajustar', pieza: bloque.uid, medida: 'alto', valor: suAlto } : otraBiela !== undefined ? { tipo: 'ajustar', pieza: biela.uid, medida: 'largo', valor: otraBiela } : undefined,
      );
    }
  }
  if (ciguenal && t.apoyo) {
    const estorba = enElPaso(l, ciguenal, delMotor);
    if (estorba) di('apoyo', 'ciguenal-choca', ciguenal, estorba, null, `El cigüeñal choca con ${nombreDe(l, estorba)}`, `El cigüeñal choca con ${nombreDe(l, estorba)} al girar. Mueve esa pieza, o pon una carrera más corta: ocupa menos.`, { tipo: 'elegir', pieza: estorba.uid });
  }

  // Todo está unido y aun así el juego no lo reconoce: una unión quedó fuera de su sitio. Se dice la peor.
  if (r.length === 0 && !reconocido && ciguenal && biela && piston) {
    const uniones = [
      ['apoyo', bloque, K.bloque.apoyo, ciguenal, K.ciguenal.munon],
      ['munequilla', ciguenal, K.ciguenal.munequilla, biela, K.biela.pie],
      ['bulon', biela, K.biela.cabeza, piston, K.piston.bulon],
    ] as const;
    const peor = uniones
      .map((u) => {
        const [x, y] = [conectorEn(l.def(u[1].tipo), u[1], u[2]), conectorEn(l.def(u[3].tipo), u[3], u[4])];
        return { u, mal: x && y ? x.posicion.distanceTo(y.posicion) + (1 - Math.abs(x.eje.dot(y.eje))) : 1 };
      })
      .sort((x, y) => y.mal - x.mal)[0]!.u;
    juntar(...(peor as Parameters<typeof juntar>));
    // Esta ya está unida: no va antes que una pieza que falta en otro cilindro.
    delete r[0]!.enSuSitio;
  }
  return r;
}

/** El alto de bloque (mm) con que cabe esa biela, el más cercano al de ahora. */
function altoPara(def: BuscarDef, m: MedidasDePapel, largo: number): number | undefined {
  const ahora = medidaDe(MEDIDAS_MOTOR.bloque.find((x) => x.id === 'alto')!, m.bloque ? { medidas: m.bloque } : undefined);
  return valores('bloque', 'alto', ahora, (alto) => {
    const l = lazoDeMedidas(def, { ...m, biela: { ...m.biela, largo }, bloque: { ...m.bloque, alto } });
    return !!l && cabeLaCarrera(l);
  })[0];
}

/** Lo que le falta de combustible a los bloques que giran juntos: basta un tanque cableado a cualquiera de ellos (D-154). */
function faltaDeCombustible(l: Lectura, tramos: PiezasDelTramo[], litros: Readonly<Record<Uid, number>> | undefined): FaltaDeTramo | null {
  const t = tramos[0]!;
  const capacidad = (p: PiezaColocada) => l.def(p.tipo)?.combustible?.capacidadL ?? 0;
  const cableados = [...new Set(tramos.flatMap((x) => tanquesCableados(l.grafo, (tipo) => (l.def(tipo)?.combustible?.capacidadL ?? 0) > 0, x.bloque.uid)))].map((u) => l.pieza.get(u)!);
  const falta = (codigo: CodigoFalta, pieza: PiezaColocada, con: PiezaColocada | null, titulo: string, texto: string, accion: FaltaMotor['accion'], punto: Vec3): FaltaDeTramo => ({ codigo, pieza: pieza.uid, con: con?.uid ?? null, conector: null, punto, titulo, texto, ...(accion ? { accion } : {}), eslabon: 'combustible', tramo: t });
  if (cableados.length) {
    if (cableados.some((p) => (litros?.[p.uid] ?? capacidad(p)) > 0)) return null;
    const tanque = cableados[0]!;
    return falta('tanque-vacio', tanque, t.bloque, 'El tanque está vacío', `El tanque está vacío: 0 de ${capacidad(tanque)} L. Sin combustible el motor no gira.`, { tipo: 'llenar' }, marcar(l, tanque, null));
  }
  const punto = marcar(l, t.bloque, K.bloque.apoyo);
  const tanque = l.grafo.piezas.filter((p) => capacidad(p) > 0).sort((a, b) => lejos(a, t.bloque) - lejos(b, t.bloque))[0];
  if (tanque) return falta('tanque-sin-cable', t.bloque, tanque, 'El tanque no tiene cable', 'El tanque no tiene cable: únelo al bloque para que le llegue el combustible.', { tipo: 'cablear' }, punto);
  return falta('sin-tanque', t.bloque, null, 'Falta el tanque', 'Falta el tanque: el motor quema combustible. Pon uno y únelo al bloque con un cable.', { tipo: 'poner-tanque' }, punto);
}

const orden = new Map<CodigoFalta, number>(CODIGOS_FALTA.map((c, i) => [c, i]));
/** El orden en que se dicen. Un cigüeñal que está pero no gira en su apoyo va donde iría el que falta: sin él, la biela no tiene dónde ir. Y
 * dos que ya están en su sitio se unen antes de pedir la culata: es un toque, y después quedaría tapado. */
const lugarDeFalta = (f: FaltaDeTramo): number => (f.codigo !== 'sin-unir' ? orden.get(f.codigo)! : f.eslabon === 'apoyo' ? orden.get('sin-ciguenal')! : f.enSuSitio && f.eslabon !== 'culata' ? orden.get('sin-culata')! - 0.5 : orden.get('sin-unir')!);

/**
 * `diagnosticarMotor` con quién contesta por «Completar». Va por parámetro porque «Completar» vive aparte (`completar-motor.ts`, D-152) y se puede quitar: con null, ninguna
 * falta lo ofrece. Pura.
 */
export function diagnosticadorDeMotor(completar: PreguntarCompletar | null): DiagnosticarMotor {
  return (entrada, def, op = {}) => {
    const l = leer(entrada, def);
    if (!l) return null;
    const cilindros = new Set(motoresArmados(l.grafo, def).flatMap((m) => m.cilindros.map((c) => c.cilindro)));
    const motores = agrupar(l).map((tramos) => {
      const delMotor = new Set(tramos.flatMap((t) => [t.bloque, t.ciguenal, t.biela, t.piston, t.culata].flatMap((p) => (p ? [p.uid] : []))));
      const faltas = tramos.flatMap((t) => faltasDelTramo(l, t, delMotor, cilindros.has(t.bloque.uid)));
      // Cada cigüeñal que gira aparte es un motor para el combustible.
      const giran = new Map<number | Uid, PiezasDelTramo[]>();
      for (const t of tramos) {
        const clave = t.apoyo && t.ciguenal ? l.cuerpo.get(t.ciguenal.uid)! : 'sueltos';
        giran.set(clave, [...(giran.get(clave) ?? []), t]);
      }
      for (const juntos of giran.values()) {
        const f = faltaDeCombustible(l, juntos, op.litros);
        if (f) faltas.push(f);
      }
      faltas.sort((a, b) => lugarDeFalta(a) - lugarDeFalta(b) || ESLABONES_MOTOR.indexOf(a.eslabon) - ESLABONES_MOTOR.indexOf(b.eslabon));
      return { tramos, delMotor, faltas };
    });
    const aMedias = motores.filter((m) => m.faltas.length > 0);
    const cerca = op.cerca === undefined ? undefined : l.pieza.get(op.cerca);
    let motor = cerca && motores.find((m) => m.delMotor.has(cerca.uid));
    if (cerca && !motor && aMedias.length) {
      const distancia = (m: (typeof motores)[number]) => Math.min(...m.tramos.map((t) => lejos(t.bloque, cerca)));
      motor = [...aMedias].sort((a, b) => distancia(a) - distancia(b))[0];
    }
    motor ??= aMedias[0] ?? motores[0]!;

    const primera = motor.faltas[0];
    const tramo = primera?.tramo ?? motor.tramos.find((t) => t.bloque.uid === op.cerca) ?? motor.tramos[0]!;
    const pendientes = new Set(motor.faltas.filter((f) => f.tramo === tramo).map((f) => f.eslabon));
    // Un eslabón sin su unión tampoco está hecho, aunque la falta que se diga sea la pieza de al lado.
    if (!tramo.apoyo) pendientes.add('apoyo');
    if (!tramo.munequilla) pendientes.add('munequilla');
    if (!tramo.bulon) pendientes.add('bulon');
    if (!tramo.cilindro) pendientes.add('cilindro');
    if (!tramo.tapado) pendientes.add('culata');
    if (motor.faltas.some((f) => f.eslabon === 'combustible')) pendientes.add('combustible');
    const cadena: DiagnosticoMotor['cadena'] = ESLABONES_MOTOR.map((eslabon) => ({ eslabon, estado: eslabon === primera?.eslabon ? 'ahora' : pendientes.has(eslabon) ? 'pendiente' : 'hecho' }));
    const faltas = motor.faltas.map(({ eslabon: _e, tramo: t, enSuSitio: _s, ...f }): FaltaMotor => {
      const oferta = completar?.(l.grafo, def, f, t);
      return oferta ? { ...f, completar: oferta } : f;
    });
    return { bloque: tramo.bloque.uid, faltas, cadena, listo: faltas.length === 0, aMedias: aMedias.length };
  };
}

/** Lo que le falta a un motor para girar (D-152), sin ofrecer «Completar»: para la prueba y para quien solo pregunta si está listo. Pura. */
export const diagnosticarMotor: DiagnosticarMotor = diagnosticadorDeMotor(null);
