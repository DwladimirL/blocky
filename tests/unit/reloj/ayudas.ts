// BL-T6-RELOJ: ayudas de las pruebas del escape y de «Mi primer reloj».
// `engancharEscapes()` deja la simulación con escapes aunque `src/fisica/simulacion.ts` todavía no los arme: hace en las pruebas lo mismo que el cambio pedido al
// cierre (armar los escapes con `entradasEscape` y la junta de cada pieza). Si la simulación ya los arma, no toca nada; cuando el cierre aplique el cambio, sobra.
import { Vector3 } from 'three';
import type { Telemetria } from '../../../src/contratos/fisica';
import { Acoples, entradasEscape, type EjeAcople } from '../../../src/fisica/acoples';
import { SimulacionVehiculo } from '../../../src/fisica/simulacion';
import type { Mesa } from '../actuadores/ayudas';

interface JuntaAnotada {
  ca: number;
  cb: number;
  eje: Vector3;
  ancla: Vector3;
  desliza: boolean;
}

// Lo que la simulación guarda por dentro y el enganche necesita (campos privados en TypeScript, públicos en el objeto).
interface Interior {
  grafo: SimulacionVehiculo['grafo'];
  def: (tipo: string) => ReturnType<Parameters<typeof entradasEscape>[1]>;
  cuerpoDePieza: Map<string, number>;
  cuerpos: { cuerpo: EjeAcople['cuerpo'] }[];
  acoples: Acoples | null;
}

type Proto = { armarAcoples: (this: Interior, juntas: JuntaAnotada[]) => Acoples | null; estadosEscapes?: (this: Interior) => ReturnType<Acoples['estadosEscapes']> };

/** ¿La simulación ya arma los escapes por su cuenta (el cambio del cierre aplicado)? Se mira antes de enganchar. */
const armaPorSuCuenta = String((SimulacionVehiculo.prototype as unknown as Proto).armarAcoples).includes('entradasEscape');
export const simulacionArmaEscapes = (): boolean => armaPorSuCuenta;

export function engancharEscapes(): void {
  const proto = SimulacionVehiculo.prototype as unknown as Proto;
  if (armaPorSuCuenta || (proto as { enganchado?: boolean }).enganchado) return;
  (proto as { enganchado?: boolean }).enganchado = true;
  const original = proto.armarAcoples;
  proto.armarAcoples = function (this: Interior, juntas: JuntaAnotada[]): Acoples | null {
    const acoples = original.call(this, juntas);
    // La misma búsqueda de junta que hace la simulación para un acople que gira.
    const ejeDe = (uid: string, ejePieza: Vector3): EjeAcople | null => {
      const c = this.cuerpoDePieza.get(uid);
      const p = this.grafo.piezas.find((x) => x.uid === uid);
      if (c === undefined || !p) return null;
      const centro = new Vector3(...p.posicion);
      let mejor: { j: JuntaAnotada; d: number } | null = null;
      for (const j of juntas) {
        if ((j.ca !== c && j.cb !== c) || j.ca === j.cb || j.desliza || Math.abs(j.eje.dot(ejePieza)) < 0.99) continue;
        const fuera = centro.clone().sub(j.ancla);
        fuera.addScaledVector(j.eje, -fuera.dot(j.eje));
        const d = fuera.length();
        if (!mejor || d < mejor.d) mejor = { j, d };
      }
      if (!mejor) return null;
      const otro = mejor.j.ca === c ? mejor.j.cb : mejor.j.ca;
      const eje = mejor.j.eje.clone().multiplyScalar(Math.sign(mejor.j.eje.dot(ejePieza)));
      return { cuerpo: this.cuerpos[c]!.cuerpo, otro: this.cuerpos[otro]!.cuerpo, eje, ancla: mejor.j.ancla.clone(), desliza: false };
    };
    const { escapes } = entradasEscape(this.grafo, this.def, ejeDe);
    if (escapes.length === 0) return acoples;
    const todos = acoples ?? new Acoples([]);
    todos.agregarEscapes(escapes);
    return todos;
  };
  proto.estadosEscapes ??= function (this: Interior) {
    return this.acoples ? this.acoples.estadosEscapes() : [];
  };
}

/** El estado de cada escape de la simulación (giro acumulado en rad, desfase, parado). */
export const estadosEscapes = (m: Mesa): ReturnType<Acoples['estadosEscapes']> => (m.sim as unknown as Required<Proto>).estadosEscapes.call(m.sim as unknown as Interior);

/** Lo que el banco muestra de los escapes: de la telemetría si la simulación ya la llena; si no, de los acoples (lo mismo que el cambio pedido pondría ahí). */
export function escapesBanco(m: Mesa): NonNullable<Telemetria['escapesBanco']> {
  return m.ultimo.telemetria.escapesBanco ?? (m.sim as unknown as Interior).acoples?.escapesBanco() ?? [];
}
