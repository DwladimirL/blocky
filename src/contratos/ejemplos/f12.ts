// Datos de ejemplo de los contratos de F12 (interacción, BL-T12-CONTRATOS): materiales con fricción y rebote, la pieza cinta, un carro con cinta en el plano,
// los tres elementos armables del mundo (caja suelta, empujador cinemático, cinta) y un escenario armado con los tres, para que CONTACTO, OBJETOS, CINTA y MODO
// trabajen cada uno sin los demás. Las cifras son de ejemplo: las de cada material las pone BL-T12-CONTACTO en `src/catalogo/materiales.ts`, con su fuente.
import type { CatalogoPiezas, DefinicionPieza, MaterialPieza } from '../catalogo';
import type { EscenarioArmadoGuardado } from '../escenario-armado';
import { FORMATO_ESCENARIO, VERSION_ESCENARIO } from '../escenario-armado';
import type { ElementoMundo } from '../mundo';
import type { PlanoGuardado } from '../planos';
import type { GrafoSerializado, GrafoVehiculo } from '../vehiculo';
import { FORMATO_GRAFO, VERSION_GRAFO } from '../vehiculo';
import { CATALOGO_EJEMPLO } from './catalogo';
import { CARRO_F11_EJEMPLO } from './malla';
import { ESCENARIO_EJEMPLO } from './mundo';

/** Un material con fricción y rebote (cifras de ejemplo, sin fuente). */
export const MADERA_CONTACTO_EJEMPLO: MaterialPieza = { id: 'madera', nombre: 'Madera', densidadKgM3: 600, resistenciaMPa: 40, friccion: 0.5, rebote: 0.3 };
/** Un material de antes de F12: sin cifras de contacto, choca como hoy (fricción del agarre, rebote 0). */
export const ACERO_SIN_CONTACTO_EJEMPLO: MaterialPieza = { id: 'acero', nombre: 'Acero', densidadKgM3: 7850, resistenciaMPa: 250 };

const BLOQUE = CATALOGO_EJEMPLO.piezas.find((d) => d.id === 'bloque')!;

/** La pieza cinta (D-106): un bloque de 0,5 m cuya cara de arriba corre a lo largo de su +Z local, de −2 a 2 m/s, 1 m/s al colocarla. */
export const CINTA_PIEZA_EJEMPLO: DefinicionPieza = {
  ...BLOQUE,
  id: 'cinta',
  nombre: 'Cinta',
  descripcion: 'Cinta transportadora de 0,5 m: lo que se apoya encima avanza.',
  stats: [{ clave: 'velocidad', nombre: 'Velocidad de la cinta', valor: 1, unidad: 'm/s' }],
  cinta: { velocidadMs: [-2, 2], porDefectoMs: 1 },
};

/** El catálogo de ejemplo con la pieza cinta. */
export const CATALOGO_F12_EJEMPLO: CatalogoPiezas = { ...CATALOGO_EJEMPLO, piezas: [...CATALOGO_EJEMPLO.piezas, CINTA_PIEZA_EJEMPLO] };

/** El carro de F11 (con la malla en b1) y una cinta encima del chasis que corre hacia atrás a 0,5 m/s. */
export const CARRO_F12_EJEMPLO: GrafoVehiculo = {
  ...CARRO_F11_EJEMPLO,
  nombre: 'Carro de F12',
  piezas: [...CARRO_F11_EJEMPLO.piezas, { uid: 'k1', tipo: 'cinta', posicion: [0.25, 0.75, 0], rotacion: [0, 0, 0], enGrilla: true, cinta: { velocidadMs: -0.5 } }],
};

export const CARRO_F12_EJEMPLO_JSON: GrafoSerializado = { formato: FORMATO_GRAFO, version: VERSION_GRAFO, grafo: CARRO_F12_EJEMPLO };

export const PLANO_F12_EJEMPLO: PlanoGuardado = {
  id: 'plano-f12',
  nombre: 'Carro de F12',
  creado: '2026-12-18T17:40:00.000-08:00',
  actualizado: '2026-12-18T17:40:00.000-08:00',
  miniatura: null,
  vehiculo: CARRO_F12_EJEMPLO_JSON,
};

/** El mismo plano con la cinta mal armada (velocidad que no es un número): se abre con la de su definición. */
export const PLANO_F12_CINTA_ROTA_EJEMPLO: PlanoGuardado = {
  ...PLANO_F12_EJEMPLO,
  id: 'plano-f12-cinta-rota',
  vehiculo: {
    ...CARRO_F12_EJEMPLO_JSON,
    grafo: { ...CARRO_F12_EJEMPLO, piezas: CARRO_F12_EJEMPLO.piezas.map((p) => (p.uid === 'k1' ? { ...p, cinta: { velocidadMs: 'rápido' as unknown as number } } : p)) },
  },
};

/** Una caja suelta de 20 kg y 0,5 m que se empuja, con algo de rebote. */
export const CAJA_SUELTA_EJEMPLO: ElementoMundo = {
  id: 'caja-1',
  tipo: 'suelto',
  posicion: [2, 0.25, 6],
  medidas: [0.5, 0.5, 0.5],
  rotacion: [0, 0, 0],
  friccion: 0.6,
  rebote: 0.2,
  masaKg: 20,
  forma: 'caja',
};

/** Un empujador cinemático de 1 × 1 × 0,5 m que va y vuelve 4 m a lo largo de X a 0,8 m/s. */
export const EMPUJADOR_EJEMPLO: ElementoMundo = {
  id: 'empujador-1',
  tipo: 'cinematico',
  posicion: [-2, 0.5, 6],
  medidas: [1, 1, 0.5],
  rotacion: [0, 0, 0],
  friccion: 0.5,
  recorrido: {
    puntos: [
      [-2, 0.5, 6],
      [2, 0.5, 6],
    ],
    velocidadMs: 0.8,
    vaiven: true,
  },
};

/** Una cinta del mundo de 1 × 0,2 × 4 m que corre a 1 m/s hacia +Z (la de la medida de D-109). */
export const CINTA_MUNDO_EJEMPLO: ElementoMundo = {
  id: 'cinta-1',
  tipo: 'cinta',
  posicion: [0, 0.1, 10],
  medidas: [1, 0.2, 4],
  rotacion: [0, 0, 0],
  friccion: 0.5,
  cinta: { velocidadMs: 1 },
};

/** Un escenario armado sobre el suelo de ejemplo con los tres elementos (PA-22 c: uno de varios con nombre del terreno). */
export const ESCENARIO_ARMADO_EJEMPLO: EscenarioArmadoGuardado = {
  formato: FORMATO_ESCENARIO,
  version: VERSION_ESCENARIO,
  id: 'esc-ejemplo-1',
  nombre: 'Cinta y empujador',
  base: ESCENARIO_EJEMPLO.id,
  creado: '2026-12-18T17:40:00.000-08:00',
  actualizado: '2026-12-18T17:40:00.000-08:00',
  elementos: [CAJA_SUELTA_EJEMPLO, EMPUJADOR_EJEMPLO, CINTA_MUNDO_EJEMPLO],
};

/** Otro escenario del mismo terreno, más viejo (para la lista «Mis escenarios»). */
export const ESCENARIO_ARMADO_VACIO_EJEMPLO: EscenarioArmadoGuardado = {
  ...ESCENARIO_ARMADO_EJEMPLO,
  id: 'esc-ejemplo-2',
  nombre: 'Vacío',
  creado: '2026-12-18T17:00:00.000-08:00',
  actualizado: '2026-12-18T17:00:00.000-08:00',
  elementos: [],
};

/** Un escenario con elementos mal armados (masa 0, recorrido de un punto, velocidad no numérica, un tipo del terreno y un id repetido) y uno bueno. */
export const ESCENARIO_ARMADO_CON_FALLOS_EJEMPLO: EscenarioArmadoGuardado = {
  ...ESCENARIO_ARMADO_EJEMPLO,
  id: 'esc-ejemplo-fallos',
  nombre: 'Con fallos',
  elementos: [
    { ...CAJA_SUELTA_EJEMPLO, id: 'sin-masa', masaKg: 0 },
    { ...EMPUJADOR_EJEMPLO, id: 'un-punto', recorrido: { ...EMPUJADOR_EJEMPLO.recorrido!, puntos: [[0, 0.5, 0]] } },
    { ...CINTA_MUNDO_EJEMPLO, id: 'cinta-rota', cinta: { velocidadMs: Number.NaN } },
    { ...ESCENARIO_EJEMPLO.geometria[1]!, id: 'rampa-del-terreno' },
    CAJA_SUELTA_EJEMPLO,
    { ...CAJA_SUELTA_EJEMPLO, masaKg: 5 },
  ],
};
