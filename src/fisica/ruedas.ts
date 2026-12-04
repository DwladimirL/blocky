// Nodo `fuerzas-de-piezas` (solo carro): el modelo de rueda, en funciones puras para probarlas con números.
// Cada rueda lanza un rayo hacia abajo; con el suelo debajo, da suspensión (resorte + amortiguador),
// agarre lateral proporcional al deslizamiento hasta un tope (μ × carga) y tracción o freno limitados por ese mismo agarre.
import { Vector3 } from 'three';
import type { Uid } from '../contratos/comunes';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import type { BuscarDef } from '../vehiculo/geometria';
import { colliderEscalado, cuaternionDe, esculpidaDe, masaKg } from '../vehiculo/geometria';
import type { ConfiguracionRueda } from '../contratos/vehiculo';
import type { DefinicionPieza } from '../contratos/catalogo';
import type { PiezaColocada } from '../contratos/vehiculo';
import {
  AGARRE_DEFECTO,
  ANGULO_GIRO_MAX_GRADOS,
  DESLIZAMIENTO_PICO,
  factorAgarrePorAncho,
  FACTOR_GIRO_AGARRE,
  FACTOR_TOPE,
  masaRuedaPorMedidaKg,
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
  /** μ del neumático: el del catálogo por el factor de su ancho (`factorAgarrePorAncho`). */
  agarreMu: number;
  /** Masa de la rueda con su medida, en kg (`masaRuedaPorMedidaKg`). */
  masaKg: number;
}

/** El radio y el ancho de referencia de la definición de una rueda, en m: los de su collider (cilindro de eje X: radio y alto). */
function medidaBase(d: DefinicionPieza, p: PiezaColocada): { radioM: number; anchoM: number } {
  const c = colliderEscalado(d, p);
  if (c.tipo === 'cilindro') return { radioM: c.radio, anchoM: c.alto };
  if (c.tipo === 'esfera') return { radioM: c.radio, anchoM: c.radio * 2 };
  return { radioM: 0.3, anchoM: 0.25 };
}

const recortar = (x: number, [a, b]: [number, number]) => Math.min(b, Math.max(a, x));

/**
 * La medida con que se usa una rueda (D-43): la elegida (`PiezaColocada.rueda`) recortada a `rangosRueda`, o la de su collider si no trae medida
 * elegida o su definición no tiene rangos. Un valor que no es número también cae a la medida del collider.
 */
export function medidaDeRueda(d: DefinicionPieza, p: PiezaColocada): { radioM: number; anchoM: number } {
  const base = medidaBase(d, p);
  const r = d.rangosRueda;
  const cfg: Partial<ConfiguracionRueda> | undefined = p.rueda;
  if (!r || !cfg) return base;
  const bien = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
  return {
    radioM: bien(cfg.radioM) ? recortar(cfg.radioM, r.radioM) : base.radioM,
    anchoM: bien(cfg.anchoM) ? recortar(cfg.anchoM, r.anchoM) : base.anchoM,
  };
}

/**
 * Masa de una pieza colocada, en kg. Igual que `masaKg` salvo en una rueda con medida elegida: su masa crece con el radio y el ancho (D-43).
 * Es la que usan la física y las cifras de stats; quien muestre la masa de una rueda en otro lado debe usarla también (ver la entrega).
 */
export function masaPiezaKg(d: DefinicionPieza, p: PiezaColocada): number {
  const m = masaKg(d, p);
  if (d.categoria !== 'rueda' || !p.rueda || !d.rangosRueda) return m;
  const base = medidaBase(d, p);
  const medida = medidaDeRueda(d, p);
  return masaRuedaPorMedidaKg(m, medida.radioM, medida.anchoM, base.radioM, base.anchoM);
}

export function parametrosDeRueda(def: BuscarDef, grafo: GrafoVehiculo, uid: Uid): ParametrosRueda | undefined {
  const p = grafo.piezas.find((x) => x.uid === uid);
  const d = p && def(p.tipo);
  if (!p || !d || d.categoria !== 'rueda') return undefined;
  const stat = (clave: string) => d.stats.find((s) => s.clave === clave)?.valor;
  const base = medidaBase(d, p);
  const medida = medidaDeRueda(d, p);
  return {
    radioM: medida.radioM,
    anchoM: medida.anchoM,
    rigidezNm: stat('rigidez') ?? RIGIDEZ_DEFECTO_NM,
    recorridoM: stat('recorrido') ?? RECORRIDO_DEFECTO_M,
    agarreMu: (stat('agarre') ?? AGARRE_DEFECTO) * factorAgarrePorAncho(medida.anchoM, base.anchoM),
    masaKg: masaPiezaKg(d, p),
  };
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
  const maxLat = (e.masaRuedaKg * Math.abs(e.vLateralMs)) / e.dt;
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
 * que queda con sus puntos movidos y sus huecos (D-29).
 */
export function centroDePieza(d: DefinicionPieza, p: PiezaColocada): Vector3 {
  const centro = new Vector3(...p.posicion);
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
