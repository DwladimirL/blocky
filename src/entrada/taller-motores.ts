// Nodo `entrada-controles` · taller de motores (F21): teclas → acciones abstractas. La pantalla no lee teclas: recibe estas acciones y ejes de gas, freno y óxido nitroso de 0 a 1.
// Al perder el foco, todos vuelven a 0.

export type AccionMotor = 'encender' | 'subir' | 'bajar' | 'salida' | 'camara-lenta' | 'comparar' | 'fijar' | 'llamas' | 'limite' | 'carro' | 'muestra' | 'grafica' | 'salir';

export type EjeMotor = 'gas' | 'freno' | 'nitroso';

export const TECLAS_MOTOR: Readonly<Record<string, AccionMotor | EjeMotor>> = {
  ArrowUp: 'gas',
  KeyW: 'gas',
  Space: 'gas',
  ArrowDown: 'freno',
  KeyS: 'freno',
  ArrowRight: 'subir',
  KeyE: 'subir',
  ArrowLeft: 'bajar',
  KeyQ: 'bajar',
  KeyR: 'encender',
  KeyT: 'salida',
  KeyL: 'camara-lenta',
  KeyC: 'comparar',
  KeyF: 'fijar',
  KeyG: 'llamas',
  KeyX: 'limite',
  KeyN: 'nitroso',
  KeyV: 'carro',
  // En «Crear sonido».
  KeyP: 'muestra',
  KeyH: 'grafica',
  Escape: 'salir',
};

export interface OyenteMotor {
  accion(a: AccionMotor): void;
  eje(eje: EjeMotor, valor: number): void;
  /** Pegaron un texto fuera de un cuadro de escribir. */
  pegar?(texto: string): void;
}

const esEje = (a: AccionMotor | EjeMotor): a is EjeMotor => a === 'gas' || a === 'freno' || a === 'nitroso';

/** Los controles que usan estas mismas teclas para lo suyo: ahí mandan ellos. */
function ocupada(e: KeyboardEvent): boolean {
  const t = e.target as Element | null;
  if (!t?.closest) return false;
  if (t.closest('input:not([type="range"]), textarea, select, [contenteditable]')) return true;
  if (t.closest('input[type="range"], [role="tab"], [role="radio"]') && e.code.startsWith('Arrow')) return true;
  return e.code === 'Space' && !!t.closest('button, summary, a[href], input');
}

export function conectarTeclasMotor(oyente: OyenteMotor, ventana: Window = window): () => void {
  const puestas = new Set<string>();
  const eje = (cual: EjeMotor) => oyente.eje(cual, [...puestas].some((k) => TECLAS_MOTOR[k] === cual) ? 1 : 0);
  const baja = (e: KeyboardEvent) => {
    const a = TECLAS_MOTOR[e.code];
    if (!a || e.ctrlKey || e.metaKey || e.altKey || ocupada(e)) return;
    e.preventDefault();
    if (e.repeat) return;
    if (esEje(a)) {
      puestas.add(e.code);
      eje(a);
    } else oyente.accion(a);
  };
  const sube = (e: KeyboardEvent) => {
    const a = TECLAS_MOTOR[e.code];
    if (puestas.delete(e.code) && a && esEje(a)) eje(a);
  };
  const suelta = () => {
    puestas.clear();
    oyente.eje('gas', 0);
    oyente.eje('freno', 0);
    oyente.eje('nitroso', 0);
  };
  const pega = (e: ClipboardEvent) => {
    const t = e.target as Element | null;
    const texto = e.clipboardData?.getData('text/plain');
    if (!texto || t?.closest?.('input, textarea, [contenteditable]')) return;
    oyente.pegar?.(texto);
  };
  ventana.addEventListener('keydown', baja);
  ventana.addEventListener('paste', pega);
  ventana.addEventListener('keyup', sube);
  ventana.addEventListener('blur', suelta);
  ventana.document.addEventListener('visibilitychange', suelta);
  return () => {
    ventana.removeEventListener('keydown', baja);
    ventana.removeEventListener('paste', pega);
    ventana.removeEventListener('keyup', sube);
    ventana.removeEventListener('blur', suelta);
    ventana.document.removeEventListener('visibilitychange', suelta);
  };
}
