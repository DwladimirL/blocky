// Contrato del nodo `rasgos-pieza` (D-142, D-143) y las constantes de `dibujo-caras` (D-144). F16, BL-T16-CONTRATOS. Solo tipos, constantes y funciones puras:
// la malla que producen los rasgos la hace `src/catalogo/malla/rasgos/` y la pantalla, `src/editor/dibujo/`.
//
// Un rasgo es un dibujo hecho sobre una cara, guardado como receta para poder cambiarlo. `PiezaColocada.rasgos` guarda la lista; `PiezaColocada.malla`, la forma que
// producen, así que una versión del juego que no sabe de rasgos muestra la pieza igual. Si la malla cambia por otro camino, la huella deja de coincidir y la lista
// ya no vale: la pieza se queda con su malla.
import { TOPE_TRIANGULOS_MALLA } from '../catalogo/malla/nucleo/topes';
import type { Vec3 } from './comunes';
import { COORDENADA_MAX_MM, mallaBienFormada, triangulosDeMalla, type MallaPieza } from './malla';

// — Límites y medidas —

/** Más rasgos que esto por pieza no se guardan. Antes manda el tope de triángulos de la malla: caben unos 23 círculos de 32 lados. */
export const MAX_RASGOS_POR_PIEZA = 64;
/** Lados de un contorno curvo, y los de uno chico: el que mide menos de `CURVO_CHICO_MM` de diámetro. */
export const LADOS_CURVO = 32;
export const LADOS_CURVO_CHICO = 16;
export const CURVO_CHICO_MM = 20;
/** Un trazo a mano se simplifica a estos puntos o menos antes de guardarlo. */
export const MAX_PUNTOS_TRAZO = 64;
/** El hondo que ponen «Hundir» y «Levantar» a un dibujo que aún no tiene. Al soltarlo no se aplica: queda solo el contorno (`ContornoPendiente`). */
export const HONDO_INICIAL_MM = 20;
/** Un rasgo de este hondo o menos conserva los convexos de la forma de partida: un grabado no cambia el choque. */
export const HONDO_SIN_CHOQUE_MM = 10;
/** Un contorno a mano se cierra solo si sus puntas quedan a esta distancia en pantalla o menos. */
export const CIERRE_CONTORNO_PX = 12;
/** Las ranuras que admite una rejilla. */
export const MAX_BARRAS_REJILLA = 24;
/** La medida más chica de una forma, de un ancho o de un hondo: la malla guarda milímetros enteros. */
export const MEDIDA_MIN_RASGO_MM = 1;

// — El rasgo —

/** Un punto del plano de la cara, en mm: `u` a lo largo de `ejeU` y `v` a lo largo de `normal × ejeU`. */
export type PuntoCara = [number, number];

/** El plano de la cara tocada, en el marco local de la pieza. Sirve en cualquier ángulo: no depende de una vista exacta. */
export interface PlanoCara {
  /** Un punto de la cara, en mm. Con decimales si la cara está inclinada: solo la malla redondea al mm. */
  origenMm: Vec3;
  /** Unitaria, hacia afuera de la pieza. */
  normal: Vec3;
  /** Unitario y perpendicular a `normal`: hacia dónde crece `u`. */
  ejeU: Vec3;
}

/** El dibujo. Las medidas en mm, centradas en `Rasgo.centroMm`; los puntos de `contorno` y `trazo`, relativos a ese centro. */
export type FormaRasgo =
  | { tipo: 'circulo'; radioMm: number }
  | { tipo: 'rectangulo'; anchoMm: number; altoMm: number }
  /** Rectángulo con las cuatro esquinas redondeadas a `radioMm` (como mucho, medio lado corto). */
  | { tipo: 'esquinaRedonda'; anchoMm: number; altoMm: number; radioMm: number }
  /** Puntas redondas: `largoMm` de punta a punta, a lo largo de `u`, mayor que `anchoMm`. */
  | { tipo: 'ranura'; largoMm: number; anchoMm: number }
  /** Un trazo a mano cerrado, sin repetir el primer punto al final. */
  | { tipo: 'contorno'; puntosMm: PuntoCara[] }
  /** Un trazo abierto con ancho, para grabar o realzar. */
  | { tipo: 'trazo'; puntosMm: PuntoCara[]; anchoMm: number }
  /** Un sello del juego: `altoMm` es su alto. */
  /** `barras`: cuántas ranuras tiene la rejilla, repartidas en su alto. */
  | { tipo: 'sello'; sello: 'rejilla'; anchoMm: number; altoMm: number; barras: number }
  /** `altoMm` es el diámetro de su cabeza. */
  | { tipo: 'sello'; sello: 'tornillo'; altoMm: number }
  | { tipo: 'sello'; sello: 'letra'; letra: string; altoMm: number };

export type TipoFormaRasgo = FormaRasgo['tipo'];
export const TIPOS_FORMA_RASGO = ['circulo', 'rectangulo', 'esquinaRedonda', 'ranura', 'contorno', 'trazo', 'sello'] as const satisfies readonly TipoFormaRasgo[];
export type TipoSello = Extract<FormaRasgo, { tipo: 'sello' }>['sello'];
export const TIPOS_SELLO = ['rejilla', 'tornillo', 'letra'] as const satisfies readonly TipoSello[];

/** Lo que puede decir el sello de letra: una mayúscula del español o una cifra. */
const LETRA_SELLO = /^[A-ZÑ0-9]$/;

export interface Rasgo {
  /** Único en la pieza y estable al cambiarlo. */
  id: string;
  plano: PlanoCara;
  centroMm: PuntoCara;
  /** Giro alrededor de la normal, en grados, antihorario visto desde afuera; de −180 a 180. */
  giroGrados: number;
  forma: FormaRasgo;
  /** Con signo: positivo hunde, negativo levanta. Nunca 0. */
  hondoMm: number;
  /** Pasa de lado a lado: el hondo no cuenta. Solo al hundir. */
  atravesar?: true;
}

/**
 * Un dibujo recién soltado: solo el contorno, sin hondo, hasta que se jala el asa, se toca «Hundir» o «Levantar» o se escribe la medida. No cambia la forma ni va al
 * plano: es de la sesión de edición, como la selección. Al recibir su hondo pasa a ser un `Rasgo`.
 */
export type ContornoPendiente = Omit<Rasgo, 'hondoMm' | 'atravesar'>;

export interface RasgosPieza {
  /**
   * La forma de la que parten los rasgos. Ausente: la de fábrica (con sus `parametros` o su `esculpido`). Si la pieza ya tenía malla, esa malla.
   * Como `convexos` viaja dentro, sirve también para el choque de los rasgos poco hondos.
   */
  base?: MallaPieza;
  /** En el orden en que se aplican. Uno o más: sin rasgos, el campo no va. */
  lista: Rasgo[];
  /** `huellaDeMalla` de la `malla` que produjeron. */
  huella: string;
}

// — Huella —

/**
 * Una huella corta de la forma de una malla: sus vértices y sus caras, con ids y en orden. Los convexos no cuentan (se recalculan sin cambiar la forma).
 * No es una firma: dice si la malla cambió por otro camino, no quién la hizo. Pura.
 */
export function huellaDeMalla(m: Pick<MallaPieza, 'vertices' | 'caras'>): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  const sumar = (n: number) => {
    h1 = Math.imul(h1 ^ n, 2654435761);
    h2 = Math.imul(h2 ^ n, 1597334677);
    h1 ^= h1 >>> 15;
    h2 ^= h2 >>> 13;
  };
  sumar(m.vertices.length);
  for (const v of m.vertices) (sumar(v.id), v.p.forEach(sumar));
  sumar(m.caras.length);
  for (const c of m.caras) (sumar(c.id), sumar(c.v.length), c.v.forEach(sumar));
  const hex = (n: number) => (n >>> 0).toString(16).padStart(8, '0');
  return hex(h1) + hex(h2);
}

// — Validar —

const esObjeto = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const esNumero = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const esMedida = (x: unknown): x is number => esNumero(x) && x >= MEDIDA_MIN_RASGO_MM && x <= COORDENADA_MAX_MM;
const esPuntoCara = (x: unknown): x is PuntoCara => Array.isArray(x) && x.length === 2 && x.every((n) => esNumero(n) && Math.abs(n) <= COORDENADA_MAX_MM);
const esVec = (x: unknown, tope: number): x is Vec3 => Array.isArray(x) && x.length === 3 && x.every((n) => esNumero(n) && Math.abs(n) <= tope);
const esUnitario = (x: unknown): x is Vec3 => esVec(x, 2) && Math.abs(Math.hypot(...x) - 1) < 1e-3;
const ID_RASGO = /^[\p{L}\p{N}_-]{1,16}$/u;

const cruz = (a: PuntoCara, b: PuntoCara, c: PuntoCara) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const enCaja = (a: PuntoCara, b: PuntoCara, p: PuntoCara) =>
  Math.min(a[0], b[0]) <= p[0] && p[0] <= Math.max(a[0], b[0]) && Math.min(a[1], b[1]) <= p[1] && p[1] <= Math.max(a[1], b[1]);

/** ¿Se tocan los lados ab y cd? También si solo se rozan. */
function seTocan(a: PuntoCara, b: PuntoCara, c: PuntoCara, d: PuntoCara): boolean {
  const [o1, o2, o3, o4] = [cruz(a, b, c), cruz(a, b, d), cruz(c, d, a), cruz(c, d, b)];
  if (o1 * o2 < 0 && o3 * o4 < 0) return true;
  return (o1 === 0 && enCaja(a, b, c)) || (o2 === 0 && enCaja(a, b, d)) || (o3 === 0 && enCaja(c, d, a)) || (o4 === 0 && enCaja(c, d, b));
}

function problemaDePuntos(puntos: unknown, minimo: number): string | null {
  if (!Array.isArray(puntos) || puntos.length < minimo) return `necesita ${minimo} puntos o más`;
  if (puntos.length > MAX_PUNTOS_TRAZO) return `tiene más de ${MAX_PUNTOS_TRAZO} puntos`;
  if (!puntos.every(esPuntoCara)) return 'tiene un punto que no es un número de mm dentro de la pieza';
  if (puntos.some((p, i) => i > 0 && p[0] === puntos[i - 1]![0] && p[1] === puntos[i - 1]![1])) return 'tiene dos puntos seguidos en el mismo lugar';
  return null;
}

/** Dónde se cruza (o se toca) un contorno cerrado consigo mismo, o null si no lo hace. Para marcar el sitio en la cara. Pura. */
export function cruceDeContorno(p: readonly PuntoCara[]): PuntoCara | null {
  const n = p.length;
  for (let i = 0; i < n; i++) {
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      const [a, b, c, d] = [p[i]!, p[(i + 1) % n]!, p[j]!, p[(j + 1) % n]!];
      if (!seTocan(a, b, c, d)) continue;
      const [da, db] = [cruz(c, d, a), cruz(c, d, b)];
      // Sobre la misma recta no hay un punto único: sirve la punta de un lado que cae en el otro.
      if (da === db) return [c, d, a].find((q) => (q === a ? enCaja(c, d, q) : enCaja(a, b, q)))!;
      const t = da / (da - db);
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    }
  }
  return null;
}

/** Por qué unos puntos no sirven de contorno cerrado, o null: de 3 a `MAX_PUNTOS_TRAZO`, con área y sin cruzarse ni tocarse. La usa también el dibujo al soltar. Pura. */
export function problemaDeContornoCara(puntos: unknown): string | null {
  const mal = problemaDePuntos(puntos, 3);
  if (mal) return mal;
  const p = puntos as PuntoCara[];
  const n = p.length;
  if (p[0]![0] === p[n - 1]![0] && p[0]![1] === p[n - 1]![1]) return 'repite el primer punto al final';
  let area = 0;
  for (let i = 0; i < n; i++) area += p[i]![0] * p[(i + 1) % n]![1] - p[(i + 1) % n]![0] * p[i]![1];
  if (Math.abs(area) / 2 < 1) return 'no encierra área';
  return cruceDeContorno(p) ? 'se cruza consigo mismo' : null;
}

/** Por qué una forma no sirve, o null. Pura. */
export function problemaDeForma(x: unknown): string | null {
  const MEDIDA = `necesita medidas de ${MEDIDA_MIN_RASGO_MM} mm o más`;
  if (!esObjeto(x)) return 'no tiene forma';
  switch (x.tipo) {
    case 'circulo':
      return esMedida(x.radioMm) ? null : MEDIDA;
    case 'rectangulo':
      return esMedida(x.anchoMm) && esMedida(x.altoMm) ? null : MEDIDA;
    case 'esquinaRedonda':
      if (!esMedida(x.anchoMm) || !esMedida(x.altoMm) || !esMedida(x.radioMm)) return MEDIDA;
      return x.radioMm <= Math.min(x.anchoMm, x.altoMm) / 2 ? null : 'tiene las esquinas más grandes que medio lado';
    case 'ranura':
      if (!esMedida(x.largoMm) || !esMedida(x.anchoMm)) return MEDIDA;
      return x.largoMm > x.anchoMm ? null : 'necesita más largo que ancho';
    case 'contorno':
      return problemaDeContornoCara(x.puntosMm);
    case 'trazo':
      return esMedida(x.anchoMm) ? problemaDePuntos(x.puntosMm, 2) : MEDIDA;
    case 'sello':
      if (!(TIPOS_SELLO as readonly unknown[]).includes(x.sello)) return 'es un sello que el juego no tiene';
      if (!esMedida(x.altoMm)) return MEDIDA;
      if (x.sello === 'rejilla') {
        if (!esMedida(x.anchoMm)) return MEDIDA;
        return Number.isInteger(x.barras) && (x.barras as number) >= 1 && (x.barras as number) <= MAX_BARRAS_REJILLA ? null : `necesita de 1 a ${MAX_BARRAS_REJILLA} barras`;
      }
      return x.sello !== 'letra' || (typeof x.letra === 'string' && LETRA_SELLO.test(x.letra)) ? null : 'necesita una letra mayúscula o una cifra';
    default:
      return 'es de un tipo que el juego no tiene';
  }
}

/** Por qué un rasgo no sirve, o null. Mira la forma del dato; si cabe en la pieza lo dice quien hace la malla. Pura. */
export function problemaDeRasgo(x: unknown): string | null {
  if (!esObjeto(x) || typeof x.id !== 'string' || !ID_RASGO.test(x.id)) return 'no tiene un id que se pueda guardar';
  const p = x.plano;
  if (!esObjeto(p) || !esVec(p.origenMm, COORDENADA_MAX_MM) || !esUnitario(p.normal) || !esUnitario(p.ejeU)) return 'no dice bien en qué cara va';
  const [n, u] = [p.normal, p.ejeU];
  if (Math.abs(n[0] * u[0] + n[1] * u[1] + n[2] * u[2]) > 1e-3) return 'no dice bien en qué cara va';
  if (!esPuntoCara(x.centroMm)) return 'no dice en qué punto de la cara va';
  if (!esNumero(x.giroGrados) || Math.abs(x.giroGrados) > 180) return 'tiene un giro fuera de −180° a 180°';
  if (!esNumero(x.hondoMm) || !esMedida(Math.abs(x.hondoMm))) return `necesita un hondo de ${MEDIDA_MIN_RASGO_MM} mm o más`;
  if (x.atravesar !== undefined && (x.atravesar !== true || x.hondoMm < 0)) return 'solo se atraviesa al hundir';
  return problemaDeForma(x.forma);
}

/**
 * Por qué el campo `rasgos` de una pieza no vale, o null (D-143). `malla` es la de la pieza: sin ella, o si su huella es otra, los rasgos no dicen cómo se hizo.
 * Un solo rasgo malo descarta la lista entera, porque ya no produce esa malla. Pensada para datos sin confianza (un plano de otra persona o un enlace): no lanza. Pura.
 */
export function problemaDeRasgos(x: unknown, malla: unknown): string | null {
  if (!esObjeto(x) || !Array.isArray(x.lista) || typeof x.huella !== 'string') return 'los dibujos están mal armados';
  if (x.lista.length === 0) return 'no hay ningún dibujo guardado';
  if (x.lista.length > MAX_RASGOS_POR_PIEZA) return `hay más de ${MAX_RASGOS_POR_PIEZA} dibujos en una pieza`;
  if (!mallaBienFormada(malla)) return 'la pieza no trae la forma que dejaron los dibujos';
  const ids = new Set<string>();
  for (const [i, r] of (x.lista as unknown[]).entries()) {
    const mal = problemaDeRasgo(r);
    if (mal) return `el dibujo ${i + 1} ${mal}`;
    const { id } = r as Rasgo;
    if (ids.has(id)) return `el dibujo ${i + 1} repite el id de otro`;
    ids.add(id);
  }
  if (x.base !== undefined && !(mallaBienFormada(x.base) && triangulosDeMalla(x.base) <= TOPE_TRIANGULOS_MALLA)) return 'la forma de partida está mal armada';
  if (x.huella !== huellaDeMalla(malla)) return 'la pieza cambió después de dibujarla';
  return null;
}

// — Lo que «Dibujar» cuenta a la pantalla (`DibujarEnCara.md` de BL-P13) —

/** Por qué no se aplicó un dibujo o un cambio, con sus cifras. La pieza queda como estaba. */
export type RechazoDibujo =
  | { codigo: 'cara-curva' }
  /** Una rueda, un motor…: su forma no se moldea (D-99). */
  | { codigo: 'no-moldeable' }
  /** El trazo no cerró: lo que falta entre sus puntas. */
  | { codigo: 'abierto'; separacionMm: number }
  /** Dónde se cruza (`cruceDeContorno`). */
  | { codigo: 'se-cruza'; en: PuntoCara }
  /** Más hondo dejaría la pared demasiado fina: lo que queda de ella. */
  | { codigo: 'pared'; quedanMm: number }
  | { codigo: 'no-cabe'; medidaMm: number; maximaMm: number }
  /** Los triángulos que tendría la pieza; el tope es `TOPE_TRIANGULOS_MALLA`. */
  | { codigo: 'tope'; triangulos: number };
export type CodigoRechazoDibujo = RechazoDibujo['codigo'];

/** Lo que pasó y conviene decir, sin que impida nada. */
export type AvisoDibujo =
  /** El primer dibujo de una pieza que no tenía malla. */
  | { tipo: 'pasa-a-malla' }
  /** Se esculpió encima: esos dibujos ya son parte de la forma. */
  | { tipo: 'se-fundio'; cuantos: number }
  /** El choque de un rasgo de más de `HONDO_SIN_CHOQUE_MM` se calcula aparte. */
  | { tipo: 'choque'; estado: 'calculando' | 'listo' };

// — Nombrar —

const NOMBRE_FORMA: Record<Exclude<TipoFormaRasgo, 'sello'>, string> = {
  circulo: 'Círculo',
  rectangulo: 'Rectángulo',
  esquinaRedonda: 'Redondeado',
  ranura: 'Ranura',
  contorno: 'A mano',
  trazo: 'Línea',
};
const NOMBRE_SELLO: Record<TipoSello, string> = { rejilla: 'Rejilla', tornillo: 'Tornillo', letra: 'Letra' };

/** Cómo se llama un rasgo en un aviso: su forma y su lugar entre las iguales («Círculo 2», «Letra 1»). Pura. */
export function nombreDeRasgo(lista: readonly Rasgo[], id: string): string {
  const nombre = (f: FormaRasgo) => (f.tipo === 'sello' ? NOMBRE_SELLO[f.sello] : NOMBRE_FORMA[f.tipo]);
  const i = lista.findIndex((r) => r.id === id);
  if (i < 0) return 'Dibujo';
  const n = nombre(lista[i]!.forma);
  return `${n} ${lista.slice(0, i + 1).filter((r) => nombre(r.forma) === n).length}`;
}
