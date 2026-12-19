// Nodo `simulacion-fisica` (F13, D-122): el empuje de una hélice de barco. Pura, sin Rapier: recibe el giro, el avance, la medida de la hélice y el fluido
// donde está su centro, y devuelve el empuje a lo largo de su eje y el par que le pide al motor. `simulacion.ts` y el tren motriz la enganchan (BL-T13-CIERRE-A).
//
// Modelo (coeficientes de aguas abiertas, la forma estándar de la hidrodinámica de hélices):
//   T = K_T · ρ · n² · D⁴     Q = K_Q · ρ · n² · D⁵     J = V_a ÷ (n · D)
// con n en vueltas por segundo, D el diámetro en m, ρ la densidad del agua y V_a la velocidad del agua que entra a la hélice a lo largo de su eje.
// Fuente: J. Carlton, «Marine Propellers and Propulsion» (2.ª ed., 2007), cap. 6 (coeficientes adimensionales K_T, K_Q, J), y G. Kuiper, «The Wageningen
// Propeller Series» (MARIN, 1992), curvas de aguas abiertas de la serie B. Las curvas de la serie B se aproximan aquí por rectas en J (4 palas, relación de área
// 0,70), que es como se leen en el tramo de trabajo (de J = 0 al empuje nulo):
//   K_T(J) = K_T0 · (1 − J ÷ J0)      con K_T0 ≈ 0,45 · (P/D) y J0 ≈ 1,1 · (P/D)
//   K_Q(J) = K_Q0 · (1 − 0,75 · J ÷ J0)  con K_Q0 ≈ 0,065 · (P/D)^1,7
// Escrito como n² · K(J) = K0 · (n² − c · n · V_a ÷ (D · J0)), no tiene división por n: con la hélice quieta, empuje y par son 0, y es continuo al pasar por 0 rpm.
// Al revés (rpm negativas) empuja hacia atrás con la misma curva (simplificación: una hélice real empuja algo menos marcha atrás).
//
// Fuera del agua no empuja (D-122: «la hélice no está en el agua»). Cerca de la superficie, lo que empuja va con la fracción del disco bajo el agua, para que el
// oleaje no la encienda y apague de golpe.
import type { HelicePieza } from '../contratos/catalogo';
import type { Vec3 } from '../contratos/comunes';
import type { Cifra } from '../contratos/stats';

/** Densidad del aire a nivel del mar, en kg/m³: la hélice no empuja en él (D-122), solo se usa para decir dónde está. */
export const DENSIDAD_AIRE_REF_KGM3 = 1.225;
/** Desde qué densidad un fluido cuenta como agua, en kg/m³ (el contrato acepta de 500 a 1 500; el aire, ≈ 1,2). */
export const DENSIDAD_MIN_AGUA_KGM3 = 100;

/** Pendientes de la aproximación por rectas de la serie B de Wageningen (4 palas, área 0,70). Ver la cabecera. */
export const KT0_POR_PD = 0.45;
export const J0_POR_PD = 1.1;
export const KQ0_BASE = 0.065;
export const KQ0_EXPONENTE_PD = 1.7;
/** Cuánto baja el par con el avance respecto del empuje: K_Q llega al empuje nulo con 1 − 0,75 = 25 % de K_Q0, como en la serie B. */
export const KQ_CAIDA_EN_J0 = 0.75;
/** La serie B se midió de P/D 0,5 a 1,4; fuera de [0,4, 1,6] se usa el borde (una hélice muy rara no da cifras sin sentido). */
export const PD_MIN = 0.4;
export const PD_MAX = 1.6;

const MOTIVO_FUERA = 'la hélice no está en el agua';

/** Dónde está el centro de la hélice: en el agua (con su densidad y cuánto bajo la superficie) o en el aire. */
export type FluidoHelice =
  | {
      tipo: 'agua';
      densidadKgM3: number;
      /** Profundidad del centro bajo la superficie, en m (positiva = bajo el agua). Si falta, la hélice está entera sumergida. */
      profundidadCentroM?: number;
    }
  | { tipo: 'aire' };

export interface EntradaHelice {
  helice: HelicePieza;
  /** Giro de la hélice en rpm, con signo: positivo empuja hacia +Z local (adelante). */
  rpm: number;
  /** Velocidad del agua que entra a la hélice a lo largo de su eje, en m/s (positiva = el barco avanza hacia donde empuja). Si falta, 0 (barco quieto). */
  avanceMs?: number;
  fluido: FluidoHelice;
}

export interface SalidaHelice {
  /** Empuje a lo largo del eje de la hélice (+Z local), en N, con signo. 0 fuera del agua. */
  empujeN: number;
  /** Par que la hélice le pide al motor, en N·m, con el signo del giro (lo que el motor debe vencer). 0 fuera del agua. */
  parPedidoNm: number;
  /** Potencia que absorbe del eje, en W (par × giro), siempre ≥ 0 al empujar. */
  potenciaW: number;
  /** Coeficiente de avance J = V_a ÷ (n · D); null con la hélice quieta. */
  avanceJ: number | null;
  /** Fracción del disco bajo el agua, de 0 a 1. */
  sumergida: number;
  /** Por qué empuja 0 cuando no es por el giro: «la hélice no está en el agua». */
  motivo?: string;
}

/** Relación paso ÷ diámetro que usan los coeficientes, dentro de [PD_MIN, PD_MAX]. Pura. */
export function relacionPaso(h: HelicePieza): number {
  const pd = h.pasoM / h.diametroM;
  return Math.min(PD_MAX, Math.max(PD_MIN, Number.isFinite(pd) ? pd : 1));
}

/** Los coeficientes a avance cero y el avance de empuje nulo de una hélice. Pura. */
export function coeficientesHelice(h: HelicePieza): { kt0: number; kq0: number; j0: number } {
  const pd = relacionPaso(h);
  return { kt0: KT0_POR_PD * pd, kq0: KQ0_BASE * Math.pow(pd, KQ0_EXPONENTE_PD), j0: J0_POR_PD * pd };
}

/**
 * Fracción del disco bajo el agua según la profundidad de su centro: 0 con el centro a medio diámetro o más sobre la superficie, 1 a medio diámetro o más
 * bajo ella, y en línea recta entre medio (0,5 con el centro justo en la superficie). Pura.
 */
export function fraccionSumergida(profundidadCentroM: number, diametroM: number): number {
  if (!(diametroM > 0)) return profundidadCentroM > 0 ? 1 : 0;
  const f = 0.5 + profundidadCentroM / diametroM;
  return Math.min(1, Math.max(0, f));
}

/** El empuje y el par de una hélice en este instante. Pura. */
export function empujeHelice(e: EntradaHelice): SalidaHelice {
  const { helice: h, fluido } = e;
  const n = (Number.isFinite(e.rpm) ? e.rpm : 0) / 60; // vueltas por segundo
  const va = Number.isFinite(e.avanceMs ?? 0) ? (e.avanceMs ?? 0) : 0;
  const d = h.diametroM;
  const enAgua = fluido.tipo === 'agua' && fluido.densidadKgM3 >= DENSIDAD_MIN_AGUA_KGM3;
  const sumergida = enAgua ? (fluido.profundidadCentroM === undefined ? 1 : fraccionSumergida(fluido.profundidadCentroM, d)) : 0;
  const avanceJ = n !== 0 ? va / (Math.abs(n) * d) : null;
  if (!enAgua || sumergida <= 0) return { empujeN: 0, parPedidoNm: 0, potenciaW: 0, avanceJ, sumergida: 0, motivo: MOTIVO_FUERA };
  const rho = fluido.densidadKgM3;
  const { kt0, kq0, j0 } = coeficientesHelice(h);
  const an = Math.abs(n);
  // n² · K(J) sin dividir por n: n·|n| lleva el sentido del giro; el avance le resta (o suma, si va hacia atrás) proporcional a |n|.
  const baseT = n * an - (an * va) / (d * j0);
  const baseQ = n * an - (KQ_CAIDA_EN_J0 * an * va) / (d * j0);
  const empujeN = sumergida * kt0 * rho * baseT * d ** 4;
  // El par que pide sigue al giro y nunca lo empuja (una hélice arrastrada por el agua frena, no acelera el eje en este modelo).
  const q = sumergida * kq0 * rho * baseQ * d ** 5;
  const parPedidoNm = n === 0 ? 0 : Math.sign(n) * Math.max(0, Math.sign(n) * q);
  const potenciaW = Math.abs(parPedidoNm * 2 * Math.PI * n);
  return { empujeN: limpio(empujeN), parPedidoNm: limpio(parPedidoNm), potenciaW: limpio(potenciaW), avanceJ, sumergida };
}

/**
 * Lo más que puede frenar el par de la hélice al eje en un paso sin darle la vuelta al giro: |par| ≤ inercia × |ω| ÷ dt. Con un paso de 1/60 s y una hélice
 * grande y liviana, el par cuadrático podría invertir el giro de un paso a otro; `simulacion.ts` recorta con esto. Pura.
 */
export function parAcotadoNm(parNm: number, omegaRadS: number, inerciaKgM2: number, dtS: number): number {
  if (!(inerciaKgM2 > 0 && dtS > 0)) return parNm;
  const tope = (inerciaKgM2 * Math.abs(omegaRadS)) / dtS;
  return Math.sign(parNm) * Math.min(Math.abs(parNm), tope);
}

/** Lo que `simulacion.ts` aplica en este paso, en el marco del mundo. */
export interface FuerzasHelice extends SalidaHelice {
  /** Fuerza de empuje sobre el cuerpo de la hélice, en N, a lo largo de su eje. */
  fuerzaN: Vec3;
  /** Par de reacción sobre el cuerpo de la hélice, en N·m: contra su giro, a lo largo del eje. */
  parN: Vec3;
}

/**
 * El empuje y el par de la hélice como vectores del mundo. `ejeMundo` es su +Z local en el mundo (unitario o no), `omegaEjeRadS` su giro alrededor de ese eje
 * (positivo = empuja hacia el eje), `velocidadMs` la del centro de la hélice respecto del agua. Pura.
 */
export function fuerzasHelice(
  helice: HelicePieza,
  ejeMundo: Vec3,
  omegaEjeRadS: number,
  velocidadMs: Vec3,
  fluido: FluidoHelice,
  acotar?: { inerciaKgM2: number; dtS: number },
): FuerzasHelice {
  const largo = Math.hypot(ejeMundo[0], ejeMundo[1], ejeMundo[2]);
  const eje: Vec3 = largo > 0 ? [ejeMundo[0] / largo, ejeMundo[1] / largo, ejeMundo[2] / largo] : [0, 0, 1];
  const avanceMs = velocidadMs[0] * eje[0] + velocidadMs[1] * eje[1] + velocidadMs[2] * eje[2];
  const rpm = (omegaEjeRadS * 60) / (2 * Math.PI);
  const s = empujeHelice({ helice, rpm, avanceMs, fluido });
  const par = acotar ? parAcotadoNm(s.parPedidoNm, omegaEjeRadS, acotar.inerciaKgM2, acotar.dtS) : s.parPedidoNm;
  return {
    ...s,
    parPedidoNm: par,
    fuerzaN: [eje[0] * s.empujeN, eje[1] * s.empujeN, eje[2] * s.empujeN],
    parN: [-eje[0] * par, -eje[1] * par, -eje[2] * par],
  };
}

/** Cuánto avanzaría en una vuelta sin resbalar, por el giro: la «velocidad de paso», en m/s. El barco va algo más lento (resbalamiento). Pura. */
export function velocidadDePasoMs(h: HelicePieza, rpm: number): number {
  return (h.pasoM * rpm) / 60;
}

/** El empuje con el barco quieto en el agua dulce (a punto fijo), como `Cifra` para el taller: estimado, con unidad y qué lo mueve. Pura. */
export function cifraEmpujeEnAgua(h: HelicePieza | undefined, rpm: number | null, densidadKgM3 = 1000): Cifra {
  const base: Omit<Cifra, 'valor' | 'motivo'> = {
    nombre: 'Empuje en el agua',
    unidad: 'N',
    estimada: true,
    queLaMueve: 'Sube con más giro (al cuadrado), más diámetro o más paso; fuera del agua es 0.',
    decimales: 0,
  };
  if (!h) return { ...base, valor: null, motivo: 'no es una hélice' };
  if (rpm === null || !Number.isFinite(rpm)) return { ...base, valor: null, motivo: 'ningún motor la mueve' };
  return { ...base, valor: empujeHelice({ helice: h, rpm, fluido: { tipo: 'agua', densidadKgM3 } }).empujeN };
}

const limpio = (x: number): number => (Number.isFinite(x) && Math.abs(x) > 1e-12 ? x : 0);
