// Bucle del juego: paso fijo de física con acumulador y dibujo interpolado.
// Si los pasos se atrasan, se limita cuántos se hacen por cuadro (se baja la frecuencia de física antes que los cuadros).
import { PASO_FISICA_S } from './fisica/constantes';

export interface ManejadoresBucle {
  /** Una vez por cuadro, antes de los pasos (leer la entrada). */
  alCuadro(dtS: number): void;
  /** Cero o más veces por cuadro, con dt fijo. */
  alPaso(dtS: number): void;
  /** Una vez por cuadro; `alfa` (0 a 1) dice cuánto interpolar entre los dos últimos pasos. */
  alDibujar(alfa: number, dtS: number): void;
}

export const MAX_PASOS_POR_CUADRO = 4;

export class Bucle {
  private acumulado = 0;
  private ultimo = 0;
  private id = 0;
  private corriendo = false;
  /** Pasos que se descartaron por ir atrasados (para `presupuesto-rendimiento`). */
  pasosDescartados = 0;

  constructor(
    private readonly m: ManejadoresBucle,
    private readonly paso = PASO_FISICA_S,
  ) {}

  /** Avanza un cuadro de `dtS` segundos. Separado de requestAnimationFrame para probarlo. */
  cuadro(dtS: number): number {
    const dt = Math.min(dtS, 0.25);
    this.m.alCuadro(dt);
    this.acumulado += dt;
    let n = 0;
    while (this.acumulado >= this.paso && n < MAX_PASOS_POR_CUADRO) {
      this.m.alPaso(this.paso);
      this.acumulado -= this.paso;
      n++;
    }
    if (this.acumulado >= this.paso) {
      this.pasosDescartados += Math.floor(this.acumulado / this.paso);
      this.acumulado %= this.paso;
    }
    this.m.alDibujar(this.acumulado / this.paso, dt);
    return n;
  }

  iniciar(): void {
    if (this.corriendo) return;
    this.corriendo = true;
    this.ultimo = performance.now();
    const tick = (t: number) => {
      if (!this.corriendo) return;
      this.cuadro((t - this.ultimo) / 1000);
      this.ultimo = t;
      this.id = requestAnimationFrame(tick);
    };
    this.id = requestAnimationFrame(tick);
  }

  detener(): void {
    this.corriendo = false;
    cancelAnimationFrame(this.id);
  }

  /** Tras volver al taller, que no se acumulen pasos viejos. */
  reiniciarAcumulador(): void {
    this.acumulado = 0;
  }
}
