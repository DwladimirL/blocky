// Nodo `calculo-stats` (D-6): stats estimados del grafo, sin simular, y la diferencia entre dos grafos.
import { Vector3 } from 'three';
import type { CambioStat, ClaveStat, CifraStat, DiferenciaStats, HojaStats, MejorSi, Sentido } from '../contratos/stats';
import { CLAVES_STAT } from '../contratos/stats';
import { descomponerAire } from '../contratos/vistas';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import { motoresQueQueman } from '../energia/combustible';
import { grafoAlDia } from '../motor-propio/puerto';
import { consumidoresConFuente } from '../energia/red';
import { cdACuerpoVehiculoM2, COEF_RODADURA, DENSIDAD_AIRE_NIVEL_MAR, fuerzaAireAletaN } from '../fisica/constantes';
import { datosAletas } from '../fisica/aletas';
import { datosCohete } from '../fisica/cohete';
import { centroDePieza, esCategoriaRueda, masaPiezaKg, parametrosDeRueda } from '../fisica/ruedas';
import { conMasaDeTransmision, grafoSinBridas, motorSinRuedas, MOTIVO_TIRA_DE_UN_LADO, tiraDeUnLado } from '../transmision';
import type { BuscarDef } from '../vehiculo/geometria';
import { cajaVehiculo, GRAVEDAD_REF } from '../vehiculo/geometria';
import { bloquesSinTapa } from '../vehiculo/reconocer-mecanismos';
import { vehiculoUnido } from '../vehiculo/unido';
import { cifrasCarro } from './carro';
import { cifrasCohete, empujeEfectivoN } from './cohete';
import type { ClaveMotor } from './motor';
import { CLAVES_MOTOR, cifrasMotor } from './motor';
import type { ClaveMecanismo } from './mecanismo';
import { cifrasHojaMecanismo } from './mecanismo';
import { cifrasTransmision } from './transmision';
import type { ClaveTren } from './tren';
import { alcanceConTransmision, aporteTren, CLAVES_TREN, cifrasTren, electricosPorCable, velocidadConParTopeMs } from './tren';
import { motivoMallaAbierta, resumenMallas } from './mallas';

/** Motivo de la «Potencia» eléctrica con un motor armado a mano y ninguno eléctrico (D-154): sí hay motor, pero la suya sale en `potenciaMotor`. */
export const MOTIVO_POTENCIA_ARMADO = 'esta es la de motores eléctricos; la del motor que armaste está en «Potencia del motor»';
/** Lo mismo con un motor de cilindros del catálogo (BL-T19-ARREGLOS, H5). */
export const MOTIVO_POTENCIA_CILINDROS = 'esta es la de motores eléctricos; la del motor de cilindros está en «Potencia del motor»';
/** Lo mismo con uno del taller de motores (F24). */
export const MOTIVO_POTENCIA_PROPIO = 'esta es la de motores eléctricos; la de tu motor está en «Potencia del motor»';
/** Motivo de las cifras del motor con uno armado a mano sin su culata en la tapa (D-151, BL-T17-ARREGLOS): no empuja. */
export const MOTIVO_SIN_CULATA = 'al motor le falta la culata en la tapa del bloque: sin ella no empuja';

/** Más despacio que esto, en m/s, un carro con su transmisión no anda. */
const ANDA_MS = 0.1;
export const MOTIVO_NO_AGARRA = 'las ruedas motrices no agarran lo bastante para mover el carro';

/** Velocidad de referencia para la sustentación, en km/h. */
export const VELOCIDAD_REF_SUSTENTACION_KMH = 100;

interface Plantilla {
  nombre: string;
  unidad: string;
  queLaMueve: string;
  mejorSi: MejorSi;
  decimales: number;
}

/** Las dos cifras del carro (`distanciaFrenado`, `radioGiro`) salen de `./carro` las dos del cohete (`tiempoEmpuje`, `altitudMax`) de `./cohete` las siete del motor de cilindros de `./motor`, las dos del tren motriz de `./tren` y las tres de F4 de `./mecanismo`: no tienen plantilla aquí. */
type ClaveConPlantilla = Exclude<ClaveStat, 'distanciaFrenado' | 'radioGiro' | 'tiempoEmpuje' | 'altitudMax' | ClaveMotor | ClaveTren | ClaveMecanismo>;

const PLANTILLAS: Record<ClaveConPlantilla, Plantilla> = {
  masa: { nombre: 'Masa', unidad: 'kg', queLaMueve: 'Sube con cada pieza y con la densidad; baja al quitar piezas o usar materiales ligeros. En una pieza con malla, baja con huecos y booleanas que restan; sube al extruir o empujar hacia afuera.', mejorSi: 'baja', decimales: 0 },
  centroMasaAltura: { nombre: 'Centro de masa (altura)', unidad: 'm', queLaMueve: 'Sube con piezas pesadas arriba; baja con peso cerca del suelo (más estable).', mejorSi: 'baja', decimales: 2 },
  potencia: { nombre: 'Potencia', unidad: 'W', queLaMueve: 'Sube con motores cableados a una batería; baja si un motor queda sin cable.', mejorSi: 'sube', decimales: 0 },
  empuje: { nombre: 'Empuje', unidad: 'N', queLaMueve: 'Sube con propulsores cableados; baja si les falta energía.', mejorSi: 'sube', decimales: 0 },
  empujePeso: { nombre: 'Empuje / peso', unidad: '×', queLaMueve: 'Sube con más empuje; baja con más masa. Más de 1 despega en vertical.', mejorSi: 'sube', decimales: 2 },
  balanceEnergia: { nombre: 'Balance de energía', unidad: 'W', queLaMueve: 'Sube con baterías o generadores; baja con cada consumidor a pleno.', mejorSi: 'sube', decimales: 0 },
  autonomia: { nombre: 'Autonomía de la batería', unidad: 'min', queLaMueve: 'A pleno. Sube con capacidad de batería; baja con consumidores más potentes.', mejorSi: 'sube', decimales: 1 },
  velocidadMax: { nombre: 'Velocidad máxima', unidad: 'km/h', queLaMueve: 'Sube con potencia y ruedas grandes; baja con masa y área frontal (arrastre).', mejorSi: 'sube', decimales: 0 },
  sustentacion: { nombre: `Sustentación a ${VELOCIDAD_REF_SUSTENTACION_KMH} km/h`, unidad: 'N', queLaMueve: 'Sube con alas y aletas más grandes, con el frente inclinado hacia arriba, y con más velocidad; baja con aletas de canto al aire o inclinadas hacia abajo (alerón).', mejorSi: 'sube', decimales: 0 },
};

function cifra(clave: ClaveConPlantilla, valor: number | null, motivo?: string): CifraStat {
  const p = PLANTILLAS[clave];
  const c: CifraStat = { clave, nombre: p.nombre, valor, unidad: p.unidad, estimada: true, queLaMueve: p.queLaMueve, mejorSi: p.mejorSi, decimales: p.decimales };
  if (valor === null) c.motivo = motivo ?? 'no se puede calcular';
  return c;
}

function stat(def: BuscarDef, tipo: string, clave: string): number | undefined {
  return def(tipo)?.stats.find((s) => s.clave === clave)?.valor;
}

/** Motivos de la sustentación «—» (criterio 4 de F8). */
export const MOTIVO_SIN_ALAS_NI_ALETAS = 'no hay alas ni aletas';
export const MOTIVO_ALETAS_SIN_INCLINAR = 'ninguna aleta está inclinada contra el aire: de canto o de lado no sustentan';

/** Una aleta sustenta si a la velocidad de referencia da al menos esto, en N (con 0 decimales, menos se vería «0 N»). */
const SUSTENTACION_MIN_N = 0.5;

/**
 * Sustentación a `VELOCIDAD_REF_SUSTENTACION_KMH`, en N (criterio 4 de F8, hallazgo 10 de BL-F7-VIVO): la suma de la fuerza de cada aleta
 * (`fuerzaAireAletaN`, la fórmula de la física y de la capa de aire) con el viento de frente, descompuesta como la capa (`descomponerAire`):
 * un vehículo sin propulsor va hacia +Z; un cohete, a lo largo de su eje. Las piezas de categoría `ala` que no declaran `cn` suman ½·ρ·v²·área·CL,
 * como antes (ninguna del catálogo lo hace hoy). Sin alas ni aletas, o sin ninguna que sustente: null con su motivo, nunca 0.
 */
export function sustentacionRef(grafo: GrafoVehiculo, def: BuscarDef, kmh = VELOCIDAD_REF_SUSTENTACION_KMH): { valor: number | null; motivo?: string } {
  const rapidez = kmh / 3.6;
  const dc = datosCohete(grafo, def);
  const vel = (dc ? dc.ejeLocal.clone().normalize() : new Vector3(0, 0, 1)).multiplyScalar(rapidez);
  const aletas = dc ? dc.aletas : datosAletas(grafo, def);
  const alas = grafo.piezas.filter((p) => {
    const d = def(p.tipo);
    return d?.categoria === 'ala' && !d.stats.some((s) => s.clave === 'cn');
  });
  if (aletas.length === 0 && alas.length === 0) return { valor: null, motivo: MOTIVO_SIN_ALAS_NI_ALETAS };
  const velV: [number, number, number] = [vel.x, vel.y, vel.z];
  let total = 0;
  let sustentan = false;
  for (const a of aletas) {
    const f = fuerzaAireAletaN(a, vel, DENSIDAD_AIRE_NIVEL_MAR);
    const s = descomponerAire([{ fuerza: [f.x, f.y, f.z] }], velV).sustentacionN;
    if (Math.abs(s) >= SUSTENTACION_MIN_N) sustentan = true;
    total += s;
  }
  for (const a of alas) {
    const s = 0.5 * DENSIDAD_AIRE_NIVEL_MAR * rapidez * rapidez * (stat(def, a.tipo, 'area') ?? 0) * (stat(def, a.tipo, 'cl') ?? 1);
    if (Math.abs(s) >= SUSTENTACION_MIN_N) sustentan = true;
    total += s;
  }
  return sustentan ? { valor: total } : { valor: null, motivo: MOTIVO_ALETAS_SIN_INCLINAR };
}

/** Velocidad en m/s donde la potencia iguala a rodadura + arrastre: P = Crr·m·g·v + ½·ρ·Cd·A·v³. */
export function velocidadEquilibrio(potenciaW: number, masa: number, cdA: number, rho = DENSIDAD_AIRE_NIVEL_MAR): number {
  const f = (v: number) => COEF_RODADURA * masa * GRAVEDAD_REF * v + 0.5 * rho * cdA * v ** 3 - potenciaW;
  let lo = 0;
  let hi = 400;
  if (f(hi) < 0) return hi;
  for (let i = 0; i < 60; i++) {
    const m = (lo + hi) / 2;
    if (f(m) > 0) hi = m;
    else lo = m;
  }
  return (lo + hi) / 2;
}

/** La hoja del vehículo. Lo suelto (sin camino de uniones hasta el núcleo, D-165) no cuenta en ninguna cifra; la de la masa dice cuánto quedó fuera. */
export function calcularHoja(recibido: GrafoVehiculo, deCatalogo: BuscarDef): HojaStats {
  // F24: los motores propios, con lo que miden y pesan según el código de hoy.
  const completo = grafoAlDia(recibido);
  // F19 (D-174): las piezas de una transmisión pesan lo de su medida, como en la prueba.
  const { grafo, def } = conMasaDeTransmision(vehiculoUnido(completo, deCatalogo), deCatalogo);
  let masa = 0;
  const com = new Vector3();
  for (const p of grafo.piezas) {
    const d = def(p.tipo);
    if (!d) continue;
    const m = masaPiezaKg(d, p);
    masa += m;
    com.addScaledVector(centroDePieza(d, p), m);
  }
  const caja = cajaVehiculo(grafo, def);
  const hoja = { ...cifrasCarro(grafo, def) } as HojaStats;

  hoja.masa = grafo.piezas.length ? cifra('masa', masa) : cifra('masa', null, 'no hay piezas');
  if (masa > 0) {
    com.divideScalar(masa);
    hoja.centroMasaAltura = cifra('centroMasaAltura', com.y - caja.min.y);
  } else hoja.centroMasaAltura = cifra('centroMasaAltura', null, 'no hay piezas');

  if (grafo.piezas.length < completo.piezas.length) hoja.masa.queLaMueve = `${hoja.masa.queLaMueve} ${textoSueltas(completo, grafo, def)}`;

  const conFuente = consumidoresConFuente(grafo, def);
  const motores = grafo.piezas.filter((p) => def(p.tipo)?.categoria === 'motor');
  const queman = motoresQueQueman(grafoSinBridas(grafo), def);
  const motoresConEnergia = motores.filter((p) => conFuente.has(p.uid));
  // Si nada más quema, el motor al que le falta la tapa es la razón de que no haya cifras de motor.
  const sinCulata = queman.length === 0 && bloquesSinTapa(grafo, def).length > 0;
  const potencia = motoresConEnergia.reduce((s, p) => s + (stat(def, p.tipo, 'potencia') ?? 0), 0);
  hoja.potencia =
    motores.length === 0
      ? cifra('potencia', null, queman.some((m) => m.armado) ? MOTIVO_POTENCIA_ARMADO : queman.length > 0 && queman.every((m) => grafo.piezas.some((p) => p.uid === m.uid && p.motorPropio)) ? MOTIVO_POTENCIA_PROPIO : queman.length > 0 ? MOTIVO_POTENCIA_CILINDROS : sinCulata ? MOTIVO_SIN_CULATA : 'no hay motor')
      : motoresConEnergia.length === 0
        ? cifra('potencia', null, 'el motor no tiene cable a una batería')
        : cifra('potencia', potencia);

  const propulsores = grafo.piezas.filter((p) => def(p.tipo)?.categoria === 'propulsor' && conFuente.has(p.uid));
  // Con la salida de las baterías corta, los propulsores reciben una fracción de lo que piden (reparto proporcional) y empujan esa fracción.
  const empuje = propulsores.length ? empujeEfectivoN(grafo, def) : 0;
  hoja.empuje = propulsores.length ? cifra('empuje', empuje) : cifra('empuje', null, 'no hay propulsores con energía');
  hoja.empujePeso =
    propulsores.length && masa > 0 ? cifra('empujePeso', empuje / (masa * GRAVEDAD_REF)) : cifra('empujePeso', null, 'no hay empuje');

  let produccion = 0;
  let capacidad = 0;
  let consumo = 0;
  let consumoTotal = 0;
  let hayEnergia = false;
  for (const p of grafo.piezas) {
    const e = def(p.tipo)?.energia;
    if (!e) continue;
    if (e.produccionW > 0 || e.consumoW > 0) hayEnergia = true;
    produccion += e.produccionW;
    capacidad += e.capacidadWh;
    consumoTotal += e.consumoW;
    if (conFuente.has(p.uid)) consumo += e.consumoW;
  }
  hoja.balanceEnergia = hayEnergia ? cifra('balanceEnergia', produccion - consumoTotal) : cifra('balanceEnergia', null, 'no hay piezas de energía');
  hoja.autonomia =
    capacidad <= 0
      ? cifra('autonomia', null, 'no hay batería')
      : consumo <= 0
        ? cifra('autonomia', null, 'nada consume energía todavía')
        : cifra('autonomia', (capacidad / Math.min(consumo, produccion)) * 60);

  const ruedas = grafo.piezas.filter((p) => esCategoriaRueda(def(p.tipo)?.categoria));
  // Los motores de cilindros (D-30, D-32) suman su potencia si tienen combustible y camino a las ruedas; su tope de giro baja con la relación de las cajas.
  const tren = aporteTren(grafo, def);
  // Lo que va suelto no está en el grafo unido: si lo que corta el camino es una pieza rota, el motivo es ese y no que falta.
  if (tren.transmisiones && tren.motores === 0) tren.motivo = cifrasTransmision(completo, deCatalogo).find((t) => t.falta)?.falta?.motivo ?? tren.motivo;
  // F19: un eléctrico con transmisión armada mueve las ruedas por ella, con sus marchas; los demás, por cable.
  // Un motor sin nada que lleve su fuerza y sin ruedas que aceleren por cable no mueve el carro (BL-T19-ARREGLOS, H2).
  const sinRuedas = motorSinRuedas(grafo, def);
  const porCable = tren.transmisiones || sinRuedas ? electricosPorCable(grafo, def, tren) : motoresConEnergia;
  const potenciaPorCable = tren.transmisiones ? porCable.reduce((s, p) => s + (stat(def, p.tipo, 'potencia') ?? 0), 0) : potencia;
  if (porCable.length === 0 && tren.motores === 0) {
    const motivoTren = (motores.length === 0 || tren.transmisiones) && tren.motivo !== 'no hay motor de cilindros' ? tren.motivo : undefined;
    hoja.velocidadMax = cifra('velocidadMax', null, motivoTren ?? hoja.potencia.motivo ?? sinRuedas?.motivo ?? 'sin motor con energía');
  } else if (ruedas.length === 0) hoja.velocidadMax = cifra('velocidadMax', null, 'no hay ruedas');
  else {
    const util = (consumo > produccion ? potenciaPorCable * (produccion / consumo) : potenciaPorCable) + tren.potenciaW;
    const cdA = cdACuerpoVehiculoM2(grafo, def);
    let v = velocidadEquilibrio(util, masa, cdA);
    const radio = Math.min(...ruedas.map((r) => parametrosDeRueda(def, grafo, r.uid)?.radioM ?? 0.3));
    // Con motores de cilindros, a media velocidad manda el tope de par, no la potencia: se resuelve con la fuerza en la rueda.
    if (tren.motores > 0) {
      const parElectrico = porCable.reduce((s, p) => s + (stat(def, p.tipo, 'par') ?? 0), 0);
      v = Math.min(v, velocidadConParTopeMs({ masaKg: masa, parNm: tren.parNm + parElectrico, potenciaW: util, radioM: tren.radioM ?? radio, cdA }));
    }
    const conTransmision = alcanceConTransmision(grafo, def, tren, masa, { parNm: porCable.reduce((s, p) => s + (stat(def, p.tipo, 'par') ?? 0), 0), potenciaW: consumo > produccion ? potenciaPorCable * (produccion / consumo) : potenciaPorCable });
    if (conTransmision) v = conTransmision.velocidadMs;
    const rpm = Math.min(...porCable.map((m) => stat(def, m.tipo, 'rpmMax') ?? Infinity));
    if (Number.isFinite(rpm)) v = Math.min(v, ((rpm * 2 * Math.PI) / 60) * radio);
    if (Number.isFinite(tren.omegaRuedaMaxRadS)) v = Math.min(v, tren.omegaRuedaMaxRadS * radio);
    // Con una rueda motriz en el aire y el diferencial abierto, la otra tampoco empuja: no anda, y 0 no es una velocidad máxima.
    if (conTransmision && v >= ANDA_MS && tren.mueven!.some((t) => tiraDeUnLado(t.arbol, grafo, def))) hoja.velocidadMax = cifra('velocidadMax', null, MOTIVO_TIRA_DE_UN_LADO);
    else hoja.velocidadMax = conTransmision && v < ANDA_MS ? cifra('velocidadMax', null, MOTIVO_NO_AGARRA) : cifra('velocidadMax', v * 3.6);
  }

  const sust = sustentacionRef(grafo, def);
  hoja.sustentacion = sust.valor === null ? cifra('sustentacion', null, sust.motivo) : cifra('sustentacion', sust.valor);

  // Las dos cifras del cohete (D-27): sin propulsor salen «—» con su motivo y el panel del taller las oculta.
  const cohete = cifrasCohete(grafo, def);
  hoja.tiempoEmpuje = { ...cohete.tiempoEmpuje, clave: 'tiempoEmpuje', mejorSi: 'sube' };
  hoja.altitudMax = { ...cohete.altitudMax, clave: 'altitudMax', mejorSi: 'sube' };
  // Las siete cifras del motor de cilindros (D-33): cada motor se calcula con la configuración que guarda su pieza (`motor`) o, si no la trae, con la de su definición.
  const configs = Object.fromEntries(grafo.piezas.filter((p) => p.motor).map((p) => [p.uid, p.motor!]));
  Object.assign(hoja, cifrasMotor(grafo, def, { configs }));
  // Las dos cifras del tren motriz (D-34): par en las ruedas y 0 a 30 km/h, con las mismas configuraciones; sin motor de cilindros (de catálogo o armado a mano, D-154) salen «—» con su motivo y el panel las oculta.
  const t = cifrasTren(grafo, def, { aporte: tren });
  if (sinRuedas && t.parRueda.valor === null && queman.length === 0 && motoresConEnergia.length > 0) for (const k of CLAVES_TREN) hoja[k] = { ...t[k], motivo: sinRuedas.motivo };
  else for (const k of CLAVES_TREN) hoja[k] = queman.length > 0 || tren.transmisiones ? t[k] : { ...t[k], valor: null, motivo: 'no hay motor de cilindros' };
  if (sinCulata) for (const k of [...CLAVES_MOTOR, ...CLAVES_TREN]) hoja[k] = { ...hoja[k], valor: null, motivo: MOTIVO_SIN_CULATA };
  // Las cifras de F4 (D-39, D-43): el tiempo de despliegue del mecanismo más lento («—» sin mecanismos) y las dos de la suspensión, «—» hasta la tanda 3.
  Object.assign(hoja, cifrasHojaMecanismo(grafo, def));
  // F11 (BL-T11-ARREGLOS, `Malla.md` MC3): con una malla abierta la masa no se puede calcular: «—» con su motivo, y lo que depende de ella también.
  const mallas = resumenMallas(grafo);
  if (mallas.abiertas > 0) {
    const motivo = motivoMallaAbierta(mallas.abiertas);
    hoja.masa = cifra('masa', null, motivo);
    hoja.centroMasaAltura = cifra('centroMasaAltura', null, motivo);
    if (hoja.empujePeso.valor !== null) hoja.empujePeso = cifra('empujePeso', null, motivo);
    if (hoja.velocidadMax.valor !== null) hoja.velocidadMax = cifra('velocidadMax', null, motivo);
  }
  return hoja;
}

/** «No cuenta 2 piezas sueltas (50 kg): únelas para que cuenten.» */
function textoSueltas(completo: GrafoVehiculo, unido: GrafoVehiculo, def: BuscarDef): string {
  const dentro = new Set(unido.piezas.map((p) => p.uid));
  const sueltas = completo.piezas.filter((p) => !dentro.has(p.uid));
  const kg = sueltas.reduce((s, p) => s + (def(p.tipo) ? masaPiezaKg(def(p.tipo)!, p) : 0), 0);
  const peso = `${kg < 10 ? kg.toFixed(1).replace('.', ',') : String(Math.round(kg))} kg`;
  return sueltas.length === 1 ? `No cuenta 1 pieza suelta (${peso}): únela para que cuente.` : `No cuenta ${sueltas.length} piezas sueltas (${peso}): únelas para que cuenten.`;
}

export function sentidoDe(a: number | null, b: number | null): Sentido {
  if (a === null && b !== null) return 'aparece';
  if (a !== null && b === null) return 'desaparece';
  if (a === null || b === null) return 'igual';
  const tol = Math.max(1e-9, Math.abs(a) * 1e-6);
  return b > a + tol ? 'sube' : b < a - tol ? 'baja' : 'igual';
}

/** Cifras donde «—» quiere decir «no se puede calcular» (sin freno, sin dirección), no «cero»: perderlas nunca es una mejora. */
const CLAVES_SIN_DATO_ES_PEOR: ReadonlySet<ClaveStat> = new Set<ClaveStat>(['distanciaFrenado', 'radioGiro']);

export function esMejorDe(s: Sentido, mejorSi: MejorSi, clave?: ClaveStat): boolean | null {
  if (mejorSi === 'neutro' || s === 'igual') return null;
  if (clave && CLAVES_SIN_DATO_ES_PEOR.has(clave)) {
    if (s === 'aparece') return true;
    if (s === 'desaparece') return false;
  }
  if (s === 'aparece') return mejorSi === 'sube';
  if (s === 'desaparece') return mejorSi !== 'sube';
  return s === mejorSi;
}

export function diferenciaStats(antes: HojaStats, despues: HojaStats): DiferenciaStats {
  const cambios: CambioStat[] = CLAVES_STAT.map((clave) => {
    const a = antes[clave];
    const b = despues[clave];
    const sentido = sentidoDe(a.valor, b.valor);
    return {
      clave,
      antes: a,
      despues: b,
      delta: a.valor !== null && b.valor !== null ? b.valor - a.valor : null,
      sentido,
      esMejor: esMejorDe(sentido, a.mejorSi, clave),
    };
  });
  return { antes, despues, cambios };
}

export function diferenciaGrafos(antes: GrafoVehiculo, despues: GrafoVehiculo, def: BuscarDef): DiferenciaStats {
  return diferenciaStats(calcularHoja(antes, def), calcularHoja(despues, def));
}
