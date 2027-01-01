// Taller de motores (F21) · «Manejar»: lo que elige quien maneja, guardado en este navegador. Puro: recibe el almacén.
import { AYUDAS, LLANTAS, type ClaveAyuda, type ClaveLlanta } from './carro';
import { GUIAS, type ClaveGuia } from './guia';
import type { Calidad } from './vista/dibujo';

export type Almacen = Pick<Storage, 'getItem' | 'setItem'>;
export const CLAVE_MANEJAR = 'blocky.motores.manejar';

export interface AjustesManejar {
  /** `suya`: la que trae el motor armado en «Ruedas». */
  llanta: 'suya' | ClaveLlanta;
  ayuda: ClaveAyuda;
  automatica: boolean;
  guia: ClaveGuia;
  calidad: Calidad;
  /** Lo que se mueve la cabeza. */
  movimiento: 'todo' | 'poco' | 'nada';
  /** Con las ventanas abajo manda el escape; arriba, los vidrios se comen los agudos. */
  ventanas: 'arriba' | 'abajo';
  /** Lo fuerte que suenan las llantas, de 0 a 2: 1 es lo normal. */
  llantas: number;
}

export const AJUSTES_NORMALES: AjustesManejar = { llanta: 'suya', ayuda: 'normal', automatica: true, guia: 'poca', calidad: 'auto', movimiento: 'todo', ventanas: 'abajo', llantas: 1 };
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
  return {
    llanta: uno(v.llanta, ['suya', ...(Object.keys(LLANTAS) as ClaveLlanta[])], n.llanta),
    ayuda: uno(v.ayuda, Object.keys(AYUDAS) as ClaveAyuda[], n.ayuda),
    automatica: v.automatica !== false,
    guia: uno(v.guia, Object.keys(GUIAS) as ClaveGuia[], n.guia),
    calidad: uno(v.calidad, CALIDADES, n.calidad),
    movimiento: uno(v.movimiento, ['todo', 'poco', 'nada'], n.movimiento),
    ventanas: uno(v.ventanas, ['arriba', 'abajo'], n.ventanas),
    llantas: typeof v.llantas === 'number' && Number.isFinite(v.llantas) ? Math.min(2, Math.max(0, v.llantas)) : n.llantas,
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
