// Nodo `operaciones-cad` (D-198, F23 · BL-T23-OPERAR): repetir piezas enteras en círculo o en fila. Las copias son piezas normales: cada una se cambia después por su
// cuenta. Van con sus uniones de adentro, su soldadura, sus controles y sus giros, y se unen a lo que toquen como un grupo movido. La que chocaría no se pone y se dice.
// Todo sale en un grafo nuevo, para aplicarlo como un solo paso de Deshacer. Puro.
import { Vector3 } from 'three';
import { copiarGiros } from '../catalogo/transmision-armada/giros';
import type { Uid, Vec3 } from '../contratos/comunes';
import { MM_POR_M } from '../contratos/malla';
import type { GrafoVehiculo, PiezaColocada, Union } from '../contratos/vehiculo';
import { enCopia, poseRepetida, type Copia } from '../catalogo/malla/operaciones/repetir';
import type { BuscarDef } from '../vehiculo/geometria';
import { cajaPieza, cuaternionDe, puntosEnVehiculo, v3 } from '../vehiculo/geometria';
import { nuevoUid } from '../vehiculo/modelo';
import { chocanPiezas, conQueChoca } from './candidata';
import { copiarGrupo, type GrupoCopiado } from './copiar';
import { centroDe, conUnionesRehechas, conectadas, unionesMovilesQueSiguen, unionesPorContacto } from './grupo';
import { COPIAS_INICIALES, cuantasCaben, todasLasCopias, type Caben, type EstadoRepetir } from './malla/repetir';

const r4 = (x: number) => Math.round(x * 1e4) / 1e4 || 0;
const r6 = (x: number) => Math.round(x * 1e6) / 1e6 || 0;

/** Una pieza llevada a una copia, con el mismo uid. Pura. */
export function piezaEnCopia(p: PiezaColocada, c: Copia): PiezaColocada {
  const { posicion, rotacion } = poseRepetida(p, c);
  return { ...p, posicion: posicion.map(r4) as Vec3, rotacion: rotacion.map((x) => Math.round(x * 1000) / 1000 || 0) as Vec3, enGrilla: false };
}

/** ¿Caben sin meterse una copia en otra? Lo que choque con el resto del vehículo no cuenta aquí: esa copia no se pone y se avisa. Pura. */
export function cabenPiezas(piezas: readonly PiezaColocada[], def: BuscarDef): Caben {
  const mias = piezas.flatMap((p) => (def(p.tipo) ? [{ p, d: def(p.tipo)! }] : []));
  return (e) => {
    // Repartidas parejo: basta la original con cada una de las demás.
    return todasLasCopias(e)
      .slice(1)
      .every((c) => mias.every(({ p, d }) => ((q) => mias.every((o) => !chocanPiezas(d, q, o.d, o.p)))(piezaEnCopia(p, c))));
  };
}

const EJES: Vec3[] = [
  [0, 1, 0],
  [0, 0, 1],
  [1, 0, 0],
];

/**
 * Empieza a repetir piezas enteras. El círculo va alrededor de lo que las sostiene: del centro de la pieza a la que están unidas y mirando como la unión; si están sueltas,
 * de una vertical a un lado. Pura.
 */
export function empezarRepetirPiezas(g: GrafoVehiculo, def: BuscarDef, uids: readonly Uid[]): { ok: true; estado: EstadoRepetir; piezas: PiezaColocada[] } | { ok: false; motivo: string } {
  const copia = copiarGrupo(g, def, uids);
  if (!copia.ok) return { ok: false, motivo: `${copia.motivo[0]!.toUpperCase()}${copia.motivo.slice(1)}.` };
  const { piezas } = copia.copia;
  const mios = new Set(piezas.map((p) => p.uid));
  const mm = (v: Vec3) => v.map((x) => Math.round(x * MM_POR_M)) as Vec3;
  const centro = copia.copia.centro;
  const tamano = copia.copia.mitad.map((x) => 2 * x);
  // Las piezas que las sostienen: una vecina, la que más cosas tiene unidas si hay varias.
  const vecinas = [...new Set(g.uniones.filter((u) => mios.has(u.a.pieza) !== mios.has(u.b.pieza)).map((u) => (mios.has(u.a.pieza) ? u.b.pieza : u.a.pieza)))];
  const base = vecinas.map((u) => g.piezas.find((p) => p.uid === u)).find((p) => p && def(p.tipo));
  let centroMm: Vec3;
  let eje = 0;
  if (base) {
    const c = v3(cajaPieza(def(base.tipo)!, base).getCenter(new Vector3()));
    centroMm = mm(c);
    // El eje del círculo sale de la cara donde se apoyan: por donde más separadas están de la caja de la base.
    const caja = cajaPieza(def(base.tipo)!, base);
    const fuera = [0, 1, 2].map((k) => Math.max(centro[k]! - caja.max.getComponent(k), caja.min.getComponent(k) - centro[k]!));
    const k = fuera.indexOf(Math.max(...fuera));
    eje = EJES.findIndex((x) => x[k] === 1);
  } else {
    centroMm = mm([centro[0] + 2 * Math.max(tamano[0]!, tamano[2]!), centro[1], centro[2]]);
  }
  const direcciones: Vec3[] = [
    [1, 0, 0],
    [0, 0, 1],
    [0, 1, 0],
    [-1, 0, 0],
    [0, 0, -1],
  ];
  // La fila empieza hacia el lado de la base donde hay más sitio.
  let direccion = 0;
  if (base) {
    const caja = cajaPieza(def(base.tipo)!, base);
    const k = EJES[eje]!.indexOf(1);
    const sitio = direcciones.map((d) => {
      const e = d.findIndex((x) => x !== 0);
      return e === k ? -Infinity : d[e]! > 0 ? caja.max.getComponent(e) - centro[e]! : centro[e]! - caja.min.getComponent(e);
    });
    direccion = sitio.indexOf(Math.max(...sitio));
  }
  const lado = tamano[direcciones[direccion]!.findIndex((x) => x !== 0)]! * MM_POR_M;
  const estado: EstadoRepetir = { tipo: 'circulo', cantidad: COPIAS_INICIALES, grados: 360, pasoMm: Math.max(1, Math.round(lado * 1.5)), centroMm, ejes: EJES, eje, direcciones, direccion, saltadas: [] };
  const caben = cabenPiezas(piezas, def);
  const n = cuantasCaben(estado, caben, COPIAS_INICIALES);
  if (n >= 2) return { ok: true, piezas, estado: { ...estado, cantidad: n } };
  return { ok: true, piezas, estado: { ...estado, tipo: 'fila', cantidad: Math.max(2, cuantasCaben({ ...estado, tipo: 'fila' }, caben, COPIAS_INICIALES)) } };
}

function soldaduraNueva(g: GrafoVehiculo): string {
  const usadas = new Set(g.piezas.map((p) => p.soldadura));
  let n = 1;
  while (usadas.has(`s${n}`)) n++;
  return `s${n}`;
}

export interface CopiaQueNoVa {
  /** El número que se ve en la escena: la original es la 1. */
  numero: number;
  /** El nombre de la pieza con la que chocaría. */
  con: string;
}

/** Las copias que chocarían con el resto del vehículo, por su lugar (0, la original). Pura. */
export function copiasQueChocan(g: GrafoVehiculo, def: BuscarDef, piezas: readonly PiezaColocada[], e: EstadoRepetir): Map<number, Uid> {
  const mios = new Set(piezas.map((p) => p.uid));
  const r = new Map<number, Uid>();
  todasLasCopias(e).forEach((c, i) => {
    if (i === 0 || e.saltadas.includes(i)) return;
    for (const p of piezas) {
      const con = conQueChoca(g, def, piezaEnCopia(p, c), mios);
      if (con) return void r.set(i, con);
    }
  });
  return r;
}

export type ResultadoRepetirPiezas = { ok: true; grafo: GrafoVehiculo; nuevas: Uid[]; puestas: number; noVan: CopiaQueNoVa[]; sueltas: number } | { ok: false; motivo: string; noVan: CopiaQueNoVa[] };

/** Pone una copia del grupo en `g` (lo cambia) y la une a lo que toque. */
function ponerCopia(g: GrafoVehiculo, def: BuscarDef, copia: GrupoCopiado, c: Copia): { grafo: GrafoVehiculo; uids: Uid[]; unida: boolean } {
  const m = cuaternionDe(poseRepetida({ posicion: [0, 0, 0], rotacion: [0, 0, 0] }, c).rotacion);
  const llevar = (v: Vec3) => enCopia(c, v.map((x) => x * MM_POR_M) as Vec3).map((x) => r4(x / MM_POR_M)) as Vec3;
  const girar = (v: Vec3) => v3(new Vector3(...v).applyQuaternion(m)).map(r6) as Vec3;
  // Las uniones que giran o deslizan se rehacen desde donde estaban: el mismo grafo con las copias en el lugar de las originales.
  const antes: GrafoVehiculo = { ...g, piezas: [...g.piezas], uniones: [...g.uniones] };
  const mapa = new Map<Uid, Uid>();
  const soldaduras = new Map<string, string>();
  for (const p of copia.piezas) {
    const uid = nuevoUid(g, p.tipo === 'bloque' ? 'b' : p.tipo.slice(0, 1));
    mapa.set(p.uid, uid);
    const nueva: PiezaColocada = { ...piezaEnCopia(structuredClone(p), c), uid };
    delete nueva.nombre;
    delete nueva.gemela;
    if (p.soldadura) {
      if (!soldaduras.has(p.soldadura)) soldaduras.set(p.soldadura, soldaduraNueva({ ...g, piezas: [...g.piezas, ...[...soldaduras.values()].map((soldadura) => ({ soldadura }) as PiezaColocada)] }));
      nueva.soldadura = soldaduras.get(p.soldadura)!;
    }
    g.piezas.push(nueva);
    antes.piezas.push({ ...nueva, posicion: [...p.posicion] as Vec3, rotacion: [...p.rotacion] as Vec3 });
  }
  for (const p of copia.piezas) if (p.gemela && mapa.has(p.gemela)) g.piezas.find((x) => x.uid === mapa.get(p.uid))!.gemela = mapa.get(p.gemela)!;
  const grupo = new Set(mapa.values());
  for (const u of copia.uniones) {
    const nu: Union = { ...structuredClone(u), uid: nuevoUid(g, 'u'), a: { ...u.a, pieza: mapa.get(u.a.pieza)! }, b: { ...u.b, pieza: mapa.get(u.b.pieza)! } };
    if (u.ancla) nu.ancla = llevar(u.ancla);
    if (u.eje) nu.eje = girar(u.eje);
    for (const x of [nu.a, nu.b]) if (x.normal) x.normal = girar(x.normal);
    g.uniones.push(nu);
  }
  copiarGiros(g, copia.giros, mapa, (x) => nuevoUid(x, 'g'));
  for (const k of copia.controles) if (mapa.has(k.pieza)) g.controles.push({ ...k, pieza: mapa.get(k.pieza)! });
  // Las que giran o deslizan hacia afuera (la bisagra de una rueda): siguen si su punto queda sobre la misma pieza.
  for (const u of copia.externas) {
    const deA = mapa.has(u.a.pieza);
    const nu: Union = structuredClone(u);
    const dentro = deA ? nu.a : nu.b;
    if (!nu.ancla) {
      const p = copia.piezas.find((x) => x.uid === dentro.pieza)!;
      const pt = puntosEnVehiculo(def(p.tipo)!, p).find((x) => x.id === dentro.punto);
      if (!pt) continue;
      nu.ancla = v3(pt.posicion).map(r4) as Vec3;
    }
    dentro.pieza = mapa.get(dentro.pieza)!;
    nu.uid = nuevoUid(antes, 'u');
    antes.uniones.push(nu);
  }
  const cuantas = g.uniones.length;
  const chicas = conUnionesRehechas(antes, g, def, [...grupo]);
  let grafo = g;
  if (chicas !== g) grafo = chicas;
  else {
    const par = (u: Union) => [u.a.pieza, u.b.pieza].sort().join('|');
    const moviles = unionesMovilesQueSiguen(antes, g, def, grupo);
    const ya = new Set(moviles.map(par));
    for (const u of [...moviles, ...unionesPorContacto(g, def, grupo).filter((x) => !ya.has(par(x)))]) g.uniones.push({ ...u, uid: nuevoUid(g, 'u') });
  }
  return { grafo, uids: [...grupo], unida: grafo.uniones.length > cuantas };
}

/**
 * El grafo con las copias puestas. Las saltadas no van; las que chocarían con otra pieza tampoco, y salen en `noVan` con su número. Pura: un solo cambio de grafo, un solo
 * Deshacer.
 */
export function repetirPiezas(g: GrafoVehiculo, def: BuscarDef, uids: readonly Uid[], e: EstadoRepetir): ResultadoRepetirPiezas {
  const r = copiarGrupo(g, def, uids);
  if (!r.ok) return { ok: false, motivo: `${r.motivo[0]!.toUpperCase()}${r.motivo.slice(1)}.`, noVan: [] };
  const chocan = copiasQueChocan(g, def, r.copia.piezas, e);
  const nombre = (uid: Uid) => ((p) => p?.nombre ?? def(p?.tipo ?? '')?.nombre ?? 'otra pieza')(g.piezas.find((x) => x.uid === uid));
  const noVan = [...chocan].map(([i, con]): CopiaQueNoVa => ({ numero: i + 1, con: nombre(con) }));
  const van = todasLasCopias(e).filter((_, i) => i > 0 && !e.saltadas.includes(i) && !chocan.has(i));
  if (!van.length) return { ok: false, motivo: noVan.length ? 'Todas las copias chocarían con otra pieza.' : 'Todas las copias están saltadas: devuelve al menos una.', noVan };
  let grafo = structuredClone(g);
  const nuevas: Uid[] = [];
  let sueltas = 0;
  const conResto = g.piezas.length > r.copia.piezas.length;
  for (const c of van) {
    const x = ponerCopia(grafo, def, r.copia, c);
    grafo = x.grafo;
    nuevas.push(...x.uids);
    if (conResto && !x.unida) sueltas++;
  }
  // Una copia que no tocaba nada puede haber quedado unida a otra que se puso después.
  if (sueltas) {
    const deLaBase = new Set(conectadas(grafo, uids));
    sueltas = Math.round(nuevas.filter((u) => !deLaBase.has(u)).length / r.copia.piezas.length);
  }
  return { ok: true, grafo, nuevas, puestas: van.length + 1, noVan, sueltas };
}

/** Lo que se avisa al terminar: las que no se pusieron y las que quedaron sueltas. null si todo fue bien. Pura. */
export function avisoRepetirPiezas(r: Pick<Extract<ResultadoRepetirPiezas, { ok: true }>, 'noVan' | 'sueltas'>): string | null {
  const partes: string[] = [];
  if (r.noVan.length === 1) partes.push(`No se puso la ${r.noVan[0]!.numero}: chocaría con ${r.noVan[0]!.con}.`);
  else if (r.noVan.length) partes.push(`No se pusieron la ${r.noVan.slice(0, -1).map((x) => x.numero).join(', ')} y la ${r.noVan.at(-1)!.numero}: chocarían con otra pieza.`);
  if (r.sueltas === 1) partes.push('Una copia quedó suelta: no toca nada.');
  else if (r.sueltas) partes.push(`${r.sueltas} copias quedaron sueltas: no tocan nada.`);
  return partes.length ? partes.join(' ') : null;
}

/** El centro de lo que se repite, en mm del vehículo: donde va el número de la original. Pura. */
export function centroDePiezasMm(g: GrafoVehiculo, def: BuscarDef, piezas: readonly PiezaColocada[]): Vec3 {
  return v3(centroDe(g, def, piezas.map((p) => p.uid)).multiplyScalar(MM_POR_M));
}
