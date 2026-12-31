// Nodo `medir` (F22): qué piezas se meten una dentro de otra en todo el vehículo, y cuánto. Se hace por trozos: el taller llama a `next()` mientras le quede tiempo en el cuadro.
// Puro. Mira las piezas donde están en el grafo que recibe; para otra postura del mecanismo, se le pasa con sus piezas movidas (`piezasEnPoses`).
import { Matrix4, Vector3 } from 'three';
import { intersecarSinRevisar, poligono, volumenPoligonos, type Poligono } from '../catalogo/parametricas/csg';
import type { DefinicionPieza } from '../contratos/catalogo';
import { esUnionAcople } from '../contratos/catalogo';
import type { Uid, Vec3 } from '../contratos/comunes';
import { papelDeTipo } from '../contratos/motor-chico';
import type { GrafoVehiculo, PiezaColocada } from '../contratos/vehiculo';
import { cajaParaChoque } from '../editor/candidata';
import { conectoresPuestos, parejasPasantes, pasaPor } from '../editor/conectores/puestos';
import type { TrianguloVehiculo } from '../editor/encaje-superficie';
import { gruposFijos } from '../fisica/puras';
import { Mecanismo } from '../relaciones/arrastre';
import { formaDePieza } from '../relaciones/forma';
import { piezasEnPoses } from '../relaciones/resolver';
import { cajasOrientadasSolapan, cuaternionDe, v3, type BuscarDef, type CajaOrientada } from '../vehiculo/geometria';
import { entreTriangulos } from './medir';

/** Dos piezas chocan desde que una se mete esto en la otra, en m. Con menos saldrían choques falsos: lo redondo se dibuja con lados rectos. */
export const CHOQUE_DESDE_M = 5e-4;

export interface Choque {
  a: Uid;
  b: Uid;
  /** Cuánto se mete una en la otra, en m: lo menos que habría que apartarlas. En un eje más grueso que su agujero, lo que le sobra al radio. */
  seMeteM: number;
  /** Solo un eje (o un pistón) más grueso que su agujero: quién es cada uno y sus diámetros. Con esto se ofrece dejarlo a la medida. */
  noCabe?: { entra: Uid; agujero: Uid; diametroEntraM: number; diametroAgujeroM: number };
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

/** Una pieza de la transmisión pasa por la estructura como por un túnel, y el cardán roza lo que une: la regla de `chocanPiezas` (D-174). */
function pasaPorTunel(da: DefinicionPieza, db: DefinicionPieza): boolean {
  const [a, b] = [da.piezaTransmision, db.piezaTransmision];
  if (a && b) return a.papel === 'cardan' || b.papel === 'cardan';
  return !!(a && db.categoria === 'estructura') || !!(b && da.categoria === 'estructura');
}

/** El bloque de un motor chico choca como una caja maciza: su cárter no está en su forma, así que lo que gira adentro no se puede juzgar. */
function dentroDelMotor(a: PiezaColocada, b: PiezaColocada): boolean {
  const papeles = [papelDeTipo(a.tipo), papelDeTipo(b.tipo)];
  return papeles.includes('bloque') && papeles.some((x) => x === 'ciguenal' || x === 'biela' || x === 'piston');
}

/**
 * Revisa el vehículo de a una pareja por paso. Devuelve todos los choques, del que más se mete al que menos. Con `solo`, únicamente los de esas piezas con las demás.
 *
 * No cuenta lo que va una dentro de otra a propósito: un eje en su agujero, un pistón en su cilindro, un cardán por su túnel, lo soldado, lo engranado,
 * lo unido por un conector y lo que va dentro del bloque de un motor. Entre las demás es más fina que la regla de colocar, que perdona hasta 10 mm.
 */
export function* revisarChoques(grafo: GrafoVehiculo, def: BuscarDef, op: { solo?: ReadonlySet<Uid> } = {}): Generator<AvanceChoques, Choque[], void> {
  const fijas = new Set(grafo.uniones.filter((u) => u.tipo === 'fija').map((u) => parDe(u.a.pieza, u.b.pieza)));
  // Dos piezas fijas una a la otra nacen así de colocarlas, que perdona unos milímetros: cuentan desde ahí.
  const parejas = parejasQueCuentan(grafo, def, op.solo).filter(([a, b]) => cajasOrientadasSolapan(a.caja, b.caja, fijas.has(parDe(a.p.uid, b.p.uid)) ? undefined : CHOQUE_DESDE_M));
  const r: Choque[] = [];
  for (const [i, [a, b]] of parejas.entries()) {
    const nuevo = mirar(a, b);
    if (nuevo) r.push(nuevo);
    yield { hechas: i + 1, total: parejas.length, nuevo };
  }
  return r.sort((x, y) => y.seMeteM - x.seMeteM);
}

/** Las parejas que no van una dentro de otra a propósito y que están a menos de `cercaM`, por las esferas que las encierran. */
function parejasQueCuentan(grafo: GrafoVehiculo, def: BuscarDef, solo?: ReadonlySet<Uid>, cercaM = 0): [Puesta, Puesta][] {
  const piezas = grafo.piezas.flatMap((p) => {
    const d = def(p.tipo);
    if (!d) return [];
    const caja = cajaParaChoque(d, p);
    return [{ p, d, caja, radio: Math.hypot(...caja.mitad) }];
  });
  const juntas = encajadas(grafo);
  const r: [Puesta, Puesta][] = [];
  piezas.forEach((a, i) => {
    for (const b of piezas.slice(i + 1)) {
      if (solo && !solo.has(a.p.uid) && !solo.has(b.p.uid)) continue;
      if (a.p.soldadura !== undefined && a.p.soldadura === b.p.soldadura) continue;
      if (a.caja.centro.distanceTo(b.caja.centro) > a.radio + b.radio + cercaM || juntas.has(parDe(a.p.uid, b.p.uid))) continue;
      if (!dentroDelMotor(a.p, b.p) && !pasaPorTunel(a.d, b.d)) r.push([a, b]);
    }
  });
  return r;
}

export interface Hueco {
  a: Uid;
  b: Uid;
  distanciaM: number;
  /** Entre qué dos puntos, en el marco del vehículo. */
  desde: Vec3;
  hasta: Vec3;
}

/**
 * Lo más justo: el hueco más angosto entre dos piezas que se mueven una respecto de la otra y no van unidas entre sí. Lo que ya se toca o choca no cuenta. null si no hay ninguno
 * de menos de `topeM`.
 */
export function masJusto(grafo: GrafoVehiculo, def: BuscarDef, topeM = 0.1): Hueco | null {
  const cuerpo = new Map(gruposFijos(grafo, def).flatMap((g, i) => g.map((u) => [u, i] as const)));
  const unidas = new Set(grafo.uniones.map((u) => parDe(u.a.pieza, u.b.pieza)));
  let mejor: Hueco | null = null;
  for (const [a, b] of parejasQueCuentan(grafo, def, undefined, topeM)) {
    if (cuerpo.get(a.p.uid) === cuerpo.get(b.p.uid) || unidas.has(parDe(a.p.uid, b.p.uid))) continue;
    const tope: number = mejor?.distanciaM ?? topeM;
    if (!cajasOrientadasSolapan(a.caja, b.caja, -tope) || parejasPasantes(conectoresPuestos(a.d, a.p), conectoresPuestos(b.d, b.p)).length) continue;
    const h = entreTriangulos(enVehiculo(a), enVehiculo(b), tope);
    if (h && h.distanciaM >= CHOQUE_DESDE_M) mejor = { a: a.p.uid, b: b.p.uid, distanciaM: h.distanciaM, desde: v3(h.desde), hasta: v3(h.hasta) };
  }
  return mejor;
}

function enVehiculo({ d, p }: Puesta): TrianguloVehiculo[] {
  const q = cuaternionDe(p.rotacion);
  const o = new Vector3(...p.posicion);
  return formaDePieza(d, p).tris.map((t) => ({ a: t.a.clone().applyQuaternion(q).add(o), b: t.b.clone().applyQuaternion(q).add(o), c: t.c.clone().applyQuaternion(q).add(o), normal: t.normal.clone().applyQuaternion(q) }));
}

export interface AvanceVuelta {
  /** Posturas ya miradas y cuántas son. */
  hechas: number;
  total: number;
}
export interface RevisionVuelta {
  /** Los choques de toda la vuelta, uno por pareja: donde más se meten. `grados`: lo que había girado el mecanismo desde como estaba. */
  choques: (Choque & { grados: number })[];
  /** Lo más justo de toda la vuelta; null si nada quedó a menos de 10 cm. */
  justo: (Hueco & { grados: number }) | null;
  /** Lo que dio la vuelta, en grados: menos de 360 si algo la paró. */
  girado: number;
}

/**
 * Los choques y lo más justo con el mecanismo de `pieza` dando la vuelta completa, de a `pasoGrados`. Un paso del generador es una postura: el taller lo corta si la persona
 * cancela. Sin nada que gire, mira solo la postura en la que está. Lo que pasa entre dos posturas no se ve.
 */
export function* revisarVuelta(grafo: GrafoVehiculo, def: BuscarDef, pieza: Uid | null, pasoGrados = 15): Generator<AvanceVuelta, RevisionVuelta, void> {
  const m = new Mecanismo(grafo, def);
  const total = pieza !== null && m.girar(pieza, 0) ? Math.ceil(360 / pasoGrados) : 1;
  const peores = new Map<string, Choque & { grados: number }>();
  let justo: RevisionVuelta['justo'] = null;
  let girado = 0;
  for (let i = 0; i < total; i++) {
    const g = i === 0 ? grafo : { ...grafo, piezas: piezasEnPoses(grafo, m.poses()) };
    for (const c of choquesDe(g, def)) {
      const k = parDe(c.a, c.b);
      if (!(peores.get(k) && peores.get(k)!.seMeteM >= c.seMeteM)) peores.set(k, { ...c, grados: girado });
    }
    const h = masJusto(g, def, justo?.distanciaM);
    if (h) justo = { ...h, grados: girado };
    yield { hechas: i + 1, total };
    if (total === 1) break;
    const r = m.girar(pieza!, pasoGrados)!;
    girado += r.grados;
    if (Math.abs(r.grados - pasoGrados) > 1e-3) break;
  }
  return { choques: [...peores.values()].sort((x, y) => y.seMeteM - x.seMeteM), justo, girado };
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
  d: DefinicionPieza;
  caja: CajaOrientada;
}

function mirar(a: Puesta, b: Puesta): Choque | null {
  const [ca, cb] = [conectoresPuestos(a.d, a.p), conectoresPuestos(b.d, b.p)];
  if (parejasPasantes(ca, cb).length) return null;
  for (const [x, y, dex, dey] of [[ca, cb, a, b], [cb, ca, b, a]] as const) {
    for (const entra of x.pasantes) {
      for (const agujero of y.pasantes) {
        // ¿Está en su sitio y solo le sobra grosor?
        if (entra.radioM <= agujero.radioM || !pasaPor({ ...entra, radioM: agujero.radioM }, agujero)) continue;
        const seMeteM = entra.radioM - agujero.radioM;
        if (seMeteM < CHOQUE_DESDE_M - 1e-9) return null;
        // Las medidas ya dicen que no cabe: si las formas casi no se cruzan, el lugar es el del agujero.
        const donde = v3(agujero.posicion);
        const r = cruzar(a, b) ?? { a: a.p.uid, b: b.p.uid, centro: donde, min: donde, max: donde, aproximado: true };
        return { ...r, seMeteM, noCabe: { entra: dex.p.uid, agujero: dey.p.uid, diametroEntraM: 2 * entra.radioM, diametroAgujeroM: 2 * agujero.radioM } };
      }
    }
  }
  return cruzar(a, b);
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
  if (!(volumenM3 > 1e-12)) return null;
  const seMeteM = anchoMenor(comun);
  if (seMeteM < CHOQUE_DESDE_M) return null;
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
  return { a: a.p.uid, b: b.p.uid, seMeteM, centro: v3(centro.divideScalar(volumenM3).applyMatrix4(deA)), min: v3(min), max: v3(max), aproximado };
}

/** Lo más angosto de un sólido, mirado de través a cada una de sus caras. */
function anchoMenor(ps: readonly Poligono[]): number {
  let menor = Infinity;
  const vistas = new Set<string>();
  for (const { n } of ps) {
    const signo = (n.find((x) => Math.abs(x) > 1e-3) ?? 1) < 0 ? -1 : 1;
    const k = n.map((x) => Math.round(x * signo * 500)).join();
    if (vistas.has(k)) continue;
    vistas.add(k);
    let [min, max] = [Infinity, -Infinity];
    for (const p of ps) {
      for (const v of p.vertices) {
        const x = v[0] * n[0] + v[1] * n[1] + v[2] * n[2];
        if (x < min) min = x;
        if (x > max) max = x;
      }
      if (max - min >= menor) break;
    }
    menor = Math.min(menor, max - min);
  }
  return menor;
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
