// Nodo `malla-editable` (D-95): la entrada del catálogo a la malla. El contrato (tipos, validación, vecindad, grilla) está en `src/contratos/malla.ts`;
// aquí, lo que lo implementa. Los convexos para la física: `src/vehiculo/colliders-malla.ts`.
// BL-T11-NUCLEO2: también las operaciones (booleanas, extruir/hueco/barrer, boceto y poligonal), para que el editor las importe desde aquí y no por su ruta.
export * from './nucleo';
export * from './operaciones/booleanas';
export * from './operaciones/extruir';
export * from './operaciones/boceto';
export * from './operaciones/poligonal';
