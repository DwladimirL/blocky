// Nodo `estabilidad` (BL-MJ-7): escucha los fallos de la página (`error`, `unhandledrejection`) y la pérdida del dibujo 3D
// (`webglcontextlost` / `webglcontextrestored` del lienzo) y los pasa como `Fallo`. Solo escucha: no evita que el error llegue a la consola.
import type { Fallo } from './informe';
import { registro as registroPagina, type RegistroCircular } from './registro';

/** Lo mínimo de `window` que hace falta (en las pruebas se pasa un `EventTarget`). */
export type Objetivo = Pick<EventTarget, 'addEventListener' | 'removeEventListener'>;

export interface OpcionesCaptura {
  ventana: Objetivo;
  /** El lienzo del dibujo 3D; sin él no se escucha la pérdida de WebGL. */
  lienzo?: Objetivo | null;
  registro?: RegistroCircular;
  /** Se llama con cada fallo que merece la placa. */
  alFallar: (f: Fallo) => void;
  /** El dibujo 3D volvió después de perderse. */
  alRecuperarDibujo?: () => void;
}

/** Errores del navegador que no son del juego y no deben abrir la placa (se anotan igual en el registro). */
export function esRuido(mensaje: string, tieneError: boolean): boolean {
  if (/ResizeObserver loop/i.test(mensaje)) return true;
  // Un script de otro origen (una extensión del navegador) llega como «Script error.» sin objeto de error.
  if (!tieneError && /^Script error\.?$/i.test(mensaje.trim())) return true;
  return false;
}

/** Un valor rechazado o lanzado, como `Fallo`. */
export function falloDeValor(tipo: Fallo['tipo'], valor: unknown, donde?: string): Fallo {
  if (valor instanceof Error) return { tipo, mensaje: `${valor.name}: ${valor.message}`, pila: valor.stack, donde };
  let mensaje: string;
  try {
    mensaje = typeof valor === 'string' ? valor : JSON.stringify(valor) ?? String(valor);
  } catch {
    mensaje = String(valor);
  }
  return { tipo, mensaje, donde };
}

/** Empieza a escuchar. Devuelve la función que deja de escuchar. */
export function instalarCaptura(o: OpcionesCaptura): () => void {
  const reg = o.registro ?? registroPagina;

  const alError = (ev: Event): void => {
    const e = ev as ErrorEvent;
    const mensaje = e.message || (e.error instanceof Error ? e.error.message : 'error sin mensaje');
    const donde = e.filename ? `${e.filename}:${e.lineno ?? 0}:${e.colno ?? 0}` : undefined;
    if (esRuido(mensaje, !!e.error)) {
      reg.anotar('warn', `(ignorado) ${mensaje}`);
      return;
    }
    const f = e.error !== undefined && e.error !== null ? falloDeValor('error', e.error, donde) : { tipo: 'error' as const, mensaje, donde };
    reg.anotar('error', `[fallo] ${f.mensaje}`);
    o.alFallar(f);
  };

  const alRechazo = (ev: Event): void => {
    const f = falloDeValor('promesa', (ev as PromiseRejectionEvent).reason);
    reg.anotar('error', `[promesa] ${f.mensaje}`);
    o.alFallar(f);
  };

  const alPerderDibujo = (): void => {
    reg.anotar('error', '[webgl] se perdió el contexto del dibujo 3D');
    o.alFallar({ tipo: 'webgl', mensaje: 'El navegador soltó el dibujo 3D (webglcontextlost): poca memoria de video, otra pestaña pesada o la tablet en reposo.' });
  };

  const alRecuperarDibujo = (): void => {
    reg.anotar('info', '[webgl] el dibujo 3D volvió (webglcontextrestored)');
    o.alRecuperarDibujo?.();
  };

  o.ventana.addEventListener('error', alError);
  o.ventana.addEventListener('unhandledrejection', alRechazo);
  o.lienzo?.addEventListener('webglcontextlost', alPerderDibujo);
  o.lienzo?.addEventListener('webglcontextrestored', alRecuperarDibujo);
  return () => {
    o.ventana.removeEventListener('error', alError);
    o.ventana.removeEventListener('unhandledrejection', alRechazo);
    o.lienzo?.removeEventListener('webglcontextlost', alPerderDibujo);
    o.lienzo?.removeEventListener('webglcontextrestored', alRecuperarDibujo);
  };
}
