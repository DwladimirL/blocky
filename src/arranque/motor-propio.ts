// Arranque · F24 (nodos `motor-propio` y `motor-en-taller`): el enganche del motor que se armó en el taller de motores. FUERZA pone aquí los motores vivos de la prueba y trae su código cuando
// el vehículo lleva uno; lo del taller lo pone PIEZA. Nada de este archivo puede traer `src/taller-motores/` a la carga inicial (D-210): su código baja por `src/perezoso/motor-propio.ts`.
import type { EstadoMotorPropio } from '../contratos/motor-propio';
import { esperaMotorPropio } from '../motor-propio/puerto';
import { crearTrozo } from '../perezoso/cargador';
import { trozoMotorPropio } from '../perezoso/motor-propio';
import { gancho } from '../ui/motor-propio/gancho';
import type { SesionPrueba } from '../manejo/prueba';
import type { Contexto } from './contexto';

/** Lo que los motores propios comparten con los demás archivos de enganche (`ctx.motorPropio`). */
export interface MotorPropioEnJuego {
  /** Los motores propios de la prueba en este cuadro, en el orden de las piezas. Vacío fuera de la prueba o sin ninguno. Los leen el sonido y el dibujo. */
  readonly estados: readonly EstadoMotorPropio[];
}

const NINGUNO: readonly EstadoMotorPropio[] = [];

/** Los estados de cada cuadro. `quieto`: en pausa o con la repetición abierta. */
export class EstadosDeCuadro implements MotorPropioEnJuego {
  estados: readonly EstadoMotorPropio[] = NINGUNO;

  poner(prueba: Pick<SesionPrueba, 'tomarMotoresPropios'> | null, quieto: boolean): void {
    this.estados = prueba?.tomarMotoresPropios(quieto) ?? NINGUNO;
  }
}

/** La pantalla del motor: la lista, el panel y los mandos. Baja junto con la física; mientras, el taller es el de siempre. */
const trozoPantalla = crearTrozo('Mis motores', () => import('../ui/motor-propio/enganche'), true);

/** El vehículo de la última vez ya está puesto: si el taller de motores dejó un motor, lo toma (F24, M7 y M16). */
export function recibirMotor(ctx: Contexto): void {
  trozoPantalla.cargar().then(
    () => gancho.de?.recibir(),
    () => ctx.ui.aviso('No se pudo traer tu motor. Recarga la página para volver a intentarlo.', 'mal'),
  );
}

export function registrarMotorPropio(ctx: Contexto): void {
  ctx.motorPropio = new EstadosDeCuadro();
  // D-210: el código baja al abrir un vehículo que lo necesita; mientras, la hoja dice «—» y se puede seguir construyendo. Si la red falla, el cambio siguiente o «Probar ▶» lo vuelven a pedir.
  const traer = (): void => {
    if (!esperaMotorPropio(ctx.modelo.grafo)) return;
    trozoMotorPropio.cargar().then(
      () => {
        ctx.taller.refrescar();
        gancho.de?.alTraerCodigo();
      },
      () => undefined,
    );
  };
  ctx.modelo.alCambiar(traer);
  traer();
  // Se engancha cuando el arranque terminó: usa lo que ponen los demás. La pide `precargarProntos`; aquí solo se espera.
  window.setTimeout(() => void trozoPantalla.cargar().then((m) => (gancho.de ??= m.engancharMotor(ctx)), () => undefined));
  ctx.entrada.oirEditarMotor(() => gancho.de?.editar() ?? false);
}
