// Contrato del nodo `calculo-stats` (MAPA.md, D-6): hoja de stats y diferencia entre dos grafos.
import { nombreMarcha } from './transmision';

export const CLAVES_STAT = [
  'masa',
  'centroMasaAltura',
  'potencia',
  'empuje',
  'empujePeso',
  'balanceEnergia',
  'autonomia',
  'velocidadMax',
  'sustentacion',
  'distanciaFrenado',
  'radioGiro',
  'tiempoEmpuje',
  'altitudMax',
  // Las siete cifras del motor de cilindros (D-32, D-33). Salen «—» con su motivo si el vehículo no tiene motor de cilindros.
  'cilindrada',
  'parMotor',
  'potenciaMotor',
  'rpmMotor',
  'consumoMotor',
  'combustibleRestante',
  'autonomiaCombustible',
  // Las dos cifras del tren motriz (D-30, D-34): par en las ruedas motrices y tiempo de 0 a 30 km/h. Mismo comportamiento que las del motor: «—» con su motivo sin motor de cilindros.
  'parRueda',
  'aceleracion',
  // F4. `tiempoDespliegue` (D-39): lo que tarda el mecanismo más lento en ir de reposo a activo; «—» sin actuadores.
  // `frecuenciaSuspension` y `hundimientoSuspension` (D-43): salen «—» hasta que la tanda 3 traiga las ruedas técnicas. El panel las oculta mientras salgan «—».
  'tiempoDespliegue',
  'frecuenciaSuspension',
  'hundimientoSuspension',
] as const;
export type ClaveStat = (typeof CLAVES_STAT)[number];

/**
 * Una cifra para la pantalla. Toda cifra lleva unidad y dice qué la sube o la baja (RD-10).
 * Si no se puede calcular, `valor` es null y `motivo` dice por qué: se muestra «—», nunca 0.
 */
export interface Cifra {
  nombre: string;
  valor: number | null;
  unidad: string;
  /** true si sale de fórmulas sobre el grafo (D-6); false si es una medida de la simulación. */
  estimada: boolean;
  /** Una línea: qué la sube y qué la baja. */
  queLaMueve: string;
  motivo?: string;
  /** Decimales para mostrarla. */
  decimales: number;
}

/** Para pintar verde o rojo en la vista previa. */
export type MejorSi = 'sube' | 'baja' | 'neutro';

export interface CifraStat extends Cifra {
  clave: ClaveStat;
  mejorSi: MejorSi;
}

export type HojaStats = Record<ClaveStat, CifraStat>;

export type Sentido = 'sube' | 'baja' | 'igual' | 'aparece' | 'desaparece';

export interface CambioStat {
  clave: ClaveStat;
  antes: CifraStat;
  despues: CifraStat;
  /** despues − antes, o null si alguno es «—». */
  delta: number | null;
  sentido: Sentido;
  /** true = verde, false = rojo, null = sin color. */
  esMejor: boolean | null;
}

export interface DiferenciaStats {
  antes: HojaStats;
  despues: HojaStats;
  cambios: CambioStat[];
}

// — F19 (D-172, BL-T19-CONTRATOS): las cifras de una transmisión armada. Van aparte de `HojaStats`, que siempre trae todas sus claves: un vehículo sin ella no las tiene. —

export interface CifrasDeMarcha {
  /** Como en `MarchaPuesta`: −1 la reversa, de 1 en adelante las demás. */
  marcha: number;
  /** Vueltas que entran en la caja por cada vuelta que sale. */
  relacion: number;
  /** Lo más que llega a las ruedas entre todas en esa marcha. */
  parRuedas: Cifra;
  /** Hasta dónde llega con el motor en el corte. */
  velocidad: Cifra;
}
export interface HojaTransmision {
  /** Lo más que llega a las ruedas entre todas, en la marcha que más empuja. */
  parRuedas: Cifra;
  /** Una por marcha de la caja; vacía si no hay caja. */
  marchas: CifrasDeMarcha[];
}

/**
 * La hoja de una transmisión con las cifras ya calculadas. Un valor null, o que no es finito, sale «—» con `motivo` (la frase de lo que falta, `FaltaGiro.motivo`), nunca 0. Pura.
 */
export function hojaTransmision(marchas: readonly { marcha: number; relacion: number; parRuedasNm: number | null; kmh: number | null }[], motivo = 'no se puede calcular con lo que hay'): HojaTransmision {
  const cifra = (nombre: string, x: number | null, unidad: string, queLaMueve: string): Cifra => {
    const valor = x !== null && Number.isFinite(x) ? x : null;
    return { nombre, valor, unidad, estimada: true, queLaMueve, ...(valor === null ? { motivo } : {}), decimales: 0 };
  };
  const QUE_MUEVE_EL_PAR = 'Sube con más par del motor y con relaciones más altas en la caja y en el diferencial; baja con relaciones más bajas.';
  const pares = marchas.flatMap((m) => (m.parRuedasNm !== null && Number.isFinite(m.parRuedasNm) ? [m.parRuedasNm] : []));
  return {
    parRuedas: cifra('Par en las ruedas', pares.length ? Math.max(...pares) : null, 'N·m', QUE_MUEVE_EL_PAR),
    marchas: marchas.map(({ marcha, relacion, parRuedasNm, kmh }) => ({
      marcha,
      relacion,
      parRuedas: cifra(`Par en ${nombreMarcha(marcha)}`, parRuedasNm, 'N·m', QUE_MUEVE_EL_PAR),
      velocidad: cifra(`Velocidad en ${nombreMarcha(marcha)}`, kmh, 'km/h', 'Sube con una relación más baja, ruedas más grandes o un motor que gira más; baja al revés.'),
    })),
  };
}
