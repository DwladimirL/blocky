// Punto de entrada del nodo `rieles` (D-77). La vía y sus funciones puras viven en el contrato (`src/contratos/rieles.ts`); aquí, lo propio del nodo:
// la guía de la rueda de tren (F8, BL-T8-VIA) y el convoy con sus enganches entre creaciones (F8, BL-T8-ENGANCHE, D-76). El editor de vías (`editor-via.ts`)
// y su almacén (`almacen.ts`) son de BL-T8-EDITOR-VIA.
export * from './guia';
export * from './convoy';
export * from './enganche';
