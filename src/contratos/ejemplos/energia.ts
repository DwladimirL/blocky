// Datos de ejemplo de `RepartoEnergia` y `BalanceEnergia` para el carro de ejemplo a fondo.
import type { BalanceEnergia, RepartoEnergia } from '../energia';

export const REPARTO_EJEMPLO: RepartoEnergia = { paso: 1, fracciones: { m1: 1 }, sinEnergia: [] };

export const BALANCE_EJEMPLO: BalanceEnergia = {
  produccionW: 10000,
  consumoW: 8000,
  faltanteW: 0,
  cargaWh: { e1: 499.96 },
  cargaTotalWh: 499.96,
  capacidadTotalWh: 500,
};
