// Nodo `medir` (F22): la distancia y el ángulo entre dos cosas que se tocan (caras, ejes, bordes o esquinas). Puro.
import { Vector3 } from 'three';
import type { Vec3 } from '../contratos/comunes';
import type { Cifra } from '../contratos/stats';
import { puntoMasCercanoEnTriangulo } from '../editor/contacto-mallas';
import type { TrianguloVehiculo } from '../editor/encaje-superficie';
import { v3 } from '../vehiculo/geometria';
import type { ReferenciaPuesta } from '../relaciones/referencia';

/** Dos cosas son paralelas si se apartan menos que esto, en grados. */
export const PARALELAS_GRADOS = 0.05;

export interface Medida {
  /** Lo más corto entre las dos, en m; 0 si se tocan. Un eje cuenta como una línea sin fin. */
  minimaM: number;
  /** Los dos puntos de esa medida, en el marco del vehículo: entre ellos va la cota. */
  desde: Vec3;
  hasta: Vec3;
  /** De `desde` a `hasta` por cada eje del vehículo, en m (X a la izquierda, Y arriba, Z adelante). */
  porEje: Vec3;
  /** El ángulo entre las dos, de 0 a 90°; null si una es un punto. */
  anguloGrados: number | null;
  /** Solo si son paralelas: lo que las separa de través (entre dos caras, dos ejes, o una cara y un eje), aunque no estén una frente a la otra, en m. */
  entreParalelasM: number | null;
}

/** Un trozo de la forma: triángulos, una línea (con o sin fin) o un punto. */
type Trozo = { tipo: 'tris'; tris: readonly TrianguloVehiculo[] } | { tipo: 'linea'; a: Vector3; b: Vector3; sinFin: boolean } | { tipo: 'punto'; p: Vector3 };

function trozoDe(r: ReferenciaPuesta): Trozo {
  if (r.clase === 'cara') return { tipo: 'tris', tris: r.tris! };
  if (r.clase === 'punto') return { tipo: 'punto', p: r.punto };
  const medio = r.direccion!.clone().multiplyScalar(r.largoM! / 2);
  return { tipo: 'linea', a: r.punto.clone().sub(medio), b: r.punto.clone().add(medio), sinFin: r.clase === 'eje' };
}

interface Par {
  d: number;
  a: Vector3;
  b: Vector3;
}
const par = (a: Vector3, b: Vector3): Par => ({ d: a.distanceTo(b), a, b });
const alReves = (p: Par): Par => ({ d: p.d, a: p.b, b: p.a });
const menor = (ps: Iterable<Par>): Par => {
  let m: Par | null = null;
  for (const p of ps) if (!m || p.d < m.d - 1e-12) m = p;
  return m!;
};

type Linea = Extract<Trozo, { tipo: 'linea' }>;
const enLinea = (l: Linea, t: number) => l.a.clone().addScaledVector(l.b.clone().sub(l.a), t);
const acotar = (l: Linea, t: number) => (l.sinFin ? t : Math.min(1, Math.max(0, t)));
const masCercaEn = (l: Linea, p: Vector3) => {
  const d = l.b.clone().sub(l.a);
  return enLinea(l, acotar(l, p.clone().sub(l.a).dot(d) / d.lengthSq()));
};

/** Los puntos más cercanos entre dos líneas, cada una con o sin fin. */
function entreLineas(x: Linea, y: Linea): Par {
  const [d1, d2, r] = [x.b.clone().sub(x.a), y.b.clone().sub(y.a), x.a.clone().sub(y.a)];
  const [a, e, b] = [d1.lengthSq(), d2.lengthSq(), d1.dot(d2)];
  const den = a * e - b * b;
  if (den < 1e-10 * a * e) {
    // Paralelas: por el medio de lo que tienen enfrente, o por una punta.
    const medio = (l: Linea) => enLinea(l, 0.5);
    const [p, q] = [masCercaEn(y, medio(x)), masCercaEn(x, medio(y))];
    return menor([par(medio(x), p), par(q, medio(y)), ...(x.sinFin ? [] : [x.a, x.b].map((v) => par(v, masCercaEn(y, v)))), ...(y.sinFin ? [] : [y.a, y.b].map((v) => par(masCercaEn(x, v), v)))]);
  }
  const s = acotar(x, (b * d2.dot(r) - d1.dot(r) * e) / den);
  const p = masCercaEn(y, enLinea(x, s));
  return par(masCercaEn(x, p), p);
}

/** Dónde atraviesa una línea a un triángulo, o null. */
function cruce(l: Linea, t: TrianguloVehiculo): Vector3 | null {
  const d = l.b.clone().sub(l.a);
  const den = d.dot(t.normal);
  if (Math.abs(den) < 1e-12) return null;
  const k = t.a.clone().sub(l.a).dot(t.normal) / den;
  if (!l.sinFin && (k < 0 || k > 1)) return null;
  const p = enLinea(l, k);
  return puntoMasCercanoEnTriangulo(p, t).distanceToSquared(p) < 1e-14 ? p : null;
}
const lados = (t: TrianguloVehiculo): Linea[] => [[t.a, t.b], [t.b, t.c], [t.c, t.a]].map(([a, b]) => ({ tipo: 'linea', a: a!, b: b!, sinFin: false }));
const puntoATri = (p: Vector3, t: TrianguloVehiculo) => par(p, puntoMasCercanoEnTriangulo(p, t));

function lineaATri(l: Linea, t: TrianguloVehiculo): Par {
  const c = cruce(l, t);
  if (c) return par(c, c.clone());
  return menor([...(l.sinFin ? [] : [puntoATri(l.a, t), puntoATri(l.b, t)]), ...lados(t).map((x) => entreLineas(l, x))]);
}
function triATri(x: TrianguloVehiculo, y: TrianguloVehiculo): Par {
  return menor([...lados(x).map((l) => lineaATri(l, y)), ...lados(y).map((l) => alReves(lineaATri(l, x)))]);
}

function entre(x: Trozo, y: Trozo): Par {
  if (x.tipo === 'tris') {
    if (y.tipo === 'tris') return menor(x.tris.flatMap((a) => y.tris.map((b) => triATri(a, b))));
    return alReves(menor(x.tris.map((t) => (y.tipo === 'linea' ? lineaATri(y, t) : puntoATri(y.p, t)))));
  }
  if (y.tipo === 'tris') return alReves(entre(y, x));
  if (x.tipo === 'linea') return y.tipo === 'linea' ? entreLineas(x, y) : par(masCercaEn(x, y.p), y.p.clone());
  return y.tipo === 'linea' ? par(x.p.clone(), masCercaEn(y, x.p)) : par(x.p.clone(), y.p.clone());
}

/** Mide entre dos referencias ya puestas (`tocar` o `ponerReferencia` las dan). */
export function medir(a: ReferenciaPuesta, b: ReferenciaPuesta): Medida {
  const p = entre(trozoDe(a), trozoDe(b));
  let anguloGrados: number | null = null;
  let entreParalelasM: number | null = null;
  if (a.direccion && b.direccion) {
    // Con seno y coseno: cerca de 0° el coseno solo pierde decimales.
    const agudo = (Math.atan2(a.direccion.clone().cross(b.direccion).length(), Math.abs(a.direccion.dot(b.direccion))) * 180) / Math.PI;
    anguloGrados = (a.clase === 'cara') !== (b.clase === 'cara') ? 90 - agudo : agudo;
    if (anguloGrados < PARALELAS_GRADOS) {
      const q = b.punto.clone().sub(a.punto);
      const cara = a.clase === 'cara' ? a : b.clase === 'cara' ? b : null;
      entreParalelasM = cara ? Math.abs(q.dot(cara.direccion!)) : q.addScaledVector(a.direccion, -q.dot(a.direccion)).length();
    }
  }
  return { minimaM: p.d, desde: v3(p.a), hasta: v3(p.b), porEje: [p.b.x - p.a.x, p.b.y - p.a.y, p.b.z - p.a.z], anguloGrados, entreParalelasM };
}

const AL_MOVER = 'Sube al alejar una pieza de la otra y baja al acercarlas.';

/** Las cifras de una medida para la pantalla, la más útil primero. El ángulo sale «—» con su motivo si una de las dos es un punto. */
export function cifrasDeMedida(m: Medida): Cifra[] {
  const largo = (nombre: string, valorM: number, queLaMueve = AL_MOVER): Cifra => ({ nombre, valor: valorM * 1000, unidad: 'mm', estimada: true, queLaMueve, decimales: 1 });
  const r: Cifra[] = [];
  if (m.entreParalelasM !== null) r.push(largo('Separación', m.entreParalelasM));
  if (m.entreParalelasM === null || Math.abs(m.entreParalelasM - m.minimaM) > 5e-5) r.push(largo('Distancia más corta', m.minimaM));
  r.push({ nombre: 'Ángulo', valor: m.anguloGrados, unidad: '°', estimada: true, queLaMueve: 'Sube al inclinar una pieza respecto de la otra; 0° es paralelas.', ...(m.anguloGrados === null ? { motivo: 'un punto no mira a ningún lado' } : {}), decimales: 1 });
  const ejes = ['A lo ancho', 'A lo alto', 'A lo largo'];
  m.porEje.forEach((x, i) => r.push(largo(ejes[i]!, Math.abs(x), 'Es la parte de la distancia más corta que va en esa dirección del vehículo.')));
  return r;
}
