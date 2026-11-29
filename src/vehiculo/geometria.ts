// Geometría del grafo (nodo `modelo-vehiculo`): poses, puntos de unión en el marco del vehículo,
// cajas envolventes, volumen y masa. Puro: sin WebGL, se prueba en Node.
import { Box3, Euler, MathUtils, Matrix4, Quaternion, Vector3 } from 'three';
import type { DefinicionPieza, FormaCollider, TipoUnion } from '../contratos/catalogo';
import type { Vec3 } from '../contratos/comunes';
import type { GrafoVehiculo, PiezaColocada } from '../contratos/vehiculo';

export const GRAVEDAD_REF = 9.81;

export function cuaternionDe(rotGrados: Vec3): Quaternion {
  return new Quaternion().setFromEuler(
    new Euler(MathUtils.degToRad(rotGrados[0]), MathUtils.degToRad(rotGrados[1]), MathUtils.degToRad(rotGrados[2]), 'XYZ'),
  );
}

/** Pasa un cuaternión a grados XYZ redondeados a pasos de 15° (angle snapping, D-21). */
export function gradosDe(q: Quaternion, paso = 15): Vec3 {
  const e = new Euler().setFromQuaternion(q, 'XYZ');
  const r = (v: number) => {
    const g = Math.round(MathUtils.radToDeg(v) / paso) * paso;
    return Object.is(g, -0) ? 0 : g;
  };
  return [r(e.x), r(e.y), r(e.z)];
}

export function escalaDe(p: PiezaColocada): Vec3 {
  return p.parametros?.escala ?? [1, 1, 1];
}

export function matrizPieza(p: PiezaColocada): Matrix4 {
  return new Matrix4().compose(new Vector3(...p.posicion), cuaternionDe(p.rotacion), new Vector3(1, 1, 1));
}

/** El collider con la escala de los parámetros aplicada. */
export function colliderEscalado(def: DefinicionPieza, p: PiezaColocada): FormaCollider {
  const [sx, sy, sz] = escalaDe(p);
  const c = def.collider;
  if (c.tipo === 'caja') return { tipo: 'caja', medidas: [c.medidas[0] * sx, c.medidas[1] * sy, c.medidas[2] * sz] };
  if (c.tipo === 'esfera') return { tipo: 'esfera', radio: c.radio * Math.max(sx, sy, sz) };
  return { ...c };
}

/** Medidas de la caja que envuelve al collider en el marco local de la pieza. */
export function medidasLocales(c: FormaCollider): Vec3 {
  if (c.tipo === 'caja') return c.medidas;
  if (c.tipo === 'esfera') return [c.radio * 2, c.radio * 2, c.radio * 2];
  const d = c.radio * 2;
  if (c.eje === 'x') return [c.alto, d, d];
  if (c.eje === 'y') return [d, c.alto, d];
  return [d, d, c.alto];
}

export function volumenM3(def: DefinicionPieza, p: PiezaColocada): number {
  const c = colliderEscalado(def, p);
  const ahusado = p.parametros?.ahusado ?? 0;
  if (c.tipo === 'caja') {
    const [x, y, z] = c.medidas;
    // Ahusado: la cara de arriba se reduce a (1 − ahusado); volumen de tronco de pirámide.
    const a1 = x * z;
    const a2 = a1 * (1 - ahusado) ** 2;
    return (y / 3) * (a1 + a2 + Math.sqrt(a1 * a2));
  }
  if (c.tipo === 'esfera') return (4 / 3) * Math.PI * c.radio ** 3;
  return Math.PI * c.radio ** 2 * c.alto;
}

/** Masa en kg: fija, o volumen × densidad (D-19). */
export function masaKg(def: DefinicionPieza, p: PiezaColocada): number {
  if (def.masa.modo === 'fija') return def.masa.kg;
  const densidad = p.parametros?.densidadKgM3 ?? def.masa.densidadKgM3;
  return volumenM3(def, p) * densidad;
}

export interface PuntoEnVehiculo {
  pieza: string;
  id: string;
  posicion: Vector3;
  normal: Vector3;
  tipos: TipoUnion[];
}

/** Puntos de unión de una pieza colocada, en el marco del vehículo. */
export function puntosEnVehiculo(def: DefinicionPieza, p: PiezaColocada): PuntoEnVehiculo[] {
  const q = cuaternionDe(p.rotacion);
  const s = escalaDe(p);
  const origen = new Vector3(...p.posicion);
  return def.puntosUnion.map((pu) => ({
    pieza: p.uid,
    id: pu.id,
    posicion: new Vector3(pu.posicion[0] * s[0], pu.posicion[1] * s[1], pu.posicion[2] * s[2]).applyQuaternion(q).add(origen),
    normal: new Vector3(...pu.normal).applyQuaternion(q).normalize(),
    tipos: pu.tipos,
  }));
}

/** Caja envolvente alineada a los ejes del vehículo. */
export function cajaPieza(def: DefinicionPieza, p: PiezaColocada): Box3 {
  const m = medidasLocales(colliderEscalado(def, p));
  const local = new Box3(new Vector3(-m[0] / 2, -m[1] / 2, -m[2] / 2), new Vector3(m[0] / 2, m[1] / 2, m[2] / 2));
  return local.applyMatrix4(matrizPieza(p));
}

export type BuscarDef = (tipo: string) => DefinicionPieza | undefined;

export function cajaVehiculo(grafo: GrafoVehiculo, def: BuscarDef): Box3 {
  const caja = new Box3();
  for (const p of grafo.piezas) {
    const d = def(p.tipo);
    if (d) caja.union(cajaPieza(d, p));
  }
  return caja;
}

/** true si dos cajas se meten una en la otra más que `margen` m en los tres ejes (tocarse por una cara no cuenta). */
export function seSolapan(a: Box3, b: Box3, margen = 0.01): boolean {
  return (
    a.min.x < b.max.x - margen &&
    a.max.x > b.min.x + margen &&
    a.min.y < b.max.y - margen &&
    a.max.y > b.min.y + margen &&
    a.min.z < b.max.z - margen &&
    a.max.z > b.min.z + margen
  );
}

export function v3(v: Vector3): Vec3 {
  return [v.x, v.y, v.z];
}
