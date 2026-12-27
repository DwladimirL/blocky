// Taller de motores (F21) · un reloj en otro hilo, que no dibuja ni sabe del motor. Si se para al mismo tiempo que la imagen, lo que se congeló fue el navegador entero o la
// computadora; si él siguió andando, el corte fue de esta página o de la tarjeta de video.
import type { Hueco } from './medidor';

const HILO = `let a = performance.now();
setInterval(() => { const b = performance.now(); if (b - a > 40) postMessage([performance.timeOrigin + b, b - a]); a = b; }, 8);`;

export class Latido {
  private hilo: Worker | null = null;
  private lista: Hueco[] = [];

  empezar(): void {
    this.parar();
    this.lista = [];
    try {
      const url = URL.createObjectURL(new Blob([HILO], { type: 'text/javascript' }));
      this.hilo = new Worker(url);
      URL.revokeObjectURL(url);
      this.hilo.onerror = () => this.parar();
      this.hilo.onmessage = (e: MessageEvent<[number, number]>) => this.lista.push({ t: e.data[0] - performance.timeOrigin, ms: e.data[1] });
    } catch {
      this.hilo = null;
    }
  }

  /** Los huecos que vio, en el reloj de la página; `null` si este navegador no lo dejó correr. */
  huecos(): Hueco[] | null {
    return this.hilo ? this.lista : null;
  }

  parar(): void {
    this.hilo?.terminate();
    this.hilo = null;
  }
}
