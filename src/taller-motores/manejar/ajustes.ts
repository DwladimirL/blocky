// Taller de motores (F21) · «Manejar»: lo que elige quien maneja, guardado en este navegador. Puro: recibe el almacén.
import { AYUDAS, COLAS, LLANTAS, type ClaveAyuda, type ClaveCola, type ClaveLlanta } from './carro';
import { CARROS, type ClaveCarro } from './carros';
import { GUIAS, type ClaveGuia } from './guia';
import { ORDEN_MANEJOS, type ModoManejo } from './modos';
import type { Unidad } from './unidades';
import type { Calidad } from './vista/dibujo';

export type Almacen = Pick<Storage, 'getItem' | 'setItem'>;
export const CLAVE_MANEJAR = 'blocky.motores.manejar';

export interface AjustesManejar {
  /** Cómo llegan las teclas al carro. */
  manejo: ModoManejo;
  /** En «Manual», cuánto gira el volante con lo mismo de ratón, de 0,25 a 3: 1 es lo normal. */
  raton: number;
  /** Con un mando, cuánto responden la palanca y los gatillos del gas y del freno, de 0,25 a 2: 1 es lo normal. */
  palanca: number;
  gasMando: number;
  frenoMando: number;
  /** `suya`: la que trae el motor armado en «Ruedas». */
  llanta: 'suya' | ClaveLlanta;
  /** En qué carro va el motor; `suyo`: el que le toca por su peso y sus ruedas. */
  carro: 'suyo' | ClaveCarro;
  ayuda: ClaveAyuda;
  /** Al límite de la curva: se abre de trompa, o suelta la de atrás. */
  cola: ClaveCola;
  automatica: boolean;
  guia: ClaveGuia;
  /** Franjas pintadas antes de cada curva, que se ponen rojas si vienes muy rápido, y su golpeteo. */
  franjas: boolean;
  /** En qué se lee la velocidad. */
  unidad: Unidad;
  calidad: Calidad;
  /** Lo que se mueve la cabeza. */
  movimiento: 'todo' | 'poco' | 'nada';
  /** Cuánto se pierden el detalle y la quietud lejos de donde mira, de 0 a 2: 1 es lo normal. */
  enfoque: number;
  /** Un choque de frente o durísimo desmaya y devuelve a la pista; si no, solo sacude. */
  moriste: boolean;
  /** Tu mejor vuelta corre a tu lado, transparente; y la cuenta regresiva antes de salir. */
  fantasma: boolean;
  cuenta: boolean;
  /** Del espejo cuelga un pistón chico que se mece con lo que jala el carro. */
  colgante: boolean;
  /** El mando tiembla con los golpes, los frenos y el agarre. */
  vibra: boolean;
  /** Los gatillos se ponen duros y avisan, en el mando que los trae. De fábrica no: el navegador pide permiso. */
  gatillos: boolean;
  /** Con las ventanas abajo manda el escape; arriba, los vidrios se comen los agudos. */
  ventanas: 'arriba' | 'abajo';
  /** Lo fuerte que suenan las llantas, de 0 a 2: 1 es lo normal. */
  llantas: number;
  /** Igual, el viento y la carrocería: retumbos, crujidos y frenos. */
  viento: number;
  carroceria: number;
  /** Igual, lo que el sonido rebota en la cabina. */
  cabina: number;
}

export const AJUSTES_NORMALES: AjustesManejar = { manejo: 'piloto', raton: 1, palanca: 1, gasMando: 1, frenoMando: 1, llanta: 'suya', carro: 'suyo', ayuda: 'normal', cola: 'firme', automatica: true, guia: 'poca', franjas: true, unidad: 'kmh', calidad: 'auto', movimiento: 'todo', enfoque: 1, moriste: true, fantasma: true, cuenta: true, colgante: true, vibra: true, gatillos: false, ventanas: 'abajo', llantas: 1, viento: 1, carroceria: 1, cabina: 1 };
export const CUANTO_MUEVE = { todo: 1, poco: 0.4, nada: 0 } as const;
const CALIDADES: readonly Calidad[] = ['auto', 'alta', 'media', 'baja'];

/** Lo guardado, con lo que falte o venga mal puesto en normal. */
export function leerManejar(a: Almacen | null): AjustesManejar {
  let v: Partial<Record<keyof AjustesManejar, unknown>> = {};
  try {
    const x: unknown = JSON.parse(a?.getItem(CLAVE_MANEJAR) ?? 'null');
    if (x && typeof x === 'object') v = x;
  } catch {
    /* dato roto: lo normal */
  }
  const n = AJUSTES_NORMALES;
  const uno = <T extends string>(x: unknown, de: readonly T[], si: T): T => (de.includes(x as T) ? (x as T) : si);
  const fuerte = (x: unknown, si: number, de = 0, a = 2): number => (typeof x === 'number' && Number.isFinite(x) ? Math.min(a, Math.max(de, x)) : si);
  return {
    manejo: uno(v.manejo, ORDEN_MANEJOS, n.manejo),
    raton: fuerte(v.raton, n.raton, 0.25, 3),
    palanca: fuerte(v.palanca, n.palanca, 0.25),
    gasMando: fuerte(v.gasMando, n.gasMando, 0.25),
    frenoMando: fuerte(v.frenoMando, n.frenoMando, 0.25),
    llanta: uno(v.llanta, ['suya', ...(Object.keys(LLANTAS) as ClaveLlanta[])], n.llanta),
    carro: uno(v.carro, ['suyo', ...(Object.keys(CARROS) as ClaveCarro[])], n.carro),
    ayuda: uno(v.ayuda, Object.keys(AYUDAS) as ClaveAyuda[], n.ayuda),
    cola: uno(v.cola, Object.keys(COLAS) as ClaveCola[], n.cola),
    automatica: v.automatica !== false,
    guia: uno(v.guia, Object.keys(GUIAS) as ClaveGuia[], n.guia),
    franjas: v.franjas !== false,
    unidad: uno(v.unidad, ['kmh', 'mph'], n.unidad),
    calidad: uno(v.calidad, CALIDADES, n.calidad),
    movimiento: uno(v.movimiento, ['todo', 'poco', 'nada'], n.movimiento),
    enfoque: fuerte(v.enfoque, n.enfoque),
    moriste: v.moriste !== false,
    fantasma: v.fantasma !== false,
    cuenta: v.cuenta !== false,
    colgante: v.colgante !== false,
    vibra: v.vibra !== false,
    gatillos: v.gatillos === true,
    ventanas: uno(v.ventanas, ['arriba', 'abajo'], n.ventanas),
    llantas: fuerte(v.llantas, n.llantas),
    viento: fuerte(v.viento, n.viento),
    carroceria: fuerte(v.carroceria, n.carroceria),
    cabina: fuerte(v.cabina, n.cabina),
  };
}

export function guardarManejar(a: Almacen | null, v: AjustesManejar): boolean {
  try {
    a?.setItem(CLAVE_MANEJAR, JSON.stringify(v));
    return a !== null;
  } catch {
    return false;
  }
}
