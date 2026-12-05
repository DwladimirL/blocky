// Nodo `manejo-vehiculo`: las cifras del HUD que salen de la hoja de stats (estimadas, sin simular).
// Distancia de frenado y radio de giro (D-24): se calculan con `calcularHojaCarro` sobre el grafo de la prueba.
import type { Cifra } from '../contratos/stats';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import { calcularHojaCarro } from '../stats/carro';
import type { BuscarDef } from '../vehiculo/geometria';

export function cifrasEstimadasHUD(grafo: GrafoVehiculo, def: BuscarDef): Cifra[] {
  const hoja = calcularHojaCarro(grafo, def);
  return [hoja.distanciaFrenado, hoja.radioGiro];
}

/** Lo que mide el banco en cada eje (D-44), como lo trae `Telemetria.ejesBanco`. */
type EjeBanco = { rpm: number; parNm: number; potenciaKW: number };

/** El motivo de «—» en las cifras del banco mientras nada gira (o el vehículo no tiene eje que medir). */
export const MOTIVO_BANCO_QUIETO = 'nada gira todavía: pulsa el botón de su grupo o acelera';

/**
 * Las cifras del HUD en el banco de pruebas (D-44), en lugar de la distancia de frenado y el radio de giro de un carro, que en una mesa no dicen nada:
 * el giro más rápido, el par más alto y la potencia de todos los ejes medidos. Sin ejes que giren, «—» con su motivo (nunca 0).
 */
export function cifrasBancoHUD(ejes: readonly EjeBanco[] | undefined): Cifra[] {
  const vivos = (ejes ?? []).filter((e) => Number.isFinite(e.rpm) && Math.abs(e.rpm) > 0.05);
  const hay = vivos.length > 0;
  const max = (f: (e: EjeBanco) => number) => (hay ? Math.max(...vivos.map((e) => Math.abs(f(e)))) : null);
  const conMotivo = (c: Cifra): Cifra => (hay ? c : { ...c, motivo: MOTIVO_BANCO_QUIETO });
  return [
    conMotivo({
      nombre: 'Giro máx.',
      valor: max((e) => e.rpm),
      unidad: 'rpm',
      estimada: false,
      decimales: 0,
      queLaMueve: 'El eje que más rápido gira. Sube con un motor más rápido o una reducción menor; baja con más carga o más freno del banco.',
    }),
    conMotivo({
      nombre: 'Par máx.',
      valor: max((e) => e.parNm),
      unidad: 'N·m',
      estimada: false,
      decimales: 1,
      queLaMueve: 'La fuerza de giro más alta que mide el banco. Sube con un motor más fuerte, más reducción o más carga; baja al aflojar el freno.',
    }),
    conMotivo({
      nombre: 'Potencia',
      valor: hay ? vivos.reduce((s, e) => s + Math.abs(e.potenciaKW), 0) : null,
      unidad: 'kW',
      estimada: false,
      decimales: 2,
      queLaMueve: 'Giro por par de todos los ejes medidos. Sube con motores más potentes; baja si un actuador no llega o le falta energía.',
    }),
  ];
}

/** Lo que el banco mide de un escape (F6, `Telemetria.escapesBanco`). */
type EscapeBanco = { uid: string; periodoS: number; dientesAvanzados: number };

/**
 * Las cifras del reloj en el banco (F6, `BancoMotor.md` pestaña Reloj y RJ1/RJ2): Período (s), Avanzó (dientes) y Marca (s = dientes × período), del primer escape.
 * Sin escape, ninguna. Marca sale «—» con su motivo hasta que avanza el primer diente.
 */
export function cifrasRelojHUD(escapes: readonly EscapeBanco[] | undefined): Cifra[] {
  const e = escapes?.[0];
  if (!e) return [];
  const avanzo = e.dientesAvanzados > 0;
  const marca: Cifra = {
    nombre: 'Marca',
    valor: avanzo ? e.dientesAvanzados * e.periodoS : null,
    unidad: 's',
    estimada: false,
    decimales: 1,
    queLaMueve: 'Dientes que avanzó por su período: el tiempo que marca el reloj. Sube un período por diente.',
  };
  if (!avanzo) marca.motivo = 'todavía no avanzó un diente';
  return [
    {
      nombre: 'Período',
      valor: e.periodoS,
      unidad: 's',
      estimada: false,
      decimales: 2,
      queLaMueve: 'Sale del largo del péndulo: más largo, más lento (T = 2π·√(L/g)). Se ajusta en el taller.',
    },
    {
      nombre: 'Avanzó',
      valor: e.dientesAvanzados,
      unidad: 'dientes',
      estimada: false,
      decimales: 0,
      queLaMueve: 'Un diente por período. Sube con el tiempo; con más carga de la que sostiene el escape, se para.',
    },
    marca,
  ];
}
