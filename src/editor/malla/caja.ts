// La caja de control en el editor (F11 · BL-T11-CAJA, D-99, contrato visual `CajaControl.md` v1): crearla alrededor de lo elegido (una pieza, lo unido o
// varias), mover sus puntos, la vista previa sobre una copia, aplicar en un paso de deshacer y cancelar. El campo (FFD de Bernstein) está en
// `src/catalogo/malla/deformar/caja.ts`.
// - Crear: las piezas que se moldean y aún no tienen malla pasan a malla en la copia (`aMalla`; el aviso sale al aplicar). Las que funcionan (rueda, motor,
//   actuador, batería: `esMoldeable` falso) se mueven por su centro.
// - Vista previa (cada cuadro): solo lleva los vértices por el campo, en decimales, a búferes que se reusan; dice si la caja se plegó (CC4). No valida.
// - Aplicar: redondeo al mm, `validarMalla` y convexos una vez por pieza; devuelve el grafo nuevo para `ModeloVehiculo.aplicarCambio` (un paso de deshacer).
// - Cancelar: se descarta el estado; el grafo nunca se tocó.
// No toca el grafo ni la pantalla. Pura salvo los convexos (Rapier, inyectables).
import { aMalla, AVISO_PASO_A_MALLA, cifrasDeMallaConDensidad, densidadDeMallaKgM3, TOPE_TRIANGULOS_MALLA } from '../../catalogo/malla';
import {
  AYUDA_CAJA_FUNCIONA,
  LECTURA_CAJA_SE_CRUZA,
  cajaPlegada,
  campoDeCaja,
  centroDeformado,
  deformarConCajaTope,
  unionesConCaja,
  verticesDeformados,
  type PiezaEnCajaPose,
} from '../../catalogo/malla/deformar/caja';
import type { DefinicionPieza } from '../../contratos/catalogo';
import type { Uid, Vec3 } from '../../contratos/comunes';
import type { CajaControl, MallaPieza } from '../../contratos/malla';
import { MM_POR_M, PUNTOS_CAJA_POR_DEFECTO, cajaControlInicial, indicePuntoCaja } from '../../contratos/malla';
import { esMoldeable } from '../../contratos/seleccion';
import type { GrafoVehiculo, PiezaColocada } from '../../contratos/vehiculo';
import { fisicaSiEsta } from '../../fisica/cargar';
import { cajaPieza } from '../../vehiculo/geometria';

export { AYUDA_CAJA_FUNCIONA, LECTURA_CAJA_SE_CRUZA, MOTIVO_CAJA_SE_CRUZA } from '../../catalogo/malla/deformar/caja';

/** Lo menos que mide la caja por lado (m): una sola rueda o una lámina también tienen caja. */
export const LADO_MIN_CAJA_M = 0.05;
/** Lo que mueve una flecha un punto de la caja, en mm (`CajaControl.md` CC5); con Mayús, `PASO_TECLA_CAJA_MAYUS_MM`. */
export const PASO_TECLA_CAJA_MM = 10;
export const PASO_TECLA_CAJA_MAYUS_MM = 125;

/** Una pieza dentro de la caja, con lo que hace falta para sus cifras. */
export interface PiezaDeCaja {
  /** La pieza tal como está en el grafo (copia). */
  pieza: PiezaColocada;
  /** Lo que lee el campo: la malla de partida (la de la pieza o la que sale de `aMalla`) y su pose. */
  enCaja: PiezaEnCajaPose;
  /** Esta pieza pasa a malla al aplicar (no tenía). */
  pasoAMalla: boolean;
  /** Densidad para las cifras (kg/m³), o null si no la tiene. */
  densidadKgM3: number | null;
}

/** La caja mientras se edita. No va al plano. */
export interface EstadoCaja {
  caja: CajaControl;
  /** La caja recién creada (para la lectura «Y +250 mm» y para volver). */
  inicial: CajaControl;
  piezas: PiezaDeCaja[];
  /** El punto elegido (índice en `caja.puntos`), o null. */
  elegido: number | null;
}

export type ResultadoCrearCaja = { ok: true; estado: EstadoCaja; avisos: string[] } | { ok: false; motivo: string };

export const MOTIVOS_CAJA = {
  nada: 'elige una pieza, lo unido o varias para usar la caja',
  soloFunciona: 'lo elegido son piezas que funcionan: se mueven enteras, no se deforman',
} as const;

const minVec = (a: Vec3, b: Vec3): Vec3 => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.min(a[2], b[2])];
const maxVec = (a: Vec3, b: Vec3): Vec3 => [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.max(a[2], b[2])];

/** La caja alineada de una pieza en el marco del vehículo (m): por su malla si la tiene, por su collider si no, su centro si no hay definición. */
function envolvente(p: PiezaDeCaja, def: DefinicionPieza | undefined): [Vec3, Vec3] {
  if (p.enCaja.malla && !p.enCaja.funciona) {
    const campo = campoDeCaja(cajaControlInicial([-1, -1, -1], [1, 1, 1], [2, 2, 2]));
    const vs = verticesDeformados(campo, p.enCaja, [0, 0, 0]);
    let lo: Vec3 = [Infinity, Infinity, Infinity];
    let hi: Vec3 = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < vs.length; i += 3) {
      const q: Vec3 = [vs[i]! / MM_POR_M, vs[i + 1]! / MM_POR_M, vs[i + 2]! / MM_POR_M];
      lo = minVec(lo, q);
      hi = maxVec(hi, q);
    }
    return [lo, hi];
  }
  if (def) {
    const b = cajaPieza(def, p.pieza);
    return [[b.min.x, b.min.y, b.min.z], [b.max.x, b.max.y, b.max.z]];
  }
  return [[...p.pieza.posicion] as Vec3, [...p.pieza.posicion] as Vec3];
}

/**
 * Crea la caja alrededor de las piezas `uids` del grafo (D-99: una pieza, lo unido o varias en una sola caja), con `puntosPorEje` de 2 a 5 (3 por defecto).
 * Las que se moldean y no tienen malla pasan a malla en la copia. Si nada se deforma (todo funciona), no hay caja: motivo. No toca el grafo. Pura.
 */
export function crearCajaControl(
  grafo: GrafoVehiculo,
  uids: readonly Uid[],
  buscarDef: (tipo: string) => DefinicionPieza | undefined,
  opciones: { puntosPorEje?: number | [number, number, number] } = {},
): ResultadoCrearCaja {
  const elegidas = grafo.piezas.filter((p) => uids.includes(p.uid));
  if (elegidas.length === 0) return { ok: false, motivo: MOTIVOS_CAJA.nada };
  const piezas: PiezaDeCaja[] = [];
  const avisos: string[] = [];
  for (const p0 of elegidas) {
    const pieza = structuredClone(p0);
    const def = buscarDef(pieza.tipo);
    const funciona = !esMoldeable(pieza, def);
    let malla: MallaPieza | undefined;
    let pasoAMalla = false;
    if (!funciona) {
      const r = aMalla(pieza, def, { topeTriangulos: TOPE_TRIANGULOS_MALLA });
      if (!r.ok) return { ok: false, motivo: r.motivo };
      malla = r.malla;
      pasoAMalla = r.pasoAMalla === true;
    }
    const enCaja: PiezaEnCajaPose = { uid: pieza.uid, posicion: [...pieza.posicion] as Vec3, rotacion: [...pieza.rotacion] as Vec3, funciona };
    if (malla) enCaja.malla = malla;
    if (pieza.espejada) enCaja.espejada = true;
    piezas.push({ pieza, enCaja, pasoAMalla, densidadKgM3: def && !funciona ? densidadDeMallaKgM3(def, pieza) : null });
  }
  if (piezas.every((p) => p.enCaja.funciona)) return { ok: false, motivo: MOTIVOS_CAJA.soloFunciona };
  if (piezas.some((p) => p.enCaja.funciona)) avisos.push(AYUDA_CAJA_FUNCIONA);

  let lo: Vec3 = [Infinity, Infinity, Infinity];
  let hi: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (const p of piezas) {
    const [a, b] = envolvente(p, buscarDef(p.pieza.tipo));
    lo = minVec(lo, a);
    hi = maxVec(hi, b);
  }
  for (let e = 0; e < 3; e++) {
    const falta = LADO_MIN_CAJA_M - (hi[e]! - lo[e]!);
    if (falta > 0) (lo[e] = lo[e]! - falta / 2, hi[e] = hi[e]! + falta / 2);
  }
  const n = opciones.puntosPorEje ?? PUNTOS_CAJA_POR_DEFECTO;
  const caja = cajaControlInicial(lo, hi, typeof n === 'number' ? [n, n, n] : n);
  return { ok: true, estado: { caja, inicial: structuredClone(caja), piezas, elegido: null }, avisos };
}

/** Cambia los puntos por lado (2–5): la caja vuelve a su forma de partida (`CajaControl.md` 3; lo movido no se conserva). Pura. */
export function cambiarPuntosPorEje(estado: EstadoCaja, n: number | [number, number, number]): EstadoCaja {
  const caja = cajaControlInicial(estado.inicial.minM, estado.inicial.maxM, typeof n === 'number' ? [n, n, n] : n);
  return { ...estado, caja, inicial: structuredClone(caja), elegido: null };
}

/** Elige un punto (o ninguno con null). Índices fuera de la rejilla no eligen nada. Pura. */
export function elegirPuntoCaja(estado: EstadoCaja, indice: number | null): EstadoCaja {
  const ok = indice !== null && Number.isInteger(indice) && indice >= 0 && indice < estado.caja.puntos.length;
  return { ...estado, elegido: ok ? indice : null };
}

/** Tab / Mayús + Tab: el punto siguiente o el anterior, dando la vuelta (`CajaControl.md` CC5). Pura. */
export function siguientePuntoCaja(estado: EstadoCaja, sentido: 1 | -1 = 1): EstadoCaja {
  const n = estado.caja.puntos.length;
  const i = estado.elegido === null ? (sentido === 1 ? 0 : n - 1) : (estado.elegido + sentido + n) % n;
  return { ...estado, elegido: i };
}

/** Lleva el punto `indice` a `posicionM` (marco del vehículo). Pura. */
export function moverPuntoCaja(estado: EstadoCaja, indice: number, posicionM: Vec3): EstadoCaja {
  if (!(indice >= 0 && indice < estado.caja.puntos.length) || !posicionM.every(Number.isFinite)) return estado;
  const puntos = estado.caja.puntos.map((p, i) => (i === indice ? ([...posicionM] as Vec3) : p));
  return { ...estado, caja: { ...estado.caja, puntos }, elegido: indice };
}

/** Suma `deltaM` al punto `indice` (el arrastre del gizmo y las flechas). Pura. */
export function desplazarPuntoCaja(estado: EstadoCaja, indice: number, deltaM: Vec3): EstadoCaja {
  const p = estado.caja.puntos[indice];
  if (!p) return estado;
  return moverPuntoCaja(estado, indice, [p[0] + deltaM[0], p[1] + deltaM[1], p[2] + deltaM[2]]);
}

/** Lo que se movió el punto desde la caja de partida, en mm enteros (la lectura «Punto de la caja · Y +250 mm»). Pura. */
export function movidoPuntoMm(estado: EstadoCaja, indice: number): Vec3 {
  const p = estado.caja.puntos[indice];
  const q = estado.inicial.puntos[indice];
  if (!p || !q) return [0, 0, 0];
  return [0, 1, 2].map((e) => Math.round((p[e]! - q[e]!) * MM_POR_M) || 0) as Vec3;
}

/** La lectura del punto: «Punto de la caja · Y +250 mm» (los ejes movidos), o la de CC4 si la caja se plegó. Pura. */
export function lecturaPuntoCaja(estado: EstadoCaja, indice: number): string {
  if (cajaPlegada(estado.caja)) return LECTURA_CAJA_SE_CRUZA;
  const d = movidoPuntoMm(estado, indice);
  const partes = (['X', 'Y', 'Z'] as const).flatMap((eje, e) => (d[e] === 0 ? [] : [`${eje} ${d[e]! > 0 ? '+' : '−'}${Math.abs(d[e]!)} mm`]));
  return partes.length === 0 ? 'Punto de la caja' : `Punto de la caja · ${partes.join(' · ')}`;
}

// — Vista previa —

/** Lo que dibuja la vista previa de una pieza: sus vértices en mm decimales (marco de la pieza en su centro nuevo) o null si solo se mueve. */
export interface PreviaPiezaCaja {
  uid: Uid;
  /** Centro nuevo (m, marco del vehículo, sin redondear). */
  posicion: Vec3;
  /** 3 × vértices, en el orden de `malla.vertices` (mm, decimales). null: la pieza funciona y se mueve entera. */
  verticesMm: Float64Array | null;
}

export interface VistaPreviaCaja {
  piezas: PreviaPiezaCaja[];
  /** Un punto pasó al otro lado de su vecino (CC4): Aplicar apagado mientras dure. */
  plegada: boolean;
}

/**
 * La vista previa de un cuadro: lleva los vértices por el campo, sin redondear ni validar (barato: es lo que corre en cada cuadro del arrastre). Reusa los
 * búferes de la vista previa anterior si se le pasa. No toca el grafo ni las piezas. Pura salvo los búferes que se le dan.
 */
export function vistaPreviaCaja(estado: EstadoCaja, anterior?: VistaPreviaCaja): VistaPreviaCaja {
  const campo = campoDeCaja(estado.caja);
  const piezas = estado.piezas.map((p, i): PreviaPiezaCaja => {
    const posicion = centroDeformado(campo, p.enCaja);
    if (!p.enCaja.malla || p.enCaja.funciona) return { uid: p.enCaja.uid, posicion, verticesMm: null };
    const buf = anterior?.piezas[i]?.uid === p.enCaja.uid ? (anterior.piezas[i]!.verticesMm ?? undefined) : undefined;
    return { uid: p.enCaja.uid, posicion, verticesMm: verticesDeformados(campo, p.enCaja, posicion, buf) };
  });
  return { piezas, plegada: cajaPlegada(estado.caja) };
}

// — Cifras antes → después —

/** Masa (kg) y volumen (m³) de lo que se deforma, antes y después; null con motivo si no se puede calcular (nunca 0, RD-10). */
export interface CifrasCaja {
  antes: { masaKg: number | null; volumenM3: number | null };
  despues: { masaKg: number | null; volumenM3: number | null };
  motivoSinDato?: string;
}

function sumar(mallas: { malla: MallaPieza; densidadKgM3: number | null }[]): { masaKg: number | null; volumenM3: number | null; motivo?: string } {
  let masaKg: number | null = 0;
  let volumenM3: number | null = 0;
  let motivo: string | undefined;
  for (const { malla, densidadKgM3 } of mallas) {
    const c = cifrasDeMallaConDensidad(malla, densidadKgM3).cifras;
    if (c.volumenM3 === null) (volumenM3 = null, (motivo ??= c.motivoSinDato));
    else if (volumenM3 !== null) volumenM3 += c.volumenM3;
    if (c.masaKg === null) (masaKg = null, (motivo ??= c.motivoSinDato));
    else if (masaKg !== null) masaKg += c.masaKg;
  }
  return motivo === undefined ? { masaKg, volumenM3 } : { masaKg, volumenM3, motivo };
}

/** Las cifras de la caja (al soltar un punto, no en cada cuadro: valida las mallas). Solo cuentan las piezas que se deforman. Pura. */
export function cifrasCaja(estado: EstadoCaja): CifrasCaja {
  const deformables = estado.piezas.filter((p) => p.enCaja.malla && !p.enCaja.funciona);
  const antes = sumar(deformables.map((p) => ({ malla: p.enCaja.malla!, densidadKgM3: p.densidadKgM3 })));
  const r = deformarConCajaTope(estado.caja, deformables.map((p) => p.enCaja));
  const out: CifrasCaja = { antes: { masaKg: antes.masaKg, volumenM3: antes.volumenM3 }, despues: { masaKg: null, volumenM3: null } };
  if (!r.ok) {
    out.motivoSinDato = r.motivo;
    return out;
  }
  const porUid = new Map(r.piezas.map((x) => [x.uid, x.malla!]));
  const despues = sumar(deformables.map((p) => ({ malla: porUid.get(p.enCaja.uid)!, densidadKgM3: p.densidadKgM3 })));
  out.despues = { masaKg: despues.masaKg, volumenM3: despues.volumenM3 };
  const motivo = antes.motivo ?? despues.motivo;
  if (motivo) out.motivoSinDato = motivo;
  return out;
}

// — Aplicar y cancelar —

export type ResultadoAplicarCaja =
  | {
      ok: true;
      /** El grafo con las piezas y las anclas movidas: va entero a `ModeloVehiculo.aplicarCambio` (un paso de deshacer). */
      grafo: GrafoVehiculo;
      /** Las piezas que pasaron a malla con este paso (Deshacer las devuelve de fábrica). */
      pasoAMalla: Uid[];
      avisos: string[];
    }
  | { ok: false; motivo: string; pieza?: Uid };

/**
 * Aplica la caja al grafo: mallas al mm, validadas (si una queda inválida, no se aplica nada y dice cuál y por qué), convexos una vez por pieza deformada
 * (`convexos`, por defecto `mallaConConvexos`, que necesita Rapier iniciado), centros movidos y anclas de las uniones movidas por el mismo campo. Con la caja
 * plegada, no se aplica (CC4). Sin moverse ningún punto, el grafo sale igual (pero las piezas no pasan a malla). No cambia el grafo de entrada.
 */
export function aplicarCaja(
  estado: EstadoCaja,
  grafo: GrafoVehiculo,
  opciones: { convexos?: (m: MallaPieza) => MallaPieza; topeTriangulos?: number } = {},
): ResultadoAplicarCaja {
  const campo = campoDeCaja(estado.caja);
  if (!campo.movida) return { ok: true, grafo: structuredClone(grafo), pasoAMalla: [], avisos: [] };
  const r = deformarConCajaTope(estado.caja, estado.piezas.map((p) => p.enCaja), opciones.topeTriangulos ?? TOPE_TRIANGULOS_MALLA);
  if (!r.ok) return r;
  // D-126 (BL-T14-CARGA): sin la física cargada, la malla queda sin convexos (la física los calcula al probar).
  const convexos = opciones.convexos ?? ((m: MallaPieza) => fisicaSiEsta()?.mallaConConvexos(m) ?? m);
  const porUid = new Map(r.piezas.map((x) => [x.uid, x]));
  const pasoAMalla: Uid[] = [];
  const nuevo = structuredClone(grafo);
  nuevo.piezas = nuevo.piezas.map((p) => {
    const x = porUid.get(p.uid);
    if (!x) return p;
    const out: PiezaColocada = { ...p, posicion: x.posicion };
    if (x.malla) {
      out.malla = convexos(x.malla);
      if (estado.piezas.find((q) => q.enCaja.uid === p.uid)?.pasoAMalla) pasoAMalla.push(p.uid);
    }
    return out;
  });
  nuevo.uniones = unionesConCaja(estado.caja, grafo.uniones, new Set(estado.piezas.map((p) => p.enCaja.uid)));
  const avisos = pasoAMalla.length > 0 ? [AVISO_PASO_A_MALLA] : [];
  return { ok: true, grafo: nuevo, pasoAMalla, avisos };
}

/** Cancelar (Esc): la caja vuelve a su forma de partida y nada del grafo cambió (la vista previa era una copia). Pura. */
export function cancelarCaja(estado: EstadoCaja): EstadoCaja {
  return { ...estado, caja: structuredClone(estado.inicial), elegido: null };
}

/** El índice del punto (i, j, k) de la caja del estado (para elegir «un punto de arriba»). Pura. */
export function indicePunto(estado: EstadoCaja, i: number, j: number, k: number): number {
  return indicePuntoCaja(i, j, k, estado.caja.puntosPorEje);
}
