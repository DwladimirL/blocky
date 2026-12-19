// Entrada pura del editor para la familia de las booleanas (F11 · BL-T11-OPS-A, criterio 13) y lo común a las operaciones de OPS-A:
// - `vistaPreviaMoldear`: la vista previa de una operación sobre una pieza (`VistaPreviaMalla` del contrato, con masa y volumen de antes y de después) y la
//   pieza resultante; pasa la pieza a malla si hace falta (`moldearPieza` de `./index`, que valida con el tope de `PA-21`).
// - `combinarPiezas`: Combinar (unir, restar o intersecar) dos piezas colocadas: la segunda (la herramienta) se lleva al marco de la primera desde sus poses.
// - `seleccionTrasOperacion`: la selección de vértices, aristas o caras sigue si sus ids siguen en la malla nueva; si no, se limpia (D-101).
// - `operarConEspejo`: con el modo espejo encendido, la operación se repite en la gemela en el mismo paso (`operaciones-malla → simetria`, D-92).
// No toca el grafo: devuelve piezas nuevas y quien llama las guarda por `ModeloVehiculo` como un solo paso de deshacer.
import { Quaternion, Vector3 } from 'three';
import { aMalla, cifrasDeMallaConDensidad, densidadDeMallaKgM3, TOPE_TRIANGULOS_MALLA } from '../../catalogo/malla';
import { operarBooleana } from '../../catalogo/malla/operaciones/booleanas';
import type { DefinicionPieza } from '../../contratos/catalogo';
import type { CifrasMalla, MallaPieza, ResultadoOperacion, TipoBooleana, VerticeMm, VistaPreviaMalla } from '../../contratos/malla';
import type { SeleccionSubelemento } from '../../contratos/seleccion';
import { existeSubelemento } from '../../contratos/seleccion';
import type { Uid } from '../../contratos/comunes';
import type { PiezaColocada } from '../../contratos/vehiculo';
import { cuaternionDe } from '../../vehiculo/geometria';
import { moldearPieza, type OperarMalla } from './index';

/** La vista previa de una operación sobre una pieza y, si se aplica, la pieza nueva (copia; la de entrada no cambia). */
export interface VistaPreviaPieza extends VistaPreviaMalla {
  /** La pieza con la malla nueva (solo si el resultado se aplica). */
  pieza?: PiezaColocada;
  /** Esta operación pasa la pieza a malla (deshacerla la devuelve de fábrica). */
  pasoAMalla: boolean;
}

const sinCifras = (motivo: string): CifrasMalla => ({
  masaKg: null,
  volumenM3: null,
  triangulos: 0,
  topeTriangulos: TOPE_TRIANGULOS_MALLA,
  choque: 'sin-dato',
  piezasChoque: 0,
  motivoSinDato: motivo,
});

/** Las cifras de una malla con la densidad de su pieza (sin densidad: masa sin dato con su motivo). */
function cifras(m: MallaPieza, def: DefinicionPieza | undefined, pieza: PiezaColocada): CifrasMalla {
  return cifrasDeMallaConDensidad(m, def ? densidadDeMallaKgM3(def, pieza) : null).cifras;
}

/**
 * La vista previa de `operar` sobre la pieza: las cifras de antes (de su malla, o de la que tendría al pasar a malla) y, si se aplica, las de después y la
 * pieza nueva. Si no se aplica, el motivo con su código (la hoja apaga Aplicar y lo dice). Pura.
 */
export function vistaPreviaMoldear(
  pieza: PiezaColocada,
  def: DefinicionPieza | undefined,
  operar: OperarMalla,
  opciones: { topeTriangulos?: number } = {},
): VistaPreviaPieza {
  const base = aMalla(pieza, def);
  const antes = base.ok ? cifras(base.malla, def, pieza) : sinCifras(base.motivo);
  const r = moldearPieza(pieza, def, operar, opciones);
  if (!r.ok) return { resultado: r, antes, pasoAMalla: false };
  const malla = r.pieza.malla!;
  const resultado: ResultadoOperacion = {
    ok: true,
    malla,
    ...(r.nuevas ? { nuevas: r.nuevas } : {}),
    ...(r.avisos.length ? { avisos: r.avisos } : {}),
    ...(r.pasoAMalla ? { pasoAMalla: true } : {}),
  };
  return { resultado, antes, despues: cifras(malla, def, r.pieza), pieza: r.pieza, pasoAMalla: r.pasoAMalla };
}

/** Matriz de una pose (posición en m, giro en grados XYZ, marca `espejada`): p ↦ R·(M·p) + t, con M = diag(−1, 1, 1) si está espejada. */
function deLocalAVehiculo(p: PiezaColocada, q: readonly [number, number, number]): Vector3 {
  const v = new Vector3(p.espejada ? -q[0] : q[0], q[1], q[2]);
  return v.applyQuaternion(cuaternionDe(p.rotacion)).add(new Vector3(...p.posicion));
}

function deVehiculoALocal(p: PiezaColocada, v: Vector3): [number, number, number] {
  const inv = new Quaternion().copy(cuaternionDe(p.rotacion)).invert();
  const l = v
    .clone()
    .sub(new Vector3(...p.posicion))
    .applyQuaternion(inv);
  return [p.espejada ? -l.x : l.x, l.y, l.z];
}

/**
 * La malla de `otra` (en su marco, mm) llevada al marco de `base` desde sus poses, redondeada al mm. Si una de las dos está espejada y la otra no, el orden
 * de las caras se da vuelta para que sigan mirando hacia afuera. Pura.
 */
export function mallaEnMarcoDe(base: PiezaColocada, otra: PiezaColocada, mallaOtra: MallaPieza): MallaPieza {
  const k = 1000;
  const vertices = mallaOtra.vertices.map((v) => {
    const w = deLocalAVehiculo(otra, [v.p[0] / k, v.p[1] / k, v.p[2] / k]);
    const l = deVehiculoALocal(base, w);
    return { id: v.id, p: l.map((x) => Math.round(x * k) || 0) as VerticeMm };
  });
  const voltear = !!base.espejada !== !!otra.espejada;
  const caras = mallaOtra.caras.map((c) => ({ id: c.id, v: voltear ? [...c.v].reverse() : [...c.v] }));
  return { version: mallaOtra.version, vertices, caras, siguienteId: mallaOtra.siguienteId };
}

export const MOTIVOS_COMBINAR = {
  misma: 'elige dos piezas distintas para combinar',
} as const;

/**
 * Combinar (criterio 13, BL-P9 `Malla.md` 7): la primera pieza queda y la segunda es la herramienta. Devuelve la vista previa (masa y volumen antes →
 * después) y la pieza nueva si se aplica; quien llama decide si la herramienta se queda («Guardar el cilindro») o se quita, en el mismo paso. Pura.
 */
export function combinarPiezas(
  base: PiezaColocada,
  defBase: DefinicionPieza | undefined,
  otra: PiezaColocada,
  defOtra: DefinicionPieza | undefined,
  tipo: TipoBooleana,
  opciones: { topeTriangulos?: number } = {},
): VistaPreviaPieza {
  if (base.uid === otra.uid) {
    const antes = sinCifras(MOTIVOS_COMBINAR.misma);
    return { resultado: { ok: false, motivo: MOTIVOS_COMBINAR.misma }, antes, pasoAMalla: false };
  }
  const herramienta = aMalla(otra, defOtra);
  if (!herramienta.ok) {
    const b = aMalla(base, defBase);
    return {
      resultado: { ok: false, motivo: `la herramienta no sirve: ${herramienta.motivo}` },
      antes: b.ok ? cifras(b.malla, defBase, base) : sinCifras(b.motivo),
      pasoAMalla: false,
    };
  }
  const enBase = mallaEnMarcoDe(base, otra, herramienta.malla);
  return vistaPreviaMoldear(base, defBase, (m) => operarBooleana(m, { tipo, otra: enBase }), opciones);
}

/**
 * La selección de subelementos después de una operación (D-101): sigue igual si todos sus ids existen en la malla nueva; si alguno ya no está, null (se
 * limpia). Una selección de otra pieza no cambia. Pura.
 */
export function seleccionTrasOperacion(sel: SeleccionSubelemento, pieza: Uid, malla: Pick<MallaPieza, 'vertices' | 'caras'>): SeleccionSubelemento | null {
  if (sel.pieza !== pieza) return sel;
  return sel.ids.every((id) => existeSubelemento(malla, sel.clase, id)) ? sel : null;
}

export const MOTIVO_EN_LA_GEMELA = 'en la pieza del otro lado';

/**
 * Con el modo espejo encendido (D-92), la misma operación se repite en la gemela de la pieza: la gemela es la misma forma en su marco con la marca
 * `espejada`, así el mismo pedido (mismas caras, mismas medidas en mm) da el reflejo. Las dos se aplican o ninguna: si la gemela no puede, el motivo dice
 * que es en la del otro lado. Devuelve las piezas nuevas (la elegida primero). Pura.
 */
export function operarConEspejo(
  piezas: readonly PiezaColocada[],
  uid: Uid,
  operarPieza: (p: PiezaColocada) => VistaPreviaPieza,
  espejo: boolean,
): { ok: true; piezas: PiezaColocada[]; vista: VistaPreviaPieza } | { ok: false; motivo: string; vista?: VistaPreviaPieza } {
  const p = piezas.find((x) => x.uid === uid);
  if (!p) return { ok: false, motivo: 'esa pieza ya no está' };
  const vista = operarPieza(p);
  if (!vista.pieza) return { ok: false, motivo: (vista.resultado as { motivo: string }).motivo, vista };
  const g = espejo && p.gemela ? piezas.find((x) => x.uid === p.gemela && x.gemela === p.uid) : undefined;
  if (!g) return { ok: true, piezas: [vista.pieza], vista };
  const vg = operarPieza(g);
  if (!vg.pieza) return { ok: false, motivo: `${MOTIVO_EN_LA_GEMELA}: ${(vg.resultado as { motivo: string }).motivo}`, vista };
  return { ok: true, piezas: [vista.pieza, vg.pieza], vista };
}
