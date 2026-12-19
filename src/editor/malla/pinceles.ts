// Nodo `pinceles-esculpido` (F11 · BL-T11-PINCELES, D-98, D-100) del lado del editor: un trazo de pincel sobre una pieza del grafo, de empezar a soltar.
// - Empezar: pasa la pieza a malla si hace falta (aviso una vez, BL-P9 `Malla.md`), arma la vecindad y la grilla una vez y, con el espejo encendido (D-92),
//   suma la gemela (mismo trazo en su marco local: su marca `espejada` ya refleja X) o, si la pieza cruza X = 0, el reflejo del pincel sobre ella misma.
// - Mover: un paso por cuadro (`pasoPincelVarios`), en decimales, sin tocar el grafo ni la física.
// - Soltar: redondea al mm, valida y, si algo queda mal (caras cruzadas), el trazo entero se deshace con aviso; si no, pide los convexos UNA vez (la gemela,
//   con la misma malla, los reusa) y devuelve el grafo nuevo, que quien llama aplica con un solo `ModeloVehiculo.aplicarCambio`: un paso de deshacer.
// - Si el dedo sale del área o la pestaña pierde el foco, quien llama suelta igual (`soltarTrazo`).
// - «Afinar» (`afinarPieza`): subdivide con `subdividir` de `operaciones-malla` (BL-T11-OPS-B); mientras no esté, no se aplica y dice por qué.
// Puro: recibe el grafo y devuelve uno nuevo.
import { cuaternionDe } from '../../vehiculo/geometria';
import type { BuscarDef } from '../../vehiculo/geometria';
import { Quaternion, Vector3 } from 'three';
import { aMalla, densidadDeMallaKgM3 } from '../../catalogo/malla';
import {
  afinarMalla,
  avisoTrazoDeshecho,
  ayudaPincel,
  mallaEnTrazo,
  nuevaCopiaTrazo,
  ofreceAfinar,
  pasoPincelVarios,
  terminarTrazoCon,
} from '../../catalogo/malla/deformar/pinceles';
import type { Uid, Vec3 } from '../../contratos/comunes';
import type { AjustePincel, CopiaTrazo, GrillaEspacial, MallaPieza, OperacionSubdividir, VecindadMalla } from '../../contratos/malla';
import { masaMallaKg, MM_POR_M, triangulosDeMalla } from '../../contratos/malla';
import { TOPE_TRIANGULOS_MALLA } from '../../catalogo/malla/nucleo/topes';
import type { ResultadoOperacion, VerticeMm } from '../../contratos/malla';
import type { GrafoVehiculo, PiezaColocada } from '../../contratos/vehiculo';
import { moldearPieza } from './index';
import { subdividir } from '../../catalogo/malla/operaciones/poligonal';

/** La operación `subdividir` de `operaciones-malla` (BL-T11-OPS-B) que usa «Afinar»: parte en cuatro los triángulos bajo el pincel (BL-T11-HOJAS). */
export const SUBDIVIDIR_PINCEL: OperacionSubdividir | null = (malla, pedido) => subdividir(malla, pedido);

/** Una pieza cruza el plano X = 0 si su malla entra más que esto del otro lado, en mm (como `MARGEN_PLANO_M` de `simetria.ts`). */
export const MARGEN_PLANO_MM = 10;

/** La pose de una pieza que hace falta para reflejar el pincel. */
type Pose = Pick<PiezaColocada, 'posicion' | 'rotacion' | 'espejada'>;

/** Una pieza que recibe el trazo. */
export interface ObjetivoTrazo {
  uid: Uid;
  /** La malla de antes del trazo (la de la pieza, o la recién pasada a malla). */
  malla: MallaPieza;
  /** Este trazo la pasa a malla (deshacerlo la devuelve de fábrica). */
  pasoAMalla: boolean;
  ayuda: { vecindad: VecindadMalla; grilla: GrillaEspacial };
  copia: CopiaTrazo;
  /** Con el espejo, la pieza cruza X = 0 y no tiene gemela: el pincel se refleja sobre ella misma. */
  reflejarEnSi: boolean;
  pose: Pose;
  /** Lo que dijo el paso a malla (vacío si ya tenía malla). */
  avisos: string[];
}

/** Un trazo en curso: vive solo mientras se traza (no va al grafo ni al plano). */
export interface EstadoTrazo {
  /** El número del trazo para la lectura y el aviso («Trazo 3 · Empujar…», «Se deshizo el trazo 4…»). */
  numero: number;
  ajuste: AjustePincel;
  /** La pieza tocada primero; después, su gemela si el espejo está encendido. */
  objetivos: ObjetivoTrazo[];
  /** Lo que se dice al empezar (el paso a malla, una vez). */
  avisos: string[];
}

function objetivo(p: PiezaColocada, def: BuscarDef, reflejarEnSi: boolean): ObjetivoTrazo | { ok: false; motivo: string } {
  const r = aMalla(p, def(p.tipo));
  if (!r.ok) return { ok: false, motivo: r.motivo };
  return {
    uid: p.uid,
    malla: r.malla,
    pasoAMalla: r.pasoAMalla === true,
    ayuda: ayudaPincel(r.malla),
    copia: nuevaCopiaTrazo(p.uid),
    reflejarEnSi,
    pose: { posicion: [...p.posicion], rotacion: [...p.rotacion], ...(p.espejada ? { espejada: true as const } : {}) },
    avisos: [...(r.avisos ?? [])],
  };
}

/** Un punto del marco local de la pieza (mm) en el marco del vehículo (mm), con su marca `espejada`. Pura. */
export function localAVehiculoMm(pose: Pose, pMm: Vec3, esDireccion = false): Vec3 {
  const v = new Vector3(pose.espejada ? -pMm[0] : pMm[0], pMm[1], pMm[2]).applyQuaternion(cuaternionDe(pose.rotacion));
  if (!esDireccion) v.add(new Vector3(pose.posicion[0] * MM_POR_M, pose.posicion[1] * MM_POR_M, pose.posicion[2] * MM_POR_M));
  return [v.x, v.y, v.z];
}

/** Un punto del marco del vehículo (mm) en el marco local de la pieza (mm). Pura. */
export function vehiculoALocalMm(pose: Pose, pMm: Vec3, esDireccion = false): Vec3 {
  const v = new Vector3(pMm[0], pMm[1], pMm[2]);
  if (!esDireccion) v.sub(new Vector3(pose.posicion[0] * MM_POR_M, pose.posicion[1] * MM_POR_M, pose.posicion[2] * MM_POR_M));
  v.applyQuaternion(new Quaternion().copy(cuaternionDe(pose.rotacion)).invert());
  return [pose.espejada ? -v.x : v.x, v.y, v.z];
}

/** El pincel reflejado en X = 0 del vehículo, en el marco local de la misma pieza (punto y normal). Pura. */
export function reflejarSobreEnPieza(pose: Pose, sobre: { puntoMm: Vec3; normal: Vec3 }): { puntoMm: Vec3; normal: Vec3 } {
  const p = localAVehiculoMm(pose, sobre.puntoMm);
  const n = localAVehiculoMm(pose, sobre.normal, true);
  return { puntoMm: vehiculoALocalMm(pose, [-p[0], p[1], p[2]]), normal: vehiculoALocalMm(pose, [-n[0], n[1], n[2]], true) };
}

/** ¿Cruza la malla de la pieza el plano X = 0 del vehículo (más que `MARGEN_PLANO_MM` de cada lado)? Pura. */
export function mallaCruzaPlanoCentral(malla: MallaPieza, pose: Pose): boolean {
  let min = Infinity;
  let max = -Infinity;
  for (const v of malla.vertices) {
    const x = localAVehiculoMm(pose, v.p)[0];
    min = Math.min(min, x);
    max = Math.max(max, x);
  }
  return min < -MARGEN_PLANO_MM && max > MARGEN_PLANO_MM;
}

/**
 * Empieza un trazo sobre la pieza `uid`. Con `ajuste.espejo`, suma su gemela (si existe) o el reflejo sobre sí misma (si cruza X = 0). Una pieza que no
 * pasa a malla (una rueda, un motor) no se pinta: motivo. No cambia el grafo. Pura.
 */
export function empezarTrazo(grafo: GrafoVehiculo, def: BuscarDef, uid: Uid, ajuste: AjustePincel, numero = 1): { ok: true; estado: EstadoTrazo } | { ok: false; motivo: string } {
  const p = grafo.piezas.find((x) => x.uid === uid);
  if (!p) return { ok: false, motivo: 'la pieza ya no está' };
  if (!(ajuste.radioMm > 0)) return { ok: false, motivo: 'el radio del pincel tiene que ser mayor que 0 mm' };
  const o = objetivo(p, def, false);
  if ('ok' in o) return o;
  const objetivos: ObjetivoTrazo[] = [o];
  if (ajuste.espejo) {
    const gem = p.gemela ? grafo.piezas.find((x) => x.uid === p.gemela) : undefined;
    if (gem) {
      const og = objetivo(gem, def, false);
      if ('ok' in og) return { ok: false, motivo: `la gemela no se puede pintar: ${og.motivo}` };
      objetivos.push(og);
    } else if (mallaCruzaPlanoCentral(o.malla, o.pose)) o.reflejarEnSi = true;
  }
  const avisos = [...new Set(objetivos.flatMap((x) => x.avisos))];
  return { ok: true, estado: { numero, ajuste: { ...ajuste }, objetivos, avisos } };
}

/**
 * Un cuadro del trazo: el pincel sobre el punto `sobre` de la superficie de la pieza tocada (marco local, mm, con su normal). La gemela recibe el mismo
 * punto en su marco (reflejado por su marca); la pieza que cruza X = 0, también el reflejo. Devuelve el estado nuevo. Pura.
 */
export function moverTrazo(estado: EstadoTrazo, sobre: { puntoMm: Vec3; normal: Vec3 }): EstadoTrazo {
  const objetivos = estado.objetivos.map((o) => {
    const sobres = o.reflejarEnSi ? [sobre, reflejarSobreEnPieza(o.pose, sobre)] : [sobre];
    return { ...o, copia: pasoPincelVarios(o.copia, o.malla, o.ayuda, estado.ajuste, sobres) };
  });
  return { ...estado, objetivos };
}

/** Las mallas tal como se ven durante el trazo, por pieza (para dibujar la huella; decimales, sin validar). Pura. */
export function mallasEnTrazo(estado: EstadoTrazo): Map<Uid, MallaPieza> {
  return new Map(estado.objetivos.map((o) => [o.uid, mallaEnTrazo(o.malla, o.copia)]));
}

/** La masa de una pieza antes y después del trazo (kg), para «Masa 18,2 → 18,6 kg ▲». null si su material no tiene densidad. */
export interface MasaTrazo {
  uid: Uid;
  antesKg: number | null;
  despuesKg: number | null;
}

export type ResultadoSoltar =
  | {
      ok: true;
      /** El grafo con las mallas nuevas (aplicarlo con UN `aplicarCambio`: un paso de deshacer). Igual al de entrada si el trazo no movió nada. */
      grafo: GrafoVehiculo;
      /** ¿Cambió algo? Sin cambio, no hace falta un paso de deshacer. */
      cambio: boolean;
      piezas: Uid[];
      masas: MasaTrazo[];
      avisos: string[];
      /** Lectura de la hoja: «Trazo 3 · Empujar · 60 mm · 40 %». */
      lectura: string;
    }
  | {
      ok: false;
      /** El trazo se deshizo: el grafo de entrada, sin cambios. */
      grafo: GrafoVehiculo;
      motivo: string;
      /** «Se deshizo el trazo 4: dejaba caras cruzadas. Pasa más suave…» */
      aviso: string;
      /** «Trazo 4 deshecho · caras cruzadas». */
      lectura: string;
    };

const NOMBRE_PINCEL: Record<AjustePincel['tipo'], string> = { empujar: 'Empujar', tirar: 'Tirar', suavizar: 'Suavizar', aplanar: 'Aplanar' };

/** La lectura de un trazo para la hoja (BL-P9 `Pinceles.md` PI1). Pura. */
export function lecturaTrazo(numero: number, ajuste: AjustePincel): string {
  return `Trazo ${numero} · ${NOMBRE_PINCEL[ajuste.tipo]} · ${Math.round(ajuste.radioMm)} mm · ${Math.round(ajuste.fuerza * 100)} %`;
}

const mismaForma = (a: MallaPieza, b: MallaPieza) => JSON.stringify([a.vertices, a.caras]) === JSON.stringify([b.vertices, b.caras]);

/**
 * Suelta el trazo (o termina porque el dedo salió del área o la pestaña perdió el foco): redondea al mm, valida cada pieza tocada y, si alguna queda mal,
 * deshace el trazo entero con su aviso. Si todo vale, pide los convexos con `conConvexos` una vez por forma distinta (la gemela con la misma malla los
 * reusa) y devuelve el grafo nuevo. Sin `conConvexos`, las mallas quedan sin convexos (los calcula quien arma la física, `convexosDeMalla`). Pura si
 * `conConvexos` lo es.
 */
export function soltarTrazo(
  grafo: GrafoVehiculo,
  def: BuscarDef,
  estado: EstadoTrazo,
  opciones: { conConvexos?: (m: MallaPieza) => MallaPieza; topeTriangulos?: number } = {},
): ResultadoSoltar {
  const nuevas: { o: ObjetivoTrazo; malla: MallaPieza }[] = [];
  for (const o of estado.objetivos) {
    const r = terminarTrazoCon(o.malla, o.copia, opciones.topeTriangulos !== undefined ? { topeTriangulos: opciones.topeTriangulos } : {});
    if (!r.ok) {
      const corto = r.problema === 'cruzada' ? 'caras cruzadas' : r.motivo;
      return { ok: false, grafo, motivo: r.motivo, aviso: avisoTrazoDeshecho(estado.numero, r.motivo), lectura: `Trazo ${estado.numero} deshecho · ${corto}` };
    }
    nuevas.push({ o, malla: r.malla });
  }
  const lectura = lecturaTrazo(estado.numero, estado.ajuste);
  if (estado.objetivos.every((o) => o.copia.movidos.size === 0)) return { ok: true, grafo, cambio: false, piezas: [], masas: [], avisos: [], lectura };

  // Convexos: una vez por forma.
  const hechas: MallaPieza[] = [];
  const conConvexos = (m: MallaPieza): MallaPieza => {
    if (!opciones.conConvexos) return m;
    const igual = hechas.find((h) => mismaForma(h, m));
    if (igual) {
      const out: MallaPieza = { ...m };
      if (igual.convexos) out.convexos = structuredClone(igual.convexos);
      if (igual.choqueAproximado) out.choqueAproximado = true;
      return out;
    }
    const c = opciones.conConvexos(m);
    hechas.push(c);
    return c;
  };

  const g = structuredClone(grafo);
  const masas: MasaTrazo[] = [];
  for (const { o, malla } of nuevas) {
    const p = g.piezas.find((x) => x.uid === o.uid);
    if (!p) continue;
    const d = def(p.tipo);
    const densidad = d ? densidadDeMallaKgM3(d, p) : null;
    masas.push({ uid: o.uid, antesKg: densidad === null ? null : masaMallaKg(o.malla, densidad), despuesKg: densidad === null ? null : masaMallaKg(malla, densidad) });
    p.malla = conConvexos(malla);
  }
  return { ok: true, grafo: g, cambio: true, piezas: nuevas.map((n) => n.o.uid), masas, avisos: [...estado.avisos], lectura };
}

/** ¿Ofrece el pincel «Afinar» sobre este punto de la pieza tocada? (la arista más larga bajo el pincel pasa de la mitad del radio, D-100). Pura. */
export function pincelOfreceAfinar(estado: EstadoTrazo, puntoMm: Vec3): boolean {
  const o = estado.objetivos[0];
  return !!o && ofreceAfinar(o.malla, o.ayuda, puntoMm, estado.ajuste.radioMm);
}

/**
 * «Afinar» (D-100) sobre la pieza `uid` (y su gemela con el espejo): subdivide las caras bajo el pincel (todas si no se da el punto) hasta aristas de un
 * tercio del radio, por `moldearPieza` (pasa a malla si hace falta y valida). Sin `subdividir` (hoy, `SUBDIVIDIR_PINCEL` es null), no se aplica: «sin
 * subdividir todavía». Si pasaría el tope de triángulos, no se aplica y lo dice con la cifra. Un paso de deshacer con `aplicarCambio`. Pura.
 */
export function afinarPieza(
  grafo: GrafoVehiculo,
  def: BuscarDef,
  uid: Uid,
  pedido: { radioMm: number; puntoMm?: Vec3; espejo?: boolean },
  subdividir: OperacionSubdividir | null = SUBDIVIDIR_PINCEL,
  opciones: { topeTriangulos?: number } = {},
): { ok: true; grafo: GrafoVehiculo; avisos: string[]; piezas: Uid[] } | { ok: false; motivo: string } {
  const p = grafo.piezas.find((x) => x.uid === uid);
  if (!p) return { ok: false, motivo: 'la pieza ya no está' };
  const uids = [uid];
  if (pedido.espejo && p.gemela && grafo.piezas.some((x) => x.uid === p.gemela)) uids.push(p.gemela);
  const g = structuredClone(grafo);
  const avisos: string[] = [];
  for (const u of uids) {
    const pieza = g.piezas.find((x) => x.uid === u)!;
    const r = moldearPieza(
      pieza,
      def(pieza.tipo),
      (m) => (pedido.puntoMm ? afinarBajoPincel(m, pedido.puntoMm, pedido.radioMm, subdividir, opciones.topeTriangulos) : afinarMalla(m, { radioMm: pedido.radioMm }, subdividir, opciones.topeTriangulos)),
      opciones,
    );
    if (!r.ok) return { ok: false, motivo: r.motivo };
    Object.assign(pieza, r.pieza);
    for (const a of r.avisos) if (!avisos.includes(a)) avisos.push(a);
  }
  return { ok: true, grafo: g, avisos, piezas: uids };
}

// — «Afinar» solo bajo el pincel (BL-VR-17, desvío D3 de `Pinceles.md` v1.1) —

/** Pasadas gruesas como mucho: una cara de 1 000 mm baja a 31 mm en cinco. */
const PASADAS_GRUESAS_MAX = 8;

/** Distancia (mm) de un punto a un triángulo. Pura. */
function distanciaATriangulo(p: Vec3, a: Vec3, b: Vec3, c: Vec3): number {
  const sub = (u: Vec3, v: Vec3): Vec3 => [u[0] - v[0], u[1] - v[1], u[2] - v[2]];
  const dot = (u: Vec3, v: Vec3) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  const ab = sub(b, a), ac = sub(c, a), ap = sub(p, a);
  const d1 = dot(ab, ap), d2 = dot(ac, ap);
  const en = (q: Vec3) => Math.hypot(...sub(p, q));
  if (d1 <= 0 && d2 <= 0) return en(a);
  const bp = sub(p, b), d3 = dot(ab, bp), d4 = dot(ac, bp);
  if (d3 >= 0 && d4 <= d3) return en(b);
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) { const t = d1 / (d1 - d3); return en([a[0] + ab[0] * t, a[1] + ab[1] * t, a[2] + ab[2] * t]); }
  const cp = sub(p, c), d5 = dot(ab, cp), d6 = dot(ac, cp);
  if (d6 >= 0 && d5 <= d6) return en(c);
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) { const t = d2 / (d2 - d6); return en([a[0] + ac[0] * t, a[1] + ac[1] * t, a[2] + ac[2] * t]); }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    const t = (d4 - d3) / (d4 - d3 + (d5 - d6));
    return en([b[0] + (c[0] - b[0]) * t, b[1] + (c[1] - b[1]) * t, b[2] + (c[2] - b[2]) * t]);
  }
  const den = 1 / (va + vb + vc), v = vb * den, w = vc * den;
  return en([a[0] + ab[0] * v + ac[0] * w, a[1] + ab[1] * v + ac[1] * w, a[2] + ab[2] * v + ac[2] * w]);
}

/**
 * Las caras que toca el pincel: las que tienen algún punto (no solo un vértice) a menos del radio del toque. Así una cara grande de fábrica cuenta aunque
 * ningún vértice caiga dentro (`carasBajoPincel` del catálogo solo mira vértices). Pura.
 */
export function carasTocadasPorPincel(malla: MallaPieza, puntoMm: Vec3, radioMm: number): number[] {
  const pos = new Map<number, VerticeMm>(malla.vertices.map((v) => [v.id, v.p]));
  const out: number[] = [];
  for (const c of malla.caras) {
    const ps = c.v.map((id) => pos.get(id) as Vec3);
    for (let i = 1; i + 1 < ps.length; i++)
      if (distanciaATriangulo(puntoMm, ps[0]!, ps[i]!, ps[i + 1]!) <= radioMm) {
        out.push(c.id);
        break;
      }
  }
  return out;
}

/** Las caras dadas más su anillo de vecinas (las que comparten una arista con alguna). Pura. */
export function conAnilloDeVecinas(malla: MallaPieza, caras: number[]): number[] {
  const porArista = new Map<string, number[]>();
  const clave = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`);
  for (const c of malla.caras) for (let i = 0; i < c.v.length; i++) {
    const k = clave(c.v[i]!, c.v[(i + 1) % c.v.length]!);
    const l = porArista.get(k);
    if (l) l.push(c.id);
    else porArista.set(k, [c.id]);
  }
  const elegidas = new Set(caras);
  const out = new Set(caras);
  for (const c of malla.caras) if (elegidas.has(c.id))
    for (let i = 0; i < c.v.length; i++) for (const v of porArista.get(clave(c.v[i]!, c.v[(i + 1) % c.v.length]!)) ?? []) out.add(v);
  return [...out].sort((a, b) => a - b);
}

/** La arista más larga (mm) de las caras dadas. Pura. */
function aristaMasLarga(malla: MallaPieza, caras: number[]): number {
  const pos = new Map<number, VerticeMm>(malla.vertices.map((v) => [v.id, v.p]));
  const set = new Set(caras);
  let max = 0;
  for (const c of malla.caras) if (set.has(c.id))
    for (let i = 0; i < c.v.length; i++) {
      const a = pos.get(c.v[i]!)!, b = pos.get(c.v[(i + 1) % c.v.length]!)!;
      max = Math.max(max, Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]));
    }
  return max;
}

/**
 * «Afinar» solo bajo el pincel (D-100, BL-VR-17): mientras las caras que toca el pincel sean más grandes que el radio, las parte una vez (con su anillo de
 * vecinas, para que el paso de grande a fino sea gradual; `subdividir` ya pone el punto medio en el borde de las que no se eligen, así que no hay grietas) y
 * vuelve a mirar cuáles toca; al final, `afinarMalla` sobre las caras que toca, hasta un tercio del radio. Las caras lejos del pincel quedan como estaban.
 * Si pasaría el tope de triángulos, no se aplica y lo dice con la cifra, como antes. Pura.
 */
export function afinarBajoPincel(
  malla: MallaPieza,
  puntoMm: Vec3,
  radioMm: number,
  subdividir: OperacionSubdividir | null,
  topeTriangulos: number = TOPE_TRIANGULOS_MALLA,
): ResultadoOperacion {
  if (!subdividir || !(radioMm > 0)) return afinarMalla(malla, { radioMm }, subdividir, topeTriangulos);
  let m = malla;
  for (let k = 0; k < PASADAS_GRUESAS_MAX; k++) {
    const tocadas = carasTocadasPorPincel(m, puntoMm, radioMm);
    if (tocadas.length === 0 || aristaMasLarga(m, tocadas) <= radioMm) break;
    const r = subdividir(structuredClone(m), { caras: conAnilloDeVecinas(m, tocadas) });
    if (!r.ok) return r;
    const t = triangulosDeMalla(r.malla);
    if (t > topeTriangulos) return { ok: false, motivo: `Afinar pasaría el tope: ${t} triángulos de ${topeTriangulos}`, problema: 'tope', codigo: 'no-cabe' };
    m = r.malla;
  }
  const tocadas = carasTocadasPorPincel(m, puntoMm, radioMm);
  if (tocadas.length === 0) return afinarMalla(m, { radioMm }, subdividir, topeTriangulos);
  return afinarMalla(m, { radioMm, caras: tocadas }, subdividir, topeTriangulos);
}
