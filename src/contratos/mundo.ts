// Contrato del nodo `mundo-pruebas` (MAPA.md, D-15): escenario, apariciones y franjas por altitud.
import type { Vec3 } from './comunes';
import type { ConvoyEnVia, Via } from './rieles';

/** `mesa` (D-44): la mesa del banco de pruebas, donde queda fija la pieza `anclaBanco` del vehículo. */
export type TipoElementoMundo = 'suelo' | 'rampa' | 'caja' | 'pista' | 'plataforma' | 'mesa';

/** Un elemento colisionable y visible. Caja orientada: centro, medidas y giro en grados (Euler XYZ). */
export interface ElementoMundo {
  id: string;
  tipo: TipoElementoMundo;
  posicion: Vec3;
  medidas: Vec3;
  rotacion: Vec3;
  friccion: number;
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
