// Analizador léxico del lenguaje de la lógica, escrito a mano y por línea. Nunca ejecuta nada: solo parte la línea en palabras, números, textos entre comillas y símbolos.
import { COMILLAS, sinAcentos } from './palabras';
import { normalizarNombre } from '../../contratos/nombres';

export interface Tok {
  tipo: 'num' | 'pal' | 'str' | 'sim' | 'falta' | 'fin';
  /** `pal`: como se escribió · `str`: el contenido, sin comillas ni escapes · `sim`: el símbolo canónico · `num`: como se escribió. */
  texto: string;
  /** `pal`: en minúsculas y sin tilde · `str`: el nombre normalizado · `sim`: igual que `texto`. */
  n: string;
  valor: number;
  /** Columna donde empieza (desde 1) y la columna justo después de acabar. */
  columna: number;
  fin: number;
  idx: number;
  /** Lo que se escribió, tal cual. */
  crudo: string;
}

export interface LineaLexica {
  toks: Tok[];
  /** El comentario de la línea (lo que va tras `#`, sin el espacio de después ni los blancos del final), o null si no hay. */
  comentario: string | null;
  error?: { columna: number; mensaje: string; sugerencia?: string };
}

const SIMBOLOS: [string, string][] = [
  ['>=', '>='], ['<=', '<='], ['==', '='], ['≥', '>='], ['≤', '<='], ['>', '>'], ['<', '<'], ['=', '='], ['(', '('], [')', ')'], [',', ','], [':', ':'], ['±', '±'], ['°', '°'], ['º', '°'], ['˚', '°'], ['%', '%'],
];
const RE_NUM = /[-−]?\d+(?:[.,]\d+)?/y;
const RE_PAL = /[\p{L}_][\p{L}\p{N}_]*(?:\/\p{L}+)?/uy;
const RE_FALTA = /\?+/y;

export function lexLinea(linea: string): LineaLexica {
  const toks: Tok[] = [];
  let comentario: string | null = null;
  let i = 0;
  const n = linea.length;
  const poner = (t: Omit<Tok, 'idx'>) => toks.push({ ...t, idx: toks.length });
  while (i < n) {
    const c = linea[i] as string;
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    if (c === '#') {
      const resto = linea.slice(i + 1);
      comentario = (resto.startsWith(' ') ? resto.slice(1) : resto).replace(/\s+$/, '');
      break;
    }
    const columna = i + 1;
    if (COMILLAS.includes(c)) {
      let j = i + 1;
      let contenido = '';
      let cerrada = false;
      while (j < n) {
        const d = linea[j] as string;
        if (d === '\\' && j + 1 < n && (COMILLAS.includes(linea[j + 1] as string) || linea[j + 1] === '\\')) {
          contenido += linea[j + 1];
          j += 2;
          continue;
        }
        if (COMILLAS.includes(d)) {
          cerrada = true;
          j++;
          break;
        }
        contenido += d;
        j++;
      }
      if (!cerrada) return { toks, comentario, error: { columna, mensaje: 'Falta cerrar las comillas de este nombre.', sugerencia: 'Los nombres con espacios van entre comillas dobles: "brazo largo".' } };
      poner({ tipo: 'str', texto: contenido, n: normalizarNombre(contenido), valor: 0, columna, fin: j + 1, crudo: linea.slice(i, j) });
      i = j;
      continue;
    }
    RE_NUM.lastIndex = i;
    const m = RE_NUM.exec(linea);
    if (m) {
      const crudo = m[0];
      poner({ tipo: 'num', texto: crudo, n: crudo, valor: Number(crudo.replace(',', '.').replace('−', '-')), columna, fin: i + crudo.length + 1, crudo });
      i += crudo.length;
      continue;
    }
    // Los símbolos van antes que las palabras: «º» (el ordinal que escribe el teléfono) cuenta como letra para Unicode y es el signo de grados.
    const s = SIMBOLOS.find(([k]) => linea.startsWith(k, i));
    if (s) {
      poner({ tipo: 'sim', texto: s[1], n: s[1], valor: 0, columna, fin: i + s[0].length + 1, crudo: s[0] });
      i += s[0].length;
      continue;
    }
    RE_PAL.lastIndex = i;
    const p = RE_PAL.exec(linea);
    if (p) {
      const crudo = p[0];
      poner({ tipo: 'pal', texto: crudo, n: sinAcentos(crudo), valor: 0, columna, fin: i + crudo.length + 1, crudo });
      i += crudo.length;
      continue;
    }
    RE_FALTA.lastIndex = i;
    const q = RE_FALTA.exec(linea);
    if (q) {
      poner({ tipo: 'falta', texto: q[0], n: q[0], valor: 0, columna, fin: i + q[0].length + 1, crudo: q[0] });
      i += q[0].length;
      continue;
    }
    const pista: Record<string, string> = {
      ';': 'Una regla por línea: pasa lo que sigue a la línea de abajo.',
      "'": 'Los nombres con espacios van entre comillas dobles: "brazo largo".',
      '[': 'Para agrupar usa paréntesis ( ).',
      '{': 'Para agrupar usa paréntesis ( ).',
    };
    const e: NonNullable<LineaLexica['error']> = { columna, mensaje: `Carácter inesperado «${c}».` };
    const sug = pista[c];
    if (sug) e.sugerencia = sug;
    return { toks, comentario, error: e };
  }
  const ultimo = toks[toks.length - 1];
  toks.push({ tipo: 'fin', texto: '', n: '', valor: 0, columna: ultimo ? ultimo.fin : 1, fin: ultimo ? ultimo.fin : 1, idx: toks.length, crudo: '' });
  return { toks, comentario };
}
