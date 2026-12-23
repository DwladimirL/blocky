// F16 · BL-T16-ARREGLOS, H4: lo que se ve al jalar el hondo (el molde corre solo el piso) es la misma forma que queda al soltar (la pieza rehecha entera).
import { describe, expect, it } from 'vitest';
import { borrarRasgo, cambiarRasgo, hondoMaximo, mallaDelMolde, moldeDeHondo, rehacerRasgos } from '../../../src/catalogo/malla/rasgos';
import type { Vec3 } from '../../../src/contratos/comunes';
import type { MallaPieza } from '../../../src/contratos/malla';
import { validarMalla, volumenMallaMm3 } from '../../../src/contratos/malla';
import type { FormaRasgo, Rasgo } from '../../../src/contratos/rasgos';
import { azar, BLOQUE, caraHacia, cunaDe, formasDe, mallaDe, rasgo } from '../rasgos-f16/comun';

/** Lo que separa dos mallas: el punto de una más lejos de la superficie de la otra (mm). */
function separacion(a: MallaPieza, b: MallaPieza): number {
  const una = (x: MallaPieza, y: MallaPieza) => {
    const pos = new Map(y.vertices.map((v) => [v.id, v.p as Vec3]));
    const caras = y.caras.map((c) => c.v.map((i) => pos.get(i)!));
    return Math.max(...x.vertices.map((v) => Math.min(...caras.map((c) => aCara(v.p as Vec3, c)))));
  };
  return Math.max(una(a, b), una(b, a));
}
const menos = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const por = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cruz = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
function aCara(p: Vec3, c: Vec3[]): number {
  let borde = Infinity;
  const n: Vec3 = [0, 0, 0];
  c.forEach((a, i) => {
    const b = c[(i + 1) % c.length]!;
    const ab = menos(b, a);
    const t = Math.max(0, Math.min(1, por(menos(p, a), ab) / por(ab, ab)));
    borde = Math.min(borde, Math.hypot(...menos(p, [a[0] + ab[0] * t, a[1] + ab[1] * t, a[2] + ab[2] * t])));
    cruz(menos(a, c[0]!), menos(b, c[0]!)).forEach((x, k) => (n[k]! += x));
  });
  const l = Math.hypot(...n);
  if (l < 1e-9 || borde < 1e-9) return borde;
  const h = por(menos(p, c[0]!), n) / l;
  // ¿Cae dentro? Se cuenta en el plano más ancho.
  const e = [0, 1, 2].reduce((x, y) => (Math.abs(n[y]!) > Math.abs(n[x]!) ? y : x));
  const [u, v] = [0, 1, 2].filter((k) => k !== e) as [number, number];
  const q = p.map((x, k) => x - (n[k]! / l) * h);
  let dentro = false;
  c.forEach((a, i) => {
    const b = c[(i + 1) % c.length]!;
    if (a[v]! > q[v]! !== b[v]! > q[v]! && q[u]! < ((b[u]! - a[u]!) * (q[v]! - a[v]!)) / (b[v]! - a[v]!) + a[u]!) dentro = !dentro;
  });
  return dentro ? Math.min(borde, Math.abs(h)) : borde;
}

/** Barre el hondo de un dibujo como lo jala el dedo y compara cada cuadro del molde con la pieza rehecha. */
function barrer(base: MallaPieza, lista: Rasgo[], id: string, hondos: number[]) {
  const s = rehacerRasgos(base, borrarRasgo(lista, id));
  if (!s.ok) throw new Error(s.motivo);
  const r = { conMolde: 0, enteras: 0, peor: 0, volumen: 0, sinSalir: 0 };
  let molde: ReturnType<typeof moldeDeHondo> = null;
  for (const h of hondos) {
    const l = cambiarRasgo(lista, id, { hondoMm: h });
    const jalada = molde && mallaDelMolde(molde, h);
    const entera = rehacerRasgos(base, l);
    if (!entera.ok) {
      if (jalada) r.sinSalir++;
      continue;
    }
    if (!jalada) {
      r.enteras++;
      molde = moldeDeHondo(entera.malla, s.malla, l, id);
      continue;
    }
    r.conMolde++;
    expect(validarMalla(jalada).ok, `malla válida a ${h} mm`).toBe(true);
    r.peor = Math.max(r.peor, separacion(jalada, entera.malla));
    r.volumen = Math.max(r.volumen, Math.abs(volumenMallaMm3(jalada) - entera.volumenMm3) / entera.volumenMm3);
  }
  return r;
}
const de = (a: number, b: number, paso: number) => Array.from({ length: Math.floor(Math.abs(b - a) / paso) + 1 }, (_, i) => a + Math.sign(b - a) * i * paso);
const frente = caraHacia(BLOQUE, [0, 0, 1]);
const circulo = (mm: number): FormaRasgo => ({ tipo: 'circulo', radioMm: mm / 2 });

describe('jalar el hondo con el molde da la misma malla que rehacer', () => {
  it('cada forma, en las seis caras, al hundir y al levantar', () => {
    const al = azar(16);
    const normales: Vec3[] = [[0, 0, 1], [0, 0, -1], [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0]];
    formasDe(180, al).forEach((f, i) => {
      const c = caraHacia(BLOQUE, normales[i % 6]!);
      for (const hondos of [de(5, 95, 15), de(-5, -95, 15)]) {
        const r = barrer(BLOQUE, [rasgo(c, 'r1', f, hondos[0]!, [20, -30])], 'r1', hondos);
        expect(r.enteras, `${f.tipo}: una sola pieza entera`).toBe(1);
        expect(r.conMolde).toBe(hondos.length - 1);
        expect(r.peor, f.tipo).toBe(0);
        expect(r.volumen).toBeLessThan(1e-9);
      }
    });
  });

  it('el círculo grande que se sale de la cara (el gesto de la revisión), por el CSG', () => {
    const r = barrer(BLOQUE, [rasgo(frente, 'r1', circulo(253), 5, [-150, 100])], 'r1', de(5, 80, 5));
    expect(r.conMolde).toBeGreaterThan(r.enteras * 4);
    expect(r.peor).toBe(0);
    expect(r.volumen).toBeLessThan(1e-9);
  });

  it('al pasar por el piso de otro dibujo de la misma cara, la malla se rehace', () => {
    const r = barrer(BLOQUE, [rasgo(frente, 'r1', circulo(160), 40, [-40, 0]), rasgo(frente, 'r2', circulo(160), 5, [40, 0])], 'r2', de(5, 90, 5));
    expect(r.enteras).toBeGreaterThan(1);
    expect(r.conMolde).toBeGreaterThan(8);
    expect(r.peor).toBe(0);
    expect(r.volumen).toBeLessThan(1e-9);
  });

  it('con un hoyo del costado en el camino, tampoco se cuela por él', () => {
    const lado = caraHacia(BLOQUE, [1, 0, 0]);
    const lista = [rasgo(lado, 'r1', { tipo: 'rectangulo', anchoMm: 60, altoMm: 60 }, 200, [0, 0]), rasgo(frente, 'r2', circulo(120), 100, [150, 0])];
    const r = barrer(BLOQUE, lista, 'r2', de(100, 400, 20));
    expect(r.peor).toBe(0);
    expect(r.volumen).toBeLessThan(1e-9);
    expect(r.sinSalir).toBe(0);
  });

  it('nunca llega al fondo: donde el hondo no cabe, el molde no vale', () => {
    const r = rasgo(frente, 'r1', circulo(100), 50);
    const s = rehacerRasgos(BLOQUE, [r]);
    if (!s.ok) throw new Error(s.motivo);
    const m = moldeDeHondo(s.malla, BLOQUE, [r], 'r1')!;
    expect([m.desdeMm, m.hastaMm]).toEqual([0, hondoMaximo(BLOQUE, r)!.hundirMm + 1]);
    expect(mallaDelMolde(m, 500)).toBeNull();
    expect(mallaDelMolde(m, -10)).toBeNull();
    expect(mallaDelMolde(m, 499)).not.toBeNull();
  });

  it('no hay molde en una cara inclinada, si atraviesa, ni con otro dibujo en su piso', () => {
    const { malla, cara } = cunaDe(30);
    const casos: [MallaPieza, Rasgo[]][] = [
      [malla, [rasgo(cara, 'r1', circulo(100), 40)]],
      [BLOQUE, [rasgo(frente, 'r1', circulo(100), 40, [0, 0], { atravesar: true })]],
      [BLOQUE, [rasgo(frente, 'r1', circulo(200), 40), rasgo({ ...frente, plano: { ...frente.plano, origenMm: frente.plano.origenMm.map((x, i) => x - 40 * frente.plano.normal[i]!) as Vec3 } }, 'r2', circulo(60), 20)]],
    ];
    for (const [base, l] of casos) {
      const r = rehacerRasgos(base, l);
      if (!r.ok) throw new Error(r.motivo);
      const s = rehacerRasgos(base, borrarRasgo(l, 'r1'));
      expect(moldeDeHondo(r.malla, s.ok ? s.malla : base, l, 'r1')).toBeNull();
    }
  });

  it('en una viga, con otro dibujo al lado', () => {
    const viga = mallaDe('viga');
    const c = caraHacia(viga, [0, 0, 1]);
    const r = barrer(viga, [rasgo(c, 'r1', circulo(50), 12, [-20, 0]), rasgo(c, 'r2', { tipo: 'rectangulo', anchoMm: 60, altoMm: 40 }, 4, [30, 10])], 'r2', de(4, 60, 4));
    expect(r.conMolde).toBeGreaterThan(r.enteras * 3);
    expect(r.peor).toBe(0);
    expect(r.volumen).toBeLessThan(1e-9);
  });
});
