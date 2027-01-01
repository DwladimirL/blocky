// Taller de motores (F21) · «Mis motores» en este navegador. Si no deja guardar (ventana privada), todo sigue y se avisa.
import { CLAVES_TRANSMISION, type ConfigTransmision } from './transmision';
import { copiar, motorBase, normalizar, type ConfigMotor } from './modelo';
import { AIRES_NORMALES, MEZCLAS, PERILLAS_NORMALES, type ClaveAire, type ClavePerilla, type IdMezcla } from './caracter';
import { CAPAS_NORMALES, CLAVES_CAPA } from './capas';
import { esPropio, type Tono } from './receta';
import type { Lugar } from './sonido';

export const CLAVE_MIOS = 'blocky.motores';
export const CLAVE_ULTIMO = 'blocky.motores.ultimo';
export const CLAVE_AJUSTES = 'blocky.motores.ajustes';

export const CLAVE_RETOS = 'blocky.motores.retos';

export const CLAVE_CAJAS = 'blocky.motores.cajas';

/** El sonido que se le armó a cada motor guardado, por su nombre. */
export const CLAVE_TONOS = 'blocky.motores.sonidos';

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

export interface AjustesSonido extends Tono {
  volumen: number;
  lugar: Lugar;
  /** El de siempre, mientras suena uno guardado con su motor. */
  general: Tono | null;
  /** «Crear sonido»: ¿se ve la gráfica?, ¿suena la muestra sola con cada cambio? */
  grafica: boolean;
  solita: boolean;
}

/** Un sonido guardado, con lo que falte o venga mal puesto en normal. También lo usa quien lee el sonido de un motor puesto en un vehículo. */
export function tonoDe(x: unknown): Tono {
  const v = (x && typeof x === 'object' ? x : {}) as Partial<Tono>;
  const mezcla = (m: unknown): m is IdMezcla => typeof m === 'string' && m in MEZCLAS;
  const perillas = { ...PERILLAS_NORMALES };
  for (const k of Object.keys(perillas) as ClavePerilla[]) {
    const x = v.perillas?.[k];
    if (typeof x === 'number' && Number.isFinite(x)) perillas[k] = Math.min(2, Math.max(0, x));
  }
  const aires = { ...AIRES_NORMALES };
  for (const k of Object.keys(aires) as ClaveAire[]) if (typeof v.aires?.[k] === 'boolean') aires[k] = v.aires[k];
  const capas = { ...CAPAS_NORMALES };
  for (const k of CLAVES_CAPA) {
    const n = v.capas?.[k];
    if (typeof n === 'number' && Number.isFinite(n)) capas[k] = Math.min(2, Math.max(0, n));
  }
  const t = v.toque;
  return {
    mezcla: mezcla(v.mezcla) ? v.mezcla : 'auto',
    toque: t && mezcla(t.voz) && Number.isFinite(t.cuanto) ? { voz: t.voz, cuanto: Math.min(1, Math.max(0, t.cuanto)) } : null,
    perillas,
    aires,
    capas,
    apagadas: Array.isArray(v.apagadas) ? CLAVES_CAPA.filter((k) => v.apagadas!.includes(k)) : [],
  };
}

export function leerAjustes(a: Almacen | null): AjustesSonido {
  const v = (leer(a, CLAVE_AJUSTES) ?? {}) as Partial<AjustesSonido>;
  return {
    ...tonoDe(v),
    volumen: typeof v.volumen === 'number' && Number.isFinite(v.volumen) ? Math.min(1, Math.max(0, v.volumen)) : 0.8,
    lugar: v.lugar === 'garaje' || v.lugar === 'tunel' ? v.lugar : 'aire',
    general: v.general ? tonoDe(v.general) : null,
    grafica: v.grafica !== false,
    solita: v.solita !== false,
  };
}
export const guardarAjustes = (a: Almacen | null, v: AjustesSonido) => escribir(a, CLAVE_AJUSTES, v);

export function leerTonos(a: Almacen | null): Record<string, Tono> {
  const v = leer(a, CLAVE_TONOS);
  return v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, tonoDe(x)])) : {};
}
/** Guarda el sonido con el nombre de su motor. El normal no se guarda: ese le toca solo. */
export function guardarTono(a: Almacen | null, nombre: string, t: Tono): boolean {
  const { [nombre]: _, ...otros } = leerTonos(a);
  return escribir(a, CLAVE_TONOS, esPropio(t) ? { ...otros, [nombre]: t } : otros);
}
