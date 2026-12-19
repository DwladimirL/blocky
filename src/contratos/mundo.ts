// Contrato del nodo `mundo-pruebas` (MAPA.md, D-15): escenario, apariciones y franjas por altitud.
import type { Vec3 } from './comunes';
import type { ConvoyEnVia, Via } from './rieles';

/**
 * `mesa` (D-44): la mesa del banco de pruebas, donde queda fija la pieza `anclaBanco` del vehículo.
 * F12 (D-107, aditivos; solo en la copia de la prueba, D-11):
 * - `suelto`: un objeto que se empuja (cuerpo dinámico con `masaKg` y `forma`); al reiniciar la prueba vuelve a su lugar.
 * - `cinematico`: un cuerpo que se mueve solo por su `recorrido` y empuja lo que encuentra (`kinematicPositionBased` de Rapier). Solo existe en el mundo: en el taller
 *   el empujador es el pistón (D-106).
 * - `cinta`: una cinta transportadora fija cuya cara de arriba corre a `cinta.velocidadMs` a lo largo de su +Z local.
 */
export type TipoElementoMundo = 'suelo' | 'rampa' | 'caja' | 'pista' | 'plataforma' | 'mesa' | 'suelto' | 'cinematico' | 'cinta';

/** Los tipos que añade F12 (D-107): los que arma el jugador en el modo «Escenario» (`escenario-armado`, D-105). */
export const TIPOS_ELEMENTO_F12 = ['suelto', 'cinematico', 'cinta'] as const satisfies readonly TipoElementoMundo[];

/** F12 (D-107): la forma de un elemento con cuerpo propio. `medidas` es la caja que lo envuelve: la esfera usa medidas[0] de diámetro; el cilindro, medidas[0] de diámetro y medidas[1] de alto (eje Y local). */
export type FormaElementoMundo = 'caja' | 'esfera' | 'cilindro';

/** F12 (D-107): el camino de un elemento `cinematico`, en m en el marco del mundo. Recorre `puntos` en orden a `velocidadMs`; con `vaiven` vuelve por el mismo camino, sin él salta del último al primero en bucle cerrado. */
export interface RecorridoElemento {
  /** Al menos dos puntos. El primero es donde empieza (su `posicion`). */
  puntos: Vec3[];
  /** Positiva, en m/s. */
  velocidadMs: number;
  vaiven: boolean;
}

/** Un elemento colisionable y visible. Caja orientada: centro, medidas y giro en grados (Euler XYZ). */
export interface ElementoMundo {
  id: string;
  tipo: TipoElementoMundo;
  posicion: Vec3;
  medidas: Vec3;
  rotacion: Vec3;
  friccion: number;
  /** F12 (D-107, aditivo, opcional): coeficiente de rebote, de 0 a 1 (regla `REGLA_REBOTE` de `catalogo.ts`). Ausente: 0, como hoy. */
  rebote?: number;
  /** F12 (aditivo; obligatoria en `suelto`): masa en kg, positiva. Los demás tipos son fijos o cinemáticos y no la usan. */
  masaKg?: number;
  /** F12 (aditivo, opcional): forma del cuerpo. Ausente: `caja`, como todos los elementos de antes. */
  forma?: FormaElementoMundo;
  /** F12 (aditivo; obligatorio en `cinematico`): el camino que sigue. */
  recorrido?: RecorridoElemento;
  /** F12 (aditivo; obligatoria en `cinta`): la velocidad de la superficie de arriba, en m/s, a lo largo de su +Z local; negativa corre al revés. */
  cinta?: { velocidadMs: number };
}

/** ¿Está bien armado un elemento? Si no, el motivo, para descartarlo con aviso y que el resto cargue (`escenario-armado`, D-105). */
export type ResultadoElemento = { ok: true } | { ok: false; motivo: string };

/** La fricción más alta que acepta `elementoBienFormado` en un elemento del mundo (los de fábrica usan hasta 1; el hielo y el asfalto caben). */
export const FRICCION_MAX_ELEMENTO = 2;

const esNumero = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const esVec3 = (x: unknown): x is Vec3 => Array.isArray(x) && x.length === 3 && x.every(esNumero);
const TIPOS_ELEMENTO: readonly string[] = ['suelo', 'rampa', 'caja', 'pista', 'plataforma', 'mesa', ...TIPOS_ELEMENTO_F12];
const FORMAS_ELEMENTO: readonly string[] = ['caja', 'esfera', 'cilindro'];

/**
 * Comprueba la forma de un elemento leído de un archivo o de IndexedDB (F12, D-107). Pide en todos: id, tipo conocido, posición, medidas positivas, giro y fricción de 0 a
 * `FRICCION_MAX_ELEMENTO`; si trae `rebote`, de 0 a 1; si trae `forma`, una de las tres. Por tipo: `suelto` necesita `masaKg` positiva;
 * `cinematico`, un `recorrido` de al menos dos puntos y velocidad positiva; `cinta`, su `cinta.velocidadMs` numérica. Un campo de F12 en un tipo que no lo usa se ignora.
 * Los elementos de fábrica de antes de F12 pasan sin cambios. Pura.
 */
export function elementoBienFormado(x: unknown): ResultadoElemento {
  if (!x || typeof x !== 'object') return { ok: false, motivo: 'no es un elemento' };
  const e = x as Partial<ElementoMundo>;
  if (typeof e.id !== 'string' || !e.id) return { ok: false, motivo: 'sin id' };
  if (typeof e.tipo !== 'string' || !TIPOS_ELEMENTO.includes(e.tipo)) return { ok: false, motivo: `tipo desconocido (${String(e.tipo)})` };
  if (!esVec3(e.posicion)) return { ok: false, motivo: 'posición no numérica' };
  if (!esVec3(e.medidas) || !e.medidas.every((m) => m > 0)) return { ok: false, motivo: 'medidas no positivas' };
  if (!esVec3(e.rotacion)) return { ok: false, motivo: 'giro no numérico' };
  if (!esNumero(e.friccion) || e.friccion < 0 || e.friccion > FRICCION_MAX_ELEMENTO) return { ok: false, motivo: 'fricción fuera de 0 a 2' };
  if (e.rebote !== undefined && !(esNumero(e.rebote) && e.rebote >= 0 && e.rebote <= 1)) return { ok: false, motivo: 'rebote fuera de 0 a 1' };
  if (e.forma !== undefined && !FORMAS_ELEMENTO.includes(e.forma)) return { ok: false, motivo: `forma desconocida (${String(e.forma)})` };
  if (e.tipo === 'suelto' && !(esNumero(e.masaKg) && e.masaKg > 0)) return { ok: false, motivo: 'masa no positiva' };
  if (e.tipo === 'cinematico') {
    const r = e.recorrido;
    if (!r || !Array.isArray(r.puntos) || r.puntos.length < 2) return { ok: false, motivo: 'recorrido de menos de dos puntos' };
    if (!r.puntos.every(esVec3)) return { ok: false, motivo: 'punto del recorrido no numérico' };
    if (!(esNumero(r.velocidadMs) && r.velocidadMs > 0)) return { ok: false, motivo: 'velocidad del recorrido no positiva' };
    if (typeof r.vaiven !== 'boolean') return { ok: false, motivo: 'recorrido sin vaivén (true o false)' };
  }
  if (e.tipo === 'cinta' && !(e.cinta && esNumero(e.cinta.velocidadMs))) return { ok: false, motivo: 'velocidad de la cinta no numérica' };
  return { ok: true };
}


export interface PuntoAparicion {
  id: string;
  posicion: Vec3;
  /** Rumbo en grados alrededor de Y. */
  rumboGrados: number;
}

/** Valores a partir de una altitud. Entre dos franjas se interpola de forma suave (nunca a saltos). */
export interface FranjaAltitud {
  desdeM: number;
  gravedadMs2: number;
  densidadAireKgM3: number;
  /** Color CSS en hex, p. ej. `#9cc7e8`. */
  colorCielo: string;
}

export interface EscenarioMundo {
  id: string;
  nombre: string;
  geometria: ElementoMundo[];
  apariciones: PuntoAparicion[];
  /** Ordenadas por `desdeM` creciente; la primera empieza en 0. */
  franjasAltitud: FranjaAltitud[];
  /** Más allá de este radio horizontal o por debajo de esta altura, el vehículo reaparece con aviso. */
  limites: { radioM: number; alturaMinM: number };
  /**
   * Solo el banco de pruebas (D-44): `mesa` es el id del elemento de tipo `mesa` de `geometria`.
   * `dinamometro` (F6, aditivo, opcional): true si el jugador encendió el freno variable que mide la curva del motor anclado; ausente o false, el banco frena como antes.
   */
  banco?: { mesa: string; dinamometro?: boolean };
  /**
   * F8 (BL-T8-CONTRATOS, aditivo, opcional): la vía puesta en este escenario para la prueba (`src/contratos/rieles.ts`). La vía del jugador se guarda aparte
   * (`ViaGuardada`) y la prueba la copia aquí al empezar; ausente, el escenario no tiene vía y todo sigue como antes.
   */
  via?: Via;
  /**
   * F8 (aditivo, opcional; solo con `via`): las creaciones que van sobre la vía en la prueba y sus enganches (opción 4b). La primera es la que se maneja;
   * ausente, la creación del taller aparece donde siempre (`apariciones`) o, si hay vía, sobre ella donde la ponga BL-T8-VIA.
   */
  convoy?: ConvoyEnVia;
}

/** ¿El banco del escenario apunta a una mesa que existe? true si el escenario no es un banco (D-44). */
export function bancoBienFormado(e: EscenarioMundo): boolean {
  if (e.banco === undefined) return true;
  return e.geometria.some((g) => g.id === e.banco!.mesa && g.tipo === 'mesa');
}

export interface CondicionesAltitud {
  gravedadMs2: number;
  densidadAireKgM3: number;
  colorCielo: string;
}
