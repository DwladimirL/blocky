// Nodo `editor-construccion` (BL-MOD parte 8): boceto y extrusión (sketch + extrude). Se dibuja un polígono sobre el plano de una vista exacta
// y se extruye hacia la cámara con un alto. Puro: calcula el grafo nuevo; no toca el modelo.
// La pieza que sale se arma con bloques esculpidos, sin cambio de contrato: el polígono se triangula (ear clipping), los triángulos vecinos se
// juntan en cuadriláteros convexos y cada cuadrilátero es un prisma (un bloque con sus 8 esquinas movidas). Todos quedan unidos fijos y soldados:
// son una sola pieza que se esculpe en conjunto (parte 2) y se mueve con «Mover» (parte 5).
import { Vector3 } from 'three';
import { construirEsculpido } from '../catalogo/parametricas/esculpido';
import { orejas, type P2, type Tri } from '../catalogo/parametricas/triangular';
import type { Uid, Vec3 } from '../contratos/comunes';
import type { GrafoVehiculo, PiezaColocada } from '../contratos/vehiculo';
import type { BuscarDef } from '../vehiculo/geometria';
import { cajaOrientada, cuaternionDe } from '../vehiculo/geometria';
import { nuevoUid } from '../vehiculo/modelo';
import { chocaConAlguna } from './candidata';
import { unionesPorContacto } from './grupo';

/** Pasos del imán al dibujar, en m. */
export const PASOS_BOCETO_M = [0.01, 0.05, 0.1, 0.25] as const;
/** Alto de la extrusión: mínimo, máximo y de cuánto en cuánto, en m. */
export const ALTO_EXTRUIR_M = { min: 0.01, max: 2, porDefecto: 0.1 } as const;
/** Puntos del boceto: más no caben en una pieza razonable (cada cuadrilátero es un bloque). */
export const MAX_PUNTOS_BOCETO = 24;

export interface ResultadoExtruir {
  ok: boolean;
  grafo: GrafoVehiculo;
  motivo?: string;
  avisos: string[];
  /** Los bloques que forman la pieza nueva. */
  piezas: Uid[];
}

const redondear = (x: number) => Math.round(x * 10000) / 10000 || 0;
const area2 = (a: P2, b: P2, c: P2) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

/** El giro del bloque (grados XYZ) que lleva su Y local a la normal del boceto (un eje del vehículo, hacia la cámara). */
export function giroParaNormal(n: Vec3): Vec3 {
  const [x, y, z] = n.map((v) => Math.round(v)) as Vec3;
  if (y === 1) return [0, 0, 0];
  if (y === -1) return [180, 0, 0];
  if (z === 1) return [90, 0, 0];
  if (z === -1) return [-90, 0, 0];
  if (x === 1) return [0, 0, -90];
  return [0, 0, 90];
}

/** La normal de la vista (el eje del vehículo más cercano a la dirección hacia la cámara). */
export function ejeDeVista(direccion: Vec3): Vec3 {
  const i = [0, 1, 2].reduce((m, k) => (Math.abs(direccion[k]!) > Math.abs(direccion[m]!) ? k : m), 0);
  const r: Vec3 = [0, 0, 0];
  r[i] = Math.sign(direccion[i]!) || 1;
  return r;
}

/** ¿Se cruzan los segmentos ab y cd (sin contar los extremos que comparten)? */
function cruzan(a: P2, b: P2, c: P2, d: P2): boolean {
  const d1 = area2(a, b, c);
  const d2 = area2(a, b, d);
  const d3 = area2(c, d, a);
  const d4 = area2(c, d, b);
  return ((d1 > 1e-12 && d2 < -1e-12) || (d1 < -1e-12 && d2 > 1e-12)) && ((d3 > 1e-12 && d4 < -1e-12) || (d3 < -1e-12 && d4 > 1e-12));
}

/** Qué le falta a un boceto para extruirse, o null si sirve. Los puntos van en 2D sobre el plano. */
export function problemaDeBoceto(pts: readonly P2[]): string | null {
  if (pts.length < 3) return 'el boceto necesita al menos 3 puntos';
  if (pts.length > MAX_PUNTOS_BOCETO) return `el boceto tiene más de ${MAX_PUNTOS_BOCETO} puntos`;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!;
    const b = pts[(i + 1) % pts.length]!;
    if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.005) return 'dos puntos seguidos están en el mismo lugar';
  }
  for (let i = 0; i < pts.length; i++) {
    for (let j = i + 2; j < pts.length; j++) {
      if (i === 0 && j === pts.length - 1) continue;
      if (cruzan(pts[i]!, pts[(i + 1) % pts.length]!, pts[j]!, pts[(j + 1) % pts.length]!)) return 'el contorno se cruza consigo mismo';
    }
  }
  let a = 0;
  for (let i = 0; i < pts.length; i++) a += area2([0, 0], pts[i]!, pts[(i + 1) % pts.length]!);
  if (Math.abs(a) / 2 < 1e-4) return 'el boceto no encierra área (los puntos están en línea)';
  return null;
}

/** ¿Es convexo el cuadrilátero (en sentido antihorario)? Admite un ángulo llano. */
const convexo = (q: P2[]) => q.every((_, i) => area2(q[i]!, q[(i + 1) % 4]!, q[(i + 2) % 4]!) >= -1e-12);

/**
 * El polígono en cuadriláteros convexos: triángulos por recorte de orejas; dos triángulos que comparten una arista y forman un cuadrilátero
 * convexo se juntan; un triángulo que queda solo se vuelve cuadrilátero con el medio de su arista más larga. Cada cuadrilátero va en sentido antihorario.
 */
export function cuadrilateros(pts: readonly P2[]): P2[][] | null {
  let a = 0;
  for (let i = 0; i < pts.length; i++) a += area2([0, 0], pts[i]!, pts[(i + 1) % pts.length]!);
  const orden = pts.map((_, i) => i);
  if (a < 0) orden.reverse();
  const tris = orejas(pts, orden);
  if (!tris) return null;
  const usado = new Set<number>();
  const quads: P2[][] = [];
  const arista = (t: Tri, k: number): [number, number] => [t[k]!, t[(k + 1) % 3]!];
  for (let i = 0; i < tris.length; i++) {
    if (usado.has(i)) continue;
    const t = tris[i]!;
    let hecho = false;
    for (let j = i + 1; j < tris.length && !hecho; j++) {
      if (usado.has(j)) continue;
      const s = tris[j]!;
      for (let k = 0; k < 3 && !hecho; k++) {
        const [p, q] = arista(t, k);
        for (let m = 0; m < 3; m++) {
          const [r, w] = arista(s, m);
          if (r !== q || w !== p) continue;
          // t = p, q, x · s = q, p, y → cuadrilátero p, y, q, x (antihorario).
          const x = t[(k + 2) % 3]!;
          const y = s[(m + 2) % 3]!;
          const quad = [pts[p]!, pts[y]!, pts[q]!, pts[x]!];
          if (!convexo(quad)) continue;
          quads.push(quad);
          usado.add(i).add(j);
          hecho = true;
          break;
        }
      }
    }
    if (!hecho) {
      usado.add(i);
      const v = t.map((k) => pts[k]!) as [P2, P2, P2];
      const largos = [0, 1, 2].map((k) => Math.hypot(v[(k + 1) % 3]![0] - v[k]![0], v[(k + 1) % 3]![1] - v[k]![1]));
      const k = largos.indexOf(Math.max(...largos));
      const a0 = v[k]!;
      const b0 = v[(k + 1) % 3]!;
      const medio: P2 = [(a0[0] + b0[0]) / 2, (a0[1] + b0[1]) / 2];
      quads.push([a0, medio, b0, v[(k + 2) % 3]!]);
    }
  }
  return quads;
}

/**
 * Extruye el boceto: `puntos` en el marco del vehículo (sobre el plano de la vista), `normal` el eje del vehículo hacia la cámara y `altoM` cuánto
 * sale. La pieza se apoya sobre lo más saliente del vehículo que queda debajo del boceto (o, sin nada debajo, en el plano del boceto; mirando
 * desde arriba, en el suelo) y crece hacia la cámara. Queda unida fija a lo que toca.
 */
export function extruirBoceto(grafo: GrafoVehiculo, def: BuscarDef, puntos: readonly Vec3[], normal: Vec3, altoM: number): ResultadoExtruir {
  const nada = (motivo: string): ResultadoExtruir => ({ ok: false, grafo, motivo, avisos: [], piezas: [] });
  const d = def('bloque');
  if (!d || d.masa.modo !== 'parametrica') return nada('no hay bloque en el catálogo');
  if (!(altoM >= ALTO_EXTRUIR_M.min - 1e-9 && altoM <= ALTO_EXTRUIR_M.max + 1e-9)) return nada(`el alto va de ${ALTO_EXTRUIR_M.min} a ${ALTO_EXTRUIR_M.max} m`);
  const n = ejeDeVista(normal);
  const giro = giroParaNormal(n);
  const q = cuaternionDe(giro);
  const qi = q.clone().invert();
  // En el marco del bloque: el plano del boceto es XZ y la extrusión va por +Y.
  const loc = puntos.map((p) => new Vector3(...p).applyQuaternion(qi));
  const pts: P2[] = loc.map((v) => [v.x, v.z]);
  const prob = problemaDeBoceto(pts);
  if (prob) return nada(prob);
  const quads = cuadrilateros(pts);
  if (!quads) return nada('no pude partir el contorno en prismas');
  // Dónde se apoya: lo más alto (en Y del bloque) de las piezas cuya sombra cae sobre el boceto.
  const xs = pts.map((p) => p[0]);
  const zs = pts.map((p) => p[1]);
  const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
  let base = -Infinity;
  for (const p of grafo.piezas) {
    const dp = def(p.tipo);
    if (!dp) continue;
    const c = cajaOrientada(dp, p);
    const esquinas: Vector3[] = [];
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) esquinas.push(c.centro.clone().addScaledVector(c.ejes[0], sx * c.mitad[0]).addScaledVector(c.ejes[1], sy * c.mitad[1]).addScaledVector(c.ejes[2], sz * c.mitad[2]).applyQuaternion(qi));
    const ex = esquinas.map((e) => e.x);
    const ez = esquinas.map((e) => e.z);
    if (Math.max(...ex) <= x0 + 1e-6 || Math.min(...ex) >= x1 - 1e-6 || Math.max(...ez) <= z0 + 1e-6 || Math.min(...ez) >= z1 - 1e-6) continue;
    base = Math.max(base, ...esquinas.map((e) => e.y));
  }
  if (base === -Infinity) base = n[1] === 1 ? 0 : loc.reduce((s, v) => s + v.y, 0) / loc.length;
  const h = altoM / 2;
  const g = structuredClone(grafo);
  const nuevas: Uid[] = [];
  const soldadura = quads.length > 1 ? nuevoUid(g, 's') : undefined;
  for (const quad of quads) {
    const cx = quad.reduce((s, p) => s + p[0], 0) / 4;
    const cz = quad.reduce((s, p) => s + p[1], 0) / 4;
    // Las esquinas del bloque: índice (arriba ? 4 : 0) + (+x ? 2 : 0) + (+z ? 1 : 0). Recorridas −−, −+, ++, +− van en sentido horario en (x, z);
    // el cuadrilátero va antihorario: se recorre al revés, empezando por la esquina más cerca de (−x, −z).
    const horario = [...quad].reverse();
    const inicio = horario.reduce((m, p, i) => (p[0] + p[1] < horario[m]![0] + horario[m]![1] ? i : m), 0);
    const ordenado = horario.map((_, i) => horario[(inicio + i) % 4]!);
    const indice = [0, 1, 3, 2];
    const posiciones: Vec3[] = new Array(8);
    ordenado.forEach((p, i) => {
      posiciones[indice[i]!] = [redondear(p[0] - cx), -h, redondear(p[1] - cz)];
      posiciones[indice[i]! + 4] = [redondear(p[0] - cx), h, redondear(p[1] - cz)];
    });
    const esculpido = { puntos: posiciones.map((posicion, i) => ({ id: `v${i}`, posicion })), huecos: [] };
    const forma = construirEsculpido(d, esculpido);
    if (!forma.valido) return nada(`un tramo del boceto no forma un prisma válido (${forma.motivo ?? 'forma inválida'})`);
    const centro = new Vector3(cx, base + h, cz).applyQuaternion(q);
    const uid = nuevoUid(g, 'b');
    const pieza: PiezaColocada = {
      uid,
      tipo: 'bloque',
      posicion: [redondear(centro.x), redondear(centro.y), redondear(centro.z)],
      rotacion: giro,
      enGrilla: false,
      parametros: { escala: [1, 1, 1], ahusado: 0, densidadKgM3: d.masa.densidadKgM3 },
      esculpido,
      ...(soldadura ? { soldadura } : {}),
    };
    if (chocaConAlguna(g, def, pieza, new Set(nuevas))) return nada('la pieza quedaría dentro de otra');
    g.piezas.push(pieza);
    nuevas.push(uid);
  }
  // Unidas fijas entre sí y con lo que tocan del vehículo.
  for (const uid of nuevas) g.uniones.push(...unionesPorContacto(g, def, new Set([uid])));
  const avisos: string[] = [];
  const tocaAfuera = g.uniones.some((u) => nuevas.includes(u.a.pieza) !== nuevas.includes(u.b.pieza));
  if (grafo.piezas.length && !tocaAfuera) avisos.push('La pieza nueva quedó suelta: no se apoya en ninguna cara del vehículo. Muévela con «Mover» hasta que toque.');
  return { ok: true, grafo: g, avisos, piezas: nuevas };
}

