// Nodo `interfaz-informacion` (BL-P2, `Distribucion.md`): la clase de tamaño de la pantalla, por ancho Y alto (un iPhone horizontal mide 844 de ancho:
// por el ancho solo recibía la distribución de laptop). Es el único lugar de `src/` que conoce los cortes 500, 640 y 1023; todo lo demás pregunta aquí.
// Lo táctil se decide por el puntero (`pointer: coarse`), no por el ancho: un iPad horizontal es «A» con controles táctiles.

/** CH teléfono horizontal · CV teléfono vertical · M tableta vertical · A amplio (iPad horizontal y laptop). `Distribucion.md` v1.6 (F9): A solo en horizontal. */
export type ClaseTamano = 'CH' | 'CV' | 'M' | 'A';

/** Los cortes, en px CSS. La primera regla que cumple gana, en este orden: CH, CV, M, A. */
export const CORTE_ALTO_CH = 500;
export const CORTE_ANCHO_CV = 640;
export const CORTE_ANCHO_M = 1023;

/**
 * La clase de una ventana de `ancho` × `alto` px CSS (puro: lo prueban las pruebas sin DOM). `Distribucion.md` v1.6: M = de 641 a 1023 de ancho, o vertical
 * (más alta que ancha) desde 641; A = 1024 o más de ancho y horizontal. Así el iPad Air 13" vertical (1024 × 1366) es M y conserva ≥ 60 % de escena.
 * Una ventana cuadrada cuenta como horizontal (`orientation: landscape` de CSS: ancho ≥ alto).
 */
export function claseDeVentana(ancho: number, alto: number): ClaseTamano {
  if (alto <= CORTE_ALTO_CH) return 'CH';
  if (ancho <= CORTE_ANCHO_CV) return 'CV';
  if (ancho <= CORTE_ANCHO_M) return 'M';
  if (alto > ancho) return 'M';
  return 'A';
}

/** Teléfono (vertical u horizontal): la interfaz compacta, con una sola hoja a la vez. */
export function esTelefonoClase(c: ClaseTamano): boolean {
  return c === 'CH' || c === 'CV';
}

function ventana(): { ancho: number; alto: number } | null {
  if (typeof window === 'undefined') return null;
  return { ancho: window.innerWidth, alto: window.innerHeight };
}

/** La clase de la ventana de ahora. Fuera del navegador (pruebas en Node) es «A». */
export function claseTamano(): ClaseTamano {
  const v = ventana();
  return v ? claseDeVentana(v.ancho, v.alto) : 'A';
}

/** true si el puntero principal es táctil (`pointer: coarse`); no depende del ancho. */
export function esTactil(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
}

/** true en un teléfono, vertical u horizontal. */
export function esTelefono(): boolean {
  return esTelefonoClase(claseTamano());
}

/** El evento del documento que avisa cuando la clase cambia (girar el teléfono): `detail.clase`. */
export const EVENTO_CLASE_TAMANO = 'bl:clase-tamano';

/**
 * Pone `data-clase` («CH», «CV», «M» o «A»), `data-tactil` («si» o «no») y `data-compacto` (solo en teléfono) en `<body>`, y los mantiene al día con
 * el tamaño de la ventana. El CSS lee estos atributos (`body[data-clase="CV"]`): ninguna hoja de estilos repite los cortes.
 */
export function iniciarClaseTamano(cuerpo: HTMLElement = document.body): void {
  const aplicar = () => {
    const clase = claseTamano();
    const anterior = cuerpo.dataset.clase;
    cuerpo.dataset.clase = clase;
    cuerpo.dataset.tactil = esTactil() ? 'si' : 'no';
    if (esTelefonoClase(clase)) cuerpo.dataset.compacto = 'si';
    else delete cuerpo.dataset.compacto;
    if (anterior !== clase) document.dispatchEvent(new CustomEvent(EVENTO_CLASE_TAMANO, { detail: { clase } }));
  };
  aplicar();
  window.addEventListener('resize', aplicar);
  window.addEventListener('orientationchange', aplicar);
}
