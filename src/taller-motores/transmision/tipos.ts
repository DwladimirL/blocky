// Taller de motores (F21) · transmisión: qué es, sus topes y sus materiales. Todo este directorio es puro (sin DOM, Three ni audio) y en SI con la unidad en el nombre,
// para que lo use también el vehículo.

export type Acople = 'embrague' | 'convertidor';
export type Engranes = 'helicoidales' | 'rectos';
export type MaterialCardan = 'acero' | 'aluminio' | 'carbono';
export type TipoDiferencial = 'abierto' | 'autoblocante' | 'bloqueado';

export interface ConfigTransmision {
  nombreCaja: string;
  /** Entre el motor y la caja: un disco que se frota o aceite que empuja una turbina (convertidor de par). */
  acople: Acople;
  embragueDiametroMm: number;
  embragueDiscos: number;
  convertidorDiametroMm: number;
  /** Con él, el convertidor se vuelve rígido al rodar y deja de patinar. */
  convertidorBloqueo: boolean;
  /** Relación de cada marcha: vueltas que entran por cada vuelta que sale. */
  marchas: number[];
  cambioMs: number;
  engranes: Engranes;
  /** Separación entre los dos ejes de la caja: el tamaño de los engranes. */
  engraneTamanoMm: number;
  engraneAnchoMm: number;
  cardanMaterial: MaterialCardan;
  cardanDiametroMm: number;
  cardanParedMm: number;
  cardanLargoM: number;
  diferencial: TipoDiferencial;
  /** Diámetro de la corona, la rueda grande del diferencial. */
  coronaMm: number;
  relacionFinal: number;
}

export const CLAVES_TRANSMISION: readonly (keyof ConfigTransmision)[] = [
  'nombreCaja', 'acople', 'embragueDiametroMm', 'embragueDiscos', 'convertidorDiametroMm', 'convertidorBloqueo', 'marchas', 'cambioMs', 'engranes', 'engraneTamanoMm', 'engraneAnchoMm',
  'cardanMaterial', 'cardanDiametroMm', 'cardanParedMm', 'cardanLargoM', 'diferencial', 'coronaMm', 'relacionFinal',
];

export const RANGOS_TRANSMISION = {
  embragueDiametroMm: { min: 120, max: 500, paso: 5 },
  embragueDiscos: { min: 1, max: 6, paso: 1 },
  convertidorDiametroMm: { min: 180, max: 600, paso: 5 },
  cambioMs: { min: 40, max: 900, paso: 10 },
  engraneTamanoMm: { min: 40, max: 300, paso: 1 },
  engraneAnchoMm: { min: 6, max: 90, paso: 1 },
  cardanDiametroMm: { min: 25, max: 250, paso: 1 },
  cardanParedMm: { min: 1, max: 15, paso: 0.1 },
  cardanLargoM: { min: 0.2, max: 4, paso: 0.05 },
  coronaMm: { min: 80, max: 600, paso: 5 },
  relacionFinal: { min: 1.5, max: 8, paso: 0.01 },
} as const;

export interface DatosMaterial {
  nombre: string;
  /** Rigidez al estirarlo (E) y al torcerlo (G), en Pa. */
  elasticidadPa: number;
  torsionPa: number;
  densidadKgM3: number;
  /** Esfuerzo de corte que aguanta torciéndose, en Pa. */
  aguantaPa: number;
  nota: string;
}
// Acero cromado y aluminio: valores de manual redondeados. Carbono: un tubo de fibras cruzadas; su rigidez sale de la tabla de velocidades críticas de `cardan.ts`.
export const MATERIALES_CARDAN: Record<MaterialCardan, DatosMaterial> = {
  acero: { nombre: 'Acero', elasticidadPa: 205e9, torsionPa: 80e9, densidadKgM3: 7850, aguantaPa: 300e6, nota: 'El más fuerte por dinero. Pesado.' },
  aluminio: { nombre: 'Aluminio', elasticidadPa: 69e9, torsionPa: 26e9, densidadKgM3: 2700, aguantaPa: 140e6, nota: 'Ligero, pero aguanta la mitad que el acero.' },
  carbono: { nombre: 'Fibra de carbono', elasticidadPa: 68e9, torsionPa: 28e9, densidadKgM3: 1600, aguantaPa: 260e6, nota: 'El más ligero: aguanta más vueltas sin latiguear.' },
};
