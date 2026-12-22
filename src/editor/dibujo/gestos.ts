// Nodo `dibujo-caras` (D-144, F16 · BL-T16-DIBUJAR): del gesto (puntos en mm sobre la cara) a la forma del dibujo. Un arrastre da un círculo (del centro hacia
// afuera), un rectángulo, un redondeado o una ranura (de esquina a esquina); un toque pone un sello; un trazo a mano da un contorno o una línea. También cambia el
// tamaño de una forma ya hecha. Todo en mm con el imán puesto. Puro.
import type { ContornoPendiente, FormaRasgo, PlanoCara, PuntoCara } from '../../contratos/rasgos';
import { MAX_BARRAS_REJILLA, MEDIDA_MIN_RASGO_MM } from '../../contratos/rasgos';
import { COORDENADA_MAX_MM } from '../../contratos/malla';
import { medidasDeForma } from '../../catalogo/malla/rasgos';

/** Lo que se elige en la hoja: cuatro formas, a mano, la línea y los tres sellos. */
export const FORMAS_HOJA = ['circulo', 'rectangulo', 'esquinaRedonda', 'ranura', 'mano'] as const;
export const DETALLES_HOJA = ['linea', 'rejilla', 'tornillo', 'letra'] as const;
export const HERRAMIENTAS_DIBUJO = [...FORMAS_HOJA, ...DETALLES_HOJA] as const;
export type HerramientaDibujo = (typeof HERRAMIENTAS_DIBUJO)[number];

export const NOMBRE_HERRAMIENTA_DIBUJO: Record<HerramientaDibujo, string> = {
  circulo: 'Círculo',
  rectangulo: 'Rectángulo',
  esquinaRedonda: 'Redondeado',
  ranura: 'Ranura',
  mano: 'A mano',
  linea: 'Línea',
  rejilla: 'Rejilla',
  tornillo: 'Tornillo',
  letra: 'Letra',
};

/** El imán al dibujar: a 25 mm, a 125 mm (las líneas de la cara) o suelto (de a 1 mm). */
export const IMANES_MM = [25, 125, 0] as const;
export type ImanMm = (typeof IMANES_MM)[number];
/** Lo que mueven las flechas y, con Mayús, el paso largo. */
export const PASO_MOVER_MM = 25;
export const PASO_MOVER_LARGO_MM = 125;
/** Lo que giran R y Mayús + R. */
export const PASO_GIRO_GRADOS = 15;
/** Lo que mide la forma que pone Intro, si cabe en la cara. */
export const MEDIDA_TECLADO_MM = 200;

/** Las medidas que se recuerdan para el próximo dibujo. */
export interface AjustesDibujo {
  anchoLineaMm: number;
  alisado: number;
  letra: string;
  barras: number;
}
export const AJUSTES_INICIALES: AjustesDibujo = { anchoLineaMm: 15, alisado: 0.5, letra: 'A', barras: 5 };

const redondo = (x: number) => Math.round(x * 100) / 100 || 0;
/** Al paso del imán; suelto, al mm. Nunca menos que un paso (una medida no puede quedar en 0). Pura. */
export function medidaConIman(mm: number, iman: ImanMm): number {
  const paso = iman || 1;
  return Math.min(COORDENADA_MAX_MM, Math.max(paso, Math.round(mm / paso) * paso));
}
/** Un punto de la cara al imán, contado desde el centro de la cara. Pura. */
export function puntoConIman(p: PuntoCara, iman: ImanMm): PuntoCara {
  const paso = iman || 1;
  return [Math.round(p[0] / paso) * paso || 0, Math.round(p[1] / paso) * paso || 0];
}
/** −180 a 180. Pura. */
export function giroNormal(g: number): number {
  const x = ((((g + 180) % 360) + 360) % 360) - 180;
  return redondo(x === -180 && g > 0 ? 180 : x);
}

/** Un dibujo sin id: lo que sale de un gesto. */
export type Trazado = Pick<ContornoPendiente, 'centroMm' | 'giroGrados' | 'forma'>;

/** Una forma de esas medidas. La ranura necesita más largo que ancho: si salen iguales, el ancho cede 1 mm. Pura. */
function formaDeCaja(h: 'rectangulo' | 'esquinaRedonda' | 'ranura', w: number, al: number): { forma: FormaRasgo; giro: number } {
  if (h === 'rectangulo') return { forma: { tipo: 'rectangulo', anchoMm: w, altoMm: al }, giro: 0 };
  if (h === 'esquinaRedonda') return { forma: { tipo: 'esquinaRedonda', anchoMm: w, altoMm: al, radioMm: Math.max(MEDIDA_MIN_RASGO_MM, Math.round(Math.min(w, al) / 4)) }, giro: 0 };
  const [largo, ancho] = w >= al ? [w, al] : [al, w];
  return { forma: { tipo: 'ranura', largoMm: Math.max(largo, MEDIDA_MIN_RASGO_MM + 1), anchoMm: Math.max(MEDIDA_MIN_RASGO_MM, Math.min(ancho, largo - 1)) }, giro: w >= al ? 0 : 90 };
}

/** El sello de siempre, más chico si la cara no da para tanto. Pura. */
export function selloDe(h: 'rejilla' | 'tornillo' | 'letra', ladoCaraMm: number, a: AjustesDibujo): FormaRasgo {
  const tope = (mm: number) => Math.max(10, Math.min(mm, Math.floor((ladoCaraMm * 0.6) / 5) * 5));
  if (h === 'tornillo') return { tipo: 'sello', sello: 'tornillo', altoMm: tope(40) };
  if (h === 'letra') return { tipo: 'sello', sello: 'letra', letra: a.letra, altoMm: tope(150) };
  const ancho = tope(200);
  return { tipo: 'sello', sello: 'rejilla', anchoMm: ancho, altoMm: Math.max(10, Math.round((ancho * 0.6) / 5) * 5), barras: a.barras };
}

/**
 * El dibujo de un arrastre de `a` a `b` (mm sobre la cara). El círculo sale del centro hacia afuera; rectángulo, redondeado y ranura, de esquina a esquina;
 * un sello va donde está el dedo. null con A mano y Línea (van por su trazo) o si aún no hay medida. Pura.
 */
export function dibujoDeArrastre(h: HerramientaDibujo, a: PuntoCara, b: PuntoCara, o: { imanMm: ImanMm; ladoCaraMm: number; ajustes: AjustesDibujo }): Trazado | null {
  if (h === 'mano' || h === 'linea') return null;
  if (h === 'rejilla' || h === 'tornillo' || h === 'letra') return { centroMm: puntoConIman(b, o.imanMm), giroGrados: 0, forma: selloDe(h, o.ladoCaraMm, o.ajustes) };
  const p = puntoConIman(a, o.imanMm);
  if (h === 'circulo') {
    const d = Math.hypot(b[0] - p[0], b[1] - p[1]) * 2;
    return d < 1 ? null : { centroMm: p, giroGrados: 0, forma: { tipo: 'circulo', radioMm: medidaConIman(d, o.imanMm) / 2 } };
  }
  const q = puntoConIman(b, o.imanMm);
  const [w, al] = [Math.abs(q[0] - p[0]), Math.abs(q[1] - p[1])];
  if (w < MEDIDA_MIN_RASGO_MM || al < MEDIDA_MIN_RASGO_MM) return null;
  const { forma, giro } = formaDeCaja(h, w, al);
  return { centroMm: [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], giroGrados: giro, forma };
}

/** Lo que pone Intro en el centro de la cara: 200 mm, o lo que quepa (el 60 % del lado chico). A mano y Línea no se ponen con Intro: null. Pura. */
export function dibujoDeTeclado(h: HerramientaDibujo, ladoCaraMm: number, a: AjustesDibujo): Trazado | null {
  const m = ladoCaraMm >= MEDIDA_TECLADO_MM * 1.2 ? MEDIDA_TECLADO_MM : Math.max(2, Math.floor((ladoCaraMm * 0.6) / 5) * 5 || Math.floor(ladoCaraMm * 0.6));
  const centro: PuntoCara = [0, 0];
  if (h === 'mano' || h === 'linea') return null;
  if (h === 'circulo') return { centroMm: centro, giroGrados: 0, forma: { tipo: 'circulo', radioMm: m / 2 } };
  if (h === 'rejilla' || h === 'tornillo' || h === 'letra') return { centroMm: centro, giroGrados: 0, forma: selloDe(h, ladoCaraMm, a) };
  const alto = h === 'rectangulo' ? m : h === 'esquinaRedonda' ? Math.max(1, Math.round(m * 0.6)) : Math.max(1, Math.round(m * 0.25));
  return { centroMm: centro, giroGrados: 0, forma: formaDeCaja(h, m, alto).forma };
}

const escalar = (p: readonly PuntoCara[], ku: number, kv: number): PuntoCara[] => p.map(([u, v]): PuntoCara => [redondo(u * ku), redondo(v * kv)]);
const acotar = (mm: number) => Math.min(COORDENADA_MAX_MM, Math.max(MEDIDA_MIN_RASGO_MM, redondo(mm)));

/**
 * La forma con otro ancho u otro alto (mm, en los ejes del dibujo). Lo que tiene un solo tamaño (círculo, tornillo y letra) cambia entero; un trazo a mano se
 * estira en ese eje; la línea conserva su grueso; la esquina y la ranura ceden para seguir siendo válidas. Pura.
 */
export function conTamano(f: FormaRasgo, eje: 'ancho' | 'alto', mm: number): FormaRasgo {
  const m = acotar(mm);
  switch (f.tipo) {
    case 'circulo':
      return { ...f, radioMm: Math.max(MEDIDA_MIN_RASGO_MM, m / 2) };
    case 'rectangulo':
      return eje === 'ancho' ? { ...f, anchoMm: m } : { ...f, altoMm: m };
    case 'esquinaRedonda': {
      const g = eje === 'ancho' ? { ...f, anchoMm: Math.max(2, m) } : { ...f, altoMm: Math.max(2, m) };
      return { ...g, radioMm: Math.min(g.radioMm, Math.min(g.anchoMm, g.altoMm) / 2) };
    }
    case 'ranura':
      return eje === 'ancho' ? { ...f, largoMm: Math.max(f.anchoMm + 1, m) } : { ...f, anchoMm: Math.min(f.largoMm - 1, m) };
    case 'sello':
      if (f.sello !== 'rejilla') return { ...f, altoMm: f.sello === 'letra' && eje === 'ancho' ? acotar((m * f.altoMm) / Math.max(1, medidasDeForma(f).anchoMm)) : m };
      return eje === 'ancho' ? { ...f, anchoMm: m } : { ...f, altoMm: m };
    default: {
      const s = medidasDeForma(f);
      // La medida de una línea incluye su grueso, que no se estira.
      const grueso = f.tipo === 'trazo' ? f.anchoMm : 0;
      const de = (eje === 'ancho' ? s.anchoMm : s.altoMm) - grueso;
      const k = de > 0.5 ? Math.max(0.02, (m - grueso) / de) : 1;
      return { ...f, puntosMm: escalar(f.puntosMm, eje === 'ancho' ? k : 1, eje === 'alto' ? k : 1) };
    }
  }
}

/** Los ejes del dibujo (hacia dónde crecen su ancho y su alto) en el plano de la cara, según su giro. Pura. */
export function ejesDelDibujo(giroGrados: number): { u: PuntoCara; v: PuntoCara } {
  const g = (giroGrados * Math.PI) / 180;
  return { u: [Math.cos(g), Math.sin(g)], v: [-Math.sin(g), Math.cos(g)] };
}

/** Lo ancho y lo alto de una cara (la caja de su contorno de afuera), en mm. Pura. */
export function medidasDeCara(contorno: readonly PuntoCara[]): { anchoMm: number; altoMm: number } {
  let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const [x, y] of contorno) (x0 = Math.min(x0, x)), (x1 = Math.max(x1, x)), (y0 = Math.min(y0, y)), (y1 = Math.max(y1, y));
  return Number.isFinite(x0) ? { anchoMm: x1 - x0, altoMm: y1 - y0 } : { anchoMm: 0, altoMm: 0 };
}

/** ¿Es el mismo plano? (para saber si un dibujo está en la cara que se mira). Pura. */
export function mismoPlano(a: PlanoCara, b: PlanoCara): boolean {
  const n = a.normal[0] * b.normal[0] + a.normal[1] * b.normal[1] + a.normal[2] * b.normal[2];
  const d = [0, 1, 2].reduce((s, i) => s + a.normal[i]! * (b.origenMm[i]! - a.origenMm[i]!), 0);
  return n > 0.998 && Math.abs(d) < 1;
}

export const MAX_BARRAS = MAX_BARRAS_REJILLA;
