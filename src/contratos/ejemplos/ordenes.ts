// Datos de ejemplo de `OrdenesPiezas`: el motor del carro de ejemplo a fondo.
import type { OrdenesPiezas } from '../ordenes';

export const ORDENES_EJEMPLO: OrdenesPiezas = {
  paso: 1,
  ordenes: [
    { pieza: 'm1', tipo: 'acelerar', intensidad: 1, demandaW: 8000 },
    { pieza: 'r1', tipo: 'acelerar', intensidad: 1, demandaW: 0 },
    { pieza: 'r2', tipo: 'acelerar', intensidad: 1, demandaW: 0 },
  ],
  demandaTotalW: 8000,
};

/** Una orden de actuador (D-39): la bisagra `a1` de `PUERTA_EJEMPLO` va a 90° pidiendo sus 40 W. */
export const ORDENES_ACTUADOR_EJEMPLO: OrdenesPiezas = {
  paso: 1,
  ordenes: [{ pieza: 'a1', tipo: 'actuador', intensidad: 1, demandaW: 40, objetivo: 90 }],
  demandaTotalW: 40,
};
