// Nodo `render-escena`: el color del cielo. `mundo-pruebas` da el color por altitud (interpolado entre franjas);
// aquí se suaviza en el tiempo para que ni un salto de altitud (reaparecer en el inicio desde 30 km) cambie el cielo de golpe.
import { Color } from 'three';

export class Cielo {
  private readonly objetivo: Color;

  /** `color` es el color de fondo de la escena: se modifica en su sitio. `constanteS`: tiempo en que cierra el 63 % de la diferencia. */
  constructor(
    readonly color: Color,
    private readonly constanteS = 0.25,
  ) {
    this.objetivo = color.clone();
  }

  /** El color al que debe llegar el cielo (hex CSS). Con `inmediato`, sin transición. */
  fijar(hex: string, inmediato = false): void {
    this.objetivo.set(hex);
    if (inmediato) this.color.copy(this.objetivo);
  }

  /** Avanza `dt` segundos hacia el objetivo. */
  avanzar(dt: number): void {
    if (dt <= 0) return;
    this.color.lerp(this.objetivo, 1 - Math.exp(-dt / this.constanteS));
  }
}
