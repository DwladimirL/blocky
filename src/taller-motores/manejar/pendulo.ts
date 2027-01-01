// Taller de motores (F21) · «Manejar»: lo que cuelga del espejo. Un péndulo esférico en el marco del carro: el peso y la inercia lo jalan, el hilo lo sostiene y el aire lo calma; y al girar el carro
// se tuerce en su hilo y vuelve. Puro.
const G = 9.81;
/** Del nudo al centro de lo que cuelga, en metros; lo que se calma por segundo; y lo más que se abre, en radianes: ahí topa con el vidrio. */
export const HILO_M = 0.058;
const CALMA = 1.5;
const TOPE = 1.15;
const TUERCE = { radS: 2 * Math.PI * 0.55, calma: 0.16, toma: 4 } as const;

export class Pendulo {
  /** Hacia dónde cuelga, de largo 1: a la izquierda, hacia arriba y hacia adelante. */
  readonly en: [number, number, number] = [0, -1, 0];
  /** Lo que va torcido, en radianes. */
  tuerce = 0;
  private readonly va: [number, number, number] = [0, 0, 0];
  private tuerceRadS = 0;
  private giraba = 0;

  /** `ladoG` y `ejeG`: lo que jala el carro; `carga`, lo que pesa contra parado; `cuesta`, lo que sube la pista; `giraRadS`, lo que gira el carro. */
  avanzar(dt: number, q: { ladoG: number; ejeG: number; carga: number; cuesta: number; giraRadS: number }): void {
    if (dt <= 0) return;
    const n = Math.ceil(dt / 0.006);
    const h = dt / n;
    const { en: p, va: v } = this;
    const a = [-q.ladoG * G, -Math.max(0, q.carga) * G, -(q.ejeG + q.cuesta) * G];
    this.tuerceRadS -= (q.giraRadS - this.giraba) * TUERCE.toma;
    this.giraba = q.giraRadS;
    for (let k = 0; k < n; k++) {
      // Posición contra el largo del hilo: la velocidad también va en largos por segundo.
      for (let e = 0; e < 3; e++) {
        v[e]! += ((a[e]! / HILO_M) - CALMA * v[e]!) * h;
        p[e]! += v[e]! * h;
      }
      // El hilo ni se estira ni empuja: se regresa a su largo y se quita lo que iba a lo largo.
      const l = Math.hypot(p[0], p[1], p[2]) || 1;
      for (let e = 0; e < 3; e++) p[e]! /= l;
      const alo = p[0] * v[0] + p[1] * v[1] + p[2] * v[2];
      for (let e = 0; e < 3; e++) v[e]! -= alo * p[e]!;
      const abre = Math.acos(Math.min(1, Math.max(-1, -p[1])));
      if (abre > TOPE) {
        const w = Math.sin(TOPE) / (Math.hypot(p[0], p[2]) || 1);
        [p[0], p[1], p[2]] = [p[0] * w, -Math.cos(TOPE), p[2] * w];
        // Rebota en el vidrio, con menos de la mitad.
        for (let e = 0; e < 3; e++) v[e]! *= -0.35;
      }
      this.tuerceRadS += (-(TUERCE.radS ** 2) * this.tuerce - 2 * TUERCE.calma * TUERCE.radS * this.tuerceRadS) * h;
      this.tuerce += this.tuerceRadS * h;
    }
  }
  quieto(): void {
    [this.en[0], this.en[1], this.en[2]] = [0, -1, 0];
    this.va.fill(0);
    this.tuerce = this.tuerceRadS = 0;
  }
}
