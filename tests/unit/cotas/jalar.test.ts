// BL-T23-COTAS-LOGICA · criterio 5 de F23: al jalar, las relaciones se mantienen, nada salta y no sale ninguna forma inválida; y el ritmo con 20 cotas.
import { describe, expect, it } from 'vitest';
import { MARGEN_SALTO_MM, SALTO_POR_DEDO, acomodar, cotasDe, jalar, medidaDe, partesDe, ponerCota, type Dibujo } from '../../../src/catalogo/malla/cotas';
import { medidasDeForma } from '../../../src/catalogo/malla/rasgos';
import type { FormaRasgo, ParteDibujo, PuntoCara, Rasgo } from '../../../src/contratos/rasgos';
import { problemaDeRasgo } from '../../../src/contratos/rasgos';
import { azar, borde, caja, CARA, centro, cerca, circulo, con, cota, de, DER, dibujo, esquina, IZQ, lado, miden, rasgo } from './comun';

const tira = (d: Dibujo<Rasgo>, parte: ParteDibujo, hastaMm: PuntoCara) => {
  const r = jalar(d, { parte: parte as ParteDibujo & { rasgo: string }, hastaMm });
  return { ...r, d: { ...d, rasgos: r.rasgos } };
};
const medidas = (r: Rasgo) => r.forma as { anchoMm: number; altoMm: number; radioMm: number };

describe('jalar sin cotas: solo cambia lo que se toma', () => {
  it('centro, lado, esquina y borde', () => {
    const d = dibujo(caja('r', 100, 60), circulo('a', 20, [100, 0]));
    let r = tira(d, centro('r'), [15, 5]);
    expect(r.rasgos[0]).toEqual(caja('r', 100, 60, [15, 5]));
    expect(r.rasgos[1]).toBe(d.rasgos[1]);
    // El lado de enfrente y la esquina de enfrente se quedan.
    r = tira(d, lado('r', 1), [70, 33]);
    expect(r.rasgos[0]).toEqual(caja('r', 120, 60, [10, 0]));
    r = tira(d, esquina('r', 2), [60, 50]);
    expect(r.rasgos[0]).toEqual(caja('r', 110, 80, [5, 10]));
    r = tira(d, borde('a'), [100, 35]);
    expect(r.rasgos[1]).toEqual(circulo('a', 35, [100, 0]));
    expect(r.faltoMm).toBe(0);
  });
  it('un punto y un lado de lo dibujado a mano; los demás puntos no se mueven', () => {
    const p: PuntoCara[] = [[-50, -30], [50, -30], [60, 30], [-40, 30]];
    const d = dibujo(rasgo('m', { tipo: 'contorno', puntosMm: p }));
    const puntos = (r: Rasgo) => (r.forma as Extract<FormaRasgo, { tipo: 'contorno' }>).puntosMm.map((q): PuntoCara => [q[0] + r.centroMm[0], q[1] + r.centroMm[1]]);
    let q = puntos(tira(d, esquina('m', 2), [80, 45]).rasgos[0]!);
    [p[0]!, p[1]!, [80, 45] as PuntoCara, p[3]!].forEach((x, i) => cerca(q[i]!, x));
    q = puntos(tira(d, lado('m', 0), [0, -50]).rasgos[0]!);
    [[-50, -50], [50, -50], p[2]!, p[3]!].forEach((x, i) => cerca(q[i]!, x as PuntoCara));
  });
  it('un lado que cruza al de enfrente se queda en 1 mm, y la esquina redonda cede', () => {
    const r = tira(dibujo(caja('r', 100, 60)), lado('r', 1), [-80, 0]);
    expect(medidas(r.rasgos[0]!).anchoMm).toBeCloseTo(1, 4);
    expect(r.faltoMm).toBeGreaterThan(20);
    const e = tira(dibujo(rasgo('e', { tipo: 'esquinaRedonda', anchoMm: 100, altoMm: 60, radioMm: 20 })), lado('e', 2), [0, 0]);
    expect(medidas(e.rasgos[0]!)).toMatchObject({ anchoMm: 100 });
    expect(medidas(e.rasgos[0]!).altoMm).toBeCloseTo(30, 1);
    expect(medidas(e.rasgos[0]!).radioMm).toBeCloseTo(15, 1);
  });
});

describe('jalar con cotas: las relaciones se mantienen', () => {
  it('en espejo, el otro círculo se mueve al revés; iguales, crecen los dos', () => {
    let d = con(dibujo(circulo('a', 20, [-90, 0]), circulo('b', 20, [90, 0])), { tipo: 'espejo', a: centro('a'), b: centro('b'), eje: 'u' }, { tipo: 'igual', a: borde('a'), b: borde('b') });
    d = tira(d, centro('a'), [-120, 25]).d;
    cerca(de(d.rasgos, 'a').centroMm, [-120, 25]);
    cerca(de(d.rasgos, 'b').centroMm, [120, 25]);
    d = tira(d, borde('b'), [150, 25]).d;
    expect(medidas(de(d.rasgos, 'a')).radioMm).toBeCloseTo(30, 4);
    cerca(de(d.rasgos, 'a').centroMm, [-120, 25]);
  });
  it('la parte sigue al dedo hasta donde la dejan: con todo fijo, no se mueve', () => {
    const d = con(dibujo(circulo('a', 20, [-100, 0])), { tipo: 'distancia', a: centro('a'), b: IZQ }, { tipo: 'alineado', a: centro('a'), b: centro() }, { tipo: 'radio', a: borde('a') });
    const r = tira(d, centro('a'), [-60, 40]);
    cerca(de(r.rasgos, 'a').centroMm, [-100, 0]);
    expect(r.faltoMm).toBeCloseTo(Math.hypot(40, 40), 1);
    // Sobre un círculo invisible: queda en el punto más cercano al dedo.
    const e = con(dibujo(circulo('a', 10, [80, 0]), caja('r', 60, 60)), { tipo: 'distancia', a: centro('a'), b: centro('r') }, { tipo: 'centrado', a: centro('r'), b: centro() });
    const s = tira(e, centro('a'), [80, 60]);
    cerca(de(s.rasgos, 'a').centroMm, [64, 48], 0.5);
    miden(s.d);
  });
  it('al estirar la placa, los agujeros siguen a sus lados y no cambian de tamaño', () => {
    const d = con(
      dibujo(caja('r', 300, 120), circulo('a', 20, [-100, 0]), circulo('b', 20, [100, 0])),
      { tipo: 'distancia', a: centro('a'), b: lado('r', 3) },
      { tipo: 'distancia', a: centro('b'), b: lado('r', 1) },
      { tipo: 'alineado', a: centro('a'), b: centro('r') },
      { tipo: 'alineado', a: centro('b'), b: centro('r') },
    );
    const r = tira(d, lado('r', 1), [210, 0]);
    cerca(de(r.rasgos, 'b').centroMm, [160, 0]);
    expect(de(r.rasgos, 'a')).toBe(de(d.rasgos, 'a'));
    expect(medidas(de(r.rasgos, 'b')).radioMm).toBe(20);
  });
  it('una tangente pasa por el punto de contacto y por la punta del lado sin saltar al otro lado', () => {
    let d = con(dibujo(circulo('a', 20, [-80, 45]), caja('r', 100, 50)), { tipo: 'tangente', a: borde('a'), b: lado('r', 2) }, { tipo: 'centrado', a: centro('r'), b: centro() }, { tipo: 'largo', a: lado('r', 1) });
    let antes = de(d.rasgos, 'a').centroMm;
    // El dedo cruza la recta: el círculo corre por encima, siempre a 20 mm.
    for (let i = 1; i <= 40; i++) {
      d = tira(d, centro('a'), [-80 + 4 * i, 45 - 4 * i]).d;
      const c = de(d.rasgos, 'a').centroMm;
      expect(c[1]).toBeGreaterThan(25);
      expect(Math.hypot(c[0] - antes[0], c[1] - antes[1])).toBeLessThan(12);
      antes = c;
    }
    expect(antes[0]).toBeGreaterThan(60);
    // Dos círculos por fuera: uno da la vuelta al otro, sin meterse.
    let e = con(dibujo(circulo('a', 20, [70, 0]), circulo('b', 50)), { tipo: 'tangente', a: borde('a'), b: borde('b') }, { tipo: 'centrado', a: centro('b'), b: centro() }, { tipo: 'radio', a: borde('b') });
    for (let g = 5; g <= 360; g += 5) {
      const t = (g * Math.PI) / 180;
      e = tira(e, centro('a'), [70 * Math.cos(t), 70 * Math.sin(t)]).d;
      cerca(de(e.rasgos, 'a').centroMm, [70 * Math.cos(t), 70 * Math.sin(t)], 0.02);
    }
  });
});

const FORMAS = (r: () => number): FormaRasgo[] => [
  { tipo: 'circulo', radioMm: 10 + r() * 30 },
  { tipo: 'rectangulo', anchoMm: 40 + r() * 80, altoMm: 30 + r() * 60 },
  { tipo: 'esquinaRedonda', anchoMm: 60 + r() * 60, altoMm: 50 + r() * 40, radioMm: 5 + r() * 15 },
  { tipo: 'ranura', largoMm: 80 + r() * 60, anchoMm: 15 + r() * 30 },
  { tipo: 'contorno', puntosMm: [[-40, -30], [45, -30], [50, 10], [0, 40], [-45, 20]] },
  { tipo: 'trazo', puntosMm: [[-40, 0], [0, 20], [40, 0]], anchoMm: 6 },
  { tipo: 'sello', sello: 'letra', letra: 'B', altoMm: 40 },
];
/** Cuatro formas al azar con las cotas al azar que quepan. */
function alAzar(r: () => number): Dibujo<Rasgo> {
  let d = dibujo(...[0, 1, 2, 3].map((i) => rasgo(`f${i}`, FORMAS(r)[Math.floor(r() * 7)]!, [-180 + i * 120 + r() * 30, -60 + r() * 120], r() < 0.2 ? Math.round(r() * 90) : 0)));
  const una = <T>(x: readonly T[]) => x[Math.floor(r() * x.length)]!;
  for (let i = 0; i < 14; i++) {
    const [p, q] = [una(partesDe(una(d.rasgos))), r() < 0.2 ? una([centro(), IZQ, DER]) : una(partesDe(una(d.rasgos)))];
    const tipo = una(['largo', 'radio', 'distancia', 'angulo', 'centrado', 'igual', 'alineado', 'tangente', 'espejo'] as const);
    const c = { tipo, a: p, ...(tipo === 'largo' || tipo === 'radio' ? {} : { b: q }), ...(tipo === 'espejo' || (tipo === 'distancia' && r() < 0.3) ? { eje: una(['u', 'v'] as const) } : {}) };
    const valor = medidaDe(d, c);
    const puesta = ponerCota(d, cota({ ...c, ...(valor === null ? {} : { valor }) }));
    if (puesta.ok && puesta.rasgos.every((x) => problemaDeRasgo(x) === null)) d = { ...d, rasgos: puesta.rasgos };
  }
  return d;
}
/** Las esquinas de la caja de una forma, sus puntos o los de un círculo, en la cara. */
function orilla({ forma: f, centroMm: [u, v], giroGrados }: Rasgo): PuntoCara[] {
  if (f.tipo === 'circulo') return Array.from({ length: 32 }, (_, i): PuntoCara => [u + f.radioMm * Math.cos((i * Math.PI) / 16), v + f.radioMm * Math.sin((i * Math.PI) / 16)]);
  const { anchoMm: w, altoMm: h } = 'puntosMm' in f ? { anchoMm: 0, altoMm: 0 } : medidasDeForma(f);
  const p = 'puntosMm' in f ? f.puntosMm : [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]];
  const [c, s] = [Math.cos((giroGrados * Math.PI) / 180), Math.sin((giroGrados * Math.PI) / 180)];
  return p.map(([x, y]): PuntoCara => [u + x! * c - y! * s, v + x! * s + y! * c]);
}
const corrio = (a: readonly Rasgo[], b: readonly Rasgo[]) =>
  Math.max(
    ...a.map((x, i) => {
      const [p, q] = [orilla(x), orilla(b[i]!)];
      expect(p).toHaveLength(q.length);
      return Math.max(...p.map((c, m) => Math.hypot(c[0] - q[m]![0], c[1] - q[m]![1])));
    }),
  );

it('200 arrastres al azar: ninguna forma inválida, ninguna cota rota y ningún salto', () => {
  const r = azar(20261230);
  let conCotas = 0;
  let movidos = 0;
  for (let n = 0; n < 200; n++) {
    let d = alAzar(r);
    conCotas += cotasDe(d.rasgos).length;
    const de0 = d.rasgos[Math.floor(r() * 4)]!;
    const partes = partesDe(de0);
    const parte = partes[Math.floor(r() * partes.length)]! as ParteDibujo & { rasgo: string };
    let [u, v] = de0.centroMm;
    for (let k = 0; k < 6; k++) {
      (u += (r() - 0.5) * 60), (v += (r() - 0.5) * 60);
      const s = jalar(d, { parte, hastaMm: [u, v] });
      for (const x of s.rasgos) expect(problemaDeRasgo(x), JSON.stringify(x.forma)).toBeNull();
      // Ya cumple todas: acomodarlo lo deja igual.
      const a = acomodar({ ...d, rasgos: s.rasgos });
      expect(a.ok && a.rasgos.every((x, i) => x === s.rasgos[i]), JSON.stringify(a)).toBe(true);
      miden({ ...d, rasgos: s.rasgos });
      // El dedo nunca se movió más que la distancia de la parte a él, contada desde su centro o su borde.
      const m = corrio(d.rasgos, s.rasgos);
      expect(m, `${n}.${k} ${parte.parte}`).toBeLessThanOrEqual(SALTO_POR_DEDO * dedo(d, parte, [u, v]) + MARGEN_SALTO_MM + 0.05);
      if (m > 0.5) movidos++;
      d = { ...d, rasgos: s.rasgos };
    }
  }
  console.log(`[cotas] ${conCotas} cotas en 200 dibujos · ${movidos} de 1200 cuadros movieron algo`);
  expect(movidos).toBeGreaterThan(600);
});

/** Cuánto se movió el dedo desde la parte que tiene. */
function dedo(d: Dibujo<Rasgo>, p: ParteDibujo & { rasgo: string }, hasta: PuntoCara): number {
  const bola = { ...circulo('dedo', 1, hasta) };
  const x = { ...d, rasgos: [...d.rasgos, bola] };
  if (p.parte !== 'borde') return medidaDe(x, { tipo: 'distancia', a: centro('dedo'), b: p })!;
  return Math.abs(medidaDe(x, { tipo: 'distancia', a: centro('dedo'), b: p })! - medidaDe(x, { tipo: 'radio', a: p })!);
}

it('ritmo: 20 cotas sobre 10 formas, 8 ms o menos por cuadro (p90)', () => {
  const formas = Array.from({ length: 10 }, (_, i) => (i % 2 ? circulo(`f${i}`, 12, [-200 + i * 45, 10]) : caja(`f${i}`, 40, 60, [-200 + i * 45, 10])));
  let d = dibujo(...formas);
  // Una fila encadenada: cada una a la misma altura que la anterior y a su distancia; dos medidas para que quede con vida.
  for (let i = 1; i < 10; i++) d = con(d, { tipo: 'alineado', a: centro(`f${i}`), b: centro(`f${i - 1}`) }, { tipo: 'distancia', a: centro(`f${i}`), b: centro(`f${i - 1}`), eje: 'u' });
  d = con(d, { tipo: 'igual', a: borde('f3'), b: borde('f1') }, { tipo: 'distancia', a: lado('f0', 0), b: lado('f2', 0), valor: 5 });
  expect(cotasDe(d.rasgos)).toHaveLength(20);
  const ms = (casos: () => PuntoCara, parte: ParteDibujo) => {
    const t: number[] = [];
    for (let k = 0; k < 120; k++) {
      const h = casos();
      const t0 = performance.now();
      d = tira(d, parte, h).d;
      t.push(performance.now() - t0);
    }
    miden(d);
    return t.sort((a, b) => a - b)[Math.floor(t.length * 0.9)]!;
  };
  let k = 0;
  const libre = ms(() => [-20 + 30 * Math.sin(++k / 9), 10 + 25 * Math.cos(k / 7)], centro('f4'));
  // Un lado que estira uno de la cadena, y un dedo que las cotas no dejan seguir: el caso caro.
  const ladoMs = ms(() => [0, -20 + 8 * Math.sin(++k / 9)], lado('f4', 0));
  d = con(d, { tipo: 'distancia', a: centro('f0'), b: IZQ });
  const topado = ms(() => [-20 + 30 * Math.sin(++k / 9), 10 + 25 * Math.cos(k / 7)], centro('f4'));
  console.log(`[cotas] p90 por cuadro, 20 cotas y 10 formas: centro ${libre.toFixed(2)} ms · lado ${ladoMs.toFixed(2)} ms · topado ${topado.toFixed(2)} ms`);
  expect(Math.max(libre, ladoMs, topado)).toBeLessThanOrEqual(8);
  expect(CARA.contornoMm).toHaveLength(1);
});
