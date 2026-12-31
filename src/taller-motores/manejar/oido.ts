// Taller de motores (F21) · «Manejar»: desde dónde se oye el carro y por qué caminos llega su sonido: derecho, por cada pared y por el techo. Puro.
// En el juego X es la izquierda del carro. El lado de un sonido va de −1, el oído izquierdo, a 1, el derecho.
import type { ClaveMicrofono } from '../capas';
import { CERCA_M, SONIDO_MS, type LugarCamino } from './lugares';

export type ClaveCamara = 'atras' | 'motor' | 'cabina' | 'orilla';

export const CAMARAS: Record<ClaveCamara, { nombre: string; nota: string; microfono: ClaveMicrofono; atrasM: number; altoM: number }> = {
  atras: { nombre: 'Atrás', nota: 'Detrás del carro: manda el escape.', microfono: 'escape', atrasM: 5, altoM: 1.6 },
  motor: { nombre: 'Motor', nota: 'Pegado al motor: el metal y la toma de aire.', microfono: 'bloque', atrasM: 1.5, altoM: 1.2 },
  cabina: { nombre: 'Cabina', nota: 'Adentro: los vidrios dejan pasar los graves.', microfono: 'cabina', atrasM: 2, altoM: 1.1 },
  orilla: { nombre: 'Orilla', nota: 'Quieto junto al camino: agudo al venir y grave al irse. Más velocidad, más cambio.', microfono: 'escape', atrasM: 0, altoM: 1.5 },
};

/** La cámara de la orilla espera a la derecha del camino y, cuando el carro ya se alejó, salta al sitio siguiente. */
export const ORILLA_CADA_M = 240;
const ORILLA_X_M = -7;
const FUENTE_ALTO_M = 0.5;

export interface Punto {
  /** Metros recorridos por el camino, metros a la izquierda de su eje y metros sobre el suelo. */
  sM: number;
  xM: number;
  altoM: number;
}

export const carroEn = (sM: number, xM: number): Punto => ({ sM, xM, altoM: FUENTE_ALTO_M });

export function orejaDe(k: ClaveCamara, carro: Punto): Punto {
  const c = CAMARAS[k];
  if (k === 'orilla') return { sM: Math.round(carro.sM / ORILLA_CADA_M) * ORILLA_CADA_M, xM: ORILLA_X_M, altoM: c.altoM };
  return { sM: carro.sM - c.atrasM, xM: carro.xM, altoM: c.altoM };
}

export const distanciaM = (a: Punto, b: Punto): number => Math.hypot(a.sM - b.sM, a.xM - b.xM, a.altoM - b.altoM);

/**
 * Lo fuerte que llega a la orilla: entero al pasar enfrente y menos cuanto más lejos. De verdad cae 6 dB por cada doble de distancia; aquí, 4,8, para que se oiga venir y perderse.
 */
export const fuerzaA = (m: number): number => (-ORILLA_X_M / Math.max(-ORILLA_X_M, m)) ** 0.8;

/** Por cuánto se multiplica el tono de algo que se acerca a esa velocidad; alejándose es negativa. */
export const tonoDoppler = (acercaMs: number): number => SONIDO_MS / (SONIDO_MS - acercaMs);

export interface Llegada {
  /** Lo que recorre el sonido, en metros; de ahí salen su retraso y su fuerza. */
  recorreM: number;
  fuerza: number;
  lado: number;
}

/** Lo que recorre hasta una oreja quieta el sonido que llega ahora: el carro lo soltó más atrás de donde ya va. De ahí sale entero el efecto Doppler. */
export function recorridoM(carro: Punto, oreja: Punto, velMs: number): number {
  const d = distanciaM(carro, oreja);
  const jala = (carro.sM - oreja.sM) * velMs;
  const c2 = SONIDO_MS ** 2 - velMs ** 2;
  return (SONIDO_MS * (Math.sqrt(jala ** 2 + c2 * d ** 2) - jala)) / c2;
}
/** Por qué lado llega: de donde estaba el carro al soltarlo. La orilla mira al camino, así que pasa de izquierda a derecha. */
const ladoOrilla = (carro: Punto, oreja: Punto, velMs: number, recorreM: number): number => (carro.sM - (velMs * recorreM) / SONIDO_MS - oreja.sM) / Math.max(1, recorreM);

/** El sonido que llega sin tocar nada. */
export function directo(k: ClaveCamara, carro: Punto, oreja: Punto, velMs = 0): Llegada {
  if (k !== 'orilla') return { recorreM: distanciaM(carro, oreja), fuerza: 1, lado: 0 };
  const recorreM = recorridoM(carro, oreja, velMs);
  return { recorreM, fuerza: fuerzaA(recorreM), lado: ladoOrilla(carro, oreja, velMs, recorreM) };
}

/** Un rebote suena como otro carro del otro lado de la pared, a la misma distancia que este (método de las imágenes). */
function rebota(carro: Punto, imagen: Punto, oreja: Punto, l: LugarCamino, k: ClaveCamara, lado: number, velMs: number): Llegada {
  const vuelve = Math.sqrt(1 - l.absorbe);
  if (k === 'orilla') {
    const recorreM = recorridoM(imagen, oreja, velMs);
    return { recorreM, fuerza: vuelve * fuerzaA(recorreM), lado: ladoOrilla(imagen, oreja, velMs, recorreM) };
  }
  // Las cámaras que van con el carro lo oyen siempre igual de fuerte: el rebote se mide contra eso.
  const cerca = Math.max(CERCA_M, distanciaM(carro, oreja));
  const recorreM = distanciaM(imagen, oreja);
  return { recorreM, fuerza: (vuelve * cerca) / Math.max(cerca, recorreM), lado };
}

/** Los rebotes de la pared izquierda, la derecha y el techo, en ese orden; `null` donde está abierto. */
export function rebotes(k: ClaveCamara, carro: Punto, oreja: Punto, l: LugarCamino, velMs = 0): (Llegada | null)[] {
  return [
    l.izqM === null ? null : rebota(carro, { ...carro, xM: 2 * l.izqM - carro.xM }, oreja, l, k, -0.9, velMs),
    l.derM === null ? null : rebota(carro, { ...carro, xM: -2 * l.derM - carro.xM }, oreja, l, k, 0.9, velMs),
    l.techoM === null ? null : rebota(carro, { ...carro, altoM: 2 * l.techoM - carro.altoM }, oreja, l, k, 0, velMs),
  ];
}

/** Lo que deja pasar una fila de vigas: 1 al pasar frente a una, casi nada en medio. */
export function frenteAViga(sM: number, cadaM: number): number {
  const x = Math.abs(sM / cadaM - Math.round(sM / cadaM)) * cadaM;
  return 0.12 + 0.88 * Math.exp(-((x / 1.3) ** 2));
}
