// Lo que comparten las pruebas de BL-T16-RASGOS: piezas con caras en varios ángulos, formas de cada tipo y azar repetible.
import { cargarCatalogo } from '../../../src/catalogo';
import { aMalla } from '../../../src/catalogo/malla';
import { cortarPorPlano } from '../../../src/catalogo/malla/operaciones/plano';
import { carasPlanas, type CaraDePieza } from '../../../src/catalogo/malla/rasgos';
import type { Vec3 } from '../../../src/contratos/comunes';
import type { MallaPieza } from '../../../src/contratos/malla';
import type { FormaRasgo, Rasgo } from '../../../src/contratos/rasgos';
import type { PiezaColocada } from '../../../src/contratos/vehiculo';

export const CATALOGO = cargarCatalogo();
export const pieza = (tipo: string, extra: Partial<PiezaColocada> = {}): PiezaColocada => ({ uid: 'a', tipo, posicion: [0, 0.25, 0], rotacion: [0, 0, 0], enGrilla: true, ...extra });

export function mallaDe(tipo: string, extra: Partial<PiezaColocada> = {}): MallaPieza {
  const r = aMalla(pieza(tipo, extra), CATALOGO.obtener(tipo));
  if (!r.ok) throw new Error(r.motivo);
  return r.malla;
}
export const BLOQUE = mallaDe('bloque');

const g = (x: number) => (x * Math.PI) / 180;
/** La normal inclinada `grados` desde arriba, hacia el rumbo `rumbo` (0 = adelante). */
export const inclinada = (grados: number, rumbo = 0): Vec3 => [Math.sin(g(grados)) * Math.sin(g(rumbo)), Math.cos(g(grados)), Math.sin(g(grados)) * Math.cos(g(rumbo))];

/** Un bloque de 500 mm con la tapa cortada en ángulo, y esa cara. */
export function cunaDe(grados: number, rumbo = 0): { malla: MallaPieza; cara: CaraDePieza } {
  if (grados === 0) return { malla: BLOQUE, cara: caraHacia(BLOQUE, [0, 1, 0]) };
  const n = inclinada(grados, rumbo);
  const r = cortarPorPlano(BLOQUE, { puntoMm: [0, 60, 0], normal: n });
  if (!r.ok) throw new Error(r.motivo);
  return { malla: r.malla, cara: caraHacia(r.malla, n) };
}
/** La cara plana que mira más hacia `n` (la más grande si empatan). */
export function caraHacia(m: MallaPieza, n: Vec3): CaraDePieza {
  const mira = (c: CaraDePieza) => c.plano.normal[0] * n[0] + c.plano.normal[1] * n[1] + c.plano.normal[2] * n[2];
  return carasPlanas(m).reduce((a, b) => (mira(b) > mira(a) + 1e-3 ? b : a));
}

export function azar(semilla: number): () => number {
  let s = semilla >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Un garabato cerrado que no se cruza: radios al azar alrededor de un centro. */
export const garabato = (al: () => number, radioMm: number, puntos: number): FormaRasgo => ({
  tipo: 'contorno',
  puntosMm: Array.from({ length: puntos }, (_, i) => {
    const a = (2 * Math.PI * i) / puntos;
    const r = radioMm * (0.6 + 0.4 * al());
    return [r * Math.cos(a), r * Math.sin(a)];
  }),
});

/** Una de cada forma, de unos `t` mm. */
export const formasDe = (t: number, al: () => number): FormaRasgo[] => [
  { tipo: 'circulo', radioMm: t / 2 },
  { tipo: 'rectangulo', anchoMm: t, altoMm: t * 0.6 },
  { tipo: 'esquinaRedonda', anchoMm: t, altoMm: t * 0.7, radioMm: t * 0.2 },
  { tipo: 'ranura', largoMm: t, anchoMm: t * 0.3 },
  garabato(al, t / 2, 12 + Math.floor(al() * 52)),
  { tipo: 'trazo', puntosMm: Array.from({ length: 20 }, (_, i) => [((i - 9.5) * t) / 20, Math.sin(i * 0.8) * t * 0.25]), anchoMm: Math.max(4, t * 0.08) },
  { tipo: 'sello', sello: 'rejilla', anchoMm: t, altoMm: t * 0.7, barras: 5 },
  { tipo: 'sello', sello: 'tornillo', altoMm: t },
  { tipo: 'sello', sello: 'letra', letra: 'ABCDEFGHIJKLMNÑOPQRSTUVWXYZ0123456789'[Math.floor(al() * 37)]!, altoMm: t },
];

export const rasgo = (cara: CaraDePieza, id: string, forma: FormaRasgo, hondoMm: number, centroMm: [number, number] = [0, 0], extra: Partial<Rasgo> = {}): Rasgo => ({ id, plano: cara.plano, centroMm, giroGrados: 0, forma, hondoMm, ...extra });
