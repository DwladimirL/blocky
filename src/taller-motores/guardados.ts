// Taller de motores (F21) · «Mis motores» en este navegador. Si no deja guardar (ventana privada), todo sigue y se avisa.
import { CLAVES_TRANSMISION, type ConfigTransmision } from './transmision';
import { copiar, motorBase, normalizar, type ConfigMotor } from './modelo';
import { AIRES_NORMALES, MEZCLAS, PERILLAS_NORMALES, type Aires, type ClaveAire, type ClavePerilla, type IdMezcla, type Perillas } from './caracter';
import type { Lugar } from './sonido';

export const CLAVE_MIOS = 'blocky.motores';
export const CLAVE_ULTIMO = 'blocky.motores.ultimo';
export const CLAVE_AJUSTES = 'blocky.motores.ajustes';

export const CLAVE_RETOS = 'blocky.motores.retos';

export const CLAVE_CAJAS = 'blocky.motores.cajas';

type Almacen = Pick<Storage, 'getItem' | 'setItem'>;

function leer(a: Almacen | null, clave: string): unknown {
  try {
    return JSON.parse(a?.getItem(clave) ?? 'null');
  } catch {
    return null;
  }
}
function escribir(a: Almacen | null, clave: string, v: unknown): boolean {
  try {
    if (!a) return false;
    a.setItem(clave, JSON.stringify(v));
    return true;
  } catch {
    return false;
  }
}

export const leerMios = (a: Almacen | null): ConfigMotor[] => {
  const v = leer(a, CLAVE_MIOS);
  return Array.isArray(v) ? v.map(normalizar) : [];
};
export const guardarMios = (a: Almacen | null, l: ConfigMotor[]) => escribir(a, CLAVE_MIOS, l);
export const leerUltimo = (a: Almacen | null): ConfigMotor => {
  const v = leer(a, CLAVE_ULTIMO);
  return v ? normalizar(v) : motorBase();
};
export const guardarUltimo = (a: Almacen | null, c: ConfigMotor) => escribir(a, CLAVE_ULTIMO, c);

/** Solo la transmisión de un motor. */
export const soloCaja = (c: ConfigMotor): ConfigTransmision => Object.fromEntries(CLAVES_TRANSMISION.map((k) => [k, k === 'marchas' ? [...c.marchas] : c[k]])) as unknown as ConfigTransmision;
export const leerCajas = (a: Almacen | null): ConfigTransmision[] => {
  const v = leer(a, CLAVE_CAJAS);
  return Array.isArray(v) ? v.map((x) => soloCaja(normalizar(x))) : [];
};
export const guardarCajas = (a: Almacen | null, l: readonly ConfigTransmision[]) => escribir(a, CLAVE_CAJAS, l);
/** Guarda la transmisión con su nombre; si ya hay una que se llama igual, la reemplaza. */
export function conCaja(l: readonly ConfigTransmision[], t: ConfigTransmision): ConfigTransmision[] {
  const i = l.findIndex((x) => x.nombreCaja === t.nombreCaja);
  return i < 0 ? [...l, t] : l.map((x, j) => (j === i ? t : x));
}

export const leerRetos = (a: Almacen | null): string[] => {
  const v = leer(a, CLAVE_RETOS);
  return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
};
export const guardarRetos = (a: Almacen | null, l: readonly string[]) => escribir(a, CLAVE_RETOS, l);

/** Guarda con su nombre; si ya hay uno que se llama igual, lo reemplaza. */
export function conMotor(l: readonly ConfigMotor[], c: ConfigMotor): ConfigMotor[] {
  const i = l.findIndex((x) => x.nombre === c.nombre);
  return i < 0 ? [...l, copiar(c)] : l.map((x, j) => (j === i ? copiar(c) : x));
}

export interface AjustesSonido {
  volumen: number;
  lugar: Lugar;
  /** El carácter de base: el que le toca al motor o uno elegido. */
  mezcla: IdMezcla | 'auto';
  perillas: Perillas;
  aires: Aires;
}

export function leerAjustes(a: Almacen | null): AjustesSonido {
  const v = (leer(a, CLAVE_AJUSTES) ?? {}) as Partial<AjustesSonido>;
  const perillas = { ...PERILLAS_NORMALES };
  for (const k of Object.keys(perillas) as ClavePerilla[]) {
    const x = v.perillas?.[k];
    if (typeof x === 'number' && Number.isFinite(x)) perillas[k] = Math.min(2, Math.max(0, x));
  }
  const aires = { ...AIRES_NORMALES };
  for (const k of Object.keys(aires) as ClaveAire[]) if (typeof v.aires?.[k] === 'boolean') aires[k] = v.aires[k];
  return {
    volumen: typeof v.volumen === 'number' && Number.isFinite(v.volumen) ? Math.min(1, Math.max(0, v.volumen)) : 0.8,
    lugar: v.lugar === 'garaje' || v.lugar === 'tunel' ? v.lugar : 'aire',
    mezcla: typeof v.mezcla === 'string' && v.mezcla in MEZCLAS ? v.mezcla : 'auto',
    perillas,
    aires,
  };
}
export const guardarAjustes = (a: Almacen | null, v: AjustesSonido) => escribir(a, CLAVE_AJUSTES, v);
