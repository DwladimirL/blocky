// Nodo `presupuesto-rendimiento`: los ajustes que se guardan en este navegador. Puro salvo `localStorage` y `location`, que pueden faltar (Node, pruebas).
// F19 (D-178): «Mecanismos en vivo» se quitó; lo que alguien haya guardado con `blocky.mecanismosEnVivo` no lo lee nadie.

function almacen(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

// BL-MJ-6: «Calidad: automática · alta · media · baja» (`src/rendimiento/calidad.ts`). Se guarda en este navegador; `?calidad=baja` (o alta, media,
// automatica) la fija para esa visita. Sin almacenamiento vale «automática». El escalón al que llegó el modo automático también se guarda, para que la
// próxima carga empiece donde el aparato ya mostró que va fluido (y con el antialias que ese escalón pide, que WebGL fija al crear el lienzo).

const CLAVE_CALIDAD = 'blocky.calidad';
const CLAVE_ESCALON_AUTO = 'blocky.calidadEscalonAuto';
const AJUSTES_VALIDOS = ['automatica', 'alta', 'media', 'baja'] as const;
type AjusteGuardado = (typeof AJUSTES_VALIDOS)[number];

function esAjuste(v: string | null | undefined): v is AjusteGuardado {
  return !!v && (AJUSTES_VALIDOS as readonly string[]).includes(v);
}

/** El ajuste de calidad elegido (por defecto «automatica»). */
export function calidadElegida(): AjusteGuardado {
  if (typeof location !== 'undefined') {
    const p = new URLSearchParams(location.search).get('calidad');
    if (esAjuste(p)) return p;
  }
  const g = almacen()?.getItem(CLAVE_CALIDAD);
  return esAjuste(g) ? g : 'automatica';
}

/** Guarda el ajuste de calidad en este navegador («automatica» borra la clave: es el valor por defecto). */
export function fijarCalidadElegida(ajuste: AjusteGuardado): void {
  const a = almacen();
  if (!a || !esAjuste(ajuste)) return;
  try {
    if (ajuste === 'automatica') a.removeItem(CLAVE_CALIDAD);
    else a.setItem(CLAVE_CALIDAD, ajuste);
  } catch {
    // Navegación privada o almacenamiento lleno: el ajuste dura solo esta visita.
  }
}

/** El escalón al que llegó el modo automático la última vez (0 sin dato). */
export function escalonAutoGuardado(): number {
  const n = Number(almacen()?.getItem(CLAVE_ESCALON_AUTO));
  return Number.isInteger(n) && n >= 0 ? n : 0;
}

export function fijarEscalonAutoGuardado(indice: number): void {
  const a = almacen();
  if (!a || !Number.isInteger(indice) || indice < 0) return;
  try {
    if (indice === 0) a.removeItem(CLAVE_ESCALON_AUTO);
    else a.setItem(CLAVE_ESCALON_AUTO, String(indice));
  } catch {
    // Igual que arriba.
  }
}

// F20 (D-191): el material de estudio del taller y las sombras se apagan cada uno por su lado, además de lo que decida el escalón: `?estudio=0` o `?sombras=0` para esa visita, o la misma clave
// en este navegador con '0'. Solo apagan: con '1' sigue mandando el escalón.
const CLAVE_ESTUDIO = 'blocky.estudio';
const CLAVE_SOMBRAS = 'blocky.sombras';

function permitido(parametro: string, clave: string): boolean {
  const p = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get(parametro);
  return (p ?? almacen()?.getItem(clave)) !== '0';
}

export const materialDeEstudioPedido = (): boolean => permitido('estudio', CLAVE_ESTUDIO);
export const sombrasPermitidas = (): boolean => permitido('sombras', CLAVE_SOMBRAS);
