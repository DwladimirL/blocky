// Nodo `rasgos-pieza` (D-142, D-143, F16 · BL-T16-RASGOS): de la forma de partida y la lista de rasgos a la malla. La lista se rehace entera cada vez, así que
// cambiar o borrar un rasgo da la misma malla que haberla dibujado así desde el comienzo. Los dibujos de una misma cara se marcan juntos (`marcarRegion`); lo que
// se sale de la cara va al CSG. Si algo no cabe, se nombra el rasgo y la pieza queda como estaba: nada de aquí cambia sus entradas. Puro.
import type { DefinicionPieza } from '../../../contratos/catalogo';
import type { Vec3 } from '../../../contratos/comunes';
import type { MallaPieza } from '../../../contratos/malla';
import { COORDENADA_MAX_MM, triangulosDeMalla, validarMalla, volumenMallaMm3 } from '../../../contratos/malla';
import type { ContornoPendiente, PlanoCara, PuntoCara, Rasgo, RasgosPieza, RechazoDibujo } from '../../../contratos/rasgos';
import { HONDO_SIN_CHOQUE_MM, MAX_RASGOS_POR_PIEZA, huellaDeMalla, nombreDeRasgo, problemaDeRasgo } from '../../../contratos/rasgos';
import type { PiezaColocada } from '../../../contratos/vehiculo';
import { poligono, type Poligono } from '../../parametricas/csg';
import { AVISO_PASO_A_MALLA, MOTIVOS_A_MALLA, aMalla } from '../nucleo/convertir';
import { TOPE_TRIANGULOS_MALLA } from '../nucleo/topes';
import { booleanaConSolido, trianguloPlano } from '../operaciones/booleanas';
import { Reticula, celdasDe, partirCruces, type Cadena } from './arreglo';
import { type Region, Trabajo, cross, dot, regionDe, unitario } from './cara';
import { contornosDeRasgo, ejeVDe, medidasDeForma, puntoDeCara, puntoEnCara } from './formas';
import { OTROS_REPARTOS, REPARTO, type FallaMarca, type Marca, type Reparto, alcance, dentroDe, esPlana, hondoDisponible, marcarRegion } from './marcar';

export type FallaRasgos = FallaMarca;
export type ResultadoRasgos =
  | { ok: true; malla: MallaPieza; volumenMm3: number; triangulos: number; /** Los que se salieron de su cara y se tallaron con el CSG. */ porCsg: string[] }
  | FallaRasgos;

/** Un dibujo a esta distancia o menos del plano de una región es de esa cara (mm). */
const LEJOS_DEL_PLANO_MM = 0.95;

/** Las vueltas de un dibujo en el marco de la pieza, en mm con decimales (con lo de adentro a la izquierda): lo que pinta la vista previa. Pura. */
export function contornosEnPieza(r: ContornoPendiente | Rasgo, alturaMm = 0): Vec3[][] {
  return contornosDeRasgo(r).map((v) => v.map((p) => puntoDeCara(r.plano, p, alturaMm)));
}

const marcaDe = (r: Rasgo): Marca => ({
  id: r.id,
  vueltas: contornosEnPieza(r),
  hondoMm: Math.sign(r.hondoMm) * Math.max(1, Math.round(Math.abs(r.hondoMm))),
  atravesar: r.atravesar === true,
});

/** Busca regiones planas, sin repetir el trabajo mientras la malla no cambie. */
class Buscador {
  private readonly porPlano = new Map<string, Region[]>();
  constructor(private readonly t: Trabajo) {}
  /** Las regiones que están en ese plano y miran como él. */
  private enPlano(p: PlanoCara): Region[] {
    const n = unitario(p.normal);
    const d = dot(n, p.origenMm);
    const k = [...n, d].map((x) => x.toFixed(3)).join();
    let l = this.porPlano.get(k);
    if (l) return l;
    this.porPlano.set(k, (l = []));
    const vistas = new Set<number>();
    for (const [id, v] of this.t.caras) {
      if (vistas.has(id)) continue;
      if (v.some((i) => Math.abs(dot(n, this.t.pos.get(i)!) - d) > LEJOS_DEL_PLANO_MM + 0.75)) continue;
      const m = this.t.normal(id);
      if (dot(m, n) <= 0.35 * Math.hypot(...m)) continue;
      const r = regionDe(this.t, id);
      for (const c of r.caras) vistas.add(c);
      if (dot(r.n, n) < 0.998 || Math.abs(dot(r.n, p.origenMm) - r.d) > LEJOS_DEL_PLANO_MM) continue;
      l.push(r);
    }
    // Una astilla puede dar otra vez la región de su vecina: queda la más grande de las que comparten caras.
    l.sort((a, b) => b.areaMm2 - a.areaMm2);
    const duena = new Set<number>();
    for (const r of [...l]) {
      if ([...r.caras].some((c) => duena.has(c))) l.splice(l.indexOf(r), 1);
      else for (const c of r.caras) duena.add(c);
    }
    return l;
  }
  /** La cara donde está un dibujo: la que tiene más puntos de su contorno; si ninguno, la que él rodea. */
  de(r: Rasgo): Region | null {
    const vueltas = contornosDeRasgo(r);
    let mejor: Region | null = null;
    let puntos = 0;
    for (const q of this.enPlano(r.plano)) {
      const borde = q.borde.map(([a, b]) => [puntoEnCara(r.plano, this.t.pos.get(a)!).uv, puntoEnCara(r.plano, this.t.pos.get(b)!).uv] as const);
      const dentro = ([x, y]: PuntoCara) => {
        let w = 0;
        for (const [a, b] of borde)
          if (a[1] <= y !== b[1] <= y) {
            const s = (b[0] - a[0]) * (y - a[1]) - (x - a[0]) * (b[1] - a[1]);
            if (b[1] > a[1] && s > 0) w++;
            else if (b[1] < a[1] && s < 0) w--;
          }
        return w !== 0;
      };
      let k = 0;
      for (const v of vueltas) for (const p of v) if (dentro(p)) k++;
      if (k === 0 && borde.some(([a]) => dentroDe(vueltas, a))) k = 0.5;
      if (k > puntos) (puntos = k), (mejor = q);
    }
    return mejor;
  }
}

/** ¿Es el dibujo más grande que su cara? Compara la medida que se pide con la caja de la cara, girada como el dibujo. */
function noCabe(t: Trabajo, r: Region, x: Rasgo): FallaRasgos | null {
  const g = (x.giroGrados * Math.PI) / 180;
  const V = ejeVDe(x.plano);
  const eje = (c: number, s: number): Vec3 => [0, 1, 2].map((i) => x.plano.ejeU[i]! * c + V[i]! * s) as Vec3;
  const m = medidasDeForma(x.forma);
  for (const [e, medidaMm] of [
    [eje(Math.cos(g), Math.sin(g)), m.anchoMm],
    [eje(-Math.sin(g), Math.cos(g)), m.altoMm],
  ] as const) {
    let [lo, hi] = [Infinity, -Infinity];
    for (const [a] of r.borde) {
      const h = dot(e, t.pos.get(a)!);
      lo = Math.min(lo, h);
      hi = Math.max(hi, h);
    }
    const maximaMm = Math.round(hi - lo);
    if (medidaMm > maximaMm + 1)
      return { ok: false, rasgo: x.id, motivo: `no cabe: mide ${Math.round(medidaMm)} mm y la cara, ${maximaMm} mm`, rechazo: { codigo: 'no-cabe', medidaMm, maximaMm } };
  }
  return null;
}

/** El prisma de un dibujo como sólido del CSG, en m, de `desde` a `hasta` mm sobre la cara (`desde` < `hasta`). Con `k` pasos por mm y corrido `corre` mm. */
function prismaDe(r: Region, m: Marca, desde: number, hasta: number, k: number, corre: PuntoCara): Poligono[] {
  const U = unitario(cross(Math.abs(r.n[1]) > 0.9 ? [0, 0, 1] : [0, 1, 0], r.n));
  const V = cross(r.n, U);
  const ret = new Reticula();
  const cadenas: Cadena[] = m.vueltas.map((v) => {
    const ids = v.map((p) => ret.punto(Math.round((dot(U, p) + corre[0]) * k) || 0, Math.round((dot(V, p) + corre[1]) * k) || 0));
    return { fuente: 0, v: [...ids, ids[0]!] };
  });
  const c = partirCruces(ret, cadenas) ? celdasDe(ret, cadenas) : null;
  if (!c) return [];
  const en = (i: number, h: number): Vec3 => [0, 1, 2].map((e) => (U[e]! * (ret.xs[i]! / k) + V[e]! * (ret.ys[i]! / k) + r.n[e]! * (r.d + h)) / 1000) as Vec3;
  const out: (Poligono | null)[] = [];
  const dentro = (x: number) => (c.vueltas[c.deTri[x]!]!.get(0) ?? 0) > 0;
  for (let x = 0; x < c.deTri.length; x++) {
    if (!dentro(x)) continue;
    const [a, b, d] = [c.t.v[3 * x]!, c.t.v[3 * x + 1]!, c.t.v[3 * x + 2]!];
    out.push(poligono([en(a, hasta), en(b, hasta), en(d, hasta)]), poligono([en(d, desde), en(b, desde), en(a, desde)]));
    for (let i = 0; i < 3; i++) {
      if (dentro(c.t.vecino[3 * x + i]!)) continue;
      const [p, q] = [c.t.v[3 * x + i]!, c.t.v[3 * x + ((i + 1) % 3)]!];
      out.push(poligono([en(p, desde), en(q, desde), en(q, hasta), en(p, hasta)]));
    }
  }
  return out.filter((p): p is Poligono => p !== null);
}

/**
 * La malla con las caras que no son planas del todo en triángulos. En una cara inclinada los vértices en mm enteros se salen hasta medio mm de su plano, y el CSG,
 * que corta por planos exactos, dejaba el resultado abierto.
 */
function sinTorcidas(m: MallaPieza): MallaPieza {
  const pos = new Map(m.vertices.map((v) => [v.id, v.p as Vec3]));
  let siguienteId = m.siguienteId;
  const caras = m.caras.flatMap((c) => {
    const ps = c.v.map((i) => pos.get(i)!);
    if (esPlana(ps, 0.005)) return [c];
    const de = new Map(c.v.map((i) => [pos.get(i)!.join(), i]));
    return trianguloPlano(ps).map((t) => ({ ...c, id: siguienteId++, v: t.map((p) => de.get(p.join())!) }));
  });
  return caras.length === m.caras.length ? m : { ...m, caras, siguienteId };
}

/** Cómo se prueba el prisma en el CSG: pasos por mm de su contorno, y cuánto se corre (mm). */
const INTENTOS_CSG: readonly (readonly [number, PuntoCara])[] = [
  [100, [0, 0]],
  [1, [0, 0]],
  [100, [0.37, 0.23]],
  [100, [-0.41, 0.31]],
  [1, [0.5, 0.5]],
  [100, [0.19, -0.47]],
];

/** Talla con el CSG un dibujo que se sale de su cara (D-142). */
function conCsg(malla: MallaPieza, t: Trabajo, r: Region, m: Marca): { ok: true; malla: MallaPieza } | FallaRasgos {
  const { abajo, arriba } = alcance(t, r, m.vueltas, { sinParedes: true });
  let tramo: [number, number];
  if (m.hondoMm < 0) {
    const maximaMm = Math.floor(arriba);
    if (arriba + m.hondoMm < 0) return { ok: false, rasgo: m.id, motivo: `no cabe tan alto: choca con otra parte de la pieza a ${maximaMm} mm`, rechazo: { codigo: 'no-cabe', medidaMm: -m.hondoMm, maximaMm } };
    tramo = [-1, -m.hondoMm];
  } else if (m.atravesar) {
    // De lado a lado: hasta pasar lo más lejano de la pieza.
    let fondo = 0;
    for (const p of t.pos.values()) fondo = Math.min(fondo, dot(r.n, p) - r.d);
    tramo = [fondo - 1, 1];
  } else {
    const quedanMm = -abajo - m.hondoMm;
    if (quedanMm < 1 - 1e-6) return { ok: false, rasgo: m.id, motivo: `con ese hondo la pared quedaría en ${Math.max(0, Math.floor(quedanMm))} mm: aquí hay ${Math.floor(-abajo)} mm de fondo`, rechazo: { codigo: 'pared', quedanMm: Math.max(0, quedanMm) } };
    tramo = [-m.hondoMm, 1];
  }
  // El CSG falla según cómo caen los cortes al redondear a mm: se prueba con el dibujo corrido unas décimas antes de rendirse.
  let falla = '';
  const base = sinTorcidas(malla);
  for (const [k, corre] of INTENTOS_CSG) {
    const res = booleanaConSolido(base, m.hondoMm < 0 ? 'unir' : 'restar', prismaDe(r, m, ...tramo, k, corre));
    if (res.ok) return { ok: true, malla: res.malla };
    falla ||= res.motivo;
  }
  return { ok: false, rasgo: m.id, motivo: `se sale de la cara y no se pudo tallar ahí: ${falla}` };
}

/** La malla sin validar, o el primer rasgo que no se deja. */
function aplicarLista(base: MallaPieza, lista: readonly Rasgo[], reparto: Reparto, csgPrimero: boolean): { ok: true; malla: MallaPieza; porCsg: string[] } | (FallaRasgos & { csg?: true }) {
  let t = new Trabajo(base);
  const porCsg: string[] = [];
  let quedan = [...lista];
  while (quedan.length) {
    const buscar = new Buscador(t);
    const primero = quedan[0]!;
    const region = buscar.de(primero);
    if (!region) return { ok: false, rasgo: primero.id, motivo: 'ya no está sobre una cara de la pieza', sinCara: true };
    const grupo = quedan.filter((x) => x === primero || (dot(x.plano.normal, region.n) > 0.99 && buscar.de(x) === region));
    quedan = quedan.filter((x) => !grupo.includes(x));
    for (const x of grupo) {
      const mal = noCabe(t, region, x);
      if (mal) return mal;
    }
    let marcas = grupo.map(marcaDe);
    const alCsg: Marca[] = [];
    while (marcas.length) {
      const r = marcarRegion(t, region, marcas, reparto);
      if (!r.ok) return r;
      if (r.fuera.length === 0) break;
      alCsg.push(...marcas.filter((m) => r.fuera.includes(m.id)));
      marcas = marcas.filter((m) => !r.fuera.includes(m.id));
      // El CSG va primero, con la cara todavía limpia, y lo demás se marca en lo que quede de ella.
      if (csgPrimero) break;
    }
    alCsg.sort((a, b) => grupo.findIndex((x) => x.id === a.id) - grupo.findIndex((x) => x.id === b.id));
    for (const m of alCsg) {
      const r = conCsg(t.malla(), t, region, m);
      if (!r.ok) return { ...r, csg: true };
      t = new Trabajo(r.malla);
      porCsg.push(m.id);
    }
    if (csgPrimero && alCsg.length) quedan = [...grupo.filter((x) => marcas.some((m) => m.id === x.id)), ...quedan];
  }
  return { ok: true, malla: t.malla(), porCsg };
}

/**
 * La malla que dejan unos rasgos sobre una forma de partida, validada (cerrada, en un trozo, sin cruces y bajo el tope de triángulos), o qué rasgo no cabe y por
 * qué (con `sinCulpable` no busca cuál: cuesta varias veces rehacerla). No cambia sus entradas; la misma lista da siempre la misma malla, con los mismos ids. Pura.
 */
export function rehacerRasgos(base: MallaPieza, lista: readonly Rasgo[], opciones: { topeTriangulos?: number; sinCulpable?: boolean } = {}): ResultadoRasgos {
  const tope = opciones.topeTriangulos ?? TOPE_TRIANGULOS_MALLA;
  if (lista.length > MAX_RASGOS_POR_PIEZA) return { ok: false, rasgo: lista[MAX_RASGOS_POR_PIEZA]!.id, motivo: `una pieza lleva hasta ${MAX_RASGOS_POR_PIEZA} dibujos` };
  for (const r of lista) {
    const mal = problemaDeRasgo(r);
    if (mal) return { ok: false, rasgo: r.id, motivo: `el dibujo ${mal}` };
  }
  // En una cara inclinada el redondeo a mm puede cruzar la malla consigo misma: se prueban otros repartos antes de rendirse. Si lo que falla es el CSG, el otro
  // orden: primero lo que se marca y después lo que se sale.
  const intentar = (k: number): ResultadoRasgos => {
    const r = intentarCon(k, REPARTO, true);
    if (r.ok) return r;
    if (r.csg && k > 1) {
      const otro = intentarCon(k, REPARTO, false);
      if (otro.ok) return otro;
    }
    if (r.redondeo)
      for (const reparto of OTROS_REPARTOS) {
        const otro = intentarCon(k, reparto, true);
        if (otro.ok) return otro;
      }
    const { redondeo: _r, csg: _c, ...falla } = r;
    return falla;
  };
  const intentarCon = (k: number, reparto: Reparto, csgPrimero: boolean): Exclude<ResultadoRasgos, FallaRasgos> | (FallaRasgos & { redondeo?: true; csg?: true }) => {
    const r = aplicarLista(base, lista.slice(0, k), reparto, csgPrimero);
    if (!r.ok) return r;
    const triangulos = triangulosDeMalla(r.malla);
    const ultimo = lista[k - 1]?.id;
    const de = ultimo === undefined ? {} : { rasgo: ultimo };
    if (triangulos > tope) return { ok: false, ...de, motivo: `la pieza tendría ${triangulos} triángulos y el tope es ${tope}: usa menos dibujos o formas más simples`, rechazo: { codigo: 'tope', triangulos } };
    if (r.malla.vertices.some((v) => v.p.some((x) => Math.abs(x) > COORDENADA_MAX_MM))) return { ok: false, ...de, motivo: 'se sale del tamaño máximo de una pieza' };
    const v = validarMalla(r.malla);
    if (!v.ok) return { ok: false, ...de, motivo: v.problema === 'partida' ? 'dejaría un trozo suelto de la pieza' : `no se pudo tallar ahí: ${v.motivo}`, ...(v.problema === 'partida' ? {} : { redondeo: true as const }) };
    if (lista.slice(0, k).every((x) => !cambiaElChoque(x)) && base.convexos) {
      r.malla.convexos = structuredClone(base.convexos);
      if (base.choqueAproximado) r.malla.choqueAproximado = true;
    }
    return { ok: true, malla: r.malla, volumenMm3: v.volumenMm3, triangulos: v.triangulos, porCsg: r.porCsg };
  };
  const todo = intentar(lista.length);
  if (todo.ok || lista.length < 2 || opciones.sinCulpable) return todo;
  // ¿Cuál es? El primero con el que la lista deja de servir (búsqueda binaria).
  let [bien, mal, falla] = [0, lista.length, todo as FallaRasgos];
  while (mal - bien > 1) {
    const k = (bien + mal) >> 1;
    const r = intentar(k);
    if (r.ok) bien = k;
    else (mal = k), (falla = r);
  }
  return { ...falla, rasgo: falla.rasgo ?? lista[mal - 1]!.id };
}

/** ¿Hay que calcular otra vez los convexos por este rasgo? Un grabado de `HONDO_SIN_CHOQUE_MM` o menos conserva los de la forma de partida. Pura. */
export function cambiaElChoque(r: Pick<Rasgo, 'hondoMm' | 'atravesar'>): boolean {
  return r.atravesar === true || Math.abs(r.hondoMm) > HONDO_SIN_CHOQUE_MM;
}

// — La pieza —

/**
 * La forma de la que parten los dibujos de una pieza: la que guarda su receta; si no tiene receta pero sí malla, esa malla (`guardar`: hay que llevarla en
 * `rasgos.base`); si no, la de fábrica en malla. Una pieza que funciona no se dibuja. Pura.
 */
export function formaDePartida(pieza: PiezaColocada, def: DefinicionPieza | undefined): { ok: true; base: MallaPieza; guardar: boolean } | FallaRasgos {
  const receta = rasgosVigentes(pieza);
  if (receta?.base) return { ok: true, base: receta.base, guardar: true };
  if (!receta && pieza.malla) return { ok: true, base: pieza.malla, guardar: true };
  const { malla: _malla, ...sinMalla } = pieza;
  const r = aMalla(sinMalla, def);
  if (r.ok) return { ok: true, base: r.malla, guardar: false };
  return { ok: false, motivo: r.motivo, ...(r.motivo === MOTIVOS_A_MALLA.funciona ? { rechazo: { codigo: 'no-moldeable' } as RechazoDibujo } : {}) };
}

/** La receta de una pieza si todavía dice cómo se hizo su malla (la huella coincide); si no, null: sus dibujos ya son parte de la forma. Pura. */
export function rasgosVigentes(pieza: Pick<PiezaColocada, 'malla' | 'rasgos'>): RasgosPieza | null {
  return pieza.rasgos && pieza.malla && pieza.rasgos.huella === huellaDeMalla(pieza.malla) ? pieza.rasgos : null;
}

export type ResultadoAplicar =
  | {
      ok: true;
      /** Lo que lleva la pieza; ausente = el campo se quita. */
      malla?: MallaPieza;
      rasgos?: RasgosPieza;
      volumenMm3: number;
      triangulos: number;
      porCsg: string[];
      avisos: string[];
      /** El primer dibujo de una pieza que no tenía malla. */
      pasoAMalla?: true;
      /** Faltan los convexos: el choque se calcula aparte. */
      faltaChoque: boolean;
    }
  | FallaRasgos;

/**
 * Le pone a una pieza otra lista de dibujos (con uno más, uno cambiado o uno menos) y devuelve su `malla` y su `rasgos` nuevos. Sin dibujos, la pieza vuelve a su
 * forma de partida. Si uno no cabe, lo nombra. No cambia la pieza. Pura.
 */
export function aplicarRasgos(pieza: PiezaColocada, def: DefinicionPieza | undefined, lista: readonly Rasgo[], opciones: { sinCulpable?: boolean } = {}): ResultadoAplicar {
  const p = formaDePartida(pieza, def);
  if (!p.ok) return p;
  if (lista.length === 0) {
    const comun = { ok: true as const, volumenMm3: volumenMallaMm3(p.base), triangulos: triangulosDeMalla(p.base), porCsg: [], avisos: [] };
    return p.guardar ? { ...comun, malla: structuredClone(p.base), faltaChoque: !p.base.convexos } : { ...comun, faltaChoque: false };
  }
  const r = rehacerRasgos(p.base, lista, opciones);
  if (!r.ok) return r.rasgo ? { ...r, motivo: `${nombreDeRasgo(lista, r.rasgo)}: ${r.motivo}` } : r;
  const rasgos: RasgosPieza = { ...(p.guardar ? { base: structuredClone(p.base) } : {}), lista: structuredClone([...lista]), huella: huellaDeMalla(r.malla) };
  const pasa = !pieza.malla;
  return {
    ok: true,
    malla: r.malla,
    rasgos,
    volumenMm3: r.volumenMm3,
    triangulos: r.triangulos,
    porCsg: r.porCsg,
    avisos: pasa ? [AVISO_PASO_A_MALLA] : [],
    ...(pasa ? { pasoAMalla: true as const } : {}),
    faltaChoque: !r.malla.convexos,
  };
}

// — La lista —

/** Un id libre para un dibujo nuevo. Pura. */
export function idLibre(lista: readonly Rasgo[]): string {
  let k = 1;
  for (const r of lista) {
    const m = /^r(\d+)$/.exec(r.id);
    if (m) k = Math.max(k, Number(m[1]) + 1);
  }
  return `r${k}`;
}

export type CambioRasgo = Partial<Pick<Rasgo, 'centroMm' | 'giroGrados' | 'forma' | 'hondoMm'>> & { atravesar?: boolean };

/** Los dibujos hechos sobre el piso o la tapa de otro (y los de encima de ellos). Pura. */
export function encimaDe(lista: readonly Rasgo[], id: string): Set<string> {
  const out = new Set<string>();
  const cola = [id];
  while (cola.length) {
    const r = lista.find((x) => x.id === cola[0]);
    cola.shift();
    if (!r || r.atravesar) continue;
    const vueltas = contornosDeRasgo(r);
    for (const x of lista) {
      if (x === r || out.has(x.id) || x.id === id || dot(x.plano.normal, r.plano.normal) < 0.99) continue;
      const q = puntoEnCara(r.plano, puntoDeCara(x.plano, x.centroMm));
      if (Math.abs(q.alturaMm + r.hondoMm) > LEJOS_DEL_PLANO_MM || !dentroDe(vueltas, q.uv)) continue;
      out.add(x.id);
      cola.push(x.id);
    }
  }
  return out;
}

/** Lleva los dibujos `ids` con el plano que se movió: lo que estaba en el piso de `antes` queda en el de `despues`. */
function llevar(lista: readonly Rasgo[], ids: ReadonlySet<string>, antes: Rasgo, despues: Rasgo): Rasgo[] {
  if (ids.size === 0) return [...lista];
  const [n, u] = [antes.plano.normal, antes.plano.ejeU];
  const v = ejeVDe(antes.plano);
  const g = ((despues.giroGrados - antes.giroGrados) * Math.PI) / 180;
  const [c, s] = [Math.cos(g), Math.sin(g)];
  const girar = (x: number, y: number): PuntoCara => [x * c - y * s, x * s + y * c];
  const vector = (d: Vec3): Vec3 => {
    const [a, b] = girar(dot(d, u), dot(d, v));
    const h = dot(d, n);
    return unitario([0, 1, 2].map((i) => u[i]! * a + v[i]! * b + n[i]! * h) as Vec3);
  };
  return lista.map((x) => {
    if (!ids.has(x.id)) return x;
    const o = puntoEnCara(antes.plano, x.plano.origenMm);
    const [a, b] = girar(o.uv[0] - antes.centroMm[0], o.uv[1] - antes.centroMm[1]);
    const origenMm = puntoDeCara(antes.plano, [a + despues.centroMm[0], b + despues.centroMm[1]], o.alturaMm + antes.hondoMm - despues.hondoMm);
    return { ...x, plano: { origenMm, normal: x.plano.normal, ejeU: g === 0 ? x.plano.ejeU : vector(x.plano.ejeU) } };
  });
}

/** La lista con un dibujo cambiado (moverlo, agrandarlo, girarlo, cambiarle el hondo). Los que están en su piso se van con él. Pura. */
export function cambiarRasgo(lista: readonly Rasgo[], id: string, cambio: CambioRasgo): Rasgo[] {
  const antes = lista.find((r) => r.id === id);
  if (!antes) return [...lista];
  const { atravesar, ...otros } = cambio;
  const despues: Rasgo = { ...antes, ...otros };
  if (atravesar === true) despues.atravesar = true;
  else if (atravesar === false || despues.hondoMm < 0) delete despues.atravesar;
  return llevar(lista, encimaDe(lista, id), antes, despues).map((r) => (r.id === id ? despues : r));
}

/** La lista sin un dibujo. Los que estaban en su piso quedan sobre la cara. Pura. */
export function borrarRasgo(lista: readonly Rasgo[], id: string): Rasgo[] {
  const antes = lista.find((r) => r.id === id);
  if (!antes) return [...lista];
  return llevar(lista, encimaDe(lista, id), antes, { ...antes, hondoMm: 0 }).filter((r) => r.id !== id);
}

/** Lo que se aparta de un dibujo, a lo más, un punto tocado en él (mm). */
const CERCA_MM = 1.5;

/** Qué dibujo hay bajo un punto tocado en la pieza (en mm, su marco): el último de la lista que tiene ahí su piso o su pared, o null. Pura. */
export function rasgoEnPunto(lista: readonly Rasgo[], p: Vec3): string | null {
  for (let i = lista.length - 1; i >= 0; i--) {
    const r = lista[i]!;
    const { uv, alturaMm } = puntoEnCara(r.plano, p);
    const [lo, hi] = r.atravesar ? [-Infinity, 0] : [Math.min(0, -r.hondoMm), Math.max(0, -r.hondoMm)];
    if (alturaMm < lo - CERCA_MM || alturaMm > hi + CERCA_MM) continue;
    const vueltas = contornosDeRasgo(r);
    const cercaDelBorde = vueltas.some((v) =>
      v.some((a, k) => {
        const b = v[(k + 1) % v.length]!;
        const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
        const t = Math.max(0, Math.min(1, ((uv[0] - a[0]) * dx + (uv[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
        return Math.hypot(uv[0] - a[0] - dx * t, uv[1] - a[1] - dy * t) <= CERCA_MM;
      }),
    );
    if (cercaDelBorde) return r.id;
    // Por dentro solo cuenta su piso: a otra altura es otra cosa (otro dibujo, o lo que se ve por el agujero).
    if (dentroDe(vueltas, uv) && !r.atravesar && Math.abs(alturaMm + r.hondoMm) <= CERCA_MM) return r.id;
  }
  return null;
}

/**
 * Hasta dónde se puede jalar un dibujo sobre una malla (la de la pieza sin él), en mm enteros: `hundirMm` deja la pared mínima, `levantarMm` es Infinity si no
 * hay nada encima. null si no está sobre una cara. Pura.
 */
export function hondoMaximo(malla: MallaPieza, r: ContornoPendiente): { hundirMm: number; levantarMm: number } | null {
  const t = new Trabajo(malla);
  const x: Rasgo = { ...r, hondoMm: 1 };
  const region = new Buscador(t).de(x);
  if (!region) return null;
  const h = hondoDisponible(t, region, contornosEnPieza(x));
  return { hundirMm: Math.max(0, Math.floor(h.hundirMm - 1 + 1e-6)), levantarMm: Number.isFinite(h.levantarMm) ? Math.floor(h.levantarMm) : Infinity };
}

