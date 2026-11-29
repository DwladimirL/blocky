// Nodo `presupuesto-rendimiento`: mide cuadros por segundo y tiempos. La meta queda «sin medir» hasta medir
// en el teléfono más débil de prueba (iPhone 12) (Fallos del nodo): por eso el aviso de fluidez no se activa todavía.
export const META_FPS: number | null = null; // sin medir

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
