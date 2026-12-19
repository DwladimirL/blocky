// Datos de ejemplo de los contratos de F11 (moldear, BL-T11-CONTRATOS) sobre el carro de ejemplo (`CARRO_EJEMPLO`: b1–b6 chasis de bloques de 0,5 m,
// r1–r4 ruedas, m1 motor, e1 batería), para que MALLA, CSG, OPS, la caja, los pinceles y SUBSEL trabajen cada uno sin los demás.
import type { Vec3 } from '../comunes';
import type { DondeMontar } from '../ensambles';
import type { CaraMalla, IdCara, IdVertice, MallaPieza, VerticeMm } from '../malla';
import { VERSION_MALLA } from '../malla';
import type { PlanoGuardado } from '../planos';
import type { SeleccionSubelemento } from '../seleccion';
import type { GrafoSerializado, GrafoVehiculo, PiezaColocada } from '../vehiculo';
import { FORMATO_GRAFO, VERSION_GRAFO } from '../vehiculo';
import { CARRO_EJEMPLO } from './vehiculo';

/** La normal de Newell (sin normalizar) de una cara. */
function normal(ps: VerticeMm[]): Vec3 {
  const n: Vec3 = [0, 0, 0];
  for (let i = 0; i < ps.length; i++) {
    const a = ps[i]!;
    const b = ps[(i + 1) % ps.length]!;
    n[0] += (a[1] - b[1]) * (a[2] + b[2]);
    n[1] += (a[2] - b[2]) * (a[0] + b[0]);
    n[2] += (a[0] - b[0]) * (a[1] + b[1]);
  }
  return n;
}

/** Una cara con sus vértices ordenados para que su normal mire hacia `afuera` (da vuelta el orden si hace falta). */
function cara(id: IdCara, v: IdVertice[], pos: Map<IdVertice, VerticeMm>, afuera: Vec3): CaraMalla {
  const n = normal(v.map((i) => pos.get(i)!));
  return { id, v: n[0] * afuera[0] + n[1] * afuera[1] + n[2] * afuera[2] >= 0 ? v : [...v].reverse() };
}

/**
 * Una caja de `anchoMm` × `altoMm` × `fondoMm` (X, Y, Z) centrada en 0, como malla: vértices 0–7 (id = i + 2j + 4k, con i, j, k = 0 en el lado −), caras 8–13
 * en el orden +X, −X, +Y, −Y, +Z, −Z. Medidas pares para que los vértices queden en mm enteros.
 */
export function mallaCaja(anchoMm: number, altoMm: number, fondoMm: number): MallaPieza {
  const vertices = [];
  for (let k = 0; k < 2; k++)
    for (let j = 0; j < 2; j++)
      for (let i = 0; i < 2; i++) vertices.push({ id: i + 2 * j + 4 * k, p: [((i ? 1 : -1) * anchoMm) / 2, ((j ? 1 : -1) * altoMm) / 2, ((k ? 1 : -1) * fondoMm) / 2] as VerticeMm });
  const pos = new Map(vertices.map((v) => [v.id, v.p]));
  const caras = [
    cara(8, [1, 3, 7, 5], pos, [1, 0, 0]),
    cara(9, [0, 4, 6, 2], pos, [-1, 0, 0]),
    cara(10, [2, 6, 7, 3], pos, [0, 1, 0]),
    cara(11, [0, 1, 5, 4], pos, [0, -1, 0]),
    cara(12, [4, 5, 7, 6], pos, [0, 0, 1]),
    cara(13, [0, 2, 3, 1], pos, [0, 0, -1]),
  ];
  return { version: VERSION_MALLA, vertices, caras, siguienteId: 14 };
}

/** Id de la cara de arriba (+Y) de `mallaCaja`. */
export const CARA_ARRIBA_CAJA: IdCara = 10;

/** El Bloque del catálogo (0,5 m de lado) como malla: 500 × 500 × 500 mm, 125 000 000 mm³ = 0,125 m³. */
export const BLOQUE_MALLA_EJEMPLO: MallaPieza = mallaCaja(500, 500, 500);

/**
 * El Bloque con un hueco ciego (*pocket*, D-97) de 200 × 200 mm y 100 mm de hondo en su cara de arriba: la cara de arriba queda como cuatro trapecios
 * alrededor de la boca (una cara no lleva agujeros), cuatro paredes y el fondo. Volumen 125 000 000 − 4 000 000 = 121 000 000 mm³.
 * Vértices 0–7 los del Bloque; 14–17 la boca (y = 250) y 18–21 el fondo (y = 150), en el orden (−x −z), (+x −z), (+x +z), (−x +z). Caras 22–34.
 */
export const BLOQUE_CON_HUECO_EJEMPLO: MallaPieza = (() => {
  const base = mallaCaja(500, 500, 500);
  const esquinas: [number, number][] = [
    [-100, -100],
    [100, -100],
    [100, 100],
    [-100, 100],
  ];
  const vertices = [
    ...base.vertices,
    ...esquinas.map(([x, z], n) => ({ id: 14 + n, p: [x, 250, z] as VerticeMm })),
    ...esquinas.map(([x, z], n) => ({ id: 18 + n, p: [x, 150, z] as VerticeMm })),
  ];
  const pos = new Map(vertices.map((v) => [v.id, v.p]));
  const arriba: Vec3 = [0, 1, 0];
  const caras = [
    ...base.caras.filter((c) => c.id !== CARA_ARRIBA_CAJA),
    // La cara de arriba, en cuatro trapecios: atrás (−z), derecha (+x), adelante (+z), izquierda (−x).
    cara(22, [2, 3, 15, 14], pos, arriba),
    cara(23, [3, 7, 16, 15], pos, arriba),
    cara(24, [7, 6, 17, 16], pos, arriba),
    cara(25, [6, 2, 14, 17], pos, arriba),
    // Las paredes del hueco miran hacia su centro (afuera de la pieza es adentro del hueco).
    cara(26, [14, 15, 19, 18], pos, [0, 0, 1]),
    cara(27, [15, 16, 20, 19], pos, [-1, 0, 0]),
    cara(28, [16, 17, 21, 20], pos, [0, 0, -1]),
    cara(29, [17, 14, 18, 21], pos, [1, 0, 0]),
    // El fondo.
    cara(30, [18, 19, 20, 21], pos, arriba),
  ];
  return { version: VERSION_MALLA, vertices, caras, siguienteId: 31 };
})();

/** Id del fondo del hueco de `BLOQUE_CON_HUECO_EJEMPLO`. */
export const FONDO_HUECO_EJEMPLO: IdCara = 30;

/** Una malla inválida: el Bloque sin su cara de arriba (abierta). `validarMalla` la rechaza con «la malla quedó abierta: le falta una cara». */
export const MALLA_ABIERTA_EJEMPLO: MallaPieza = { ...BLOQUE_MALLA_EJEMPLO, caras: BLOQUE_MALLA_EJEMPLO.caras.filter((c) => c.id !== CARA_ARRIBA_CAJA) };

/** Una malla de volumen cero: un cuadrado de 500 mm con sus dos caras espalda con espalda (cerrada y plana, pero sin nada adentro). */
export const MALLA_PLANA_EJEMPLO: MallaPieza = {
  version: VERSION_MALLA,
  vertices: [
    { id: 0, p: [-250, 0, -250] },
    { id: 1, p: [250, 0, -250] },
    { id: 2, p: [250, 0, 250] },
    { id: 3, p: [-250, 0, 250] },
  ],
  caras: [
    { id: 4, v: [0, 1, 2, 3] },
    { id: 5, v: [3, 2, 1, 0] },
  ],
  siguienteId: 6,
};

/** El bloque delantero izquierdo `b1` del carro de ejemplo, pasado a malla con el hueco. */
export const PIEZA_B1_CON_HUECO_EJEMPLO: PiezaColocada = {
  ...(CARRO_EJEMPLO.piezas.find((p) => p.uid === 'b1') as PiezaColocada),
  malla: BLOQUE_CON_HUECO_EJEMPLO,
};

/** El carro de ejemplo con `b1` como malla con hueco: el vehículo de F11 para MALLA, la física y la hoja. */
export const CARRO_F11_EJEMPLO: GrafoVehiculo = {
  ...CARRO_EJEMPLO,
  nombre: 'Carro de F11',
  piezas: CARRO_EJEMPLO.piezas.map((p) => (p.uid === 'b1' ? PIEZA_B1_CON_HUECO_EJEMPLO : p)),
};

export const CARRO_F11_EJEMPLO_JSON: GrafoSerializado = { formato: FORMATO_GRAFO, version: VERSION_GRAFO, grafo: CARRO_F11_EJEMPLO };

export const PLANO_F11_EJEMPLO: PlanoGuardado = {
  id: 'plano-f11',
  nombre: 'Carro de F11',
  creado: '2026-12-18T17:30:00.000-08:00',
  actualizado: '2026-12-18T17:30:00.000-08:00',
  miniatura: null,
  vehiculo: CARRO_F11_EJEMPLO_JSON,
};

/** El fondo del hueco de `b1` elegido (D-101). */
export const SELECCION_FONDO_HUECO_EJEMPLO: SeleccionSubelemento = { tipo: 'subelemento', pieza: 'b1', clase: 'cara', ids: [FONDO_HUECO_EJEMPLO] };

/** Montar un ensamble en un punto libre de la cara de arriba de `b2` (D-103), 0,1 m por delante de su centro, normal +Y. */
export const DONDE_MONTAR_SUPERFICIE_EJEMPLO: DondeMontar = { pieza: 'b2', punto: 0, montaje: 0, superficie: { posicion: [-0.25, 0.5, 0.6], normal: [0, 1, 0] } };
