// Contrato del nodo `materiales-estudio` (F20, D-189, D-191, BL-T20-CONTRATOS): el color y el acabado que el jugador le pone a una pieza. El plano guarda el id, no el valor: así un cambio de
// paleta no deja planos con un color suelto. Cómo se ve cada uno lo dice quien dibuja (`src/render/estudio/`). No cambian el peso: eso lo hace el material.

/** Los colores que se pueden elegir, en el orden de la pantalla (`AspectoEstudio.md` de BL-P17). */
export const COLORES_PIEZA = ['aluminio', 'acero', 'negro', 'rojo', 'naranja', 'amarillo', 'verde', 'turquesa', 'azul', 'morado', 'arena', 'blanco'] as const;
/** `PiezaColocada.color`. Ausente: el de su material. */
export type IdColorPieza = (typeof COLORES_PIEZA)[number];
export const NOMBRE_COLOR: Record<IdColorPieza, string> = {
  aluminio: 'Aluminio',
  acero: 'Acero',
  negro: 'Negro',
  rojo: 'Rojo',
  naranja: 'Naranja',
  amarillo: 'Amarillo',
  verde: 'Verde',
  turquesa: 'Turquesa',
  azul: 'Azul',
  morado: 'Morado',
  arena: 'Arena',
  blanco: 'Blanco',
};

/** Los acabados que se pueden elegir. El del vidrio no está: lo trae la pieza. */
export const ACABADOS_PIEZA = ['metal', 'pintura', 'plastico', 'goma'] as const;
/** `PiezaColocada.acabado`. Ausente: el de su material. */
export type IdAcabadoPieza = (typeof ACABADOS_PIEZA)[number];
export const NOMBRE_ACABADO: Record<IdAcabadoPieza, string> = { metal: 'Metal', pintura: 'Pintura', plastico: 'Plástico', goma: 'Goma' };

export const colorBienFormado = (x: unknown): x is IdColorPieza => (COLORES_PIEZA as readonly unknown[]).includes(x);
export const acabadoBienFormado = (x: unknown): x is IdAcabadoPieza => (ACABADOS_PIEZA as readonly unknown[]).includes(x);
