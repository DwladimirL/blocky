// Tipos pequeños que usan varios contratos. Sin lógica.

/** Vector en metros (o adimensional si se dice). Ejes: X a la izquierda del vehículo, Y arriba, Z adelante. */
export type Vec3 = [number, number, number];

/** Cuaternión [x, y, z, w]. */
export type Quat = [number, number, number, number];

/** Identificador estable de una pieza colocada, una unión o un cable dentro de un vehículo. */
export type Uid = string;
