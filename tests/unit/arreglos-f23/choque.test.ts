// BL-T23-ARREGLOS · H1 y H3: una pieza hueca a la que después se le dibuja encima sigue hueca al chocar, y lo que no entra en el tope se nombra. Sin ese cálculo el choque pasaba al reparto de
// siempre (VHACD): lento, y casi siempre maciza.
import { describe, expect, it } from 'vitest';
import { choqueDePasos, conChoqueDePasos, huecoSinDetalle } from '../../../src/catalogo/malla/pasos';
import { cascoDe } from '../../../src/catalogo/malla/operaciones/juntar-convexos';
import { cross, dot, sub } from '../../../src/catalogo/malla/rasgos/cara';
import type { Vec3 } from '../../../src/contratos/comunes';
import type { VerticeMm } from '../../../src/contratos/malla';
import { choqueDeMalla } from '../../../src/contratos/malla';
import type { PasoPieza } from '../../../src/contratos/pasos';
import { BLOQUE, CINCO, caraHacia, rasgo, refCaras, rehecha } from '../pasos/comun';

const FRENTE = caraHacia(BLOQUE, [0, 0, 1]);
const VACIAR: PasoPieza = { id: 'p1', tipo: 'vaciar', abiertas: refCaras([], [0, 1, 0], 250), espesorMm: 40 };
const enFrente = (id: string, radioMm: number, centro: [number, number], hondoMm: number, extra: { atravesar?: true } = {}): PasoPieza => ({ id, tipo: 'dibujo', rasgo: rasgo(FRENTE, id, { tipo: 'circulo', radioMm }, hondoMm, centro, extra) });

/** ¿Hay choque en ese punto? */
const choca = (cs: readonly VerticeMm[][], q: Vec3) =>
  cs.some((c) =>
    cascoDe(c)!.caras.every((f) => {
      const n = cross(sub(f[1]!, f[0]!), sub(f[2]!, f[0]!));
      return dot(n, sub(q, f[0]!)) <= 1e-6 * Math.hypot(...n);
    }),
  );
const hueco = (cs: readonly VerticeMm[][]) => [[0, 0, 0], [150, 200, 150], [-190, -190, 190], [0, 249, 0]].every((q) => !choca(cs, q as Vec3));

describe('H1 · la caja con ventana recibe cosas dentro', () => {
  it('con una ventana de lado a lado: el hueco sigue, la ventana queda abierta y las paredes chocan', () => {
    const lista = [VACIAR, enFrente('r1', 60, [0, 0], 20, { atravesar: true })];
    const c = choqueDePasos(BLOQUE, lista)!;
    expect(c.convexos.length).toBeLessThanOrEqual(12);
    expect(c.sinContar).toEqual([]);
    expect(hueco(c.convexos)).toBe(true);
    expect(choca(c.convexos, [0, 0, 230])).toBe(false);
    expect(choca(c.convexos, [40, 0, 230])).toBe(false);
    for (const q of [[150, 0, 230], [0, -100, 230], [0, 150, 230], [230, 0, 0], [0, -230, 0]]) expect(choca(c.convexos, q as Vec3)).toBe(true);
    const m = conChoqueDePasos(rehecha(lista).malla, c);
    expect(choqueDeMalla(m)).toBe('exacto');
    expect(huecoSinDetalle(m)).toBe(false);
    // La pared de atrás solo se abre si el dibujo llegó a ella.
    const atras = rehecha(lista).malla.vertices.some((v) => v.p[2] === -250 && Math.abs(v.p[0]) < 100);
    expect(choca(c.convexos, [0, 0, -230])).toBe(!atras);
  });

  it('con un relieve: el hueco sigue y el relieve choca', () => {
    const c = choqueDePasos(BLOQUE, [VACIAR, enFrente('r1', 60, [0, 0], -50)])!;
    expect(c.sinContar).toEqual([]);
    expect(hueco(c.convexos)).toBe(true);
    expect(choca(c.convexos, [0, 0, 290])).toBe(true);
    expect(choca(c.convexos, [100, 0, 290])).toBe(false);
  });

  it('con cuatro tornillos en el borde no caben todos: el hueco sigue, y se dice cuál no cuenta', () => {
    const lista = [VACIAR, enFrente('r1', 15, [-200, 200], 20), { id: 'p3', tipo: 'repetir', que: 'r1', patron: { clase: 'fila', direccion: [1, 0, 0], pasoMm: 100, cantidad: 4 } } as PasoPieza];
    const c = choqueDePasos(BLOQUE, lista)!;
    expect(hueco(c.convexos)).toBe(true);
    expect(c.sinContar).toEqual(['r1']);
    const m = conChoqueDePasos(rehecha(lista).malla, c);
    expect(choqueDeMalla(m)).toBe('aproximado');
    expect(huecoSinDetalle(m)).toBe(true);
  });

  it('un grabado de poco hondo no cambia el choque, y otra operación después vuelve al de siempre', () => {
    const c = choqueDePasos(BLOQUE, [VACIAR, enFrente('r1', 60, [0, 0], 2)])!;
    expect(c).toEqual(choqueDePasos(BLOQUE, [VACIAR]));
    expect(choqueDePasos(BLOQUE, [VACIAR, { id: 'p2', tipo: 'corte', puntoMm: [100, 0, 0], normal: [1, 0, 0] }])).toBeNull();
  });
});

describe('H1 y H3 · el rin', () => {
  const rin = (perfil: [number, number][]): PasoPieza => ({ id: 'g', tipo: 'girar', plano: { origenMm: [0, 0, 0], normal: [0, 0, 1], ejeU: [1, 0, 0] }, perfilMm: perfil, eje: { puntoMm: [0, 0], direccion: [0, 1] } });
  const enTapa = (lista: PasoPieza[], id: string, radioMm: number, centro: [number, number]): PasoPieza => ({ id, tipo: 'dibujo', rasgo: rasgo(caraHacia(rehecha(lista).malla, [0, 1, 0]), id, { tipo: 'circulo', radioMm }, 10, centro, { atravesar: true }) });
  const cinco: PasoPieza = { id: 'p3', tipo: 'repetir', que: 'r2', patron: CINCO };

  it('girado con su agujero en medio: cuenta aunque después lleve cinco chicos, que no cuentan', () => {
    const g = rin([[40, -40], [180, -40], [180, 40], [40, 40]]);
    const lista = [g, enTapa([g], 'r2', 20, [110, 0]), cinco];
    const t0 = performance.now();
    const c = choqueDePasos(BLOQUE, lista)!;
    expect(performance.now() - t0).toBeLessThan(400);
    expect(c.sinContar).toEqual(['r2']);
    expect(choca(c.convexos, [0, 0, 0])).toBe(false);
    expect(choca(c.convexos, [170, 0, 0])).toBe(true);
  });

  it('macizo, con el agujero de en medio dibujado después: también cuenta', () => {
    const g = rin([[0, -40], [180, -40], [180, 40], [0, 40]]);
    const medio = enTapa([g], 'r1', 45, [0, 0]);
    const lista = [g, medio, enTapa([g, medio], 'r2', 20, [110, 0]), cinco];
    const c = choqueDePasos(BLOQUE, lista)!;
    expect(c.sinContar).toEqual(['r2']);
    for (const q of [[0, 0, 0], [30, 0, 0], [0, 0, -30]]) expect(choca(c.convexos, q as Vec3)).toBe(false);
    for (const q of [[80, 0, 0], [-80, 0, 0], [0, 0, 80], [0, 0, -80]]) expect(choca(c.convexos, q as Vec3)).toBe(true);
  });
});
