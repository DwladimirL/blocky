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
