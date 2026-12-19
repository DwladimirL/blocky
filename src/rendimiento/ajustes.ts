// Nodo `presupuesto-rendimiento` (BL-MEC, enmienda a D-47): el ajuste «Mecanismos en vivo». Apagado (por defecto), los mecanismos armados a mano
// (corredera, rótula, bisagra hecha con «Unir») se mueven solo en el banco y en el vehículo quedan rígidos: el teléfono no paga su costo. Encendido, se simulan
// y se ven moverse también al probar el vehículo: es para computadoras con potencia de sobra. Se guarda en este navegador; `?mecanismos=vivo` lo enciende
// para esa visita. Puro salvo `localStorage` y `location`, que pueden faltar (Node, pruebas): entonces vale apagado.

const CLAVE = 'blocky.mecanismosEnVivo';

function almacen(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** ¿Se simulan los mecanismos armados al probar el vehículo (fuera del banco)? */
export function mecanismosEnVivo(): boolean {
  if (typeof location !== 'undefined' && new URLSearchParams(location.search).get('mecanismos') === 'vivo') return true;
  return almacen()?.getItem(CLAVE) === '1';
}

/** Enciende o apaga el ajuste en este navegador. */
export function fijarMecanismosEnVivo(si: boolean): void {
  const a = almacen();
  if (!a) return;
  try {
    if (si) a.setItem(CLAVE, '1');
    else a.removeItem(CLAVE);
  } catch {
    // Navegación privada o almacenamiento lleno: el ajuste dura solo esta visita.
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
