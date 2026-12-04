// Parecido entre palabras para las sugerencias («¿quisiste decir «Aleta 1»?»): distancia de edición de Levenshtein, sin mayúsculas ni tildes.
import { sinAcentos } from './palabras';

/** Distancia de edición con cambio de dos letras seguidas («sprot» → «sport» cuenta 1): la de Damerau-Levenshtein en su forma de alineación óptima. */
export function distancia(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;
  let anterior: number[] = [];
  let previa = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const actual = [i];
    for (let j = 1; j <= b.length; j++) {
      const costo = a.charCodeAt(i - 1) === b.charCodeAt(j - 1) ? 0 : 1;
      let d = Math.min((actual[j - 1] ?? 0) + 1, (previa[j] ?? 0) + 1, (previa[j - 1] ?? 0) + costo);
      if (i > 1 && j > 1 && a.charCodeAt(i - 1) === b.charCodeAt(j - 2) && a.charCodeAt(i - 2) === b.charCodeAt(j - 1)) d = Math.min(d, (anterior[j - 2] ?? 0) + 1);
      actual[j] = d;
    }
    anterior = previa;
    previa = actual;
  }
  return previa[b.length] ?? 0;
}

const limpio = (s: string): string => sinAcentos(s).replace(/\s+/g, ' ').trim();

/** El candidato más parecido a lo escrito, o `undefined` si ninguno se le acerca (a lo más un tercio de las letras distintas, de 1 a 3 cambios). */
export function masParecido(buscado: string, candidatos: readonly string[]): string | undefined {
  const q = limpio(buscado);
  if (q.length === 0) return undefined;
  const umbral = Math.max(1, Math.min(3, Math.floor(q.length / 3)));
  let mejor: string | undefined;
  let mejorD = Infinity;
  for (const c of candidatos) {
    const k = limpio(c);
    let d = distancia(q, k);
    if (q.length >= 3 && d > 0 && (k.startsWith(q) || k.includes(q))) d = Math.min(d, 0.5);
    if (d < mejorD) {
      mejorD = d;
      mejor = c;
    }
  }
  return mejorD <= umbral ? mejor : undefined;
}
