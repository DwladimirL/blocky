// Placa «Hay una versión nueva · Recargar» (BL-MJ-1). La muestra `registro.ts` cuando el service worker
// encuentra otra versión publicada. Colores y medidas de src/estilo/tokens.css (vía aviso-version.css).
// Toque y ratón: los dos botones. Teclado: Tab llega a la placa; Intro o Espacio pulsan el botón con foco
// y Esc la cierra. La placa atiende sus teclas y no las deja subir, así el taller no las toma como acciones.
// No toma el foco al aparecer (no corta lo que se está haciendo): se anuncia con role="status".

export const TEXTO_AVISO = 'Hay una versión nueva';
export const TEXTO_RECARGAR = 'Recargar';
export const TEXTO_LUEGO = 'Más tarde';

/** Qué hace una tecla pulsada con el foco dentro de la placa. */
export type AccionTeclaAviso = 'pulsar' | 'cerrar' | null;

/** Teclas que la placa atiende ella misma: Intro y Espacio pulsan el botón con foco; Esc cierra. */
export function accionDeTecla(code: string): AccionTeclaAviso {
  if (code === 'Enter' || code === 'NumpadEnter' || code === 'Space') return 'pulsar';
  if (code === 'Escape') return 'cerrar';
  return null;
}

export interface AvisoVersion {
  /** El nodo de la placa (ya está en el documento). */
  readonly raiz: HTMLElement;
  /** Quita la placa sin recargar. */
  cerrar(): void;
}

/**
 * Pone la placa en el documento. `recargar` se llama al pulsar «Recargar» (activa la versión nueva y recarga).
 * Si ya hay una placa, devuelve esa en vez de poner otra.
 */
export function mostrarAvisoVersion(doc: Document, recargar: () => void): AvisoVersion {
  const previa = doc.querySelector<HTMLElement>('.bl-aviso-version');
  const cerrarNodo = (n: HTMLElement) => n.remove();
  if (previa) return { raiz: previa, cerrar: () => cerrarNodo(previa) };

  const raiz = doc.createElement('div');
  raiz.className = 'bl-aviso-version';
  raiz.setAttribute('role', 'status');
  raiz.setAttribute('aria-live', 'polite');

  const texto = doc.createElement('span');
  texto.className = 'bl-aviso-version__texto';
  texto.textContent = TEXTO_AVISO;

  const boton = (clase: string, etiqueta: string, accion: () => void) => {
    const b = doc.createElement('button');
    b.type = 'button';
    b.className = clase;
    b.textContent = etiqueta;
    b.addEventListener('click', accion);
    return b;
  };
  const cerrar = () => cerrarNodo(raiz);
  const btnRecargar = boton('bl-aviso-version__recargar', TEXTO_RECARGAR, () => {
    btnRecargar.disabled = true;
    recargar();
  });
  const btnLuego = boton('bl-aviso-version__luego', TEXTO_LUEGO, cerrar);

  raiz.addEventListener('keydown', (e) => {
    const accion = accionDeTecla(e.code);
    if (!accion) return;
    e.preventDefault();
    e.stopPropagation();
    if (accion === 'cerrar') cerrar();
    else if (e.target instanceof HTMLButtonElement && !e.target.disabled) e.target.click();
  });
  // Las teclas que suelta la placa tampoco llegan al taller.
  raiz.addEventListener('keyup', (e) => {
    if (accionDeTecla(e.code)) e.stopPropagation();
  });

  raiz.append(texto, btnRecargar, btnLuego);
  doc.body.append(raiz);
  return { raiz, cerrar };
}
