// Nodo `calculo-stats`, parte del tren motriz (D-30): par en rueda, velocidad máxima y aceleración estimados con los motores de cilindros,
// su transmisión y su combustible, sin simular (D-6). Las mismas fórmulas y constantes que usa la física (`tren-motriz`, `constantes`).
// Salen como `Cifra` con su clave propia: sumar `parRueda` y `aceleracion` a `CLAVES_STAT` es un cambio de contrato (ver la entrega).
import type { ConfiguracionMotorCilindros } from '../contratos/catalogo';
import type { Uid } from '../contratos/comunes';
import type { Cifra, MejorSi } from '../contratos/stats';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import { motivoSinFuerza } from '../motor-propio/puerto';
import { esTanque, litrosIniciales, motoresQueQueman } from '../energia/combustible';
import { consumidoresConFuente, gruposPorCable } from '../energia/red';
import { cdACuerpoVehiculoM2, COEF_RODADURA, DENSIDAD_AIRE_NIVEL_MAR } from '../fisica/constantes';
import { esCategoriaRueda, masaPiezaKg, parametrosDeRueda } from '../fisica/ruedas';
import { calcularTren, planTren } from '../fisica/tren-motriz';
import type { BuscarDef } from '../vehiculo/geometria';
import { GRAVEDAD_REF } from '../vehiculo/geometria';
import { motoresArmados } from '../vehiculo/reconocer-mecanismos';
import { alcanceDe, arbolesDeGiro, motorSinRuedas, propiosSinCamino, estimarTransmision, grafoSinBridas, resisteN, type AlcanceDeTransmision, type TransmisionEstimada } from '../transmision';
import { REVERSA } from '../contratos/transmision';
import { parDeLaQueMasEmpuja } from './transmision';

export const CLAVES_TREN = ['parRueda', 'aceleracion'] as const;
export type ClaveTren = (typeof CLAVES_TREN)[number];

export interface CifraTren extends Cifra {
  clave: ClaveTren;
  mejorSi: MejorSi;
}
export type HojaTren = Record<ClaveTren, CifraTren>;

/** Velocidad hasta la que se mide la aceleración, en km/h. */
export const VELOCIDAD_ACELERACION_KMH = 30;

interface Plantilla {
  nombre: string;
  unidad: string;
  queLaMueve: string;
  mejorSi: MejorSi;
  decimales: number;
}

const PLANTILLAS: Record<ClaveTren, Plantilla> = {
  parRueda: {
    nombre: 'Par en las ruedas motrices',
    unidad: 'N·m',
    queLaMueve: 'Sube con más motores, más cilindrada y cajas de cambios de más relación; baja si una pieza del camino aguanta menos (el motor se ahoga) o si falta combustible.',
    mejorSi: 'sube',
    decimales: 0,
  },
  aceleracion: {
    nombre: `Tiempo de 0 a ${VELOCIDAD_ACELERACION_KMH} km/h`,
    unidad: 's',
    queLaMueve: 'Baja con más par en las ruedas, más agarre y menos masa; sube si el motor se ahoga o las ruedas patinan.',
    mejorSi: 'baja',
    decimales: 1,
  },
};

function cifra(clave: ClaveTren, valor: number | null, motivo?: string): CifraTren {
  const p = PLANTILLAS[clave];
  const c: CifraTren = { clave, nombre: p.nombre, valor, unidad: p.unidad, estimada: true, queLaMueve: p.queLaMueve, mejorSi: p.mejorSi, decimales: p.decimales };
  if (valor === null) c.motivo = motivo ?? 'no se puede calcular';
  return c;
}

export interface OpcionesTren {
  configs?: Record<Uid, ConfiguracionMotorCilindros>;
  /** Combustible de cada tanque, en L; si falta, lleno. */
  litros?: Record<Uid, number>;
  /** El aporte ya calculado de este mismo grafo (`aporteTren`), para no repetirlo en una hoja. */
  aporte?: AporteTren;
}

/**
 * Los motores de cilindros con un tanque con combustible en su grupo de cables: los únicos que dan par (D-32). Un motor armado a mano (D-63) cuenta con el uid
 * de su primer cilindro, el mismo de `planTren`, y le basta un tanque cableado a cualquiera de sus cilindros, como en la física del banco (`CombustionArmada`).
 */
export function motoresConCombustible(grafo: GrafoVehiculo, def: BuscarDef, litros: Record<Uid, number> = litrosIniciales(grafo, def)): Set<Uid> {
  const grupo = gruposPorCable(grafo);
  const gruposConCombustible = new Set<number>();
  for (const p of grafo.piezas) if (esTanque(p.tipo, def) && (litros[p.uid] ?? 0) > 0) gruposConCombustible.add(grupo.get(p.uid)!);
  const conCombustible = (uid: Uid) => gruposConCombustible.has(grupo.get(uid)!);
  return new Set(motoresQueQueman(grafoSinBridas(grafo), def).filter((m) => m.entradas.some(conCombustible)).map((m) => m.uid));
}

/** Lo que los motores de cilindros dan al vehículo, estimado a pleno acelerador y a 0 de velocidad. */
export interface AporteTren {
  /** Motores de cilindros con combustible, y de ellos los que tienen camino (o van por cable) y cilindros. */
  motores: number;
  /** Par total en las ruedas motrices, en N·m (con lo que aguantan las piezas del camino). */
  parNm: number;
  /** Potencia total que llega, en W. */
  potenciaW: number;
  /** Giro máximo de rueda que aguantan los motores, en rad/s (Infinity si no hay tope). */
  omegaRuedaMaxRadS: number;
  /** Radio de las ruedas motrices, en m (el menor), o null si no se sabe. */
  radioM: number | null;
  /** Cuántas ruedas reciben el par (para el agarre). 0 en el modo por cable: ahí lo reciben todas las ruedas con orden de acelerar. */
  ruedasMotrices: number;
  /** Si el motor se ahoga por una pieza del camino: cuánto baja el par, de 0 a 1 (1 = no baja). */
  fraccionPermitida: number;
  /** Por qué no hay aporte, si no hay. */
  motivo?: string;
  /** F19: lo que dará cada transmisión armada, también las que no llegan a las ruedas; ausente sin ninguna. Sus motores ya cuentan arriba, con la marcha que más empuja. */
  transmisiones?: TransmisionEstimada[];
  /** De ellas, las que mueven; y lo que ponen aparte los motores que van por cable, con el radio de sus ruedas. Ausentes si no mueve ninguna. */
  mueven?: TransmisionEstimada[];
  aparte?: { parNm: number; potenciaW: number };
}

const sinAporte = (motivo: string): AporteTren => ({ motores: 0, parNm: 0, potenciaW: 0, omegaRuedaMaxRadS: Infinity, radioM: null, ruedasMotrices: 0, fraccionPermitida: 1, motivo });

/** Lo que dan a las ruedas los motores que no son de cable eléctrico: los de cilindros, y todos los que van por una transmisión armada (F19). */
export function aporteTren(grafo: GrafoVehiculo, def: BuscarDef, o: OpcionesTren = {}): AporteTren {
  const arboles = arbolesDeGiro(grafo, def);
  if (arboles.length === 0) return aporteDePlan(grafo, def, o);
  const transmisiones = arboles.map((a) => estimarTransmision(a, grafo, def));
  const deEllas = aporteDeTransmisiones(transmisiones, grafo, def, o);
  const resto = aporteDePlan(grafo, def, o, new Set(arboles.map((a) => a.motor)));
  // Sin ninguna que mueva, manda lo demás; y si tampoco hay, el motivo es el de la transmisión: es la que se está armando.
  if (deEllas.motores === 0) return { ...(resto.motores > 0 ? resto : deEllas), transmisiones };
  const aparte = { parNm: resto.parNm, potenciaW: resto.potenciaW };
  if (resto.motores === 0) return { ...deEllas, transmisiones, aparte };
  return {
    motores: deEllas.motores + resto.motores,
    parNm: deEllas.parNm + resto.parNm,
    potenciaW: deEllas.potenciaW + resto.potenciaW,
    omegaRuedaMaxRadS: Math.min(deEllas.omegaRuedaMaxRadS, resto.omegaRuedaMaxRadS),
    radioM: Math.min(deEllas.radioM ?? Infinity, resto.radioM ?? Infinity),
    ruedasMotrices: deEllas.ruedasMotrices + resto.ruedasMotrices,
    fraccionPermitida: resto.fraccionPermitida,
    transmisiones,
    mueven: deEllas.mueven,
    aparte,
  };
}

/** Las transmisiones armadas a fondo: el par de la marcha que más empuja y el giro de rueda de la que más corre. Un motor sin energía no cuenta. */
function aporteDeTransmisiones(todas: readonly TransmisionEstimada[], grafo: GrafoVehiculo, def: BuscarDef, o: OpcionesTren): AporteTren {
  const quema = motoresConCombustible(grafo, def, o.litros);
  const conFuente = consumidoresConFuente(grafo, def);
  let motivo: string | undefined;
  const r = sinAporte('');
  for (const t of todas) {
    const { motor, ruedas, falta } = t.arbol;
    const pieza = grafo.piezas.find((p) => p.uid === motor)!;
    const electrico = def(pieza.tipo)?.categoria === 'motor';
    const propio = def(pieza.tipo)?.categoria === 'motor-propio';
    const parNm = parDeLaQueMasEmpuja(t);
    const porQueNo = parNm === null ? falta?.motivo : propio && motivoSinFuerza(pieza) ? motivoSinFuerza(pieza)! : (electrico ? conFuente : quema).has(motor) ? undefined : electrico ? 'el motor no tiene cable a una batería' : propio ? 'ningún tanque con combustible tiene cable a tu motor' : 'ningún tanque con combustible tiene cable al motor de cilindros';
    if (parNm === null || porQueNo) {
      motivo ??= porQueNo;
      continue;
    }
    const radioM = Math.min(...ruedas.map((u) => parametrosDeRueda(def, grafo, u)?.radioM ?? 0.3));
    r.motores++;
    (r.mueven ??= []).push(t);
    r.parNm += parNm;
    r.potenciaW += t.potenciaW;
    r.ruedasMotrices += ruedas.length;
    r.radioM = Math.min(r.radioM ?? Infinity, radioM);
    r.omegaRuedaMaxRadS = Math.min(r.omegaRuedaMaxRadS, Math.max(...t.marchas.map((m) => (m.marcha === REVERSA ? 0 : (m.velocidadMs ?? 0)))) / radioM);
  }
  if (r.motores === 0) return { ...r, ...(motivo ? { motivo } : {}) };
  delete r.motivo;
  return r;
}

function aporteDePlan(grafo: GrafoVehiculo, def: BuscarDef, o: OpcionesTren, menos: ReadonlySet<Uid> = new Set()): AporteTren {
  const vacio = sinAporte;
  const plan = planTren(grafo, def, o.configs);
  plan.motores = plan.motores.filter((m) => !menos.has(m.uid));
  // F24 (D-205): un motor del taller de motores sin transmisión no mueve ninguna rueda: se dice qué le falta.
  if (plan.motores.length === 0) return vacio(propiosSinCamino(grafo, def)[0]?.motivo ?? 'no hay motor de cilindros');
  const conCombustible = motoresConCombustible(grafo, def, o.litros);
  const acelerador: Record<Uid, number> = {};
  const combustible: Record<Uid, number> = {};
  for (const m of plan.motores) {
    acelerador[m.uid] = 1;
    combustible[m.uid] = conCombustible.has(m.uid) ? 1 : 0;
  }
  const s = calcularTren(plan, { acelerador, combustible });

  // Un motor sin transmisión mueve por cable a las ruedas con la orden de acelerar: si ninguna la tiene, el carro no anda (BL-T19-ARREGLOS, H2).
  const sinRuedas = motorSinRuedas(grafo, def);
  if (sinRuedas && plan.motores.every((m) => m.modo === 'implicito') && plan.motores.some((m) => conCombustible.has(m.uid) && m.resultado.cilindros.length > 0)) return vacio(sinRuedas.motivo);

  let parNm = s.implicito.parNm;
  let potenciaW = s.implicito.potenciaW;
  let omegaMax = s.implicito.omegaMaxRadS;
  let motores = plan.motores.filter((m) => m.modo === 'implicito' && conCombustible.has(m.uid) && m.resultado.cilindros.length > 0).length;
  const ruedasMotrices = new Set<Uid>();
  const radios: number[] = [];
  let fraccion = 1;
  for (const m of plan.motores) {
    if (m.modo === 'implicito' || !conCombustible.has(m.uid)) continue;
    const salida = s.motores.find((x) => x.uid === m.uid)!;
    if (salida.parMotorNm <= 0 || m.ramas.length === 0) continue;
    motores++;
    fraccion = Math.min(fraccion, salida.fraccionPermitida);
    // Potencia del motor, con la fracción que deja pasar el camino (el par baja, y con él la potencia a las mismas rpm).
    potenciaW += m.resultado.potenciaKW * 1000 * salida.fraccionPermitida;
    for (const r of m.ramas) {
      ruedasMotrices.add(r.rueda);
      omegaMax = Math.min(omegaMax, ((m.resultado.rpmMax * 2 * Math.PI) / 60) / Math.max(r.ganancia, 1e-9));
    }
  }
  for (const [rueda, par] of s.parRuedaNm) {
    parNm += Math.abs(par);
    const r = parametrosDeRueda(def, grafo, rueda)?.radioM;
    if (r) radios.push(r);
  }
  if (motores === 0) {
    const sinCamino = plan.motores.some((m) => m.modo === 'sin-camino');
    const sinComb = plan.motores.some((m) => !conCombustible.has(m.uid));
    return vacio(sinComb ? 'ningún tanque con combustible tiene cable al motor de cilindros' : sinCamino ? 'el motor de cilindros no tiene camino de uniones hasta ninguna rueda' : 'el motor de cilindros no tiene cilindros');
  }
  if (plan.implicito) {
    const ruedas = grafo.piezas.filter((p) => esCategoriaRueda(def(p.tipo)?.categoria));
    for (const r of ruedas) {
      const radio = parametrosDeRueda(def, grafo, r.uid)?.radioM;
      if (radio) radios.push(radio);
    }
  }
  return { motores, parNm, potenciaW, omegaRuedaMaxRadS: omegaMax, radioM: radios.length ? Math.min(...radios) : null, ruedasMotrices: ruedasMotrices.size, fraccionPermitida: fraccion };
}

/**
 * Segundos de 0 a `kmh`, integrando la fuerza en la rueda (par ÷ radio, recortado por potencia ÷ velocidad y por el agarre) contra la rodadura
 * y el aire. null si no llega (la fuerza no vence a la resistencia antes de esa velocidad).
 */
export function tiempoHastaKmh(args: { masaKg: number; parNm: number; potenciaW: number; radioM: number; agarreN: number; cdA: number }, kmh = VELOCIDAD_ACELERACION_KMH): number | null {
  const { masaKg: m, parNm, potenciaW, radioM, agarreN, cdA } = args;
  if (!(m > 0) || !(radioM > 0)) return null;
  const objetivo = kmh / 3.6;
  const dt = 0.01;
  let v = 0;
  let t = 0;
  while (v < objetivo) {
    const traccion = Math.min(parNm / radioM, potenciaW / Math.max(v, 0.5), agarreN);
    const resistencia = COEF_RODADURA * m * GRAVEDAD_REF + 0.5 * DENSIDAD_AIRE_NIVEL_MAR * cdA * v * v;
    const a = (traccion - resistencia) / m;
    if (a < 0.005) return null;
    v += a * dt;
    t += dt;
    if (t > 600) return null;
  }
  return t;
}

/**
 * Velocidad en m/s donde la fuerza en la rueda, min(par ÷ radio, potencia ÷ v), iguala a la rodadura y el aire. Un motor de cilindros da par
 * plano hasta unas pocas rpm y a partir de ahí potencia plana: a media velocidad el tope es el par, no la potencia (por eso no sirve `velocidadEquilibrio`).
 */
export function velocidadConParTopeMs(args: { masaKg: number; parNm: number; potenciaW: number; radioM: number; cdA: number }): number {
  const { masaKg: m, parNm, potenciaW, radioM, cdA } = args;
  const sobra = (v: number) => Math.min(parNm / radioM, potenciaW / Math.max(v, 1e-6)) - (COEF_RODADURA * m * GRAVEDAD_REF + 0.5 * DENSIDAD_AIRE_NIVEL_MAR * cdA * v * v);
  let lo = 0;
  let hi = 400;
  if (sobra(hi) > 0) return hi;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (sobra(mid) > 0) lo = mid;
    else hi = mid;
  }
  return lo;
}

/** Los motores eléctricos con energía que mueven las ruedas por cable: los de una transmisión armada ya cuentan en su aporte. Puro. */
export function electricosPorCable(grafo: GrafoVehiculo, def: BuscarDef, a: AporteTren): GrafoVehiculo['piezas'] {
  if (motorSinRuedas(grafo, def)) return [];
  const conFuente = consumidoresConFuente(grafo, def);
  const armados = new Set(a.transmisiones?.map((t) => t.arbol.motor));
  return grafo.piezas.filter((p) => def(p.tipo)?.categoria === 'motor' && conFuente.has(p.uid) && !armados.has(p.uid));
}

/**
 * Lo que alcanzan las transmisiones que mueven el vehículo, con lo que ayudan sus motores por cable (BL-T19-ARREGLOS, H8): la fuerza de cada una sale de `alcanceDe`, con sus marchas, sus
 * pérdidas y su patinazo. null si no mueve ninguna. Pura.
 */
export function alcanceConTransmision(grafo: GrafoVehiculo, def: BuscarDef, a: AporteTren, masaKg: number, electricos: { parNm: number; potenciaW: number }): { velocidadMs: number; tiempoS: AlcanceDeTransmision['tiempoS'] } | null {
  if (!a.mueven?.length) return null;
  const radioM = a.radioM ?? 0.3;
  const par = (a.aparte?.parNm ?? 0) + electricos.parNm;
  const potencia = (a.aparte?.potenciaW ?? 0) + electricos.potenciaW;
  const porCable = (v: number) => Math.min(par / radioM, potencia / Math.max(v, 0.5));
  const ruta = { masaKg, cdA: cdACuerpoVehiculoM2(grafo, def) };
  const otras = a.mueven.slice(1).map((t) => alcanceDe(t, grafo, def, ruta));
  const ayuda = (v: number) => porCable(v) + otras.reduce((s, x) => s + x.empujaN(v), 0);
  const primera = alcanceDe(a.mueven[0]!, grafo, def, { ...ruta, otrosN: ayuda });
  const sobra = (v: number) => primera.empujaN(v) + ayuda(v) - resisteN(ruta, v);
  // La más alta que se sostiene, sin pasar de lo que giran los motores.
  const tope = a.omegaRuedaMaxRadS * radioM;
  const salto = tope / 200;
  let hi = tope;
  if (sobra(tope) < 0) {
    let lo = tope;
    while (lo > 0 && sobra(lo) < 0) [hi, lo] = [lo, lo - salto];
    lo = Math.max(0, lo);
    for (let i = 0; i < 24; i++) {
      const m = (lo + hi) / 2;
      if (sobra(m) < 0) hi = m;
      else lo = m;
    }
    hi = lo;
  }
  return { velocidadMs: hi, tiempoS: primera.tiempoS };
}

/** Las dos cifras del tren motriz (par en rueda y tiempo de 0 a 30 km/h). Sin motor de cilindros, o sin camino o combustible, salen «—» con su motivo. */
export function cifrasTren(grafo: GrafoVehiculo, def: BuscarDef, o: OpcionesTren = {}): HojaTren {
  const a = o.aporte ?? aporteTren(grafo, def, o);
  const electricos = electricosPorCable(grafo, def, a);
  const parElectrico = electricos.reduce((s, p) => s + (def(p.tipo)?.stats.find((x) => x.clave === 'par')?.valor ?? 0), 0);
  const potenciaElectrica = electricos.reduce((s, p) => s + (def(p.tipo)?.stats.find((x) => x.clave === 'potencia')?.valor ?? 0), 0);
  if (a.motores === 0 && electricos.length === 0) return { parRueda: cifra('parRueda', null, a.motivo), aceleracion: cifra('aceleracion', null, a.motivo) };

  const parNm = a.parNm + parElectrico;
  const potenciaW = a.potenciaW + potenciaElectrica;
  const ruedas = grafo.piezas.filter((p) => esCategoriaRueda(def(p.tipo)?.categoria));
  // Un motor armado sin nada que mover (en la mesa del banco) no pone par en ninguna rueda (D-154).
  const sinDonde = ruedas.length === 0 && a.ruedasMotrices === 0 && motoresArmados(grafoSinBridas(grafo), def).length > 0;
  const parRueda = sinDonde ? cifra('parRueda', null, 'no hay ruedas') : cifra('parRueda', parNm);

  const masa = grafo.piezas.reduce((s, p) => s + (def(p.tipo) ? masaPiezaKg(def(p.tipo)!, p) : 0), 0);
  if (ruedas.length === 0 || masa <= 0) return { parRueda, aceleracion: cifra('aceleracion', null, ruedas.length === 0 ? 'no hay ruedas' : 'no hay piezas') };
  const radio = a.radioM ?? Math.min(...ruedas.map((r) => parametrosDeRueda(def, grafo, r.uid)?.radioM ?? 0.3));
  const mu = Math.min(...ruedas.map((r) => parametrosDeRueda(def, grafo, r.uid)?.agarreMu ?? 1));
  // Agarre: con camino propio, solo cuentan las ruedas que reciben el par; por cable, todas.
  const fraccionAgarre = a.ruedasMotrices > 0 ? a.ruedasMotrices / ruedas.length : 1;
  const conTransmision = alcanceConTransmision(grafo, def, a, masa, { parNm: parElectrico, potenciaW: potenciaElectrica });
  const t = conTransmision ? conTransmision.tiempoS(VELOCIDAD_ACELERACION_KMH / 3.6) : tiempoHastaKmh({ masaKg: masa, parNm, potenciaW, radioM: radio, agarreN: mu * masa * GRAVEDAD_REF * fraccionAgarre, cdA: cdACuerpoVehiculoM2(grafo, def) });
  return { parRueda, aceleracion: t === null ? cifra('aceleracion', null, `el vehículo no llega a ${VELOCIDAD_ACELERACION_KMH} km/h: el par o el agarre no vencen a la resistencia`) : cifra('aceleracion', t) };
}
