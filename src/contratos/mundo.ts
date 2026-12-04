// Contrato del nodo `mundo-pruebas` (MAPA.md, D-15): escenario, apariciones y franjas por altitud.
import type { Vec3 } from './comunes';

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
