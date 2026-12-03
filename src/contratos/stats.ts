// Contrato del nodo `calculo-stats` (MAPA.md, D-6): hoja de stats y diferencia entre dos grafos.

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
