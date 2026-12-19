// Audio · de la telemetría de cada cuadro a las voces (BL-MJ-3). Puro salvo su estado: recibe lo que la prueba sabe y llama a un `Sonido` (o a lo que
// tenga su forma, para probar sin Web Audio).
import { impulsoDeFrenazo } from './curvas';
import type { Sonido } from './sonido';

/** Lo que el seguidor lee de un cuadro de la prueba. */
export interface CuadroSonido {
  /** Rpm del motor que más gira (`Telemetria.rpmMotor`); undefined sin motor. */
  rpmMotor: number | undefined;
  /** Acelerador pedido, de −1 a 1 (eje `acelerar`): la carga del motor. */
  acelerador: number;
  /** Rapidez del vehículo, en m/s. */
  velocidadMs: number;
  /** La lona más rápida de las cintas de la prueba, en m/s (0 sin cintas). */
  cintaMs: number;
  /** Masa del vehículo, en kg (para el impulso del golpe). */
  masaKg: number;
  /** Cilindros del motor que suena (0 = eléctrico). */
  cilindros: number;
  dtS: number;
}

/** Tiempo mínimo entre dos golpes, en s: un choque que dura varios cuadros suena una vez. */
export const ENTRE_GOLPES_S = 0.2;

export type VocesSonido = Pick<Sonido, 'motor' | 'golpe' | 'viento' | 'cinta' | 'callarTodo'>;

export class SeguidorSonido {
  private velAntes: number | null = null;
  private desdeGolpeS = Infinity;
  private enPrueba = false;

  constructor(private readonly voces: VocesSonido) {}

  /** Un cuadro de la prueba. Devuelve el impulso del golpe que sonó en este cuadro, en N·s (0 si ninguno). */
  cuadro(c: CuadroSonido): number {
    this.enPrueba = true;
    const v = this.voces;
    v.motor(c.rpmMotor === undefined || !Number.isFinite(c.rpmMotor) ? null : c.rpmMotor, Math.abs(c.acelerador), c.cilindros);
    v.viento(c.velocidadMs);
    v.cinta(c.cintaMs);
    this.desdeGolpeS += c.dtS;
    let impulso = 0;
    if (this.velAntes !== null && this.desdeGolpeS >= ENTRE_GOLPES_S) {
      impulso = impulsoDeFrenazo(c.masaKg, this.velAntes, c.velocidadMs, c.dtS);
      if (impulso > 0 && v.golpe(impulso)) this.desdeGolpeS = 0;
    }
    this.velAntes = c.velocidadMs;
    return impulso;
  }

  /** Un cuadro sin prueba (taller, modo Vía): calla lo continuo una vez y olvida la velocidad (al volver a probar no suena un golpe falso). */
  fuera(): void {
    if (this.enPrueba) this.voces.callarTodo();
    this.enPrueba = false;
    this.velAntes = null;
  }

  /** Reaparecer o reiniciar: la velocidad salta a 0 sin choque. */
  olvidar(): void {
    this.velAntes = null;
  }
}
