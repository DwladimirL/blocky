// Contrato del nodo `mundo-pruebas` (MAPA.md, D-15): escenario, apariciones y franjas por altitud.
import type { Vec3 } from './comunes';

export type TipoElementoMundo = 'suelo' | 'rampa' | 'caja' | 'pista' | 'plataforma';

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
}

export interface CondicionesAltitud {
  gravedadMs2: number;
  densidadAireKgM3: number;
  colorCielo: string;
}
