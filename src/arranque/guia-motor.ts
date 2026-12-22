// Arranque · F17 (nodo `guia-motor`, D-152): el diagnóstico del motor a medio armar, para la guía y para la prueba, y el encaje que cierra el lazo de biela y pistón.
// Nada de esto se ve todavía: la pantalla engancha `ctx.entrada.fijarConsultaGuia` y `mostrarEnAyuda('guia')` cuando llegue, y hasta entonces Q sigue igual.
import type { DiagnosticoMotor } from '../contratos/motor-chico';
import { piezasDe } from '../contratos/seleccion';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import { fijarCerrarLazo } from '../editor/conectores/candidatas';
import { cerrarLazoDeMotor } from '../editor/motor-chico/cerrar-lazo';
import { diagnosticarConCompletar } from '../vehiculo/completar-motor';
import type { Contexto } from './contexto';

/** Lo que la guía comparte con los demás archivos de enganche (`ctx.guiaMotor`): lo lee también la prueba, para decir por qué no arranca. */
export interface GuiaMotorEnJuego {
  /** El motor del que habla ahora; null si el vehículo no tiene ninguno. */
  readonly diagnostico: DiagnosticoMotor | null;
}

export function registrarGuiaMotor(ctx: Contexto): void {
  fijarCerrarLazo(cerrarLazoDeMotor);
  let visto: { grafo: GrafoVehiculo; cerca: string | undefined; diagnostico: DiagnosticoMotor | null } | null = null;
  ctx.guiaMotor = {
    get diagnostico() {
      const grafo = ctx.modelo.vista as GrafoVehiculo;
      const cerca = piezasDe(ctx.taller.sel.seleccion)[0];
      if (!visto || visto.grafo !== grafo || visto.cerca !== cerca) visto = { grafo, cerca, diagnostico: diagnosticarConCompletar(grafo, ctx.def, cerca === undefined ? {} : { cerca }) };
      return visto.diagnostico;
    },
  };
}
