// Datos de ejemplo de `AccionesEntrada`: acelerar a fondo girando un poco a la derecha.
import type { AccionesEntrada } from '../entrada';
import { accionesVacias } from '../entrada';

export const ACELERAR_Y_GIRAR: AccionesEntrada = (() => {
  const a = accionesVacias({ modo: 'manejo', vehiculo: 'tierra' }, 1);
  a.ejes.acelerar = 1;
  a.ejes.girar = 0.3;
  a.fuente = 'teclado';
  return a;
})();
