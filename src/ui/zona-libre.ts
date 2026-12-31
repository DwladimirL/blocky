// Nodo `interfaz-informacion` (BL-P2, `Distribucion.md` § Zona libre): el rectángulo de la escena que no tapa ningún panel. La cámara centra el vehículo
// ahí (`Escena.reservarEspacio` con `camera.setViewOffset`), así la paleta, la hoja o el panel lateral no quedan encima de lo que se arma o se maneja.
// El cálculo es puro (recibe rectángulos, no DOM) para probarlo en Node; `vigilarZonaLibre` lo alimenta con el DOM y avisa con un evento del documento.
import { claseTamano, type ClaseTamano } from './clase-tamano';

/** Un rectángulo en px de pantalla. */
export interface Caja {
  izquierda: number;
  arriba: number;
  derecha: number;
  abajo: number;
}

/** Cuánto tapan los paneles en cada lado, en px (0 = nada). */
export interface Reserva {
  arriba: number;
  abajo: number;
  izquierda: number;
  derecha: number;
}

export const SIN_RESERVA: Reserva = { arriba: 0, abajo: 0, izquierda: 0, derecha: 0 };

export interface EntradaReserva {
  clase: ClaseTamano;
  modo: 'taller' | 'manejo';
  ancho: number;
  alto: number;
  /** La barra de arriba (taller y prueba), o null si no se ve. */
  barra: Caja | null;
  /** La paleta: tira abajo (CV, M), riel a la izquierda (CH) o columna a la izquierda (A). */
  paleta: Caja | null;
  /** El árbol en el iPad vertical (F20): va sobre la escena, a la izquierda. En A ocupa la columna de la paleta y ya cuenta con ella. */
  arbol?: Caja | null;
  /** El contenedor de hojas: hoja de abajo (CV), panel lateral derecho (CH). Null si no tiene nada a la vista. */
  hojas: Caja | null;
  /** El panel de stats cuando es una columna a la derecha (A). */
  stats: Caja | null;
  /** El panel lateral de la prueba (CH): mecanismos, banco y avisos de vuelo. */
  lateral: Caja | null;
  /** Los joysticks y el freno a la vista (solo con toque): en el teléfono horizontal el vehículo se centra entre ellos, no detrás de un pulgar. */
  controles?: Caja[];
  /** Los paneles sueltos que se abren junto a la paleta o a los stats (forma, esculpir, motor) en pantalla ancha (A): también tapan escena. */
  flotantes?: Caja[];
  /** El editor de lógica (F5) cuando está abierto: pantalla entera (CV, sin escena que cuidar), strip abajo al elegir una pieza (CV) o columna a la derecha (CH, M, A). */
  editor?: Caja | null;
  /** El monitor de la lógica abierto (F5, prueba): una tarjeta bajo el HUD (CV) o a la derecha (CH, M, A) que tampoco debe tapar el vehículo. */
  monitor?: Caja | null;
}

/** Aire entre un control (joystick, freno) y el vehículo, en px. */
export const MARGEN_CONTROL_PX = 8;

const positivo = (n: number) => Math.max(0, Math.round(n));

/**
 * Cuánto reservar en cada lado según la clase (`Distribucion.md`). Se decide por la clase y no por la forma de cada caja: así, que un panel crezca con más
 * filas no cambia dónde se centra el vehículo (sería un salto de cámara en mitad de una prueba).
 */
export function reservaDe(e: EntradaReserva): Reserva {
  const base = reservaBase(e);
  if (e.modo === 'manejo') {
    if (!e.monitor) return base;
    if (e.clase === 'CV') return { ...base, arriba: Math.max(base.arriba, positivo(e.monitor.abajo)) };
    return { ...base, derecha: Math.max(base.derecha, positivo(e.ancho - e.monitor.izquierda)) };
  }
  if (!e.editor) return base;
  // Con el editor abierto, la hoja de abajo y la paleta están escondidas y el editor es lo que tapa.
  if (e.clase === 'CV') return { ...base, abajo: e.editor.arriba > e.alto / 2 ? positivo(e.alto - e.editor.arriba) : base.abajo };
  return { ...base, derecha: Math.max(base.derecha, positivo(e.ancho - e.editor.izquierda)) };
}

function reservaBase(e: EntradaReserva): Reserva {
  if (e.modo === 'manejo') {
    // En la prueba solo cuenta el teléfono horizontal (el ancho que queda entre los controles y el panel lateral); la cámara de seguimiento ya centra el vehículo.
    if (e.clase !== 'CH') return SIN_RESERVA;
    let izquierda = 0;
    let derecha = e.lateral ? e.ancho - e.lateral.izquierda : 0;
    for (const c of e.controles ?? []) {
      if ((c.izquierda + c.derecha) / 2 < e.ancho / 2) izquierda = Math.max(izquierda, c.derecha + MARGEN_CONTROL_PX);
      else derecha = Math.max(derecha, e.ancho - c.izquierda + MARGEN_CONTROL_PX);
    }
    return { arriba: 0, abajo: 0, izquierda: positivo(izquierda), derecha: positivo(derecha) };
  }
  const arriba = e.barra ? positivo(e.barra.abajo) : 0;
  switch (e.clase) {
    case 'CV': {
      const topes = [e.paleta?.arriba, e.hojas?.arriba].filter((n): n is number => typeof n === 'number');
      return { ...SIN_RESERVA, arriba, abajo: topes.length ? positivo(e.alto - Math.min(...topes)) : 0 };
    }
    case 'CH':
      return { arriba, abajo: 0, izquierda: e.paleta ? positivo(e.paleta.derecha) : 0, derecha: e.hojas ? positivo(e.ancho - e.hojas.izquierda) : 0 };
    case 'M':
      return { ...SIN_RESERVA, arriba, abajo: e.paleta ? positivo(e.alto - e.paleta.arriba) : 0, izquierda: e.arbol ? positivo(e.arbol.derecha) : 0 };
    default: {
      let izquierda = e.paleta ? e.paleta.derecha : 0;
      let derecha = e.stats ? e.ancho - e.stats.izquierda : 0;
      for (const c of e.flotantes ?? []) {
        if ((c.izquierda + c.derecha) / 2 < e.ancho / 2) izquierda = Math.max(izquierda, c.derecha + MARGEN_CONTROL_PX);
        else derecha = Math.max(derecha, e.ancho - c.izquierda + MARGEN_CONTROL_PX);
      }
      return { ...SIN_RESERVA, izquierda: positivo(izquierda), derecha: positivo(derecha) };
    }
  }
}

/** La zona libre que queda dentro de una pantalla de `ancho` × `alto` con esa reserva. */
export function zonaLibre(ancho: number, alto: number, r: Reserva): Caja {
  return { izquierda: r.izquierda, arriba: r.arriba, derecha: Math.max(r.izquierda + 1, ancho - r.derecha), abajo: Math.max(r.arriba + 1, alto - r.abajo) };
}

/**
 * Cuánto se corre la ventana de la cámara (`camera.setViewOffset(ancho, alto, x, y, ancho, alto)`) para que el centro de la imagen caiga en el centro de la zona libre:
 * `x` positivo con paneles a la derecha (el vehículo se ve más a la izquierda), `y` positivo con paneles abajo (se ve más arriba). Puro: lo prueban las pruebas sin WebGL.
 */
export function desplazamientoDeVista(r: Reserva): { x: number; y: number } {
  return { x: (r.derecha - r.izquierda) / 2, y: (r.abajo - r.arriba) / 2 };
}

/** Cuánto de la pantalla queda libre de paneles (0 a 1), en alto: es la regla del 55 % de BL-P2 en el teléfono vertical. */
export function fraccionLibreAlto(alto: number, r: Reserva): number {
  return alto > 0 ? Math.max(0, alto - r.arriba - r.abajo) / alto : 0;
}

/** El evento del documento con la reserva (`detail`: `Reserva`): lo escucha `render-escena`. */
export const EVENTO_ZONA_LIBRE = 'bl:zona-libre';

const cajaDe = (e: Element | null): Caja | null => {
  if (!e) return null;
  const h = e as HTMLElement;
  if (h.hidden || (h.offsetParent === null && getComputedStyle(h).position !== 'fixed')) return null;
  const r = e.getBoundingClientRect();
  return r.width < 1 || r.height < 1 ? null : { izquierda: r.left, arriba: r.top, derecha: r.right, abajo: r.bottom };
};

/** Mide los paneles de `raiz`, calcula la reserva y avisa cuando cambia (también al girar el teléfono o abrir y cerrar una hoja). */
export function vigilarZonaLibre(raiz: HTMLElement): void {
  if (typeof window === 'undefined') return;
  let firma = '';
  const medir = () => {
    const modo = raiz.dataset.modo === 'manejo' ? 'manejo' : 'taller';
    const r = reservaDe({
      clase: claseTamano(),
      modo,
      ancho: window.innerWidth,
      alto: window.innerHeight,
      barra: cajaDe(raiz.querySelector('.bl-barra')),
      // F8: el modo «Vía» tiene su paleta y sus stats al lado de los del taller (uno de los dos está escondido): se mide el que se ve.
      paleta: cajaDe(raiz.querySelector('.bl-paleta:not([hidden])')),
      arbol: cajaDe(raiz.querySelector('.bl-paleta[data-ve="arbol"]:not([hidden]) .bl-izq-arbol')),
      hojas: cajaDe(raiz.querySelector('.bl-hojas')),
      stats: cajaDe(raiz.querySelector('.bl-stats:not([hidden])')),
      lateral: cajaDe(raiz.querySelector('.bl-hud .bl-vuelo, .bl-lateral')),
      flotantes: [...raiz.querySelectorAll('.bl-hojas > :not([hidden]):not(.bl-vista):not(.bl-stats)')].map(cajaDe).filter((c): c is Caja => c !== null),
      controles: [...raiz.querySelectorAll('.bl-tactil .bl-joystick, .bl-tactil .bl-boton--freno')].map(cajaDe).filter((c): c is Caja => c !== null),
      editor: cajaDe(raiz.querySelector('.bl-logica')),
      monitor: cajaDe(raiz.querySelector('.bl-monitor')),
    });
    const f = `${r.arriba},${r.abajo},${r.izquierda},${r.derecha}`;
    if (f === firma) return;
    firma = f;
    raiz.dataset.zonaLibre = f;
    document.dispatchEvent(new CustomEvent<Reserva>(EVENTO_ZONA_LIBRE, { detail: r }));
  };
  window.addEventListener('resize', medir);
  document.addEventListener('bl:clase-tamano', medir);
  if (typeof ResizeObserver !== 'undefined') {
    const obs = new ResizeObserver(medir);
    const enganchar = () => {
      for (const e of raiz.querySelectorAll('.bl-barra, .bl-paleta, .bl-hojas, .bl-stats, .bl-vista, .bl-forma, .bl-hud, .bl-logica, .bl-monitor, .bl-vuelo, .bl-tactil, .bl-joystick, .bl-boton--freno')) obs.observe(e);
    };
    new MutationObserver(() => {
      enganchar();
      medir();
    }).observe(raiz, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'data-modo', 'data-ve'] });
    enganchar();
  }
  medir();
}
