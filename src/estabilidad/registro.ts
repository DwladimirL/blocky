// Nodo `estabilidad` (BL-MJ-7): registro circular de los últimos mensajes de la consola, para el informe de la placa «Algo falló».
// Puro salvo `instalarEnConsola`, que copia cada `console.*` al registro sin cambiar lo que la consola muestra.

export type NivelMensaje = 'log' | 'info' | 'warn' | 'error';

export interface MensajeRegistro {
  /** Milisegundos desde que abrió la página (`performance.now()`), no la hora del reloj: no dice cuándo jugó nadie. */
  tMs: number;
  nivel: NivelMensaje;
  texto: string;
}

/** Cuántos mensajes guarda el registro (los más viejos se van). */
export const CAPACIDAD_REGISTRO = 20;
/** Largo máximo de un mensaje: un objeto enorme en la consola no llena el informe. */
export const LARGO_MAX_MENSAJE = 400;

/** Un registro circular: guarda los últimos `capacidad` mensajes en orden de llegada. */
export class RegistroCircular {
  private readonly buf: MensajeRegistro[] = [];
  private total = 0;
  constructor(readonly capacidad = CAPACIDAD_REGISTRO) {}

  anotar(nivel: NivelMensaje, texto: string, tMs = ahoraMs()): void {
    const t = texto.length > LARGO_MAX_MENSAJE ? texto.slice(0, LARGO_MAX_MENSAJE - 1) + '…' : texto;
    this.buf.push({ tMs, nivel, texto: t });
    if (this.buf.length > this.capacidad) this.buf.shift();
    this.total++;
  }

  /** Los mensajes guardados, del más viejo al más nuevo (copia). */
  mensajes(): MensajeRegistro[] {
    return this.buf.slice();
  }

  /** Cuántos mensajes llegaron en total (también los que ya se fueron). */
  get recibidos(): number {
    return this.total;
  }
}

function ahoraMs(): number {
  return typeof performance !== 'undefined' ? Math.round(performance.now()) : 0;
}

/** Un argumento de `console.*` en texto: errores con su nombre y mensaje, objetos en JSON corto. */
export function argumentoATexto(a: unknown): string {
  if (typeof a === 'string') return a;
  if (a instanceof Error) return `${a.name}: ${a.message}`;
  if (a === undefined) return 'undefined';
  try {
    const s = JSON.stringify(a);
    return s === undefined ? String(a) : s;
  } catch {
    return String(a);
  }
}

/** El registro de la página (uno solo para todo el juego). */
export const registro = new RegistroCircular();

const NIVELES: NivelMensaje[] = ['log', 'info', 'warn', 'error'];
let instalado = false;

/**
 * Copia cada `console.log/info/warn/error` al registro. La consola sigue mostrando lo mismo (se llama a la original).
 * Se instala una vez; las siguientes llamadas no hacen nada.
 */
export function instalarEnConsola(consola: Console = console, reg: RegistroCircular = registro): void {
  if (instalado) return;
  instalado = true;
  for (const nivel of NIVELES) {
    const original = consola[nivel].bind(consola);
    consola[nivel] = (...args: unknown[]) => {
      try {
        reg.anotar(nivel, args.map(argumentoATexto).join(' '));
      } catch {
        /* el registro nunca rompe la consola */
      }
      original(...args);
    };
  }
}
