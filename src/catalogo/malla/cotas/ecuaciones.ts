// Nodo `cotas-dibujo` (D-200, F23 · BL-T23-COTAS-LOGICA): qué dice cada cota, como ecuaciones que valen 0 (en mm) cuando se cumple. Una recta y un círculo se tocan
// por los dos lados, y una distancia se mide para los dos: el lado sale de dónde están las formas al empezar (`ladosDe`) y no cambia mientras se resuelve. Puro.
import type { PuntoCara } from '../../../contratos/rasgos';
import { MEDIDA_MIN_RASGO_MM, TIPOS_COTA, TIPOS_COTA_CON_VALOR, hayParte, mismoDibujo } from '../../../contratos/rasgos';
import type { Fila } from '../../../relaciones/nucleo/minimos';
import { partesDeCota, type Dibujo, type Sistema } from './sistema';
import type { Cota, DibujoConCotas, ParteDibujo, TipoCota } from './tipos';

/** De qué lado se cumple cada cota: un signo, y si dos círculos se tocan uno dentro del otro. */
export interface Lado {
  signo: 1 | -1;
  dentro?: boolean;
  /** Dos puntos en el mismo sitio no dicen hacia dónde separarse: se toma el eje u. */
  juntos?: boolean;
}

const igualParte = (a: ParteDibujo, b: ParteDibujo) =>
  a.rasgo === b.rasgo && a.parte === b.parte && (a.indice ?? 0) === (b.indice ?? 0) && a.enMm?.[0] === b.enMm?.[0] && a.enMm?.[1] === b.enMm?.[1];
export const llevaValor = (t: TipoCota) => (TIPOS_COTA_CON_VALOR as readonly TipoCota[]).includes(t);
/** Todas las cotas de unos dibujos, en su orden: el de los dibujos y, en cada uno, el suyo. */
export const cotasDe = (rasgos: readonly DibujoConCotas[]): Cota[] => rasgos.flatMap((r) => r.cotas ?? []);

const CENTRO_DE_CARA: ParteDibujo = { parte: 'centro' };
const esPunto = (p: ParteDibujo) => p.parte !== 'lado';

/** Por qué una cota no se puede poner en este dibujo, o null. Mira lo que nombra y su valor; si se puede cumplir lo dice `ponerCota`. Pura. */
export function problemaDeCota(c: Cota, d: Dibujo): string | null {
  if (!(TIPOS_COTA as readonly string[]).includes(c.tipo)) return 'es de un tipo que el juego no tiene';
  const partes = partesDeCota(c);
  const suyo = d.rasgos.find((r) => r.id === c.a.rasgo);
  if (!suyo) return 'no nombra primero un dibujo que esté';
  for (const p of partes) {
    if (p.rasgo === undefined) {
      if (!d.cara || !mismoDibujo(suyo, d.cara) || (d.cara.contornoMm[0]?.length ?? 0) < 3) return 'nombra la cara, y no se sabe cuál es';
      if (p.parte === 'borde' || (p.parte !== 'centro' && !p.enMm?.every(Number.isFinite))) return 'nombra una parte que la cara no tiene';
      continue;
    }
    const r = d.rasgos.find((x) => x.id === p.rasgo);
    if (!r) return 'nombra un dibujo que ya no está';
    if (!mismoDibujo(suyo, r)) return 'une dibujos de caras distintas';
    if (!hayParte(r.forma, p.parte, p.indice ?? 0)) return 'nombra una parte que ese dibujo no tiene';
  }
  if (partes.some((p, i) => partes.some((q, k) => k < i && igualParte(p, q)))) return 'nombra dos veces lo mismo';
  if (llevaValor(c.tipo)) {
    if (typeof c.valor !== 'number' || !Number.isFinite(c.valor)) return 'necesita un número';
    if ((c.tipo === 'largo' || c.tipo === 'radio') && c.valor < MEDIDA_MIN_RASGO_MM) return `necesita ${MEDIDA_MIN_RASGO_MM} mm o más`;
    if (c.tipo === 'distancia' && c.valor <= 0) return 'necesita una distancia mayor que 0 mm';
    if (c.tipo === 'angulo' && (c.valor < 0 || c.valor > (mismaForma(c) ? 180 : 90))) return `necesita un ángulo de 0° a ${mismaForma(c) ? 180 : 90}°`;
  }
  const { a, b } = c;
  const NO = 'no se puede entre esas partes';
  if (c.c && c.tipo !== 'centrado' && c.tipo !== 'espejo') return NO;
  switch (c.tipo) {
    case 'largo':
      return a.parte === 'lado' && !b ? null : NO;
    case 'radio':
      return a.parte === 'borde' && !b ? null : NO;
    case 'angulo':
      return a.parte === 'lado' && b?.parte === 'lado' ? null : NO;
    case 'distancia':
      return b ? null : NO;
    case 'centrado':
      if (!b || !esPunto(a)) return NO;
      return !c.c || esPunto(b) === esPunto(c.c) ? null : NO;
    case 'igual':
      return b && a.parte === b.parte && (a.parte === 'lado' || a.parte === 'borde') ? null : NO;
    case 'alineado':
      return b ? null : NO;
    case 'espejo':
      if (!b || !esPunto(a) || !esPunto(b)) return NO;
      if (!c.c && !(d.cara && mismoDibujo(suyo, d.cara))) return 'nombra la cara, y no se sabe cuál es';
      return c.eje ? null : 'necesita decir en qué eje';
    case 'tangente':
      return b && (a.parte === 'borde' || b.parte === 'borde') && [a, b].every((p) => p.parte === 'borde' || p.parte === 'lado') ? null : NO;
  }
}

const resta = (a: PuntoCara, b: PuntoCara): PuntoCara => [a[0] - b[0], a[1] - b[1]];
const por = (a: PuntoCara, b: PuntoCara) => a[0] * b[0] + a[1] * b[1];
const largoDe = (a: PuntoCara) => Math.hypot(a[0], a[1]);
const medio = (a: PuntoCara, b: PuntoCara): PuntoCara => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
/** La normal unitaria de una recta, a su izquierda. */
const normalDe = ([p, q]: readonly [PuntoCara, PuntoCara]): PuntoCara => {
  const d = resta(q, p);
  const l = largoDe(d) || 1;
  return [-d[1] / l, d[0] / l];
};
const aRecta = (p: PuntoCara, r: readonly [PuntoCara, PuntoCara]) => por(resta(p, r[0]), normalDe(r));
const rumbo = ([p, q]: readonly [PuntoCara, PuntoCara]) => Math.atan2(q[1] - p[1], q[0] - p[0]);
/** Un ángulo entre −π/2 y π/2: una recta no tiene punta. */
const sinPunta = (g: number) => g - Math.PI * Math.round(g / Math.PI);
const signo = (x: number): 1 | -1 => (x < 0 ? -1 : 1);
const mismaForma = (c: Cota) => c.b !== undefined && c.a.rasgo !== undefined && c.a.rasgo === c.b.rasgo;

function entreLados(s: Sistema, c: Cota, x: readonly number[]): number {
  const g = rumbo(s.lado(c.a, x)) - rumbo(s.lado(c.b!, x));
  // Dentro de una forma cuenta la abertura de la esquina, de 0° a 180°; entre dos, el ángulo chico entre las rectas.
  if (mismaForma(c)) return Math.PI - Math.abs(g - 2 * Math.PI * Math.round(g / (2 * Math.PI)));
  return Math.abs(sinPunta(g));
}

/** ¿Pide que dos rectas tengan cierto rumbo? Solo estas pueden girar una forma: con las demás, un rectángulo derecho sigue derecho. */
export const orienta = (c: Cota) => c.tipo === 'angulo' || ((c.tipo === 'distancia' || c.tipo === 'alineado') && !esPunto(c.a) && !esPunto(c.b!));

/** Lo que mide hoy una cota con número (mm o grados), o null si es una relación. Pura. */
export function medir(s: Sistema, c: Cota, x: readonly number[]): number | null {
  if (c.tipo === 'largo') return s.largo(c.a, x);
  if (c.tipo === 'radio') return s.radio(c.a, x);
  if (c.tipo === 'angulo') return (entreLados(s, c, x) * 180) / Math.PI;
  if (c.tipo !== 'distancia' || !c.b) return null;
  return Math.abs(separacion(s, c, x));
}

function separacion(s: Sistema, c: Cota, x: readonly number[], alPoner = false): number {
  const ladoB = () => (alPoner ? s.ladoAlPoner(c.b!, x) : s.lado(c.b!, x));
  const [a, b] = [c.a, c.b!];
  if (esPunto(a) && esPunto(b)) {
    const d = resta(s.lugar(b, x), s.lugar(a, x));
    return c.eje ? por(d, s.eje(a, c.eje)) : largoDe(d);
  }
  if (esPunto(a)) return aRecta(s.lugar(a, x), ladoB());
  const r = s.lado(a, x);
  return esPunto(b) ? aRecta(s.lugar(b, x), r) : aRecta(medio(...r), ladoB());
}

/** De qué lado está cada cota en un estado. Pura. */
export function ladosDe(s: Sistema, cotas: readonly Cota[], x: readonly number[]): Lado[] {
  return cotas.map((c): Lado => {
    if (c.tipo === 'distancia') {
      const v = separacion(s, c, x, true);
      return { signo: signo(v), juntos: !c.eje && esPunto(c.a) && esPunto(c.b!) && Math.abs(v) < 1e-6 };
    }
    if (c.tipo === 'angulo') {
      const g = rumbo(s.lado(c.a, x)) - rumbo(s.lado(c.b!, x));
      return { signo: signo(mismaForma(c) ? g - 2 * Math.PI * Math.round(g / (2 * Math.PI)) : sinPunta(g)) };
    }
    if (c.tipo === 'tangente') {
      const [arco, otro] = c.a.parte === 'borde' ? [c.a, c.b!] : [c.b!, c.a];
      const p = s.lugar(arco, x);
      if (otro.parte === 'lado') return { signo: signo(aRecta(p, s.ladoAlPoner(otro, x))) };
      const d = largoDe(resta(s.lugar(otro, x), p));
      const [r1, r2] = [s.radio(arco, x), s.radio(otro, x)];
      return { signo: signo(r1 - r2), dentro: Math.abs(d - Math.abs(r1 - r2)) < Math.abs(d - r1 - r2), juntos: d < 1e-6 };
    }
    return { signo: 1 };
  });
}

/** Cuánto le falta a una cota para cumplirse: una o dos cifras en mm. */
export function faltas(s: Sistema, c: Cota, l: Lado, x: readonly number[]): number[] {
  const { a } = c;
  const b = c.b!;
  switch (c.tipo) {
    case 'largo':
      return [s.largo(a, x) - c.valor!];
    case 'radio':
      return [s.radio(a, x) - c.valor!];
    case 'igual':
      return [a.parte === 'lado' ? s.largo(a, x) - s.largo(b, x) : s.radio(a, x) - s.radio(b, x)];
    case 'distancia': {
      if (l.juntos) return [resta(s.lugar(b, x), s.lugar(a, x))[0] - c.valor!];
      const d = l.signo * separacion(s, c, x) - c.valor!;
      if (esPunto(a) || esPunto(b)) return [d];
      return [d, Math.sin(rumbo(s.lado(a, x)) - rumbo(s.lado(b, x))) * brazoDe(s, a)];
    }
    case 'angulo': {
      const g = rumbo(s.lado(a, x)) - rumbo(s.lado(b, x));
      const v = (c.valor! * Math.PI) / 180;
      const e = g - l.signo * (mismaForma(c) ? Math.PI - v : v);
      const vuelta = mismaForma(c) ? 2 * Math.PI : Math.PI;
      return [(e - vuelta * Math.round(e / vuelta)) * brazoDe(s, a)];
    }
    case 'centrado': {
      const p = s.lugar(a, x);
      if (!c.c) return resta(p, esPunto(b) ? s.lugar(b, x) : medio(...s.lado(b, x)));
      if (esPunto(b)) return resta(p, medio(s.lugar(b, x), s.lugar(c.c, x)));
      const [r, t] = [s.lado(b, x), s.lado(c.c, x)];
      return [por(resta(p, medio(medio(...r), medio(...t))), normalDe(r))];
    }
    case 'alineado': {
      if (esPunto(a) && esPunto(b)) return [por(resta(s.lugar(b, x), s.lugar(a, x)), s.eje(a, c.eje === 'v' ? 'u' : 'v'))];
      if (esPunto(a)) return [aRecta(s.lugar(a, x), s.lado(b, x))];
      const r = s.lado(a, x);
      if (esPunto(b)) return [aRecta(s.lugar(b, x), r)];
      const t = s.lado(b, x);
      return [aRecta(r[0], t), aRecta(r[1], t)];
    }
    case 'espejo': {
      const [p, q] = [s.lugar(a, x), s.lugar(b, x)];
      const k = c.c ?? CENTRO_DE_CARA;
      const m = esPunto(k) ? s.lugar(k, x) : medio(...s.lado(k, x));
      return [por(resta(medio(p, q), m), s.eje(a, c.eje!)), por(resta(q, p), s.eje(a, c.eje === 'u' ? 'v' : 'u'))];
    }
    case 'tangente': {
      const [arco, otro] = a.parte === 'borde' ? [a, b] : [b, a];
      const p = s.lugar(arco, x);
      const r = s.radio(arco, x);
      if (otro.parte === 'lado') return [l.signo * aRecta(p, s.lado(otro, x)) - r];
      const d = resta(s.lugar(otro, x), p);
      const lejos = l.juntos ? d[0] : largoDe(d);
      return [lejos - (l.dentro ? l.signo * (r - s.radio(otro, x)) : r + s.radio(otro, x))];
    }
  }
}

/** El largo que vuelve mm un ángulo de ese lado: la mitad de lo que mide, sin que cambie la cuenta mientras se resuelve. */
function brazoDe(s: Sistema, p: ParteDibujo): number {
  return Math.max(10, s.largo(p, s.inicio) / 2);
}

/** Paso de la derivada (mm): las ecuaciones son casi cuadráticas, y centrada sale exacta hasta donde importa. */
const PASO_DERIVADA = 1e-3;

/** Dónde empieza, en una lista en orden, lo que vale `k` o más. */
function primeraDesde(lista: readonly number[], k: number): number {
  let [a, b] = [0, lista.length];
  while (a < b) {
    const m = (a + b) >> 1;
    if (lista[m]! < k) a = m + 1;
    else b = m;
  }
  return a;
}

/** Las filas de una función de las incógnitas que solo depende de unas formas. `libres`: qué incógnitas se mueven, de menor a mayor. */
export function filasDe(s: Sistema, x: number[], libres: readonly number[], formas: ReadonlySet<string>, f: (x: readonly number[]) => number[], peso = 1): Fila[] {
  const filas = f(x).map((r): Fila => ({ r: r * peso, j: new Array<number>(libres.length).fill(0) }));
  for (const id of formas) {
    const { desde, hasta } = s.porId.get(id)!;
    // `libres` va en orden: las de una forma están seguidas.
    for (let i = primeraDesde(libres, desde); i < libres.length && libres[i]! < hasta; i++) {
      const k = libres[i]!;
      const antes = x[k]!;
      x[k] = antes + PASO_DERIVADA;
      const mas = f(x);
      x[k] = antes - PASO_DERIVADA;
      const menos = f(x);
      x[k] = antes;
      for (let m = 0; m < filas.length; m++) filas[m]!.j[i] = ((mas[m]! - menos[m]!) / (2 * PASO_DERIVADA)) * peso;
    }
  }
  return filas;
}

export const formasDeCota = (c: Cota): Set<string> => new Set(partesDeCota(c).flatMap((p) => (p.rasgo === undefined ? [] : [p.rasgo])));
