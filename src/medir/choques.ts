// Nodo `medir` (F22): qué piezas se meten una dentro de otra en todo el vehículo, y cuánto. Se hace por trozos: el taller llama a `next()` mientras le quede tiempo en el cuadro.
// Puro. Mira las piezas donde están en el grafo que recibe; para otra postura del mecanismo, se le pasa con sus piezas movidas (`piezasEnPoses`).
import { Matrix4, Vector3 } from 'three';
import { areaPoligono, intersecarSinRevisar, poligono, volumenPoligonos, type Poligono } from '../catalogo/parametricas/csg';
import { esUnionAcople } from '../contratos/catalogo';
import type { Uid, Vec3 } from '../contratos/comunes';
import { papelDeTipo } from '../contratos/motor-chico';
import type { GrafoVehiculo, PiezaColocada } from '../contratos/vehiculo';
import { cajaParaChoque, chocanPiezas } from '../editor/candidata';
import { formaDePieza } from '../relaciones/forma';
import { cajasOrientadasSolapan, cuaternionDe, v3, type BuscarDef, type CajaOrientada } from '../vehiculo/geometria';

/** Lo que comparten dos piezas cuenta como choque si es más grueso que esto, en m: menos es el redondeo de dos caras pegadas. */
export const GROSOR_MIN_M = 5e-4;

export interface Choque {
  a: Uid;
  b: Uid;
  /** Lo que comparten, en m³. */
  volumenM3: number;
  /** Su grosor medio, en m: cuánto se mete una en la otra. */
  grosorM: number;
  /** Dónde, en el marco del vehículo: el centro de lo que comparten y su caja alineada a los ejes. */
  centro: Vec3;
  min: Vec3;
  max: Vec3;
  /** true si la forma de alguna no se pudo cruzar tal como se ve y la cuenta es con su caja. */
  aproximado: boolean;
}

export interface AvanceChoques {
  /** Parejas ya miradas y cuántas son. */
  hechas: number;
  total: number;
  /** El choque que se acaba de encontrar, si lo hubo. */
  nuevo: Choque | null;
}

const parDe = (a: Uid, b: Uid) => (a < b ? `${a}\n${b}` : `${b}\n${a}`);

/** Parejas que se encajan a propósito: soldadas en un cuerpo, engranadas, con correa o con leva, y las que se armaron por un conector. */
function encajadas(grafo: GrafoVehiculo): Set<string> {
  return new Set(grafo.uniones.filter((u) => esUnionAcople(u.tipo) || u.conector !== undefined).map((u) => parDe(u.a.pieza, u.b.pieza)));
}

/** El bloque de un motor chico choca como una caja maciza: su cárter no está en su forma, así que lo que gira adentro no se puede juzgar. */
function dentroDelMotor(a: PiezaColocada, b: PiezaColocada): boolean {
  const papeles = [papelDeTipo(a.tipo), papelDeTipo(b.tipo)];
  return papeles.includes('bloque') && papeles.some((x) => x === 'ciguenal' || x === 'biela' || x === 'piston');
}

/**
 * Revisa el vehículo de a una pareja por paso. Devuelve todos los choques, del más grueso al más fino. Con `solo`, únicamente los de esas piezas con las demás.
 *
 * No cuenta lo que va una dentro de otra a propósito: un eje en su agujero, un pistón en su cilindro, un cardán por su túnel (`chocanPiezas`, la misma regla de colocar), lo
 * soldado, lo engranado, lo unido por un conector y lo que va dentro del bloque de un motor.
 */
export function* revisarChoques(grafo: GrafoVehiculo, def: BuscarDef, op: { solo?: ReadonlySet<Uid> } = {}): Generator<AvanceChoques, Choque[], void> {
  const piezas = grafo.piezas.flatMap((p) => {
    const d = def(p.tipo);
    if (!d) return [];
    const caja = cajaParaChoque(d, p);
    return [{ p, d, caja, radio: Math.hypot(...caja.mitad) }];
  });
  const juntas = encajadas(grafo);
  const parejas: [(typeof piezas)[number], (typeof piezas)[number]][] = [];
  piezas.forEach((a, i) => {
    for (const b of piezas.slice(i + 1)) {
      if (op.solo && !op.solo.has(a.p.uid) && !op.solo.has(b.p.uid)) continue;
      if (a.p.soldadura !== undefined && a.p.soldadura === b.p.soldadura) continue;
      if (dentroDelMotor(a.p, b.p)) continue;
      if (a.caja.centro.distanceTo(b.caja.centro) > a.radio + b.radio || juntas.has(parDe(a.p.uid, b.p.uid))) continue;
      if (cajasOrientadasSolapan(a.caja, b.caja)) parejas.push([a, b]);
    }
  });
  const r: Choque[] = [];
  for (const [i, [a, b]] of parejas.entries()) {
    const nuevo = chocanPiezas(a.d, a.p, b.d, b.p, a.caja) ? cruzar(a, b) : null;
    if (nuevo) r.push(nuevo);
    yield { hechas: i + 1, total: parejas.length, nuevo };
  }
  return r.sort((x, y) => y.grosorM - x.grosorM);
}

/** La revisión entera de una vez: para pruebas y vehículos chicos. */
export function choquesDe(grafo: GrafoVehiculo, def: BuscarDef, op: { solo?: ReadonlySet<Uid> } = {}): Choque[] {
  const g = revisarChoques(grafo, def, op);
  for (;;) {
    const x = g.next();
    if (x.done) return x.value;
  }
}

interface Puesta {
  p: PiezaColocada;
  d: NonNullable<ReturnType<BuscarDef>>;
  caja: CajaOrientada;
}

function cruzar(a: Puesta, b: Puesta): Choque | null {
  // En el marco de `a`: cerca del origen se pierden menos decimales, y sus caras quedan alineadas.
  const deA = new Matrix4().compose(new Vector3(...a.p.posicion), cuaternionDe(a.p.rotacion), new Vector3(1, 1, 1));
  const aA = deA.clone().invert();
  const deB = aA.clone().multiply(new Matrix4().compose(new Vector3(...b.p.posicion), cuaternionDe(b.p.rotacion), new Vector3(1, 1, 1)));
  const [fa, fb] = [formaDePieza(a.d, a.p), formaDePieza(b.d, b.p)];
  let aproximado = fa.aproximada || fb.aproximada;
  let comun: Poligono[] | null = null;
  try {
    comun = intersecarSinRevisar(deTriangulos(fa.tris, new Matrix4()), deTriangulos(fb.tris, deB));
  } catch (e) {
    // Una malla muy cargada desborda la pila del árbol de cortes.
    if (!(e instanceof RangeError)) throw e;
  }
  if (!comun) {
    aproximado = true;
    comun = intersecarSinRevisar(deCaja(a.caja, aA), deCaja(b.caja, aA));
  }
  const volumenM3 = volumenPoligonos(comun);
  const area = comun.reduce((s, p) => s + areaPoligono(p), 0);
  // Una lámina de grosor t y área S tiene 2·S de superficie: t = 2·V / área.
  const grosorM = area > 0 ? (2 * volumenM3) / area : 0;
  if (!(grosorM > GROSOR_MIN_M)) return null;
  const min = new Vector3(Infinity, Infinity, Infinity);
  const max = new Vector3(-Infinity, -Infinity, -Infinity);
  const centro = new Vector3();
  for (const p of comun) {
    const vs = p.vertices.map((v) => new Vector3(...v));
    for (const v of vs) {
      const w = v.clone().applyMatrix4(deA);
      min.min(w);
      max.max(w);
    }
    // El centro de cada tetraedro con el origen, por su volumen.
    for (let i = 1; i + 1 < vs.length; i++) centro.addScaledVector(vs[0]!.clone().add(vs[i]!).add(vs[i + 1]!), vs[0]!.dot(vs[i]!.clone().cross(vs[i + 1]!)) / 24);
  }
  return { a: a.p.uid, b: b.p.uid, volumenM3, grosorM, centro: v3(centro.divideScalar(volumenM3).applyMatrix4(deA)), min: v3(min), max: v3(max), aproximado };
}

const deTriangulos = (tris: readonly { a: Vector3; b: Vector3; c: Vector3 }[], m: Matrix4): Poligono[] =>
  tris.flatMap((t) => {
    const p = poligono([t.a, t.b, t.c].map((v) => v3(v.clone().applyMatrix4(m))));
    return p ? [p] : [];
  });

function deCaja(c: CajaOrientada, aMarco: Matrix4): Poligono[] {
  const v = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
    const x = c.centro.clone();
    c.ejes.forEach((e, k) => x.addScaledVector(e, (i >> k) & 1 ? c.mitad[k]! : -c.mitad[k]!));
    return v3(x.applyMatrix4(aMarco));
  });
  // Los ejes de la caja son los de la pieza girada: diestros. Cada cara, antihoraria desde afuera.
  return [[0, 4, 6, 2], [1, 3, 7, 5], [0, 1, 5, 4], [2, 6, 7, 3], [0, 2, 3, 1], [4, 5, 7, 6]].flatMap((f) => poligono(f.map((i) => v[i]!)) ?? []);
}
