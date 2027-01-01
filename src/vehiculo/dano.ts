// Nodo `modelo-vehiculo` (F13, D-121, BL-T13-REPARAR): el daño de una prueba escrito en el grafo y «Reparar», que lo quita. Puro: devuelve un grafo nuevo y no
// cambia el de entrada. Lo aplica `ModeloVehiculo` (`aplicarDanoDePrueba`, `reparar`) como un paso del historial que se deshace; la prueba nunca escribe el grafo.
import type { Uid, Vec3 } from '../contratos/comunes';
import type { DanoDePrueba } from '../contratos/dano';
import type { Giro } from '../contratos/transmision';
import type { GrafoVehiculo, Union } from '../contratos/vehiculo';
import { PUNTO_LIBRE, danoPiezaBienFormado } from '../contratos/vehiculo';
import { rotoLimpio } from '../motor-propio/limpiar';
import { puntosEnVehiculo, type BuscarDef } from './geometria';

/** Lo que hay de daño en un grafo: piezas abolladas y uniones rotas, por uid. Entre las rotas van también los giros de la transmisión (F19, D-180): sus uids nunca repiten el de una unión. */
export interface DanoEnGrafo {
  abolladas: Uid[];
  rotas: Uid[];
  /** F24 (D-207): las piezas con su motor propio roto. Ausente si no hay. */
  motores?: Uid[];
}

/** El daño que trae un grafo (de una prueba anterior o de un plano guardado con daño). Puro. */
export function danoEnGrafo(g: Pick<GrafoVehiculo, 'piezas' | 'uniones' | 'giros'>): DanoEnGrafo {
  const motores = g.piezas.filter((p) => p.motorPropioRoto !== undefined).map((p) => p.uid);
  return {
    abolladas: g.piezas.filter((p) => p.dano !== undefined).map((p) => p.uid),
    rotas: [...g.uniones, ...(g.giros ?? [])].filter((u) => u.rota === true).map((u) => u.uid),
    ...(motores.length ? { motores } : {}),
  };
}

/** ¿Tiene el grafo algún daño? Puro. */
export function grafoConDano(g: Pick<GrafoVehiculo, 'piezas' | 'uniones' | 'giros'>): boolean {
  return g.piezas.some((p) => p.dano !== undefined || p.motorPropioRoto !== undefined) || g.uniones.some((u) => u.rota === true) || (g.giros ?? []).some((x) => x.rota === true);
}

/**
 * Escribe el daño de una prueba en una copia del grafo (D-121): `dano` en cada pieza abollada (si ya traía una abolladura, queda la mayor, con su punto) y
 * `rota: true` en cada unión cortada y en cada giro partido (F19); `motorPropioRoto`, con su causa, en la pieza de cada motor roto que no lo estaba (F24). Lo que nombra un uid que el grafo no tiene, o una abolladura mal armada, se ignora. Devuelve el mismo grafo si no cambia nada.
 */
export function aplicarDano(g: GrafoVehiculo, dano: DanoDePrueba): GrafoVehiculo {
  const abolladas = new Map(dano.abolladuras.filter((a) => danoPiezaBienFormado(a)).map((a) => [a.pieza, a]));
  const rotas = new Set(dano.unionesRotas);
  let cambia = false;
  const motores = new Map((dano.motoresRotos ?? []).map((m) => [m.pieza, rotoLimpio(m)]));
  const piezas = g.piezas.map((p) => {
    const a = abolladas.get(p.uid);
    const abolla = a && !(p.dano && p.dano.abolladura >= a.abolladura);
    const roto = p.motorPropio && !p.motorPropioRoto ? motores.get(p.uid) : null;
    if (!abolla && !roto) return p;
    cambia = true;
    return { ...p, ...(abolla ? { dano: { abolladura: a.abolladura, punto: [...a.punto] as Vec3 } } : {}), ...(roto ? { motorPropioRoto: roto } : {}) };
  });
  const romper = <T extends { uid: Uid; rota?: true }>(x: T): T => {
    if (!rotas.has(x.uid) || x.rota === true) return x;
    cambia = true;
    return { ...x, rota: true as const };
  };
  const uniones = g.uniones.map(romper);
  const giros = g.giros?.map(romper);
  return cambia ? { ...g, piezas, uniones, ...(giros ? { giros } : {}) } : g;
}

/** Las uniones y los giros rotos que tocan alguna de estas piezas. Puro. */
export function rotasDePiezas(g: Pick<GrafoVehiculo, 'uniones' | 'giros'>, piezas: readonly Uid[]): Uid[] {
  const s = new Set(piezas);
  return [...g.uniones, ...(g.giros ?? [])].filter((u) => u.rota === true && (s.has(u.a.pieza) || s.has(u.b.pieza))).map((u) => u.uid);
}

/** Lo que «Reparar» quitó: cuántas uniones (y giros de la transmisión) volvieron a unir y cuántas piezas dejaron de estar abolladas. */
export interface Reparacion {
  grafo: GrafoVehiculo;
  uniones: number;
  piezas: number;
  /** F24 (D-207): cuántos motores propios dejaron de estar rotos. Ausente si ninguno. */
  motores?: number;
}

/**
 * «Reparar» (D-121): quita la abolladura y la rotura del motor de las piezas nombradas, y el `rota` de toda unión y todo giro que toca alguna de ellas. `piezas` null = todo el vehículo.
 * Sin nada que reparar devuelve el mismo grafo y ceros. Puro.
 */
export function reparar(g: GrafoVehiculo, piezas: readonly Uid[] | null): Reparacion {
  const s = piezas ? new Set(piezas) : null;
  const toca = (uid: Uid) => s === null || s.has(uid);
  let nPiezas = 0;
  let nUniones = 0;
  let nMotores = 0;
  const ps = g.piezas.map((p) => {
    if ((p.dano === undefined && p.motorPropioRoto === undefined) || !toca(p.uid)) return p;
    if (p.dano !== undefined) nPiezas++;
    if (p.motorPropioRoto !== undefined) nMotores++;
    const { dano: _quitado, motorPropioRoto: _andando, ...resto } = p;
    void _quitado;
    void _andando;
    return resto;
  });
  const arreglar = <T extends Union | Giro>(u: T): T => {
    if (u.rota !== true || !(toca(u.a.pieza) || toca(u.b.pieza))) return u;
    nUniones++;
    const { rota: _quitada, ...resto } = u;
    void _quitada;
    return resto as T;
  };
  const us = g.uniones.map(arreglar);
  const giros = g.giros?.map(arreglar);
  if (nPiezas === 0 && nUniones === 0 && nMotores === 0) return { grafo: g, uniones: 0, piezas: 0 };
  return { grafo: { ...g, piezas: ps, uniones: us, ...(giros ? { giros } : {}) }, uniones: nUniones, piezas: nPiezas, ...(nMotores ? { motores: nMotores } : {}) };
}

/** El nombre del paso en el historial: «Reparar todo», «Reparar» (una pieza) o «Reparar lo elegido». Puro. */
export function nombrePasoReparar(piezas: readonly Uid[] | null): string {
  if (piezas === null) return 'Reparar todo';
  return piezas.length === 1 ? 'Reparar' : 'Reparar lo elegido';
}

/** Lo que dice la placa después de reparar (`Dano.md` DA5): «Reparado: 1 unión y 2 piezas». Puro. */
export function textoReparado(r: Pick<Reparacion, 'uniones' | 'piezas' | 'motores'>): string {
  const partes: string[] = [];
  if (r.uniones > 0) partes.push(r.uniones === 1 ? '1 unión' : `${r.uniones} uniones`);
  if (r.piezas > 0) partes.push(r.piezas === 1 ? '1 pieza' : `${r.piezas} piezas`);
  if (r.motores) partes.push(r.motores === 1 ? '1 motor' : `${r.motores} motores`);
  const ultima = partes.pop();
  return ultima ? `Reparado: ${partes.length ? `${partes.join(', ')} y ` : ''}${ultima}` : 'Nada que reparar';
}

/**
 * Dónde se dibuja una unión rota (el disco ✕ de `Dano.md`), en m en el marco del vehículo: su `ancla` si la tiene (punto libre o «Unir»), si no el punto `a` de
 * su pieza; si ese punto no se encuentra, el medio de las dos piezas. null si falta una pieza. Puro.
 */
export function puntoDeUnion(g: Pick<GrafoVehiculo, 'piezas'>, def: BuscarDef, u: Union): Vec3 | null {
  if (u.ancla) return [...u.ancla] as Vec3;
  const pa = g.piezas.find((p) => p.uid === u.a.pieza);
  const pb = g.piezas.find((p) => p.uid === u.b.pieza);
  if (!pa || !pb) return null;
  const da = def(pa.tipo);
  if (da && u.a.punto !== PUNTO_LIBRE) {
    const pt = puntosEnVehiculo(da, pa).find((x) => x.id === u.a.punto);
    if (pt) return [pt.posicion.x, pt.posicion.y, pt.posicion.z];
  }
  return [(pa.posicion[0] + pb.posicion[0]) / 2, (pa.posicion[1] + pb.posicion[1]) / 2, (pa.posicion[2] + pb.posicion[2]) / 2];
}
