// Nodo `operaciones-malla` (D-95, F11 · BL-T11-OPS-A): el boceto en vista exacta sobre una pieza con malla (criterio 14). Un contorno cerrado dibujado en
// el plano de la vista (u a la derecha de la pantalla, v hacia arriba, en mm del marco de la pieza) se vuelve un prisma por la dirección de la vista:
// - Extruir: el prisma sale `profundidadMm` hacia la cámara desde el plano de la pieza más cercano a la cámara (su caja) y se une a la pieza; empieza 1 mm
//   adentro para que toque la pieza donde el contorno cae sobre ella.
// - Cortar: el prisma entra `profundidadMm` desde ese plano (empieza 1 mm afuera) y se resta; con `atravesar`, de lado a lado. Vale el fallo de las
//   booleanas («la resta parte la pieza en dos», las piezas no se tocan…).
// Los ejes de cada vista salen de la cámara de `src/render/vistas-taller.ts` (dirección hacia la cámara n; arriba +Y, o +Z en las vistas de arriba y de
// abajo): u × v = n, así un contorno antihorario en pantalla mira hacia la cámara. Puro.
import type { Vec3 } from '../../../contratos/comunes';
import type { MallaPieza, OperacionBoceto, PedidoBoceto, ResultadoOperacion, VistaBoceto } from '../../../contratos/malla';
import { COORDENADA_MAX_MM, cajaDeMalla } from '../../../contratos/malla';
import type { P2 } from '../../parametricas/triangular';
import { booleanaConSolido, contornoSeCruza, prismaPoligonos } from './booleanas';

/** Los ejes de una vista exacta en el marco de la pieza: `u` a la derecha de la pantalla, `v` hacia arriba, `n` hacia la cámara (u × v = n). */
export const EJES_VISTA_BOCETO: Record<VistaBoceto, { u: Vec3; v: Vec3; n: Vec3 }> = {
  frente: { u: [1, 0, 0], v: [0, 1, 0], n: [0, 0, 1] },
  atras: { u: [-1, 0, 0], v: [0, 1, 0], n: [0, 0, -1] },
  izquierda: { u: [0, 0, -1], v: [0, 1, 0], n: [1, 0, 0] },
  derecha: { u: [0, 0, 1], v: [0, 1, 0], n: [-1, 0, 0] },
  arriba: { u: [-1, 0, 0], v: [0, 0, 1], n: [0, 1, 0] },
  abajo: { u: [1, 0, 0], v: [0, 0, 1], n: [0, -1, 0] },
};

/** El pedido del boceto con lo que la hoja suma al contrato (BL-P9 `Malla.md` 9: «Extruir · Cortar, Hondo mm, Atravesar»). */
export interface PedidoBocetoConAtravesar extends PedidoBoceto {
  /** Solo al cortar: el corte pasa de lado a lado (la profundidad no cuenta). */
  atravesar?: true;
}

export const MOTIVOS_BOCETO = {
  vista: 'el boceto se dibuja en una vista exacta (frente, atrás, izquierda, derecha, arriba o abajo)',
  pocosPuntos: 'el boceto necesita al menos 3 puntos',
  puntos: 'los puntos del boceto tienen que ser números de mm dentro de la pieza',
  seCruza: 'el contorno del boceto se cruza consigo mismo',
  sinArea: 'el boceto no encierra área',
  profundidad: 'el hondo tiene que ser un número entero de mm mayor que 0',
  modo: 'el boceto extruye o corta',
  atravesarExtruir: '«Atravesar» es solo para cortar',
} as const;

const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Un punto (u, v) del boceto en el marco de la pieza, sobre el plano de la vista a la altura `h` (mm, por `n`). Pura. */
export function puntoDeBoceto(vista: VistaBoceto, uv: readonly [number, number], h: number): Vec3 {
  const e = EJES_VISTA_BOCETO[vista];
  return add(add(mul(e.u, uv[0]), mul(e.v, uv[1])), mul(e.n, h));
}

/** Por qué un contorno de boceto no sirve (o null): 3 o más puntos finitos, sin cruces y con área. Pura. */
export function problemaDeContorno(contorno: unknown): string | null {
  if (!Array.isArray(contorno) || contorno.length < 3) return MOTIVOS_BOCETO.pocosPuntos;
  if (
    !contorno.every(
      (p) => Array.isArray(p) && p.length === 2 && p.every((x) => typeof x === 'number' && Number.isFinite(x) && Math.abs(x) <= COORDENADA_MAX_MM),
    )
  )
    return MOTIVOS_BOCETO.puntos;
  const pts = contorno as P2[];
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!;
    const b = pts[(i + 1) % pts.length]!;
    area += a[0] * b[1] - b[0] * a[1];
  }
  if (Math.abs(area) / 2 < 1) return MOTIVOS_BOCETO.sinArea;
  if (contornoSeCruza(pts)) return MOTIVOS_BOCETO.seCruza;
  return null;
}

/**
 * `OperacionBoceto` del contrato (criterio 14): el contorno de la vista exacta se extruye (unión) o corta (resta) `profundidadMm` desde el plano de la pieza
 * más cercano a la cámara. Si no sirve, el motivo (del contorno, del pedido o de la booleana) y la malla queda como estaba. Pura.
 */
export const boceto: OperacionBoceto = (malla: MallaPieza, pedido: PedidoBocetoConAtravesar): ResultadoOperacion => {
  const ejes = EJES_VISTA_BOCETO[pedido?.vista];
  if (!ejes) return { ok: false, motivo: MOTIVOS_BOCETO.vista };
  if (pedido.modo !== 'extruir' && pedido.modo !== 'cortar') return { ok: false, motivo: MOTIVOS_BOCETO.modo };
  const problema = problemaDeContorno(pedido.contornoMm);
  if (problema) return { ok: false, motivo: problema };
  const prof = pedido.profundidadMm;
  if (!(typeof prof === 'number' && Number.isSafeInteger(prof) && prof > 0 && prof <= 2 * COORDENADA_MAX_MM))
    return { ok: false, motivo: MOTIVOS_BOCETO.profundidad };
  if (pedido.atravesar && pedido.modo === 'extruir') return { ok: false, motivo: MOTIVOS_BOCETO.atravesarExtruir };

  // El plano de la pieza más cercano a la cámara (por su caja) y el más lejano.
  const caja = cajaDeMalla(malla)!;
  let cerca = -Infinity;
  let lejos = Infinity;
  for (let i = 0; i < 8; i++) {
    const p: Vec3 = [i & 1 ? caja.max[0] : caja.min[0], i & 2 ? caja.max[1] : caja.min[1], i & 4 ? caja.max[2] : caja.min[2]];
    cerca = Math.max(cerca, dot(p, ejes.n));
    lejos = Math.min(lejos, dot(p, ejes.n));
  }
  const vista = pedido.vista;
  if (pedido.modo === 'extruir') {
    const base = pedido.contornoMm.map((uv) => puntoDeBoceto(vista, uv, cerca - 1));
    return booleanaConSolido(malla, 'unir', prismaPoligonos(base, mul(ejes.n, prof + 1)));
  }
  const hondo = pedido.atravesar ? cerca - lejos + 2 : prof + 1;
  const base = pedido.contornoMm.map((uv) => puntoDeBoceto(vista, uv, cerca + 1));
  return booleanaConSolido(malla, 'restar', prismaPoligonos(base, mul(ejes.n, -hondo)));
};
