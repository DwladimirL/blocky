// Nodo `medir` (F22): la distancia y el ángulo entre dos cosas que se tocan (caras, ejes, bordes o esquinas). Puro.
import { Box3, Vector3 } from 'three';
import type { Vec3 } from '../contratos/comunes';
import type { Cifra } from '../contratos/stats';
import { puntoMasCercanoEnTriangulo } from '../editor/contacto-mallas';
import type { TrianguloVehiculo } from '../editor/encaje-superficie';
import { v3 } from '../vehiculo/geometria';
import type { ClaseReferencia } from '../contratos/relaciones';
import type { ReferenciaPuesta } from '../relaciones/referencia';

/** Dos cosas son paralelas si se apartan menos que esto, en grados. */
export const PARALELAS_GRADOS = 0.05;

/** `ejes`, `caras`, `eje-cara`: son paralelas y se mide lo que las separa de través (un borde recto cuenta como un eje). `recta`: en línea recta, de un toque al otro. */
export type ComoSeMide = 'ejes' | 'caras' | 'eje-cara' | 'recta';

export interface Medida {
  como: ComoSeMide;
  /** De qué a qué se midió. */
  entre: [ClaseReferencia, ClaseReferencia];
  /** Una de las dos es redonda y su eje es aproximado (`ReferenciaPuesta`). */
  aproximada?: true;
  distanciaM: number;
  /** Los dos puntos entre los que va la raya, en el marco del vehículo. */
  desde: Vec3;
  hasta: Vec3;
  /** De `desde` a `hasta` por cada eje del vehículo, en m: ancho (X, a la izquierda), alto (Y, arriba) y fondo (Z, adelante). */
  porEje: Vec3;
  /** El ángulo entre las dos, de 0 a 90°; null si una es un punto. */
  anguloGrados: number | null;
  /** Lo más corto entre las dos; 0 si se tocan. Un eje cuenta como una línea sin fin. */
  masCorta: { distanciaM: number; desde: Vec3; hasta: Vec3 };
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

/** Lo más corto entre dos grupos de triángulos si es menos que `tope`, o null. Mira primero los que tienen sus cajas más cerca y para cuando ninguna puede mejorar. */
export function entreTriangulos(xs: readonly TrianguloVehiculo[], ys: readonly TrianguloVehiculo[], tope: number): { distanciaM: number; desde: Vector3; hasta: Vector3 } | null {
  const caja = (t: TrianguloVehiculo) => new Box3().setFromPoints([t.a, t.b, t.c]);
  const [cx, cy] = [xs.map(caja), ys.map(caja)];
  const pares: [number, number, number][] = [];
  cx.forEach((a, i) =>
    cy.forEach((b, k) => {
      const hueco = (p: 'x' | 'y' | 'z') => Math.max(0, a.min[p] - b.max[p], b.min[p] - a.max[p]);
      const d = Math.hypot(hueco('x'), hueco('y'), hueco('z'));
      if (d < tope) pares.push([d, i, k]);
    }),
  );
  pares.sort((p, q) => p[0] - q[0]);
  let mejor: Par | null = null;
  for (const [d, i, k] of pares) {
    if (d >= (mejor?.d ?? tope)) break;
    const p = triATri(xs[i]!, ys[k]!);
    if (p.d < (mejor?.d ?? tope)) mejor = p;
  }
  return mejor && { distanciaM: mejor.d, desde: mejor.a, hasta: mejor.b };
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
  const corta = entre(trozoDe(a), trozoDe(b));
  let anguloGrados: number | null = null;
  let como: ComoSeMide = 'recta';
  const [ca, cb] = [a.clase === 'cara', b.clase === 'cara'];
  if (a.direccion && b.direccion) {
    // Con seno y coseno: cerca de 0° el coseno solo pierde decimales.
    const agudo = (Math.atan2(a.direccion.clone().cross(b.direccion).length(), Math.abs(a.direccion.dot(b.direccion))) * 180) / Math.PI;
    anguloGrados = ca !== cb ? 90 - agudo : agudo;
    if (anguloGrados < PARALELAS_GRADOS) como = ca && cb ? 'caras' : ca || cb ? 'eje-cara' : 'ejes';
  }
  let desde = (a.toque ?? a.punto).clone();
  let hasta = (b.toque ?? b.punto).clone();
  // De través: del toque en una, derecho hasta el plano o la línea de la otra.
  if (como === 'ejes') {
    desde = sobreLinea(a, desde);
    hasta = sobreLinea(b, desde);
  } else if (como !== 'recta' && cb) {
    if (!ca) desde = sobreLinea(a, desde);
    hasta = sobrePlano(b, desde);
  } else if (como !== 'recta') {
    hasta = sobreLinea(b, hasta);
    desde = sobrePlano(a, hasta);
  }
  return {
    como,
    entre: [a.clase, b.clase],
    ...(a.aproximada || b.aproximada ? { aproximada: true as const } : {}),
    distanciaM: desde.distanceTo(hasta),
    desde: v3(desde),
    hasta: v3(hasta),
    porEje: v3(hasta.clone().sub(desde)),
    anguloGrados,
    masCorta: { distanciaM: corta.d, desde: v3(corta.a), hasta: v3(corta.b) },
  };
}
const sobreLinea = (r: ReferenciaPuesta, p: Vector3) => r.punto.clone().addScaledVector(r.direccion!, p.clone().sub(r.punto).dot(r.direccion!));
const sobrePlano = (r: ReferenciaPuesta, p: Vector3) => p.clone().addScaledVector(r.direccion!, -p.clone().sub(r.punto).dot(r.direccion!));

const enMm = (nombre: string, valorM: number, queLaMueve: string): Cifra => ({ nombre, valor: valorM * 1000, unidad: 'mm', estimada: true, queLaMueve, decimales: 1 });

/** Las cifras de una medida para la pantalla: la distancia, el ángulo, y su ancho, alto y fondo. El ángulo sale «—» con su motivo si una de las dos es un punto. */
export function cifrasDeMedida(m: Medida): Cifra[] {
  const bordes = m.entre.filter((x) => x === 'arista').length;
  const nombre = { ejes: ['De eje a eje', 'Del borde al eje', 'De borde a borde'][bordes]!, caras: 'De cara a cara', 'eje-cara': bordes ? 'Del borde a la cara' : 'Del eje a la cara', recta: 'En línea recta, entre los dos toques' }[m.como];
  const r = [enMm(nombre, m.distanciaM, 'Sube al alejar una pieza de la otra y baja al acercarlas.')];
  r.push({ nombre: 'Ángulo', valor: m.anguloGrados, unidad: '°', estimada: true, queLaMueve: 'Sube al inclinar una pieza respecto de la otra; 0° es paralelas.', ...(m.anguloGrados === null ? { motivo: 'un punto no mira a ningún lado' } : {}), decimales: 1 });
  ['Ancho', 'Alto', 'Fondo'].forEach((x, i) => r.push(enMm(x, Math.abs(m.porEje[i]!), 'Es la parte de la distancia que va en esa dirección del vehículo.')));
  return r;
}

/** Las cifras de una sola cosa tocada: el diámetro y el largo de algo redondo, el largo de un borde, el área de una cara. Vacío en una esquina. */
export function cifrasDeReferencia(r: ReferenciaPuesta): Cifra[] {
  const largo = r.largoM === undefined ? [] : [enMm('Largo', r.largoM, 'Sube al estirar la pieza y baja al encogerla.')];
  if (r.clase === 'eje') return [enMm('Diámetro', r.radioM! * 2, r.hueco ? 'Sube con un agujero más ancho.' : 'Sube con una pieza más gruesa.'), ...largo];
  if (r.clase === 'cara') return [{ nombre: 'Área', valor: r.areaM2! * 1e4, unidad: 'cm²', estimada: true, queLaMueve: 'Sube al estirar la pieza y baja al hacerle huecos en esa cara.', decimales: 1 }];
  return largo;
}
