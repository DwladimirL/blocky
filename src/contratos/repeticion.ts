// Contrato del nodo `repeticion-prueba` (F15, D-129 a D-134): el estado que leen los mandos de la repetición y las órdenes que le dan.
// La repetición muestra los últimos segundos de la prueba: graba poses y las interpola (D-129), no vuelve a simular. Probar y repetir no escriben el grafo (D-11).
// Solo tipos, constantes y validadores puros. Quien graba y reproduce es `src/manejo/repeticion/`; los mandos, `src/ui/repeticion.ts`.
import type { Uid } from './comunes';

/** Cuánto se guarda de la prueba, en s (D-130). */
export const DURACION_REPETICION_S = 10;
/** Con menos de esto grabado no se abre: el control sale apagado con su motivo (D-132). */
export const MINIMO_REPETICION_S = 1;
/** Lo más que ocupa la grabación en memoria, en bytes (D-130: 8 MB). */
export const TOPE_REPETICION_BYTES = 8_000_000;
/** Las velocidades, de la normal a la más lenta (D-132). */
export const VELOCIDADES_REPETICION = [1, 0.5, 0.25] as const;
export type VelocidadRepeticion = (typeof VELOCIDADES_REPETICION)[number];
/** Cuánto mueven «atrás» y «adelante», en s (D-132). */
export const SALTO_REPETICION_S = 0.5;

/** Desde dónde se abrió: al cerrarla se vuelve allí. */
export type OrigenRepeticion = 'prueba' | 'taller';

/** Desde dónde se mira: `libre` (se gira a mano y acompaña al vehículo), la de persecución o una pieza cámara del vehículo (D-42). */
export type CamaraRepeticion = { tipo: 'libre' } | { tipo: 'persecucion' } | { tipo: 'pieza'; pieza: Uid };

/**
 * Por qué no se puede abrir: aún no hay 1 s grabado, el vehículo y los objetos no caben en memoria, no se ha probado desde que se abrió el juego, o la grabación ya
 * no vale (cambió el terreno o se abrió Vía o Mundo, D-132). Los dos últimos los da quien guarda la grabación al volver al taller: ahí no hay `Grabacion`.
 */
export type MotivoSinRepeticion = 'poca-grabacion' | 'no-cabe' | 'sin-prueba' | 'caducada';

/** ¿Se puede abrir? Si no, el motivo y su texto para la pantalla; con `poca-grabacion`, también cuánto lleva, en s. */
export type DisponibilidadRepeticion = { ok: true } | { ok: false; motivo: MotivoSinRepeticion; texto: string; grabadoS?: number };

/** En el taller, sin haber probado. */
export const SIN_PRUEBA_QUE_REPETIR: DisponibilidadRepeticion = {
  ok: false,
  motivo: 'sin-prueba',
  texto: `Prueba el vehículo primero: se graban los últimos ${DURACION_REPETICION_S} s.`,
};

/** La grabación ya no vale. `causa`: lo que la borró, como sigue a «se borró al» («abrir Mundo», «cambiar el terreno»). Pura. */
export function repeticionCaducada(causa: string): DisponibilidadRepeticion {
  return { ok: false, motivo: 'caducada', texto: `Ya no está: se borró al ${causa}. Prueba de nuevo.` };
}

/** Una marca de la barra de tiempo: lo que se soltó o se abolló, o el corte de una reaparición (a través de él no se interpola). */
export interface MarcaRepeticion {
  tipo: 'se-solto' | 'se-abollo' | 'reaparicion';
  /** Dónde va en la barra, en s desde el principio de la repetición. */
  instanteS: number;
  /** Las piezas de la marca (vacío en una reaparición) y sus nombres, en el mismo orden: el que puso el jugador o el del catálogo. */
  piezas: Uid[];
  nombres: string[];
}

/** Lo que leen los mandos. Los tiempos van en s desde el principio de la repetición (0) hasta `duracionS`. */
export interface EstadoRepeticion {
  disponible: DisponibilidadRepeticion;
  /** Si la última vez se cerró por un fallo al mostrarla: el texto para el aviso. Se puede volver a abrir. */
  fallo: string | null;
  /** De dónde se abrió, o null si está cerrada. */
  abiertaDesde: OrigenRepeticion | null;
  /** Cuánto hay grabado, en s (hasta `DURACION_REPETICION_S`). */
  duracionS: number;
  /** 60, o 30 si a 60 no cabía en `TOPE_REPETICION_BYTES`. El tope baja las muestras, nunca los segundos (D-130). */
  muestrasPorSegundo: 60 | 30;
  instanteS: number;
  velocidad: VelocidadRepeticion;
  enMarcha: boolean;
  /** true en el último instante grabado: reproducir otra vez empieza desde el principio. */
  alFinal: boolean;
  camara: CamaraRepeticion;
  /** Las cámaras que se pueden elegir, en orden (vacío con la repetición cerrada). */
  camaras: CamaraRepeticion[];
  marcas: MarcaRepeticion[];
  /** Lo que marcaba la prueba en este instante: velocidad en km/h y altitud en m; null con la repetición cerrada. */
  lectura: { velocidadKmh: number; altitudM: number } | null;
}

/** Lo que piden los mandos (D-132). */
export type OrdenRepeticion =
  | { orden: 'abrir'; desde: OrigenRepeticion }
  | { orden: 'cerrar' }
  | { orden: 'reproducir' }
  | { orden: 'pausar' }
  /** Lleva a un instante, en s desde el principio (se recorta a lo grabado). */
  | { orden: 'ir-a'; instanteS: number }
  /** Adelanta o atrasa, en s (`SALTO_REPETICION_S` con el botón). */
  | { orden: 'saltar'; segundos: number }
  /** Adelanta o atrasa un número entero de muestras y pausa. */
  | { orden: 'saltar-muestras'; muestras: number }
  | { orden: 'velocidad'; velocidad: VelocidadRepeticion }
  | { orden: 'camara'; camara: CamaraRepeticion };

export type ResultadoRepeticion = { ok: true } | { ok: false; motivo: string };

const esNumero = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const esTexto = (x: unknown): x is string => typeof x === 'string' && x.length > 0;

/** ¿Es una de las velocidades de la repetición? Pura. */
export function esVelocidadRepeticion(x: unknown): x is VelocidadRepeticion {
  return (VELOCIDADES_REPETICION as readonly unknown[]).includes(x);
}

/** ¿Está bien una cámara? Una pieza cámara lleva su uid. Pura. */
export function camaraRepeticionBienFormada(x: unknown): ResultadoRepeticion {
  if (!x || typeof x !== 'object') return { ok: false, motivo: 'no es una cámara' };
  const c = x as { tipo?: unknown; pieza?: unknown };
  if (c.tipo === 'libre' || c.tipo === 'persecucion') return { ok: true };
  if (c.tipo !== 'pieza') return { ok: false, motivo: `cámara desconocida (${String(c.tipo)})` };
  return esTexto(c.pieza) ? { ok: true } : { ok: false, motivo: 'pieza cámara sin pieza' };
}

/** ¿Son la misma cámara? Pura. */
export function mismaCamara(a: CamaraRepeticion, b: CamaraRepeticion): boolean {
  return a.tipo === b.tipo && (a.tipo !== 'pieza' || a.pieza === (b as { pieza: Uid }).pieza);
}

/** ¿Está bien una orden? Pura. */
export function ordenRepeticionBienFormada(x: unknown): ResultadoRepeticion {
  if (!x || typeof x !== 'object') return { ok: false, motivo: 'no es una orden' };
  const o = x as Record<string, unknown>;
  switch (o.orden) {
    case 'cerrar':
    case 'reproducir':
    case 'pausar':
      return { ok: true };
    case 'abrir':
      return o.desde === 'prueba' || o.desde === 'taller' ? { ok: true } : { ok: false, motivo: 'abrir sin decir desde dónde' };
    case 'ir-a':
      return esNumero(o.instanteS) ? { ok: true } : { ok: false, motivo: 'instante no numérico' };
    case 'saltar':
      return esNumero(o.segundos) ? { ok: true } : { ok: false, motivo: 'salto no numérico' };
    case 'saltar-muestras':
      return Number.isInteger(o.muestras) ? { ok: true } : { ok: false, motivo: 'las muestras no son un entero' };
    case 'velocidad':
      return esVelocidadRepeticion(o.velocidad) ? { ok: true } : { ok: false, motivo: `velocidad desconocida (${String(o.velocidad)})` };
    case 'camara':
      return camaraRepeticionBienFormada(o.camara);
    default:
      return { ok: false, motivo: `orden desconocida (${String(o.orden)})` };
  }
}

/** ¿Está bien el estado? Instante dentro de lo grabado, marcas dentro y en orden, motivo si no está disponible, y cámara entre las que hay. Pura. */
export function estadoRepeticionBienFormado(e: EstadoRepeticion): ResultadoRepeticion {
  if (!e.disponible.ok && !esTexto(e.disponible.texto)) return { ok: false, motivo: 'no disponible sin motivo' };
  if (!esNumero(e.duracionS) || e.duracionS < 0 || e.duracionS > DURACION_REPETICION_S + 1e-6) return { ok: false, motivo: 'duración fuera de 0 a 10 s' };
  if (!esNumero(e.instanteS) || e.instanteS < 0 || e.instanteS > e.duracionS) return { ok: false, motivo: 'instante fuera de lo grabado' };
  if (!esVelocidadRepeticion(e.velocidad)) return { ok: false, motivo: 'velocidad desconocida' };
  if (e.abiertaDesde === null && e.enMarcha) return { ok: false, motivo: 'en marcha sin estar abierta' };
  if (e.abiertaDesde !== null && e.lectura === null) return { ok: false, motivo: 'abierta sin lectura' };
  if (e.abiertaDesde !== null && !e.camaras.some((c) => mismaCamara(c, e.camara))) return { ok: false, motivo: 'la cámara no está entre las que hay' };
  let antes = 0;
  for (const m of e.marcas) {
    if (!esNumero(m.instanteS) || m.instanteS < antes || m.instanteS > e.duracionS) return { ok: false, motivo: 'marca fuera de lo grabado o en desorden' };
    if (m.nombres.length !== m.piezas.length) return { ok: false, motivo: `marca «${m.tipo}» con una pieza sin nombre` };
    if (m.tipo !== 'reaparicion' && m.piezas.length === 0) return { ok: false, motivo: `marca «${m.tipo}» sin pieza` };
    antes = m.instanteS;
  }
  return { ok: true };
}
