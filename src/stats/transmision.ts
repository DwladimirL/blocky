// Nodo `calculo-stats`, parte de la transmisión armada (F19, D-6, D-180): par en las ruedas y velocidad por marcha, y la pieza que limita, sin simular. Si falta una pieza, «—» con cuál. Puro.
import type { Uid } from '../contratos/comunes';
import { hojaTransmision, type HojaTransmision } from '../contratos/stats';
import { piezaQueLimita, REVERSA, type FaltaGiro, type TelemetriaTransmision, type UsoPieza } from '../contratos/transmision';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import { alcancesDelVehiculo, arbolesDeGiro, estimarTransmision, MOTIVO_TIRA_DE_UN_LADO, tiraDeUnLado, type TransmisionEstimada } from '../transmision';
import type { BuscarDef } from '../vehiculo/geometria';
import { vehiculoUnido } from '../vehiculo/unido';

/** Las cifras de la transmisión de un motor. */
export interface CifrasTransmision {
  motor: Uid;
  hoja: HojaTransmision;
  /** La pieza que va más cerca de lo que aguanta en lo peor que le toca; null si el camino no llega a las ruedas. */
  limita: UsoPieza | null;
  usos: UsoPieza[];
  falta: FaltaGiro | null;
}

/** Las de todos los motores del vehículo con transmisión armada; vacío si no hay ninguna. Lo suelto no cuenta, pero lo que corta el camino se dice con todas las piezas a la vista. */
export function cifrasTransmision(completo: GrafoVehiculo, def: BuscarDef): CifrasTransmision[] {
  const enteros = arbolesDeGiro(completo, def);
  if (enteros.length === 0) return [];
  const grafo = vehiculoUnido(completo, def);
  return arbolesDeGiro(grafo, def).map((unido) => {
    const entero = enteros.find((a) => a.motor === unido.motor);
    const arbol = entero?.falta ? entero : unido;
    const { marchas, usos } = estimarTransmision(arbol, completo, def);
    const alcance = alcancesDelVehiculo(completo, def).get(arbol.motor);
    const ladeado = tiraDeUnLado(arbol, grafo, def) !== null;
    const filas = marchas.map((m) => ({ marcha: m.marcha, relacion: m.relacion, parRuedasNm: m.parRuedasNm, kmh: m.velocidadMs === null || ladeado ? null : (alcance?.marchas.find((x) => x.marcha === m.marcha)?.velocidadMs ?? m.velocidadMs) * 3.6 }));
    return { motor: arbol.motor, hoja: hojaTransmision(filas, arbol.falta?.motivo ?? (ladeado ? MOTIVO_TIRA_DE_UN_LADO : undefined)), limita: piezaQueLimita(usos), usos, falta: arbol.falta };
  });
}

/** El par en las ruedas de la marcha hacia adelante que más empuja, en N·m; null si el camino no llega a ellas. Pura. */
export function parDeLaQueMasEmpuja(t: TransmisionEstimada): number | null {
  const pares = t.marchas.flatMap((m) => (m.marcha !== REVERSA && m.parRuedasNm !== null ? [m.parRuedasNm] : []));
  return pares.length ? Math.max(...pares) : null;
}

/** Lo que «Falta fuerza» necesita de cada transmisión: el par en las ruedas de cada marcha, a fondo. */
export type ParesPorMarcha = ReadonlyMap<Uid, ReadonlyMap<number, number>>;
export function paresPorMarcha(estimadas: readonly TransmisionEstimada[]): ParesPorMarcha {
  return new Map(estimadas.map((t) => [t.arbol.motor, new Map(t.marchas.flatMap((m) => (m.parRuedasNm === null ? [] : [[m.marcha, m.parRuedasNm] as const])))]));
}

/** El par a fondo que dan en las ruedas las transmisiones con la marcha que llevan puesta (o la que está entrando), o por qué ninguna da. Pura. */
export function parDeMarchasPuestas(pares: ParesPorMarcha, transmisiones: readonly TelemetriaTransmision[]): { parNm: number; motivo?: string } {
  let parNm = 0;
  let motivo: string | undefined;
  for (const t of transmisiones) {
    const da = t.falta ? undefined : pares.get(t.motor)?.get(t.cambio?.a ?? t.puesta);
    if (da !== undefined) parNm += da;
    else motivo ??= t.falta?.motivo ?? 'la transmisión está en neutro: no pasa fuerza';
  }
  return { parNm, ...(parNm === 0 && motivo ? { motivo } : {}) };
}
