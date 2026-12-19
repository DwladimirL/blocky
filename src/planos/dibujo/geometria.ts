// Nodo `guardado-planos` · plano de ingeniería (BL-MJ-15): la forma de cada pieza para el dibujo, en el marco del vehículo y en m.
// Triángulos con el frente hacia afuera y vértices soldados por pieza (para hallar aristas), y la caja exacta de la pieza (el cilindro y la esfera
// por su fórmula, no por sus facetas: así las cotas salen a la décima de mm). Puro: se prueba en Node.
import { Vector3 } from 'three';
import type { DefinicionPieza } from '../../contratos/catalogo';
import type { Uid } from '../../contratos/comunes';
import type { GrafoVehiculo, PiezaColocada } from '../../contratos/vehiculo';
import { triangularMalla } from '../../catalogo/malla/nucleo/triangular';
import type { BuscarDef } from '../../vehiculo/geometria';
import { colliderEscalado, cuaternionDe, esculpidaDe } from '../../vehiculo/geometria';

/** Lados del cilindro dibujado: 48 (7,5° entre caras, menos que el pliegue de 30°: el costado no saca rayas, solo la silueta). */
export const LADOS_CILINDRO_DIBUJO = 48;
/** Franjas de la esfera dibujada (meridianos el doble). */
export const FRANJAS_ESFERA_DIBUJO = 12;

/** Una pieza lista para proyectar: vértices soldados (m, marco del vehículo) y triángulos por índice, frente hacia afuera. */
export interface FormaDibujo {
  uid: Uid;
  categoria: DefinicionPieza['categoria'];
  /** x, y, z por vértice. */
  vertices: Float64Array;
  /** Tres índices por triángulo. */
  triangulos: Uint32Array;
  /** Caja exacta en el marco del vehículo, m. */
  min: Vector3;
  max: Vector3;
  /** Solo las ruedas: el centro (m, marco del vehículo). */
  centro: Vector3;
  /** true si es una forma que se dibuja con su caja (una pieza ahusada). */
  aproximada: boolean;
}

type V3 = [number, number, number];

function trisCaja(m: V3): V3[][] {
  const [x, y, z] = [m[0] / 2, m[1] / 2, m[2] / 2];
  const v = (sx: number, sy: number, sz: number): V3 => [sx * x, sy * y, sz * z];
  const caras: V3[][] = [
    [v(1, -1, -1), v(1, 1, -1), v(1, 1, 1), v(1, -1, 1)],
    [v(-1, -1, 1), v(-1, 1, 1), v(-1, 1, -1), v(-1, -1, -1)],
    [v(-1, 1, -1), v(-1, 1, 1), v(1, 1, 1), v(1, 1, -1)],
    [v(-1, -1, 1), v(-1, -1, -1), v(1, -1, -1), v(1, -1, 1)],
    [v(-1, -1, 1), v(1, -1, 1), v(1, 1, 1), v(-1, 1, 1)],
    [v(1, -1, -1), v(-1, -1, -1), v(-1, 1, -1), v(1, 1, -1)],
  ];
  return caras.flatMap((q) => [
    [q[0]!, q[1]!, q[2]!],
    [q[0]!, q[2]!, q[3]!],
  ]);
}

/** Cilindro de radio exacto (los vértices sobre el círculo), a lo largo de `eje`, centrado en el origen. */
function trisCilindro(radio: number, alto: number, eje: 'x' | 'y' | 'z', lados = LADOS_CILINDRO_DIBUJO): V3[][] {
  // (u, v, w): w a lo largo del eje; u × v = w para que las caras queden hacia afuera.
  const a = (u: number, v: number, w: number): V3 => (eje === 'x' ? [w, u, v] : eje === 'y' ? [v, w, u] : [u, v, w]);
  const h = alto / 2;
  const out: V3[][] = [];
  for (let i = 0; i < lados; i++) {
    const t0 = (2 * Math.PI * i) / lados;
    const t1 = (2 * Math.PI * (i + 1)) / lados;
    const [u0, v0, u1, v1] = [radio * Math.cos(t0), radio * Math.sin(t0), radio * Math.cos(t1), radio * Math.sin(t1)];
    out.push([a(u0, v0, -h), a(u1, v1, -h), a(u1, v1, h)], [a(u0, v0, -h), a(u1, v1, h), a(u0, v0, h)]);
    out.push([a(0, 0, h), a(u0, v0, h), a(u1, v1, h)], [a(0, 0, -h), a(u1, v1, -h), a(u0, v0, -h)]);
  }
  return out;
}

function trisEsfera(radio: number, franjas = FRANJAS_ESFERA_DIBUJO): V3[][] {
  const meridianos = franjas * 2;
  const p = (i: number, j: number): V3 => {
    const th = (Math.PI * i) / franjas;
    const ph = (2 * Math.PI * j) / meridianos;
    return [radio * Math.sin(th) * Math.cos(ph), radio * Math.cos(th), -radio * Math.sin(th) * Math.sin(ph)];
  };
  const out: V3[][] = [];
  for (let i = 0; i < franjas; i++)
    for (let j = 0; j < meridianos; j++) {
      const [a, b, c, d] = [p(i, j), p(i + 1, j), p(i + 1, j + 1), p(i, j + 1)];
      if (i > 0) out.push([a, b, d]);
      if (i < franjas - 1) out.push([b, c, d]);
    }
  return out;
}

/** Suelda los vértices iguales (a 0,01 mm) y deja los triángulos por índice. Quita los triángulos sin área. */
function soldar(tris: readonly V3[][]): { vertices: Float64Array; triangulos: Uint32Array } {
  const id = new Map<string, number>();
  const vs: number[] = [];
  const ts: number[] = [];
  const indice = (p: V3): number => {
    const k = `${Math.round(p[0] * 1e5)},${Math.round(p[1] * 1e5)},${Math.round(p[2] * 1e5)}`;
    let i = id.get(k);
    if (i === undefined) {
      i = vs.length / 3;
      id.set(k, i);
      vs.push(p[0], p[1], p[2]);
    }
    return i;
  };
  for (const t of tris) {
    const [a, b, c] = [indice(t[0]!), indice(t[1]!), indice(t[2]!)];
    if (a === b || b === c || a === c) continue;
    ts.push(a, b, c);
  }
  return { vertices: Float64Array.from(vs), triangulos: Uint32Array.from(ts) };
}

/** La forma de una pieza para el dibujo, o null si su tipo no está en el catálogo. Pura. */
export function formaDePieza(d: DefinicionPieza, p: PiezaColocada): FormaDibujo {
  const q = cuaternionDe(p.rotacion);
  const o = new Vector3(...p.posicion);
  const c = colliderEscalado(d, p);
  let locales: V3[][];
  let aproximada = false;
  // Caja exacta: para cilindro y esfera por fórmula; para lo demás, de los vértices.
  let extension: Vector3 | null = null;
  if (p.malla && p.malla.vertices.length > 0) {
    const t = triangularMalla(p.malla, { enMetros: true });
    const sx = p.espejada ? -1 : 1;
    locales = [];
    for (let k = 0; k + 2 < t.indices.length; k += 3) {
      const v = (i: number): V3 => [sx * t.posiciones[i * 3]!, t.posiciones[i * 3 + 1]!, t.posiciones[i * 3 + 2]!];
      const [a, b, cc] = [v(t.indices[k]!), v(t.indices[k + 1]!), v(t.indices[k + 2]!)];
      // Reflejar da la vuelta a las caras: se cambia el orden para que sigan hacia afuera.
      locales.push(sx < 0 ? [a, cc, b] : [a, b, cc]);
    }
  } else {
    const esculpida = esculpidaDe(d, p);
    if (esculpida) locales = esculpida.triangulos.map((t) => [t[0], t[1], t[2]] as V3[]);
    else if (c.tipo === 'cilindro') {
      locales = trisCilindro(c.radio, c.alto, c.eje);
      const ax = new Vector3(c.eje === 'x' ? 1 : 0, c.eje === 'y' ? 1 : 0, c.eje === 'z' ? 1 : 0).applyQuaternion(q);
      const e = (a: number) => (c.alto / 2) * Math.abs(a) + c.radio * Math.sqrt(Math.max(0, 1 - a * a));
      extension = new Vector3(e(ax.x), e(ax.y), e(ax.z));
    } else if (c.tipo === 'caja') {
      locales = trisCaja(c.medidas);
      aproximada = !!p.parametros?.ahusado;
    } else {
      locales = trisEsfera(c.radio);
      extension = new Vector3(c.radio, c.radio, c.radio);
    }
  }
  const mundo = locales.map((t) => t.map((v) => new Vector3(...v).applyQuaternion(q).add(o).toArray() as V3));
  const { vertices, triangulos } = soldar(mundo);
  const min = new Vector3(Infinity, Infinity, Infinity);
  const max = new Vector3(-Infinity, -Infinity, -Infinity);
  if (extension) {
    min.copy(o).sub(extension);
    max.copy(o).add(extension);
  } else
    for (let i = 0; i < vertices.length; i += 3) {
      min.set(Math.min(min.x, vertices[i]!), Math.min(min.y, vertices[i + 1]!), Math.min(min.z, vertices[i + 2]!));
      max.set(Math.max(max.x, vertices[i]!), Math.max(max.y, vertices[i + 1]!), Math.max(max.z, vertices[i + 2]!));
    }
  return { uid: p.uid, categoria: d.categoria, vertices, triangulos, min, max, centro: o.clone(), aproximada };
}

/** Las formas de todas las piezas del grafo (las que no están en el catálogo se saltan). Pura. */
export function formasDelVehiculo(grafo: GrafoVehiculo, def: BuscarDef): FormaDibujo[] {
  const out: FormaDibujo[] = [];
  for (const p of grafo.piezas) {
    const d = def(p.tipo);
    if (d) out.push(formaDePieza(d, p));
  }
  return out;
}

export function esRueda(f: Pick<FormaDibujo, 'categoria'>): boolean {
  return f.categoria === 'rueda' || f.categoria === 'rueda-tren';
}
