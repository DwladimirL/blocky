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
