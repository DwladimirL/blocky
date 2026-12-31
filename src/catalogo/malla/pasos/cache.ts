// Nodo `pasos-pieza` (F23, D-199): las formas intermedias que ya se calcularon, para que cambiar el paso n no rehaga los de antes. Vive en la memoria de la sesión y no va al plano. Quien rehace
// sin caché obtiene lo mismo, solo que más tarde.
import { triangulosDeMalla } from '../../../contratos/malla';
import type { Estado } from './rehacer';

/** Lo que guarda como mucho, sumando los triángulos de sus formas: unas 40 piezas en el tope. */
export const TOPE_CACHE_TRIANGULOS = 128_000;
export const TOPE_CACHE_FORMAS = 256;

export class CachePasos {
  private readonly formas = new Map<string, { estado: Estado; peso: number }>();
  private peso = 0;
  /** Cuántas veces sirvió y cuántas no. */
  aciertos = 0;
  fallos = 0;
  constructor(
    private readonly topeTriangulos = TOPE_CACHE_TRIANGULOS,
    private readonly topeFormas = TOPE_CACHE_FORMAS,
  ) {}

  leer(clave: string): Estado | undefined {
    const x = this.formas.get(clave);
    if (!x) return void this.fallos++;
    this.aciertos++;
    // La recién usada pasa al final: se tiran las del principio.
    this.formas.delete(clave);
    this.formas.set(clave, x);
    return x.estado;
  }

  guardar(clave: string, estado: Estado): void {
    const peso = triangulosDeMalla(estado.malla);
    if (this.formas.has(clave) || peso > this.topeTriangulos) return;
    this.formas.set(clave, { estado, peso });
    this.peso += peso;
    for (const [k, x] of this.formas) {
      if (this.peso <= this.topeTriangulos && this.formas.size <= this.topeFormas) break;
      this.formas.delete(k);
      this.peso -= x.peso;
    }
  }

  get triangulos(): number {
    return this.peso;
  }
  get cuantas(): number {
    return this.formas.size;
  }
  vaciar(): void {
    this.formas.clear();
    this.peso = 0;
  }
}

/** 64 bits de un texto, en 16 cifras. No es una firma: separa una lista de pasos de otra. */
export function resumen(texto: string): string {
  let [a, b] = [0xdeadbeef, 0x41c6ce57];
  for (let i = 0; i < texto.length; i++) {
    const c = texto.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (a >>> 0).toString(16).padStart(8, '0') + (b >>> 0).toString(16).padStart(8, '0');
}
