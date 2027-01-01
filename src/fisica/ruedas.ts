// Nodo `fuerzas-de-piezas` (solo carro): el modelo de rueda, en funciones puras para probarlas con números.
// Cada rueda lanza un rayo hacia abajo; con el suelo debajo, da suspensión (resorte + amortiguador),
// agarre lateral proporcional al deslizamiento hasta un tope (μ × carga) y tracción o freno limitados por ese mismo agarre.
import type { EstadoClima } from '../contratos/clima';
import { multiplicadoresClima } from '../clima/factores';
import { Vector3 } from 'three';
import type { Uid } from '../contratos/comunes';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import type { BuscarDef } from '../vehiculo/geometria';
import { cuaternionDe, esculpidaDe, masaKg, medidaBaseDeRueda, medidaDeRueda } from '../vehiculo/geometria';
import type { DefinicionPieza } from '../contratos/catalogo';
import type { PiezaColocada, Union } from '../contratos/vehiculo';
import { centroideMallaMm, MM_POR_M } from '../contratos/malla';
import { AGARRE_RIEL_MU, ALTURA_PESTANA_MAX_M } from '../contratos/rieles';
import {
  AGARRE_DEFECTO,
  ANGULO_GIRO_MAX_GRADOS,
  DESLIZAMIENTO_PICO,
  factorAgarrePorAncho,
  FACTOR_GIRO_AGARRE,
  FACTOR_GOMA_DEPORTIVA,
  FACTOR_TOPE,
  PISO_LONGITUDINAL,
  RECORRIDO_DEFECTO_M,
  RIGIDEZ_DEFECTO_NM,
  UMBRAL_DELANTERA_M,
  VELOCIDAD_GIRO_REF_MS,
  VELOCIDAD_MIN_DESLIZAMIENTO_MS,
} from './constantes';

/** Lo que una rueda declara en el catálogo (stats `rigidez`, `recorrido`, `agarre`) más su medida (D-43). */
export interface ParametrosRueda {
  radioM: number;
  /** Ancho de la rueda, en m. */
  anchoM: number;
  rigidezNm: number;
  recorridoM: number;
  /** μ del neumático: el del catálogo por el factor de su ancho (`factorAgarrePorAncho`) y el de su goma. */
  agarreMu: number;
  /** Cuánto de ese agarre vale de lado, de 0 a 1: la goma deportiva agarra más solo a lo largo, porque con más de lado un carro alto se vuelca al girar. */
  deLado: number;
  /** Masa de la rueda con su medida, en kg (`masaRuedaPorMedidaKg`). */
  masaKg: number;
}

/**
 * Masa de una pieza colocada, en kg: la de `masaKg` (que ya cuenta la medida elegida de una rueda, D-43). Se conserva con este nombre para la física y stats.
 */
export function masaPiezaKg(d: DefinicionPieza, p: PiezaColocada): number {
  return masaKg(d, p);
}

export { medidaDeRueda };

/** ¿Es una categoría de rueda que rueda sobre algo (la rueda de siempre o la de tren, F8)? Las dos se unen con bisagra y la física las trata como rueda de rayo. */
/**
 * F13 (BL-T13-CIERRE-A, pedido de BL-T13-CLIMA, D-115): el agarre de una rueda con el clima de la prueba: `agarreMu` × el multiplicador de agarre del clima
 * (`multiplicadoresClima`, tabla con fuente de `src/clima/`). En seco, el mismo. Pura.
 */
export function agarreConClima(agarreMu: number, clima: EstadoClima): number {
  return agarreMu * multiplicadoresClima(clima).agarre;
}

export function esCategoriaRueda(categoria: string | undefined): boolean {
  return categoria === 'rueda' || categoria === 'rueda-tren';
}

/**
 * BL-VR-7: ¿es esta bisagra el eje de una rueda (una rueda o rueda de tren en un lado y otra cosa en el otro)? Así sea del catálogo, del encaje o de «Unir»,
 * la física la arma como rueda de rayo, también fuera del banco. Dos ruedas unidas entre sí no cuentan. Sin `grafo` y `def` no se sabe: false. Pura.
 */
export function esBisagraDeRueda(u: Pick<Union, 'tipo' | 'a' | 'b'>, grafo?: GrafoVehiculo, def?: BuscarDef): boolean {
  if (u.tipo !== 'bisagra' || !grafo || !def) return false;
  const esRueda = (uid: Uid) => {
    const p = grafo.piezas.find((x) => x.uid === uid);
    return !!p && esCategoriaRueda(def(p.tipo)?.categoria);
  };
  return esRueda(u.a.pieza) !== esRueda(u.b.pieza);
}

/**
 * Lo que declara una rueda (la de siempre o, desde F8, la de tren). En la de tren, sin el stat `agarre`, vale el del acero sobre el riel (`AGARRE_RIEL_MU`).
 */
export function parametrosDeRueda(def: BuscarDef, grafo: GrafoVehiculo, uid: Uid): ParametrosRueda | undefined {
  const p = grafo.piezas.find((x) => x.uid === uid);
  const d = p && def(p.tipo);
  if (!p || !d || !esCategoriaRueda(d.categoria)) return undefined;
  const stat = (clave: string) => d.stats.find((s) => s.clave === clave)?.valor;
  const base = medidaBaseDeRueda(d, p);
  const medida = medidaDeRueda(d, p);
  const goma = d.rangosRueda && p.rueda?.goma === 'deportiva' ? FACTOR_GOMA_DEPORTIVA : 1;
  return {
    radioM: medida.radioM,
    anchoM: medida.anchoM,
    rigidezNm: stat('rigidez') ?? RIGIDEZ_DEFECTO_NM,
    recorridoM: stat('recorrido') ?? RECORRIDO_DEFECTO_M,
    agarreMu: (stat('agarre') ?? (d.categoria === 'rueda-tren' ? AGARRE_RIEL_MU : AGARRE_DEFECTO)) * factorAgarrePorAncho(medida.anchoM, base.anchoM) * goma,
    deLado: 1 / goma,
    masaKg: masaPiezaKg(d, p),
  };
}

/** El agarre (μ) de esa rueda de lado: el que limita el volante y el giro. Sin rueda, 1. */
export function agarreDeLado(def: BuscarDef, grafo: GrafoVehiculo, uid: Uid): number {
  const r = parametrosDeRueda(def, grafo, uid);
  return r ? r.agarreMu * r.deLado : 1;
}

/** Lo de una rueda de tren (F8): lo de toda rueda más el alto de su pestaña, en m. undefined si la pieza no es rueda de tren. */
export function parametrosDeRuedaTren(def: BuscarDef, grafo: GrafoVehiculo, uid: Uid): (ParametrosRueda & { alturaPestanaM: number }) | undefined {
  const p = grafo.piezas.find((x) => x.uid === uid);
  const d = p && def(p.tipo);
  if (!d || d.categoria !== 'rueda-tren') return undefined;
  const base = parametrosDeRueda(def, grafo, uid);
  return base && { ...base, alturaPestanaM: d.ruedaTren?.alturaPestanaM ?? ALTURA_PESTANA_MAX_M / 2 };
}

/** Ángulo máximo de las ruedas delanteras a esta velocidad, en grados: baja al ir más rápido. */
export function anguloGiroMaxGrados(velocidadMs: number): number {
  const r = velocidadMs / VELOCIDAD_GIRO_REF_MS;
  return ANGULO_GIRO_MAX_GRADOS / (1 + r * r);
}

/**
 * Ángulo real del volante, en grados: el menor entre el máximo por velocidad y el que pediría más aceleración lateral
 * (v²·tan δ / L) que `FACTOR_GIRO_AGARRE`·μ·g. Así a alta velocidad el carro derrapa recto en vez de girar sobre un eje.
 */
export function anguloGiroEfectivoGrados(velocidadMs: number, distanciaEjesM: number | null, mu: number, g = 9.81): number {
  const porVelocidad = anguloGiroMaxGrados(velocidadMs);
  if (distanciaEjesM === null || distanciaEjesM <= 0 || velocidadMs < 0.5) return porVelocidad;
  const porAgarre = (Math.atan((FACTOR_GIRO_AGARRE * mu * g * distanciaEjesM) / (velocidadMs * velocidadMs)) * 180) / Math.PI;
  return Math.min(porVelocidad, porAgarre);
}

/** Amortiguamiento de una rueda en N·s/m, a la fracción dada del crítico para su parte de la masa. */
export function amortiguamientoNsm(rigidezNm: number, masaSobreRuedaKg: number, relativo: number): number {
  return 2 * relativo * Math.sqrt(rigidezNm * Math.max(masaSobreRuedaKg, 1));
}

/** Fuerza de la suspensión, en N (nunca jala). Pasado el recorrido, un tope de goma la endurece. */
export function fuerzaSuspensionN(compresionM: number, velCompresionMs: number, recorridoM: number, rigidezNm: number, amortNsm: number): number {
  if (compresionM <= 0) return 0;
  const tope = compresionM > recorridoM ? FACTOR_TOPE * rigidezNm * (compresionM - recorridoM) : 0;
  return Math.max(0, rigidezNm * compresionM + tope + amortNsm * velCompresionMs);
}

export interface EntradaNeumatico {
  /** Velocidad del punto de contacto en el plano del suelo, a lo largo de la rueda y de lado, en m/s. */
  vAdelanteMs: number;
  vLateralMs: number;
  /** Carga sobre la rueda (la fuerza de la suspensión), en N. */
  cargaN: number;
  /** μ del neumático por el del suelo. */
  mu: number;
  /** Fuerza de tracción pedida a lo largo de la rueda, en N (con signo). */
  traccionPedidaN: number;
  /** Fuerza de freno pedida con el pedal a fondo × intensidad, en N (≥ 0). */
  frenoPedidoN: number;
  /** Múltiplo del tope lateral (μ × carga): 1 en las delanteras, más en las traseras. */
  factorLateral?: number;
  /** Masa que esta rueda sostiene, en kg: un freno o un agarre no pueden invertir más velocidad que la que hay. */
  masaRuedaKg: number;
  dt: number;
  /** Coeficiente de rodadura (adimensional). */
  rodadura: number;
  /** Qué parte de lo que se corre de lado puede quitar en un paso, de 0 a 1; sin ella, toda. */
  correccionLateral?: number;
}

export interface SalidaNeumatico {
  /** Fuerza de tracción realmente aplicada, en N, a lo largo de la rueda (con signo). */
  traccionN: number;
  /** Fuerza de freno realmente aplicada, en N (opuesta a la velocidad). */
  frenoN: number;
  /** Resistencia a la rodadura, en N (opuesta a la velocidad). */
  rodaduraN: number;
  /** Fuerza lateral de agarre, en N (con signo; hacia la izquierda de la rueda si es positiva). */
  lateralN: number;
  /** true si el neumático llegó al tope de agarre (derrapa). */
  derrapa: boolean;
}

const signo = (x: number) => (x > 0 ? 1 : x < 0 ? -1 : 0);
const acotar = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));

/**
 * Fuerzas de un neumático en un paso. Lateral: proporcional al deslizamiento hasta μ × carga.
 * Longitudinal: tracción, freno y rodadura, limitados por lo que deja el agarre lateral (círculo de fricción con
 * prioridad lateral y un piso): frenar a fondo nunca bloquea la rueda ni hace girar el carro.
 */
export function fuerzasNeumatico(e: EntradaNeumatico): SalidaNeumatico {
  const tope = Math.max(0, e.mu * e.cargaN);
  const topeLateral = tope * (e.factorLateral ?? 1);
  if (tope <= 0) return { traccionN: 0, frenoN: 0, rodaduraN: 0, lateralN: 0, derrapa: false };

  // Lateral: se opone al deslizamiento de lado.
  const desl = e.vLateralMs / Math.max(Math.abs(e.vAdelanteMs), VELOCIDAD_MIN_DESLIZAMIENTO_MS);
  const relacion = desl / DESLIZAMIENTO_PICO;
  let lateral = -topeLateral * acotar(relacion, -1, 1);
  const maxLat = ((e.correccionLateral ?? 1) * e.masaRuedaKg * Math.abs(e.vLateralMs)) / e.dt;
  lateral = acotar(lateral, -maxLat, maxLat);

  // Longitudinal.
  const v = e.vAdelanteMs;
  const rodadura = -signo(v) * e.rodadura * e.cargaN * Math.min(1, Math.abs(v) / 0.5);
  const maxFren = (e.masaRuedaKg * Math.abs(v)) / e.dt;
  const freno = -signo(v) * Math.min(e.frenoPedidoN, maxFren);
  const deseada = e.traccionPedidaN + freno + rodadura;
  const maxLong = Math.max(Math.sqrt(Math.max(0, tope * tope - lateral * lateral)), PISO_LONGITUDINAL * tope);
  const aplicada = acotar(deseada, -maxLong, maxLong);
  const k = deseada !== 0 ? aplicada / deseada : 1;
  return {
    traccionN: e.traccionPedidaN * k,
    frenoN: freno * k,
    rodaduraN: rodadura * k,
    lateralN: lateral,
    derrapa: Math.abs(relacion) >= 1 || Math.abs(deseada) > maxLong,
  };
}

export interface RuedaDelantera {
  uid: Uid;
}

/**
 * Dónde está el centro de masa de una pieza colocada, en el marco del vehículo: su centro, salvo una pieza esculpida, donde es el de la forma
 * que queda con sus puntos movidos y sus huecos (D-29). BL-T11-NUCLEO2: una pieza con malla (F11) usa el centroide del volumen de su malla (una malla
 * extruida hacia un lado no tiene el centro de masa en el origen de la pieza), con la X local reflejada si está `espejada` (D-92).
 */
export function centroDePieza(d: DefinicionPieza, p: PiezaColocada): Vector3 {
  const centro = new Vector3(...p.posicion);
  const deMalla = p.malla ? centroideMallaMm(p.malla) : null;
  if (deMalla) {
    const local = new Vector3((p.espejada ? -deMalla[0] : deMalla[0]) / MM_POR_M, deMalla[1] / MM_POR_M, deMalla[2] / MM_POR_M);
    return centro.add(local.applyQuaternion(cuaternionDe(p.rotacion)));
  }
  const esculpida = esculpidaDe(d, p);
  if (!esculpida) return centro;
  return centro.add(new Vector3(...esculpida.centroideM).applyQuaternion(cuaternionDe(p.rotacion)));
}

/** Centro de masa del grafo en el marco del vehículo (suma de masas de todas las piezas). */
export function centroDeMasa(grafo: GrafoVehiculo, def: BuscarDef): Vector3 {
  const c = new Vector3();
  let m = 0;
  for (const p of grafo.piezas) {
    const d = def(p.tipo);
    if (!d) continue;
    const k = masaPiezaKg(d, p);
    m += k;
    c.addScaledVector(centroDePieza(d, p), k);
  }
  return m > 0 ? c.divideScalar(m) : c;
}

/**
 * Las ruedas delanteras: las que están más adelante (Z mayor) que el centro de masa. Solo cuentan las que se
 * unen a algo con bisagra y tienen una orden de girar asignada.
 */
export function ruedasDelanteras(grafo: GrafoVehiculo, def: BuscarDef): Uid[] {
  const centro = centroDeMasa(grafo, def);
  const conGiro = new Set(grafo.controles.filter((c) => c.accion === 'girar').map((c) => c.pieza));
  const conBisagra = new Set(grafo.uniones.filter((u) => u.tipo === 'bisagra').flatMap((u) => [u.a.pieza, u.b.pieza]));
  return grafo.piezas
    .filter((p) => def(p.tipo)?.categoria === 'rueda' && conGiro.has(p.uid) && conBisagra.has(p.uid) && p.posicion[2] - centro.z > UMBRAL_DELANTERA_M)
    .map((p) => p.uid);
}

/** Distancia entre el eje delantero y el trasero, en m (promedio de Z de cada grupo), o null si falta uno. */
export function distanciaEntreEjesM(grafo: GrafoVehiculo, def: BuscarDef): number | null {
  const delanteras = new Set(ruedasDelanteras(grafo, def));
  const ruedas = grafo.piezas.filter((p) => def(p.tipo)?.categoria === 'rueda');
  const del = ruedas.filter((r) => delanteras.has(r.uid));
  const tras = ruedas.filter((r) => !delanteras.has(r.uid));
  if (del.length === 0 || tras.length === 0) return null;
  const media = (xs: typeof ruedas) => xs.reduce((s, r) => s + r.posicion[2], 0) / xs.length;
  return media(del) - media(tras);
}
