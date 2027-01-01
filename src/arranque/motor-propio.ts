// Arranque · F24 (nodos `motor-propio` y `motor-en-taller`): el enganche del motor que se armó en el taller de motores. FUERZA pone aquí los motores vivos de la prueba y trae su código cuando
// el vehículo lleva uno; lo del taller lo pone PIEZA. Nada de este archivo puede traer `src/taller-motores/` a la carga inicial (D-210): su código baja por `src/perezoso/motor-propio.ts`.
import type { EstadoMotorPropio } from '../contratos/motor-propio';
import { esperaMotorPropio } from '../motor-propio/puerto';
import { trozoMotorPropio } from '../perezoso/motor-propio';
import type { SesionPrueba } from '../manejo/prueba';
import type { Contexto } from './contexto';

/** Lo que los motores propios comparten con los demás archivos de enganche (`ctx.motorPropio`). */
export interface MotorPropioEnJuego {
  /** Los motores propios de la prueba en este cuadro, en el orden de las piezas. Vacío fuera de la prueba o sin ninguno. Los leen el sonido y el dibujo. */
  readonly estados: readonly EstadoMotorPropio[];
}

const NINGUNO: readonly EstadoMotorPropio[] = [];

/** Los estados de cada cuadro. Quietos (en pausa o con la repetición abierta) siguen como estaban y sin sucesos: lo que pasó ya se oyó. Pura salvo su estado. */
export class EstadosDeCuadro implements MotorPropioEnJuego {
  estados: readonly EstadoMotorPropio[] = NINGUNO;

  poner(prueba: Pick<SesionPrueba, 'tomarMotoresPropios'> | null, quieto: boolean): void {
    if (!prueba) this.estados = NINGUNO;
    else if (!quieto) this.estados = prueba.tomarMotoresPropios();
    else if (this.estados.some((e) => e.sucesos.length > 0)) this.estados = this.estados.map((e) => (e.sucesos.length ? { ...e, sucesos: [] } : e));
  }
}

export function registrarMotorPropio(ctx: Contexto): void {
  ctx.motorPropio = new EstadosDeCuadro();
  // D-210: el código baja al abrir un vehículo que lo necesita; mientras, la hoja dice «—» y se puede seguir construyendo. Si la red falla, el cambio siguiente o «Probar ▶» lo vuelven a pedir.
  const traer = (): void => {
    if (!esperaMotorPropio(ctx.modelo.grafo)) return;
    trozoMotorPropio.cargar().then(
      () => ctx.taller.refrescar(),
      () => undefined,
    );
  };
  ctx.modelo.alCambiar(traer);
  traer();
}
