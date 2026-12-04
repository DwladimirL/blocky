// Cifras de los mecanismos (nodo `calculo-stats`, D-39) y las de la suspensión (D-43). Puro: sin física ni DOM.
import type { ActuadorPieza, DefinicionPieza } from '../contratos/catalogo';
import type { Cifra, CifraStat } from '../contratos/stats';
import type { ConfiguracionActuador, GrafoVehiculo, PiezaColocada } from '../contratos/vehiculo';
import { masaPiezaKg, parametrosDeRueda } from '../fisica/ruedas';
import type { BuscarDef } from '../vehiculo/geometria';
import { GRAVEDAD_REF } from '../vehiculo/geometria';

/** Las claves de la hoja que salen de aquí. */
export const CLAVES_MECANISMO = ['tiempoDespliegue', 'frecuenciaSuspension', 'hundimientoSuspension'] as const;
export type ClaveMecanismo = (typeof CLAVES_MECANISMO)[number];

/** Motivo de «—» de las dos cifras de la suspensión cuando el vehículo no tiene ruedas con suspensión (D-43). */
export const MOTIVO_SUSPENSION = 'no hay ruedas con suspensión (unidas con bisagra)';

/**
 * La suspensión del vehículo entero, estimada como un resorte con la rigidez de todas las ruedas juntas y la masa del vehículo (la física reparte la masa
 * por igual entre las ruedas): frecuencia propia `f = √(K ÷ M) ÷ 2π`, en Hz, y hundimiento en reposo `M·g ÷ K`, en cm. La física recorta el hundimiento a
 * entre el 10 % y el 85 % del recorrido; aquí sale el valor sin recortar, para que un resorte blando se vea. null sin ruedas con suspensión o sin masa.
 */
export function suspensionDeVehiculo(grafo: GrafoVehiculo, def: BuscarDef): { frecuenciaHz: number; hundimientoCm: number; recorridoCm: number; ruedas: number } | null {
  const conBisagra = new Set(grafo.uniones.filter((u) => u.tipo === 'bisagra').flatMap((u) => [u.a.pieza, u.b.pieza]));
  const ruedas = grafo.piezas.filter((p) => def(p.tipo)?.categoria === 'rueda' && conBisagra.has(p.uid));
  if (ruedas.length === 0) return null;
  const masaKg = grafo.piezas.reduce((s, p) => s + (def(p.tipo) ? masaPiezaKg(def(p.tipo)!, p) : 0), 0);
  if (!(masaKg > 0)) return null;
  const pars = ruedas.map((r) => parametrosDeRueda(def, grafo, r.uid)!);
  const rigidezNm = pars.reduce((s, x) => s + x.rigidezNm, 0);
  if (!(rigidezNm > 0)) return null;
  return {
    frecuenciaHz: Math.sqrt(rigidezNm / masaKg) / (2 * Math.PI),
    hundimientoCm: ((masaKg * GRAVEDAD_REF) / rigidezNm) * 100,
    recorridoCm: (pars.reduce((s, x) => s + x.recorridoM, 0) / pars.length) * 100,
    ruedas: ruedas.length,
  };
}

/**
 * La configuración con la que se maneja un actuador: la de su pieza o, si no la trae, sin grupo, `alternar`, reposo en 0 (o lo más cerca que deje el recorrido)
 * y activo en el máximo. Es la misma con la que el taller coloca un actuador nuevo (`configuracionInicial` en `src/editor/actuador.ts`), así lo que se ve es lo que corre.
 */
export function configuracionDeActuador(pieza: PiezaColocada, actuador: ActuadorPieza): ConfiguracionActuador {
  return pieza.actuador ?? { grupo: null, modo: 'alternar', reposo: Math.min(actuador.recorrido[1], Math.max(actuador.recorrido[0], 0)), activo: actuador.recorrido[1] };
}

/** Lo que tarda en ir de reposo a activo a su velocidad máxima, en s: |activo − reposo| / velocidadMax (sin carga: con carga puede tardar más o no llegar). */
export function tiempoDespliegueS(pieza: PiezaColocada, actuador: ActuadorPieza): number {
  const c = configuracionDeActuador(pieza, actuador);
  return Math.abs(c.activo - c.reposo) / actuador.velocidadMax;
}

const unidades = (a: ActuadorPieza) =>
  a.tipo === 'bisagra-motor' ? { posicion: '°', esfuerzo: 'N·m', velocidad: '°/s' } : { posicion: 'm', esfuerzo: 'N', velocidad: 'm/s' };

/**
 * Las tres cifras de un mecanismo para su ficha (D-39, RD-10): recorrido, esfuerzo máximo y tiempo de despliegue, cada una con unidad y qué la sube o la baja.
 * Vacío si la definición no es un actuador.
 */
export function cifrasMecanismo(pieza: PiezaColocada, def: DefinicionPieza): Cifra[] {
  const a = def.actuador;
  if (!a) return [];
  const u = unidades(a);
  const bisagra = a.tipo === 'bisagra-motor';
  return [
    {
      nombre: 'Recorrido',
      valor: a.recorrido[1] - a.recorrido[0],
      unidad: u.posicion,
      estimada: true,
      queLaMueve: `Lo fija la pieza: de ${a.recorrido[0]} a ${a.recorrido[1]} ${u.posicion}. Reposo y activo se eligen dentro de él.`,
      decimales: bisagra ? 0 : 2,
    },
    {
      nombre: bisagra ? 'Par máximo' : 'Fuerza máxima',
      valor: a.esfuerzoMax,
      unidad: u.esfuerzo,
      estimada: true,
      queLaMueve: 'Lo fija la pieza. Si la carga pide más (una puerta pesada, un brazo largo), el mecanismo no llega a su objetivo.',
      decimales: 0,
    },
    {
      nombre: 'Tiempo de despliegue',
      valor: tiempoDespliegueS(pieza, a),
      unidad: 's',
      estimada: true,
      queLaMueve: `Sube si reposo y activo están más lejos; baja con un mecanismo más rápido (${a.velocidadMax} ${u.velocidad}). Sin carga.`,
      decimales: 1,
    },
  ];
}

/** Las tres cifras de la hoja que salen de aquí (D-39, D-43). */
export function cifrasHojaMecanismo(grafo: GrafoVehiculo, def: BuscarDef): Record<ClaveMecanismo, CifraStat> {
  let lento: number | null = null;
  for (const p of grafo.piezas) {
    const a = def(p.tipo)?.actuador;
    if (!a) continue;
    const t = tiempoDespliegueS(p, a);
    if (lento === null || t > lento) lento = t;
  }
  const tiempoDespliegue: CifraStat = {
    clave: 'tiempoDespliegue',
    nombre: 'Tiempo de despliegue',
    valor: lento,
    unidad: 's',
    estimada: true,
    queLaMueve: 'El del mecanismo más lento: sube con recorridos largos entre reposo y activo; baja con mecanismos más rápidos.',
    mejorSi: 'baja',
    decimales: 1,
    ...(lento === null ? { motivo: 'no hay mecanismos' } : {}),
  };
  const susp = suspensionDeVehiculo(grafo, def);
  const frecuenciaSuspension: CifraStat = {
    clave: 'frecuenciaSuspension',
    nombre: 'Frecuencia de la suspensión',
    valor: susp?.frecuenciaHz ?? null,
    unidad: 'Hz',
    estimada: true,
    queLaMueve: 'Sube con resortes más rígidos; baja con más masa (y con ruedas más grandes y anchas, que pesan más). Alta rebota rápido y duro; baja, lento y blando.',
    mejorSi: 'neutro',
    decimales: 2,
    ...(susp ? {} : { motivo: MOTIVO_SUSPENSION }),
  };
  const hundimientoSuspension: CifraStat = {
    clave: 'hundimientoSuspension',
    nombre: 'Hundimiento en reposo',
    valor: susp?.hundimientoCm ?? null,
    unidad: 'cm',
    estimada: true,
    queLaMueve: 'Sube con más masa sobre cada rueda (y con ruedas más grandes y anchas, que pesan más); baja con resortes más rígidos. Si pasa el recorrido de la suspensión, el chasis toca.',
    mejorSi: 'baja',
    decimales: 1,
    ...(susp ? {} : { motivo: MOTIVO_SUSPENSION }),
  };
  return { tiempoDespliegue, frecuenciaSuspension, hundimientoSuspension };
}
