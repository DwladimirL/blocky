// Nodo `manejo-vehiculo`: acciones del jugador → órdenes por pieza activa y su demanda de energía.
import type { AccionesEntrada } from '../contratos/entrada';
import type { OrdenesPiezas, OrdenPieza, ResultadoManejo } from '../contratos/ordenes';
import type { AccionControl, GrafoVehiculo } from '../contratos/vehiculo';
import { ruedasDelanteras } from '../fisica/ruedas';
import type { BuscarDef } from '../vehiculo/geometria';

const MOTRICES = new Set(['motor', 'propulsor']);

/** Un vehículo sin ninguna pieza controlable no entra en modo manejo (Fallos del nodo). */
export function puedeManejarse(grafo: GrafoVehiculo, def: BuscarDef): ResultadoManejo {
  const controladas = new Set(grafo.controles.map((c) => c.pieza));
  const hay = grafo.piezas.some((p) => controladas.has(p.uid) && MOTRICES.has(def(p.tipo)?.categoria ?? ''));
  return hay ? { ok: true } : { ok: false, motivo: 'Este vehículo no tiene motor ni control.' };
}

/** Controles que el editor asigna por defecto al colocar una pieza de esta categoría. */
export function controlesPorDefecto(categoria: string): AccionControl[] {
  if (categoria === 'motor') return ['acelerar'];
  if (categoria === 'rueda' || categoria === 'rueda-tren') return ['acelerar', 'girar', 'frenar'];
  if (categoria === 'propulsor') return ['empujar'];
  return [];
}

export function generarOrdenes(acciones: AccionesEntrada, grafo: GrafoVehiculo, def: BuscarDef, paso: number): OrdenesPiezas {
  const ordenes: OrdenPieza[] = [];
  const tipoDe = new Map(grafo.piezas.map((p) => [p.uid, p.tipo]));
  const { ejes, botones } = acciones;
  // Con ruedas delanteras que giran, la dirección no pide energía al motor; sin ellas el carro gira como un tanque y sí.
  const girarComoTanque = ejes.girar !== 0 && ruedasDelanteras(grafo, def).length === 0;
  for (const c of grafo.controles) {
    const tipo = tipoDe.get(c.pieza);
    if (tipo === undefined) continue;
    const d = def(tipo);
    if (!d) continue;
    const signo = c.invertir ? -1 : 1;
    const consumo = d.energia.consumoW;
    switch (c.accion) {
      case 'acelerar': {
        const i = ejes.acelerar * signo;
        // Girar como tanque también pide energía al motor (las ruedas de cada lado giran al revés).
        const pide = Math.max(Math.abs(i), girarComoTanque ? 0.6 * Math.abs(ejes.girar) : 0);
        ordenes.push({ pieza: c.pieza, tipo: 'acelerar', intensidad: i, demandaW: consumo * pide });
        break;
      }
      case 'girar':
        ordenes.push({ pieza: c.pieza, tipo: 'girar', intensidad: ejes.girar * signo, demandaW: 0 });
        break;
      case 'frenar':
        ordenes.push({ pieza: c.pieza, tipo: 'frenar', intensidad: botones.frenar ? 1 : 0, demandaW: 0 });
        break;
      case 'empujar': {
        const i = Math.max(0, ejes.empuje + ejes.acelerar) * signo;
        ordenes.push({ pieza: c.pieza, tipo: 'empujar', intensidad: i, demandaW: consumo * Math.abs(i) });
        break;
      }
      default:
        break;
    }
  }
  return { paso, ordenes, demandaTotalW: ordenes.reduce((s, o) => s + o.demandaW, 0) };
}
