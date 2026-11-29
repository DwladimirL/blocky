// Contrato `piezas-parametricas` (D-19, D-21): una pieza de estructura sale de una forma base (caja) con parámetros.
// Para cada pieza con parámetros da: malla, collider convexo, volumen (m³), masa (kg = volumen × densidad)
// y puntos de unión recalculados. Puro: se prueba en Node, sin WebGL.
import { BoxGeometry, type BufferGeometry } from 'three';
import type { DefinicionPieza, PuntoUnion } from '../../contratos/catalogo';
import type { Vec3 } from '../../contratos/comunes';
import type { ParametrosForma } from '../../contratos/vehiculo';

/** Paso de giro del editor, en grados (D-21, angle snapping). */
export const PASO_GIRO_GRADOS = 15;

export interface RangosForma {
  escala: [number, number];
  densidadKgM3: [number, number];
  ahusado: [number, number];
}

/** Un collider convexo: los vértices de su casco, en el marco local de la pieza (m). */
export interface ColliderConvexo {
  vertices: Vec3[];
}

export type ClaveParametro = 'escalaX' | 'escalaY' | 'escalaZ' | 'ahusado' | 'densidadKgM3';

/** Lo que se quiere cambiar; lo que no se nombra se queda como está. */
export interface CambioForma {
  escala?: Vec3;
  ahusado?: number;
  densidadKgM3?: number;
}

export interface Recorte {
  clave: ClaveParametro;
  pedido: number;
  aplicado: number;
  limite: 'minimo' | 'maximo';
  /** Una línea para el aviso en pantalla, con unidad. */
  texto: string;
}

export interface ResultadoRecorte {
  parametros: ParametrosForma;
  recortes: Recorte[];
}

/** Nombre, unidad y «qué la mueve» de cada parámetro, para la pantalla (toda cifra lleva unidad). */
export const TEXTOS_PARAMETROS: Record<ClaveParametro, { nombre: string; unidad: string; queLaMueve: string }> = {
  escalaX: { nombre: 'Ancho (escala X)', unidad: '×', queLaMueve: 'Sube el ancho, el volumen y la masa; mueve el centro de masa y el área frontal.' },
  escalaY: { nombre: 'Alto (escala Y)', unidad: '×', queLaMueve: 'Sube la altura, el volumen y la masa; un vehículo más alto vuelca más fácil.' },
  escalaZ: { nombre: 'Largo (escala Z)', unidad: '×', queLaMueve: 'Sube el largo, el volumen y la masa; mueve el centro de masa hacia adelante o atrás.' },
  ahusado: { nombre: 'Ahusado', unidad: '%', queLaMueve: 'Sube: la cara de arriba se achica, baja el volumen y la masa, y el peso queda más abajo.' },
  densidadKgM3: { nombre: 'Densidad', unidad: 'kg/m³', queLaMueve: 'Sube la masa sin cambiar el tamaño: material más pesado; baja con material ligero.' },
};

/** true si la definición es una pieza de estructura con forma paramétrica (la única que acepta `parametros`). */
export function esParametrica(def: DefinicionPieza | undefined): def is DefinicionPieza & { masa: Extract<DefinicionPieza['masa'], { modo: 'parametrica' }> } {
  return !!def && def.categoria === 'estructura' && def.masa.modo === 'parametrica';
}

export function rangosDe(def: DefinicionPieza | undefined): RangosForma | null {
  return esParametrica(def) ? def.masa.rangos : null;
}

export function parametrosPorDefecto(def: DefinicionPieza): ParametrosForma {
  return { escala: [1, 1, 1], ahusado: 0, densidadKgM3: def.masa.modo === 'parametrica' ? def.masa.densidadKgM3 : 0 };
}

const limitar = (v: number, [min, max]: [number, number]) => Math.min(max, Math.max(min, v));
const redondear = (v: number) => Math.round(v * 1e6) / 1e6;

/**
 * Los parámetros con los que se dibuja, se pesa y se simula una pieza: los que trae, completados con los de la
 * definición y recortados al rango. Un archivo con un valor fuera de rango nunca produce una forma degenerada.
 */
export function parametrosEfectivos(def: DefinicionPieza, parametros?: ParametrosForma): ParametrosForma {
  const base = parametrosPorDefecto(def);
  const rangos = rangosDe(def);
  if (!parametros || !rangos) return base;
  const fin = (v: number, porDefecto: number) => (Number.isFinite(v) ? v : porDefecto);
  return {
    escala: parametros.escala.map((s, i) => limitar(fin(s, 1), rangos.escala)) as Vec3,
    ahusado: limitar(fin(parametros.ahusado, 0), rangos.ahusado),
    densidadKgM3: limitar(fin(parametros.densidadKgM3, base.densidadKgM3), rangos.densidadKgM3),
  };
}

const NOMBRES_ESCALA: ClaveParametro[] = ['escalaX', 'escalaY', 'escalaZ'];

function textoRecorte(clave: ClaveParametro, aplicado: number, limite: 'minimo' | 'maximo'): string {
  const t = TEXTOS_PARAMETROS[clave];
  const valor = clave === 'ahusado' ? `${Math.round(aplicado * 100)} %` : clave === 'densidadKgM3' ? `${aplicado.toLocaleString('es-ES')} kg/m³` : `${aplicado.toLocaleString('es-ES')} ×`;
  return `${t.nombre} recortado a ${valor} (${limite === 'minimo' ? 'mínimo' : 'máximo'} de esta pieza).`;
}

/**
 * Aplica un cambio sobre unos parámetros y recorta cada valor al rango de la definición (un valor fuera de rango
 * se recorta al límite y se avisa). Un valor que no es número se ignora con aviso del límite más cercano al actual.
 */
export function recortarParametros(def: DefinicionPieza, cambio: CambioForma, base?: ParametrosForma): ResultadoRecorte {
  const rangos = rangosDe(def);
  const actual = parametrosEfectivos(def, base);
  if (!rangos) return { parametros: actual, recortes: [] };
  const recortes: Recorte[] = [];
  const aplicar = (clave: ClaveParametro, pedido: number, rango: [number, number], previo: number): number => {
    if (!Number.isFinite(pedido)) return previo;
    const v = limitar(pedido, rango);
    if (v !== pedido) {
      const limite = v === rango[0] ? 'minimo' : 'maximo';
      recortes.push({ clave, pedido, aplicado: v, limite, texto: textoRecorte(clave, v, limite) });
    }
    return redondear(v);
  };
  const escala = actual.escala.map((previo, i) => (cambio.escala ? aplicar(NOMBRES_ESCALA[i]!, cambio.escala[i]!, rangos.escala, previo) : previo)) as Vec3;
  const ahusado = cambio.ahusado === undefined ? actual.ahusado : aplicar('ahusado', cambio.ahusado, rangos.ahusado, actual.ahusado);
  const densidadKgM3 = cambio.densidadKgM3 === undefined ? actual.densidadKgM3 : aplicar('densidadKgM3', cambio.densidadKgM3, rangos.densidadKgM3, actual.densidadKgM3);
  return { parametros: { escala, ahusado, densidadKgM3 }, recortes };
}

/** true si los parámetros son los de fábrica de la pieza (no hace falta guardarlos). */
export function sonDeFabrica(def: DefinicionPieza, p: ParametrosForma): boolean {
  const f = parametrosPorDefecto(def);
  return p.escala.every((s, i) => s === f.escala[i]) && p.ahusado === f.ahusado && p.densidadKgM3 === f.densidadKgM3;
}

/** Medidas de la caja que envuelve a la forma (m), con la escala aplicada. Para colliders no caja, la del collider. */
export function medidasForma(def: DefinicionPieza, par: ParametrosForma): Vec3 {
  const c = def.collider;
  const [sx, sy, sz] = par.escala;
  if (c.tipo === 'caja') return [c.medidas[0] * sx, c.medidas[1] * sy, c.medidas[2] * sz];
  if (c.tipo === 'esfera') {
    const d = c.radio * 2 * Math.max(sx, sy, sz);
    return [d, d, d];
  }
  const d = c.radio * 2;
  return c.eje === 'x' ? [c.alto, d, d] : c.eje === 'y' ? [d, c.alto, d] : [d, d, c.alto];
}

/** Volumen en m³. Caja con ahusado: tronco de pirámide, V = h/3 · (A₁ + A₂ + √(A₁·A₂)), con A₂ = A₁·(1 − ahusado)². */
export function volumenForma(def: DefinicionPieza, par: ParametrosForma): number {
  const c = def.collider;
  const [sx, sy, sz] = par.escala;
  if (c.tipo === 'caja') {
    const [x, y, z] = [c.medidas[0] * sx, c.medidas[1] * sy, c.medidas[2] * sz];
    const a1 = x * z;
    const a2 = a1 * (1 - par.ahusado) ** 2;
    return (y / 3) * (a1 + a2 + Math.sqrt(a1 * a2));
  }
  if (c.tipo === 'esfera') return (4 / 3) * Math.PI * (c.radio * Math.max(sx, sy, sz)) ** 3;
  return Math.PI * c.radio ** 2 * c.alto;
}

/** Masa en kg = volumen × densidad (D-19). */
export function masaForma(def: DefinicionPieza, par: ParametrosForma): number {
  return volumenForma(def, par) * par.densidadKgM3;
}

/** Los 8 vértices del tronco (la caja es el caso ahusado = 0). Abajo y = −h/2; arriba, la cara reducida. */
export function verticesTronco(medidas: Vec3, ahusado: number): Vec3[] {
  const [x, y, z] = medidas;
  const k = 1 - ahusado;
  const v: Vec3[] = [];
  for (const sy of [-1, 1]) {
    const f = sy < 0 ? 1 : k;
    for (const sx of [-1, 1]) for (const sz2 of [-1, 1]) v.push([(sx * x * f) / 2, (sy * y) / 2, (sz2 * z * f) / 2]);
  }
  return v;
}

/**
 * Colliders convexos de la forma. La caja y el tronco son convexos: uno solo, el casco de sus vértices.
 * (Una forma cóncava, como una L, se arma con varias piezas soldadas: un collider por pieza.)
 */
export function collidersConvexos(def: DefinicionPieza, par: ParametrosForma): ColliderConvexo[] {
  if (def.collider.tipo !== 'caja') return [];
  return [{ vertices: verticesTronco(medidasForma(def, par), par.ahusado) }];
}

/**
 * Puntos de unión recalculados con la escala: cada punto sigue en el centro de la cara de la caja que envuelve a la
 * pieza. El ahusado no los mueve: las piezas que ya están unidas siguen pegadas a la base de la pieza y la cara de
 * arriba solo se achica (la cara inclinada de un costado ahusado no admite una cara plana de otra pieza sin girarla).
 */
export function puntosUnionForma(def: DefinicionPieza, par: ParametrosForma): PuntoUnion[] {
  const [sx, sy, sz] = par.escala;
  return def.puntosUnion.map((pu) => ({
    ...pu,
    posicion: [redondear(pu.posicion[0] * sx), redondear(pu.posicion[1] * sy), redondear(pu.posicion[2] * sz)] as Vec3,
    normal: [...pu.normal] as Vec3,
  }));
}

/** La malla de la forma (caja, o tronco con ahusado), con normales por cara para el toon shading. */
export function geometriaForma(def: DefinicionPieza, par: ParametrosForma): BufferGeometry {
  const m = medidasForma(def, par);
  const g = new BoxGeometry(m[0], m[1], m[2]);
  if (par.ahusado > 0) {
    const pos = g.getAttribute('position');
    const k = 1 - par.ahusado;
    for (let i = 0; i < pos.count; i++) {
      if (pos.getY(i) > 0) {
        pos.setX(i, pos.getX(i) * k);
        pos.setZ(i, pos.getZ(i) * k);
      }
    }
    g.computeVertexNormals();
  }
  return g;
}

/** Todo junto, como lo pide el contrato: malla, colliders, volumen, masa y puntos de unión de una pieza con parámetros. */
export interface PiezaParametrica {
  parametros: ParametrosForma;
  malla: BufferGeometry;
  colliders: ColliderConvexo[];
  volumenM3: number;
  masaKg: number;
  puntosUnion: PuntoUnion[];
}

export function construirParametrica(def: DefinicionPieza, parametros?: ParametrosForma): PiezaParametrica {
  const par = parametrosEfectivos(def, parametros);
  return {
    parametros: par,
    malla: geometriaForma(def, par),
    colliders: collidersConvexos(def, par),
    volumenM3: volumenForma(def, par),
    masaKg: masaForma(def, par),
    puntosUnion: puntosUnionForma(def, par),
  };
}
