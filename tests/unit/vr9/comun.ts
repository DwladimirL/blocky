// Ayudas de las pruebas de BL-VR-9 (corte por plano y escalar la malla): mallas de prueba y comprobaciones.
import type { MallaPieza, ResultadoOperacion, VerticeMm } from '../../../src/contratos/malla';
import { mallaBienFormada, validarMalla, VERSION_MALLA } from '../../../src/contratos/malla';

/** La malla de un resultado que tiene que ser válido (`validarMalla` con el tope que se pida). */
export function valida(r: ResultadoOperacion, topeTriangulos?: number): MallaPieza {
  if (!r.ok) throw new Error(`no se aplicó: ${r.motivo}`);
  if (!mallaBienFormada(r.malla)) throw new Error('mal formada');
  const v = validarMalla(r.malla, topeTriangulos ? { topeTriangulos } : {});
  if (!v.ok) throw new Error(`malla inválida: ${v.problema} (${v.motivo})`);
  return r.malla;
}

/** Volumen en m³ de una malla válida. */
export const volumenM3 = (m: MallaPieza, topeTriangulos?: number): number => {
  const v = validarMalla(m, topeTriangulos ? { topeTriangulos } : {});
  if (!v.ok) throw new Error(v.motivo);
  return v.volumenMm3 / 1e9;
};

/**
 * Una esfera de `radioMm` en triángulos: `bandas` franjas de latitud y `gajos` de longitud. Con 33 × 48 da 3 072 triángulos (el tope de la malla): una pieza
 * curva, sin caras coplanares que el núcleo junte, para medir el corte en el peor caso.
 */
export function esfera(radioMm = 400, bandas = 33, gajos = 48): MallaPieza {
  const vertices: { id: number; p: VerticeMm }[] = [];
  const caras: { id: number; v: number[] }[] = [];
  let id = 0;
  const polo = (y: number) => (vertices.push({ id, p: [0, y, 0] }), id++);
  const arriba = polo(radioMm);
  const anillos: number[][] = [];
  for (let i = 1; i < bandas; i++) {
    const t = (Math.PI * i) / bandas;
    const fila: number[] = [];
    for (let j = 0; j < gajos; j++) {
      const f = (2 * Math.PI * j) / gajos;
      vertices.push({ id, p: [Math.round(radioMm * Math.sin(t) * Math.cos(f)), Math.round(radioMm * Math.cos(t)), Math.round(radioMm * Math.sin(t) * Math.sin(f))] });
      fila.push(id++);
    }
    anillos.push(fila);
  }
  const abajo = polo(-radioMm);
  const cara = (...v: number[]) => caras.push({ id: id++, v });
  const n = gajos;
  for (let j = 0; j < n; j++) cara(arriba, anillos[0]![(j + 1) % n]!, anillos[0]![j]!);
  for (let i = 0; i < anillos.length - 1; i++)
    for (let j = 0; j < n; j++) {
      const a = anillos[i]![j]!;
      const b = anillos[i]![(j + 1) % n]!;
      const c = anillos[i + 1]![j]!;
      const d = anillos[i + 1]![(j + 1) % n]!;
      cara(a, b, d);
      cara(a, d, c);
    }
  const u = anillos[anillos.length - 1]!;
  for (let j = 0; j < n; j++) cara(abajo, u[j]!, u[(j + 1) % n]!);
  return { version: VERSION_MALLA, vertices, caras, siguienteId: id };
}

/** Mediana de `veces` mediciones de `f`, en ms. */
export function medirMs(f: () => unknown, veces = 3): number {
  const t: number[] = [];
  for (let i = 0; i < veces; i++) {
    const a = performance.now();
    f();
    t.push(performance.now() - a);
  }
  return t.sort((x, y) => x - y)[Math.floor(t.length / 2)]!;
}
