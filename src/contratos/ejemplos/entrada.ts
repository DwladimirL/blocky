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

/** Pulsar el grupo 1 en este cuadro (D-39): mueve los actuadores del grupo 1. */
export const PULSAR_GRUPO_1: AccionesEntrada = (() => {
  const a = accionesVacias({ modo: 'manejo', vehiculo: 'tierra' }, 2);
  a.botones.grupo1 = true;
  a.pulsados.grupo1 = true;
  a.fuente = 'teclado';
  return a;
})();
