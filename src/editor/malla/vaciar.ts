// Nodo `operaciones-cad` (D-198, F23 · BL-T23-OPERAR): vaciar una pieza (*shell*), del lado del editor: qué caras están abiertas, el grueso de la pared con su tope y la
// pieza que sale, con el choque hueco. La geometría es de `src/catalogo/malla/operaciones/vaciar.ts`. No toca el grafo ni sabe de la pantalla. Puro.
import type { DefinicionPieza } from '../../contratos/catalogo';
import type { Uid, Vec3 } from '../../contratos/comunes';
import type { IdCara, MallaPieza } from '../../contratos/malla';
import { cajaDeMalla } from '../../contratos/malla';
import type { OperacionPaso } from '../../contratos/pasos';
import { pasosDePieza } from '../../contratos/pasos';
import type { PiezaColocada } from '../../contratos/vehiculo';
import { aMalla } from '../../catalogo/malla';
import { ESPESOR_MIN_MM, MOTIVOS_VACIAR, convexosDeVaciado, espesorMaximo, vaciar, type PedidoVaciar } from '../../catalogo/malla/operaciones/vaciar';
import { carasPlanas, puntoDeCara, type CaraDePieza } from '../../catalogo/malla/rasgos';
import { conMedida } from '../../historial/nombres';
import { direccionEnVehiculo } from '../dibujo/marco';
import { conConvexosPuestos, type ResultadoPiezaOperada } from './girar';
import { moldearPieza } from './index';

export { ESPESOR_MIN_MM };

export type LadoPieza = 'arriba' | 'abajo' | 'izquierda' | 'derecha' | 'frente' | 'atras';
/** Los seis lados, como se ven en el vehículo (X a la izquierda, Y arriba, Z adelante). */
export const LADOS_PIEZA: readonly { id: LadoPieza; nombre: string; hacia: Vec3 }[] = [
  { id: 'arriba', nombre: 'Arriba', hacia: [0, 1, 0] },
  { id: 'abajo', nombre: 'Abajo', hacia: [0, -1, 0] },
  { id: 'derecha', nombre: 'Derecha', hacia: [-1, 0, 0] },
  { id: 'izquierda', nombre: 'Izquierda', hacia: [1, 0, 0] },
  { id: 'frente', nombre: 'Frente', hacia: [0, 0, 1] },
  { id: 'atras', nombre: 'Atrás', hacia: [0, 0, -1] },
];

export interface EstadoVaciar {
  uid: Uid;
  /** La malla maciza, de la que parte. */
  base: MallaPieza;
  /** Sus caras, cada una entera aunque la malla la tenga partida. */
  caras: CaraDePieza[];
  /** Los índices de `caras` abiertos. */
  abiertas: number[];
  espesorMm: number;
  /** Lo más gruesa que puede ser la pared con esas caras abiertas. */
  maximoMm: number;
  /** Ya tiene dibujos: si no se puede, es por el orden. */
  conDibujos?: true;
}

/** La cara plana que da a cada lado de la pieza: la más grande de las que miran hacia ahí. Pura. */
export function carasPorLado(p: PiezaColocada, caras: readonly CaraDePieza[]): Partial<Record<LadoPieza, number>> {
  const r: Partial<Record<LadoPieza, number>> = {};
  for (const { id, hacia } of LADOS_PIEZA) {
    // `carasPlanas` las da de la más grande a la más chica.
    const i = caras.findIndex((c) => direccionEnVehiculo(p, c.plano.normal).reduce((s, x, k) => s + x * hacia[k]!, 0) > 0.95);
    if (i >= 0) r[id] = i;
  }
  return r;
}

/** La pared de partida: la décima parte del lado más chico, de 2 mm en adelante. Pura. */
export function paredInicialMm(m: MallaPieza): number {
  const c = cajaDeMalla(m);
  if (!c) return ESPESOR_MIN_MM;
  return Math.max(ESPESOR_MIN_MM, Math.round(Math.min(...c.max.map((x, k) => x - c.min[k]!)) / 10));
}

const idsDe = (caras: readonly CaraDePieza[], abiertas: readonly number[]): IdCara[] => abiertas.map((i) => caras[i]!.caras[0]!);

/** Empieza a vaciar una pieza, con la cara de arriba abierta (o la más grande, si arriba no tiene una), o dice por qué no se puede. Pura. */
export function empezarVaciar(p: PiezaColocada, def: DefinicionPieza | undefined): { ok: true; estado: EstadoVaciar } | { ok: false; motivo: string } {
  const b = aMalla(p, def);
  if (!b.ok) return { ok: false, motivo: b.motivo };
  const caras = carasPlanas(b.malla);
  if (!caras.length) return { ok: false, motivo: 'Esta pieza no tiene ninguna cara plana que abrir.' };
  const arriba = carasPorLado(p, caras).arriba;
  const probar = [...new Set([...(arriba === undefined ? [] : [arriba]), ...caras.slice(0, 6).map((_, i) => i)])];
  for (const i of probar) {
    const maximoMm = espesorMaximo(b.malla, idsDe(caras, [i]));
    if (maximoMm !== null) return { ok: true, estado: { uid: p.uid, base: b.malla, caras, abiertas: [i], espesorMm: Math.min(maximoMm, paredInicialMm(b.malla)), maximoMm, ...(tallada(p) ? { conDibujos: true as const } : {}) } };
  }
  return { ok: false, motivo: tallada(p) ? VACIA_PRIMERO : 'Esta pieza es muy fina o tiene una forma que no se puede vaciar.' };
}

/** Lo que falla no es la pieza sino el orden: maciza y sin dibujos sí se vacía. */
export const VACIA_PRIMERO = 'Vacía primero y haz los agujeros después: con estos dibujos, la pared no cierra.';
const tallada = (p: PiezaColocada) => (pasosDePieza(p)?.lista ?? []).some((x) => x.tipo === 'dibujo');

export type ResultadoCara = { ok: true; estado: EstadoVaciar; aviso?: string } | { ok: false; id: 'ultima' | 'abierta' | 'forma'; motivo: string };

/** Abre una cara, o la cierra si estaba abierta. Si con ella la pared no cabe, la pared baja a su tope y lo dice. Pura. */
export function tocarCara(e: EstadoVaciar, i: number): ResultadoCara {
  if (!e.caras[i]) return { ok: false, id: 'forma', motivo: 'Esa cara es curva: abre una plana.' };
  const abiertas = e.abiertas.includes(i) ? e.abiertas.filter((x) => x !== i) : [...e.abiertas, i];
  if (!abiertas.length) return { ok: false, id: 'abierta', motivo: 'Deja al menos una cara abierta: un hueco cerrado del todo no se puede hacer.' };
  if (abiertas.length >= e.caras.length && sonTodas(e, abiertas)) return { ok: false, id: 'ultima', motivo: 'Deja al menos una cara cerrada.' };
  const maximoMm = espesorMaximo(e.base, idsDe(e.caras, abiertas));
  if (maximoMm === null) return { ok: false, id: 'forma', motivo: e.conDibujos ? `Por esas caras no se puede. ${VACIA_PRIMERO}` : 'Por esas caras no se puede: la pieza quedaría en trozos o sin pared.' };
  const espesorMm = Math.min(e.espesorMm, maximoMm);
  return { ok: true, estado: { ...e, abiertas, maximoMm, espesorMm }, ...(espesorMm < e.espesorMm ? { aviso: textoTope(maximoMm) } : {}) };
}

/** ¿Las abiertas son toda la superficie? Una pieza con partes curvas siempre tiene algo cerrado. */
const sonTodas = (e: EstadoVaciar, abiertas: readonly number[]) => abiertas.reduce((s, i) => s + e.caras[i]!.caras.length, 0) >= e.base.caras.length;

export const textoTope = (maximoMm: number) => `Con estas caras, la pared llega hasta ${maximoMm} mm.`;

/** La pared en mm enteros, de 2 al tope; dice si hubo que recortarla. Pura. */
export function ponerPared(e: EstadoVaciar, mm: number): { estado: EstadoVaciar; aviso?: string } {
  const pedido = Math.round(mm);
  const espesorMm = Math.min(e.maximoMm, Math.max(ESPESOR_MIN_MM, pedido));
  const aviso = pedido > e.maximoMm ? textoTope(e.maximoMm) : pedido < ESPESOR_MIN_MM ? `La pared va de ${ESPESOR_MIN_MM} mm en adelante.` : undefined;
  return { estado: { ...e, espesorMm }, ...(aviso ? { aviso } : {}) };
}

const pedidoDe = (e: EstadoVaciar): PedidoVaciar => ({ abiertas: idsDe(e.caras, e.abiertas), espesorMm: e.espesorMm });

/** La pieza vaciada. Con `conChoque`, además su choque pared por pared (al aplicar): si no, chocaría como maciza. Pura. */
export function piezaVaciada(p: PiezaColocada, def: DefinicionPieza | undefined, e: EstadoVaciar, conChoque = false): ResultadoPiezaOperada {
  const pedido = pedidoDe(e);
  const r = moldearPieza(p, def, () => vaciar(e.base, pedido));
  if (!r.ok) return { ok: false, motivo: r.motivo === MOTIVOS_VACIAR.todas ? 'Deja al menos una cara cerrada.' : `${r.motivo[0]!.toUpperCase()}${r.motivo.slice(1)}.` };
  if (conChoque) r.pieza.malla = conConvexosPuestos(r.pieza.malla!, convexosDeVaciado(e.base, pedido, r.pieza.malla!));
  return { ok: true, pieza: r.pieza, pasoAMalla: r.pasoAMalla, avisos: r.avisos };
}

/** Los parámetros del paso, como los pide `src/contratos/pasos.ts`: cada cara abierta con su centro, hacia dónde mira y su id. Pura. */
export function pasoDeVaciar(e: EstadoVaciar): Extract<OperacionPaso, { tipo: 'vaciar' }> {
  return {
    tipo: 'vaciar',
    espesorMm: e.espesorMm,
    abiertas: e.abiertas.map((i) => {
      const { plano, caras } = e.caras[i]!;
      return { clase: 'cara' as const, puntoMm: puntoDeCara(plano, [0, 0], 0), direccion: [...plano.normal] as Vec3, caraMalla: caras[0]! };
    }),
  };
}

export const nombrePasoVaciar = (e: Pick<EstadoVaciar, 'espesorMm'>) => conMedida('Vaciar, pared', e.espesorMm, 'mm');
