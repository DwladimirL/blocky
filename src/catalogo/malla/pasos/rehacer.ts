// Nodo `pasos-pieza` (F23, D-199 · BL-T23-PASOS-LOGICA): de una forma de partida y una lista de pasos, la malla (*parametric history*). Los dibujos seguidos pasan juntos por `rehacerRasgos`, así
// que una pieza de solo dibujos sale igual que siempre, con los mismos ids; los demás pasos son las operaciones de `operaciones/`, que no saben de pasos.
//
// Un paso queda `perdido` cuando lo que usa no está: su cara, su borde o el paso que repite. La pieza se hace sin él y vuelve solo. Cuando lo que usa está pero el cálculo no sale (no cabe, pasa el
// tope), no cambia nada y se dice cuál es y por qué (contrato de `pasos.ts`); con `alFallar: 'saltar'` ese paso también se deja fuera. Nada de aquí cambia sus entradas. Puro.
import type { Vec3 } from '../../../contratos/comunes';
import type { MallaPieza, ResultadoOperacion } from '../../../contratos/malla';
import { triangulosDeMalla, validarMalla, volumenMallaMm3 } from '../../../contratos/malla';
import type { EstadoPaso, PasoPieza, ReferenciaPaso } from '../../../contratos/pasos';
import { MAX_PASOS_POR_PIEZA, problemaDePaso } from '../../../contratos/pasos';
import type { PlanoCara, Rasgo } from '../../../contratos/rasgos';
import { huellaDeMalla } from '../../../contratos/rasgos';
import { TOPE_TRIANGULOS_MALLA } from '../nucleo/topes';
import { operarBooleana } from '../operaciones/booleanas';
import { extruir } from '../operaciones/extruir';
import { girarEnPieza, girarPerfil } from '../operaciones/girar';
import { cortarPorPlano } from '../operaciones/plano';
import { cortarBucle } from '../operaciones/poligonal';
import { copiasDe, enCopia, mallaEnCopia, repetirEnPieza, repetirRasgo, type Copia } from '../operaciones/repetir';
import { vaciar } from '../operaciones/vaciar';
import { dot, sub, unitario } from '../rasgos/cara';
import { encimaDe, rehacerRasgos } from '../rasgos/rehacer';
import { biselarPartida, estaDoblada, MOTIVO_DOBLADA } from './bisel';
import { resumen, type CachePasos } from './cache';
import { buscar, PLANO_MM, type Hallado, type Lugar, type Origen } from './lugares';
import { origenDespues, pasoEnPunto, SIN_ORIGEN, todoDe } from './origen';

/** Un `EstadoPaso` con el porqué de un paso perdido. */
export type EstadoPasoRehecho = Exclude<EstadoPaso, { estado: 'perdido' }> | (Extract<EstadoPaso, { estado: 'perdido' }> & { motivo: string });

export const MOTIVOS_PASO = {
  cara: 'la cara que usaba ya no está',
  arista: 'el borde que usaba ya no está',
  repite: 'el paso que repite no está',
  caraCopia: 'una copia cae donde no hay cara',
  aristaCopia: 'una copia cae donde no hay borde',
} as const;

/** Lo que cambia en un paso al rehacerlo: dónde están ahora las caras que nombra. */
type Puesto = { caras: ReferenciaPaso[] } | { aristas: ReferenciaPaso[] } | { arista: ReferenciaPaso } | { abiertas: ReferenciaPaso[] } | { caraMalla?: number; de?: string; plano: PlanoCara };

interface Hecho {
  estado: EstadoPasoRehecho;
  puesto?: Puesto;
}
/** La pieza después de unos pasos. */
export interface Estado {
  malla: MallaPieza;
  origen: Origen;
  hechos: ReadonlyMap<string, Hecho>;
}

export interface OpcionesRehacer {
  cache?: CachePasos;
  /** Solo hasta este paso, con él. */
  hasta?: string;
  topeTriangulos?: number;
  /** Qué hacer si un paso no se puede calcular: `parar` (por defecto) no cambia nada y lo nombra; `saltar` lo deja perdido y sigue. */
  alFallar?: 'parar' | 'saltar';
  /** Solo importa si sale: entre varios dibujos no busca cuál lo impide, que cuesta varias veces rehacerlos. */
  sinCulpable?: boolean;
}

export type FallaPasos = { ok: false; /** El id del paso. */ paso: string; motivo: string };
export type ResultadoRehacer =
  | {
      ok: true;
      malla: MallaPieza;
      estados: EstadoPasoRehecho[];
      /** Los mismos pasos, con las caras y los bordes que nombran puestos al día. Es la que se guarda: rehacerla da la misma malla. */
      lista: PasoPieza[];
      volumenMm3: number;
      triangulos: number;
    }
  | FallaPasos;

/** Lo que hace un paso suelto: la malla nueva, o que se perdió lo que usa, o que el cálculo no sale. */
type Salida = { malla: MallaPieza; puesto?: Puesto } | { perdido: string; por?: string } | { falla: string };

/** Un paso que va al marcado de caras: un dibujo, o las copias de uno. Los apagados no cortan la tanda. */
const vaDeDibujo = (p: PasoPieza, porId: ReadonlyMap<string, PasoPieza>): boolean => p.apagado === true || p.tipo === 'dibujo' || (p.tipo === 'repetir' && p.que !== undefined && porId.get(p.que)?.tipo === 'dibujo');

/** Las operaciones que ya dan su malla validada, como los dibujos. A las demás («Bucle», bisel, sólidos) se les valida aquí: revisar es lo que más tarda al rehacer, y no se hace dos veces. */
const SE_REVISA: ReadonlySet<PasoPieza['tipo']> = new Set(['extruir', 'corte', 'vaciar']);

class Corrida {
  readonly orden: ReadonlyMap<string, number>;
  readonly porId: ReadonlyMap<string, PasoPieza>;
  constructor(
    readonly lista: readonly PasoPieza[],
    readonly tope: number,
    readonly saltar: boolean,
    readonly sinCulpable = false,
  ) {
    this.orden = new Map(lista.map((p, i) => [p.id, i]));
    this.porId = new Map(lista.map((p) => [p.id, p]));
  }

  /** El paso que hay que revisar, si sigue en la lista y va antes. */
  private por(de: string | undefined, i: number): { por?: string } {
    const k = de === undefined ? undefined : this.orden.get(de);
    return k !== undefined && k < i ? { por: de! } : {};
  }

  private hallar(est: Estado, refs: readonly ReferenciaPaso[], i: number): Hallado[] | { perdido: string; por?: string } {
    const out: Hallado[] = [];
    for (const ref of refs as readonly ReferenciaPaso[]) {
      const h = buscar(est.malla, ref, est.origen, this.orden, (p) => this.porId.get(p)?.tipo);
      if (!h) return { perdido: MOTIVOS_PASO[ref.clase], ...this.por(ref.de, i) };
      out.push(h);
    }
    return out;
  }

  /** El paso ya puesto al día en esta corrida. */
  private alDia(est: Estado, p: PasoPieza): PasoPieza {
    return ponerAlDia(p, est.hechos.get(p.id));
  }

  /** Un paso que no es de dibujo. */
  private uno(est: Estado, p: PasoPieza, i: number): Salida {
    if (p.tipo === 'repetir') return this.copias(est, p, i);
    const refs = referenciasDe(p);
    const h = this.hallar(est, refs, i);
    if ('perdido' in h) return h;
    const r = operar(est.malla, p, h.map((x) => x.lugar));
    if (!r.ok) return { falla: r.motivo };
    return { malla: r.malla, ...(refs.length ? { puesto: puestoDe(p, h.map((x) => x.ref)) } : {}) };
  }

  /** «Repetir» algo que no es un dibujo. */
  private copias(est: Estado, p: Extract<PasoPieza, { tipo: 'repetir' }>, i: number): Salida {
    const c = copiasDe(p.patron);
    if (!c.ok) return { falla: c.motivo };
    const copias = c.copias.filter((_, k) => k > 0 && !p.saltadas?.includes(k));
    const cuerpos = (cuerpo: MallaPieza, tipo: 'unir' | 'restar'): Salida => {
      if (!copias.length) return { malla: est.malla };
      const r = repetirEnPieza(est.malla, cuerpo, copias, tipo);
      return r.ok ? { malla: r.malla } : { falla: r.motivo };
    };
    if (p.que === undefined) return cuerpos(est.malla, 'unir');
    if (est.hechos.get(p.que)?.estado.estado !== 'bien') return { perdido: MOTIVOS_PASO.repite, por: p.que };
    const que = this.alDia(est, this.porId.get(p.que)!);
    if (que.tipo === 'girar') {
      const g = girarPerfil(que);
      if (!g.ok) return { falla: g.motivo };
      if (que.como !== 'intersecar') return cuerpos(g.malla, que.como ?? 'unir');
      let malla = est.malla;
      for (const x of copias) {
        const r = operarBooleana(malla, { tipo: 'intersecar', otra: mallaEnCopia(g.malla, x) });
        if (!r.ok) return { falla: r.motivo };
        malla = r.malla;
      }
      return { malla };
    }
    const nada = { perdido: que.tipo === 'bisel' || que.tipo === 'bucle' ? MOTIVOS_PASO.aristaCopia : MOTIVOS_PASO.caraCopia };
    const lugares = (m: MallaPieza, refs: readonly ReferenciaPaso[]): Lugar[] | null => {
      const l = refs.map((r) => buscar(m, r as ReferenciaPaso, est.origen, this.orden)?.lugar);
      return l.every((x) => x !== undefined) ? (l as Lugar[]) : null;
    };
    if (que.tipo === 'bisel') {
      // Todos los bordes de una vez: donde se juntan los de dos copias, la esquina sale a inglete.
      if (!copias.length) return { malla: est.malla };
      const l = lugares(est.malla, copias.flatMap((x) => referenciasDe(enSuCopia(que, x))));
      if (!l) return nada;
      const r = operar(est.malla, que, l);
      return r.ok ? { malla: r.malla } : { falla: r.motivo };
    }
    // Las caras de cada copia se buscan antes de hacer ninguna: una copia puede agrandar la cara de otra. Si una ya no está al llegar a ella, se busca otra vez.
    const suyos = copias.map((x) => enSuCopia(que, x));
    const buscados = suyos.map((s) => lugares(est.malla, referenciasDe(s)));
    let malla = est.malla;
    for (const [k, x] of copias.entries()) {
      const suyo = suyos[k]!;
      const ids = new Set(malla.caras.map((c) => c.id));
      const antes = buscados[k];
      const l = antes?.every((y) => y.arista === undefined && y.caras.every((c) => ids.has(c))) ? antes : lugares(malla, referenciasDe(suyo));
      if (!l) return nada;
      const r = operar(malla, suyo, l);
      if (!r.ok) return { falla: `la copia ${c.copias.indexOf(x) + 1} de ${c.copias.length} no se puede: ${r.motivo}` };
      malla = r.malla;
    }
    return { malla };
  }

  /** Dibujos seguidos (y copias de dibujos, y pasos apagados entre ellos): se marcan juntos. */
  private dibujos(est: Estado, grupo: readonly PasoPieza[]): Estado | FallaPasos {
    const hechos = new Map(est.hechos);
    const perder = (p: PasoPieza, motivo: string, por?: string) => void hechos.set(p.id, { estado: { id: p.id, estado: 'perdido', motivo, ...(por !== undefined ? { por } : {}) } });
    for (const p of grupo) if (p.apagado) hechos.set(p.id, { estado: { id: p.id, estado: 'apagado' } });
    const puestos = this.sobreSuCara(est, grupo);

    for (;;) {
      const rasgos: Rasgo[] = [];
      const de = new Map<string, PasoPieza>();
      for (const p of grupo) {
        if (hechos.has(p.id)) continue;
        if (p.tipo === 'dibujo') {
          rasgos.push({ ...p.rasgo, plano: puestos.get(p.id)!.plano });
          de.set(p.id, p);
          continue;
        }
        const r = p as Extract<PasoPieza, { tipo: 'repetir' }>;
        const mal = hechos.get(r.que!)?.estado;
        if (mal && mal.estado !== 'bien') {
          perder(p, MOTIVOS_PASO.repite, r.que);
          continue;
        }
        const que = this.porId.get(r.que!) as Extract<PasoPieza, { tipo: 'dibujo' }>;
        const original = rasgos.find((x) => x.id === que.id) ?? (this.alDia(est, que) as typeof que).rasgo;
        const c = copiasDe(r.patron);
        const otros = rasgos.filter((x) => x.id !== que.id);
        const copias = c.ok ? c.copias.filter((_, k) => k === 0 || !r.saltadas?.includes(k)) : [];
        const rep = !c.ok ? c : copias.length < 2 ? { ok: true as const, lista: [], nuevos: [] } : repetirRasgo([...otros, original], que.id, copias);
        if (!rep.ok) {
          if (!this.saltar) return { ok: false, paso: p.id, motivo: rep.motivo };
          perder(p, rep.motivo);
          continue;
        }
        for (const x of rep.lista.slice(-rep.nuevos.length || Infinity)) {
          let k = 1;
          while (de.has(`_${k}`) || this.porId.has(`_${k}`)) k++;
          const id = `_${k}`;
          rasgos.push({ ...x, id });
          de.set(id, p);
        }
      }
      if (!rasgos.length) return { ...est, hechos };
      const r = rehacerRasgos(est.malla, rasgos, { topeTriangulos: this.tope, sinCulpable: this.sinCulpable && !this.saltar });
      if (r.ok) {
        for (const p of new Set(de.values())) hechos.set(p.id, { estado: { id: p.id, estado: 'bien' }, ...(puestos.has(p.id) ? { puesto: puestos.get(p.id)! } : {}) });
        const pasoDe = (id: string) => de.get(id)!.id;
        return { malla: r.malla, origen: origenDespues(est.malla, est.origen, r.malla, pasoEnPunto(rasgos, pasoDe)), hechos };
      }
      const p = de.get(r.rasgo ?? rasgos.at(-1)!.id)!;
      if (r.sinCara) perder(p, p.tipo === 'repetir' ? MOTIVOS_PASO.caraCopia : MOTIVOS_PASO.cara, p.tipo === 'dibujo' ? this.pisoDe(p) : undefined);
      else if (this.saltar) perder(p, r.motivo);
      else return { ok: false, paso: p.id, motivo: r.motivo };
    }
  }

  /** El paso que hizo la cara de un dibujo perdido: el dibujo en cuyo piso está o, si no, el que dice el paso. */
  private pisoDe(p: Extract<PasoPieza, { tipo: 'dibujo' }>): string | undefined {
    const i = this.orden.get(p.id)!;
    for (let k = i - 1; k >= 0; k--) {
      const x = this.lista[k]!;
      if (x.tipo === 'dibujo' && encimaDe([x.rasgo, p.rasgo], x.id).has(p.id)) return x.id;
    }
    return this.por(p.de, i).por;
  }

  /**
   * Dónde queda cada dibujo de una tanda. Si la cara que nombra se corrió a lo largo de su normal (se alargó lo que la sostiene), el dibujo se va con ella, y los de su piso con él. Uno que no nombra
   * su cara la aprende aquí. Los que están sobre otro de la misma tanda siguen a ese.
   */
  private sobreSuCara(est: Estado, grupo: readonly PasoPieza[]): Map<string, { caraMalla?: number; de?: string; plano: PlanoCara }> {
    const dibujos = grupo.filter((p): p is Extract<PasoPieza, { tipo: 'dibujo' }> => p.tipo === 'dibujo');
    const rasgos = dibujos.map((p) => p.rasgo);
    const out = new Map<string, { caraMalla?: number; de?: string; plano: PlanoCara }>();
    for (const p of dibujos) {
      if (out.has(p.id)) continue;
      const { plano } = p.rasgo;
      const encima = encimaDe(rasgos, p.id);
      const ref: ReferenciaPaso = { clase: 'cara', puntoMm: plano.origenMm, direccion: plano.normal, entera: true, ...(p.caraMalla !== undefined ? { caraMalla: p.caraMalla } : {}), ...(p.de !== undefined ? { de: p.de } : {}) };
      const h = buscar(est.malla, ref, est.origen, this.orden, (x) => this.porId.get(x)?.tipo);
      const cara = h ? { caraMalla: h.ref.caraMalla!, ...(h.ref.de !== undefined ? { de: h.ref.de } : {}) } : { ...(p.caraMalla !== undefined ? { caraMalla: p.caraMalla } : {}), ...(p.de !== undefined ? { de: p.de } : {}) };
      const alto = h ? dot(sub(h.lugar.centro, plano.origenMm), plano.normal) : 0;
      const corre = Math.abs(alto) > PLANO_MM && dot(h!.lugar.dir, plano.normal) > 1 - 1e-6 ? alto : 0;
      const mover = (x: PlanoCara): PlanoCara => (corre ? { ...x, origenMm: x.origenMm.map((v, k) => v + plano.normal[k]! * corre) as Vec3 } : x);
      out.set(p.id, { ...cara, plano: mover(plano) });
      for (const q of dibujos) if (encima.has(q.id) && !out.has(q.id)) out.set(q.id, { ...(q.caraMalla !== undefined ? { caraMalla: q.caraMalla } : {}), ...(q.de !== undefined ? { de: q.de } : {}), plano: mover(q.rasgo.plano) });
    }
    return out;
  }

  /** La pieza después de un grupo de pasos: una tanda de dibujos, o uno solo de los demás. */
  grupo(est: Estado, grupo: readonly PasoPieza[]): Estado | FallaPasos {
    const p = grupo[0]!;
    if (vaDeDibujo(p, this.porId)) return this.dibujos(est, grupo);
    let s = this.uno(est, p, this.orden.get(p.id)!);
    if ('malla' in s) {
      const n = triangulosDeMalla(s.malla);
      const que = p.tipo === 'repetir' && p.que !== undefined ? this.porId.get(p.que)! : p;
      const v = s.malla === est.malla || SE_REVISA.has(que.tipo) ? { ok: true as const } : validarMalla(s.malla);
      if (n > this.tope) s = { falla: `la pieza tendría ${n} triángulos y el tope es ${this.tope}` };
      else if (!v.ok) s = { falla: v.motivo };
      else if (s.malla !== est.malla && estaDoblada(s.malla)) s = { falla: MOTIVO_DOBLADA };
    }
    if ('falla' in s) {
      if (!this.saltar) return { ok: false, paso: p.id, motivo: s.falla };
      s = { perdido: s.falla };
    }
    const hechos = new Map(est.hechos);
    if ('perdido' in s) {
      hechos.set(p.id, { estado: { id: p.id, estado: 'perdido', motivo: s.perdido, ...(s.por !== undefined ? { por: s.por } : {}) } });
      return { ...est, hechos };
    }
    hechos.set(p.id, { estado: { id: p.id, estado: 'bien' }, ...(s.puesto ? { puesto: s.puesto } : {}) });
    if (s.malla === est.malla) return { ...est, hechos };
    // Los convexos de antes ya no son los de esta forma; un «Bucle» solo parte caras.
    const { convexos: _c, choqueAproximado: _a, ...sola } = s.malla;
    const malla: MallaPieza = p.tipo === 'bucle' && est.malla.convexos ? { ...sola, convexos: est.malla.convexos, ...(est.malla.choqueAproximado ? { choqueAproximado: true as const } : {}) } : sola;
    const origen = p.tipo === 'girar' && !p.como ? todoDe(malla, p.id) : origenDespues(est.malla, est.origen, malla, () => p.id);
    return { malla, origen, hechos };
  }
}


/** Las caras y los bordes que nombra un paso. Un dibujo no lleva: su cara es su plano. Pura. */
export function referenciasDe(p: PasoPieza): readonly ReferenciaPaso[] {
  switch (p.tipo) {
    case 'extruir':
      return p.caras;
    case 'bisel':
      return p.aristas;
    case 'bucle':
      return [p.arista];
    case 'vaciar':
      return p.abiertas;
    default:
      return [];
  }
}

function puestoDe(p: PasoPieza, refs: ReferenciaPaso[]): Puesto {
  if (p.tipo === 'extruir') return { caras: refs };
  if (p.tipo === 'bisel') return { aristas: refs };
  if (p.tipo === 'bucle') return { arista: refs[0]! };
  return { abiertas: refs };
}

function ponerAlDia(p: PasoPieza, h: Hecho | undefined): PasoPieza {
  if (!h?.puesto) return p;
  if (p.tipo !== 'dibujo') return { ...p, ...h.puesto } as PasoPieza;
  const { plano, ...cara } = h.puesto as Extract<Puesto, { plano: PlanoCara }>;
  const { de: _de, ...resto } = p as typeof p & { de?: string };
  return { ...resto, ...cara, rasgo: plano === p.rasgo.plano ? p.rasgo : { ...p.rasgo, plano } } as PasoPieza;
}

/** El paso llevado a una de sus copias: sin ids, que son los del original. */
function enSuCopia(p: PasoPieza, c: Copia): PasoPieza {
  const giro = { giro: c.giro, mover: [0, 0, 0] as Vec3 };
  const ref = (r: ReferenciaPaso): ReferenciaPaso => ({ clase: r.clase, puntoMm: enCopia(c, r.puntoMm), direccion: unitario(enCopia(giro, r.direccion!)), ...(r.entera ? { entera: true as const } : {}) });
  if (p.tipo === 'corte') return { ...p, puntoMm: enCopia(c, p.puntoMm), normal: enCopia(giro, p.normal) };
  const refs = referenciasDe(p);
  return refs.length ? ({ ...p, ...puestoDe(p, refs.map(ref)) } as PasoPieza) : p;
}

/** La operación de un paso sobre las caras o los bordes que nombra, ya encontrados. */
function operar(m: MallaPieza, p: PasoPieza, l: readonly Lugar[]): ResultadoOperacion {
  switch (p.tipo) {
    case 'extruir':
      return extruir(m, { caras: [...new Set(l.flatMap((x) => x.caras))], distanciaMm: p.distanciaMm, ...(p.atravesar ? { atravesar: true as const } : {}), ...(p.margenMm !== undefined ? { margenMm: p.margenMm } : {}) });
    case 'bisel':
      return biselarPartida(m, { aristas: [...new Set(l.map((x) => x.arista!))], anchoMm: p.anchoMm, segmentos: p.segmentos });
    case 'corte':
      return cortarPorPlano(m, { puntoMm: p.puntoMm, normal: p.normal });
    case 'bucle': {
      const alReves = dot(l[0]!.dir, p.arista.direccion ?? l[0]!.dir) < 0;
      return cortarBucle(m, { arista: l[0]!.arista!, cortes: p.cortes, ...(p.dondePct !== undefined ? { dondePct: alReves ? 100 - p.dondePct : p.dondePct } : {}) });
    }
    case 'girar':
      return p.como ? girarEnPieza(m, { ...p, tipo: p.como }) : girarPerfil(p);
    case 'vaciar':
      return vaciar(m, { abiertas: [...new Set(l.map((x) => x.caras[0]!))], espesorMm: p.espesorMm });
    default:
      throw new Error('ese paso no va por aquí');
  }
}

/** Un paso escrito para la clave de la caché. Las cotas no cambian la malla. */
const escrito = (ps: readonly PasoPieza[]): string => JSON.stringify(ps, (k, v: unknown) => (k === 'cotas' ? undefined : v));

/** Los pasos, uno tras otro. */
export function correr(base: MallaPieza, todos: readonly PasoPieza[], o: OpcionesRehacer = {}): { ok: true; estado: Estado; lista: readonly PasoPieza[] } | FallaPasos {
  if (todos.length > MAX_PASOS_POR_PIEZA) return { ok: false, paso: todos[MAX_PASOS_POR_PIEZA]!.id, motivo: `una pieza lleva hasta ${MAX_PASOS_POR_PIEZA} pasos` };
  for (const [i, p] of todos.entries()) {
    const mal = problemaDePaso(p, todos.slice(0, i));
    if (mal) return { ok: false, paso: String(p.id), motivo: `el paso ${mal}` };
  }
  const fin = o.hasta === undefined ? todos.length : todos.findIndex((p) => p.id === o.hasta) + 1;
  if (o.hasta !== undefined && fin === 0) return { ok: false, paso: o.hasta, motivo: 'ese paso no está' };
  const lista = todos.slice(0, fin);
  const tope = o.topeTriangulos ?? TOPE_TRIANGULOS_MALLA;
  const c = new Corrida(lista, tope, o.alFallar === 'saltar', o.sinCulpable);
  let est: Estado = { malla: base, origen: SIN_ORIGEN, hechos: new Map() };
  const { cache } = o;
  let clave = cache ? resumen([huellaDeMalla(base), tope, o.alFallar === 'saltar', base.choqueAproximado === true, resumen(JSON.stringify(base.convexos ?? null))].join()) : '';
  // La lista que devuelve lleva las caras al día: con su clave también se encuentra, y el cambio siguiente ya no rehace nada de antes.
  let claveAlDia = clave;
  for (let i = 0; i < lista.length; ) {
    let j = i + 1;
    if (vaDeDibujo(lista[i]!, c.porId)) while (j < lista.length && vaDeDibujo(lista[j]!, c.porId)) j++;
    const grupo = lista.slice(i, j);
    if (cache) clave = resumen(clave + escrito(grupo));
    let sigue: Estado | FallaPasos | undefined = cache?.leer(clave);
    if (!sigue) {
      sigue = c.grupo(est, grupo);
      if ('ok' in sigue) return sigue;
      cache?.guardar(clave, sigue);
    }
    est = sigue;
    if (cache) {
      claveAlDia = resumen(claveAlDia + escrito(grupo.map((p) => ponerAlDia(p, est.hechos.get(p.id)))));
      if (claveAlDia !== clave) cache.guardar(claveAlDia, est);
    }
    i = j;
  }
  return { ok: true, estado: est, lista };
}

/**
 * La malla que dejan unos pasos sobre una forma de partida, y cómo quedó cada uno. La misma lista da siempre la misma malla con los mismos ids, con caché o sin ella. No cambia sus entradas. Pura.
 */
export function rehacerPasos(base: MallaPieza, lista: readonly PasoPieza[], opciones: OpcionesRehacer = {}): ResultadoRehacer {
  const r = correr(base, lista, opciones);
  if (!r.ok) return r;
  const { malla, hechos } = r.estado;
  return {
    ok: true,
    // Otro objeto: ponerle los convexos no toca la que guarda la caché.
    malla: { ...malla },
    estados: r.lista.map((p) => hechos.get(p.id)!.estado),
    lista: lista.map((p) => ponerAlDia(p, hechos.get(p.id))),
    volumenMm3: volumenMallaMm3(malla),
    triangulos: triangulosDeMalla(malla),
  };
}
