// Capa de flujo (F7, criterio 5; D-7, D-32, D-41): lo que pasa por cada cable en este paso, en W (energía) o en L/h (combustible).
// Lo que entrega cada fuente y recibe cada consumidor sale del reparto de `red-energia` (fracción × lo pedido, reparto proporcional por grupo de cables);
// por qué cable va se reparte como en una red de cables iguales (la corriente se reparte por todos los caminos, ley de Kirchhoff con la misma
// resistencia en cada cable): así, en cada fuente, lo que sale por sus cables es lo que entrega (±1 %), sea la red una estrella, una cadena o un anillo.
// En el taller no hay paso: cada consumidor a su consumo nominal (motores de cilindros a pleno) con las baterías y los tanques llenos, y lo dice.
// Puro: no cambia el grafo (D-11). Aproximación (D-41): no hay voltios, ohmios ni presiones.
import { consumoConCargaLh } from '../catalogo/motor/calculo';
import type { Uid } from '../contratos/comunes';
import type { OrdenesPiezas } from '../contratos/ordenes';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import type { BuscarDefinicion, CalcularFlujo, CapaFlujo, DatosFlujo, TramoFlujo } from '../contratos/vistas';
import { esMotorCilindros, esTanque, litrosIniciales, motoresQueQueman, repartirCombustible, type MotorQueQuema } from '../energia/combustible';
import { cargasIniciales, esConsumidor, gruposPorCable, repartirEnergia } from '../energia/red';

/** Textos de los tramos quietos y del taller. */
export const MOTIVO_TALLER = 'En el taller: cada consumidor a su consumo nominal, sin moverse.';
export const MOTIVO_SIN_FUENTE = 'Sin fuente: este cable no llega a ninguna batería ni generador.';
export const MOTIVO_BATERIA_VACIA = 'La batería está vacía (0 Wh): no hay energía que repartir.';
export const MOTIVO_SIN_PEDIDO = 'Sin pedido: el consumidor no pide energía en este paso.';
export const MOTIVO_SIN_TANQUE = 'Sin tanque: este conducto no llega a ningún tanque.';
export const MOTIVO_TANQUE_VACIO = 'El tanque está vacío (0 L): el motor no recibe combustible.';
export const MOTIVO_SIN_GASTO = 'Sin gasto: el motor no pide combustible en este paso.';
export const MOTIVO_CABLE_SUELTO = 'El cable no llega a una pieza del vehículo.';
export const MOTIVO_DE_PASO = 'No pasa nada por este cable en este paso: lo que da la fuente va por otro camino.';

/** Debajo de esto (W o L/h) un caudal es 0: ruido de la cuenta. */
const CERO = 1e-9;

/** Lo que entrega cada fuente en este paso (para el cuadre, `erroresCuadreFlujo`), en W o L/h. */
export type SalidaFuentes = Record<Uid, { caudal: number; unidad: TramoFlujo['unidad'] }>;

/** La capa con el sentido de cada tramo (+1 de `desde` a `hasta`, −1 al revés, 0 quieto) y lo que entrega cada fuente. */
export interface FlujoCalculado {
  capa: CapaFlujo;
  sentido: Record<Uid, 1 | -1 | 0>;
  salidas: SalidaFuentes;
}

/** Las órdenes del taller: cada consumidor pide su consumo nominal y cada motor de cilindros, de catálogo o armado a mano, acelera a fondo. */
function ordenesNominales(grafo: GrafoVehiculo, def: BuscarDefinicion, motores: readonly MotorQueQuema[]): OrdenesPiezas {
  const ordenes = grafo.piezas.flatMap((p) => {
    const d = def(p.tipo);
    if (!d) return [];
    if (esMotorCilindros(p.tipo, def)) return [{ pieza: p.uid, tipo: 'acelerar' as const, intensidad: 1, demandaW: 0 }];
    return d.energia.consumoW > 0 ? [{ pieza: p.uid, tipo: 'acelerar' as const, intensidad: 1, demandaW: d.energia.consumoW }] : [];
  });
  for (const m of motores) if (m.armado) ordenes.push({ pieza: m.uid, tipo: 'acelerar', intensidad: 1, demandaW: 0 });
  return { paso: 0, ordenes, demandaTotalW: ordenes.reduce((s, o) => s + o.demandaW, 0) };
}

/** Lo que la capa necesita del paso; en el taller, lo arma con el reparto de `red-energia` sobre las órdenes nominales, llenas las baterías y los tanques. */
function datosDelPaso(grafo: GrafoVehiculo, def: BuscarDefinicion, datos: DatosFlujo, motores: readonly MotorQueQuema[]): { datos: DatosFlujo; taller: boolean } {
  if (datos.reparto) return { datos, taller: false };
  const ordenes = ordenesNominales(grafo, def, motores);
  const e = repartirEnergia(grafo, def, ordenes, cargasIniciales(grafo, def), 0);
  const cargas: Record<Uid, number> = {};
  for (const m of motores) cargas[m.uid] = 1;
  const c = motores.length > 0 ? repartirCombustible(grafo, def, litrosIniciales(grafo, def), 0, { cargas }) : null;
  return {
    datos: { reparto: { ...e.reparto, ...(c ? { fraccionesCombustible: c.fracciones } : {}) }, ordenes, balance: e.balance, combustible: c?.balance ?? null },
    taller: true,
  };
}

/**
 * Resuelve el reparto por los cables de un grupo: con la misma conductancia en cada cable, el potencial φ de cada pieza cumple L·φ = entra − sale
 * (L, la laplaciana del grupo; una pieza de referencia en 0) y por cada cable pasa φ(desde) − φ(hasta). Eliminación de Gauss con pivote: los grupos son chicos.
 */
function resolverRed(nodos: readonly Uid[], cables: readonly { uid: Uid; desde: Uid; hasta: Uid }[], neto: ReadonlyMap<Uid, number>): Map<Uid, number> {
  const flujo = new Map<Uid, number>();
  const n = nodos.length;
  if (n < 2) {
    for (const c of cables) flujo.set(c.uid, 0);
    return flujo;
  }
  const idx = new Map(nodos.map((u, i) => [u, i]));
  const m = n - 1; // el nodo 0 es la referencia (φ = 0)
  const A: number[][] = Array.from({ length: m }, () => new Array<number>(m + 1).fill(0));
  for (const c of cables) {
    const a = idx.get(c.desde);
    const b = idx.get(c.hasta);
    if (a === undefined || b === undefined || a === b) continue;
    if (a > 0) A[a - 1]![a - 1]! += 1;
    if (b > 0) A[b - 1]![b - 1]! += 1;
    if (a > 0 && b > 0) {
      A[a - 1]![b - 1]! -= 1;
      A[b - 1]![a - 1]! -= 1;
    }
  }
  for (let i = 1; i < n; i++) A[i - 1]![m] = neto.get(nodos[i]!) ?? 0;
  for (let col = 0; col < m; col++) {
    let piv = col;
    for (let r = col + 1; r < m; r++) if (Math.abs(A[r]![col]!) > Math.abs(A[piv]![col]!)) piv = r;
    if (Math.abs(A[piv]![col]!) < 1e-12) continue;
    [A[col], A[piv]] = [A[piv]!, A[col]!];
    const fila = A[col]!;
    for (let r = 0; r < m; r++) {
      if (r === col) continue;
      const k = A[r]![col]! / fila[col]!;
      if (k === 0) continue;
      for (let c = col; c <= m; c++) A[r]![c]! -= k * fila[c]!;
    }
  }
  const phi = new Map<Uid, number>([[nodos[0]!, 0]]);
  for (let i = 1; i < n; i++) {
    const fila = A[i - 1]!;
    phi.set(nodos[i]!, Math.abs(fila[i - 1]!) < 1e-12 ? 0 : fila[m]! / fila[i - 1]!);
  }
  for (const c of cables) flujo.set(c.uid, c.desde === c.hasta ? 0 : (phi.get(c.desde) ?? 0) - (phi.get(c.hasta) ?? 0));
  return flujo;
}

/** El reparto por cable de unos cables: cada parte conexa (unión-búsqueda sobre sus extremos) se resuelve aparte con `resolverRed`. */
function repartirPorCables(cables: readonly { uid: Uid; desde: Uid; hasta: Uid }[], neto: ReadonlyMap<Uid, number>): Map<Uid, number> {
  const padre = new Map<Uid, Uid>();
  const raiz = (x: Uid): Uid => {
    let r = x;
    while (padre.get(r) !== r) r = padre.get(r)!;
    padre.set(x, r);
    return r;
  };
  for (const c of cables) for (const u of [c.desde, c.hasta]) if (!padre.has(u)) padre.set(u, u);
  for (const c of cables) padre.set(raiz(c.desde), raiz(c.hasta));
  const partes = new Map<Uid, (typeof cables)[number][]>();
  for (const c of cables) {
    const r = raiz(c.desde);
    const l = partes.get(r);
    if (l) l.push(c);
    else partes.set(r, [c]);
  }
  const flujo = new Map<Uid, number>();
  for (const parte of partes.values()) {
    const nodos = [...new Set(parte.flatMap((c) => [c.desde, c.hasta]))];
    for (const [k, v] of resolverRed(nodos, parte, neto)) flujo.set(k, v);
  }
  return flujo;
}

/** La capa de flujo con su sentido y lo que entrega cada fuente. Es `calcularFlujo` con lo que la capa sola no dice (para el dibujo y las pruebas). */
export function calcularFlujoConSentido(grafo: GrafoVehiculo, def: BuscarDefinicion, datosEntrada: DatosFlujo): FlujoCalculado {
  const motores = motoresQueQueman(grafo, def);
  const { datos, taller } = datosDelPaso(grafo, def, datosEntrada, motores);
  const reparto = datos.reparto!;
  const porUid = new Map(grafo.piezas.map((p) => [p.uid, p]));
  const grupo = gruposPorCable(grafo);
  const tipoDe = (uid: Uid) => porUid.get(uid)?.tipo ?? '';

  // — Energía (W) —
  const pedidoW = new Map<Uid, number>();
  for (const p of grafo.piezas) if (esConsumidor(p.tipo, def)) pedidoW.set(p.uid, datos.ordenes ? 0 : def(p.tipo)!.energia.consumoW);
  for (const o of datos.ordenes?.ordenes ?? []) if (pedidoW.has(o.pieza)) pedidoW.set(o.pieza, pedidoW.get(o.pieza)! + Math.max(0, o.demandaW));
  const recibeW = new Map<Uid, number>();
  for (const [uid, w] of pedidoW) recibeW.set(uid, w * Math.max(0, Math.min(1, reparto.fracciones[uid] ?? 0)));

  const fuentesW = grafo.piezas.filter((p) => (def(p.tipo)?.energia.produccionW ?? 0) > 0);
  const cargaDe = (uid: Uid) => datos.balance?.cargaWh[uid];
  const conCarga = (uid: Uid) => (def(tipoDe(uid))?.energia.capacidadWh ?? 0) <= 0 || (cargaDe(uid) ?? 1) > 0;
  const entregaW = new Map<Uid, number>();
  const usadoW = new Map<number, number>();
  for (const [uid, w] of recibeW) usadoW.set(grupo.get(uid)!, (usadoW.get(grupo.get(uid)!) ?? 0) + w);
  for (const [g, usado] of usadoW) {
    const delGrupo = fuentesW.filter((p) => grupo.get(p.uid) === g);
    // Las fuentes con carga reparten en proporción a lo que pueden dar (como `repartirEnergia`); si todas quedaron vacías en este mismo paso, todas.
    const dan = delGrupo.some((p) => conCarga(p.uid)) ? delGrupo.filter((p) => conCarga(p.uid)) : delGrupo;
    const total = dan.reduce((s, p) => s + def(p.tipo)!.energia.produccionW, 0);
    for (const p of dan) entregaW.set(p.uid, total > 0 ? (usado * def(p.tipo)!.energia.produccionW) / total : 0);
  }

  // — Combustible (L/h) —
  const pedidoL = new Map<Uid, number>();
  const recibeL = new Map<Uid, number>();
  const acelera = (uid: Uid) => Math.min(1, Math.abs(datos.ordenes?.ordenes.find((o) => o.pieza === uid && o.tipo === 'acelerar')?.intensidad ?? (datos.ordenes ? 0 : 1)));
  const tanques = grafo.piezas.filter((p) => esTanque(p.tipo, def));
  const litrosDe = (uid: Uid) => datos.combustible?.litros[uid] ?? def(tipoDe(uid))?.combustible?.capacidadL ?? 0;
  const sinCombustible = new Set<Uid>();
  for (const m of motores) {
    const pide = m.resultado.cilindros.length === 0 ? 0 : consumoConCargaLh(m.resultado, acelera(m.uid));
    const sin = datos.combustible?.sinCombustible.includes(m.uid) ?? false;
    const fraccion = sin ? 0 : Math.max(0, Math.min(1, reparto.fraccionesCombustible?.[m.uid] ?? 1));
    if (sin) for (const e of m.entradas) sinCombustible.add(e);
    for (const [e, parte] of partesDe(m)) {
      pedidoL.set(e, pide * parte);
      recibeL.set(e, pide * parte * fraccion);
    }
  }
  /** Por qué pieza le entra a un motor cada parte de lo que gasta: en uno armado a mano, por los cilindros que llegan a un tanque, según lo que tenga su grupo de cables. */
  function partesDe(m: MotorQueQuema): [Uid, number][] {
    if (m.entradas.length === 1) return [[m.uid, 1]];
    const deGrupo = (e: Uid) => tanques.filter((t) => grupo.get(t.uid) === grupo.get(e));
    const litros = m.entradas.map((e) => deGrupo(e).reduce((x, t) => x + Math.max(0, litrosDe(t.uid)), 0));
    const pesos = m.entradas.map((e, i) => (litros.some((l) => l > 0) ? litros[i]! : Number(deGrupo(e).length > 0)) / m.entradas.filter((o) => grupo.get(o) === grupo.get(e)).length);
    const total = pesos.reduce((x, p) => x + p, 0);
    return m.entradas.map((e, i) => [e, total > 0 ? pesos[i]! / total : 1 / m.entradas.length]);
  }
  // El gasto total manda (`BalanceCombustible.consumoLh`): lo de cada motor se escala a él, en proporción a lo que pide cada uno.
  const sumaL = [...recibeL.values()].reduce((s, x) => s + x, 0);
  if (datos.combustible && Number.isFinite(datos.combustible.consumoLh)) {
    const meta = Math.max(0, datos.combustible.consumoLh);
    if (sumaL > CERO) for (const [uid, l] of recibeL) recibeL.set(uid, (l * meta) / sumaL);
    else if (meta > CERO) {
      const conComb = [...recibeL.keys()].filter((uid) => !sinCombustible.has(uid));
      for (const uid of conComb) recibeL.set(uid, meta / conComb.length);
    }
  }
  const entregaL = new Map<Uid, number>();
  const usadoL = new Map<number, number>();
  for (const [uid, l] of recibeL) usadoL.set(grupo.get(uid)!, (usadoL.get(grupo.get(uid)!) ?? 0) + l);
  for (const [g, usado] of usadoL) {
    const delGrupo = tanques.filter((p) => grupo.get(p.uid) === g);
    const total = delGrupo.reduce((s, p) => s + Math.max(0, litrosDe(p.uid)), 0);
    for (const p of delGrupo) entregaL.set(p.uid, total > 0 ? (usado * Math.max(0, litrosDe(p.uid))) / total : usado / delGrupo.length);
  }

  // — Por cada grupo de cables, el reparto por cable —
  const neto = (entrega: Map<Uid, number>, recibe: Map<Uid, number>) => {
    const m = new Map<Uid, number>();
    for (const [u, x] of entrega) m.set(u, (m.get(u) ?? 0) + x);
    for (const [u, x] of recibe) m.set(u, (m.get(u) ?? 0) - x);
    return m;
  };
  const netoW = neto(entregaW, recibeW);
  const netoL = neto(entregaL, recibeL);
  // Cada cable lleva una sola cosa: combustible si toca un tanque o un motor que lo quema, energía si no. Cada una se reparte por sus propios cables.
  const esDeCombustible = (uid: Uid) => esTanque(tipoDe(uid), def) || pedidoL.has(uid);
  const unidadDe = (c: { desde: Uid; hasta: Uid }): TramoFlujo['unidad'] => (esDeCombustible(c.desde) || esDeCombustible(c.hasta) ? 'L/h' : 'W');
  const enGrafo = grafo.cables.filter((c) => porUid.has(c.desde) && porUid.has(c.hasta));
  const flujoW = repartirPorCables(enGrafo.filter((c) => unidadDe(c) === 'W'), netoW);
  const flujoL = repartirPorCables(enGrafo.filter((c) => unidadDe(c) === 'L/h'), netoL);

  // — Tramos —
  const sentido: Record<Uid, 1 | -1 | 0> = {};
  const tramos = grafo.cables.map((c): TramoFlujo => {
    const unidad = unidadDe(c);
    const pedidoMapa = unidad === 'W' ? pedidoW : pedidoL;
    const consumidor = pedidoMapa.has(c.hasta) ? c.hasta : pedidoMapa.has(c.desde) ? c.desde : undefined;
    const pedido = consumidor !== undefined ? pedidoMapa.get(consumidor)! : undefined;
    const base = { cable: c.uid, desde: c.desde, hasta: c.hasta, unidad, ...(pedido !== undefined ? { pedido } : {}) };
    if (!porUid.has(c.desde) || !porUid.has(c.hasta)) {
      sentido[c.uid] = 0;
      return { ...base, caudal: 0, motivo: MOTIVO_CABLE_SUELTO };
    }
    const f = (unidad === 'W' ? flujoW : flujoL).get(c.uid) ?? 0;
    const caudal = Math.abs(f) < CERO ? 0 : Math.abs(f);
    sentido[c.uid] = caudal === 0 ? 0 : f > 0 ? 1 : -1;
    if (caudal > 0) return { ...base, caudal, ...(taller ? { motivo: MOTIVO_TALLER } : {}) };
    return { ...base, caudal: 0, motivo: motivoQuieto(unidad, grupo.get(c.desde)!, consumidor) };
  });

  function motivoQuieto(unidad: TramoFlujo['unidad'], g: number, consumidor: Uid | undefined): string {
    if (unidad === 'W') {
      const delGrupo = fuentesW.filter((p) => grupo.get(p.uid) === g);
      if (delGrupo.length === 0) return MOTIVO_SIN_FUENTE;
      if (!delGrupo.some((p) => conCarga(p.uid)) || (consumidor !== undefined && reparto.sinEnergia.includes(consumidor))) return MOTIVO_BATERIA_VACIA;
      if (consumidor !== undefined && !((pedidoW.get(consumidor) ?? 0) > CERO)) return MOTIVO_SIN_PEDIDO;
      return MOTIVO_DE_PASO;
    }
    const delGrupo = tanques.filter((p) => grupo.get(p.uid) === g);
    if (delGrupo.length === 0) return MOTIVO_SIN_TANQUE;
    if (!delGrupo.some((p) => litrosDe(p.uid) > 0) || (consumidor !== undefined && sinCombustible.has(consumidor))) return MOTIVO_TANQUE_VACIO;
    if (consumidor !== undefined && !((pedidoL.get(consumidor) ?? 0) > CERO)) return MOTIVO_SIN_GASTO;
    return MOTIVO_DE_PASO;
  }

  // Lo que entrega cada fuente con cable (las que no tienen cable no salen en la capa).
  const conCable = new Set(grafo.cables.flatMap((c) => [c.desde, c.hasta]));
  const salidas: SalidaFuentes = {};
  for (const p of fuentesW) if (conCable.has(p.uid)) salidas[p.uid] = { caudal: entregaW.get(p.uid) ?? 0, unidad: 'W' };
  for (const p of tanques) if (conCable.has(p.uid)) salidas[p.uid] = { caudal: entregaL.get(p.uid) ?? 0, unidad: 'L/h' };
  return { capa: { tramos }, sentido, salidas };
}

/** Capa de flujo (contrato `CalcularFlujo`): un tramo por cable del grafo, en su orden. */
export const calcularFlujo: CalcularFlujo = (grafo, def, datos) => calcularFlujoConSentido(grafo, def, datos).capa;

/**
 * Errores del cuadre de cada fuente con el sentido de cada tramo (vacío si cuadra): lo que sale de la fuente por sus cables menos lo que le entra
 * es lo que entrega (±1 %, `TOLERANCIA_FLUJO`). Sirve para cualquier red; `erroresCuadreFlujo` del contrato, para una estrella con los cables desde la fuente.
 */
export function erroresCuadreRed(r: FlujoCalculado, esperado: SalidaFuentes = r.salidas): string[] {
  const errores: string[] = [];
  const neto = new Map<Uid, number>();
  for (const t of r.capa.tramos) {
    const s = r.sentido[t.cable] ?? 0;
    neto.set(t.desde, (neto.get(t.desde) ?? 0) + s * t.caudal);
    neto.set(t.hasta, (neto.get(t.hasta) ?? 0) - s * t.caudal);
  }
  for (const [uid, e] of Object.entries(esperado)) {
    const sale = neto.get(uid) ?? 0;
    if (Math.abs(sale - e.caudal) > Math.max(0.01 * Math.abs(e.caudal), 0.001)) errores.push(`de «${uid}» salen ${sale} ${e.unidad} y entrega ${e.caudal} ${e.unidad}`);
  }
  return errores;
}
