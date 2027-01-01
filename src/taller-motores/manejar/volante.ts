// Taller de motores (F21) · «Manejar»: el volante en las manos. Mientras las llantas de adelante agarran, lo jalan al centro (self-aligning torque) y las manos lo sostienen; cuando se pasan, deja de pesar:
// cede de golpe unos grados hacia donde ya iba y le queda un temblorcito. Solo es lo que se ve: no cambia lo que doblan las ruedas. Puro.
import { Muelle } from './peso';

const RAD = Math.PI / 180;
/** Lo que cede al aflojarse, en grados, y cómo llega. El temblor de la goma que resbala: cuánto y a qué ritmos, que no caben uno en otro. Supuesto: sin comparar con un carro de verdad. */
const CEDE = { grados: 7, hz: 3.4, freno: 0.5 } as const;
const TIEMBLA = { grados: 0.9, hz: [12.3, 17.9], aMs: 15 } as const;

export interface Columna {
  /** Lo que va girado, en radianes, positivo a la izquierda. */
  giro: number;
  /** Cuánto se aflojó, de 0 a 1, y a qué velocidad va el carro. */
  flojo: number;
  velMs: number;
}

export class Volante {
  private readonly cede = new Muelle();
  private t = 0;

  quieto(): void {
    this.cede.quieto();
    this.t = 0;
  }

  /** Lo que se ve girado el aro, en radianes. `cuanto`: lo que se mueve todo, 0 con la vista quieta. */
  avanzar(dt: number, { giro, flojo, velMs }: Columna, cuanto: number): number {
    if (cuanto <= 0) return giro;
    this.t = (this.t + dt) % 60;
    // Con el volante casi derecho no hay hacia dónde ceder.
    const hacia = Math.max(-1, Math.min(1, giro / (25 * RAD)));
    if (dt > 0) this.cede.paso(Math.min(dt, 0.1), hacia * flojo, CEDE.hz, CEDE.freno);
    const [a, b] = TIEMBLA.hz;
    const tiembla = flojo * Math.min(1, Math.abs(velMs) / TIEMBLA.aMs) * (0.6 * Math.sin(2 * Math.PI * a * this.t) + 0.4 * Math.sin(2 * Math.PI * b * this.t));
    return giro + Math.min(1.5, cuanto) * RAD * (CEDE.grados * this.cede.x + TIEMBLA.grados * tiembla);
  }
}
