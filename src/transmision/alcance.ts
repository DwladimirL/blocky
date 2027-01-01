// Nodo `transmision-armada` (F19, D-6, BL-T19-ARREGLOS, H8): hasta dónde corre un vehículo con su transmisión y cuánto tarda en tomar velocidad, sin la física. La velocidad es donde lo que
// empuja (la curva del motor con las pérdidas, y no más de lo que agarran sus ruedas) iguala a la rodadura y el aire. El tiempo sale de correr en línea recta la misma `TransmisionArmada` de
// la prueba, con sus cambios, su embrague y su patinazo. Puro.
import type { Uid } from '../contratos/comunes';
import { REVERSA, type ArbolGiro } from '../contratos/transmision';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import { cdACuerpoVehiculoM2, COEF_RODADURA, DENSIDAD_AIRE_NIVEL_MAR } from '../fisica/constantes';
import { centroDeMasa, esCategoriaRueda, masaPiezaKg, parametrosDeRueda } from '../fisica/ruedas';
import { convertidor, EFICIENCIA_CARDAN, EFICIENCIA_DIFERENCIAL, eficienciaCaja, parEmbragueNm } from '../taller-motores/transmision';
import type { MotorDeTransmision } from '../contratos/transmision';
import { nodosDeGiro } from '../contratos/transmision';
import { esperaMotorPropio } from '../motor-propio/puerto';
import type { BuscarDef } from '../vehiculo/geometria';
import { GRAVEDAD_REF } from '../vehiculo/geometria';
import { vehiculoUnido } from '../vehiculo/unido';
import { crearConductor } from './automatico';
import { arbolesDeGiro } from './arbol';
import { estimarTransmision, type TransmisionEstimada } from './estimar';
import { conMasaDeTransmision, medidasDeTransmision, type ConfigArmada } from './medidas';
import { motorDeTransmision } from './motores';
import { TransmisionArmada } from './paso';

const RAD_S = Math.PI / 30;
/** Un paso de la prueba, en s: `TransmisionArmada` está hecha para él. */
const PASO_S = 1 / 60;
/** Lo más que se corre la transmisión para saber cuánto tarda, en s. Lo que tarda más se termina con las fuerzas, que a esa altura cambian despacio. */
const MAX_CORRIDA_S = 8;
/** Lo que está parado en ralentí antes de acelerar, en s: la primera ya entró. */
const EN_RALENTI_S = 0.5;
/** Lo que sigue agarrando una rueda que patina a fondo, sobre lo que agarra rodando (`LlantaMotriz`). */
const AGARRE_PATINANDO = 0.87;
/** A esta parte de las vueltas del corte ya se dio todo: el par baja a cero justo antes. */
const AL_CORTE = 0.97;

/** Los últimos tiempos corridos, por todo lo que los decide. */
const tiempos = new Map<string, number | null>();
const MAX_TIEMPOS = 16;

/** Lo que se sabe del vehículo sin simularlo. */
export interface VehiculoEnRuta {
  masaKg: number;
  /** Área de frente por su coeficiente de arrastre, en m². */
  cdA: number;
  /** Lo que empujan a esa velocidad los motores que no van por esta transmisión, en N. */
  otrosN?: (velMs: number) => number;
}

export interface AlcanceDeMarcha {
  marcha: number;
  /** Hasta dónde llega de verdad en llano con esa marcha, en m/s; 0 si no vence ni la rodadura. */
  velocidadMs: number;
  /** Qué la detiene: las vueltas del motor, la fuerza contra el aire, o el agarre de las ruedas. */
  topa: 'vueltas' | 'aire' | 'agarre';
}
export interface AlcanceDeTransmision {
  /** Una por cada marcha de `estimarTransmision`, en su orden. Vacío si el camino no llega a las ruedas. */
  marchas: AlcanceDeMarcha[];
  /** El par que llega a las ruedas a esa velocidad con la marcha hacia adelante que más empuja, ya recortado por el agarre, como fuerza en N. */
  empujaN: (velMs: number) => number;
  /** Segundos de 0 a esa velocidad con el acelerador a fondo, cambiando sola; null si no llega. */
  tiempoS: (velMs: number) => number | null;
}

/** Lo que carga cada rueda con el vehículo quieto en llano, en N: resortes iguales bajo un cuerpo rígido, cada uno con su sitio respecto del centro de masa. */
export function cargasEnRuedasN(grafo: GrafoVehiculo, def: BuscarDef, masaKg: number): Map<Uid, number> {
  const ruedas = grafo.piezas.filter((p) => esCategoriaRueda(def(p.tipo)?.categoria));
  const peso = masaKg * GRAVEDAD_REF;
  if (!ruedas.length) return new Map();
  const cm = centroDeMasa(grafo, def);
  const xs = ruedas.map((r) => [r.posicion[0] - cm.x, r.posicion[2] - cm.z] as const);
  // Carga = a + b·x + c·z, con la suma igual al peso y los dos momentos en cero.
  const n = ruedas.length;
  const s = (f: (x: number, z: number) => number) => xs.reduce((t, [x, z]) => t + f(x, z), 0);
  const m: number[][] = [
    [n, s((x) => x), s((_, z) => z), peso],
    [s((x) => x), s((x) => x * x), s((x, z) => x * z), 0],
    [s((_, z) => z), s((x, z) => x * z), s((_, z) => z * z), 0],
  ];
  for (let i = 0; i < 3; i++) {
    const p = m.slice(i).reduce((mejor, f, k) => (Math.abs(f[i]!) > Math.abs(m[mejor]![i]!) ? i + k : mejor), i);
    [m[i], m[p]] = [m[p]!, m[i]!];
    // Todas en una línea: en ese sentido no hay con qué inclinarse.
    if (Math.abs(m[i]![i]!) < 1e-9) {
      m[i] = [0, 0, 0, 0];
      m[i]![i] = 1;
      continue;
    }
    for (let j = 0; j < 3; j++) {
      if (j === i) continue;
      const k = m[j]![i]! / m[i]![i]!;
      for (let c = i; c < 4; c++) m[j]![c]! -= k * m[i]![c]!;
    }
  }
  const [a, b, c] = [0, 1, 2].map((i) => m[i]![3]! / m[i]![i]!) as [number, number, number];
  const cargas = xs.map(([x, z]) => Math.max(0, a + b * x + c * z));
  const total = cargas.reduce((t, x) => t + x, 0) || 1;
  return new Map(ruedas.map((r, i) => [r.uid, (cargas[i]! * peso) / total]));
}

export const resisteN = (v: VehiculoEnRuta, velMs: number): number => COEF_RODADURA * v.masaKg * GRAVEDAD_REF + 0.5 * DENSIDAD_AIRE_NIVEL_MAR * v.cdA * velMs * velMs;

/** Desde aquí, en m, el empuje de una sola rueda va tan lejos del centro de masa que el carro se tuerce. Una rueda motriz en el medio no llega. */
const LADEO_M = 0.1;
/** Por qué no hay velocidad máxima con una sola rueda en el diferencial, puesta a un lado. */
export const MOTIVO_TIRA_DE_UN_LADO = 'al diferencial le falta una rueda y el carro tira de un lado';

/** El diferencial que mueve una sola rueda, puesta a un lado del carro; null si empuja parejo. La fuerza llega bien, pero el carro gira en vez de correr. `grafo`: sin lo suelto. Pura. */
export function tiraDeUnLado(arbol: ArbolGiro, grafo: GrafoVehiculo, def: BuscarDef): Uid | null {
  const cojo = arbol.falta ? undefined : nodosDeGiro(arbol.raiz).find((n) => n.papel === 'diferencial' && n.salidas.length === 1 && n.salidas[0]!.papel === 'rueda');
  if (!cojo) return null;
  const xs = grafo.piezas.filter((p) => arbol.ruedas.includes(p.uid)).map((p) => p.posicion[0]);
  const alLado = xs.reduce((s, x) => s + x, 0) / Math.max(1, xs.length) - centroDeMasa(grafo, def).x;
  return Math.abs(alLado) > LADEO_M ? cojo.pieza : null;
}

/** Lo más que las ruedas motrices de un árbol pueden empujar sin patinar, en N. Con un diferencial abierto manda la que menos agarra, que las dos reciben lo mismo. */
function agarreN(arbol: ArbolGiro, medidas: ReadonlyMap<Uid, ConfigArmada>, topes: ReadonlyMap<Uid, number>): number {
  const de = (n: ArbolGiro['raiz']): number => {
    if (n.papel === 'rueda') return topes.get(n.pieza) ?? 0;
    const s = n.salidas.map(de);
    return n.papel === 'diferencial' && medidas.get(n.pieza)!.diferencial === 'abierto' ? s.length * Math.min(...s) : s.reduce((a, x) => a + x, 0);
  };
  return de(arbol.raiz);
}

/** El par que sale del acople con el eje de la caja a esas vueltas. Más despacio que el ralentí el embrague patina: vale lo que el motor da ahí. */
function parDelAcopleNm(t: ConfigArmada, motor: MotorDeTransmision, rpmEje: number): number {
  const par = (rpm: number) => motor.parNm(rpm, 1);
  if (t.acople === 'embrague') return Math.min(parEmbragueNm(t), par(Math.max(rpmEje, motor.rpmAgarre ?? 1.1 * motor.ralentiRpm)));
  if (t.convertidorBloqueo && rpmEje > 1.5 * motor.ralentiRpm) return Math.min(parEmbragueNm(t), par(rpmEje));
  // Sin trabar, el motor gira donde el aceite le quita todo lo que da.
  let [lo, hi] = [rpmEje, motor.rpmCorte];
  for (let i = 0; i < 24; i++) {
    const m = (lo + hi) / 2;
    if (convertidor(t.convertidorDiametroMm, m, rpmEje).parBombaNm < par(m)) lo = m;
    else hi = m;
  }
  return convertidor(t.convertidorDiametroMm, lo, rpmEje).parTurbinaNm;
}

/** Hasta dónde llega esa transmisión en este vehículo. `grafo`: el mismo de `estimada`, sin lo suelto. */
export function alcanceDe(estimada: TransmisionEstimada, grafo: GrafoVehiculo, def: BuscarDef, ruta: VehiculoEnRuta): AlcanceDeTransmision {
  const { arbol } = estimada;
  if (arbol.falta || !arbol.ruedas.length || !(ruta.masaKg > 0)) return { marchas: [], empujaN: () => 0, tiempoS: () => null };
  const motor = motorDeTransmision(grafo, def, arbol.motor);
  const medidas = medidasDeTransmision(arbol, grafo, def);
  const nodos = nodosDeGiro(arbol.raiz);
  const t = medidas.get(nodos.find((n) => n.papel === 'caja')!.pieza)!;
  const cargas = cargasEnRuedasN(grafo, def, ruta.masaKg);
  const rueda = new Map(arbol.ruedas.map((u) => [u, parametrosDeRueda(def, grafo, u)!]));
  // Quien pide más de lo que agarra, patina: y patinando agarra menos.
  const agarra = AGARRE_PATINANDO * agarreN(arbol, medidas, new Map(arbol.ruedas.map((u) => [u, (cargas.get(u) ?? 0) * rueda.get(u)!.agarreMu])));
  const pierde = nodos.reduce((s, n) => s * (n.papel === 'cardan' ? EFICIENCIA_CARDAN : 1), eficienciaCaja(t) * (nodos.some((n) => n.papel === 'diferencial') ? EFICIENCIA_DIFERENCIAL : 1));

  /** Lo que empujaría una marcha si las ruedas agarraran todo, en N. `alCorteMs`: su velocidad con el motor en el corte. */
  const pideN = (alCorteMs: number, velMs: number): number => {
    const vueltasPorMs = motor.rpmCorte / alCorteMs;
    return parDelAcopleNm(t, motor, velMs * vueltasPorMs) * vueltasPorMs * RAD_S * pierde;
  };
  const otros = ruta.otrosN ?? (() => 0);
  const alcance = (alCorteMs: number): Omit<AlcanceDeMarcha, 'marcha'> => {
    const sobra = (v: number) => Math.min(agarra, pideN(alCorteMs, v)) + otros(v) - resisteN(ruta, v);
    let hi = alCorteMs;
    if (sobra(hi) < 0) {
      // Desde arriba, la primera velocidad que sí sostiene.
      let lo = hi;
      const salto = alCorteMs / 48;
      while (lo > 0 && sobra(lo) < 0) [hi, lo] = [lo, lo - salto];
      if (lo <= 0) return { velocidadMs: 0, topa: pideN(alCorteMs, 0) > agarra ? 'agarre' : 'aire' };
      for (let i = 0; i < 24; i++) {
        const m = (lo + hi) / 2;
        if (sobra(m) < 0) hi = m;
        else lo = m;
      }
      hi = lo;
    }
    // En el corte el par cae a cero de golpe: pegado a él, llega.
    if (hi >= AL_CORTE * alCorteMs) return { velocidadMs: alCorteMs, topa: 'vueltas' };
    return { velocidadMs: hi, topa: pideN(alCorteMs, hi) > agarra ? 'agarre' : 'aire' };
  };
  const adelante = estimada.marchas.filter((m) => m.marcha !== REVERSA && m.velocidadMs);
  const empujaN = (v: number) => Math.max(0, ...adelante.map((m) => (v > m.velocidadMs! ? 0 : Math.min(agarra, pideN(m.velocidadMs!, v)))));

  const correr = (metaMs: number): number | null => {
    const tr = new TransmisionArmada(arbol, grafo, def, motor);
    const conductor = crearConductor();
    let [v, s] = [0, -EN_RALENTI_S];
    for (; v < metaMs && s < MAX_CORRIDA_S; s += PASO_S) {
      const m = conductor.decidir({ dtS: PASO_S, mando: s < 0 ? 0 : 1, avanceMs: v, puesta: tr.marchaPuesta, cambiando: tr.cambiando, marchas: tr.marchas.length, rpmCorte: motor.rpmCorte, ralentiRpm: motor.ralentiRpm, rpmEn: (x) => tr.rpmRodando(x) });
      const { ruedas } = tr.paso({
        dtS: PASO_S,
        gas: m.gas,
        marcha: m.marcha,
        ruedas: arbol.ruedas.map((pieza) => {
          const p = rueda.get(pieza)!;
          return { pieza, sueloMs: v, radioM: p.radioM, inerciaKgM2: 0.5 * p.masaKg * p.radioM ** 2, cargaN: cargas.get(pieza) ?? 0, agarreMu: p.agarreMu, frenoNm: 0 };
        }),
      });
      const empuja = ruedas.reduce((x, r) => x + r.parNm / rueda.get(r.pieza)!.radioM, 0) + otros(v);
      v = Math.max(0, v + ((empuja - (v > 0 || empuja > resisteN(ruta, 0) ? resisteN(ruta, v) : empuja)) / ruta.masaKg) * PASO_S);
    }
    // Lo que tarda más: con las fuerzas, a pasos que crecen con lo que lleva.
    while (v < metaMs) {
      const a = (empujaN(v) + otros(v) - resisteN(ruta, v)) / ruta.masaKg;
      if (a < 0.005 || s > 600) return null;
      const dt = Math.min(0.1, (metaMs - v) / a);
      v += a * dt + 1e-9;
      s += dt;
    }
    return s;
  };
  // Correrla cuesta unos milisegundos, y la hoja se vuelve a pedir con cada pieza que se pone lejos de la transmisión: con lo mismo, el mismo tiempo.
  const tiempoS = (metaMs: number): number | null => {
    const curva = [0.1, 0.25, 0.4, 0.55, 0.7, 0.85, 1].map((x) => motor.parNm(x * motor.rpmCorte, 1));
    const clave = JSON.stringify([metaMs, ruta.masaKg, ruta.cdA, [0, metaMs / 2, metaMs].map(otros), motor.rpmCorte, motor.ralentiRpm, motor.rpmAgarre, motor.inerciaKgM2, curva, nodos.map((n) => [n.papel, n.salidas.length, medidas.get(n.pieza)]), arbol.ruedas.map((u) => [cargas.get(u), rueda.get(u)])]);
    let s = tiempos.get(clave);
    if (s === undefined) {
      s = correr(metaMs);
      if (tiempos.size >= MAX_TIEMPOS) tiempos.delete(tiempos.keys().next().value!);
      tiempos.set(clave, s);
    }
    return s;
  };
  return { marchas: estimada.marchas.map((m) => ({ marcha: m.marcha, ...(m.velocidadMs ? alcance(m.velocidadMs) : { velocidadMs: 0, topa: 'vueltas' as const }) })), empujaN, tiempoS };
}

const memo = new WeakMap<object, WeakMap<BuscarDef, ReadonlyMap<Uid, AlcanceDeTransmision>>>();

/** El alcance de cada transmisión del vehículo que llega a las ruedas, por su motor, cada una sola. Lo suelto no pesa. Una vez por grafo. Pura. */
export function alcancesDelVehiculo(completo: GrafoVehiculo, deCatalogo: BuscarDef): ReadonlyMap<Uid, AlcanceDeTransmision> {
  let porDef = memo.get(completo);
  if (!porDef) {
    porDef = new WeakMap();
    // F24: sin el código de un motor propio todavía no hay cifras; al bajar, se calcula de nuevo.
    if (!esperaMotorPropio(completo)) memo.set(completo, porDef);
  }
  let r = porDef.get(deCatalogo);
  if (!r) {
    const { grafo, def } = conMasaDeTransmision(vehiculoUnido(completo, deCatalogo), deCatalogo);
    const arboles = arbolesDeGiro(grafo, def).filter((a) => !a.falta);
    const ruta = arboles.length ? { masaKg: grafo.piezas.reduce((s, p) => s + (def(p.tipo) ? masaPiezaKg(def(p.tipo)!, p) : 0), 0), cdA: cdACuerpoVehiculoM2(grafo, def) } : { masaKg: 0, cdA: 0 };
    porDef.set(deCatalogo, (r = new Map(arboles.map((a) => [a.motor, alcanceDe(estimarTransmision(a, grafo, def), grafo, def, ruta)]))));
  }
  return r;
}
