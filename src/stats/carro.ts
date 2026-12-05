// Nodo `calculo-stats`, parte del carro: distancia de frenado y radio de giro, estimados sin simular (D-6).
// Son dos claves más de `CLAVES_STAT` (D-24): `calcularHoja` las incluye con las que vienen de aquí.
import { Vector3 } from 'three';
import type { CifraStat, ClaveStat, HojaStats, MejorSi } from '../contratos/stats';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import {
  cdACuerpoVehiculoM2,
  COEF_RODADURA,
  DENSIDAD_AIRE_NIVEL_MAR,
  PAR_FRENO_NM,
  VELOCIDAD_FRENADO_REF_KMH,
  VELOCIDAD_GIRO_CIFRA_KMH,
} from '../fisica/constantes';
import { anguloGiroEfectivoGrados, centroDeMasa, distanciaEntreEjesM, esCategoriaRueda, masaPiezaKg, parametrosDeRueda, ruedasDelanteras } from '../fisica/ruedas';
import type { BuscarDef } from '../vehiculo/geometria';
import { GRAVEDAD_REF } from '../vehiculo/geometria';
import { calcularHoja } from './calculo';

export type ClaveStatCarro = Extract<ClaveStat, 'distanciaFrenado' | 'radioGiro'>;

export type CifraStatCarro = CifraStat & { clave: ClaveStatCarro };

/** Desde D-24 la hoja del contrato ya lleva las dos cifras del carro. */
export type HojaStatsCarro = HojaStats;

/** Cuánto agranda el radio de giro la anchura del carro respecto de su distancia entre ejes (medido en el banco de pruebas). */
const FACTOR_ANCHURA_RADIO = 0.2;

function cifra(clave: ClaveStatCarro, nombre: string, unidad: string, queLaMueve: string, mejorSi: MejorSi, valor: number | null, motivo?: string): CifraStatCarro {
  const c: CifraStatCarro = { clave, nombre, valor, unidad, estimada: true, queLaMueve, mejorSi, decimales: 1 };
  if (valor === null) c.motivo = motivo ?? 'no se puede calcular';
  return c;
}

/** Ruedas unidas con bisagra a otra pieza: las únicas que tocan el suelo con suspensión y agarre. */
function ruedasConBisagra(grafo: GrafoVehiculo, def: BuscarDef) {
  const bis = new Set(grafo.uniones.filter((u) => u.tipo === 'bisagra').flatMap((u) => [u.a.pieza, u.b.pieza]));
  return grafo.piezas.filter((p) => esCategoriaRueda(def(p.tipo)?.categoria) && bis.has(p.uid));
}

/** Distancia (m) para parar desde `v0Kmh` con el freno a fondo: freno limitado por el agarre + rodadura, y el arrastre del aire. */
export function distanciaFrenadoM(grafo: GrafoVehiculo, def: BuscarDef, v0Kmh = VELOCIDAD_FRENADO_REF_KMH): number | null {
  const ruedas = ruedasConBisagra(grafo, def);
  const conFreno = new Set(grafo.controles.filter((c) => c.accion === 'frenar').map((c) => c.pieza));
  const frenadas = ruedas.filter((r) => conFreno.has(r.uid));
  if (frenadas.length === 0) return null;
  const masa = grafo.piezas.reduce((s, p) => s + (def(p.tipo) ? masaPiezaKg(def(p.tipo)!, p) : 0), 0);
  if (masa <= 0) return null;
  const cargaPorRueda = (masa * GRAVEDAD_REF) / ruedas.length;
  let freno = 0;
  for (const r of frenadas) {
    const par = parametrosDeRueda(def, grafo, r.uid)!;
    freno += Math.min(PAR_FRENO_NM / par.radioM, par.agarreMu * cargaPorRueda);
  }
  const constante = freno + COEF_RODADURA * masa * GRAVEDAD_REF;
  const k = 0.5 * DENSIDAD_AIRE_NIVEL_MAR * cdACuerpoVehiculoM2(grafo, def);
  const v0 = v0Kmh / 3.6;
  return k > 0 ? (masa / (2 * k)) * Math.log(1 + (k * v0 * v0) / constante) : (masa * v0 * v0) / (2 * constante);
}

/**
 * Radio (m) del círculo del centro de masa con el volante a tope a `vKmh`: la geometría de la dirección (distancia entre
 * ejes, ángulo que baja con la velocidad, anchura) y, si el agarre no alcanza a esa velocidad, v² / (μ·g): el carro derrapa y abre el giro.
 */
export function radioGiroM(grafo: GrafoVehiculo, def: BuscarDef, vKmh = VELOCIDAD_GIRO_CIFRA_KMH): { valor: number | null; motivo?: string } {
  const delanteras = ruedasDelanteras(grafo, def);
  // F8: un tren no gira con volante: la curva la da la vía (su radio mínimo es `RADIO_MIN_M` del contrato de la vía).
  if (delanteras.length === 0 && grafo.piezas.some((p) => def(p.tipo)?.categoria === 'rueda-tren')) return { valor: null, motivo: 'un tren no gira con volante: la curva la da la vía' };
  if (delanteras.length === 0) return { valor: null, motivo: 'ninguna rueda delantera gira: el carro giraría sobre su eje' };
  const largo = distanciaEntreEjesM(grafo, def);
  if (largo === null || largo <= 0.05) return { valor: null, motivo: 'no hay ruedas traseras que fijen la distancia entre ejes' };
  const ruedas = grafo.piezas.filter((p) => def(p.tipo)?.categoria === 'rueda');
  const trasZ = Math.min(...ruedas.filter((r) => !delanteras.includes(r.uid)).map((r) => r.posicion[2]));
  const ancho = Math.max(...ruedas.map((r) => r.posicion[0])) - Math.min(...ruedas.map((r) => r.posicion[0]));
  const centro: Vector3 = centroDeMasa(grafo, def);
  const lr = Math.max(0, centro.z - trasZ);
  const v = vKmh / 3.6;
  const mu = Math.min(...ruedas.map((r) => parametrosDeRueda(def, grafo, r.uid)?.agarreMu ?? 1));
  const delta = (anguloGiroEfectivoGrados(v, largo, mu) * Math.PI) / 180;
  const geometrico = Math.sqrt((largo / Math.tan(delta)) ** 2 + lr * lr) * (1 + (FACTOR_ANCHURA_RADIO * ancho) / largo);
  return { valor: Math.max(geometrico, (v * v) / (mu * GRAVEDAD_REF)) };
}

/** Solo las dos cifras del carro, para que `calcularHoja` las sume a las demás. */
export function cifrasCarro(grafo: GrafoVehiculo, def: BuscarDef): Record<ClaveStatCarro, CifraStatCarro> {
  const d = distanciaFrenadoM(grafo, def);
  const r = radioGiroM(grafo, def);
  return {
    distanciaFrenado: cifra(
      'distanciaFrenado',
      `Distancia de frenado desde ${VELOCIDAD_FRENADO_REF_KMH} km/h`,
      'm',
      'Baja con más agarre en las ruedas y con más ruedas con freno; sube con más masa y velocidad.',
      'baja',
      d,
      'ninguna rueda tiene freno',
    ),
    radioGiro: cifra(
      'radioGiro',
      `Radio de giro con el volante a tope a ${VELOCIDAD_GIRO_CIFRA_KMH} km/h`,
      'm',
      'Baja con menos distancia entre ejes y menos anchura; sube si el agarre no alcanza y el carro derrapa.',
      'baja',
      r.valor,
      r.motivo,
    ),
  };
}

/** La hoja de stats completa (las del contrato, con distancia de frenado y radio de giro): lo que usan el panel, el HUD y la vista previa. */
export function calcularHojaCarro(grafo: GrafoVehiculo, def: BuscarDef): HojaStatsCarro {
  return calcularHoja(grafo, def);
}
