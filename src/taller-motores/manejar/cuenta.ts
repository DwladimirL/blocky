// Taller de motores (F21) · «Manejar»: la cuenta regresiva de la salida. El carro espera en neutral: se puede acelerar el motor en vacío y, al llegar a cero, entra la primera. Puro.

/** Lo que dura cada número, y lo que se queda el «¡Ya!». */
const PASO_S = 0.9;
const YA_S = 0.9;
export type Toque = 'cuenta' | 'ya';

export class Cuenta {
  /** Lo que va; `null`, no hay cuenta. */
  t: number | null = null;
  private dicho = 0;

  empieza(): void {
    this.t = 0;
    this.dicho = 0;
  }
  quita(): void {
    this.t = null;
  }
  /** ¿El carro todavía no puede salir? */
  get espera(): boolean {
    return this.t !== null && this.dicho < 4;
  }
  /** Lo que se lee: «3», «2», «1», «¡Ya!» o nada, que es también lo que hay hasta que enciende el motor. */
  get dice(): string {
    if (this.t === null || !this.dicho) return '';
    return this.espera ? String(4 - this.dicho) : '¡Ya!';
  }
  /** Lo que suena en este cuadro. */
  avanzar(dt: number): Toque | null {
    if (this.t === null) return null;
    // El primer número suena al empezar, no un cuadro después.
    const toca = this.dicho === 0 ? 1 : Math.min(4, Math.floor((this.t + dt) / PASO_S + 1e-9) + 1);
    if (this.dicho > 0) this.t += dt;
    if (this.t > 3 * PASO_S + YA_S) this.t = null;
    if (toca <= this.dicho) return null;
    this.dicho = toca;
    return toca === 4 ? 'ya' : 'cuenta';
  }
}
