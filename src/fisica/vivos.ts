// Nodo `mecanismos-vivos` (F19, D-178, BL-T19-VIVOS): qué articulaciones hechas a mano se mueven al manejar, cuáles quedan rígidas y por qué, y quién las vigila durante la prueba.
// Lo llama `simulacion.ts`. Puro: sin Rapier y sin cambiar el grafo (D-11).
//
// El reparto mira el vehículo como cuerpos (lo que queda unido sin pasar por una articulación) y enlaces entre ellos. Desde el cuerpo que carga el vehículo, cada lazo o tramo suelto
// (un bloque biconexo del grafo de cuerpos) tiene algo que cuelga detrás: si ahí hay una rueda en el suelo y en el lazo no hay un actuador, nada sostiene al vehículo.
import { esUnionAcople } from '../contratos/catalogo';
import type { Uid } from '../contratos/comunes';
import { puedeSerViva } from '../contratos/transmision';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import { MAX_VIVAS, razonSinViva, SE_ABRE_MM, SE_ABRE_S, type ArticulacionRigida, type RazonRigida, type RepartoVivas, type VigiaVivas } from '../contratos/vivos';
import { escapeDePieza } from '../vehiculo/acoples';
import { cajaVehiculo, type BuscarDef } from '../vehiculo/geometria';
import { esUnionDeMecanismo, gruposFijos, rotulasEntreRuedas } from './puras';
import { esCategoriaRueda, masaPiezaKg, parametrosDeRueda } from './ruedas';

/** El reparto, y de cada articulación la pieza que cuelga de ella (la que se nombra si se vuelve rígida en la prueba). */
export interface RepartoConPiezas extends RepartoVivas {
  cuelga: ReadonlyMap<Uid, Uid>;
}

interface Cuerpo {
  piezas: Uid[];
  masaKg: number;
  ruedasEnSuelo: number;
  /** Lleva una pieza engranada, con correa o leva, o un escape. */
  acoplado: boolean;
}
interface Enlace {
  a: number;
  b: number;
  /** La unión, si es una articulación hecha a mano; null en un actuador o una bisagra del catálogo. */
  union: Uid | null;
  actuador: boolean;
}
/** Un lazo de enlaces, o uno solo que no cierra ninguno, con lo que cuelga detrás de él. */
interface Lazo {
  enlaces: Enlace[];
  masaKg: number;
  ruedasEnSuelo: number;
}

/** Los cuerpos del vehículo con las uniones `libres` sueltas. Una rueda va con lo que la lleva, y las partes que se sostienen solas (los vagones de D-78) cuentan como un cuerpo. */
function cuerposCon(grafo: GrafoVehiculo, def: BuscarDef, libres: ReadonlySet<Uid>, vagones: ReadonlySet<Uid>, rigidas: ReadonlySet<Uid>): { cuerpos: Cuerpo[]; de: Map<Uid, number>; enlaces: Enlace[] } {
  const porUid = new Map(grafo.piezas.map((p) => [p.uid, p]));
  const esRueda = (uid: Uid) => esCategoriaRueda(def(porUid.get(uid)?.tipo ?? '')?.categoria);
  const grupos = gruposFijos(grafo, def, true, new Set([...libres, ...vagones]), rigidas);
  const grupoDe = new Map(grupos.flatMap((g, i) => g.map((uid) => [uid, i] as const)));
  const padre = grupos.map((_, i) => i);
  const raiz = (x: number): number => {
    while (padre[x] !== x) x = padre[x]!;
    return x;
  };
  const juntar = (x: Uid, y: Uid) => {
    const [a, b] = [grupoDe.get(x), grupoDe.get(y)];
    if (a !== undefined && b !== undefined) padre[raiz(a)] = raiz(b);
  };
  const conApoyo = new Set<Uid>();
  for (const u of grafo.uniones) {
    if (vagones.has(u.uid)) juntar(u.a.pieza, u.b.pieza);
    if (u.tipo !== 'bisagra') continue;
    // La física apoya cada rueda en lo que une su primera bisagra.
    for (const [rueda, otra] of [[u.a.pieza, u.b.pieza], [u.b.pieza, u.a.pieza]] as const) {
      if (conApoyo.has(rueda) || !esRueda(rueda) || grupos[grupoDe.get(rueda) ?? -1]?.length !== 1) continue;
      conApoyo.add(rueda);
      juntar(rueda, otra);
    }
  }
  const indice = new Map<number, number>();
  const cuerpos: Cuerpo[] = [];
  const de = new Map<Uid, number>();
  for (const p of grafo.piezas) {
    const r = raiz(grupoDe.get(p.uid)!);
    if (!indice.has(r)) {
      indice.set(r, cuerpos.length);
      cuerpos.push({ piezas: [], masaKg: 0, ruedasEnSuelo: 0, acoplado: false });
    }
    const i = indice.get(r)!;
    const d = def(p.tipo);
    const c = cuerpos[i]!;
    de.set(p.uid, i);
    c.piezas.push(p.uid);
    if (d) c.masaKg += masaPiezaKg(d, p);
    if (d && escapeDePieza(p, d)) c.acoplado = true;
  }
  const enlaces: Enlace[] = [];
  const enlazar = (x: Uid, y: Uid, union: Uid | null, actuador: boolean) => {
    const [a, b] = [de.get(x), de.get(y)];
    if (a !== undefined && b !== undefined && a !== b) enlaces.push({ a, b, union, actuador });
  };
  for (const u of grafo.uniones) {
    if (esUnionAcople(u.tipo)) {
      for (const uid of [u.a.pieza, u.b.pieza]) if (de.has(uid)) cuerpos[de.get(uid)!]!.acoplado = true;
    } else if (libres.has(u.uid)) enlazar(u.a.pieza, u.b.pieza, u.uid, false);
    // Entre dos cuerpos distintos, una fija solo puede ser la del lado móvil de un actuador (D-39); una bisagra, la de un punto del catálogo, que siempre gira.
    else if (u.tipo === 'fija') enlazar(u.a.pieza, u.b.pieza, null, true);
    else if (u.tipo === 'bisagra' && !conApoyo.has(u.a.pieza) && !conApoyo.has(u.b.pieza)) enlazar(u.a.pieza, u.b.pieza, null, false);
  }
  return { cuerpos, de, enlaces };
}

/** Cuenta las ruedas en el suelo de cada cuerpo de una parte: las que llegan al punto más bajo de la parte con el recorrido de su suspensión. */
function contarRuedasEnSuelo(grafo: GrafoVehiculo, def: BuscarDef, cuerpos: Cuerpo[], parte: number[]): void {
  const uids = new Set(parte.flatMap((i) => cuerpos[i]!.piezas));
  const piezas = grafo.piezas.filter((p) => uids.has(p.uid));
  const bajo = cajaVehiculo({ ...grafo, piezas }, def).min.y;
  const yDe = new Map(piezas.map((p) => [p.uid, p.posicion[1]]));
  for (const i of parte) {
    for (const uid of cuerpos[i]!.piezas) {
      const r = parametrosDeRueda(def, grafo, uid);
      if (r && yDe.get(uid)! - r.radioM <= bajo + r.recorridoM) cuerpos[i]!.ruedasEnSuelo++;
    }
  }
}

/** Las partes unidas entre sí, cada una con su cuerpo principal primero: el que más ruedas en el suelo lleva y, si empatan, uno sin engranajes y el más pesado. */
function partesDe(grafo: GrafoVehiculo, def: BuscarDef, cuerpos: Cuerpo[], vecinos: Enlace[][]): number[][] {
  const visto = new Set<number>();
  const partes: number[][] = [];
  cuerpos.forEach((_, inicio) => {
    if (visto.has(inicio) || !vecinos[inicio]!.length) return;
    const parte = [inicio];
    visto.add(inicio);
    for (const i of parte) {
      for (const e of vecinos[i]!) {
        const otro = e.a === i ? e.b : e.a;
        if (!visto.has(otro)) (visto.add(otro), parte.push(otro));
      }
    }
    contarRuedasEnSuelo(grafo, def, cuerpos, parte);
    partes.push(
      parte.sort((x, y) => {
        const [cx, cy] = [cuerpos[x]!, cuerpos[y]!];
        return cy.ruedasEnSuelo - cx.ruedasEnSuelo || Number(cx.acoplado) - Number(cy.acoplado) || cy.masaKg - cx.masaKg || x - y;
      }),
    );
  });
  return partes;
}

/** Los lazos de una parte vistos desde su cuerpo principal (componentes biconexas, Tarjan), y a cuántos enlaces está cada cuerpo del principal. */
function lazosDesde(principal: number, cuerpos: Cuerpo[], vecinos: Enlace[][]): Lazo[] {
  const orden = new Map<number, number>();
  const pila: Enlace[] = [];
  const lazos: Lazo[] = [];
  const visitar = (i: number, llegada: Enlace | null): { bajo: number; masaKg: number; ruedasEnSuelo: number } => {
    const mio = orden.size;
    orden.set(i, mio);
    const r = { bajo: mio, masaKg: cuerpos[i]!.masaKg, ruedasEnSuelo: cuerpos[i]!.ruedasEnSuelo };
    for (const e of vecinos[i]!) {
      if (e === llegada) continue;
      const otro = e.a === i ? e.b : e.a;
      const suyo = orden.get(otro);
      if (suyo !== undefined) {
        if (suyo < mio) (pila.push(e), (r.bajo = Math.min(r.bajo, suyo)));
        continue;
      }
      const desde = pila.push(e) - 1;
      const h = visitar(otro, e);
      r.bajo = Math.min(r.bajo, h.bajo);
      r.masaKg += h.masaKg;
      r.ruedasEnSuelo += h.ruedasEnSuelo;
      if (h.bajo >= mio) lazos.push({ enlaces: pila.splice(desde), masaKg: h.masaKg, ruedasEnSuelo: h.ruedasEnSuelo });
    }
    return r;
  };
  visitar(principal, null);
  return lazos;
}

/** A cuántos enlaces del cuerpo principal está cada cuerpo de su parte. */
function distanciasDesde(principal: number, vecinos: Enlace[][]): Map<number, number> {
  const d = new Map([[principal, 0]]);
  for (const [i, lejos] of d) for (const e of vecinos[i]!) for (const otro of [e.a, e.b]) if (!d.has(otro)) d.set(otro, lejos + 1);
  return d;
}

function vecinosDe(cuerpos: Cuerpo[], enlaces: Enlace[]): Enlace[][] {
  const v: Enlace[][] = cuerpos.map(() => []);
  for (const e of enlaces) (v[e.a]!.push(e), v[e.b]!.push(e));
  return v;
}

/**
 * Cuáles se mueven y cuáles quedan rígidas, con su razón. `porFormula`: las uniones de los motores y las cajas armados, que no se simulan. Las `vivas` se suman a las rótulas
 * entre vagones (`rotulasEntreRuedas`, D-78), que se mueven siempre y no salen aquí. Pura: no cambia el grafo (D-11).
 */
export function repartirVivas(grafo: GrafoVehiculo, def: BuscarDef, porFormula: ReadonlySet<Uid>): RepartoConPiezas {
  const conHelice = new Set(grafo.piezas.filter((p) => !!def(p.tipo)?.helice).map((p) => p.uid));
  // El giro de una hélice lo lleva su propio cálculo: su bisagra no es una articulación.
  const deHelice = new Set(grafo.uniones.filter((u) => u.tipo === 'bisagra' && (conHelice.has(u.a.pieza) || conHelice.has(u.b.pieza))).map((u) => u.uid));
  const articulaciones = grafo.uniones.filter((u) => puedeSerViva(u) && !deHelice.has(u.uid) && esUnionDeMecanismo(u, grafo, def));
  if (!articulaciones.length) return { vivas: new Set(), rigidas: [], cuelga: new Map() };
  const vagones = rotulasEntreRuedas(grafo, def);
  const propias = articulaciones.filter((u) => !vagones.has(u.uid));

  // La pieza que cuelga de cada una, con todas sueltas: la del cuerpo más lejos del principal.
  const cuelga = new Map<Uid, Uid>();
  {
    const { cuerpos, de, enlaces } = cuerposCon(grafo, def, new Set(propias.map((u) => u.uid)), vagones, deHelice);
    const vecinos = vecinosDe(cuerpos, enlaces);
    const lejos = new Map(partesDe(grafo, def, cuerpos, vecinos).flatMap((parte) => [...distanciasDesde(parte[0]!, vecinos)]));
    const distancia = (uid: Uid) => lejos.get(de.get(uid) ?? -1) ?? 0;
    for (const u of propias) cuelga.set(u.uid, distancia(u.a.pieza) > distancia(u.b.pieza) ? u.a.pieza : u.b.pieza);
  }

  const razon = new Map<Uid, RazonRigida>();
  for (const u of propias) {
    if (porFormula.has(u.uid)) razon.set(u.uid, 'formula');
    else if (!u.viva) razon.set(u.uid, razonSinViva(grafo));
  }
  const candidatas = new Set(propias.filter((u) => !razon.has(u.uid)).map((u) => u.uid));
  if (candidatas.size) {
    const { cuerpos, enlaces } = cuerposCon(grafo, def, candidatas, vagones, new Set([...deHelice, ...porFormula]));
    const vecinos = vecinosDe(cuerpos, enlaces);
    const masas = new Map<Uid, number>();
    for (const parte of partesDe(grafo, def, cuerpos, vecinos)) {
      const principal = parte[0]!;
      const engranado = (i: number) => i !== principal && cuerpos[i]!.acoplado;
      for (const lazo of lazosDesde(principal, cuerpos, vecinos)) {
        const deBanco = lazo.enlaces.some((e) => engranado(e.a) || engranado(e.b));
        const sinSosten = lazo.ruedasEnSuelo > 0 && !lazo.enlaces.some((e) => e.actuador);
        for (const { union } of lazo.enlaces) {
          if (union === null) continue;
          if (deBanco) razon.set(union, 'banco');
          else if (sinSosten) razon.set(union, 'rueda');
          else masas.set(union, lazo.masaKg);
        }
      }
    }
    // `sort` es estable: las de un mismo lazo pesan igual y salen juntas.
    const porMasa = [...masas].sort((x, y) => y[1] - x[1]);
    for (const [union] of porMasa.slice(MAX_VIVAS)) razon.set(union, 'tope');
  }
  return {
    vivas: new Set(propias.filter((u) => !razon.has(u.uid)).map((u) => u.uid)),
    rigidas: propias.flatMap((u) => (razon.has(u.uid) ? [{ union: u.uid, pieza: cuelga.get(u.uid)!, razon: razon.get(u.uid)! }] : [])),
    cuelga,
  };
}

/**
 * Quien vigila las vivas de una prueba: cada paso recibe cuánto está abierta cada una y dice cuál dejar rígida. Solo cuenta el tiempo que le dan: en pausa y en la repetición no se
 * llama. `cuelga`: la pieza que se nombra de cada unión (la de `repartirVivas`).
 */
export function vigilarVivas(vivas: ReadonlySet<Uid>, cuelga: ReadonlyMap<Uid, Uid> = new Map()): VigiaVivas {
  const abiertaS = new Map<Uid, number>();
  const rigidas = new Set<Uid>();
  return {
    paso(aperturasMm, dtS) {
      const nuevas: ArticulacionRigida[] = [];
      for (const [union, mm] of aperturasMm) {
        if (rigidas.has(union) || !vivas.has(union)) continue;
        if (!(mm > SE_ABRE_MM)) {
          abiertaS.delete(union);
          continue;
        }
        const s = (abiertaS.get(union) ?? 0) + dtS;
        abiertaS.set(union, s);
        // Los pasos de 1/60 s no suman 0,5 exactos.
        if (s < SE_ABRE_S - 1e-9) continue;
        rigidas.add(union);
        nuevas.push({ union, pieza: cuelga.get(union) ?? '', razon: 'se-abrio' });
      }
      return nuevas;
    },
  };
}
