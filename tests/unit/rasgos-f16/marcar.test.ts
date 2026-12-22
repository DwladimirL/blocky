// BL-T16-RASGOS · criterios 7 y 8 de F16: marcar la cara en cualquier ángulo, en el fondo de otro dibujo, con agujeros y con dibujos que se cruzan.
import { describe, expect, it } from 'vitest';
import { TOPE_TRIANGULOS_MALLA } from '../../../src/catalogo/malla/nucleo/topes';
import { areaDeContorno, carasPlanas, contornosDeForma, rehacerRasgos } from '../../../src/catalogo/malla/rasgos';
import { triangulosDeMalla, validarMalla, volumenMallaMm3 } from '../../../src/contratos/malla';
import type { FormaRasgo, Rasgo } from '../../../src/contratos/rasgos';
import { azar, BLOQUE, caraHacia, cunaDe, formasDe, mallaDe, rasgo } from './comun';

const ANGULOS = [
  [0, 0],
  [15, 0],
  [30, 0],
  [45, 0],
  [30, 37],
  [45, 45],
] as const;
const circulo = (radioMm: number): FormaRasgo => ({ tipo: 'circulo', radioMm });
/** El volumen que quita (o suma, negativo) una lista de dibujos; falla si no sale. */
function quita(base: Parameters<typeof rehacerRasgos>[0], lista: Rasgo[]): number {
  const r = rehacerRasgos(base, lista);
  if (!r.ok) throw new Error(`${r.rasgo}: ${r.motivo}`);
  expect(validarMalla(r.malla).ok).toBe(true);
  return volumenMallaMm3(base) - r.volumenMm3;
}

describe.each(ANGULOS)('una cara a %i° (rumbo %i°)', (grados, rumbo) => {
  const { malla, cara } = cunaDe(grados, rumbo);

  it('un círculo hundido o levantado cambia el volumen de π r² h, con menos de 2 % de error', () => {
    for (const r of [40, 60, 100])
      for (const h of [20, 50, -30])
        for (const giroGrados of [0, 33]) {
          const exacto = Math.PI * r * r * h;
          expect(Math.abs(quita(malla, [rasgo(cara, 'r1', circulo(r), h, [15, -10], { giroGrados })]) / exacto - 1), `r ${r}, h ${h}`).toBeLessThan(0.02);
        }
  });

  it('todas las formas, giradas y de varios tamaños: malla cerrada y el volumen de su contorno', () => {
    const al = azar(11 + grados + rumbo);
    for (let k = 0; k < 6; k++)
      for (const f of formasDe(90 + al() * 120, al)) {
        const h = (al() < 0.5 ? -1 : 1) * Math.round(15 + al() * 40);
        const area = contornosDeForma(f).reduce((s, v) => s + areaDeContorno(v), 0);
        const v = quita(malla, [rasgo(cara, 'r1', f, h, [(al() - 0.5) * 100, (al() - 0.5) * 100], { giroGrados: Math.round(al() * 360 - 180) })]);
        // Los puntos caen en mm enteros: en una forma de trazos finos el borde pesa más.
        expect(Math.abs(v / (area * h) - 1), JSON.stringify(f)).toBeLessThan(0.1);
      }
  });

  it('dos dibujos que se cruzan: con el mismo hondo quedan unidos, y con otro manda el más hondo', () => {
    const [a, b] = [rasgo(cara, 'r1', circulo(60), 30, [-30, 0]), rasgo(cara, 'r2', circulo(60), 30, [30, 0])];
    const lente = 2 * 60 * 60 * Math.acos(30 / 60) - 30 * Math.sqrt(4 * 60 * 60 - 60 * 60);
    const union = 2 * Math.PI * 60 * 60 - lente;
    expect(Math.abs(quita(malla, [a, b]) / (union * 30) - 1)).toBeLessThan(0.03);
    expect(Math.abs(quita(malla, [a, { ...b, hondoMm: 50 }]) / (union * 30 + Math.PI * 60 * 60 * 20) - 1)).toBeLessThan(0.03);
  });

  it('sobre el fondo de otro dibujo y en la cara que quedó con un agujero', () => {
    const pozo = rasgo(cara, 'r1', circulo(100), 30);
    const r = rehacerRasgos(malla, [pozo]);
    if (!r.ok) throw new Error(r.motivo);
    const n = cara.plano.normal;
    const iguales = carasPlanas(r.malla).filter((c) => c.plano.normal[0] * n[0] + c.plano.normal[1] * n[1] + c.plano.normal[2] * n[2] > 0.999 && c.areaMm2 > 20000);
    expect(iguales).toHaveLength(2);
    const [rodea, piso] = iguales.sort((a, b) => b.contornoMm.length - a.contornoMm.length);
    expect(rodea!.contornoMm).toHaveLength(2);
    const solo = quita(malla, [pozo]);
    for (const h of [20, -15]) {
      expect(Math.abs((quita(malla, [pozo, rasgo(piso!, 'r2', circulo(50), h)]) - solo) / (Math.PI * 2500 * h) - 1), `piso ${h}`).toBeLessThan(0.1);
      // El centro de esta cara cae en el agujero: el dibujo va a un costado.
      expect(Math.abs((quita(malla, [pozo, rasgo(cara, 'r2', circulo(50), h, [-170, 0])]) - solo) / (Math.PI * 2500 * h) - 1), `costado ${h}`).toBeLessThan(0.1);
    }
  });

  it('atravesar deja un agujero de lado a lado', () => {
    const r = rehacerRasgos(malla, [rasgo(cara, 'r1', circulo(40), 20, [40, 0], { atravesar: true })]);
    if (!r.ok) throw new Error(r.motivo);
    // Un agujero pasante es un asa: V − A + C = 0 (género 1).
    const lados = new Set(r.malla.caras.flatMap((c) => c.v.map((a, i) => [a, c.v[(i + 1) % c.v.length]!].sort((x, y) => x - y).join())));
    const tris = triangulosDeMalla(r.malla);
    const aristasDeTriangulos = (3 * tris) / 2;
    expect(r.malla.vertices.length - aristasDeTriangulos + tris).toBe(0);
    expect(lados.size).toBeGreaterThan(0);
  });

  it('20 dibujos seguidos en la misma cara, 10 de 10 veces', () => {
    for (let vez = 0; vez < 10; vez++) {
      const al = azar(1000 * vez + grados * 7 + rumbo);
      const lista: Rasgo[] = [];
      for (let k = 0; k < 20; k++) {
        const formas = formasDe(30 + al() * 40, al);
        const donde: [number, number] = [(k % 5) * 80 - 160 + al() * 20, Math.floor(k / 5) * 80 - 120 + al() * 20];
        lista.push(rasgo(cara, `r${k + 1}`, formas[(k + vez) % 6]!, (al() < 0.4 ? -1 : 1) * Math.round(5 + al() * 40), donde, { giroGrados: Math.round(al() * 180) }));
      }
      const r = rehacerRasgos(malla, lista);
      expect(r.ok ? 'ok' : `${vez} ${r.rasgo}: ${r.motivo}`).toBe('ok');
      if (r.ok) expect(r.triangulos).toBeLessThanOrEqual(TOPE_TRIANGULOS_MALLA);
    }
  });
});

describe('otras piezas', () => {
  it('las seis caras de cada pieza de estructura, con un círculo que roza el borde donde la cara es angosta', () => {
    for (const tipo of ['bloque', 'cono', 'viga', 'varilla', 'cremallera']) {
      const m = mallaDe(tipo);
      const caras = carasPlanas(m);
      expect(caras, tipo).toHaveLength(6);
      for (const c of caras) {
        const radio = Math.min(30, Math.sqrt(c.areaMm2) * 0.15);
        expect(Math.abs(quita(m, [rasgo(c, 'r1', circulo(radio), 5)]) / (Math.PI * radio * radio * 5) - 1), tipo).toBeLessThan(0.12);
      }
    }
  });
  it('una pieza paramétrica (bloque más angosto arriba): sus costados inclinados se dibujan', () => {
    const m = mallaDe('bloque', { parametros: { escala: [1, 1, 1], ahusado: 0.6, densidadKgM3: 800 } });
    for (const c of carasPlanas(m)) expect(quita(m, [rasgo(c, 'r1', circulo(50), 20)])).toBeGreaterThan(0.95 * Math.PI * 2500 * 20);
  });
  it('no cambia la malla de partida, y la misma lista da la misma malla', () => {
    const antes = structuredClone(BLOQUE);
    const l = [rasgo(caraHacia(BLOQUE, [0, 0, 1]), 'r1', circulo(60), 30)];
    expect(rehacerRasgos(BLOQUE, l)).toEqual(rehacerRasgos(BLOQUE, l));
    expect(BLOQUE).toEqual(antes);
  });
});
