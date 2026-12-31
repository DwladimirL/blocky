// Entrada pura del editor para moldear una pieza con malla (F11 · BL-T11-MALLA, D-95). La usan las operaciones (OPS-A, OPS-B), la caja y los pinceles:
// cada una da su función `MallaPieza → ResultadoOperacion` y esta entrada hace lo común a todas:
// - si la pieza aún no tiene malla, la pasa (`aMalla`) y marca `pasoAMalla` con su aviso (BL-P9 `Malla.md` 1: el aviso sale una vez);
// - valida el resultado (`validarMalla`, con el tope de `PA-21`): una malla inválida se rechaza con motivo y la pieza queda como estaba;
// - quita los convexos viejos (la forma cambió: se calculan al soltar, `mallaConConvexos` de `src/vehiculo/colliders-malla.ts`).
// No toca el grafo: devuelve la pieza nueva, y quien llama la guarda por `ModeloVehiculo` como un paso de deshacer. Deshacer el paso a malla = la pieza de
// antes (`sinMalla`). Pura.
import { aMalla, TOPE_TRIANGULOS_MALLA } from '../../catalogo/malla';
import type { DefinicionPieza } from '../../contratos/catalogo';
import type { MallaPieza, ResultadoOperacion } from '../../contratos/malla';
import { codigoDeProblema, validarMalla } from '../../contratos/malla';
import type { PiezaColocada } from '../../contratos/vehiculo';

export type ResultadoMoldear =
  | {
      ok: true;
      /** La pieza con su malla nueva (copia: la de entrada no cambia). */
      pieza: PiezaColocada;
      /** Esta operación pasó la pieza a malla (deshacerla la devuelve de fábrica). */
      pasoAMalla: boolean;
      avisos: string[];
      nuevas?: Extract<ResultadoOperacion, { ok: true }>['nuevas'];
    }
  | Extract<ResultadoOperacion, { ok: false }>;

/** Una operación de F11 sobre la malla: recibe una copia que puede cambiar. */
export type OperarMalla = (malla: MallaPieza) => ResultadoOperacion;

/** Quita de la malla lo que depende de su forma (los convexos y el choque aproximado). */
export function sinConvexos(m: MallaPieza): MallaPieza {
  const { convexos: _c, choqueAproximado: _a, ...resto } = m;
  return resto;
}

/**
 * Aplica una operación de F11 a una pieza: la pasa a malla si hace falta, opera, valida y devuelve la pieza nueva. Con `operar` ausente, solo la pasa a malla
 * (lo que hace la primera operación antes de abrir su vista previa). Si algo falla, el motivo; la pieza de entrada no cambia nunca. Pura.
 */
export function moldearPieza(
  pieza: PiezaColocada,
  def: DefinicionPieza | undefined,
  operar?: OperarMalla,
  opciones: { topeTriangulos?: number } = {},
): ResultadoMoldear {
  const tope = opciones.topeTriangulos ?? TOPE_TRIANGULOS_MALLA;
  const base = aMalla(pieza, def, { topeTriangulos: tope });
  if (!base.ok) return base;
  const pasoAMalla = base.pasoAMalla === true;
  const avisos = [...(base.avisos ?? [])];
  let malla = base.malla;
  let nuevas: Extract<ResultadoOperacion, { ok: true }>['nuevas'];
  if (operar) {
    const r = operar(structuredClone(malla));
    if (!r.ok) return r;
    const v = validarMalla(r.malla, { topeTriangulos: tope });
    if (!v.ok) {
      const codigo = codigoDeProblema(v.problema);
      return { ok: false, motivo: v.motivo, problema: v.problema, ...(codigo ? { codigo } : {}) };
    }
    malla = sinConvexos(r.malla);
    for (const a of r.avisos ?? []) if (!avisos.includes(a)) avisos.push(a);
    nuevas = r.nuevas;
  }
  const nueva: PiezaColocada = { ...structuredClone(pieza), malla };
  // F16 (D-143): esculpir encima funde los dibujos con la forma: la receta ya no la describe.
  if (operar) (delete nueva.rasgos, delete nueva.pasos);
  const out: ResultadoMoldear = { ok: true, pieza: nueva, pasoAMalla, avisos };
  if (nuevas) out.nuevas = nuevas;
  return out;
}

/** La pieza sin malla (deshacer el paso a malla): vuelve su forma de catálogo o esculpida, que nunca se tocó. Pura. */
export function sinMalla(pieza: PiezaColocada): PiezaColocada {
  const { malla: _m, rasgos: _r, pasos: _p, ...resto } = structuredClone(pieza);
  return resto;
}
