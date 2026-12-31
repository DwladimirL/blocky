// Nodo `relaciones` (F22): qué caras, cilindros, bordes y esquinas tiene una pieza, sacados de los triángulos de su forma. En el marco de la pieza y con memoria por forma: moverla
// no obliga a rehacer nada, y cien bloques iguales comparten la misma. Puro.
import { Vector3 } from 'three';
import { solidoCilindro, triangulos } from '../catalogo/parametricas/csg';
import { verticesTronco } from '../catalogo/parametricas/forma';
import type { DefinicionPieza } from '../contratos/catalogo';
import type { Vec3 } from '../contratos/comunes';
import { pasosDePieza, type PatronRepetir } from '../contratos/pasos';
import type { PlanoCara, PuntoCara } from '../contratos/rasgos';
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
  /** Su medida sale de una malla redondeada al milímetro, sin el dibujo que la hizo: puede fallar por décimas. */
  aproximada?: true;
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

/** Un círculo que la pieza sabe exacto, porque lo guarda un paso suyo: su línea y su radio, en m y en el marco de la pieza. */
interface Redondo {
  o: Vector3;
  eje: Vector3;
  radioM: number;
}

const enPieza = (p: PlanoCara, [u, v]: PuntoCara): Vector3 => new Vector3(...p.origenMm).addScaledVector(new Vector3(...p.ejeU), u).addScaledVector(new Vector3(...p.normal).cross(new Vector3(...p.ejeU)), v);

/** Lleva algo a cada copia de «Repetir», sin la original (el mismo reparto de `src/catalogo/malla/operaciones/repetir.ts`; aquí, sin su booleana, que pesa). */
function copiasDe(p: PatronRepetir, saltadas: readonly number[] = []): ((x: Redondo) => Redondo)[] {
  const r: ((x: Redondo) => Redondo)[] = [];
  if (p.clase === 'fila') {
    const dir = (d: Vec3) => new Vector3(...d).normalize();
    for (let j = 0; j < (p.segunda?.cantidad ?? 1); j++) {
      for (let i = 0; i < p.cantidad; i++) {
        const mover = dir(p.direccion).multiplyScalar(p.pasoMm * i);
        if (p.segunda) mover.addScaledVector(dir(p.segunda.direccion), p.segunda.pasoMm * j);
        r.push((x) => ({ ...x, o: x.o.clone().add(mover) }));
      }
    }
  } else {
    const grados = p.grados ?? 360;
    const paso = ((grados / (Math.abs(grados) === 360 ? p.cantidad : p.cantidad - 1)) * Math.PI) / 180;
    const [c, eje] = [new Vector3(...p.centroMm), new Vector3(...p.eje).normalize()];
    for (let i = 0; i < p.cantidad; i++) {
      const girar = (v: Vector3) => v.clone().sub(c).applyAxisAngle(eje, paso * i).add(c);
      const d = p.sinGirarDesdeMm && new Vector3(...p.sinGirarDesdeMm);
      if (d) r.push((x) => ({ ...x, o: x.o.clone().add(girar(d)).sub(d) }));
      else r.push((x) => ({ ...x, o: girar(x.o), eje: x.eje.clone().applyAxisAngle(eje, paso * i) }));
    }
  }
  return r.filter((_, k) => k > 0 && !saltadas.includes(k));
}

/** Los círculos dibujados y los perfiles girados de una pieza moldeada. La malla los guarda en mm enteros; el paso, con su medida. Los que ya no están en la malla no estorban: nadie los encuentra. */
function redondosDe(p: PiezaColocada): Redondo[] {
  const pasos = pasosDePieza(p);
  if (!pasos) return [];
  const de = new Map<string, Redondo[]>();
  for (const x of pasos.lista) {
    if (x.apagado) continue;
    if (x.tipo === 'dibujo') {
      const { plano, forma, centroMm } = x.rasgo;
      if (forma.tipo === 'circulo') de.set(x.id, [{ o: enPieza(plano, centroMm), eje: new Vector3(...plano.normal), radioM: forma.radioMm }]);
    } else if (x.tipo === 'girar') {
      const o = enPieza(x.plano, x.eje.puntoMm);
      const eje = enPieza(x.plano, [x.eje.puntoMm[0] + x.eje.direccion[0], x.eje.puntoMm[1] + x.eje.direccion[1]]).sub(o).normalize();
      const radios = x.perfilMm.map((q) => ajeno(enPieza(x.plano, q).sub(o), eje).length()).filter((r) => r > 0.5);
      de.set(x.id, [...new Set(radios.map((r) => Math.round(r * 1e4) / 1e4))].map((radioM) => ({ o, eje, radioM })));
    } else if (x.tipo === 'repetir') {
      const que = x.que === undefined ? [...de.values()].flat() : (de.get(x.que) ?? []);
      de.set(x.id, copiasDe(x.patron, x.saltadas).flatMap((lleva) => que.map(lleva)));
    }
  }
  const alReves = (v: Vector3) => (p.espejada ? new Vector3(-v.x, v.y, v.z) : v);
  return [...de.values()].flat().map((r) => ({ o: alReves(r.o.clone().divideScalar(1000)), eje: alReves(r.eje).normalize(), radioM: r.radioM / 1000 }));
}

/** Lo que el redondeo al milímetro aparta un vértice de su círculo, y lo que sobresalen las esquinas del prisma de su misma área (16 lados). */
const REDONDEO_M = 1e-3;
const ESQUINAS = 1.014;

/** El círculo que mejor pasa por unos puntos (mínimos cuadrados), visto a lo largo de `eje`; null si van en línea. */
function circuloPor(vs: readonly Vector3[], eje: Vector3): { centro: Vector3; radio: number } | null {
  const u = (Math.abs(eje.x) < 0.9 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0)).cross(eje).normalize();
  const w = eje.clone().cross(u);
  const o = vs.reduce((s, v) => s.add(v), new Vector3()).divideScalar(vs.length);
  let [xx, xy, yy, xz, yz, zz] = [0, 0, 0, 0, 0, 0];
  for (const v of vs) {
    const d = v.clone().sub(o);
    const [x, y] = [d.dot(u), d.dot(w)];
    const z = x * x + y * y;
    (xx += x * x), (xy += x * y), (yy += y * y), (xz += x * z), (yz += y * z), (zz += z);
  }
  const det = xx * yy - xy * xy;
  if (det <= 1e-6 * (xx + yy) ** 2) return null;
  const [cx, cy] = [(xz * yy - yz * xy) / (2 * det), (yz * xx - xz * xy) / (2 * det)];
  return { centro: ajeno(o, eje).addScaledVector(u, cx).addScaledVector(w, cy), radio: Math.sqrt(zz / vs.length + cx * cx + cy * cy) };
}

/** Busca los cilindros entre las facetas y da a cada una su superficie. `redondos`: los que la pieza sabe exactos. `redondeada`: la malla va en mm enteros. */
function superficiesDe(tris: readonly TrianguloVehiculo[], facetas: Faceta[], redondos: readonly Redondo[] = [], redondeada = false): { superficies: Superficie[]; deTriangulo: number[] } {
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
  const trisDe = (suyas: readonly number[]) => suyas.flatMap((x) => facetas[x]!.tris.map((t) => tris[t]!));
  const verticesDe = (suyas: readonly number[]) => suyas.flatMap((x) => [...facetas[x]!.vertices.values()]);
  const alturas = (vs: readonly Vector3[], eje: Vector3): [number, number] => vs.reduce<[number, number]>(([a, b], v) => [Math.min(a, v.dot(eje)), Math.max(b, v.dot(eje))], [Infinity, -Infinity]);
  for (const c of redondos) {
    const centro = ajeno(c.o, c.eje);
    const hacia = (v: Vector3) => ajeno(v, c.eje).sub(centro);
    const suya = (f: Faceta) => {
      if (Math.abs(f.normal.dot(c.eje)) > 0.2) return false;
      const medio = new Vector3();
      for (const v of f.vertices.values()) {
        const r = hacia(v);
        if (r.length() < c.radioM - REDONDEO_M || r.length() > c.radioM * ESQUINAS + REDONDEO_M) return false;
        medio.add(r);
      }
      return Math.abs(medio.normalize().dot(f.normal)) > 0.8;
    };
    const quedan = new Set(facetas.flatMap((f, i) => (de[i] === -1 && suya(f) ? [i] : [])));
    for (const semilla of [...quedan]) {
      if (!quedan.delete(semilla)) continue;
      const suyas = [semilla];
      for (const x of suyas) for (const y of vecinas[x]!.keys()) if (quedan.delete(y)) suyas.push(y);
      if (suyas.length < 3) continue;
      const vs = verticesDe(suyas);
      const [min, max] = alturas(vs, c.eje);
      const f0 = facetas[semilla]!;
      const deEsta = trisDe(suyas);
      for (const x of suyas) de[x] = superficies.length;
      superficies.push({ tipo: 'cilindrica', tris: deEsta, centro: centro.clone().addScaledVector(c.eje, (min + max) / 2), eje: c.eje.clone(), radioM: c.radioM, largoM: max - min, hueco: hacia([...f0.vertices.values()][0]!).dot(f0.normal) < 0, areaM2: centroDe(deEsta).area });
    }
  }
  for (let i = 0; i < facetas.length; i++) {
    for (const [o, comunes] of vecinas[i]!) {
      if (de[i] !== -1) break;
      const [f, g] = [facetas[i]!, facetas[o]!];
      if (de[o] !== -1 || !seDobla(f.normal, g.normal)) continue;
      const [p, q] = [f.vertices.get(comunes[0]!)!, f.vertices.get(comunes[1]!)!];
      const eje = q.clone().sub(p).normalize();
      if (Math.abs(eje.dot(f.normal)) > 0.05 || Math.abs(eje.dot(g.normal)) > 0.05) continue;
      let c = circuloDe(f, g, eje, p);
      if (!c) continue;
      const tol = Math.max(1.5e-3, c.radio * 0.01);
      const en = (x: Faceta, k: { centro: Vector3; radio: number }) => Math.abs(x.normal.dot(eje)) < 0.05 && [...x.vertices.values()].every((v) => Math.abs(ajeno(v, eje).distanceTo(k.centro) - k.radio) <= tol);
      const cabe = (x: Faceta) => en(x, c!);
      if (!cabe(f) || !cabe(g)) continue;
      const suyas = [i];
      const visto = new Set(suyas);
      for (const x of suyas) {
        for (const y of vecinas[x]!.keys()) {
          if (visto.has(y) || de[y] !== -1 || !seDobla(facetas[x]!.normal, facetas[y]!.normal)) continue;
          if (redondeada) {
            // Dos facetas de mm enteros no dan su círculo: se ajusta con todas las que lleva, a cada una que entra.
            const con = circuloPor(verticesDe([...suyas, y]), eje);
            if (!con || ![...suyas, y].every((z) => en(facetas[z]!, con))) continue;
            c = con;
          } else if (!cabe(facetas[y]!)) continue;
          visto.add(y);
          suyas.push(y);
        }
      }
      if (suyas.length < FACETAS_MIN) continue;
      const deEsta = trisDe(suyas);
      const vs = verticesDe(suyas);
      const [min, max] = alturas(vs, eje);
      const lejos = vs.map((v) => ajeno(v, eje).distanceTo(c!.centro));
      const r2 = lejos.reduce((s, x) => s + x * x, 0);
      const f0 = facetas[i]!;
      const hueco = ajeno([...f0.vertices.values()][0]!, eje).sub(c.centro).dot(f0.normal) < 0;
      // El prisma del juego tiene la misma área que su círculo (`radioEquivalente`): de su radio a las esquinas sale el del círculo.
      const doblez = Math.acos(Math.min(1, f.normal.dot(g.normal)));
      const radioM = Math.sqrt(r2 / vs.length) * Math.sqrt(Math.sin(doblez) / doblez);
      for (const x of suyas) de[x] = superficies.length;
      superficies.push({ tipo: 'cilindrica', tris: deEsta, centro: c.centro.clone().addScaledVector(eje, (min + max) / 2), eje, radioM, largoM: max - min, hueco, areaM2: centroDe(deEsta).area, ...(redondeada && lejos.some((x) => Math.abs(x - c!.radio) > 5e-5) ? { aproximada: true as const } : {}) });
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

function analizar(m: MallaPieza, p: PiezaColocada): FormaPieza {
  const { superficies, deTriangulo } = superficiesDe(m.tris, facetasDe(m.tris), p.malla ? redondosDe(p) : [], !!p.malla);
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
  const k = p.malla ? `${!!p.espejada},${!!(p.pasos ?? p.rasgos)}` : JSON.stringify([p.parametros ?? 0, p.esculpido ?? 0, !!p.espejada, p.medidas ?? 0, p.helice ?? 0, p.rueda ?? 0]);
  let f = suyas.get(k);
  if (!f) {
    if (suyas.size >= MAX_FORMAS) suyas.clear();
    suyas.set(k, (f = analizar(mallaLocal(d, p), p)));
  }
  return f;
}
