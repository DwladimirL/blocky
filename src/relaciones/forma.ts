// Nodo `relaciones` (F22): qué caras, cilindros, bordes y esquinas tiene una pieza, sacados de los triángulos de su forma. En el marco de la pieza y con memoria por forma: moverla
// no obliga a rehacer nada, y cien bloques iguales comparten la misma. Puro.
import { Vector3 } from 'three';
import { solidoCilindro, triangulos } from '../catalogo/parametricas/csg';
import { verticesTronco } from '../catalogo/parametricas/forma';
import type { DefinicionPieza } from '../contratos/catalogo';
import type { Vec3 } from '../contratos/comunes';
import type { PiezaColocada } from '../contratos/vehiculo';
import { mallaDePieza, type MallaPieza, type TrianguloVehiculo } from '../editor/encaje-superficie';
import { colliderEscalado, esculpidaDe, medidaDeRueda } from '../vehiculo/geometria';

/** Una cara plana (sus triángulos juntos). */
export interface SuperficiePlana {
  tipo: 'plana';
  tris: TrianguloVehiculo[];
  centro: Vector3;
  normal: Vector3;
  areaM2: number;
}
/** El costado redondo de un cilindro o las paredes de un agujero; también un trozo, como un borde redondeado. */
export interface SuperficieCilindrica {
  tipo: 'cilindrica';
  tris: TrianguloVehiculo[];
  /** Sobre el eje, a la mitad de su largo. */
  centro: Vector3;
  eje: Vector3;
  radioM: number;
  largoM: number;
  /** true si es la pared de un agujero: se mira desde adentro. */
  hueco: boolean;
  areaM2: number;
}
export type Superficie = SuperficiePlana | SuperficieCilindrica;

export interface Borde {
  a: Vector3;
  b: Vector3;
}

export interface FormaPieza {
  tris: TrianguloVehiculo[];
  superficies: Superficie[];
  /** De qué superficie es cada triángulo de `tris`. */
  deTriangulo: number[];
  /** Los bordes rectos entre superficies, enteros aunque la malla los parta. Los de un círculo no salen: ese borde da un eje. */
  bordes: Borde[];
  esquinas: Vector3[];
  /** El largo de la diagonal de la caja que la envuelve, en m. */
  diagonalM: number;
  /** true si no es la forma que se ve sino su caja (una esfera). */
  aproximada: boolean;
}

/** Dos triángulos son de la misma cara si sus normales se apartan menos que esto (1,8°) y están en el mismo plano. */
const COS_PLANA = 0.9995;
const PLANO_M = 1e-3;
/** Dos facetas vecinas de un cilindro se doblan entre 2° y 31° (de 12 a 180 lados). */
const COS_DOBLEZ: [number, number] = [Math.cos((31 * Math.PI) / 180), Math.cos((2 * Math.PI) / 180)];
/** Con menos facetas es un bisel, no un cilindro. */
const FACETAS_MIN = 4;
const EN_LINEA_M = 1e-4;

/** Los triángulos de una pieza en su marco, como se ve: los de `mallaDePieza`; una ahusada con su tronco y no con su caja, y una rueda con la medida que se le eligió. */
function mallaLocal(d: DefinicionPieza, pieza: PiezaColocada): MallaPieza {
  const p: PiezaColocada = { ...pieza, posicion: [0, 0, 0], rotacion: [0, 0, 0] };
  const m = mallaDePieza(d, p);
  if (p.malla || esculpidaDe(d, p)) return m;
  const c = colliderEscalado(d, p);
  let locales: Vec3[][];
  if (p.parametros?.ahusado && c.tipo === 'caja') {
    const v = verticesTronco(c.medidas, p.parametros.ahusado);
    // Cada cara, antihoraria vista desde afuera. El tronco es igual a los dos lados: `espejada` no lo cambia.
    const caras = [[4, 5, 7, 6], [0, 2, 3, 1], [2, 6, 7, 3], [0, 1, 5, 4], [1, 3, 7, 5], [0, 4, 6, 2]];
    locales = caras.flatMap(([i, j, k, l]) => [[v[i!]!, v[j!]!, v[k!]!], [v[i!]!, v[k!]!, v[l!]!]]);
  } else if (p.rueda && d.rangosRueda && c.tipo === 'cilindro') {
    const { radioM, anchoM } = medidaDeRueda(d, p);
    locales = triangulos(solidoCilindro([0, 0, 0], radioM, anchoM, c.eje));
  } else return m;
  const tris: TrianguloVehiculo[] = [];
  for (const t of locales) {
    const [a, b, cc] = t.map((x) => new Vector3(...x)) as [Vector3, Vector3, Vector3];
    const n = b.clone().sub(a).cross(cc.clone().sub(a));
    if (n.lengthSq() >= 1e-14) tris.push({ a, b, c: cc, normal: n.normalize() });
  }
  return { uid: p.uid, tris, aproximada: false };
}

const clave = (v: Vector3) => `${Math.round(v.x * 1e5)},${Math.round(v.y * 1e5)},${Math.round(v.z * 1e5)}`;
const areaDe = (t: TrianguloVehiculo) => t.b.clone().sub(t.a).cross(t.c.clone().sub(t.a)).length() / 2;
const centroDe = (tris: readonly TrianguloVehiculo[]) => {
  const c = new Vector3();
  let area = 0;
  for (const t of tris) {
    const x = areaDe(t);
    area += x;
    c.addScaledVector(t.a, x / 3).addScaledVector(t.b, x / 3).addScaledVector(t.c, x / 3);
  }
  return { centro: c.divideScalar(area), area };
};

interface Faceta {
  tris: number[];
  normal: Vector3;
  vertices: Map<string, Vector3>;
}

/** Junta los triángulos que están en un mismo plano y se tocan. */
function facetasDe(tris: readonly TrianguloVehiculo[]): Faceta[] {
  const enVertice = new Map<string, number[]>();
  const claves = tris.map((t) => [clave(t.a), clave(t.b), clave(t.c)] as const);
  claves.forEach((k, i) => {
    for (const x of k) {
      const l = enVertice.get(x);
      if (l) l.push(i);
      else enVertice.set(x, [i]);
    }
  });
  const de = new Array<number>(tris.length).fill(-1);
  const r: Faceta[] = [];
  // Primero los más grandes: su normal es la más fiel en una malla redondeada al milímetro.
  const orden = tris.map((t, i) => [areaDe(t), i] as const).sort((x, y) => y[0] - x[0] || x[1] - y[1]);
  for (const [, semilla] of orden) {
    if (de[semilla] !== -1) continue;
    const s = tris[semilla]!;
    const f: Faceta = { tris: [semilla], normal: s.normal, vertices: new Map() };
    de[semilla] = r.length;
    for (const i of f.tris) {
      const t = tris[i]!;
      [t.a, t.b, t.c].forEach((v, k) => f.vertices.set(claves[i]![k]!, v));
      for (const k of claves[i]!) {
        for (const o of enVertice.get(k)!) {
          const x = tris[o]!;
          if (de[o] !== -1 || x.normal.dot(s.normal) < COS_PLANA) continue;
          if ([x.a, x.b, x.c].some((v) => Math.abs(v.clone().sub(s.a).dot(s.normal)) > PLANO_M)) continue;
          de[o] = r.length;
          f.tris.push(o);
        }
      }
    }
    r.push(f);
  }
  return r;
}

const ajeno = (v: Vector3, eje: Vector3) => v.clone().addScaledVector(eje, -v.dot(eje));

/** El cilindro que pasa por dos facetas vecinas, si sus medios apuntan a un mismo centro. */
function circuloDe(f: Faceta, g: Faceta, eje: Vector3, comun: Vector3): { centro: Vector3; radio: number } | null {
  const medio = (x: Faceta) => {
    const t = eje.clone().cross(x.normal).normalize();
    let [min, max] = [Infinity, -Infinity];
    for (const v of x.vertices.values()) (min = Math.min(min, v.dot(t))), (max = Math.max(max, v.dot(t)));
    const enPlano = ajeno([...x.vertices.values()][0]!, eje);
    return enPlano.addScaledVector(t, (min + max) / 2 - enPlano.dot(t));
  };
  const [m1, m2] = [medio(f), medio(g)];
  const n1 = f.normal;
  const n2 = ajeno(g.normal, eje).normalize();
  const det = n1.clone().cross(n2).dot(eje);
  if (Math.abs(det) < 1e-6) return null;
  const s = m2.clone().sub(m1).cross(n2).dot(eje) / det;
  const centro = m1.addScaledVector(n1, s);
  return { centro, radio: ajeno(comun, eje).distanceTo(centro) };
}

/** Busca los cilindros entre las facetas y da a cada una su superficie. */
function superficiesDe(tris: readonly TrianguloVehiculo[], facetas: Faceta[]): { superficies: Superficie[]; deTriangulo: number[] } {
  const enVertice = new Map<string, number[]>();
  facetas.forEach((f, i) => {
    for (const k of f.vertices.keys()) {
      const l = enVertice.get(k);
      if (l) l.push(i);
      else enVertice.set(k, [i]);
    }
  });
  const vecinasDe = (i: number): Map<number, string[]> => {
    const r = new Map<number, string[]>();
    for (const k of facetas[i]!.vertices.keys()) for (const o of enVertice.get(k)!) if (o !== i) r.set(o, [...(r.get(o) ?? []), k]);
    return new Map([...r].filter(([, c]) => c.length >= 2));
  };
  const vecinas = facetas.map((_, i) => vecinasDe(i));
  const seDobla = (x: Vector3, y: Vector3) => x.dot(y) > COS_DOBLEZ[0] && x.dot(y) < COS_DOBLEZ[1];
  const de = new Array<number>(facetas.length).fill(-1);
  const superficies: Superficie[] = [];
  for (let i = 0; i < facetas.length; i++) {
    for (const [o, comunes] of vecinas[i]!) {
      if (de[i] !== -1) break;
      const [f, g] = [facetas[i]!, facetas[o]!];
      if (de[o] !== -1 || !seDobla(f.normal, g.normal)) continue;
      const [p, q] = [f.vertices.get(comunes[0]!)!, f.vertices.get(comunes[1]!)!];
      const eje = q.clone().sub(p).normalize();
      if (Math.abs(eje.dot(f.normal)) > 0.05 || Math.abs(eje.dot(g.normal)) > 0.05) continue;
      const c = circuloDe(f, g, eje, p);
      if (!c) continue;
      const tol = Math.max(1.5e-3, c.radio * 0.01);
      const cabe = (x: Faceta) => Math.abs(x.normal.dot(eje)) < 0.05 && [...x.vertices.values()].every((v) => Math.abs(ajeno(v, eje).distanceTo(c.centro) - c.radio) <= tol);
      if (!cabe(f) || !cabe(g)) continue;
      const suyas = [i];
      const visto = new Set(suyas);
      for (const x of suyas) {
        for (const y of vecinas[x]!.keys()) {
          if (visto.has(y) || de[y] !== -1 || !seDobla(facetas[x]!.normal, facetas[y]!.normal) || !cabe(facetas[y]!)) continue;
          visto.add(y);
          suyas.push(y);
        }
      }
      if (suyas.length < FACETAS_MIN) continue;
      const deEsta = suyas.flatMap((x) => facetas[x]!.tris.map((t) => tris[t]!));
      let [min, max, r2] = [Infinity, -Infinity, 0];
      const vs = suyas.flatMap((x) => [...facetas[x]!.vertices.values()]);
      for (const v of vs) (min = Math.min(min, v.dot(eje))), (max = Math.max(max, v.dot(eje))), (r2 += ajeno(v, eje).distanceToSquared(c.centro));
      const f0 = facetas[i]!;
      const hueco = ajeno([...f0.vertices.values()][0]!, eje).sub(c.centro).dot(f0.normal) < 0;
      // El prisma del juego tiene la misma área que su círculo (`radioEquivalente`): de su radio a las esquinas sale el del círculo.
      const doblez = Math.acos(Math.min(1, f.normal.dot(g.normal)));
      const radioM = Math.sqrt(r2 / vs.length) * Math.sqrt(Math.sin(doblez) / doblez);
      for (const x of suyas) de[x] = superficies.length;
      superficies.push({ tipo: 'cilindrica', tris: deEsta, centro: c.centro.clone().addScaledVector(eje, (min + max) / 2), eje, radioM, largoM: max - min, hueco, areaM2: centroDe(deEsta).area });
    }
  }
  facetas.forEach((f, i) => {
    if (de[i] !== -1) return;
    const suyos = f.tris.map((t) => tris[t]!);
    const { centro, area } = centroDe(suyos);
    de[i] = superficies.length;
    superficies.push({ tipo: 'plana', tris: suyos, centro, normal: f.normal.clone(), areaM2: area });
  });
  const deTriangulo = new Array<number>(tris.length).fill(0);
  facetas.forEach((f, i) => {
    for (const t of f.tris) deTriangulo[t] = de[i]!;
  });
  return { superficies, deTriangulo };
}

interface Recta {
  o: Vector3;
  d: Vector3;
  /** Trozos con su sentido: +1 si el triángulo lo recorre a favor de `d`. */
  trozos: [number, number, 1 | -1][];
}

/** El contorno de una cara plana: los trozos de sus lados que ningún otro triángulo suyo recorre al revés. Aguanta lados partidos (uniones en T). */
function contornoDe(s: SuperficiePlana): Borde[] {
  const rectas: Recta[] = [];
  const cubos = new Map<string, Recta[]>();
  for (const t of s.tris) {
    for (const [p, q] of [[t.a, t.b], [t.b, t.c], [t.c, t.a]] as const) {
      const d = q.clone().sub(p);
      const largo = d.length();
      if (largo < 1e-6) continue;
      d.divideScalar(largo);
      if (d.x < -1e-6 || (Math.abs(d.x) <= 1e-6 && (d.y < -1e-6 || (Math.abs(d.y) <= 1e-6 && d.z < 0)))) d.negate();
      // Cubo por la distancia de la recta al centro de la cara; se miran también los de al lado.
      const h = ajeno(p.clone().sub(s.centro), d).length();
      const k = Math.round(h / 1e-3);
      let r: Recta | undefined;
      for (const kk of [k, k - 1, k + 1]) r ??= cubos.get(`${kk}`)?.find((x) => x.d.dot(d) > 0.999999 && ajeno(p.clone().sub(x.o), x.d).length() < EN_LINEA_M && ajeno(q.clone().sub(x.o), x.d).length() < EN_LINEA_M);
      if (!r) {
        r = { o: p, d, trozos: [] };
        rectas.push(r);
        cubos.set(`${k}`, [...(cubos.get(`${k}`) ?? []), r]);
      }
      const [x, y] = [p.clone().sub(r.o).dot(r.d), q.clone().sub(r.o).dot(r.d)];
      r.trozos.push(x < y ? [x, y, 1] : [y, x, -1]);
    }
  }
  const bordes: Borde[] = [];
  for (const r of rectas) {
    const cortes = [...new Set(r.trozos.flatMap(([x, y]) => [x, y]))].sort((x, y) => x - y);
    let desde: number | null = null;
    const cerrar = (hasta: number) => {
      if (desde !== null && hasta - desde > EN_LINEA_M) bordes.push({ a: r.o.clone().addScaledVector(r.d, desde), b: r.o.clone().addScaledVector(r.d, hasta) });
      desde = null;
    };
    for (let i = 0; i + 1 < cortes.length; i++) {
      const medio = (cortes[i]! + cortes[i + 1]!) / 2;
      if (cortes[i + 1]! - cortes[i]! < 1e-6) continue;
      const neto = r.trozos.reduce((n, [x, y, w]) => n + (x < medio && medio < y ? w : 0), 0);
      if (neto !== 0) desde ??= cortes[i]!;
      else cerrar(cortes[i]!);
    }
    cerrar(cortes[cortes.length - 1]!);
  }
  return bordes;
}

function analizar(m: MallaPieza): FormaPieza {
  const { superficies, deTriangulo } = superficiesDe(m.tris, facetasDe(m.tris));
  const redondas = superficies.filter((s): s is SuperficieCilindrica => s.tipo === 'cilindrica');
  // Un trozo de círculo: sus dos puntas sobre un cilindro, de través a su eje.
  const enCirculo = ({ a, b }: Borde) =>
    redondas.some((c) => {
      const tol = Math.max(2e-3, c.radioM * 0.02);
      const sobre = (v: Vector3) => Math.abs(ajeno(v.clone().sub(c.centro), c.eje).length() - c.radioM) < tol;
      return Math.abs(b.clone().sub(a).normalize().dot(c.eje)) < 0.05 && sobre(a) && sobre(b) && a.distanceTo(b) < c.radioM * 0.6;
    });
  const bordes: Borde[] = [];
  const vistos = new Set<string>();
  for (const s of superficies) {
    if (s.tipo !== 'plana') continue;
    for (const b of contornoDe(s)) {
      const k = [clave(b.a), clave(b.b)].sort().join('|');
      if (vistos.has(k) || enCirculo(b)) continue;
      vistos.add(k);
      bordes.push(b);
    }
  }
  const esquinas = new Map<string, Vector3>();
  for (const b of bordes) for (const v of [b.a, b.b]) esquinas.set(clave(v), v);
  const min = new Vector3(Infinity, Infinity, Infinity);
  const max = new Vector3(-Infinity, -Infinity, -Infinity);
  for (const t of m.tris) for (const v of [t.a, t.b, t.c]) (min.min(v), max.max(v));
  return { tris: m.tris, superficies, deTriangulo, bordes, esquinas: [...esquinas.values()], diagonalM: m.tris.length ? min.distanceTo(max) : 0, aproximada: m.aproximada };
}

const POR_DEF = new WeakMap<DefinicionPieza, Map<string, FormaPieza>>();
const POR_MALLA = new WeakMap<object, Map<string, FormaPieza>>();
const MAX_FORMAS = 128;

/** La forma de una pieza en su marco (sin su posición ni su giro; reflejada si es `espejada`). De la memoria si ya se vio una igual. */
export function formaDePieza(d: DefinicionPieza, p: PiezaColocada): FormaPieza {
  let suyas = p.malla ? POR_MALLA.get(p.malla) : POR_DEF.get(d);
  if (!suyas) {
    suyas = new Map();
    if (p.malla) POR_MALLA.set(p.malla, suyas);
    else POR_DEF.set(d, suyas);
  }
  const k = p.malla ? `${!!p.espejada}` : JSON.stringify([p.parametros ?? 0, p.esculpido ?? 0, !!p.espejada, p.medidas ?? 0, p.helice ?? 0, p.rueda ?? 0]);
  let f = suyas.get(k);
  if (!f) {
    if (suyas.size >= MAX_FORMAS) suyas.clear();
    suyas.set(k, (f = analizar(mallaLocal(d, p))));
  }
  return f;
}
