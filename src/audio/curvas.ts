// Audio · curvas puras del sonido (BL-MJ-3): de las cifras de la física a frecuencias y volúmenes. Sin Web Audio: se prueban en Node.
// Todos los volúmenes van de 0 a 1 (fracción de la ganancia máxima de su voz); las frecuencias, en Hz.

/** Acota `v` entre `min` y `max`; un no-número vale `min`. Pura. */
export function acotar(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return Math.min(max, Math.max(min, v));
}

/** Rpm de ralentí con que suena un motor de cilindros parado o al mínimo: por debajo, el sonido no baja más. */
export const RPM_RALENTI = 800;
/** Tope de rpm que se oye (más arriba la frecuencia ya no sube: evita chillidos si la física da un pico). */
export const RPM_TOPE = 12000;
/** Pulsos por vuelta del zumbido de un motor eléctrico (sin cilindros). Supuesto: 4 polos, sin medir contra un motor real. */
export const PULSOS_VUELTA_ELECTRICO = 4;

/**
 * La frecuencia base del motor, en Hz. Con cilindros (motor de 4 tiempos): cada cilindro enciende una vez cada 2 vueltas, así que la frecuencia de
 * encendido es rpm / 60 × cilindros / 2 (4 cilindros a 3 000 rpm = 100 Hz). Sin cilindros (`cilindros` 0: eléctrico), un zumbido de
 * `PULSOS_VUELTA_ELECTRICO` pulsos por vuelta, sin ralentí. Las rpm se acotan a [ralentí, tope] en el de cilindros y a [0, tope] en el eléctrico. Pura.
 */
export function frecuenciaMotorHz(rpm: number, cilindros: number): number {
  const n = Math.max(0, Math.round(Number.isFinite(cilindros) ? cilindros : 0));
  if (n === 0) return (acotar(rpm, 0, RPM_TOPE) / 60) * PULSOS_VUELTA_ELECTRICO;
  return (acotar(rpm, RPM_RALENTI, RPM_TOPE) / 60) * (n / 2);
}

/**
 * Cuánto ruido de combustión se mezcla con el tono del motor, de 0 a 1: sube con la carga (el acelerador, de 0 a 1) y algo con las rpm. Un motor al
 * ralentí sin acelerar suena casi limpio (0,08); a fondo y arriba, 1. Pura.
 */
export function ruidoPorCarga(carga: number, rpm: number): number {
  const c = acotar(Math.abs(carga), 0, 1);
  const r = acotar(rpm / 6000, 0, 1);
  return acotar(0.08 + 0.72 * c + 0.2 * r * c, 0, 1);
}

/** Volumen del tono del motor, de 0 a 1: sube con las rpm y con la carga. Pura. */
export function volumenMotor(rpm: number, carga: number): number {
  const r = acotar(rpm / 6000, 0, 1);
  return acotar(0.35 + 0.35 * r + 0.3 * acotar(Math.abs(carga), 0, 1), 0, 1);
}

/** Impulso de un choque, en N·s, por debajo del cual no suena (un roce o un bache pequeño). */
export const IMPULSO_MIN_NS = 50;
/** Impulso, en N·s, con el que un golpe suena a volumen máximo (≈ 1 000 kg que pierden 5 m/s de golpe). */
export const IMPULSO_MAX_NS = 5000;

/**
 * El volumen de un golpe, de 0 a 1, según su impulso en N·s: 0 por debajo de `IMPULSO_MIN_NS`, 1 desde `IMPULSO_MAX_NS` y, entre medio, logarítmico
 * (el oído oye en escala de veces: el doble de impulso suma lo mismo en cualquier tramo). Pura.
 */
export function volumenGolpe(impulsoNs: number): number {
  if (!(impulsoNs > IMPULSO_MIN_NS)) return 0;
  return acotar(Math.log(impulsoNs / IMPULSO_MIN_NS) / Math.log(IMPULSO_MAX_NS / IMPULSO_MIN_NS), 0, 1);
}

/** La frecuencia del filtro de un golpe, en Hz: un golpe fuerte suena más grave y sordo (de 900 Hz el más suave a 140 Hz el más fuerte). Pura. */
export function tonoGolpeHz(impulsoNs: number): number {
  return 900 - 760 * volumenGolpe(impulsoNs);
}

/** Velocidad, en m/s, desde la que se oye el viento (18 km/h). */
export const VIENTO_DESDE_MS = 5;
/** Velocidad, en m/s, con que el viento suena al máximo (144 km/h). */
export const VIENTO_TOPE_MS = 40;

/** El volumen del viento, de 0 a 1: 0 por debajo de 5 m/s y crece con el cuadrado de la velocidad (como la presión del aire) hasta 1 a 40 m/s. Pura. */
export function volumenViento(velocidadMs: number): number {
  const f = acotar((Math.abs(velocidadMs) - VIENTO_DESDE_MS) / (VIENTO_TOPE_MS - VIENTO_DESDE_MS), 0, 1);
  return f * f;
}

/** La frecuencia del filtro del viento, en Hz: de 300 Hz (soplo grave) a 2 300 Hz (silbido) con la velocidad. Pura. */
export function tonoVientoHz(velocidadMs: number): number {
  return 300 + 2000 * Math.sqrt(volumenViento(velocidadMs));
}

/** Velocidad de lona, en m/s, con la que la cinta suena al máximo. */
export const CINTA_TOPE_MS = 3;

/** El volumen del rodar de una cinta, de 0 a 1: 0 parada y sube lineal con la velocidad de su lona hasta 1 a 3 m/s. Pura. */
export function volumenCinta(velocidadMs: number): number {
  return acotar(Math.abs(velocidadMs) / CINTA_TOPE_MS, 0, 1);
}

/** El traqueteo de los rodillos de la cinta, en golpes por segundo: 4 por cada m/s de lona (un rodillo cada 25 cm), al menos 2. Pura. */
export function ritmoCintaHz(velocidadMs: number): number {
  return Math.max(2, 4 * Math.abs(Number.isFinite(velocidadMs) ? velocidadMs : 0));
}

/** Desaceleración, en m/s², desde la que un cambio brusco de velocidad cuenta como golpe (≈ 2,5 g; un frenazo fuerte llega a ≈ 1 g). */
export const DESACELERACION_GOLPE_MS2 = 25;

/**
 * El impulso de un choque, en N·s, estimado del cambio de velocidad entre dos cuadros: masa × pérdida de velocidad, si la pérdida es más brusca que
 * `DESACELERACION_GOLPE_MS2`; si no, 0. La física no da hoy el impulso de contacto (pedido en la entrega de BL-MJ-3). Pura.
 */
export function impulsoDeFrenazo(masaKg: number, velAntesMs: number, velDespuesMs: number, dtS: number): number {
  if (!(masaKg > 0) || !(dtS > 0)) return 0;
  const perdida = Math.abs(velAntesMs) - Math.abs(velDespuesMs);
  if (!(perdida / dtS >= DESACELERACION_GOLPE_MS2)) return 0;
  return masaKg * perdida;
}

/** Volumen general por defecto (fracción) la primera vez, antes de que se elija uno. */
export const VOLUMEN_POR_DEFECTO = 0.7;

/** Preferencia de sonido guardada: volumen de 0 a 1, si está en silencio y si se oye el viento al manejar. */
export interface PreferenciaSonido {
  volumen: number;
  silencio: boolean;
  /** Apagado de fábrica: tapaba el motor. */
  viento: boolean;
}

/** Clave de `localStorage` de la preferencia. */
export const CLAVE_PREFERENCIA = 'blocky.sonido';

/** La preferencia guardada, o la de por defecto (silencio, volumen 70 %, sin viento) si no hay o está mal escrita. Pura salvo el `getItem`. */
export function leerPreferencia(almacen: Pick<Storage, 'getItem'> | null): PreferenciaSonido {
  const porDefecto: PreferenciaSonido = { volumen: VOLUMEN_POR_DEFECTO, silencio: true, viento: false };
  let texto: string | null = null;
  try {
    texto = almacen?.getItem(CLAVE_PREFERENCIA) ?? null;
  } catch {
    return porDefecto;
  }
  if (!texto) return porDefecto;
  try {
    const d = JSON.parse(texto) as Partial<PreferenciaSonido>;
    return {
      volumen: typeof d.volumen === 'number' && Number.isFinite(d.volumen) ? acotar(d.volumen, 0, 1) : VOLUMEN_POR_DEFECTO,
      silencio: typeof d.silencio === 'boolean' ? d.silencio : true,
      viento: d.viento === true,
    };
  } catch {
    return porDefecto;
  }
}

/** Guarda la preferencia; si el navegador no deja (modo privado, cuota), no pasa nada. */
export function guardarPreferencia(almacen: Pick<Storage, 'setItem'> | null, p: PreferenciaSonido): void {
  try {
    almacen?.setItem(CLAVE_PREFERENCIA, JSON.stringify({ volumen: acotar(p.volumen, 0, 1), silencio: p.silencio, viento: p.viento }));
  } catch {
    /* sin almacenamiento: la preferencia dura lo que la pestaña */
  }
}
