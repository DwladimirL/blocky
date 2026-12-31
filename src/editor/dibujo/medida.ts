// Nodo `dibujo-caras` (F16, F23): cómo se dicen las medidas de un dibujo. Puro.
import type { FormaRasgo, Rasgo } from '../../contratos/rasgos';
import { conMedida } from '../../historial/nombres';

const num = (mm: number) => Math.round(mm);
/** «Hondo 50 mm», «Alto 60 mm» o «De lado a lado». Pura. */
export function textoHondo(r: Pick<Rasgo, 'hondoMm' | 'atravesar'>): string {
  return r.atravesar ? 'De lado a lado' : conMedida(r.hondoMm < 0 ? 'Alto' : 'Hondo', num(Math.abs(r.hondoMm)), 'mm');
}

/** La medida que nombra a una forma: «Ø 200 mm», «200 × 120 mm». Pura. */
export function textoMedida(f: FormaRasgo, m: { anchoMm: number; altoMm: number }): string {
  if (f.tipo === 'circulo' || (f.tipo === 'sello' && f.sello === 'tornillo')) return `Ø ${num(m.anchoMm)} mm`;
  if (f.tipo === 'sello' && f.sello === 'letra') return `Alto ${num(f.altoMm)} mm`;
  return `${num(m.anchoMm)} × ${num(m.altoMm)} mm`;
}
