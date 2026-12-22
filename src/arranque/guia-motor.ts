// Arranque · F17 (nodo `guia-motor`, D-152): engancha la guía que dice qué le falta a un motor a medio armar. Vacío hasta que el bloque MOTOR lo llene: sin él no hay guía, Q
// no hace nada en el taller y nada cambia a la vista. Al llenarlo: `ctx.guiaMotor`, `ctx.entrada.fijarConsultaGuia`, `fijarCerrarLazo` (`src/editor/conectores/candidatas.ts`)
// y `mostrarEnAyuda('guia')`. Se registra tras la mesa y las medidas, así que las lee ya puestas.
import type { DiagnosticoMotor } from '../contratos/motor-chico';
import type { Contexto } from './contexto';

/** Lo que la guía comparte con los demás archivos de enganche (`ctx.guiaMotor`): lo lee también la prueba, para decir por qué no arranca. */
export interface GuiaMotorEnJuego {
  /** El motor del que habla ahora; null si el vehículo no tiene ninguno. */
  readonly diagnostico: DiagnosticoMotor | null;
}

export function registrarGuiaMotor(_ctx: Contexto): void {}
