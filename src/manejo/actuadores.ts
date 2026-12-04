// Nodo `manejo-vehiculo` (D-39): los botones de grupo 1 a 9 → una orden `actuador` por cada bisagra con motor o pistón de ese grupo.
// En `alternar`, cada pulsación del botón cambia el actuador entre `reposo` y `activo`; en `mantener`, va a `activo` mientras se sostiene el botón y
// vuelve a `reposo` al soltarlo. Un actuador sin grupo se queda en `reposo`. La orden sale en cada paso (también quieto): así la física lo sostiene
// donde debe y no lo deja caer. El grafo nunca se toca (D-11): el estado de los botones vive aquí, en la sesión de prueba.
import type { Uid } from '../contratos/comunes';
import { BOTONES_GRUPO } from '../contratos/entrada';
import type { AccionesEntrada } from '../contratos/entrada';
import type { EstadoActuador } from '../contratos/fisica';
import type { OrdenPieza } from '../contratos/ordenes';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import { TOLERANCIA_GRADOS, TOLERANCIA_M } from '../fisica/actuadores';
import { configuracionDeActuador } from '../stats/mecanismo';
import type { BuscarDef } from '../vehiculo/geometria';

export class MandoActuadores {
  /** En `alternar`: true si la pieza está en `activo`. */
  private alternados = new Map<Uid, boolean>();
  /** El objetivo que pide cada pieza ahora, tal como lo configuró el jugador (la física lo recorta al recorrido). */
  private objetivos = new Map<Uid, number>();
  /** Lo último que dijo la física de cada actuador: sirve para pedir energía solo mientras se mueve. */
  private estado = new Map<Uid, EstadoActuador>();
  /** BL-MEC: las piezas cuyo botón está en `activo` (para el giro continuo, que no distingue reposo de activo por la posición). */
  private encendidos = new Set<Uid>();

  /** Una vez por cuadro de entrada (no por paso de física): los flancos de los botones pasan una sola vez. */
  procesar(acciones: AccionesEntrada, grafo: GrafoVehiculo, def: BuscarDef): void {
    for (const p of grafo.piezas) {
      const actuador = def(p.tipo)?.actuador;
      if (!actuador) continue;
      const cfg = configuracionDeActuador(p, actuador);
      const boton = cfg.grupo === null ? undefined : BOTONES_GRUPO[cfg.grupo - 1];
      let activo = false;
      if (boton !== undefined) {
        if (cfg.modo === 'alternar') {
          if (acciones.pulsados[boton]) this.alternados.set(p.uid, !(this.alternados.get(p.uid) ?? false));
          activo = this.alternados.get(p.uid) ?? false;
        } else {
          activo = acciones.botones[boton];
        }
      }
      this.objetivos.set(p.uid, activo ? cfg.activo : cfg.reposo);
      if (activo) this.encendidos.add(p.uid);
      else this.encendidos.delete(p.uid);
    }
  }

  /** Lo que dijo la física en el último paso: la posición y el objetivo de cada actuador. */
  registrarEstado(actuadores: EstadoActuador[] | undefined): void {
    this.estado.clear();
    for (const a of actuadores ?? []) this.estado.set(a.uid, a);
  }

  /** Vuelve todo a reposo (al reiniciar la prueba). */
  reiniciar(): void {
    this.alternados.clear();
    this.objetivos.clear();
    this.encendidos.clear();
    this.estado.clear();
  }

  /**
   * Las órdenes `actuador` de este paso, una por pieza: `objetivo` en grados o m, `intensidad` 1 si va hacia `activo` y 0 si hacia `reposo`, y
   * `demandaW` = su consumo mientras le falta camino hasta el objetivo (quieto en su sitio no pide energía).
   */
  ordenes(grafo: GrafoVehiculo, def: BuscarDef): OrdenPieza[] {
    const ordenes: OrdenPieza[] = [];
    for (const p of grafo.piezas) {
      const actuador = def(p.tipo)?.actuador;
      if (!actuador) continue;
      const cfg = configuracionDeActuador(p, actuador);
      // BL-MEC, giro continuo: encendido (botón en `activo`) gira y gasta su consumo; apagado se para. Sin `objetivo`: no tiene posición a la que ir.
      if (actuador.tipo === 'bisagra-motor' && cfg.giro) {
        const encendido = this.encendidos.has(p.uid);
        ordenes.push({ pieza: p.uid, tipo: 'actuador', intensidad: encendido ? 1 : 0, demandaW: encendido ? actuador.consumoW : 0 });
        continue;
      }
      const objetivo = this.objetivos.get(p.uid) ?? cfg.reposo;
      const [min, max] = actuador.recorrido;
      const alcanzable = Math.max(min, Math.min(max, objetivo));
      const actual = this.estado.get(p.uid)?.posicion ?? 0;
      const tolerancia = actuador.tipo === 'bisagra-motor' ? TOLERANCIA_GRADOS : TOLERANCIA_M;
      const seMueve = Math.abs(alcanzable - actual) > tolerancia;
      ordenes.push({ pieza: p.uid, tipo: 'actuador', intensidad: objetivo === cfg.activo && cfg.activo !== cfg.reposo ? 1 : 0, demandaW: seMueve ? actuador.consumoW : 0, objetivo });
    }
    return ordenes;
  }
}
