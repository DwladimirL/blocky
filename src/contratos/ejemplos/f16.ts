// Datos de ejemplo de los contratos de F16 (conectores y rasgos, BL-T16-CONTRATOS), para que RASGOS, ENCAJAR y DIBUJAR trabajen cada uno sin los demás.
import type { Conector } from '../conectores';
import { PASO_CUADRICULA_M } from '../conectores';
import type { PlanoGuardado } from '../planos';
import { huellaDeMalla, type FormaRasgo, type PlanoCara, type Rasgo } from '../rasgos';
import type { GrafoSerializado, GrafoVehiculo, PiezaColocada } from '../vehiculo';
import { FORMATO_GRAFO, VERSION_GRAFO } from '../vehiculo';
import { BLOQUE_CON_HUECO_EJEMPLO, BLOQUE_MALLA_EJEMPLO } from './malla';
import { CARRO_EJEMPLO } from './vehiculo';

// — Conectores: uno de cada clase, con el punto de fábrica que nombra su unión —

/** Un botón (cuadrado de 70 mm de lado y 20 mm de alto) de la cara de arriba de un Bloque, a medio paso del centro. */
export const CONECTOR_BOTON_EJEMPLO: Conector = {
  id: 'boton-y+1',
  clase: 'boton',
  sexo: 'macho',
  posicion: [PASO_CUADRICULA_M / 2, 0.25, PASO_CUADRICULA_M / 2],
  eje: [0, 1, 0],
  radioM: 0.035,
  largoM: 0.02,
  punto: 'y+',
};
/** La base de abajo de un Bloque, donde entra un botón. */
export const CONECTOR_BASE_EJEMPLO: Conector = { ...CONECTOR_BOTON_EJEMPLO, id: 'base-y-1', sexo: 'hembra', posicion: [PASO_CUADRICULA_M / 2, -0.25, PASO_CUADRICULA_M / 2], eje: [0, -1, 0], punto: 'y-' };
/** Un agujero de la Viga (radio 0,04 m). */
export const CONECTOR_AGUJERO_EJEMPLO: Conector = { id: 'agujero-1', clase: 'agujero', sexo: 'hembra', posicion: [0, 0, 0], eje: [0, 1, 0], radioM: 0.04, largoM: 0.1, punto: 'agujero-1+' };
/** La Varilla como eje (radio 0,03 m: entra en el agujero). */
export const CONECTOR_EJE_EJEMPLO: Conector = { id: 'eje', clase: 'eje', sexo: 'macho', posicion: [0, 0, 0], eje: [1, 0, 0], radioM: 0.03, largoM: 1, punto: 'x+' };
/** Un pasador del mismo grueso. */
export const CONECTOR_PASADOR_EJEMPLO: Conector = { ...CONECTOR_EJE_EJEMPLO, id: 'pasador', clase: 'pasador', largoM: 0.2 };
/** Un eje más grueso que el agujero: no entra. */
export const CONECTOR_EJE_GRUESO_EJEMPLO: Conector = { ...CONECTOR_EJE_EJEMPLO, id: 'eje-grueso', radioM: 0.05 };

// — Rasgos —

/** La cara de arriba (+Y) de un Bloque de 0,5 m. */
export const PLANO_ARRIBA_EJEMPLO: PlanoCara = { origenMm: [0, 250, 0], normal: [0, 1, 0], ejeU: [1, 0, 0] };

/** Una forma de cada tipo, y un sello de cada uno. */
export const FORMAS_EJEMPLO: FormaRasgo[] = [
  { tipo: 'circulo', radioMm: 60 },
  { tipo: 'rectangulo', anchoMm: 200, altoMm: 200 },
  { tipo: 'esquinaRedonda', anchoMm: 200, altoMm: 120, radioMm: 30 },
  { tipo: 'ranura', largoMm: 180, anchoMm: 40 },
  { tipo: 'contorno', puntosMm: [[-60, -40], [70, -30], [20, 80]] },
  { tipo: 'trazo', puntosMm: [[-80, 0], [0, 30.5], [80, 0]], anchoMm: 12 },
  { tipo: 'sello', sello: 'rejilla', anchoMm: 200, altoMm: 120, barras: 5 },
  { tipo: 'sello', sello: 'tornillo', altoMm: 40 },
  { tipo: 'sello', sello: 'letra', letra: 'Ñ', altoMm: 150 },
];

/** El hueco de 200 × 200 mm y 100 mm de hondo de `BLOQUE_CON_HUECO_EJEMPLO`, como rasgo. */
export const RASGO_HUECO_EJEMPLO: Rasgo = { id: 'r1', plano: PLANO_ARRIBA_EJEMPLO, centroMm: [0, 0], giroGrados: 0, forma: { tipo: 'rectangulo', anchoMm: 200, altoMm: 200 }, hondoMm: 100 };

/** `b1` del carro de ejemplo con ese dibujo: la malla que produce y su huella. Parte de la forma de fábrica, así que no lleva `base`. */
export const PIEZA_B1_DIBUJADA_EJEMPLO: PiezaColocada = {
  ...(CARRO_EJEMPLO.piezas.find((p) => p.uid === 'b1') as PiezaColocada),
  malla: BLOQUE_CON_HUECO_EJEMPLO,
  rasgos: { lista: [RASGO_HUECO_EJEMPLO], huella: huellaDeMalla(BLOQUE_CON_HUECO_EJEMPLO) },
};

/** La misma, pero partiendo de una malla que ya tenía. */
export const PIEZA_B1_DIBUJADA_CON_BASE_EJEMPLO: PiezaColocada = { ...PIEZA_B1_DIBUJADA_EJEMPLO, rasgos: { ...PIEZA_B1_DIBUJADA_EJEMPLO.rasgos!, base: BLOQUE_MALLA_EJEMPLO } };

/** El carro de ejemplo con `b1` dibujada y la unión `u1` (`b1` con `b2`, `fija`) hecha con un botón. */
export const CARRO_F16_EJEMPLO: GrafoVehiculo = {
  ...CARRO_EJEMPLO,
  nombre: 'Carro de F16',
  piezas: CARRO_EJEMPLO.piezas.map((p) => (p.uid === 'b1' ? PIEZA_B1_DIBUJADA_EJEMPLO : p)),
  uniones: CARRO_EJEMPLO.uniones.map((u) => (u.uid === 'u1' ? { ...u, conector: { a: { id: 'base-x-1', clase: 'boton' }, b: { id: 'boton-x+1', clase: 'boton' } } } : u)),
};

export const CARRO_F16_EJEMPLO_JSON: GrafoSerializado = { formato: FORMATO_GRAFO, version: VERSION_GRAFO, grafo: CARRO_F16_EJEMPLO };

const FECHA = '2026-12-22T07:00:00.000-08:00';
export const PLANO_F16_EJEMPLO: PlanoGuardado = { id: 'plano-f16', nombre: 'Carro de F16', creado: FECHA, actualizado: FECHA, miniatura: null, vehiculo: CARRO_F16_EJEMPLO_JSON };
