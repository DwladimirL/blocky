// El trozo de las capas de análisis (F20, BL-T20-PESO): el menú, las leyendas, el dibujo y su cálculo. Lo pide `src/arranque/capas.ts`.
import { calcularAire, calcularEsfuerzo, calcularFlujo } from '../vistas';
import type { ProveedorCapas } from '../ui/capas-ejemplos';

export { CapasUI } from '../ui/capas';
export const PROVEEDOR_REAL: ProveedorCapas = { esfuerzo: calcularEsfuerzo, aire: calcularAire, flujo: calcularFlujo };
