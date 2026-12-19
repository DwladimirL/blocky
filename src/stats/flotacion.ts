// Nodo `calculo-stats` (F13, D-114): la estimación del taller «Flota / se hunde», masa a flote y calado, desde el grafo y sin física.
import type { DefinicionPieza } from '../contratos/catalogo';
import type { EstimacionFlotacion, FlotacionPieza, FlotacionVehiculo } from '../contratos/mundo';
import { DENSIDAD_AGUA_KGM3, DENSIDAD_FLUIDO_MAX_KGM3, DENSIDAD_FLUIDO_MIN_KGM3 } from '../contratos/mundo';
import type { Cifra } from '../contratos/stats';
import type { GrafoVehiculo, PiezaColocada } from '../contratos/vehiculo';
import { cajaPieza, masaKg, volumenM3 } from '../vehiculo/geometria';

type BuscarDef = (tipo: string) => DefinicionPieza | undefined;

/** Iteraciones de la bisección del calado: con 40 la línea de agua queda al nanómetro en una caja de hasta 1 km. */
const ITERACIONES_CALADO = 40;

const QUE_MUEVE_MASA_A_FLOTE = 'Sube con más volumen (piezas grandes o huecas) y con agua más densa (mar); baja al quitar piezas o achicarlas.';
const QUE_MUEVE_CALADO = 'Sube con más masa (piezas pesadas, acero); baja con más volumen bajo la línea de agua o con materiales ligeros (madera).';

function cifraMasaAFlote(valor: number | null, motivo?: string): Cifra {
  return { nombre: 'Masa a flote', valor, unidad: 'kg', estimada: true, queLaMueve: QUE_MUEVE_MASA_A_FLOTE, decimales: 0, ...(motivo ? { motivo } : {}) };
}

function cifraCalado(valor: number | null, motivo?: string): Cifra {
  return { nombre: 'Calado', valor, unidad: 'm', estimada: true, queLaMueve: QUE_MUEVE_CALADO, decimales: 2, ...(motivo ? { motivo } : {}) };
}

function sinEstimacion(motivo: string): EstimacionFlotacion {
  return { flota: null, masaAFlote: cifraMasaAFlote(null, motivo), calado: cifraCalado(null, motivo), motivo };
}

/** Una pieza reducida a lo que pide la estimación: su masa, su volumen y la altura (Y del vehículo) de lo más bajo a lo más alto de su caja. */
interface Bloque {
  masaKg: number;
  volumenM3: number;
  minY: number;
  maxY: number;
}

function bloqueDe(d: DefinicionPieza, p: PiezaColocada): Bloque | string {
  const masa = masaKg(d, p);
  const volumen = volumenM3(d, p);
  if (!Number.isFinite(masa) || masa < 0) return 'masa sin calcular';
  if (!(volumen > 0) || !Number.isFinite(volumen)) return 'volumen cero o sin calcular';
  const caja = cajaPieza(d, p);
  return { masaKg: masa, volumenM3: volumen, minY: caja.min.y, maxY: caja.max.y };
}

/** Volumen bajo la línea de agua `y`, en m³: cada pieza aporta su volumen por la parte de su caja que queda abajo (reparto uniforme en la altura). */
function volumenBajo(bloques: readonly Bloque[], y: number): number {
  let v = 0;
  for (const b of bloques) {
    const alto = b.maxY - b.minY;
    const f = alto > 0 ? Math.min(1, Math.max(0, (y - b.minY) / alto)) : y >= b.minY ? 1 : 0;
    v += b.volumenM3 * f;
  }
  return v;
}

/**
 * La estimación de un conjunto de bloques en un fluido de densidad `rho`: flota si su masa es menor que ρ × volumen todo sumergido; el calado sale por bisección de
 * la línea de agua (de lo más bajo de la caja hacia arriba) hasta que el agua desplazada pese lo mismo que el vehículo. Superficie en calma, vehículo sin girar.
 */
function estimarBloques(bloques: readonly Bloque[], rho: number): EstimacionFlotacion {
  const masa = bloques.reduce((s, b) => s + b.masaKg, 0);
  const volumen = bloques.reduce((s, b) => s + b.volumenM3, 0);
  const masaAFlote = rho * volumen;
  if (!(masa > 0)) return { flota: null, masaAFlote: cifraMasaAFlote(masaAFlote), calado: cifraCalado(null, 'sin masa'), motivo: 'sin masa' };
  if (masa >= masaAFlote) {
    const motivo = `se hunde: pesa ${Math.round(masa)} kg y lo más que sostiene el agua es ${Math.round(masaAFlote)} kg`;
    return { flota: false, masaAFlote: cifraMasaAFlote(masaAFlote), calado: cifraCalado(null, motivo) };
  }
  let lo = Math.min(...bloques.map((b) => b.minY));
  let hi = Math.max(...bloques.map((b) => b.maxY));
  const fondo = lo;
  for (let i = 0; i < ITERACIONES_CALADO; i++) {
    const mid = (lo + hi) / 2;
    if (rho * volumenBajo(bloques, mid) < masa) lo = mid;
    else hi = mid;
  }
  return { flota: true, masaAFlote: cifraMasaAFlote(masaAFlote), calado: cifraCalado((lo + hi) / 2 - fondo) };
}

/**
 * «En el agua ≈» del taller (D-114): el vehículo entero y cada pieza sola, en agua de `densidadKgM3` (por defecto dulce, 1 000 kg/m³; el «Mar» usa la suya).
 * Sin piezas, con una pieza sin definición o sin volumen, o con una densidad fuera de `DENSIDAD_FLUIDO_MIN_KGM3`..`DENSIDAD_FLUIDO_MAX_KGM3`: «—» con motivo, nunca 0.
 * Supuestos: superficie en calma, vehículo como está en el taller (sin escorar), volumen de cada pieza repartido parejo en la altura de su caja. Pura.
 */
export function estimarFlotacion(grafo: GrafoVehiculo, def: BuscarDef, densidadKgM3: number = DENSIDAD_AGUA_KGM3): FlotacionVehiculo {
  if (!Number.isFinite(densidadKgM3) || densidadKgM3 < DENSIDAD_FLUIDO_MIN_KGM3 || densidadKgM3 > DENSIDAD_FLUIDO_MAX_KGM3) {
    return { vehiculo: sinEstimacion('densidad del agua fuera de rango'), piezas: [] };
  }
  if (grafo.piezas.length === 0) return { vehiculo: sinEstimacion('no hay piezas'), piezas: [] };
  const bloques: Bloque[] = [];
  const piezas: FlotacionPieza[] = [];
  let motivoVehiculo: string | null = null;
  for (const p of grafo.piezas) {
    const d = def(p.tipo);
    const b = d ? bloqueDe(d, p) : 'pieza sin definición en el catálogo';
    if (typeof b === 'string') {
      motivoVehiculo ??= `${p.uid}: ${b}`;
      piezas.push({ pieza: p.uid, ...sinEstimacion(b) });
      continue;
    }
    bloques.push(b);
    piezas.push({ pieza: p.uid, ...estimarBloques([b], densidadKgM3) });
  }
  const vehiculo = motivoVehiculo ? sinEstimacion(`no se puede estimar: ${motivoVehiculo}`) : estimarBloques(bloques, densidadKgM3);
  return { vehiculo, piezas };
}
