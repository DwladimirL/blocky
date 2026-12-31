// Placa de lo que se carga al usarlo (F20, BL-T20-PESO): «Cargando las capas…» si tarda y, si la red falla, la frase con «Reintentar». Esc o su botón la
// cierran, y entonces no se abre nada. No toma el foco mientras carga (en la prueba se sigue manejando); al fallar, el foco pasa a «Reintentar».
// Safari anterior a octubre de 2026 recuerda el fallo de un `import()` y no lo vuelve a pedir (WebKit 319492): tras el segundo fallo sale también «Recargar».
import './placa.css';

export const textoCargando = (nombre: string): string => `Cargando ${nombre}…`;
export const textoFallo = (nombre: string): string => `No se pudo abrir ${nombre}. Revisa la conexión y vuelve a intentarlo.`;
export const textoRecargar = (nombre: string): string => `No se pudo abrir ${nombre}. Si ya hay conexión, recarga la página: lo que armaste queda guardado.`;

export interface PlacaCarga {
  readonly estado: 'cargando' | 'fallo' | null;
  cargando(nombre: string, cerrar: () => void): void;
  /** `fallos`: cuántas veces seguidas ha fallado. */
  fallo(nombre: string, fallos: number, reintentar: () => void, cerrar: () => void): void;
  quitar(): void;
}

export function crearPlacaCarga(raiz: HTMLElement, recargar: () => void): PlacaCarga {
  const el = document.createElement('div');
  el.className = 'bl-perezoso';
  el.dataset.prueba = 'perezoso';
  el.hidden = true;
  const texto = document.createElement('p');
  texto.className = 'bl-perezoso__texto';
  const botones = document.createElement('div');
  botones.className = 'bl-perezoso__botones';
  el.append(texto, botones);
  el.addEventListener('pointerdown', (e) => e.stopPropagation());
  raiz.append(el);

  let estado: PlacaCarga['estado'] = null;
  let cerrar = (): void => {};
  let foco: HTMLElement | null = null;
  // Antes que el taller y que las hojas: el Esc que cierra la placa no suelta además lo elegido.
  window.addEventListener(
    'keydown',
    (e) => {
      if (!estado || e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      cerrar();
    },
    true,
  );
  // Intro y Espacio sobre sus botones los pulsan, y no llegan al taller como acciones.
  for (const t of ['keydown', 'keyup'] as const) el.addEventListener(t, (e) => e.key !== 'Tab' && e.stopPropagation());

  const poner = (e: Exclude<typeof estado, null>, dice: string, acciones: [nombre: string, titulo: string, principal: boolean, hacer: () => void][]): void => {
    if (!estado) foco = document.activeElement as HTMLElement | null;
    estado = e;
    el.dataset.estado = e;
    // El texto se escribe con la placa ya a la vista: así se anuncia.
    el.hidden = false;
    texto.setAttribute('role', e === 'fallo' ? 'alert' : 'status');
    texto.textContent = dice;
    botones.replaceChildren(
      ...acciones.map(([nombre, titulo, principal, hacer]) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `bl-boton${principal ? ' bl-boton--primario' : ''}`;
        b.dataset.prueba = `perezoso-${nombre}`;
        b.textContent = titulo;
        b.addEventListener('click', hacer);
        return b;
      }),
    );
  };
  return {
    get estado() {
      return estado;
    },
    cargando(nombre, alCerrar) {
      cerrar = alCerrar;
      const tenia = el.contains(document.activeElement);
      poner('cargando', textoCargando(nombre), [['cerrar', 'Cancelar', false, alCerrar]]);
      if (tenia) botones.querySelector('button')!.focus({ preventScroll: true });
    },
    fallo(nombre, fallos, reintentar, alCerrar) {
      cerrar = alCerrar;
      const denuevo = fallos > 1;
      poner('fallo', denuevo ? textoRecargar(nombre) : textoFallo(nombre), [
        ...(denuevo ? [['recargar', 'Recargar', false, recargar] as [string, string, boolean, () => void]] : []),
        ['reintentar', 'Reintentar', true, reintentar],
        ['cerrar', 'Cerrar', false, alCerrar],
      ]);
      botones.querySelector<HTMLElement>('[data-prueba="perezoso-reintentar"]')!.focus({ preventScroll: true });
    },
    quitar() {
      if (!estado) return;
      const tenia = el.contains(document.activeElement);
      estado = null;
      el.hidden = true;
      if (tenia) foco?.focus({ preventScroll: true });
      foco = null;
    },
  };
}
