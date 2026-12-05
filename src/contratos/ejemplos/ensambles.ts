// Datos de ejemplo del contrato `ensambles` (D-48, F6), para que BL-T6-ENSAMBLES trabaje sin los demás. Son datos: ningún sistema los trata como caso aparte.
import type { EnsambleGuardado } from '../ensambles';
import { VERSION_ENSAMBLE } from '../ensambles';
import { FORMATO_GRAFO, VERSION_GRAFO } from '../vehiculo';
import { MOTOR_4_CON_MECANICA_EJEMPLO } from './motor';

/**
 * «Motor y caja»: un motor de cilindros con mecánica en el origen y una caja de cambios (×3) detrás, unida fija por su entrada.
 * Dos puntos de montaje: la base del motor (punto 0 de `motor-cilindros`, `base`) para sostenerlo y la salida de la caja (punto 1 de `caja-cambios`, `salida`) por donde sale el giro.
 * Cifras de antes de F6 del motor de 4 × 80 × 80 mm; la masa es la de las dos piezas (sin medir en el juego: la recalcula quien guarde).
 */
export const ENSAMBLE_MOTOR_Y_CAJA_EJEMPLO: EnsambleGuardado = {
  id: 'ensamble-motor-y-caja',
  nombre: 'Motor y caja',
  creado: '2026-12-04T15:30:00.000-08:00',
  actualizado: '2026-12-04T15:30:00.000-08:00',
  miniatura: null,
  masaKg: 52,
  cifras: [
    { clave: 'parMotor', valor: 176.93, unidad: 'N·m' },
    { clave: 'potenciaMotor', valor: 111.17, unidad: 'kW' },
    { clave: 'relacion', valor: 3, unidad: '×' },
  ],
  contenido: {
    formato: FORMATO_GRAFO,
    version: VERSION_GRAFO,
    grafo: {
      nombre: 'Motor y caja',
      piezas: [
        { uid: 'm1', tipo: 'motor-cilindros', posicion: [0, 0, 0], rotacion: [0, 0, 0], enGrilla: true, motor: MOTOR_4_CON_MECANICA_EJEMPLO, nombre: 'Motor' },
        { uid: 'c1', tipo: 'caja-cambios', posicion: [0, 0, -0.5], rotacion: [0, 0, 0], enGrilla: true },
      ],
      uniones: [{ uid: 'u1', tipo: 'fija', a: { pieza: 'm1', punto: 'z-' }, b: { pieza: 'c1', punto: 'entrada' } }],
      cables: [],
      controles: [],
    },
  },
  montaje: [
    { pieza: 'm1', punto: 0, tipo: 'montaje' },
    { pieza: 'c1', punto: 1, tipo: 'eje-salida' },
  ],
  version: VERSION_ENSAMBLE,
};

/** Un ensamble que nombra una pieza que ya no está en el catálogo (`pieza-retirada`): se lee y se monta con «pieza faltante». */
export const ENSAMBLE_PIEZA_DESCONOCIDA_EJEMPLO: EnsambleGuardado = {
  ...ENSAMBLE_MOTOR_Y_CAJA_EJEMPLO,
  id: 'ensamble-con-faltante',
  nombre: 'Motor con pieza vieja',
  contenido: {
    formato: FORMATO_GRAFO,
    version: VERSION_GRAFO,
    grafo: {
      ...ENSAMBLE_MOTOR_Y_CAJA_EJEMPLO.contenido.grafo,
      nombre: 'Motor con pieza vieja',
      piezas: [...ENSAMBLE_MOTOR_Y_CAJA_EJEMPLO.contenido.grafo.piezas, { uid: 'v1', tipo: 'pieza-retirada', posicion: [0, 0.5, 0], rotacion: [0, 0, 0], enGrilla: true }],
    },
  },
};

/** Los tipos de pieza que existen para estos ejemplos (los del juego que usan); `pieza-retirada` no está a propósito. */
export const TIPOS_EJEMPLO_ENSAMBLES: readonly string[] = ['motor-cilindros', 'caja-cambios', 'bloque', 'escape'];
