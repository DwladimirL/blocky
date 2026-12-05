// Nodo `vistas-analisis` (F7, D-68): el cálculo puro de las tres capas de análisis con las firmas de `src/contratos/vistas.ts`.
// El dibujo es de `src/render/`, los botones y leyendas de `src/ui/` y la acción de cada capa de `src/entrada/`. Nada aquí conoce un vehículo de ejemplo.
export { calcularEsfuerzo, tramoEsfuerzo, motivoSinCapacidad, TRAMO_RAMPA_ESFUERZO, MOTIVO_SIN_CATALOGO, MOTIVO_SIN_MATERIAL } from './esfuerzo';
export { calcularAire, fuerzasAireTaller, fuerzasAirePrueba, cuerpoPrincipal, motivoMenosLineas, MOTIVO_SIN_VIENTO, MOTIVO_SIN_AIRE, MOTIVO_SIN_PIEZAS } from './aire';
export type { FuerzaAire } from './aire';
export { trazarLineas, PUNTOS_POR_LINEA, FUERZA_DESVIO_MEDIO_N } from './lineas';
export { calcularFlujo, calcularFlujoConSentido, erroresCuadreRed, MOTIVO_TALLER } from './flujo';
export type { FlujoCalculado, SalidaFuentes } from './flujo';
export { lineasSegunFluidez, aireConFluidez, MARGEN_FPS } from './fluidez';
export type { LineasSegunFluidez } from './fluidez';
