// Nodo `kit-etapas` (F18, D-160): cómo va un kit abierto. Lleva la referencia, dónde se está armando y qué pieza sigue; el avance se recalcula con cada cambio y nunca se guarda.
import type { Uid } from '../contratos/comunes';
import { conjuntoDeEtapa, etapasDe, hechasDe, type ComparacionKit, type EtapaComparada, type PiezaKit } from '../contratos/kit';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import type { BuscarDef } from '../vehiculo/geometria';
import { crearComparador, marcoQuieto, type Comparador, type MarcoKit } from './comparar';
import type { KitEnCurso } from './poner';

/** Está puesta y no cuenta, o en su sitio hay otra: se arregla antes de seguir. */
export const estaMal = (p: PiezaKit): boolean => (p.puesta !== null && p.estado !== 'hecha') || p.detalle?.tipo === 'ocupado';

export interface AvanceKit {
  comparacion: ComparacionKit;
  marco: MarcoKit;
  /** Índice de la etapa en que se trabaja; null con el kit terminado. Es la actual, salvo que se haya dejado algo sin arreglar para seguir. */
  etapa: number | null;
  /** La que toca ahora: la elegida con «,» y «.»; si no, la que está mal; si no, la primera que falta. */
  sigue: PiezaKit | null;
  hechas: number;
  total: number;
  /** La etapa se volvió a abrir: ya hay piezas de una de después. */
  volvioAtras: boolean;
  /** El conjunto de la referencia que se arma en esta etapa, o null si es de piezas de afuera. */
  conjunto: string | null;
  /** Terminado: todas hechas. */
  listo: boolean;
}

export type ResultadoAbrirKit = { ok: true; kit: KitAbierto } | { ok: false; motivo: string };

/** Un kit abierto. Recuerda solo lo que no se puede volver a calcular: el marco, la elegida y lo que se dejó para después. */
export class KitAbierto {
  private marco: MarcoKit = marcoQuieto();
  private elegida: Uid | null = null;
  /** «Dejarlo así y seguir»: estas no frenan el paso a la etapa siguiente, y tampoco cuentan. */
  private readonly dejadas = new Set<Uid>();
  private visto: { grafo: unknown; elegida: Uid | null; dejadas: number; avance: AvanceKit } | null = null;
  private medido: { grafo: unknown; comparacion: ComparacionKit; marco: MarcoKit } | null = null;

  private constructor(private readonly comparador: Comparador) {}

  static abrir(referencia: GrafoVehiculo, def: BuscarDef): ResultadoAbrirKit {
    if (!etapasDe(referencia).length) return { ok: false, motivo: 'no trae sus etapas' };
    const comparador = crearComparador(structuredClone(referencia), def);
    if (!comparador.comparar({ ...referencia, piezas: [], uniones: [], cables: [] }).comparacion.etapas.length) return { ok: false, motivo: 'ninguna de sus piezas está en el catálogo' };
    return { ok: true, kit: new KitAbierto(comparador) };
  }

  get referencia(): GrafoVehiculo {
    return this.comparador.referencia;
  }

  /** Cómo va con lo que hay armado. Con el mismo grafo no se vuelve a comparar. */
  avance(armado: GrafoVehiculo): AvanceKit {
    if (this.medido?.grafo !== armado) {
      const r = this.comparador.comparar(armado, this.marco);
      this.marco = r.marco;
      this.medido = { grafo: armado, ...r };
    }
    const v = this.visto;
    if (v && v.grafo === armado && v.elegida === this.elegida && v.dejadas === this.dejadas.size) return v.avance;
    const { comparacion, marco } = this.medido!;
    const { etapas } = comparacion;
    for (const p of etapas.flatMap((e) => e.piezas)) if (p.estado === 'hecha') this.dejadas.delete(p.pieza);
    const pendientes = (e: EtapaComparada) => e.piezas.filter((p) => p.estado !== 'hecha' && !this.dejadas.has(p.pieza));
    let i = etapas.findIndex((e) => pendientes(e).length > 0);
    // Solo queda lo que se dejó: se vuelve a ello.
    if (i < 0 && comparacion.actual !== null) {
      this.dejadas.clear();
      i = comparacion.actual;
    }
    const quedan = i < 0 ? [] : pendientes(etapas[i]!);
    const sigue = quedan.find((p) => p.pieza === this.elegida) ?? quedan.find(estaMal) ?? quedan[0] ?? null;
    const avance: AvanceKit = {
      comparacion,
      marco,
      etapa: i < 0 ? null : i,
      sigue,
      hechas: etapas.reduce((n, e) => n + hechasDe(e), 0),
      total: etapas.reduce((n, e) => n + e.piezas.length, 0),
      volvioAtras: i >= 0 && etapas.slice(i + 1).some((e) => e.piezas.some((p) => p.puesta !== null)),
      conjunto: i < 0 ? null : conjuntoDeEtapa(this.referencia, { piezas: etapas[i]!.piezas.map((p) => p.pieza) }),
      listo: comparacion.actual === null,
    };
    this.visto = { grafo: armado, elegida: this.elegida, dejadas: this.dejadas.size, avance };
    return avance;
  }

  /** Lo que hace falta para poner o arreglar (`poner.ts`). */
  enCurso(armado: GrafoVehiculo, mesa: string | null): KitEnCurso {
    const { comparacion, marco } = this.avance(armado);
    return { referencia: this.referencia, armado, comparacion, marco, mesa };
  }

  elegir(uid: Uid | null): void {
    this.elegida = uid;
  }

  /** Pasa a otra de las que faltan en la etapa. false si no hay otra. */
  pasar(armado: GrafoVehiculo, paso: 1 | -1): boolean {
    const a = this.avance(armado);
    if (a.etapa === null || !a.sigue) return false;
    const quedan = a.comparacion.etapas[a.etapa]!.piezas.filter((p) => p.estado !== 'hecha' && !this.dejadas.has(p.pieza));
    if (quedan.length < 2) return false;
    this.elegida = quedan[(quedan.indexOf(a.sigue) + paso + quedan.length) % quedan.length]!.pieza;
    return true;
  }

  /** «Dejarlo así»: lo que no está hecho de la etapa de ahora ya no frena la siguiente. */
  dejarAsi(armado: GrafoVehiculo): void {
    const a = this.avance(armado);
    if (a.etapa === null) return;
    for (const p of a.comparacion.etapas[a.etapa]!.piezas) if (p.estado !== 'hecha') this.dejadas.add(p.pieza);
    this.elegida = null;
  }
}

/** Lo que dice de un plano la lista: un kit entero, uno a medias con cuántas lleva, o null si es un vehículo normal. Pura. */
export function resumenDeKit(vehiculo: GrafoVehiculo, armando: GrafoVehiculo | null, def: BuscarDef): { clase: 'medias'; hechas: number; total: number } | { clase: 'kit'; piezas: number; etapas: number } | null {
  if (armando) {
    const r = KitAbierto.abrir(armando, def);
    if (!r.ok) return null;
    const { hechas, total } = r.kit.avance(vehiculo);
    return { clase: 'medias', hechas, total };
  }
  const etapas = etapasDe(vehiculo);
  return etapas.length ? { clase: 'kit', piezas: vehiculo.piezas.length, etapas: etapas.length } : null;
}
