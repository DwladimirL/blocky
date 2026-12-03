// Datos de ejemplo de `Diagnostico` (D-35, D-45): el camión en la cuesta, sin ninguna pieza pasada y con el par que no alcanza.
import type { Diagnostico } from '../diagnostico';

/** Ninguna pieza en rojo; el eje va al 85 % (amarillo) y el causante es el par que falta en las ruedas. */
export const DIAGNOSTICO_EJEMPLO: Diagnostico = {
  marcadas: [{ uid: 'eje1', nivel: 'amarillo', uso: 0.85, motivo: 'El eje lleva 510 de sus 600 N·m (85 %).' }],
  causantes: [{ deficit: { recurso: 'par', pedido: 1450, disponible: 1100, unidad: 'N·m' }, motivo: 'Falta fuerza: necesitas 1450 N·m en las ruedas y llegan 1100 N·m.' }],
};

/** Dos causantes que empatan (D-45): el eje pasado de su capacidad y la batería que no da la potencia. */
export const DIAGNOSTICO_EMPATE_EJEMPLO: Diagnostico = {
  marcadas: [{ uid: 'eje1', nivel: 'rojo', uso: 1.5, motivo: 'El eje recibe 900 N·m y aguanta 600 N·m (150 %).' }],
  causantes: [
    { uid: 'eje1', motivo: 'El eje recorta el par: le piden 900 N·m y aguanta 600 N·m.' },
    { deficit: { recurso: 'energia', pedido: 12000, disponible: 8000, unidad: 'W' }, motivo: 'La batería da 8000 W de los 12000 W que piden los motores.' },
  ],
};

/** Nada falla: sin marcas ni causantes. */
export const DIAGNOSTICO_VACIO: Diagnostico = { marcadas: [], causantes: [] };
