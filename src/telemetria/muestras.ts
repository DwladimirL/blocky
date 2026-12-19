// Telemetría (BL-MJ-9) · el registro de la prueba: una muestra cada 100 ms de tiempo de prueba en un búfer circular de 5 min, con velocidad, rpm, potencia,
// energía y combustible usados y altura, leídos de lo que ya exportan la prueba (`SesionPrueba`) y la física (`Telemetria`). Lo que un vehículo no puede
// medir se guarda como NaN y sale «—» con su motivo, nunca 0. Puro (sin DOM): se prueba en Node.
import type { Telemetria } from '../contratos/fisica';
import type { BalanceCombustible, BalanceEnergia } from '../contratos/energia';

/** Cada cuánto se toma una muestra, en s de tiempo de prueba. */
export const PERIODO_MUESTRA_S = 0.1;
/** Cuánto guarda el búfer, en s (5 min). */
export const DURACION_BUFER_S = 300;
/** Muestras que caben en el búfer: 5 min a una cada 100 ms. */
export const CAPACIDAD_MUESTRAS = Math.round(DURACION_BUFER_S / PERIODO_MUESTRA_S);

export type ClaveVariable = 'velocidad' | 'rpm' | 'potencia' | 'energia' | 'altura' | 'combustible';

/** Una variable de la telemetría: su nombre en pantalla, su unidad, su columna del CSV, cuántos decimales y qué la mueve (regla de `Cifra`). */
export interface VariableTelemetria {
  clave: ClaveVariable;
  nombre: string;
  unidad: string;
  columna: string;
  decimales: number;
  queLaMueve: string;
  /** El token de `tokens.css` con que se dibuja su línea. */
  token: string;
  /** Rayas de su línea en px (vacío = llena), para no depender solo del color. */
  rayas: number[];
}

export const VARIABLES: readonly VariableTelemetria[] = [
  { clave: 'velocidad', nombre: 'Velocidad', unidad: 'km/h', columna: 'velocidad_kmh', decimales: 1, queLaMueve: 'Sube al acelerar y con más potencia; baja con masa, arrastre, cuesta y freno.', token: '--energy', rayas: [] },
  { clave: 'rpm', nombre: 'Giro del motor', unidad: 'rpm', columna: 'rpm', decimales: 0, queLaMueve: 'Sube al acelerar y con marchas cortas; baja con carga, cuesta y marchas largas.', token: '--curva-par', rayas: [7, 4] },
  { clave: 'potencia', nombre: 'Potencia', unidad: 'kW', columna: 'potencia_kw', decimales: 2, queLaMueve: 'La eléctrica que consumen motores y actuadores (en el banco, la que mide el freno): sube al acelerar y con más carga.', token: '--curva-potencia', rayas: [2, 3] },
  { clave: 'energia', nombre: 'Energía usada', unidad: 'Wh', columna: 'energia_usada_wh', decimales: 2, queLaMueve: 'La que salió de las baterías desde que empezó la prueba: sube más rápido con más potencia y más tiempo acelerando.', token: '--better', rayas: [10, 3, 2, 3] },
  { clave: 'altura', nombre: 'Altura', unidad: 'm', columna: 'altura_m', decimales: 2, queLaMueve: 'La del centro de masa: sube con el empuje y las cuestas; baja al caer o bajar.', token: '--code-nombre', rayas: [1, 2] },
  { clave: 'combustible', nombre: 'Combustible usado', unidad: 'L', columna: 'combustible_usado_l', decimales: 3, queLaMueve: 'El que gastaron los motores de cilindros desde que empezó la prueba: sube con más rpm, más cilindros y más carga.', token: '--warn', rayas: [5, 2] },
];

/** Lo que el registro lee de la prueba en cada cuadro: `SesionPrueba` lo cumple tal cual. */
export interface FuenteTelemetria {
  /** Segundos de prueba desde que empezó o desde el último reinicio. */
  readonly tiempoS: number;
  readonly telemetria: Telemetria;
  readonly balance: BalanceEnergia;
  readonly balanceCombustible: BalanceCombustible;
  readonly conMotorCilindros: boolean;
}

/** Una medida: el número, o null con el motivo de por qué este vehículo no la puede medir. */
export type Medida = { valor: number; motivo?: undefined } | { valor: null; motivo: string };

const sin = (motivo: string): Medida => ({ valor: null, motivo });
const con = (valor: number): Medida => (Number.isFinite(valor) ? { valor } : sin('La física no dio un número en este paso.'));

export const MOTIVOS = {
  sinMotor: 'Sin motor: no hay nada que gire.',
  sinBateria: 'Sin batería: no hay energía eléctrica que contar.',
  potenciaCilindros: 'Motor de cilindros sin batería: su potencia solo se mide en el banco con dinamómetro.',
  sinTanque: 'Sin motor de cilindros con tanque: no hay combustible que contar.',
} as const;

/** El punto de partida de una corrida: carga y litros al empezar, para contar lo usado. */
export interface Inicio {
  cargaWh: number;
  litros: number;
}

/** Las medidas de un instante de la prueba. `inicio`: carga y litros al empezar la corrida. Pura. */
export function medir(f: FuenteTelemetria, inicio: Inicio): Record<ClaveVariable, Medida> {
  const t = f.telemetria;
  const conBateria = f.balance.capacidadTotalWh > 0;
  const conTanque = f.conMotorCilindros && f.balanceCombustible.capacidadTotalL > 0;
  let potencia: Medida;
  if (t.dinamometro) potencia = con(t.dinamometro.potenciaKW);
  else if (t.ejesBanco?.length) potencia = con(t.ejesBanco.reduce((s, e) => s + e.potenciaKW, 0));
  else if (conBateria) potencia = con(f.balance.consumoW / 1000);
  else potencia = sin(f.conMotorCilindros ? MOTIVOS.potenciaCilindros : MOTIVOS.sinBateria);
  return {
    velocidad: con(t.velocidadKmh),
    rpm: t.rpmMotor === undefined ? sin(MOTIVOS.sinMotor) : con(t.rpmMotor),
    potencia,
    energia: conBateria ? con(Math.max(0, inicio.cargaWh - f.balance.cargaTotalWh)) : sin(MOTIVOS.sinBateria),
    altura: con(t.altitudM),
    combustible: conTanque ? con(Math.max(0, inicio.litros - f.balanceCombustible.litrosTotal)) : sin(MOTIVOS.sinTanque),
  };
}

/**
 * Búfer circular de muestras: `capacidad` instantes, cada uno con su tiempo y una columna por variable (NaN = no medible). Al llenarse pisa lo más viejo.
 * Sin memoria nueva por muestra (arreglos fijos): el registro no ensucia el recolector en cada cuadro.
 */
export class BuferTelemetria {
  readonly tiempos: Float64Array;
  readonly columnas: Record<ClaveVariable, Float64Array>;
  /** El último motivo de cada variable que no se pudo medir (null si siempre se midió). */
  readonly motivos: Record<ClaveVariable, string | null>;
  private inicio = 0;
  private n = 0;

  constructor(readonly capacidad = CAPACIDAD_MUESTRAS) {
    this.tiempos = new Float64Array(capacidad);
    this.columnas = {} as Record<ClaveVariable, Float64Array>;
    this.motivos = {} as Record<ClaveVariable, string | null>;
    for (const v of VARIABLES) {
      this.columnas[v.clave] = new Float64Array(capacidad);
      this.motivos[v.clave] = null;
    }
  }

  get largo(): number {
    return this.n;
  }

  vaciar(): void {
    this.inicio = 0;
    this.n = 0;
    for (const v of VARIABLES) this.motivos[v.clave] = null;
  }

  agregar(tiempoS: number, medidas: Record<ClaveVariable, Medida>): void {
    const i = (this.inicio + this.n) % this.capacidad;
    if (this.n < this.capacidad) this.n++;
    else this.inicio = (this.inicio + 1) % this.capacidad;
    this.tiempos[i] = tiempoS;
    for (const v of VARIABLES) {
      const m = medidas[v.clave];
      this.columnas[v.clave][i] = m.valor ?? NaN;
      if (m.valor === null) this.motivos[v.clave] = m.motivo;
    }
  }

  /** Índice real de la muestra `k` (0 = la más vieja que queda). */
  private indice(k: number): number {
    return (this.inicio + k) % this.capacidad;
  }

  tiempo(k: number): number {
    return this.tiempos[this.indice(k)]!;
  }

  /** El valor de la variable en la muestra `k`, o null si no se pudo medir. */
  valor(clave: ClaveVariable, k: number): number | null {
    const x = this.columnas[clave][this.indice(k)]!;
    return Number.isNaN(x) ? null : x;
  }

  /** true si la variable se midió en alguna muestra que queda. */
  medible(clave: ClaveVariable): boolean {
    for (let k = 0; k < this.n; k++) if (this.valor(clave, k) !== null) return true;
    return false;
  }

  /** Mínimo y máximo de la variable en lo que queda, o null si nunca se midió. */
  rango(clave: ClaveVariable): { min: number; max: number } | null {
    let min = Infinity;
    let max = -Infinity;
    for (let k = 0; k < this.n; k++) {
      const x = this.valor(clave, k);
      if (x === null) continue;
      if (x < min) min = x;
      if (x > max) max = x;
    }
    return min <= max ? { min, max } : null;
  }

  /** La muestra más cercana al tiempo `t` (búsqueda binaria; los tiempos suben), o -1 si está vacío. */
  cercana(t: number): number {
    if (this.n === 0) return -1;
    let a = 0;
    let b = this.n - 1;
    while (a < b) {
      const m = (a + b) >> 1;
      if (this.tiempo(m) < t) a = m + 1;
      else b = m;
    }
    if (a > 0 && Math.abs(this.tiempo(a - 1) - t) <= Math.abs(this.tiempo(a) - t)) return a - 1;
    return a;
  }
}

/**
 * El registro de una prueba: en cada cuadro mira el tiempo de prueba y, cada `PERIODO_MUESTRA_S`, guarda una muestra. Una prueba nueva o un reinicio (el tiempo
 * vuelve atrás) empieza una corrida nueva. Al salir de la prueba la última corrida queda para verla y exportarla.
 */
export class RegistroTelemetria {
  readonly bufer: BuferTelemetria;
  private fuente: FuenteTelemetria | null = null;
  private proximaS = 0;
  private ultimaS = -1;
  private inicio: Inicio = { cargaWh: 0, litros: 0 };
  /** Sube cada vez que entra una muestra o empieza una corrida: la interfaz redibuja solo si cambió. */
  version = 0;
  /** Cuántas corridas empezaron (la interfaz lo usa para saber que hay una nueva). */
  corridas = 0;

  constructor(capacidad = CAPACIDAD_MUESTRAS) {
    this.bufer = new BuferTelemetria(capacidad);
  }

  /** Un cuadro: `f` es la prueba en marcha, o null fuera de la prueba (entonces no hace nada y la corrida queda guardada). */
  cuadro(f: FuenteTelemetria | null): void {
    if (!f) return;
    const t = f.tiempoS;
    if (f !== this.fuente || t < this.ultimaS) this.empezar(f);
    this.ultimaS = t;
    if (t + 1e-9 < this.proximaS) return;
    this.bufer.agregar(t, medir(f, this.inicio));
    // La próxima, en la siguiente marca de 100 ms (si el cuadro llegó tarde no se rellena lo saltado).
    this.proximaS = (Math.floor(t / PERIODO_MUESTRA_S + 1e-6) + 1) * PERIODO_MUESTRA_S;
    this.version++;
  }

  private empezar(f: FuenteTelemetria): void {
    this.fuente = f;
    this.bufer.vaciar();
    this.proximaS = 0;
    this.ultimaS = -1;
    this.inicio = { cargaWh: f.balance.cargaTotalWh, litros: f.balanceCombustible.litrosTotal };
    this.corridas++;
    this.version++;
  }
}
