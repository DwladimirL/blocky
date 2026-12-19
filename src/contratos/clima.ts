// Contrato del nodo `clima` (F13, D-112, D-115, D-120, D-123): el clima y el oleaje de la prueba.
// Los dos son de sesión (D-120): se eligen en la prueba, se cambian en marcha y no se guardan (ni en planos ni en escenarios).
// Solo tipos, constantes y funciones puras. Las cifras de la tabla de factores, con su fuente, las pone BL-T13-CLIMA (`src/clima/`).
// `alturaOla` es la única superficie del agua: la usan la física (BL-T13-AGUA) y el sombreador de vértices (BL-T13-CLIMA), para que lo que se ve sea lo que flota.
import type { ElementoMundo } from './mundo';
import type { Cifra } from './stats';

// — Clima (D-115) —

export const TIPOS_CLIMA = ['seco', 'lluvia', 'nieve'] as const;
export type TipoClima = (typeof TIPOS_CLIMA)[number];

/** El clima de la prueba: su tipo y su intensidad, de 0 (nada) a 1 (lo más fuerte). Con `seco`, la intensidad no cuenta. */
export interface EstadoClima {
  tipo: TipoClima;
  intensidad: number;
}

/** El clima con el que empieza toda prueba: seco, sin efecto. */
export const CLIMA_SECO: EstadoClima = { tipo: 'seco', intensidad: 0 };

/** Resultado de un validador de F13: bien, o el motivo para el aviso. */
export type ResultadoValidacion = { ok: true } | { ok: false; motivo: string };

const esNumero = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);

/** ¿Está bien armado un clima? Tipo conocido e intensidad de 0 a 1. Pura. */
export function climaBienFormado(x: unknown): ResultadoValidacion {
  if (!x || typeof x !== 'object') return { ok: false, motivo: 'no es un clima' };
  const c = x as Partial<EstadoClima>;
  if (typeof c.tipo !== 'string' || !(TIPOS_CLIMA as readonly string[]).includes(c.tipo)) return { ok: false, motivo: `clima desconocido (${String(c.tipo)})` };
  if (!esNumero(c.intensidad) || c.intensidad < 0 || c.intensidad > 1) return { ok: false, motivo: 'intensidad fuera de 0 a 1' };
  return { ok: true };
}

/**
 * Una fila de la tabla de factores: lo que vale cada multiplicador con el clima a intensidad 1, con su fuente.
 * `agarreRueda` multiplica el agarre de las ruedas (μ de `ruedas.ts`); `friccionSuelo`, la fricción de los colliders con el suelo y el mundo (`contacto.ts`).
 * null = sin cifra todavía: el factor sale «—» con `motivo` y la física no cambia (multiplica por 1).
 */
export interface FilaFactorClima {
  agarreRueda: number | null;
  friccionSuelo: number | null;
  /** De dónde sale la cifra (tabla, norma o artículo, con su referencia). null si no hay cifra. */
  fuente: string | null;
  /** Por qué falta la cifra; obligatorio si alguna es null. */
  motivo?: string;
}

/** La forma de la tabla de factores (D-115): una fila por clima que no es seco. Seco es siempre ×1. */
export type TablaFactoresClima = Record<Exclude<TipoClima, 'seco'>, FilaFactorClima>;

/**
 * La tabla sin cifras: la forma, con los valores `TODO(spec)`. BL-T13-CLIMA la reemplaza por la suya en `src/clima/`, cada cifra con su fuente.
 * Ninguna cifra se inventa aquí: sin fuente, «—» con motivo.
 */
export const TABLA_FACTORES_CLIMA_SIN_CIFRAS: TablaFactoresClima = {
  // TODO(spec): agarre y fricción en mojado, con fuente; los pone BL-T13-CLIMA.
  lluvia: { agarreRueda: null, friccionSuelo: null, fuente: null, motivo: 'sin cifra con fuente todavía (la pone BL-T13-CLIMA)' },
  // TODO(spec): agarre y fricción en nieve, con fuente; los pone BL-T13-CLIMA.
  nieve: { agarreRueda: null, friccionSuelo: null, fuente: null, motivo: 'sin cifra con fuente todavía (la pone BL-T13-CLIMA)' },
};

/** Los multiplicadores del clima en este momento, como cifras para la pantalla («Lluvia: agarre ×0,6»). `valor` null = «—» con motivo, y la física usa 1. */
export interface FactorClima {
  clima: EstadoClima;
  agarre: Cifra;
  friccion: Cifra;
  fuente: string | null;
}

/** ¿Está bien una fila de la tabla? Cada multiplicador null o de 0 (exclusivo) a 1, fuente si hay cifra, motivo si falta alguna. Pura. */
export function filaFactorClimaBienFormada(f: FilaFactorClima): ResultadoValidacion {
  for (const [nombre, v] of [['agarre', f.agarreRueda], ['fricción', f.friccionSuelo]] as const) {
    if (v !== null && !(esNumero(v) && v > 0 && v <= 1)) return { ok: false, motivo: `${nombre} fuera de 0 a 1` };
  }
  const algunaCifra = f.agarreRueda !== null || f.friccionSuelo !== null;
  const algunaFalta = f.agarreRueda === null || f.friccionSuelo === null;
  if (algunaCifra && !f.fuente) return { ok: false, motivo: 'cifra sin fuente' };
  if (algunaFalta && !f.motivo) return { ok: false, motivo: 'cifra que falta sin motivo' };
  return { ok: true };
}

/** El multiplicador a intensidad `i`: interpola de 1 (sin clima) al de intensidad 1. null si la cifra falta. Pura. */
function interpolar(aUno: number | null, i: number): number | null {
  return aUno === null ? null : 1 + (aUno - 1) * Math.min(1, Math.max(0, i));
}

const NOMBRE_CLIMA: Record<TipoClima, string> = { seco: 'Seco', lluvia: 'Lluvia', nieve: 'Nieve' };

/**
 * El factor de un clima con la tabla dada (D-115): seco = ×1; lluvia y nieve interpolan de 1 al de su fila según la intensidad.
 * Las cifras van sin unidad física («×»), estimadas, con qué las mueve. Pura.
 */
export function factorClima(clima: EstadoClima, tabla: TablaFactoresClima = TABLA_FACTORES_CLIMA_SIN_CIFRAS): FactorClima {
  const fila: FilaFactorClima = clima.tipo === 'seco' ? { agarreRueda: 1, friccionSuelo: 1, fuente: 'sin clima: nada cambia' } : tabla[clima.tipo];
  const i = clima.tipo === 'seco' ? 0 : clima.intensidad;
  const cifra = (nombre: string, v: number | null, queLaMueve: string): Cifra => ({
    nombre: `${NOMBRE_CLIMA[clima.tipo]}: ${nombre}`,
    valor: interpolar(v, i),
    unidad: '×',
    estimada: true,
    queLaMueve,
    ...(v === null ? { motivo: fila.motivo ?? 'sin cifra' } : {}),
    decimales: 2,
  });
  return {
    clima: { ...clima },
    agarre: cifra('agarre', fila.agarreRueda, 'Lo bajan la lluvia y la nieve, más cuanto más fuertes; seco es ×1.'),
    friccion: cifra('fricción', fila.friccionSuelo, 'La bajan la lluvia y la nieve sobre el suelo y el mundo; seco es ×1.'),
    fuente: fila.fuente,
  };
}

/** El número por el que multiplica la física: el valor de la cifra, o 1 si sale «—» (sin cifra, el clima no cambia nada). Pura. */
export function multiplicadorDe(c: Cifra): number {
  return c.valor ?? 1;
}

// — Oleaje (D-123) —

export const OLEAJE_ALTURA_MAX_M = 3;
export const OLEAJE_LONGITUD_MIN_M = 5;
export const OLEAJE_LONGITUD_MAX_M = 60;
/** Pendiente acotada: la altura no pasa de la longitud entre este número (una ola más empinada rompe). */
export const OLEAJE_PERALTE_DIVISOR = 7;
/** Gravedad con la que se mueven las olas (dispersión en aguas profundas, ω² = g·k), en m/s². */
export const GRAVEDAD_OLAS_MS2 = 9.81;

/**
 * El oleaje del «Mar» (D-123), de sesión (D-120).
 * - `alturaM`: de valle a cresta de la ola principal, de 0 (calma) a `OLEAJE_ALTURA_MAX_M`; como mucho `longitudM / OLEAJE_PERALTE_DIVISOR`.
 * - `longitudM`: distancia entre crestas de la ola principal, de `OLEAJE_LONGITUD_MIN_M` a `OLEAJE_LONGITUD_MAX_M`.
 * - `direccionGrados`: hacia dónde avanza, en grados alrededor de Y desde +Z del mundo (como `rumboGrados`).
 */
export interface Oleaje {
  alturaM: number;
  longitudM: number;
  direccionGrados: number;
}

/** El oleaje por defecto: calma (altura 0); la superficie queda plana en todo punto. */
export const OLEAJE_CALMA: Oleaje = { alturaM: 0, longitudM: 20, direccionGrados: 0 };

/** ¿Está bien armado un oleaje? Altura de 0 a 3 m, longitud de 5 a 60 m, dirección numérica y altura ≤ longitud / 7. Pura. */
export function oleajeBienFormado(x: unknown): ResultadoValidacion {
  if (!x || typeof x !== 'object') return { ok: false, motivo: 'no es un oleaje' };
  const o = x as Partial<Oleaje>;
  if (!esNumero(o.alturaM) || o.alturaM < 0 || o.alturaM > OLEAJE_ALTURA_MAX_M) return { ok: false, motivo: `altura fuera de 0 a ${OLEAJE_ALTURA_MAX_M} m` };
  if (!esNumero(o.longitudM) || o.longitudM < OLEAJE_LONGITUD_MIN_M || o.longitudM > OLEAJE_LONGITUD_MAX_M) {
    return { ok: false, motivo: `longitud fuera de ${OLEAJE_LONGITUD_MIN_M} a ${OLEAJE_LONGITUD_MAX_M} m` };
  }
  if (!esNumero(o.direccionGrados)) return { ok: false, motivo: 'dirección no numérica' };
  if (o.alturaM > o.longitudM / OLEAJE_PERALTE_DIVISOR) return { ok: false, motivo: `ola demasiado empinada (altura > longitud / ${OLEAJE_PERALTE_DIVISOR})` };
  return { ok: true };
}

/** Una de las tres ondas que suman la superficie: η_i = amplitud · sin(k · (dx·x + dz·z) − ω·t + fase). */
export interface ComponenteOla {
  amplitudM: number;
  /** Número de onda k = 2π / longitud, en rad/m. */
  numeroOndaRadM: number;
  /** Dirección de avance, unitaria en el plano XZ. */
  dirX: number;
  dirZ: number;
  /** Frecuencia angular, en rad/s (aguas profundas: √(g·k)). */
  omegaRadS: number;
  faseRad: number;
}

/**
 * Las tres ondas fijas, derivadas del oleaje (D-123). Fracciones de la principal: amplitud 0,6 · 0,25 · 0,15 (suman 1, así la cresta no pasa de `alturaM / 2`),
 * longitud ×1 · ×0,61 · ×0,37, dirección +0° · +25° · −40°, fase 0 · 1,3 · 2,9 rad. Fijas para que la física y el sombreador den lo mismo.
 */
export const ONDAS_OLA = [
  { amplitud: 0.6, longitud: 1, giroGrados: 0, faseRad: 0 },
  { amplitud: 0.25, longitud: 0.61, giroGrados: 25, faseRad: 1.3 },
  { amplitud: 0.15, longitud: 0.37, giroGrados: -40, faseRad: 2.9 },
] as const;

/** Las tres componentes del oleaje, para el sombreador (como uniformes) o la física. Con calma, amplitudes 0. Pura. */
export function componentesOla(o: Oleaje): ComponenteOla[] {
  return ONDAS_OLA.map((w) => {
    const longitud = o.longitudM * w.longitud;
    const k = (2 * Math.PI) / longitud;
    const ang = ((o.direccionGrados + w.giroGrados) * Math.PI) / 180;
    return {
      amplitudM: (o.alturaM / 2) * w.amplitud,
      numeroOndaRadM: k,
      dirX: Math.sin(ang),
      dirZ: Math.cos(ang),
      omegaRadS: Math.sqrt(GRAVEDAD_OLAS_MS2 * k),
      faseRad: w.faseRad,
    };
  });
}

/**
 * La altura de la superficie respecto del nivel en calma, en m, en el punto (x, z) del mundo (m) al tiempo `t` (s desde que empezó la prueba) (D-123).
 * Suma de tres senoidales (`componentesOla`). Calma: 0 en todo punto. Pura; la misma fórmula va en el sombreador de vértices.
 */
export function alturaOla(x: number, z: number, t: number, o: Oleaje): number {
  if (o.alturaM === 0) return 0;
  let h = 0;
  for (const c of componentesOla(o)) h += c.amplitudM * Math.sin(c.numeroOndaRadM * (c.dirX * x + c.dirZ * z) - c.omegaRadS * t + c.faseRad);
  return h;
}

/** La velocidad vertical de la superficie en (x, z) al tiempo t, en m/s (∂η/∂t): para el arrastre contra el agua que sube y baja. Calma: 0. Pura. */
export function velocidadVerticalOla(x: number, z: number, t: number, o: Oleaje): number {
  if (o.alturaM === 0) return 0;
  let v = 0;
  for (const c of componentesOla(o)) v -= c.amplitudM * c.omegaRadS * Math.cos(c.numeroOndaRadM * (c.dirX * x + c.dirZ * z) - c.omegaRadS * t + c.faseRad);
  return v;
}

/** La pendiente de la superficie en (x, z) al tiempo t: [∂η/∂x, ∂η/∂z], sin unidad (m/m). Para la normal del agua. Calma: [0, 0]. Pura. */
export function pendienteOla(x: number, z: number, t: number, o: Oleaje): [number, number] {
  if (o.alturaM === 0) return [0, 0];
  let gx = 0;
  let gz = 0;
  for (const c of componentesOla(o)) {
    const d = c.amplitudM * c.numeroOndaRadM * Math.cos(c.numeroOndaRadM * (c.dirX * x + c.dirZ * z) - c.omegaRadS * t + c.faseRad);
    gx += d * c.dirX;
    gz += d * c.dirZ;
  }
  return [gx, gz];
}

/** La cota de la pendiente: la más empinada que puede dar el oleaje (Σ amplitud · k), sin unidad. Con un oleaje bien formado no pasa de ~0,64 (32°). Pura. */
export function pendienteMaxOla(o: Oleaje): number {
  return componentesOla(o).reduce((s, c) => s + c.amplitudM * c.numeroOndaRadM, 0);
}

/**
 * La altura Y de la superficie de un elemento `agua` en (x, z) al tiempo t, en m en el marco del mundo: su `nivelM`, más `alturaOla` si es `conOleaje`. Pura.
 * No mira si (x, z) cae dentro de la planta: eso es `dentroDeAguaXZ` de `mundo.ts`.
 */
export function superficieAgua(e: Pick<ElementoMundo, 'agua'>, x: number, z: number, t: number, o: Oleaje): number {
  const nivel = e.agua?.nivelM ?? 0;
  return e.agua?.conOleaje ? nivel + alturaOla(x, z, t, o) : nivel;
}

// — Sesión (D-120) —

/** Lo que elige el jugador en la prueba: el clima y el oleaje. Vive solo en la sesión (`clima`, dueño único); empieza en `SESION_CLIMA_INICIAL`. */
export interface SesionClima {
  clima: EstadoClima;
  oleaje: Oleaje;
}

export const SESION_CLIMA_INICIAL: SesionClima = { clima: CLIMA_SECO, oleaje: OLEAJE_CALMA };
