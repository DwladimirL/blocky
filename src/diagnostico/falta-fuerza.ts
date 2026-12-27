// Nodo `diagnostico-fallas` (MAPA.md, D-36): el aviso «Falta fuerza». Cuando el motor no alcanza para subir una cuesta, dice cuánto par
// pide la cuesta en las ruedas motrices y cuánto da el tren motriz, para que el jugador sepa qué cambiar. Puro (sin Rapier ni DOM).
// Si no se puede calcular lo que falta (sin pendiente medible, sin ruedas motrices), no inventa una cifra: «—» con su motivo (RD-10).
import type { HojaStats } from '../contratos/stats';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import { COEF_RODADURA } from '../fisica/constantes';
import { esCategoriaRueda } from '../fisica/ruedas';
import type { TelemetriaTransmision } from '../contratos/transmision';
import { parDeLaQueMasEmpuja, parDeMarchasPuestas, paresPorMarcha, type ParesPorMarcha } from '../stats/transmision';
import { aporteTren } from '../stats/tren';
import { datosTrenVia } from '../stats/tren-via';
import { GRAVEDAD_REF } from '../vehiculo/geometria';
import type { BuscarDef } from '../vehiculo/geometria';

/**
 * Un recurso que no alcanza: lo que se pide y lo que hay, en la misma unidad. F4 lo sube a contrato tal cual (`D-45`: el mayor déficit
 * entre lo pedido y lo disponible es el causante principal cuando ninguna pieza pasa su capacidad).
 */
export interface DeficitRecurso {
  recurso: 'par';
  pedido: number;
  disponible: number;
  unidad: 'N·m';
}

/** Acelerador desde el que se considera que el jugador pide todo (fracción de 0 a 1). */
export const ACELERADOR_A_FONDO = 0.9;
/**
 * BL-T9-CIERRE (respuesta 1a de la revisión de F9, 2026-12-06): desde este acelerador también sale el aviso, con la cifra para ese acelerador. Bajo él no se pide
 * avanzar (el dedo apenas toca el joystick) y no se avisa. El par del acelerador a medias es lineal (BL-T9-VIA, D21): tienes = par a fondo × acelerador.
 */
export const ACELERADOR_MINIMO_AVISO = 0.2;
/** Bajo esta inclinación no hay cuesta que medir, en grados. */
export const CUESTA_MIN_GRADOS = 3;
/** Bajo esta velocidad el vehículo está detenido en la cuesta, en km/h. */
export const VELOCIDAD_DETENIDO_KMH = 2;
/** Tiempo seguido detenido (o cayendo hacia atrás) a fondo antes de que salga el aviso, en ms. */
export const ESPERA_AVISO_MS = 1000;
/**
 * Velocidad vertical, en m/s, bajo la cual el vehículo no está ganando altura. Un camión que sube despacio pero sube supera esta cifra;
 * uno detenido la ronda y uno que cae hacia atrás está muy por debajo.
 */
export const SUBE_MIN_MS = 0.05;

/**
 * El par que pide una cuesta en las ruedas motrices, sumado entre todas, en N·m: peso por la componente de la pendiente más la resistencia
 * a la rodadura, por el radio de la rueda: `m · g · (sen θ + Crr · cos θ) · r`. Crr es `COEF_RODADURA` de la física (0,015), la misma
 * que usa la simulación en cada neumático, así que la cifra y la cuesta salen de la misma fórmula.
 */
export function parPedidoCuestaNm(masaKg: number, radioM: number, inclinacionGrados: number, crr = COEF_RODADURA, g = GRAVEDAD_REF): number {
  const a = (inclinacionGrados * Math.PI) / 180;
  return masaKg * g * (Math.sin(a) + crr * Math.cos(a)) * radioM;
}

/** Con qué empuje se da por arrancado un vehículo en llano, en m/s²: llega a 10 km/h en 10 s. Con menos, vencida la rodadura, se queda a paso de hormiga. */
export const ARRANQUE_REF_MS2 = 10 / 3.6 / 10;

/** El par que pide arrancar en llano, sumado entre las ruedas, en N·m: vencer la rodadura y todavía ganar `ARRANQUE_REF_MS2`. */
export const parPedidoArranqueNm = (masaKg: number, radioM: number): number => parPedidoCuestaNm(masaKg, radioM, 0) + masaKg * ARRANQUE_REF_MS2 * radioM;

/** Lo que el cálculo necesita del vehículo: sale de la hoja de stats y del tren motriz, una vez al entrar a la prueba. */
export interface DatosCuesta {
  /** Masa total en kg, o null si no se puede calcular. */
  masaKg: number | null;
  /** Radio de la rueda motriz más chica, en m, o null si no hay ruedas motrices. */
  radioM: number | null;
  /** Par en las ruedas motrices, sumado (`parRueda` de la hoja), o null con su motivo. */
  parRuedaNm: number | null;
  /** Por qué no hay par en las ruedas (lo da la hoja), si no lo hay. */
  motivoPar?: string;
  ruedasMotrices: number;
  /** BL-T17-ARREGLOS (H3): el motor mueve las ruedas por cable, sin ejes ni caja. Sin reducción puede no alcanzar ni en llano, y ahí también se avisa. */
  porCable?: boolean;
  /** F19: el par en las ruedas de cada marcha de sus transmisiones armadas, y el que dan los demás motores. `parRuedaNm` cuenta la marcha que más empuja; al manejar vale la puesta. */
  porMarcha?: { pares: ParesPorMarcha; restoNm: number };
}

/** Los datos del vehículo para el cálculo, leídos de lo que exportan `src/stats/` (hoja y tren motriz). */
export function datosCuesta(grafo: GrafoVehiculo, def: BuscarDef, hoja: Pick<HojaStats, 'masa' | 'parRueda'>): DatosCuesta {
  // F8 (cierre de la tanda 3): un tren sobre ruedas de tren toma masa (con sus vagones), radio y par de `datosTrenVia`, como la hoja del tren:
  // sin esto, un tren eléctrico salía sin radio y «Falta fuerza» sin cifra.
  const via = datosTrenVia(grafo, def);
  const tren = aporteTren(grafo, def);
  const porMarcha = (parNm: number | null): Pick<DatosCuesta, 'porMarcha'> => {
    if (!tren.transmisiones) return {};
    const deEllas = tren.transmisiones.reduce((s, t) => s + (parDeLaQueMasEmpuja(t) ?? 0), 0);
    return { porMarcha: { pares: paresPorMarcha(tren.transmisiones), restoNm: Math.max(0, (parNm ?? 0) - deEllas) } };
  };
  if (via.ruedasTren > 0)
    return {
      masaKg: via.masaKg,
      radioM: via.radioM,
      parRuedaNm: via.parRuedaNm,
      ...(via.parRuedaNm === null && via.motivoPar ? { motivoPar: via.motivoPar } : {}),
      ruedasMotrices: via.ruedasMotrices,
      ...porMarcha(via.parRuedaNm),
    };
  // Por cable el par lo comparten todas las ruedas: `aporteTren` no cuenta ninguna como motriz.
  const porCable = tren.motores > 0 && tren.ruedasMotrices === 0 && tren.radioM !== null;
  const masa = hoja.masa.valor;
  const par = hoja.parRueda.valor;
  return {
    masaKg: masa !== null && Number.isFinite(masa) && masa > 0 ? masa : null,
    radioM: tren.radioM !== null && tren.radioM > 0 ? tren.radioM : null,
    parRuedaNm: par !== null && Number.isFinite(par) ? par : null,
    ...(par === null && hoja.parRueda.motivo ? { motivoPar: hoja.parRueda.motivo } : {}),
    ruedasMotrices: porCable ? grafo.piezas.filter((p) => esCategoriaRueda(def(p.tipo)?.categoria)).length : tren.ruedasMotrices,
    ...(porCable ? { porCable } : {}),
    ...porMarcha(par),
  };
}

/** El resultado del cálculo: un déficit con su cifra, «—» con su motivo, o que el par alcanza. */
export type ResultadoFaltaFuerza = { tipo: 'deficit'; deficit: DeficitRecurso } | { tipo: 'sin-cifra'; motivo: string } | { tipo: 'alcanza'; deficit: DeficitRecurso };

/**
 * Cuánto par falta para subir esta cuesta. «Sin cifra» cuando no se puede calcular (sin pendiente medible, sin ruedas motrices, sin masa):
 * el HUD dice «—» con el motivo, nunca un número inventado. En llano solo hay cuenta con el motor por cable: la de arrancar (`parPedidoArranqueNm`).
 */
export function calcularFaltaFuerza(d: DatosCuesta, inclinacionGrados: number | null | undefined): ResultadoFaltaFuerza {
  const medible = inclinacionGrados !== null && inclinacionGrados !== undefined && Number.isFinite(inclinacionGrados);
  const enLlano = medible && inclinacionGrados <= CUESTA_MIN_GRADOS;
  if (!medible || (enLlano && !(d.porCable && inclinacionGrados >= -CUESTA_MIN_GRADOS)))
    return { tipo: 'sin-cifra', motivo: 'sin pendiente medible' };
  if (d.ruedasMotrices === 0 || d.radioM === null) return { tipo: 'sin-cifra', motivo: (d.porMarcha && d.motivoPar) || 'no hay ruedas motrices' };
  if (d.masaKg === null) return { tipo: 'sin-cifra', motivo: 'no se puede calcular la masa' };
  if (d.parRuedaNm === null) return { tipo: 'sin-cifra', motivo: d.motivoPar ?? 'no se puede calcular el par en las ruedas' };
  const deficit: DeficitRecurso = { recurso: 'par', pedido: enLlano ? parPedidoArranqueNm(d.masaKg, d.radioM) : parPedidoCuestaNm(d.masaKg, d.radioM, inclinacionGrados), disponible: d.parRuedaNm, unidad: 'N·m' };
  return deficit.pedido > deficit.disponible ? { tipo: 'deficit', deficit } : { tipo: 'alcanza', deficit };
}

/** Una lectura para el detector: lo que el jugador pide y lo que hace el vehículo. */
export interface LecturaFaltaFuerza {
  /** Fracción del acelerador (eje `acelerar` de la entrada), de -1 a 1. */
  acelerador: number;
  inclinacionGrados: number;
  velocidadKmh: number;
  /** Velocidad vertical en m/s (positiva al subir). */
  velocidadVerticalMs: number;
  ahoraMs: number;
  /**
   * F8 (BL-T8-ENGANCHE, criterio 10b): la masa que arrastra en este paso, en kg: la de la creación que se maneja más la de todas las enganchadas a ella
   * (`Telemetria.tren.masaTotalKg`). Si llega, manda sobre la masa de `DatosCuesta` (un vagón que se soltó ya no cuenta). Ausente: la de `DatosCuesta`.
   */
  masaKg?: number;
  /** F19: `Telemetria.transmisiones`: con ellas cuenta el par de la marcha puesta. Ausente, el de la que más empuja. */
  transmisiones?: readonly TelemetriaTransmision[];
}

/** F19: los datos de la cuesta con el par de las marchas puestas. En neutro o con el camino cortado no hay par, y se dice por qué. Pura. */
export function conMarchasPuestas(d: DatosCuesta, transmisiones: readonly TelemetriaTransmision[] | undefined): DatosCuesta {
  if (!d.porMarcha || !transmisiones?.length) return d;
  const { parNm, motivo } = parDeMarchasPuestas(d.porMarcha.pares, transmisiones);
  const parRuedaNm = parNm + d.porMarcha.restoNm;
  return parRuedaNm > 0 ? { ...d, parRuedaNm } : { ...d, parRuedaNm: null, ...(motivo ? { motivoPar: motivo } : {}) };
}

/** F8: los datos de la cuesta con la masa del convoy enganchado (`Telemetria.tren.masaTotalKg`), si se conoce y es válida. */
export function conMasaConvoy(d: DatosCuesta, masaKg: number | null | undefined): DatosCuesta {
  return masaKg !== null && masaKg !== undefined && Number.isFinite(masaKg) && masaKg > 0 ? { ...d, masaKg } : d;
}

/** El aviso «Falta fuerza» listo para el HUD. Con `deficit` lleva las dos cifras; sin él, `motivo` dice por qué no hay cifra. */
export interface AvisoFaltaFuerza {
  tipo: 'falta-fuerza';
  titulo: 'Falta fuerza';
  deficit: DeficitRecurso | null;
  motivo?: string;
  queLoMueve: string;
  /**
   * BL-T9-CIERRE (respuesta 1a de la revisión de F9): el acelerador de esta lectura (0 a 1) cuando no iba a fondo, y si a fondo el par alcanza (`aFondoSube`) con el par que habría
   * a fondo. Ausentes a fondo: el aviso es el de siempre.
   */
  acelerador?: number;
  aFondoSube?: boolean;
  disponibleAFondo?: number;
}

export const QUE_MUEVE_FALTA_FUERZA =
  'Sube con la pendiente y la masa del vehículo, y con ruedas más grandes; baja con más motores, más cilindrada o una caja de cambios de más relación. Pon en las ruedas motrices el par que pide y sube.';

/**
 * Cuándo sale el aviso (D-36, ampliado por la respuesta 1a de la revisión de F9): acelerador pedido (≥ 0,2), en una cuesta de más de 3°, sin avanzar — bajo 2 km/h sin ganar
 * altura, o cayendo hacia atrás — durante más de 1 s seguido. Se va en cuanto el vehículo avanza (gana altura) o el jugador suelta el acelerador. A medio
 * acelerador la cifra «tienes» es la de ese acelerador y el aviso dice si a fondo sube. Con el motor por cable sale también en llano (BL-T17-ARREGLOS).
 */
export class DetectorFaltaFuerza {
  private desdeMs: number | null = null;

  constructor(readonly datos: DatosCuesta) {}

  /** ¿El vehículo está atascado en la cuesta en esta lectura? */
  static atascado(l: Omit<LecturaFaltaFuerza, 'ahoraMs'>, porCable = false): boolean {
    if (!(l.acelerador >= ACELERADOR_MINIMO_AVISO) || !(l.inclinacionGrados > (porCable ? -CUESTA_MIN_GRADOS : CUESTA_MIN_GRADOS))) return false;
    const cae = l.velocidadVerticalMs < -SUBE_MIN_MS;
    const detenido = l.velocidadKmh < VELOCIDAD_DETENIDO_KMH && l.velocidadVerticalMs <= SUBE_MIN_MS;
    return cae || detenido;
  }

  leer(l: LecturaFaltaFuerza): AvisoFaltaFuerza | null {
    if (!DetectorFaltaFuerza.atascado(l, this.datos.porCable)) {
      this.desdeMs = null;
      return null;
    }
    this.desdeMs ??= l.ahoraMs;
    if (l.ahoraMs - this.desdeMs <= ESPERA_AVISO_MS) return null;
    const r = calcularFaltaFuerza(conMarchasPuestas(conMasaConvoy(this.datos, l.masaKg), l.transmisiones), l.inclinacionGrados);
    if (r.tipo === 'sin-cifra') return { tipo: 'falta-fuerza', titulo: 'Falta fuerza', deficit: null, motivo: r.motivo, queLoMueve: QUE_MUEVE_FALTA_FUERZA };
    if (l.acelerador >= ACELERADOR_A_FONDO) {
      // Si el par alcanza y aun así no avanza, la causa es otra (agarre, capacidad): la dicen «Rueda patina» o «Motor ahogado», no este aviso.
      return r.tipo === 'alcanza' ? null : { tipo: 'falta-fuerza', titulo: 'Falta fuerza', deficit: r.deficit, queLoMueve: QUE_MUEVE_FALTA_FUERZA };
    }
    // A medio acelerador: lo que tienes es la parte del par a fondo que pide el acelerador.
    const acelerador = Math.min(1, l.acelerador);
    const deficit: DeficitRecurso = { ...r.deficit, disponible: r.deficit.disponible * acelerador };
    if (deficit.pedido <= deficit.disponible) return null;
    return { tipo: 'falta-fuerza', titulo: 'Falta fuerza', deficit, queLoMueve: QUE_MUEVE_FALTA_FUERZA, acelerador, aFondoSube: r.tipo === 'alcanza', disponibleAFondo: r.deficit.disponible };
  }

  reiniciar(): void {
    this.desdeMs = null;
  }
}
