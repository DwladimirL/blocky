// El trozo de Modelar y quién espera a que llegue: el taller (`modelar-conectar.ts`) crea sus controladores y `modelar-enganche.ts` engancha lo demás.
import { crearTrozo } from './cargador';

type ModuloModelar = typeof import('./modelar');

let modulo: ModuloModelar | null = null;
let alLlegar: ((m: ModuloModelar) => void) | null = null;

/** El módulo si ya llegó. */
export const modelarSiEsta = (): ModuloModelar | null => modulo;

/** Corre una vez, al llegar y antes que lo que se tocó. */
export function alLlegarModelar(f: (m: ModuloModelar) => void): void {
  alLlegar = f;
}

export const trozoModelar = crearTrozo('Modelar', () =>
  import('./modelar').then((m) => {
    modulo = m;
    alLlegar?.(m);
    alLlegar = null;
    return m;
  }),
);
