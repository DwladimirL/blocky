// Nodo `cotas-dibujo` (D-187, F23 · BL-T23-COTAS-LOGICA): qué medidas y relaciones caben entre lo tocado, para ofrecerlas como botones sin escribir un número. Las
// que ya casi se cumplen van primero (*sketch inference*). Puro.
import { repiteA } from './analizar';
import { faltas, ladosDe, llevaValor, problemaDeCota } from './ecuaciones';
import { porGrupos, vigentes } from './grupos';
import { medidaDe } from './resolver';
import { Sistema, type Dibujo } from './sistema';
import type { Cota, ParteDibujo, TipoCota } from './tipos';

/** Una relación «ya casi se cumple» si le falta esta parte del tamaño de la forma más chica de las dos, o menos. */
export const CASI = 0.02;

export interface Propuesta {
  tipo: TipoCota;
  /** Lo que se pone al aceptarla: una, o dos si iguala dos rectángulos enteros. Solo les falta el id. Las que llevan número traen lo que ya mide, así que no mueven nada. */
  cotas: Omit<Cota, 'id'>[];
  /** Lo que le falta para cumplirse, en mm (0 en las que llevan número). */
  faltaMm: number;
  casi: boolean;
}

type SinId = Omit<Cota, 'id'>;

/** Las que tienen sentido entre esas partes, de la más útil a la menos. Las que no se puedan poner se quitan después. */
function candidatas(d: Dibujo, a: ParteDibujo, b?: ParteDibujo): SinId[][] {
  const forma = (p: ParteDibujo) => d.rasgos.find((r) => r.id === p.rasgo)?.forma.tipo;
  const redonda = (p: ParteDibujo) => p.parte === 'borde' || (p.parte === 'centro' && forma(p) === 'circulo');
  const borde = (p: ParteDibujo): ParteDibujo => (p.parte === 'borde' ? p : { rasgo: p.rasgo, parte: 'borde' });
  if (!b) {
    if (a.parte === 'lado') return [[{ tipo: 'largo', a }]];
    const centrado: SinId[][] = a.parte === 'esquina' ? [] : [[{ tipo: 'centrado', a: { rasgo: a.rasgo, parte: 'centro' }, b: { parte: 'centro' } }]];
    return redonda(a) ? [[{ tipo: 'radio', a: borde(a) }], ...centrado] : centrado;
  }
  const lados = [a, b].filter((p) => p.parte === 'lado').length;
  if (lados === 2) return [[{ tipo: 'igual', a, b }], [{ tipo: 'distancia', a, b }], [{ tipo: 'alineado', a, b }], [{ tipo: 'angulo', a, b }]];
  if (lados === 1) {
    const [punto, lado] = a.parte === 'lado' ? [b, a] : [a, b];
    // La cota se guarda en el dibujo que nombra primero, y la cara no guarda nada.
    const [x, y] = punto.rasgo === undefined ? [lado, punto] : [punto, lado];
    return [
      [{ tipo: 'distancia', a: x, b: y }],
      ...(punto.rasgo !== undefined ? [[{ tipo: 'centrado' as const, a: punto, b: lado }]] : []),
      ...(redonda(punto) ? [[{ tipo: 'tangente' as const, a: borde(punto), b: lado }]] : []),
      [{ tipo: 'alineado', a: x, b: y }],
    ];
  }
  const iguales: SinId[] = [];
  if (redonda(a) && redonda(b)) iguales.push({ tipo: 'igual', a: borde(a), b: borde(b) });
  else if (a.parte === 'centro' && b.parte === 'centro' && conCaja(forma(a)) && conCaja(forma(b)))
    for (const indice of [0, 1]) iguales.push({ tipo: 'igual', a: { rasgo: a.rasgo, parte: 'lado', indice }, b: { rasgo: b.rasgo, parte: 'lado', indice } });
  const dosFormas = a.rasgo !== undefined && b.rasgo !== undefined && a.rasgo !== b.rasgo;
  return [
    [{ tipo: 'distancia', a, b }],
    ...(iguales.length ? [iguales] : []),
    [{ tipo: 'alineado', a, b, eje: 'u' }],
    [{ tipo: 'alineado', a, b, eje: 'v' }],
    ...(dosFormas ? [[{ tipo: 'espejo' as const, a, b, eje: 'u' as const }], [{ tipo: 'espejo' as const, a, b, eje: 'v' as const }]] : []),
    [{ tipo: 'centrado', a, b }],
    ...(dosFormas && redonda(a) && redonda(b) ? [[{ tipo: 'tangente' as const, a: borde(a), b: borde(b) }]] : []),
  ];
}

const conCaja = (t: string | undefined) => t === 'rectangulo' || t === 'esquinaRedonda' || t === 'ranura';

/**
 * Qué se puede poner en una parte tocada, o entre dos (el centro de una forma vale por la forma entera). Primero las relaciones que ya casi se cumplen, y después las
 * demás, de la más útil a la menos. No salen las que ya dicen otras cotas, ni una distancia entre lados que no son paralelos. Pura.
 */
export function proponer(d: Dibujo, primera: ParteDibujo, segunda?: ParteDibujo): Propuesta[] {
  // La cota se guarda en un dibujo: si se tocó primero la cara, va de segunda.
  const [a, b] = primera.rasgo === undefined && segunda ? [segunda, primera] : [primera, segunda];
  if (a.rasgo === undefined) return [];
  const puestas = vigentes(d);
  const out: (Propuesta & { orden: number })[] = [];
  candidatas(d, a, b).forEach((grupo, orden) => {
    const cotas = grupo.map((c): Cota => {
      const valor = medidaDe(d, c);
      return { ...c, id: '?', ...(valor === null ? {} : { valor }) };
    });
    if (cotas.some((c) => problemaDeCota(c, d))) return;
    const s = new Sistema(d.rasgos.filter((r) => cotas.some((c) => c.a.rasgo === r.id || c.b?.rasgo === r.id)), d.cara, cotas);
    const lados = ladosDe(s, cotas, s.inicio);
    const falta = cotas.map((c, i) => faltas(s, c, lados[i]!, s.inicio));
    // Una distancia entre lados que no son paralelos los giraría.
    if (llevaValor(cotas[0]!.tipo) && falta.some((f) => f.some((y) => Math.abs(y) > 0.01))) return;
    const nuevas = cotas.filter((c) => {
      const p = porGrupos(d, [...puestas, c]).find((q) => q.cotas.includes(c))!;
      return !repiteA(p, p.s.inicio, p.cotas.indexOf(c));
    });
    if (!nuevas.length) return;
    const faltaMm = llevaValor(cotas[0]!.tipo) ? 0 : Math.hypot(...falta.flat());
    const tamano = Math.min(...s.formas.map((f) => s.tamano(f)));
    out.push({ tipo: cotas[0]!.tipo, cotas: nuevas.map(({ id: _, ...c }) => c), faltaMm, casi: !llevaValor(cotas[0]!.tipo) && faltaMm <= tamano * CASI, orden });
  });
  return out.sort((x, y) => Number(y.casi) - Number(x.casi) || x.orden - y.orden).map(({ orden: _, ...p }) => p);
}
