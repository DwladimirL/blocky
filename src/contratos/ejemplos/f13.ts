// Datos de ejemplo de los contratos de F13 (agua, clima y daño, BL-T13-CONTRATOS): el agua del «Mar», un barco de madera de 8 piezas, lluvia 0,7, oleaje de 1 m
// y 20 m, una hélice, un golpe que suelta una rueda y un carro con una unión rota, para que AGUA, CLIMA, DANO y HELICE trabajen cada uno sin los demás.
// Las cifras de umbrales y capacidades son de ejemplo, sin medir: las de verdad las pone BL-T13-DANO con su fuente.
import type { CatalogoPiezas, DefinicionPieza } from '../catalogo';
import type { EstadoClima, Oleaje, SesionClima } from '../clima';
import type { CapacidadUnion, DanoDePrueba, EventoGolpe, ResumenDano } from '../dano';
import { UMBRAL_ABOLLADURA_FRACCION } from '../dano';
import type { ElementoMundo, EscenarioMundo } from '../mundo';
import type { PlanoGuardado } from '../planos';
import type { GrafoSerializado, GrafoVehiculo, PiezaColocada, Union } from '../vehiculo';
import { FORMATO_GRAFO, VERSION_GRAFO } from '../vehiculo';
import { CATALOGO_EJEMPLO } from './catalogo';
import { CARRO_EJEMPLO } from './vehiculo';
import { ESCENARIO_EJEMPLO } from './mundo';

// — Agua —

/** El agua del «Mar» (D-119): 400 × 400 m, 10 m de hondo, superficie en calma a Y = 0, agua de mar (1 025 kg/m³) y con oleaje. */
export const AGUA_MAR_EJEMPLO: ElementoMundo = {
  id: 'agua-mar',
  tipo: 'agua',
  posicion: [0, -5, 60],
  medidas: [400, 10, 400],
  rotacion: [0, 0, 0],
  friccion: 0,
  agua: { nivelM: 0, densidadKgM3: 1025, conOleaje: true },
};

/** El agua de un «Lago» (D-119): calma siempre, agua dulce (sin `densidadKgM3`: 1 000 kg/m³). */
export const AGUA_LAGO_EJEMPLO: ElementoMundo = {
  id: 'agua-lago',
  tipo: 'agua',
  posicion: [0, -2, 40],
  medidas: [60, 4, 60],
  rotacion: [0, 0, 0],
  friccion: 0,
  agua: { nivelM: -0.2 },
};

/** Un terreno «Mar» de ejemplo: una playa (el suelo de siempre, cortado) y el agua delante. El de verdad lo pone BL-T13-AGUA en `src/mundo/escenarios.ts`. */
export const ESCENARIO_MAR_EJEMPLO: EscenarioMundo = {
  ...ESCENARIO_EJEMPLO,
  id: 'mar',
  nombre: 'Mar',
  geometria: [
    { id: 'playa', tipo: 'suelo', posicion: [0, -0.5, -20], medidas: [200, 1, 40], rotacion: [0, 0, 0], friccion: 1 },
    { id: 'rampa-botar', tipo: 'rampa', posicion: [0, -0.6, 2], medidas: [6, 0.4, 8], rotacion: [8, 0, 0], friccion: 1 },
    AGUA_MAR_EJEMPLO,
  ],
  apariciones: [{ id: 'orilla', posicion: [0, 0.5, -6], rumboGrados: 0 }],
};

/**
 * Un barco de madera de 8 piezas: un casco de 2 × 4 bloques de 0,5 m (1 × 2 × 0,5 m), todo madera (600 kg/m³), unidos fijos.
 * Con madera, flota: densidad media 600 < 1 000 kg/m³ (calado ≈ 0,5 × 600 / 1 000 = 0,3 m en agua dulce, sin medir en la física).
 */
const casco: [string, number, number][] = [
  ['c1', 0.25, 0.75],
  ['c2', -0.25, 0.75],
  ['c3', 0.25, 0.25],
  ['c4', -0.25, 0.25],
  ['c5', 0.25, -0.25],
  ['c6', -0.25, -0.25],
  ['c7', 0.25, -0.75],
  ['c8', -0.25, -0.75],
];
const fija = (uid: string, a: string, pa: string, b: string, pb: string): Union => ({ uid, tipo: 'fija', a: { pieza: a, punto: pa }, b: { pieza: b, punto: pb } });

export const BARCO_MADERA_EJEMPLO: GrafoVehiculo = {
  nombre: 'Barco de madera',
  piezas: casco.map(([uid, x, z]): PiezaColocada => ({ uid, tipo: 'bloque', posicion: [x, 0.25, z], rotacion: [0, 0, 0], enGrilla: true, material: 'madera' })),
  uniones: [
    fija('w1', 'c1', 'x-', 'c2', 'x+'),
    fija('w2', 'c3', 'x-', 'c4', 'x+'),
    fija('w3', 'c5', 'x-', 'c6', 'x+'),
    fija('w4', 'c7', 'x-', 'c8', 'x+'),
    fija('w5', 'c1', 'z-', 'c3', 'z+'),
    fija('w6', 'c3', 'z-', 'c5', 'z+'),
    fija('w7', 'c5', 'z-', 'c7', 'z+'),
    fija('w8', 'c2', 'z-', 'c4', 'z+'),
    fija('w9', 'c4', 'z-', 'c6', 'z+'),
    fija('w10', 'c6', 'z-', 'c8', 'z+'),
  ],
  cables: [],
  controles: [],
};

// — Clima y oleaje —

export const LLUVIA_07_EJEMPLO: EstadoClima = { tipo: 'lluvia', intensidad: 0.7 };
export const NIEVE_EJEMPLO: EstadoClima = { tipo: 'nieve', intensidad: 1 };
/** Oleaje de 1 m de valle a cresta y 20 m entre crestas, hacia +Z (peralte 1/20, bien por debajo de 1/7). */
export const OLEAJE_1M_20M_EJEMPLO: Oleaje = { alturaM: 1, longitudM: 20, direccionGrados: 0 };
export const SESION_LLUVIA_Y_OLEAJE_EJEMPLO: SesionClima = { clima: LLUVIA_07_EJEMPLO, oleaje: OLEAJE_1M_20M_EJEMPLO };

// — Hélice —

const BLOQUE = CATALOGO_EJEMPLO.piezas.find((d) => d.id === 'bloque')!;

/** Una hélice de barco de 0,4 m de diámetro y 0,3 m de paso (D-122). Se une al motor por su eje, como una rueda; su pieza de verdad la pone BL-T13-HELICE. */
export const HELICE_PIEZA_EJEMPLO: DefinicionPieza = {
  ...BLOQUE,
  id: 'helice',
  nombre: 'Hélice',
  descripcion: 'Hélice de barco: el motor la hace girar y empuja dentro del agua.',
  stats: [{ clave: 'diametro', nombre: 'Diámetro', valor: 0.4, unidad: 'm' }],
  helice: { diametroM: 0.4, pasoM: 0.3 },
};

export const CATALOGO_F13_EJEMPLO: CatalogoPiezas = { ...CATALOGO_EJEMPLO, piezas: [...CATALOGO_EJEMPLO.piezas, HELICE_PIEZA_EJEMPLO] };

// — Daño —

/** La capacidad de la bisagra de la rueda delantera derecha del carro de ejemplo (cifras de ejemplo, sin medir). */
export const CAPACIDAD_RUEDA_EJEMPLO: CapacidadUnion = { union: 'u8', capacidadN: 4000, seccionComunM2: 0.002, materialMasDebil: 'acero' };

/** Una unión sin cifra: una pieza sin material. No se corta por golpes. */
export const CAPACIDAD_SIN_CIFRA_EJEMPLO: CapacidadUnion = { union: 'u12', capacidadN: null, seccionComunM2: null, materialMasDebil: null, motivo: 'el motor no tiene material' };

/** Un golpe de 5 200 N en la rueda `r1` contra los 4 000 N que aguanta su bisagra `u8`: la suelta. */
export const GOLPE_SUELTA_RUEDA_EJEMPLO: EventoGolpe = {
  pieza: 'r1',
  union: 'u8',
  fuerzaN: 5200,
  umbralAbolladuraN: UMBRAL_ABOLLADURA_FRACCION * 4000,
  umbralCorteN: 4000,
  punto: [1.1, 0.3, 4.6],
  tiempoS: 3.2,
};

/** Un golpe de 2 500 N en la misma rueda: pasa la mitad (2 000 N) sin llegar a 4 000 N, así que la abolla y no la suelta. */
export const GOLPE_ABOLLA_EJEMPLO: EventoGolpe = { ...GOLPE_SUELTA_RUEDA_EJEMPLO, fuerzaN: 2500 };

/** Lo que la prueba devuelve tras el golpe: la rueda `r1` abollada al 60 % y su bisagra `u8` cortada. */
export const DANO_PRUEBA_EJEMPLO: DanoDePrueba = { abolladuras: [{ pieza: 'r1', abolladura: 0.6, punto: [0.1, 0, 0.2] }], unionesRotas: ['u8'] };

export const RESUMEN_DANO_EJEMPLO: ResumenDano = {
  lineas: [
    {
      tipo: 'suelta',
      pieza: 'r1',
      union: 'u8',
      cifra: { nombre: 'Golpe', valor: 5200, unidad: 'N', estimada: false, queLaMueve: 'Lo sube chocar más rápido o con más masa; lo baja una unión con más capacidad.', decimales: 0 },
      motivo: 'Golpe de 5 200 N contra 4 000 N que aguanta la unión.',
    },
    {
      tipo: 'abollada',
      pieza: 'r1',
      cifra: { nombre: 'Abolladura', valor: 60, unidad: '%', estimada: false, queLaMueve: 'La sube un golpe más cerca de lo que aguanta la unión.', decimales: 0 },
      motivo: 'Golpe de más de la mitad de lo que aguanta la unión.',
    },
  ],
};

/** El carro de ejemplo con el daño de vuelta en el taller (D-121): la rueda `r1` abollada y su bisagra `u8` rota (en rojo, no une en la prueba siguiente). */
export const CARRO_DANADO_EJEMPLO: GrafoVehiculo = {
  ...CARRO_EJEMPLO,
  nombre: 'Carro dañado',
  piezas: CARRO_EJEMPLO.piezas.map((p) => (p.uid === 'r1' ? { ...p, dano: { abolladura: 0.6, punto: [0.1, 0, 0.2] } } : p)),
  uniones: CARRO_EJEMPLO.uniones.map((u) => (u.uid === 'u8' ? { ...u, rota: true as const } : u)),
};

export const CARRO_DANADO_EJEMPLO_JSON: GrafoSerializado = { formato: FORMATO_GRAFO, version: VERSION_GRAFO, grafo: CARRO_DANADO_EJEMPLO };

export const PLANO_F13_DANADO_EJEMPLO: PlanoGuardado = {
  id: 'plano-f13-danado',
  nombre: 'Carro dañado',
  creado: '2026-12-18T21:50:00.000-08:00',
  actualizado: '2026-12-18T21:50:00.000-08:00',
  miniatura: null,
  vehiculo: CARRO_DANADO_EJEMPLO_JSON,
};

/** El mismo plano con el daño mal armado (abolladura de 3 y `rota: 'sí'`): se abre intacto. */
export const PLANO_F13_DANO_ROTO_EJEMPLO: PlanoGuardado = {
  ...PLANO_F13_DANADO_EJEMPLO,
  id: 'plano-f13-dano-roto',
  vehiculo: {
    ...CARRO_DANADO_EJEMPLO_JSON,
    grafo: {
      ...CARRO_DANADO_EJEMPLO,
      piezas: CARRO_DANADO_EJEMPLO.piezas.map((p) => (p.uid === 'r1' ? { ...p, dano: { abolladura: 3, punto: [0, 0, 0] } } : p)),
      uniones: CARRO_DANADO_EJEMPLO.uniones.map((u) => (u.uid === 'u8' ? { ...u, rota: 'sí' as unknown as true } : u)),
    },
  },
};
