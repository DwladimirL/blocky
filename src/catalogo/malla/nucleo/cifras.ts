// Núcleo de `malla-editable` (criterio 18 de F11): las cifras de una pieza con malla para la pestaña Malla y la hoja, como `Cifra` (unidad y qué la sube o
// la baja; sin dato con motivo, nunca 0). Puro.
import type { DefinicionPieza } from '../../../contratos/catalogo';
import type { CifrasMalla, MallaPieza } from '../../../contratos/malla';
import { cifrasDeMalla } from '../../../contratos/malla';
import type { Cifra } from '../../../contratos/stats';
import type { PiezaColocada } from '../../../contratos/vehiculo';
import { admiteMaterial, material } from '../../materiales';
import { parametrosEfectivos } from '../../parametricas/forma';
import { TOPE_TRIANGULOS_MALLA } from './topes';

/**
 * La densidad con la que pesa la malla de una pieza, en kg/m³: la del material elegido si la pieza lo admite; si no, la de sus parámetros (o la de su
 * definición). La misma regla que `masaKg` de `src/vehiculo/geometria.ts`. null si la pieza no tiene densidad (masa fija). Pura.
 */
export function densidadDeMallaKgM3(def: DefinicionPieza, p: Pick<PiezaColocada, 'material' | 'parametros'>): number | null {
  if (p.material && admiteMaterial(def, p.material)) return material(p.material)?.densidadKgM3 ?? null;
  if (def.masa.modo !== 'parametrica') return null;
  return parametrosEfectivos(def, p.parametros).densidadKgM3;
}

export const TEXTOS_CIFRAS_MALLA = {
  volumen: { nombre: 'Volumen', unidad: 'L', queLaMueve: 'Sube al extruir o sumar forma; baja con huecos, restas y cortes.' },
  masa: { nombre: 'Masa', unidad: 'kg', queLaMueve: 'Sube con más volumen o un material más denso; baja con huecos o un material ligero.' },
  triangulos: { nombre: 'Triángulos', unidad: 'triángulos', queLaMueve: 'Sube al subdividir, biselar o con huecos redondos; baja al juntar caras. El tope lo fija el iPad.' },
  piezasChoque: { nombre: 'Piezas de choque', unidad: 'convexos', queLaMueve: 'Sube con formas cóncavas (huecos, L, U); baja con formas convexas. Pasado el tope, el choque es aproximado.' },
} as const;

/** Los textos del choque para la pestaña Malla (BL-P9 `Malla.md` «Cifras y choque»). */
export const TEXTOS_CHOQUE = {
  exacto: 'Choca con su forma',
  aproximado: 'Choque aproximado: la forma tiene demasiadas piezas de choque y la física usa su casco',
  'sin-dato': 'Choque sin calcular: se calcula al soltar',
} as const;

export interface CifrasMallaPieza {
  cifras: CifrasMalla;
  /** Volumen, masa, triángulos y piezas de choque, en ese orden. */
  hoja: Cifra[];
  /** La línea del choque (`TEXTOS_CHOQUE`). */
  choque: string;
}

/**
 * Las cifras de una pieza con malla (o null si no tiene). Volumen en litros (0,125 m³ = 125 L) y masa en kg con la densidad de su material; si la malla no
 * vale o la pieza no tiene densidad, sin dato con el motivo. Pura.
 */
export function cifrasDeMallaPieza(p: PiezaColocada, def: DefinicionPieza, topeTriangulos: number | null = TOPE_TRIANGULOS_MALLA): CifrasMallaPieza | null {
  if (!p.malla) return null;
  return cifrasDeMallaConDensidad(p.malla, densidadDeMallaKgM3(def, p), topeTriangulos);
}

/** Lo mismo con la malla y la densidad sueltas (la vista previa de una operación, antes de tocar la pieza). Pura. */
export function cifrasDeMallaConDensidad(m: MallaPieza, densidadKgM3: number | null, topeTriangulos: number | null = TOPE_TRIANGULOS_MALLA): CifrasMallaPieza {
  const c = cifrasDeMalla(m, densidadKgM3 ?? 0, topeTriangulos);
  const cifras: CifrasMalla = densidadKgM3 === null && c.masaKg !== null ? { ...c, masaKg: null, motivoSinDato: 'la pieza no tiene densidad' } : c;
  const t = TEXTOS_CIFRAS_MALLA;
  const sinDato = (x: number | null) => (x === null ? { motivo: cifras.motivoSinDato ?? 'sin dato' } : {});
  const hoja: Cifra[] = [
    { ...t.volumen, valor: c.volumenM3 === null ? null : c.volumenM3 * 1000, estimada: true, decimales: 2, ...sinDato(c.volumenM3) },
    { ...t.masa, valor: cifras.masaKg, estimada: true, decimales: 2, ...sinDato(cifras.masaKg) },
    {
      ...t.triangulos,
      queLaMueve: topeTriangulos === null ? t.triangulos.queLaMueve : `${t.triangulos.queLaMueve} Tope: ${topeTriangulos}.`,
      valor: c.triangulos,
      estimada: true,
      decimales: 0,
    },
    {
      ...t.piezasChoque,
      valor: c.choque === 'sin-dato' ? null : c.piezasChoque,
      estimada: true,
      decimales: 0,
      ...(c.choque === 'sin-dato' ? { motivo: TEXTOS_CHOQUE['sin-dato'] } : {}),
    },
  ];
  return { cifras, hoja, choque: TEXTOS_CHOQUE[c.choque] };
}
