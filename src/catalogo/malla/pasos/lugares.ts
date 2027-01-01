// Nodo `pasos-pieza` (F23, D-199): encontrar la cara o la arista que nombra un paso. Los ids de una malla valen dentro de una corrida, pero al apagar o meter un paso los de después se corren y el
// mismo número puede ser otra cara. Por eso cada referencia lleva también dónde estaba, hacia dónde miraba y qué paso la hizo (`de`), y se busca en este orden:
//
// 1. en el mismo sitio (a `EXACTA_MM`), mirando igual;
// 2. por su id, si la hizo el mismo paso, mira igual y solo se corrió por su plano o a lo largo de su normal (se alargó lo que la sostiene, se movió su agujero);
// 3. la única que ese mismo paso dejó mirando así;
// 4. la más cercana en el mismo plano, a `CERCA_MM` o menos.
//
// Si dos quedan igual de cerca, o ninguna sirve, no se adivina: null, y el paso queda perdido. Puro.
import type { Vec3 } from '../../../contratos/comunes';
import type { IdArista, IdCara, MallaPieza } from '../../../contratos/malla';
import { aristasDeMalla, leerIdArista } from '../../../contratos/malla';
import type { ReferenciaPaso } from '../../../contratos/pasos';
import { cross, dot, ejeUDe, newell, regionesPlanas, sub, unitario } from '../rasgos/cara';

/** A esta distancia o menos está en el mismo sitio (mm): lo que mueve el redondeo al mm entero. */
export const EXACTA_MM = 2;
/** Lo más lejos que se busca una que no aparece por ningún otro camino (mm). */
export const CERCA_MM = 10;
/** A esta distancia o menos está en el mismo plano (mm). Menos que el dibujo menos hondo, que es de 1 mm. */
export const PLANO_MM = 0.75;
/** Mira igual: a menos de unos 10°. */
export const COS_IGUAL = 0.985;
/** Dos que se llevan menos que esto (mm) están igual de cerca. */
export const EMPATE_MM = 0.25;

export interface Lugar {
  /** Las caras de la malla que la forman; en una arista, vacía. */
  caras: IdCara[];
  arista?: IdArista;
  centro: Vec3;
  /** Hacia afuera en una cara; en una arista, de su vértice de id menor al mayor. */
  dir: Vec3;
}

interface Lugares {
  caras: Lugar[];
  regiones: () => Lugar[];
  aristas: () => Lugar[];
}

const memoria = new WeakMap<MallaPieza, Lugares>();

/** El centro de unos puntos de un plano: el de su caja, medida en ese plano. No cambia al abrirle agujeros. */
function centroEnPlano(n: Vec3, ps: readonly Vec3[]): Vec3 {
  const u = ejeUDe(n);
  const v = cross(n, u);
  const medio = (e: Vec3) => {
    let [lo, hi] = [Infinity, -Infinity];
    for (const p of ps) {
      const h = dot(e, p);
      if (h < lo) lo = h;
      if (h > hi) hi = h;
    }
    return (lo + hi) / 2;
  };
  const [a, b, d] = [medio(u), medio(v), medio(n)];
  return [0, 1, 2].map((k) => u[k]! * a + v[k]! * b + n[k]! * d) as Vec3;
}

function lugaresDe(m: MallaPieza): Lugares {
  const ya = memoria.get(m);
  if (ya) return ya;
  const pos = new Map(m.vertices.map((v) => [v.id, v.p as Vec3]));
  const caras = m.caras.map((c): Lugar => {
    const ps = c.v.map((i) => pos.get(i)!);
    const dir = unitario(newell(ps));
    return { caras: [c.id], dir, centro: centroEnPlano(dir, ps) };
  });
  let regiones: Lugar[] | undefined;
  let aristas: Lugar[] | undefined;
  const l: Lugares = {
    caras,
    regiones: () => {
      if (regiones) return regiones;
      const deCara = new Map(m.caras.map((c, i) => [c.id, i]));
      return (regiones = regionesPlanas(m).map((r) => {
        const ids = [...r.caras].sort((a, b) => a - b);
        if (ids.length === 1) return caras[deCara.get(ids[0]!)!]!;
        const vs = new Set(ids.flatMap((c) => m.caras[deCara.get(c)!]!.v));
        return { caras: ids, dir: r.n, centro: centroEnPlano(r.n, [...vs].map((i) => pos.get(i)!)) };
      }));
    },
    aristas: () =>
      (aristas ??= aristasDeMalla(m).map((a) => {
        const [p, q] = [pos.get(a.a)!, pos.get(a.b)!];
        return { caras: [], arista: a.id, centro: [0, 1, 2].map((k) => (p[k]! + q[k]!) / 2) as Vec3, dir: unitario(sub(q, p)) };
      })),
  };
  memoria.set(m, l);
  return l;
}

/** Qué paso hizo cada cosa de una malla. Lo que no está es de la forma de partida. */
export interface Origen {
  /** Por id de cara y de vértice. */
  hizo: ReadonlyMap<number, string>;
  /** Por id de cara: el que hizo la cara plana donde está. Un dibujo parte la tapa en caras nuevas, pero la tapa no es suya. */
  plano: ReadonlyMap<number, string>;
}

/** El paso que hizo un lugar: en una arista, el último de los dos que hicieron sus puntas. `orden`: el lugar de cada paso en la lista. */
function origenDe(l: Lugar, entera: boolean, o: Origen, orden: ReadonlyMap<string, number>): string | undefined {
  if (entera) return o.plano.get(l.caras[0]!);
  const ids = l.arista !== undefined ? leerIdArista(l.arista)! : [l.caras[0]!];
  let ultimo: string | undefined;
  for (const i of ids) {
    const p = o.hizo.get(i);
    if (p !== undefined && (ultimo === undefined || (orden.get(p) ?? 0) > (orden.get(ultimo) ?? 0))) ultimo = p;
  }
  return ultimo;
}

const redondo = (v: Vec3, k: number): Vec3 => v.map((x) => Math.round(x * k) / k || 0) as Vec3;

/** La referencia a un lugar, como se guarda. */
function nombrar(l: Lugar, entera: boolean, de: string | undefined): ReferenciaPaso {
  return {
    clase: l.arista !== undefined ? 'arista' : 'cara',
    puntoMm: redondo(l.centro, 1e3),
    direccion: redondo(l.dir, 1e6),
    ...(l.arista !== undefined ? { aristaMalla: l.arista } : { caraMalla: l.caras[0]! }),
    ...(de !== undefined ? { de } : {}),
    ...(entera ? { entera: true as const } : {}),
  };
}

export interface Hallado {
  lugar: Lugar;
  /** La misma referencia, puesta al día con dónde está ahora. */
  ref: ReferenciaPaso;
}

/** La cara o la arista que nombra una referencia, o null si no está o si no se sabe cuál es. */
export function buscar(m: MallaPieza, ref: ReferenciaPaso, origen: Origen, orden: ReadonlyMap<string, number>, tipoDe: (paso: string) => string | undefined = () => undefined): Hallado | null {
  const l = lugaresDe(m);
  const esCara = ref.clase === 'cara';
  const dir = unitario(ref.direccion ?? [0, 0, 0]);
  const mira = (x: Lugar) => (esCara ? dot(x.dir, dir) : Math.abs(dot(x.dir, dir))) >= COS_IGUAL;
  const lejos = (x: Lugar) => Math.hypot(...sub(x.centro, ref.puntoMm));
  const listo = (x: Lugar, entera: boolean): Hallado => ({ lugar: x, ref: enSuSentido(nombrar(x, entera, origenDe(x, entera, origen, orden))) });
  // Una arista conserva el sentido con que se nombró: el sitio de un corte de «Bucle» se cuenta desde esa punta.
  const enSuSentido = (r: ReferenciaPaso): ReferenciaPaso => (esCara || dot(r.direccion!, dir) >= 0 ? r : { ...r, direccion: r.direccion!.map((x) => -x || 0) as Vec3 });
  const grupos: { lista: Lugar[]; entera: boolean }[] = !esCara ? [{ lista: l.aristas(), entera: false }] : [...(ref.entera ? [] : [{ lista: l.caras, entera: false }]), { lista: l.regiones(), entera: true }];
  const iguales = grupos.map((g) => ({ ...g, lista: g.lista.filter(mira) }));
  /** La más cercana; `null` si otra está igual de cerca; `undefined` si no hay. */
  const cercana = (lista: readonly Lugar[], tope: number): Lugar | null | undefined => {
    let [mejor, d1, d2] = [undefined as Lugar | undefined, Infinity, Infinity];
    for (const x of lista) {
      const d = lejos(x);
      if (d > tope) continue;
      if (d < d1) [mejor, d1, d2] = [x, d, d1];
      else if (d < d2) d2 = d;
    }
    return mejor && d2 - d1 < EMPATE_MM ? null : mejor;
  };

  // Una cara entera que creció porque otro paso le sumó una vecina en su plano ya no tiene ahí su centro: vale la cara de la malla, que sigue siendo la de antes.
  for (const g of esCara && ref.entera ? [...iguales, { lista: l.caras.filter(mira), entera: true }] : iguales) {
    const x = cercana(g.lista, EXACTA_MM);
    if (x === null) return null;
    if (x) return listo(x, g.entera);
  }
  const suyo = (x: Lugar, entera: boolean) => origenDe(x, entera, origen, orden) === ref.de;
  const corrido = (x: Lugar) => {
    if (!esCara) return true;
    const s = sub(x.centro, ref.puntoMm);
    const alto = dot(s, dir);
    return Math.abs(alto) <= PLANO_MM || Math.hypot(...sub(s, [dir[0] * alto, dir[1] * alto, dir[2] * alto])) <= EXACTA_MM;
  };
  for (const g of iguales) {
    const x = g.lista.find((c) => (esCara ? c.caras.includes(ref.caraMalla ?? -1) : c.arista === ref.aristaMalla) && suyo(c, g.entera) && corrido(c));
    if (x) return listo(x, g.entera);
  }
  // Las copias de un «Repetir» son todas del mismo paso y miran igual: si falta la que era, la que queda es otra.
  if (esCara && ref.entera && ref.de !== undefined && tipoDe(ref.de) !== 'repetir') {
    const suyas = iguales[0]!.lista.filter((x) => suyo(x, true));
    if (suyas.length === 1) return listo(suyas[0]!, true);
  }
  for (const g of iguales) {
    const x = cercana(esCara ? g.lista.filter((c) => Math.abs(dot(sub(c.centro, ref.puntoMm), dir)) <= PLANO_MM) : g.lista, CERCA_MM);
    if (x === null) return null;
    if (x) return listo(x, g.entera);
  }
  return null;
}

/** Las referencias a unas caras de la malla: las que forman una cara plana entera van en una sola. null si alguna no está. */
export function nombrarCaras(m: MallaPieza, ids: readonly IdCara[], origen: Origen, orden: ReadonlyMap<string, number>): ReferenciaPaso[] | null {
  const l = lugaresDe(m);
  const faltan = new Set(ids);
  const out: ReferenciaPaso[] = [];
  for (const id of ids) {
    if (!faltan.has(id)) continue;
    const region = l.regiones().find((r) => r.caras.includes(id) && r.caras.every((c) => faltan.has(c)));
    const x = region ?? l.caras.find((c) => c.caras[0] === id);
    if (!x) return null;
    for (const c of x.caras) faltan.delete(c);
    out.push(nombrar(x, !!region, origenDe(x, !!region, origen, orden)));
  }
  return out;
}

/** Las referencias a unas aristas de la malla. null si alguna no está. */
export function nombrarAristas(m: MallaPieza, ids: readonly IdArista[], origen: Origen, orden: ReadonlyMap<string, number>): ReferenciaPaso[] | null {
  const porId = new Map(lugaresDe(m).aristas().map((a) => [a.arista!, a]));
  const out: ReferenciaPaso[] = [];
  for (const id of new Set(ids)) {
    const x = porId.get(id);
    if (!x) return null;
    out.push(nombrar(x, false, origenDe(x, false, origen, orden)));
  }
  return out;
}
