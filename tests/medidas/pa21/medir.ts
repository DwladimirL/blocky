// Medida de `PA-21` en el navegador (BL-T11-MALLA): triángulos por pieza, tiempo de los convexos al soltar (y de validar la malla) y costo por cuadro de
// mover los vértices dentro de un radio (lo que hará un trazo de pincel, D-100). Deja el resultado en `window.__PA21`. La abre `correr.cjs`.
import RAPIER from '@dimforge/rapier3d-compat';
import type { Vec3 } from '../../../src/contratos/comunes';
import type { MallaPieza } from '../../../src/contratos/malla';
import { grillaEspacial, triangulosDeMalla, validarMalla, vecindadDeMalla } from '../../../src/contratos/malla';
import { triangularMalla } from '../../../src/catalogo/malla/nucleo/triangular';
import { calcularConvexos } from '../../../src/vehiculo/colliders-malla';
import { mallasDeMedida } from './mallas';

const mediana = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2]! : (s[s.length / 2 - 1]! + s[s.length / 2]!) / 2;
};
const p95 = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(xs.length * 0.95))]!;
const r2 = (x: number) => Math.round(x * 100) / 100;

function cronometrar(f: () => void, veces: number): number[] {
  const t: number[] = [];
  for (let i = 0; i < veces; i++) {
    const a = performance.now();
    f();
    t.push(performance.now() - a);
  }
  return t;
}

/**
 * Un trazo de pincel de `cuadros` cuadros sobre la cara de arriba: cada cuadro busca los vértices dentro del radio en la grilla (foto del inicio del trazo),
 * los empuja por la normal con caída suave en decimales (copia de trabajo) y reescribe el búfer de posiciones del dibujo de los triángulos que tocan.
 */
function trazo(m: MallaPieza, radioMm: number, cuadros: number) {
  const tGrilla = performance.now();
  const grilla = grillaEspacial(m);
  const vecindad = vecindadDeMalla(m);
  const preparar = performance.now() - tGrilla;
  const tri = triangularMalla(m);
  const indice = new Map(m.vertices.map((v, i) => [v.id, i]));
  const trabajo = new Map<number, Vec3>();
  const arriba = Math.max(...m.vertices.map((v) => v.p[1]));
  // Por vértice, las esquinas de triángulos que lo usan (para reescribir el búfer de dibujo).
  const esquinas: number[][] = m.vertices.map(() => []);
  for (let k = 0; k < tri.indices.length; k++) esquinas[tri.indices[k]!]!.push(k);
  const dibujo = new Float32Array(tri.indices.length * 3);
  const tiempos: number[] = [];
  let tocados = 0;
  for (let c = 0; c < cuadros; c++) {
    const a = performance.now();
    const ang = (c / cuadros) * Math.PI * 2;
    const centro: Vec3 = [Math.cos(ang) * 120, arriba, Math.sin(ang) * 120];
    const ids = grilla.buscar(centro, radioMm);
    tocados = Math.max(tocados, ids.length);
    for (const id of ids) {
      const v = m.vertices[indice.get(id)!]!;
      const cur = trabajo.get(id) ?? [v.p[0], v.p[1], v.p[2]];
      const d = Math.hypot(v.p[0] - centro[0], v.p[1] - centro[1], v.p[2] - centro[2]) / radioMm;
      const f = 1 - d;
      cur[1] -= 0.5 * f * f * (3 - 2 * f);
      trabajo.set(id, cur);
      for (const k of esquinas[indice.get(id)!]!) {
        dibujo[k * 3] = cur[0];
        dibujo[k * 3 + 1] = cur[1];
        dibujo[k * 3 + 2] = cur[2];
      }
    }
    tiempos.push(performance.now() - a);
  }
  return { prepararMs: r2(preparar), cuadroMedianaMs: r2(mediana(tiempos) * 1000) / 1000, cuadroP95Ms: r2(p95(tiempos) * 1000) / 1000, verticesTocadosMax: tocados, vecinos: vecindad.vecinosDeVertice.size };
}

async function medir() {
  await RAPIER.init();
  const mallas = mallasDeMedida();
  const filas: Record<string, unknown>[] = [];
  for (const [nombre, m] of Object.entries(mallas)) {
    const fila: Record<string, unknown> = { nombre, triangulos: triangulosDeMalla(m), vertices: m.vertices.length };
    fila.validarMs = r2(mediana(cronometrar(() => validarMalla(m), 3)));
    for (const resolucion of [32, 64]) {
      calcularConvexos(m, 12, { resolucion }); // calentar
      let n = 0;
      let aprox = false;
      const t = cronometrar(() => {
        const r = calcularConvexos(m, 1000, { resolucion });
        n = r.convexos.length;
        aprox = r.aproximado;
      }, 3);
      fila[`convexos${resolucion}Ms`] = r2(mediana(t));
      fila[`convexos${resolucion}`] = aprox ? `${n} (casco)` : n;
    }
    if (fila.triangulos as number >= 100) {
      fila.pincel100mm = trazo(m, 100, 300);
      fila.pincel200mm = trazo(m, 200, 300);
    }
    filas.push(fila);
  }
  return { agente: navigator.userAgent, nucleos: navigator.hardwareConcurrency, filas };
}

const w = window as unknown as { __PA21?: unknown; __PA21_ERROR?: string };
medir().then(
  (r) => (w.__PA21 = r),
  (e: unknown) => (w.__PA21_ERROR = String(e instanceof Error ? e.stack : e)),
);
