// Datos de ejemplo del contrato `seleccion` (F9, BL-T9-CONTRATOS): una selección de cada caso sobre los vehículos de `?ejemplo=primera-biela`
// (`bielaManivela` de `src/editor/ejemplos-mecanismos.ts`: b1, b2 bancada, e1 batería, m1 bisagra con motor, c1 manivela, d1 biela, p1 pistón)
// y `?ejemplo=capas-carro` (`CARRO_ESFUERZO_EJEMPLO`: b1–b6, r1–r4, m1 motor, e1 batería, x1 eje, z1 pieza faltante), para trabajar cada bloque sin los demás.
import type { Seleccion } from '../seleccion';
import { loUnido } from '../seleccion';
import { CARRO_ESFUERZO_EJEMPLO } from './vistas';

/** S1: nada elegido. */
export const SELECCION_NADA: Seleccion = { tipo: 'nada' };

/** S2 · biela: la manivela `c1`, un bloque → Modelar · Conectar · Duplicar · Quitar · Elegir más · Más. */
export const SELECCION_BIELA_BLOQUE: Seleccion = { tipo: 'pieza', pieza: 'c1' };

/** S2 · biela: la bisagra con motor `m1` → Ajustar · Conectar · Duplicar · Quitar · Elegir más · Más (no se modela ni se estira). */
export const SELECCION_BIELA_BISAGRA: Seleccion = { tipo: 'pieza', pieza: 'm1' };

/** S3 · biela: la esquina `v3` de la manivela (sin esculpir: sus ocho esquinas existen) → Quitar punto apagado · Sumar punto · Más. */
export const SELECCION_BIELA_PUNTO: Seleccion = { tipo: 'punto', pieza: 'c1', punto: 'v3' };

/** S5 · biela: la biela y el pistón, unidos con bisagra (no se tocan) → Unir · Guardar · Duplicar · Quitar · Elegir más · Más. */
export const SELECCION_BIELA_VARIAS_UNIR: Seleccion = { tipo: 'varias', piezas: ['d1', 'p1'] };

/** S5 · biela: los dos bloques de la bancada, con unión fija (se tocan) → Soldar · Guardar · … */
export const SELECCION_BIELA_VARIAS_SOLDAR: Seleccion = { tipo: 'varias', piezas: ['b1', 'b2'] };

/** S4 · capas-carro: lo unido al bloque `b1` (todo el carro salvo la pieza faltante `z1`, que no está unida) → Soldar apagado · Guardar · … */
export const SELECCION_CARRO_GRUPO: Seleccion = { tipo: 'grupo', ancla: 'b1', piezas: loUnido(CARRO_ESFUERZO_EJEMPLO, 'b1') };

/** S5 · capas-carro: tres bloques del chasis → Unir apagado (exactamente 2) · Soldar · Guardar · … */
export const SELECCION_CARRO_TRES: Seleccion = { tipo: 'varias', piezas: ['b1', 'b2', 'b3'] };

/** S2 · capas-carro: la pieza faltante `z1` (su tipo no está en el catálogo) → Conectar y Duplicar apagados; Quitar sí. */
export const SELECCION_CARRO_FALTANTE: Seleccion = { tipo: 'pieza', pieza: 'z1' };

/** S2 · capas-carro: una rueda con medida ajustable → Ajustar · Conectar · … */
export const SELECCION_CARRO_RUEDA: Seleccion = { tipo: 'pieza', pieza: 'r1' };

/** BL-T10-PASOS: lo que escribe el jugador en «Más» · Mover de a (con coma, como en pantalla) y el paso que queda con `acotarPasoMoverM`. */
export const PASO_MOVER_LIBRE_EJEMPLO = { escrito: '1,3', m: 1.3 } as const;
