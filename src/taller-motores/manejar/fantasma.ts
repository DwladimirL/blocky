// Taller de motores (F21) · «Manejar»: la vuelta fantasma (ghost lap): dónde iba tu mejor vuelta en este mismo segundo. Entre un dato y el siguiente se dobla la línea según lo rápido que iba
// (interpolación de Hermite): con rectas, el fantasma iría a tirones. Puro.
import { CADA_M, TRAZO_M, type Mejor } from './cronometro';

export interface EnFantasma {
  /** Metros desde la raya, y a la izquierda del eje. */
  sM: number;
  xM: number;
}

export class Fantasma {
  /** Segundo, metro y metros a la izquierda de cada dato. */
  private readonly t: number[] = [0];
  private readonly s: number[] = [0];
  private readonly x: number[] = [0];
  private readonly v: number[];
  private i = 0;

  constructor(readonly mejor: Mejor, largoM: number) {
    const { pasos, trazo, s } = mejor;
    const pon = (t: number, m: number, x: number) => {
      // Parado o con datos rotos, el tiempo no avanza: ese dato sobra.
      if (t <= this.t.at(-1)! + 1e-4 || m >= largoM || t >= s) return;
      this.t.push(t);
      this.s.push(m);
      this.x.push(x);
    };
    if (trazo?.length) for (let i = 0; i + 1 < trazo.length; i += 2) pon(trazo[i]!, TRAZO_M * (i / 2 + 1), trazo[i + 1]!);
    // Las vueltas guardadas antes solo traen el tiempo de cada 50 metros: van por en medio.
    else pasos.forEach((t, i) => pon(t, CADA_M * (i + 1), 0));
    this.x[0] = this.x[1] ?? 0;
    this.t.push(s);
    this.s.push(largoM);
    this.x.push(this.x.at(-1)!);
    const n = this.t.length;
    this.v = this.t.map((_, i) => {
      const [a, b] = [Math.max(0, i - 1), Math.min(n - 1, i + 1)];
      return (this.s[b]! - this.s[a]!) / (this.t[b]! - this.t[a]!);
    });
  }

  /** `null` si en ese segundo ya había llegado. */
  en(seg: number): EnFantasma | null {
    const { t, s, x, v } = this;
    const n = t.length;
    if (!(seg >= 0) || seg >= t[n - 1]!) return null;
    // Casi siempre es el mismo tramo que hace un cuadro, o el que sigue.
    if (seg < t[this.i]!) this.i = 0;
    while (this.i < n - 2 && seg >= t[this.i + 1]!) this.i++;
    const i = this.i;
    const h = t[i + 1]! - t[i]!;
    const u = (seg - t[i]!) / h;
    const [u2, u3] = [u * u, u * u * u];
    const sM = (2 * u3 - 3 * u2 + 1) * s[i]! + (u3 - 2 * u2 + u) * h * v[i]! + (3 * u2 - 2 * u3) * s[i + 1]! + (u3 - u2) * h * v[i + 1]!;
    // Saliendo de una parada la curva podría pasarse: nunca más allá de sus dos datos.
    return { sM: Math.min(s[i + 1]!, Math.max(s[i]!, sM)), xM: x[i]! + (x[i + 1]! - x[i]!) * (3 * u2 - 2 * u3) };
  }
}
