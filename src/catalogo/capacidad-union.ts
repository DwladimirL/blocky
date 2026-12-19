// Nodo `dano-choques` (F13, D-116): lo que aguanta cada unión en un golpe, en N. Pura: sin DOM, sin escena y sin física.
// Capacidad = sección común de las dos piezas (m²) × resistencia del material más débil de las dos (Pa) × factor de la unión (qué parte de esa sección trabaja).
// La sección común sale del área en que se tocan cara con cara (`areaComunM2`, la prueba de BL-VR-6 sumada); si no se tocan así (una rueda en su eje, una unión en un punto),
// de la sección menor de las dos piezas (`seccionDePieza`). La tabla de materiales es de `materiales.ts` (D-31): aquí solo se lee.
import type { IdMaterial, TipoUnion } from '../contratos/catalogo';
import type { Uid } from '../contratos/comunes';
import type { CapacidadUnion } from '../contratos/dano';
import type { GrafoVehiculo, PiezaColocada, Union } from '../contratos/vehiculo';
import { Vector3 } from 'three';
import type { MallaPieza } from '../editor/encaje-superficie';
import { CONTACTO_LIBRE_M, mallaDePieza } from '../editor/encaje-superficie';
import type { BuscarDef } from '../vehiculo/geometria';
import { escalaDe } from '../vehiculo/geometria';
import { material, seccionDePieza } from './materiales';

/**
 * Qué parte de la sección común trabaja de verdad en cada tipo de unión (sin medir en pantalla; se afina en BL-F13-VIVO).
 * - `fija` 0,012: una unión fija es un cordón o una fila de pernos en el borde de la cara común, no la sección maciza. Un cordón de 1,5 mm de garganta
 *   alrededor de una cara de 0,5 m trabaja 4 × 0,5 m × 0,0015 m / 0,25 m² = 1,2 % de la cara. Con la física de Rapier a 60 Hz (medido en Node, 10 bloques de
 *   25 kg contra una pared), un carro de madera de 250 kg suelta la pieza del frente a 15 m/s (172 kN contra 120 kN) y solo la abolla a 8 m/s; uno de aluminio aguanta.
 * - `bisagra`, `corredera`, `rotula` 0,006: la mitad de una fija; el golpe pasa por un pasador o una guía, que trabaja en una sola línea y no en todo el borde.
 * - Acoples (`engranaje`, `correa`, `leva`): no sostienen una pieza contra otra (D-58: las une el soporte de cada una), así que no se cortan por golpes.
 */
export const FACTOR_UNION: Readonly<Record<TipoUnion, number | null>> = {
  fija: 0.012,
  bisagra: 0.006,
  corredera: 0.006,
  rotula: 0.006,
  engranaje: null,
  correa: null,
  leva: null,
};

/** De dónde salió la sección común: del área en que las dos caras se tocan, o (si no se tocan cara con cara) de la sección menor de las dos piezas. */
export type OrigenSeccion = 'caras-en-contacto' | 'seccion-menor';

/** `CapacidadUnion` del contrato y de qué sale: el factor de la unión y el origen de la sección. Aditivo: quien lee `CapacidadUnion` no cambia. */
export interface CapacidadUnionDetalle extends CapacidadUnion {
  factorUnion: number | null;
  origenSeccion: OrigenSeccion | null;
}

/** Más triángulos que esto entre las dos mallas y no se busca el área de contacto (es O(n·m)): se usa la sección menor. */
const TOPE_PARES_TRIANGULOS = 200_000;

/** El material con que cuenta una pieza: el elegido o el de su catálogo; undefined si no tiene ninguno conocido. */
export function materialDePieza(p: Pick<PiezaColocada, 'material'>, def: { material?: IdMaterial } | undefined): IdMaterial | undefined {
  const id = p.material ?? def?.material;
  return id && material(id) ? id : undefined;
}

function areaSeccion(p: PiezaColocada, buscar: BuscarDef): number {
  const d = buscar(p.tipo);
  if (!d) return 0;
  const s = seccionDePieza(d, escalaDe(p));
  return s.forma === 'redonda' ? (Math.PI * s.diametroM ** 2) / 4 : s.anchoM * s.altoM;
}

/** Recorta el polígono convexo `poli` (2D) con el semiplano a la izquierda de la arista p→q (Sutherland–Hodgman). */
function recortar(poli: [number, number][], p: [number, number], q: [number, number]): [number, number][] {
  const lado = (x: [number, number]) => (q[0] - p[0]) * (x[1] - p[1]) - (q[1] - p[1]) * (x[0] - p[0]);
  const r: [number, number][] = [];
  for (let i = 0; i < poli.length; i++) {
    const a = poli[i]!;
    const b = poli[(i + 1) % poli.length]!;
    const la = lado(a);
    const lb = lado(b);
    if (la >= 0) r.push(a);
    if ((la >= 0) !== (lb >= 0)) {
      const t = la / (la - lb);
      r.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  }
  return r;
}

const area2 = (pl: [number, number][]): number => pl.reduce((s, p, i) => { const q = pl[(i + 1) % pl.length]!; return s + p[0] * q[1] - q[0] * p[1]; }, 0);

/**
 * El área total en que dos mallas se tocan cara con cara, en m²: la suma de lo que se cubren sus triángulos de frente (normales opuestas, ±25°) a
 * `CONTACTO_LIBRE_M` o menos. Es la misma prueba que `contactoEntreMallas` (BL-VR-6), pero suma todos los pares en vez de quedarse con el más grande:
 * dos caras de 0,5 m apoyadas dan 0,25 m² aunque cada una esté partida en dos triángulos con la diagonal cruzada. Pura.
 */
export function areaComunM2(a: MallaPieza, b: MallaPieza, tol = CONTACTO_LIBRE_M): number {
  let total = 0;
  const ref = new Vector3();
  for (const ta of a.tris) {
    const u = new Vector3().subVectors(ta.b, ta.a).normalize();
    const v = new Vector3().crossVectors(ta.normal, u);
    const a2 = (x: Vector3): [number, number] => {
      ref.subVectors(x, ta.a);
      return [ref.dot(u), ref.dot(v)];
    };
    const triA = [a2(ta.a), a2(ta.b), a2(ta.c)];
    if (area2(triA) < 0) triA.reverse();
    for (const tb of b.tris) {
      if (ta.normal.dot(tb.normal) > -0.9) continue;
      const ds = [tb.a, tb.b, tb.c].map((x) => new Vector3().subVectors(x, ta.a).dot(ta.normal));
      if (Math.min(...ds) > tol + 1e-9 || Math.max(...ds) < -tol - 1e-9) continue;
      let poli: [number, number][] = [a2(tb.a), a2(tb.b), a2(tb.c)];
      if (area2(poli) < 0) poli.reverse();
      for (let i = 0; i < 3 && poli.length; i++) poli = recortar(poli, triA[i]!, triA[(i + 1) % 3]!);
      if (poli.length < 3) continue;
      total += Math.abs(area2(poli)) / 2;
    }
  }
  return total;
}

/** La sección común de dos piezas, en m², y de dónde salió. 0 si alguna no tiene definición. Pura. */
export function seccionComun(a: PiezaColocada, b: PiezaColocada, buscar: BuscarDef): { areaM2: number; origen: OrigenSeccion } {
  const da = buscar(a.tipo);
  const db = buscar(b.tipo);
  if (!da || !db) return { areaM2: 0, origen: 'seccion-menor' };
  const ma = mallaDePieza(da, a);
  const mb = mallaDePieza(db, b);
  if (ma.tris.length * mb.tris.length <= TOPE_PARES_TRIANGULOS) {
    const area = areaComunM2(ma, mb);
    if (area > 0) return { areaM2: area, origen: 'caras-en-contacto' };
  }
  return { areaM2: Math.min(areaSeccion(a, buscar), areaSeccion(b, buscar)), origen: 'seccion-menor' };
}

const nombreDe = (p: PiezaColocada, buscar: BuscarDef): string => buscar(p.tipo)?.nombre ?? p.tipo;

/**
 * Cuánto aguanta una unión en un golpe, en N, y de qué sale (D-116). Sin cifra (`capacidadN` null, con `motivo`) si falta una pieza, si alguna no tiene material,
 * si es un acople o si no comparten sección: esa unión no se corta por golpes. Pura: no cambia el grafo.
 */
export function capacidadDeUnion(u: Union, grafo: Pick<GrafoVehiculo, 'piezas'>, buscar: BuscarDef): CapacidadUnionDetalle {
  const sinCifra = (motivo: string, extra: Partial<CapacidadUnionDetalle> = {}): CapacidadUnionDetalle => ({
    union: u.uid,
    capacidadN: null,
    seccionComunM2: null,
    materialMasDebil: null,
    factorUnion: FACTOR_UNION[u.tipo] ?? null,
    origenSeccion: null,
    motivo,
    ...extra,
  });
  const factor = FACTOR_UNION[u.tipo] ?? null;
  if (factor === null) return sinCifra('un acople no sostiene una pieza contra otra: no se corta por golpes');
  const a = grafo.piezas.find((p) => p.uid === u.a.pieza);
  const b = grafo.piezas.find((p) => p.uid === u.b.pieza);
  if (!a || !b) return sinCifra('falta una de las dos piezas de la unión');
  const ma = materialDePieza(a, buscar(a.tipo));
  const mb = materialDePieza(b, buscar(b.tipo));
  if (!ma || !mb) return sinCifra(`${nombreDe(!ma ? a : b, buscar)} no tiene material: no se sabe cuánto aguanta`);
  const ra = material(ma)!.resistenciaMPa;
  const rb = material(mb)!.resistenciaMPa;
  const debil = rb < ra ? mb : ma;
  const sigmaPa = Math.min(ra, rb) * 1e6;
  const s = seccionComun(a, b, buscar);
  if (!(s.areaM2 > 0)) return sinCifra('las dos piezas no comparten sección', { materialMasDebil: debil, origenSeccion: s.origen });
  return {
    union: u.uid,
    capacidadN: s.areaM2 * sigmaPa * factor,
    seccionComunM2: s.areaM2,
    materialMasDebil: debil,
    factorUnion: factor,
    origenSeccion: s.origen,
  };
}

/** La capacidad de cada unión del vehículo, por uid. Pura. */
export function capacidadesDeUniones(grafo: Pick<GrafoVehiculo, 'piezas' | 'uniones'>, buscar: BuscarDef): Map<Uid, CapacidadUnionDetalle> {
  return new Map(grafo.uniones.map((u) => [u.uid, capacidadDeUnion(u, grafo, buscar)]));
}
