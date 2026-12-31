// Nodo `cotas-dibujo` (D-194, D-200, F23 · BL-T23-COTAS-LOGICA): acomodar un dibujo para que cumpla sus cotas (*geometric constraint solving*). Jalar una parte,
// poner una cota y cambiar una medida pasan por aquí. Todo o nada: o salen formas que cumplen todas las cotas a `TOLERANCIA_COTA_MM`, o las mismas que entraron.
// El cálculo es el de `src/relaciones/nucleo/`. Puro.
import type { PuntoCara } from '../../../contratos/rasgos';
import { COORDENADA_MAX_MM } from '../../../contratos/malla';
import { MEDIDA_MIN_RASGO_MM, hayParte, mismoDibujo, problemaDeForma } from '../../../contratos/rasgos';
import { pasoAmortiguado, resolverMinimos, type Fila } from '../../../relaciones/nucleo/minimos';
import { libertadDe, repiteA } from './analizar';
import { cotasDe, faltas, filasDe, ladosDe, llevaValor, medir, orienta, problemaDeCota, type Lado } from './ecuaciones';
import { plantear, porGrupos, vigentes, type Problema } from './grupos';
import { partesDeCota, type ClaseIncognita, type Dibujo, type FormaSuelta, type Sistema } from './sistema';
import type { Cota, DibujoConCotas, ParteDibujo } from './tipos';

/** Una cota se cumple si le falta esto o menos. */
export const TOLERANCIA_COTA_MM = 0.01;
/** En un arrastre nada se mueve más que `SALTO_POR_DEDO` veces lo que se movió el dedo, más `MARGEN_SALTO_MM`: si pasa, el dibujo se queda atrás en vez de saltar. */
export const SALTO_POR_DEDO = 2;
export const MARGEN_SALTO_MM = 2;

/** Hasta dónde se resuelve por dentro: deja sitio para guardar con cinco decimales. */
const TOLERANCIA_DENTRO_MM = 1e-3;
const PESO_COTA = 1e3;
/** Con la forma jalada en su tope, lo que todavía cuenta el dedo: lo que no estorbe al lado de enfrente. */
const PESO_TOPADO = 0.02;
/** Cuánto más fácil es mover lo que cede. */
const CEDE = 30;
const VUELTAS_ARRASTRE = 10;
/** Un arrastre más largo que esta parte de la forma se hace en varios pasos, para que nada cambie de lado. */
const TRAMO_ARRASTRE = 0.4;
const TRAMOS_MAX = 4;

export type ClaseFalla =
  /** Contradice a las de `con`. */
  | 'choca'
  /** Una forma quedaría de menos de 1 mm, o sin forma: con sus lados cruzados, o más ancha que larga si es una ranura. */
  | 'sin-medida'
  /** Está mal escrita, o nombra algo que ya no está. */
  | 'mal-puesta';

/** Amplía la falla de `ResultadoCotas`: nada cambió. */
export interface FallaCota {
  ok: false;
  /** La que no se pudo cumplir. */
  choca: string;
  motivo: string;
  clase: ClaseFalla;
  /** Las otras con las que choca, de la que más pesa a la que menos. Vacía si choca con la cara o consigo misma. */
  con: string[];
}

/** Amplía el acierto de `ResultadoCotas`. */
export interface DibujoResuelto<R> {
  ok: true;
  /** En el mismo orden; las formas que no cambiaron son los mismos objetos. */
  rasgos: R[];
  /** Cuántas medidas quedan libres en los dibujos de esa cara (0: está completo). */
  libertad: number;
}

/** Las medidas que solo se leen, con lo que miden ahora. */
function releer<R extends DibujoConCotas>(d: Dibujo<R>, rasgos: R[]): R[] {
  if (!rasgos.some((r) => r.cotas?.some((c) => c.soloLee))) return rasgos;
  const ahora = { ...d, rasgos };
  return rasgos.map((r) => {
    if (!r.cotas?.some((c) => c.soloLee)) return r;
    let cambio = false;
    const cotas = r.cotas.map((c) => {
      if (!c.soloLee || problemaDeCota(c, ahora)) return c;
      const { s } = plantear(ahora, [c], [r.id]);
      const valor = Math.round(medir(s, c, s.inicio)! * 1e4) / 1e4;
      if (Math.abs(valor - c.valor!) < 1e-3) return c;
      cambio = true;
      return { ...c, valor };
    });
    return cambio ? { ...r, cotas } : r;
  });
}

// — Lo que una forma no puede pasar —

interface Tope {
  formas: ReadonlySet<string>;
  /** Vale 0 en el tope y es negativa del otro lado. */
  f: (x: readonly number[]) => number;
  clave: string;
}

function topesDe(s: FormaSuelta, inicio: readonly number[]): Tope[] {
  const m = s.desde + 3;
  const formas = new Set([s.rasgo.id]);
  const t = s.rasgo.forma.tipo;
  const out: Tope[] = [];
  const minimo = (k: number, mm: number) => out.push({ formas, clave: `${k}`, f: (x) => x[k]! - Math.min(mm, inicio[k]!) });
  if (s.trazo) return out;
  for (let k = m; k < s.hasta; k++) minimo(k, t === 'circulo' || (t === 'esquinaRedonda' && k === m + 2) ? MEDIDA_MIN_RASGO_MM : MEDIDA_MIN_RASGO_MM / 2);
  if (t === 'esquinaRedonda') for (const k of [m, m + 1]) out.push({ formas, clave: `r${k}`, f: (x) => x[k]! - x[m + 2]! });
  if (t === 'ranura') {
    const holgura = Math.min(0.5, inicio[m]! - inicio[m + 1]!);
    out.push({ formas, clave: `l${m}`, f: (x) => x[m]! - x[m + 1]! - holgura });
  }
  return out;
}

const pasados = (topes: readonly Tope[], x: readonly number[]) => topes.filter((t) => t.f(x) < -1e-6);

function filasDeCotas(p: Problema, lados: readonly Lado[], x: number[], libres: readonly number[], peso: number): Fila[] {
  return p.cotas.flatMap((c, i) => filasDe(p.s, x, libres, p.formas[i]!, (y) => faltas(p.s, c, lados[i]!, y), peso));
}

/** Lo que le falta a cada cota en un estado, con los lados de ese estado. */
export function faltanteDe(p: Problema, x: readonly number[], lados = ladosDe(p.s, p.cotas, x)): number[] {
  return p.cotas.map((c, i) => Math.hypot(...faltas(p.s, c, lados[i]!, x)));
}

const cumple = (p: Problema, x: readonly number[], lados: readonly Lado[], tol = TOLERANCIA_COTA_MM) => p.cotas.every((c, i) => faltas(p.s, c, lados[i]!, x).every((f) => Math.abs(f) <= tol));

/** Las formas de un estado, o null si alguna no sirve según el contrato. */
function guardar<R extends DibujoConCotas>(p: Problema<R>, x: readonly number[]): R[] | null {
  const rasgos = p.rasgos.map((r) => (p.s.porId.has(r.id) ? p.s.rasgo(r, x) : r));
  for (const [i, r] of rasgos.entries())
    if (r !== p.rasgos[i] && (problemaDeForma(r.forma) || r.centroMm.some((c) => !(Math.abs(c) <= COORDENADA_MAX_MM)))) return null;
  return rasgos;
}

// — Jalar —

/** Lo que se jaló: una parte de un dibujo y dónde está el dedo, en el plano de ese dibujo (mm). */
export interface Jalon {
  parte: ParteDibujo & { rasgo: string };
  hastaMm: PuntoCara;
}

export interface DibujoJalado<R> {
  ok: true;
  rasgos: R[];
  /** Lo que le faltó a la parte para llegar al dedo, porque las cotas no dejan (0 si llegó). */
  faltoMm: number;
}

/**
 * Las formas después de jalar una parte: el centro mueve la forma; un lado se corre derecho y el de enfrente se queda; una esquina va con el dedo; un borde cambia
 * el radio. La parte sigue al dedo hasta donde dejan las cotas, y lo demás se mueve lo menos posible: primero de sitio, y de tamaño solo si no alcanza. Nada gira.
 * Para un arrastre se llama en cada cuadro con las formas que devolvió el anterior. Si las cotas ya no se cumplían al empezar, devuelve las formas como estaban. Pura.
 */
export function jalar<R extends DibujoConCotas>(d: Dibujo<R>, j: Jalon): DibujoJalado<R> {
  const quieto = (faltoMm: number): DibujoJalado<R> => ({ ok: true, rasgos: [...d.rasgos], faltoMm });
  const r = d.rasgos.find((x) => x.id === j.parte.rasgo);
  if (!r || !hayParte(r.forma, j.parte.parte, j.parte.indice ?? 0) || !j.hastaMm.every(Number.isFinite)) return quieto(0);
  const p = plantear(d, vigentes(d), [r.id], j.parte);
  const { s } = p;
  const forma = s.porId.get(r.id)!;
  const { inicio } = s;
  const hasta = s.alSistema(forma, j.hastaMm);
  const { meta, dedoMm } = metaDe(s, j.parte, hasta);
  if (dedoMm < 1e-9) return quieto(0);
  if (!cumple(p, inicio, ladosDe(s, p.cotas, inicio))) return quieto(dedoMm);
  const tope = SALTO_POR_DEDO * dedoMm + MARGEN_SALTO_MM;
  const tramos = Math.min(TRAMOS_MAX, Math.ceil(dedoMm / (TRAMO_ARRASTRE * Math.max(5, menorMedida(s)))));

  // Si todo el arrastre no da una forma que sirva, o hace saltar algo, se hace la mitad.
  for (let parte = 1; parte > 0.1; parte /= 2) {
    let x: number[] | null = [...inicio];
    for (let k = 1; k <= tramos && x; k++) x = tramo(p, forma, j.parte, (y) => meta(y, (parte * k) / tramos), x);
    if (!x || s.corrio(inicio, x) > tope) continue;
    const rasgos = guardar(p, x);
    if (!rasgos) continue;
    const faltoMm = Math.hypot(...meta(x, 1));
    return { ok: true, rasgos: releer(d, rasgos), faltoMm: faltoMm < TOLERANCIA_COTA_MM ? 0 : faltoMm };
  }
  return quieto(dedoMm);
}

/** Lo que falta para que la parte llegue a una fracción del camino al dedo, y cuánto se movió el dedo desde ella. */
function metaDe(s: Sistema, parte: ParteDibujo, hasta: PuntoCara): { meta: (x: readonly number[], t: number) => number[]; dedoMm: number } {
  const { inicio } = s;
  if (parte.parte === 'lado') {
    const [a, b] = s.lado(parte, inicio);
    const d = (-(hasta[0] - a[0]) * (b[1] - a[1]) + (hasta[1] - a[1]) * (b[0] - a[0])) / (Math.hypot(b[0] - a[0], b[1] - a[1]) || 1);
    const corrido = metaQuieta(s, parte, inicio);
    return { dedoMm: Math.abs(d), meta: (x, t) => corrido(x).map((y) => y - d * t) };
  }
  if (parte.parte === 'borde') {
    const lejos = (x: readonly number[]) => {
      const c = s.lugar(parte, x);
      return Math.hypot(hasta[0] - c[0], hasta[1] - c[1]) - s.radio(parte, x);
    };
    const d = lejos(inicio);
    return { dedoMm: Math.abs(d), meta: (x, t) => [lejos(x) - d * (1 - t)] };
  }
  const a = s.lugar(parte, inicio);
  const d: PuntoCara = [hasta[0] - a[0], hasta[1] - a[1]];
  const corrido = metaQuieta(s, parte, inicio);
  return {
    dedoMm: Math.hypot(...d),
    meta: (x, t) => corrido(x).map((y, i) => y - d[i]! * t),
  };
}

const menorMedida = (s: Sistema) => Math.min(...s.formas.map((f) => (f.trazo || f.rasgo.forma.tipo === 'sello' ? s.tamano(f) / 4 : Math.min(...s.inicio.slice(f.desde + 3, f.hasta)))));

/**
 * Las incógnitas que se mueven, en tres niveles. 0: del dibujo jalado, lo que se tomó; de los demás, su sitio. 1: también el tamaño de los demás. 2: todo.
 * Así un agujero no crece porque se jaló otra cosa, salvo que haga falta.
 */
function sueltas(s: Sistema, jalada: FormaSuelta, parte: ParteDibujo, nivel: number): Set<number> {
  const out = new Set<number>();
  for (const f of s.formas) {
    for (let k = f.desde; k < f.hasta; k++) {
      const clase = s.clases[k]!;
      if (clase === 'giro') continue;
      const tomada =
        clase === 'lugar'
          ? parte.parte === 'centro' || (f.caja && parte.parte !== 'borde')
          : clase === 'punto'
            ? parte.parte !== 'centro'
            : (parte.parte === 'lado' || parte.parte === 'esquina') && k < f.desde + 5;
      if (f === jalada ? tomada || nivel === 2 : clase === 'lugar' || nivel >= 1) out.add(k);
    }
  }
  if (parte.parte === 'borde') out.add(s.incognitaDeRadio(parte));
  return out;
}

function tramo(p: Problema, jalada: FormaSuelta, parte: ParteDibujo, meta: (x: readonly number[]) => number[], desde: readonly number[]): number[] | null {
  const falto = (x: readonly number[]) => Math.hypot(...meta(x));
  // Soltar algo más solo vale la pena si acerca de verdad.
  const vale = (nuevo: number, antes: number) => nuevo < 0.98 * antes - TOLERANCIA_COTA_MM;
  let mejor: number[] | null = null;
  for (let nivel = 0; nivel < (p.cotas.length ? 3 : 1); nivel++) {
    const x = acercar(p, sueltas(p.s, jalada, parte, nivel), parte, meta, desde);
    if (x && (!mejor || vale(falto(x), falto(mejor)))) mejor = x;
    if (mejor && falto(mejor) <= TOLERANCIA_COTA_MM) break;
    // Un dedo que las cotas no dejan seguir es lo más común: si ni con todo suelto se acercaría, no se prueban los otros niveles.
    if (nivel === 0 && mejor && p.cotas.length && !vale(alcance(p, sueltas(p.s, jalada, parte, 2), jalada, meta, mejor), falto(mejor))) break;
  }
  return mejor;
}

/** Lo que faltaría para la meta con un paso desde `x`, sin contar los topes (que solo pueden alejarla). */
function alcance(p: Problema, mueve: ReadonlySet<number>, jalada: FormaSuelta, meta: (x: readonly number[]) => number[], x: readonly number[]): number {
  const libres = [...mueve].sort((a, b) => a - b);
  const y = [...x];
  const dedo = filasDe(p.s, y, libres, new Set([jalada.rasgo.id]), meta);
  const paso = pasoAmortiguado([...filasDeCotas(p, ladosDe(p.s, p.cotas, x), y, libres, PESO_COTA), ...dedo], libres.length, 1e-4);
  return Math.hypot(...dedo.map((f) => f.j.reduce((r, j, i) => r + j * paso[i]!, f.r)));
}

/** Lleva la parte lo más cerca de la meta que dejan las cotas y los topes. null si las cotas quedan sin cumplir. */
function acercar(p: Problema, mueve: ReadonlySet<number>, parte: ParteDibujo, meta: (x: readonly number[]) => number[], desde: readonly number[]): number[] | null {
  const { s } = p;
  const lados = ladosDe(s, p.cotas, desde);
  const topes = s.formas.flatMap((f) => topesDe(f, s.inicio));
  const puestos: Tope[] = [];
  const suya = new Set([parte.rasgo!]);
  let ir = meta;
  // Si lo que topa es la forma jalada, el lado (o la esquina) de enfrente se queda: no se la empuja con el dedo.
  const alTopar = s.porId.get(parte.rasgo!)!.caja && (parte.parte === 'lado' || parte.parte === 'esquina') ? { ...parte, indice: ((parte.indice ?? 0) + 2) % 4 } : null;
  for (let vuelta = 0; vuelta < 5; vuelta++) {
    // Una esquina redonda que topa con medio lado se achica con él, sin frenarlo.
    const cede = new Set(puestos.flatMap((t) => (t.clave.startsWith('r') ? [...t.formas].map((f) => s.porId.get(f)!.desde + 5) : [])));
    const libres = [...new Set([...mueve, ...cede])].sort((a, b) => a - b);
    const x = [...desde];
    const cotas = (peso: number) => [...filasDeCotas(p, lados, x, libres, peso), ...puestos.flatMap((t) => filasDe(s, x, libres, t.formas, (y) => [t.f(y)], peso))];
    const correr = (filas: Fila[], amortiguacion: number) => {
      const paso = pasoAmortiguado(cede.size ? filas.map((q) => ({ r: q.r, j: q.j.map((y, i) => (cede.has(libres[i]!) ? y * CEDE : y)) })) : filas, libres.length, amortiguacion);
      libres.forEach((k, i) => (x[k]! += paso[i]! * (cede.has(k) ? CEDE : 1)));
      return Math.max(0, ...paso.map(Math.abs));
    };
    for (let i = 0; i < VUELTAS_ARRASTRE; i++) if (correr([...cotas(PESO_COTA), ...filasDe(s, x, libres, suya, ir)], 1e-4) < 1e-3) break;
    // Para saber si ya se cumplen basta lo que falta; las derivadas, que son lo caro, solo si hay que corregir.
    const error = () => Math.hypot(...p.cotas.flatMap((c, i) => faltas(s, c, lados[i]!, x)), ...puestos.map((t) => t.f(x)));
    for (let i = 0; i < VUELTAS_ARRASTRE && error() > TOLERANCIA_DENTRO_MM / 10; i++) correr(cotas(1), 1e-6);
    if (!x.every(Number.isFinite) || error() > TOLERANCIA_DENTRO_MM) return null;
    const nuevos = pasados(topes, x).filter((t) => !puestos.includes(t));
    if (!nuevos.length) return x;
    puestos.push(...nuevos);
    if (alTopar && nuevos.some((t) => t.formas.has(parte.rasgo!) && !t.clave.startsWith('r'))) {
      const enfrente = metaQuieta(s, alTopar, desde);
      ir = (y) => [...enfrente(y), ...meta(y).map((m) => m * PESO_TOPADO)];
    }
  }
  return null;
}

/** Lo que se corrió un lado (de través) o una esquina desde un estado. */
function metaQuieta(s: Sistema, parte: ParteDibujo, desde: readonly number[]): (x: readonly number[]) => number[] {
  if (parte.parte === 'lado') {
    const [a, b] = s.lado(parte, desde);
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return (x) => s.lado(parte, x).map((q) => (-(q[0] - a[0]) * (b[1] - a[1]) + (q[1] - a[1]) * (b[0] - a[0])) / l);
  }
  const a = s.lugar(parte, desde);
  return (x) => {
    const q = s.lugar(parte, x);
    return [q[0] - a[0], q[1] - a[1]];
  };
}

// — Cumplir: poner una cota, cambiar una medida —

const DERECHO: readonly (readonly ClaseIncognita[])[] = [['lugar'], ['lugar', 'tamano', 'punto']];
const GIRANDO: readonly (readonly ClaseIncognita[])[] = [['lugar'], ['lugar', 'giro'], ['lugar', 'tamano', 'punto'], ['lugar', 'giro', 'tamano', 'punto']];

interface Intento {
  x: number[];
  ok: boolean;
  lados: Lado[];
  /** Topó con una medida mínima. */
  tope: boolean;
}

function intentar(p: Problema, libres: readonly number[], desde: readonly number[]): Intento {
  const { s } = p;
  const lados = ladosDe(s, p.cotas, desde);
  const topes = s.formas.flatMap((f) => topesDe(f, s.inicio));
  const puestos: Tope[] = [];
  const escala = Math.max(20, ...s.formas.map((f) => s.tamano(f)));
  for (let vuelta = 0; ; vuelta++) {
    const mover = new Set(libres);
    for (const t of puestos) if (t.clave.startsWith('r')) for (const f of t.formas) mover.add(s.porId.get(f)!.desde + 5);
    const cuales = [...mover].sort((a, b) => a - b);
    const r = resolverMinimos(
      [...desde],
      cuales.length,
      (x) => [...filasDeCotas(p, lados, x, cuales, 1), ...puestos.flatMap((t) => filasDe(s, x, cuales, t.formas, (y) => [t.f(y)]))],
      (x, cambio) => {
        const y = [...x];
        cuales.forEach((k, i) => (y[k]! += cambio[i]!));
        return y;
      },
      { tolerancia: TOLERANCIA_DENTRO_MM, iteraciones: 30, pasoMax: escala },
    );
    const nuevos = pasados(topes, r.estado).filter((t) => !puestos.includes(t));
    if (!nuevos.length || vuelta >= 5) return { x: r.estado, ok: r.ok && !nuevos.length, lados, tope: puestos.length > 0 };
    puestos.push(...nuevos);
  }
}

/** Busca el estado que cumple todo moviendo lo menos: primero solo `antes` (las formas de la cota tocada) y solo de sitio; al final, todo. */
function cumplir(p: Problema, desde: readonly number[], antes: ReadonlySet<string>, gira: boolean, quietos: ReadonlySet<string> = new Set()): Intento {
  let ultimo: Intento | null = null;
  const vistos = new Set<string>();
  for (const clases of gira ? GIRANDO : DERECHO)
    for (const solo of [true, false]) {
      const libres = p.s.clases.flatMap((c, k) => {
        const f = p.s.formas.find((q) => k >= q.desde && k < q.hasta)!;
        return clases.includes(c) && !quietos.has(f.rasgo.id) && (!solo || antes.has(f.rasgo.id)) ? [k] : [];
      });
      const clave = libres.join();
      if (!libres.length || vistos.has(clave)) continue;
      vistos.add(clave);
      const r = intentar(p, libres, desde);
      if (r.ok && p.s.formas.every((f) => !problemaDeForma(p.s.rasgo(f.rasgo, r.x).forma))) return r;
      ultimo = { ...r, tope: r.tope || r.ok, ok: false };
    }
  return ultimo ?? { x: [...desde], ok: false, lados: ladosDe(p.s, p.cotas, desde), tope: false };
}

/** Con quién choca una cota: en el punto donde el cálculo se atora, las que se contradicen son justo las que quedan sin cumplir, jalando unas contra otras. */
function fallaDe(p: Problema, i: Intento, id: string): FallaCota {
  const falta = faltanteDe(p, i.x, i.lados);
  const mayor = Math.max(...falta);
  const con = p.cotas
    .map((c, k) => ({ id: c.id, falta: falta[k]! }))
    .filter((c) => c.id !== id && c.falta > Math.max(TOLERANCIA_COTA_MM, mayor * 0.02))
    .sort((a, b) => b.falta - a.falta)
    .map((c) => c.id);
  if (i.tope) return { ok: false, choca: id, clase: 'sin-medida', con, motivo: 'dejaría una forma sin medida' };
  return { ok: false, choca: id, clase: 'choca', con, motivo: con.length ? 'choca con otra medida' : 'no se puede cumplir' };
}

const malPuesta = (choca: string, motivo: string): FallaCota => ({ ok: false, choca, clase: 'mal-puesta', con: [], motivo });

/** Cuántas medidas quedan libres en los dibujos de la cara de uno. */
function libertadEn(d: Dibujo, id: string): number {
  const suyo = d.rasgos.find((r) => r.id === id)!;
  return porGrupos({ ...d, rasgos: d.rasgos.filter((r) => mismoDibujo(r, suyo)) }).reduce((n, p) => n + libertadDe(p), 0);
}

export interface CotaPuesta<R> extends DibujoResuelto<R> {
  /** Las que ya decían lo mismo entre todas, si la cota no agrega nada. Una medida así queda `soloLee`; una relación se guarda igual, y no estorba. */
  repite: string[] | null;
}

/** Resuelve con la cota `id` puesta (o con su valor cambiado). Una medida que cambia mucho se lleva por partes, para que nada cambie de lado. */
function conCota<R extends DibujoConCotas>(d: Dibujo<R>, id: string): CotaPuesta<R> | FallaCota {
  const cota = cotasDe(d.rasgos).find((c) => c.id === id)!;
  const p = plantear(d, vigentes(d), [cota.a.rasgo!]);
  const suyas = new Set([cota.a.rasgo!]);
  const gira = orienta(cota);
  const { inicio } = p.s;
  const hoy = medir(p.s, cota, inicio);
  let x: readonly number[] = inicio;
  if (hoy !== null) {
    const pasos = Math.min(8, Math.ceil(Math.abs(cota.valor! - hoy) / (cota.tipo === 'angulo' ? 30 : Math.max(10, hoy / 2))));
    for (let k = 1; k < pasos; k++) {
      const media = { ...cota, valor: hoy + ((cota.valor! - hoy) * k) / pasos };
      const r = cumplir({ ...p, cotas: p.cotas.map((c) => (c === cota ? media : c)) }, x, suyas, gira);
      if (!r.ok) break;
      x = r.x;
    }
  }
  let r = cumplir(p, x, suyas, gira);
  if (!r.ok && x !== inicio) {
    const directo = cumplir(p, inicio, suyas, gira);
    if (directo.ok) r = directo;
  }
  let rasgos = r.ok ? guardar(p, r.x) : null;
  if (!rasgos) return fallaDe(p, r, id);
  const repite = repiteA(p, r.x, p.cotas.indexOf(cota));
  if (repite && llevaValor(cota.tipo)) rasgos = cambiarCota(rasgos, id, (c) => ({ ...c, soloLee: true }));
  rasgos = releer(d, rasgos);
  return { ok: true, rasgos, libertad: libertadEn({ ...d, rasgos }, cota.a.rasgo!), repite };
}

const cambiarCota = <R extends DibujoConCotas>(rasgos: readonly R[], id: string, f: (c: Cota) => Cota): R[] =>
  rasgos.map((r) => (r.cotas?.some((c) => c.id === id) ? { ...r, cotas: r.cotas.map((c) => (c.id === id ? f(c) : c)) } : r));

/**
 * Pone una cota y acomoda el dibujo; se mueve primero el dibujo que nombra `a`, que es donde se guarda. Si no se puede, nada cambia. Una medida que nace con lo que
 * ya mide (`medidaDe`) no mueve nada. Pura.
 */
export function ponerCota<R extends DibujoConCotas>(d: Dibujo<R>, cota: Cota): CotaPuesta<R> | FallaCota {
  const mal = cotasDe(d.rasgos).some((c) => c.id === cota.id) ? 'repite el id de otra' : problemaDeCota(cota, d);
  if (mal) return malPuesta(cota.id, mal);
  const { soloLee: _, ...nueva } = cota;
  return conCota({ ...d, rasgos: d.rasgos.map((r) => (r.id === cota.a.rasgo ? { ...r, cotas: [...(r.cotas ?? []), nueva] } : r)) }, cota.id);
}

/** Cambia el número de una cota y acomoda el dibujo. Si no se puede, nada cambia. Una que solo se lee choca con las que la fijan. Pura. */
export function cambiarMedida<R extends DibujoConCotas>(d: Dibujo<R>, id: string, valor: number): CotaPuesta<R> | FallaCota {
  const antes = cotasDe(d.rasgos).find((c) => c.id === id);
  if (!antes) return malPuesta(id, 'ya no está');
  if (!llevaValor(antes.tipo)) return malPuesta(id, 'no lleva número');
  const { soloLee: _, ...resto } = antes;
  const nueva = { ...resto, valor };
  const mal = problemaDeCota(nueva, d);
  if (mal) return malPuesta(id, mal);
  return conCota({ ...d, rasgos: cambiarCota(d.rasgos, id, () => nueva) }, id);
}

/** Quita una cota. Las formas se quedan donde están. (Las de un dibujo borrado las quita `cotasAlDia`, del contrato.) Pura. */
export function quitarCota<R extends DibujoConCotas>(rasgos: readonly R[], id: string): R[] {
  return rasgos.map((r) => {
    if (!r.cotas?.some((c) => c.id === id)) return r;
    const { cotas, ...resto } = r;
    const quedan = cotas.filter((c) => c.id !== id);
    return (quedan.length ? { ...resto, cotas: quedan } : resto) as R;
  });
}

/** Lo que mide hoy una cota con número (mm o grados), para que nazca con ese valor; null si no se puede poner o no lleva número. Pura. */
export function medidaDe(d: Dibujo, cota: Omit<Cota, 'id'>): number | null {
  if (!llevaValor(cota.tipo)) return null;
  const c: Cota = { ...cota, id: '', valor: cota.tipo === 'angulo' ? 0 : 1 };
  if (problemaDeCota(c, d)) return null;
  const { s } = plantear(d, [c], [c.a.rasgo!]);
  return Math.round(medir(s, c, s.inicio)! * 1e4) / 1e4;
}

/** Las partes de la cara que nombran las cotas, donde están hoy: para que sigan siendo «la más cercana» la próxima vez que cambie la cara. */
function anclar<R extends DibujoConCotas>(d: Dibujo<R>, rasgos: R[]): R[] {
  if (!d.cara) return rasgos;
  return rasgos.map((r) => {
    if (!r.cotas?.some((c) => partesDeCota(c).some((q) => q.enMm)) || r.cotas.some((c) => problemaDeCota(c, { ...d, rasgos }))) return r;
    const { s } = plantear({ ...d, rasgos }, r.cotas, [r.id]);
    let cambio = false;
    const al = (q: ParteDibujo): ParteDibujo => {
      if (!q.enMm) return q;
      const enMm = s.enPlanoDe(q, r.id);
      if (Math.hypot(enMm[0] - q.enMm[0], enMm[1] - q.enMm[1]) < 1e-3) return q;
      cambio = true;
      return { ...q, enMm };
    };
    const cotas = r.cotas.map((c): Cota => ({ ...c, a: al(c.a), ...(c.b ? { b: al(c.b) } : {}), ...(c.c ? { c: al(c.c) } : {}) }));
    return cambio ? { ...r, cotas } : r;
  });
}

/**
 * Acomoda unos dibujos que cambiaron por otro camino (un giro, un tamaño escrito, la cara) para que vuelvan a cumplir sus cotas, sin mover los de `quietos` si se
 * puede. Si no se puede, nombra la primera cota, en su orden, que ya no cabe con las anteriores. Un dibujo que ya cumple sale igual. Pura.
 */
export function acomodar<R extends DibujoConCotas>(d: Dibujo<R>, quietos: readonly string[] = []): DibujoResuelto<R> | FallaCota {
  for (const c of cotasDe(d.rasgos)) {
    const mal = problemaDeCota(c, d);
    if (mal) return malPuesta(c.id, mal);
  }
  let rasgos: R[] = [...d.rasgos];
  for (const p of porGrupos(d)) {
    const { inicio } = p.s;
    if (cumple(p, inicio, ladosDe(p.s, p.cotas, inicio))) continue;
    const gira = p.cotas.some(orienta);
    const fijos = new Set(quietos.filter((id) => p.s.porId.has(id)));
    let listo: R[] | null = null;
    for (const q of fijos.size ? [fijos, new Set<string>()] : [fijos]) {
      const r = cumplir(p, inicio, new Set(), gira, q);
      listo ??= r.ok ? guardar({ ...p, rasgos }, r.x) : null;
      if (listo) break;
    }
    if (listo) {
      rasgos = listo;
      continue;
    }
    for (let n = 1; n <= p.cotas.length; n++) {
      const parcial = { ...p, cotas: p.cotas.slice(0, n) };
      const r = cumplir(parcial, inicio, new Set(), gira);
      if (!r.ok) return fallaDe(parcial, r, p.cotas[n - 1]!.id);
    }
    return malPuesta(p.cotas[p.cotas.length - 1]!.id, 'no se puede cumplir');
  }
  rasgos = anclar(d, releer(d, rasgos));
  return { ok: true, rasgos, libertad: porGrupos({ ...d, rasgos }).reduce((n, p) => n + libertadDe(p), 0) };
}
