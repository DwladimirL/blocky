// Nodo `mesa-detalle` (F17, D-148): los conjuntos del vehículo (`GrafoVehiculo.conjuntos`). Quién es de cuál, cómo se llaman, cuánto llevan y a qué están unidos, y que
// una copia sea siempre otro conjunto. Puro: lo usan el modelo (en cada cambio), la selección y la mesa.
import { Quaternion, Vector3 } from 'three';
import type { Uid, Vec3 } from '../../contratos/comunes';
import type { ConjuntoPiezas, GrafoVehiculo, PiezaColocada } from '../../contratos/vehiculo';
import { NOMBRE_CONJUNTO_POR_DEFECTO, nombreConjuntoBienFormado } from '../../contratos/vehiculo';
import { cuaternionDe, gradosDe, normalizarGrados } from '../../vehiculo/geometria';

/** El conjunto abierto en la mesa: el que reciben las piezas nuevas. `nombre`: el que toma si todavía no está en el vehículo. */
export interface ConjuntoAbierto {
  id: string;
  nombre: string;
}

const r4 = (x: number) => Math.round(x * 1e4) / 1e4 || 0;
/** Giro en grados con la misma finura que `girarGrupo`. */
export const gradosFinos = (q: Quaternion): Vec3 => gradosDe(q, 0.001).map((x) => normalizarGrados(Math.round(x * 1000) / 1000)) as Vec3;

/** Una transformación rígida: gira con `q` y después corre `t`. */
export interface Rigida {
  q: Quaternion;
  t: Vector3;
}
export const llevarPunto = (m: Rigida, p: Vec3): Vec3 => new Vector3(...p).applyQuaternion(m.q).add(m.t).toArray().map(r4) as Vec3;
export const llevarGiro = (m: Rigida, grados: Vec3): Vec3 => gradosFinos(m.q.clone().multiply(cuaternionDe(grados)));

/** Lo que lleva a la pieza `a` a donde está `b`. */
export function rigidaEntre(a: Pick<PiezaColocada, 'posicion' | 'rotacion'>, b: Pick<PiezaColocada, 'posicion' | 'rotacion'>): Rigida {
  const q = cuaternionDe(b.rotacion).multiply(cuaternionDe(a.rotacion).invert()).normalize();
  return { q, t: new Vector3(...b.posicion).sub(new Vector3(...a.posicion).applyQuaternion(q)) };
}

const conMarco = (c: ConjuntoPiezas, m: Rigida): ConjuntoPiezas => ({ ...c, posicion: llevarPunto(m, c.posicion), rotacion: llevarGiro(m, c.rotacion) });

/** Un id de conjunto que no usa nadie: ni la lista ni una pieza. */
export function nuevoIdConjunto(g: Pick<GrafoVehiculo, 'piezas' | 'conjuntos'>): string {
  const usados = new Set<string | undefined>([...(g.conjuntos ?? []).map((c) => c.id), ...g.piezas.map((p) => p.conjunto)]);
  let n = 1;
  while (usados.has(`conjunto-${n}`)) n++;
  return `conjunto-${n}`;
}

/** «Conjunto 1», «Conjunto 2»…: el primero que no está en uso. */
export function nombreNuevoConjunto(g: Pick<GrafoVehiculo, 'conjuntos'>): string {
  return nombreLibre(g, NOMBRE_CONJUNTO_POR_DEFECTO, 1);
}

/** `base` con el primer número que no choca con otro nombre, cortado para caber en el largo del contrato. */
function nombreLibre(g: Pick<GrafoVehiculo, 'conjuntos'>, base: string, desde: number): string {
  const usados = new Set((g.conjuntos ?? []).map((c) => c.nombre));
  const raiz = base.replace(/ \d+$/, '');
  for (let n = desde; ; n++) {
    const fin = ` ${n}`;
    let r = raiz;
    while (!nombreConjuntoBienFormado(r + fin) && r.length > 1) r = r.slice(0, -1).trimEnd();
    if (!usados.has(r + fin)) return r + fin;
  }
}

/** Si esas piezas son todas las de un conjunto y ninguna más, su id; si no, null. */
export function conjuntoExacto(grafo: Pick<GrafoVehiculo, 'piezas' | 'conjuntos'>, uids: readonly Uid[]): string | null {
  if (!grafo.conjuntos?.length || !uids.length) return null;
  const id = grafo.piezas.find((p) => p.uid === uids[0])?.conjunto;
  if (id === undefined) return null;
  const suyas = grafo.piezas.filter((p) => p.conjunto === id);
  const estan = new Set(uids);
  return suyas.length === estan.size && suyas.every((p) => estan.has(p.uid)) ? id : null;
}

/** Esas piezas y, de cada conjunto que tocan, todas las suyas: desde afuera un conjunto va entero. La misma lista si no hay nada que sumar. */
export function conConjuntosEnteros(grafo: Pick<GrafoVehiculo, 'piezas' | 'conjuntos'>, uids: readonly Uid[]): Uid[] {
  if (!grafo.conjuntos?.length) return [...uids];
  const hay = new Set(uids);
  const ids = new Set(grafo.piezas.filter((p) => p.conjunto !== undefined && hay.has(p.uid)).map((p) => p.conjunto));
  return [...uids, ...grafo.piezas.filter((p) => p.conjunto !== undefined && ids.has(p.conjunto) && !hay.has(p.uid)).map((p) => p.uid)];
}

/** Las piezas de afuera con las que el conjunto tiene una unión, sin repetir y en el orden del vehículo. */
export function unidoA(grafo: Pick<GrafoVehiculo, 'piezas' | 'uniones'>, id: string): Uid[] {
  const suyas = new Set(grafo.piezas.filter((p) => p.conjunto === id).map((p) => p.uid));
  const otras = new Set(grafo.uniones.filter((u) => suyas.has(u.a.pieza) !== suyas.has(u.b.pieza)).map((u) => (suyas.has(u.a.pieza) ? u.b.pieza : u.a.pieza)));
  return grafo.piezas.filter((p) => otras.has(p.uid)).map((p) => p.uid);
}

/** Aparta a las gemelas de un espejo: cada lado es un conjunto. */
function lados(piezas: readonly PiezaColocada[]): PiezaColocada[][] {
  const uno = new Set<Uid>();
  const a: PiezaColocada[] = [];
  const b: PiezaColocada[] = [];
  for (const p of piezas) {
    if (p.gemela !== undefined && uno.has(p.gemela)) b.push(p);
    else {
      a.push(p);
      uno.add(p.uid);
    }
  }
  return b.length ? [a, b] : [a];
}

/**
 * Deja los conjuntos de `g` bien puestos después de un cambio: lo nuevo es del conjunto abierto en la mesa; afuera, una copia es otro conjunto; el marco sigue a sus piezas; y un
 * conjunto sin piezas se va. Cambia `g`. Sin conjuntos no hace nada.
 */
export function ordenarConjuntos(antes: GrafoVehiculo, g: GrafoVehiculo, abierto: ConjuntoAbierto | null): void {
  if (!abierto && !g.conjuntos && !g.piezas.some((p) => p.conjunto !== undefined)) return;
  const eran = new Map(antes.piezas.map((p) => [p.uid, p]));
  const lista = [...(g.conjuntos ?? [])];
  const previos = new Set((antes.conjuntos ?? []).map((c) => c.id));
  const nuevas = g.piezas.filter((p) => !eran.has(p.uid));
  if (abierto) {
    for (const p of nuevas) p.conjunto = abierto.id;
    const primera = g.piezas.find((p) => p.conjunto === abierto.id);
    if (primera && !lista.some((c) => c.id === abierto.id)) lista.push({ id: abierto.id, nombre: abierto.nombre, posicion: [...primera.posicion], rotacion: [0, 0, 0] });
  } else {
    // Copiar, duplicar, reflejar o pegar deja en las piezas el id del original: la copia pasa a ser otro conjunto.
    for (const id of new Set(nuevas.map((p) => p.conjunto))) {
      if (id === undefined) continue;
      const original = lista.find((c) => c.id === id);
      const partes = lados(nuevas.filter((p) => p.conjunto === id));
      if (original && !previos.has(id)) partes.shift();
      const modelo = antes.piezas.filter((p) => p.conjunto === id);
      for (const parte of partes) {
        const c: ConjuntoPiezas = { id: nuevoIdConjunto({ piezas: g.piezas, conjuntos: lista }), nombre: original ? nombreLibre({ conjuntos: lista }, original.nombre, 2) : nombreNuevoConjunto({ conjuntos: lista }), posicion: [...parte[0]!.posicion], rotacion: [0, 0, 0] };
        for (const p of parte) p.conjunto = c.id;
        const igual = original && modelo.length === parte.length && !parte[0]!.espejada === !modelo[0]!.espejada;
        lista.push(igual ? { ...conMarco(original, rigidaEntre(modelo[0]!, parte[0]!)), id: c.id, nombre: c.nombre } : c);
      }
    }
  }
  const conPiezas = new Set(g.piezas.map((p) => p.conjunto));
  const quedan = lista.filter((c) => conPiezas.has(c.id)).map((c) => (previos.has(c.id) ? conSuMarco(antes, g, eran, c) : c));
  if (quedan.length) g.conjuntos = quedan;
  else delete g.conjuntos;
  const ids = new Set(quedan.map((c) => c.id));
  for (const p of g.piezas) if (p.conjunto !== undefined && !ids.has(p.conjunto)) delete p.conjunto;
}

/** El conjunto con su marco donde quedó: si todas sus piezas se movieron juntas, él también. */
function conSuMarco(antes: GrafoVehiculo, g: GrafoVehiculo, eran: ReadonlyMap<Uid, PiezaColocada>, c: ConjuntoPiezas): ConjuntoPiezas {
  const suyas = g.piezas.filter((p) => p.conjunto === c.id);
  const [p] = suyas;
  const p0 = p && eran.get(p.uid);
  if (!p0 || (igual3(p0.posicion, p.posicion) && igual3(p0.rotacion, p.rotacion))) return c;
  if (antes.piezas.filter((x) => x.conjunto === c.id).length !== suyas.length) return c;
  const m = rigidaEntre(p0, p);
  const juntas = suyas.every((x) => {
    const x0 = eran.get(x.uid);
    return !!x0 && new Vector3(...x0.posicion).applyQuaternion(m.q).add(m.t).distanceTo(new Vector3(...x.posicion)) < 1e-3;
  });
  return juntas ? conMarco(c, m) : c;
}
const igual3 = (a: Vec3, b: Vec3) => a.every((x, i) => x === b[i]);
