// Nodo `presupuesto-rendimiento`: mide cuadros por segundo y tiempos. La meta es 60 FPS: los cuatro aparatos de prueba
// (iPhone 12, iPhone 18 Pro Max, un iPad más nuevo y la laptop) dan unos 61 FPS con la build de F4 (medido a mano, 2026-12-03).
export const META_FPS: number | null = 60;

export class MedidorFps {
  private marcas: number[] = [];
  fps = 0;
  cuadroMs = 0;
  private ultimo = 0;

  /** Llamar una vez por cuadro con `performance.now()`. */
  marcar(ahora: number): void {
    if (this.ultimo) this.cuadroMs = ahora - this.ultimo;
    this.ultimo = ahora;
    this.marcas.push(ahora);
    while (this.marcas.length && this.marcas[0]! < ahora - 1000) this.marcas.shift();
    this.fps = this.marcas.length;
  }

  /** true si hay meta y se rompe. Sin meta medida, nunca avisa. */
  fluidezBaja(): boolean {
    return META_FPS !== null && this.fps > 0 && this.fps < META_FPS;
  }
}
