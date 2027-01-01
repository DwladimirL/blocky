// Nodo `manejo-vehiculo`: acciones del jugador → órdenes por pieza activa y su demanda de energía.
import type { AccionesEntrada, TipoVehiculo } from '../contratos/entrada';
import type { EscenarioMundo } from '../contratos/mundo';
import type { OrdenesPiezas, OrdenPieza, ResultadoManejo } from '../contratos/ordenes';
import type { AccionControl, GrafoVehiculo } from '../contratos/vehiculo';
import { ruedasDelanteras } from '../fisica/ruedas';
import type { BuscarDef } from '../vehiculo/geometria';
import { configuracionDeActuador } from '../stats/mecanismo';
import type { MandoActuadores } from './actuadores';

// F6 (D-63): el cilindro armado a mano, con su control de acelerar, también mueve el vehículo.
const MOTRICES = new Set(['motor', 'motor-cilindros', 'motor-propio', 'propulsor', 'cilindro']);

/** El motivo con que el banco de pruebas (D-44) no deja empezar sin la pieza que se ancla a la mesa. */
export const MOTIVO_SIN_ANCLA_BANCO = 'Elige la pieza que se ancla a la mesa.';

/**
 * Un vehículo sin ninguna pieza controlable no entra en modo manejo (Fallos del nodo). Controlable: un motor con control, o un actuador con grupo (D-39).
 * En el escenario del banco (D-44) hace falta además la pieza que se ancla a la mesa: sin ella la prueba no arranca.
 */
export function puedeManejarse(grafo: GrafoVehiculo, def: BuscarDef, escenario?: EscenarioMundo): ResultadoManejo {
  const controladas = new Set(grafo.controles.map((c) => c.pieza));
  const conGrupo = (p: GrafoVehiculo['piezas'][number]) => {
    const a = def(p.tipo)?.actuador;
    return a !== undefined && configuracionDeActuador(p, a).grupo !== null;
  };
  // F6 (D-64): un escape se mueve solo (su péndulo marca el paso): un vehículo con escape se puede probar sin motor ni control.
  const seMueveSolo = (p: GrafoVehiculo['piezas'][number]) => def(p.tipo)?.acople?.escape !== undefined;
  const hay = grafo.piezas.some((p) => (controladas.has(p.uid) && MOTRICES.has(def(p.tipo)?.categoria ?? '')) || conGrupo(p) || seMueveSolo(p));
  if (!hay) return { ok: false, motivo: 'Este vehículo no tiene motor ni control.' };
  if (escenario?.banco && !(grafo.anclaBanco !== undefined && grafo.piezas.some((p) => p.uid === grafo.anclaBanco))) return { ok: false, motivo: MOTIVO_SIN_ANCLA_BANCO };
  return { ok: true };
}

/** Las categorías que el joystick y el freno mandan (acelerar, girar, frenar, empujar). */
const MANDADAS_POR_JOYSTICK = new Set(['motor', 'motor-cilindros', 'motor-propio', 'cilindro', 'propulsor', 'rueda', 'rueda-tren']);

/**
 * ¿Hay algo que el joystick o el freno muevan? Un mecanismo sin ruedas ni motores (una biela con su bisagra con motor) solo se manda con los botones
 * de grupo: en el banco (D-44, `Distribucion.md` D8) el joystick y el freno se esconden. Un carro anclado al banco sí los usa (acelera sus ruedas en el aire).
 */
export function usaJoystick(grafo: GrafoVehiculo, def: BuscarDef): boolean {
  return grafo.piezas.some((p) => MANDADAS_POR_JOYSTICK.has(def(p.tipo)?.categoria ?? ''));
}

/** El perfil de entrada del vehículo al probarlo: con un propulsor, `cohete` (segundo joystick y teclas de vuelo); si no, `tierra`. */
export function tipoVehiculoDe(grafo: GrafoVehiculo, def: BuscarDef): TipoVehiculo {
  return grafo.piezas.some((p) => def(p.tipo)?.categoria === 'propulsor') ? 'cohete' : 'tierra';
}

/** Controles que el editor asigna por defecto al colocar una pieza de esta categoría. */
export function controlesPorDefecto(categoria: string): AccionControl[] {
  if (categoria === 'motor' || categoria === 'motor-cilindros' || categoria === 'motor-propio' || categoria === 'cilindro') return ['acelerar'];
  if (categoria === 'rueda' || categoria === 'rueda-tren') return ['acelerar', 'girar', 'frenar'];
  if (categoria === 'propulsor') return ['empujar', 'cabeceo', 'guinada'];
  return [];
}

/**
 * Las órdenes de este paso. Con `actuadores` (la sesión de prueba lo trae), se suman las órdenes `actuador` de los botones de grupo (D-39); sin él, las de siempre y nada más.
 */
export function generarOrdenes(acciones: AccionesEntrada, grafo: GrafoVehiculo, def: BuscarDef, paso: number, actuadores?: MandoActuadores): OrdenesPiezas {
  const ordenes: OrdenPieza[] = [];
  const tipoDe = new Map(grafo.piezas.map((p) => [p.uid, p.tipo]));
  const { ejes, botones } = acciones;
  // Con ruedas delanteras que giran, la dirección no pide energía al motor; sin ellas el carro gira como un tanque y sí.
  const girarComoTanque = ejes.girar !== 0 && ruedasDelanteras(grafo, def).length === 0;
  const mando = mandoDeVuelo(acciones, grafo, def);
  for (const c of grafo.controles) {
    const tipo = tipoDe.get(c.pieza);
    if (tipo === undefined) continue;
    const d = def(tipo);
    if (!d) continue;
    const signo = c.invertir ? -1 : 1;
    const consumo = d.energia.consumoW;
    switch (c.accion) {
      case 'acelerar': {
        // F6: la barra «Acelerador» del banco se suma a W y S (y al joystick).
        const i = limitar(ejes.acelerar + ejes.aceleradorBanco) * signo;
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
      case 'cabeceo':
        ordenes.push({ pieza: c.pieza, tipo: 'cabeceo', intensidad: mando.cabeceo * signo, demandaW: 0 });
        break;
      case 'guinada':
        ordenes.push({ pieza: c.pieza, tipo: 'guinada', intensidad: mando.guinada * signo, demandaW: 0 });
        break;
      default:
        break;
    }
  }
  if (actuadores) ordenes.push(...actuadores.ordenes(grafo, def));
  return { paso, ordenes, demandaTotalW: ordenes.reduce((s, o) => s + o.demandaW, 0) };
}

const limitar = (x: number) => Math.max(-1, Math.min(1, x));

/**
 * Cabeceo y guiñada del mando para un cohete (vehículo con propulsor y sin ruedas), de −1 a 1.
 * Ejes propios (`cabeceo`, `guinada`) primero; mientras la entrada no los mapee, el mismo mando de siempre:
 * `girar` (A/D, joystick a los lados) hace la guiñada; `acelerar` hacia atrás (S) hace cabeceo −1 y `frenar` (Espacio, botón Freno), cabeceo +1.
 */
export function mandoDeVuelo(acciones: AccionesEntrada, grafo: GrafoVehiculo, def: BuscarDef): { cabeceo: number; guinada: number } {
  const { ejes, botones } = acciones;
  const sinRuedas = !grafo.piezas.some((p) => def(p.tipo)?.categoria === 'rueda');
  const respaldo = sinRuedas ? ejes.girar : 0;
  const cabeceoRespaldo = sinRuedas ? Math.min(0, ejes.acelerar) + (botones.frenar ? 1 : 0) : 0;
  return { cabeceo: limitar(ejes.cabeceo + cabeceoRespaldo), guinada: limitar(ejes.guinada + respaldo) };
}
