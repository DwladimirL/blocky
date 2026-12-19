// Ayudas de las pruebas de BL-T11-OPS-A: piezas de prueba, una malla de relieve cerca del tope de triángulos (PA-21) y cifras.
import { cargarCatalogo } from '../../../src/catalogo';
import type { Vec3 } from '../../../src/contratos/comunes';
import type { CaraMalla, MallaPieza, VerticeMm } from '../../../src/contratos/malla';
import { VERSION_MALLA, triangulosDeMalla, validarMalla, volumenMallaMm3 } from '../../../src/contratos/malla';
import type { PiezaColocada } from '../../../src/contratos/vehiculo';

export const CATALOGO = cargarCatalogo();
export const BLOQUE = CATALOGO.obtener('bloque')!;

export const pieza = (extra: Partial<PiezaColocada> = {}): PiezaColocada => ({
  uid: 'a',
  tipo: 'bloque',
  posicion: [0, 0.25, 0],
  rotacion: [0, 0, 0],
  enGrilla: true,
  ...extra,
});

/** Volumen en mm³ de una malla que tiene que ser válida (falla la prueba si no lo es). */
export function volumenValido(m: MallaPieza): number {
  const v = validarMalla(m);
  if (!v.ok) throw new Error(`malla inválida: ${v.problema} · ${v.motivo}`);
  return volumenMallaMm3(m);
}

const normal = (ps: Vec3[]): Vec3 => {
  const n: Vec3 = [0, 0, 0];
  for (let i = 0; i < ps.length; i++) {
    const a = ps[i]!;
    const b = ps[(i + 1) % ps.length]!;
    n[0] += (a[1] - b[1]) * (a[2] + b[2]);
    n[1] += (a[2] - b[2]) * (a[0] + b[0]);
    n[2] += (a[0] - b[0]) * (a[1] + b[1]);
  }
  return n;
};

/**
 * Un bloque con la tapa de relieve: `nx` × `nz` celdas de 20 mm, dos triángulos por celda arriba, cuatro lados planos (un polígono por lado con los puntos
 * del relieve) y el fondo de un cuadrilátero, de unos 400 mm de alto. Con `amplitudMm` 0 la tapa es plana (triángulos coplanares). Triángulos = 2·nx·nz + 2(nx+1) + 2(nz+1) + 2 (26 × 27 → 1 516, junto al tope de 1 536).
 */
export function mallaRelieve(nx = 26, nz = 27, amplitudMm = 30): MallaPieza {
  const celda = 20;
  const x0 = (-nx * celda) / 2;
  const z0 = (-nz * celda) / 2;
  const abajo = -200;
  const alto = (i: number, j: number) => 200 + Math.round(amplitudMm * Math.sin(i * 0.7) * Math.cos(j * 0.5));
  const vertices: { id: number; p: VerticeMm }[] = [];
  const arriba = (i: number, j: number) => i * (nz + 1) + j;
  for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) vertices.push({ id: arriba(i, j), p: [x0 + i * celda, alto(i, j), z0 + j * celda] });
  const b = vertices.length;
  const esquinas = [
    [x0, z0],
    [x0 + nx * celda, z0],
    [x0 + nx * celda, z0 + nz * celda],
    [x0, z0 + nz * celda],
  ];
  esquinas.forEach(([x, z], k) => vertices.push({ id: b + k, p: [x!, abajo, z!] }));
  const pos = new Map(vertices.map((v) => [v.id, v.p as Vec3]));
  let id = vertices.length;
  const caras: CaraMalla[] = [];
  const cara = (v: number[], afuera: Vec3) => {
    const n = normal(v.map((i) => pos.get(i)!));
    caras.push({ id: id++, v: n[0] * afuera[0] + n[1] * afuera[1] + n[2] * afuera[2] >= 0 ? v : [...v].reverse() });
  };
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < nz; j++) {
      cara([arriba(i, j), arriba(i + 1, j), arriba(i + 1, j + 1)], [0, 1, 0]);
      cara([arriba(i, j), arriba(i + 1, j + 1), arriba(i, j + 1)], [0, 1, 0]);
    }
  const lado = (bordes: number[], a: number, c: number, afuera: Vec3) => cara([...bordes, c, a], afuera);
  lado(
    Array.from({ length: nx + 1 }, (_, i) => arriba(i, 0)),
    b + 0,
    b + 1,
    [0, 0, -1],
  );
  lado(
    Array.from({ length: nx + 1 }, (_, i) => arriba(i, nz)),
    b + 3,
    b + 2,
    [0, 0, 1],
  );
  lado(
    Array.from({ length: nz + 1 }, (_, j) => arriba(0, j)),
    b + 0,
    b + 3,
    [-1, 0, 0],
  );
  lado(
    Array.from({ length: nz + 1 }, (_, j) => arriba(nx, j)),
    b + 1,
    b + 2,
    [1, 0, 0],
  );
  cara([b, b + 1, b + 2, b + 3], [0, -1, 0]);
  return { version: VERSION_MALLA, vertices, caras, siguienteId: id };
}

export const triangulos = triangulosDeMalla;

/** Mide `f` en ms (mediana de `veces`). */
export function medirMs(f: () => unknown, veces = 3): number {
  const t: number[] = [];
  for (let k = 0; k < veces; k++) {
    const a = performance.now();
    f();
    t.push(performance.now() - a);
  }
  return t.sort((a, b) => a - b)[Math.floor(veces / 2)]!;
}
