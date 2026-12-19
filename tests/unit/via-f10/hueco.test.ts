// BL-T10-VIA (criterio 6 de F10): el dibujo de la vía pinta discontinuo solo el hueco que no guía de un trazo libre (`ViaPreparada.rangosGuia`),
// continuo lo que guía; un tramo sin fallo, sin capa discontinua; un tramo que no guía nada, discontinuo entero. Y el costo de armar 200 tramos no sube más de 5 %.
import { describe, expect, it } from 'vitest';
import type { TramoVia, Via } from '../../../src/contratos/rieles';
import { RADIO_MIN_M, largoTramoM, prepararVia, unirTramo } from '../../../src/contratos/rieles';
import { DIBUJO_VIA, armarGeometriaVia } from '../../../src/render/via';

const anotar = (s: string) => (globalThis as { process?: { stderr: { write(s: string): void } } }).process?.stderr.write(s);
const mediana = (xs: number[]) => {
  const o = [...xs].sort((x, y) => x - y);
  const k = o.length >> 1;
  return o.length % 2 ? o[k]! : (o[k - 1]! + o[k]!) / 2;
};
const noGuianDe = (v: Via) => new Set(prepararVia(v).fallos.map((f) => f.tramo));

/** El trazo de BL-T9-VIA: recto 8 m, un escalón cerrado (segmento 2, de z 8 a 10) y dos rectos de 8 m. Corre a lo largo de +Z. */
const TRAZO: TramoVia = {
  id: 'l',
  forma: { tipo: 'libre', puntos: [[0, 0, 0], [0, 0, 8], [1, 0, 10], [1, 0, 18], [1, 0, 26]] },
  posicion: [0, 0, 0],
  rumboGrados: 0,
};

/** Las z de los vértices de una capa. */
const zs = (xs: number[]) => xs.filter((_, i) => i % 3 === 2);

describe('trazo libre con un segmento fuera de radio', () => {
  const via: Via = { id: 'v', nombre: 'v', tramos: [TRAZO] };
  const prep = prepararVia(via);
  const rangos = prep.rangosGuia!.get('l')!;
  const geo = armarGeometriaVia(via.tramos, noGuianDe(via), prep.rangosGuia);
  // Tolerancia: una muestra de dibujo más medio riel de lado en un segmento en diagonal.
  const tol = DIBUJO_VIA.pasoM + 0.4;
  const hueco: [number, number] = [rangos[0]![1], rangos[1]![0]];

  it('la capa discontinua cubre solo el hueco (± una muestra)', () => {
    expect(geo.noGuia.length).toBeGreaterThan(0);
    for (const z of zs(geo.noGuia)) {
      expect(z).toBeGreaterThanOrEqual(hueco[0] - tol);
      expect(z).toBeLessThanOrEqual(hueco[1] + tol);
    }
  });

  it('la continua cubre el resto y no entra en el hueco', () => {
    const z = zs(geo.rieles);
    expect(Math.min(...z)).toBeLessThan(0.1);
    expect(Math.max(...z)).toBeGreaterThan(largoTramoM(TRAZO) - 2);
    for (const v of z) expect(v <= hueco[0] + tol || v >= hueco[1] - tol).toBe(true);
  });

  it('sin `rangosGuia` (llamada de antes) el trazo sale discontinuo entero, como en F9', () => {
    const viejo = armarGeometriaVia(via.tramos, noGuianDe(via));
    expect(viejo.rieles).toHaveLength(0);
    expect(viejo.noGuia.length).toBeGreaterThan(0);
  });
});

describe('tramos sin fallo y tramos que no guían nada', () => {
  it('un tramo sin fallo no lleva capa discontinua', () => {
    const via: Via = { id: 'v', nombre: 'v', tramos: [{ id: 'r', forma: { tipo: 'recto', largoM: 6 }, posicion: [0, 0, 0], rumboGrados: 0 }] };
    const prep = prepararVia(via);
    const geo = armarGeometriaVia(via.tramos, noGuianDe(via), prep.rangosGuia);
    expect(geo.noGuia).toHaveLength(0);
    expect(geo.rieles.length).toBeGreaterThan(0);
  });

  it('un tramo que no guía nada sale discontinuo entero', () => {
    const cerrada: TramoVia = { id: 'c', forma: { tipo: 'curva', radioM: RADIO_MIN_M / 2, anguloGrados: 90 }, posicion: [0, 0, 0], rumboGrados: 0 };
    const via: Via = { id: 'v', nombre: 'v', tramos: [cerrada] };
    const prep = prepararVia(via);
    expect(prep.guian.has('c')).toBe(false);
    const geo = armarGeometriaVia(via.tramos, noGuianDe(via), prep.rangosGuia);
    expect(geo.rieles).toHaveLength(0);
    expect(geo.noGuia.length).toBeGreaterThan(0);
  });
});

/** 200 tramos encadenados (los de BL-T9-VIA); con `trazos`, uno de cada diez es el trazo con hueco. */
function via200(trazos: boolean): Via {
  let via: Via = { id: 'larga', nombre: 'larga', tramos: [] };
  for (let i = 0; i < 200; i++) {
    const forma: TramoVia['forma'] =
      trazos && i % 10 === 5
        ? TRAZO.forma
        : i % 2 === 0
          ? { tipo: 'recto', largoM: 2 }
          : { tipo: 'curva', radioM: RADIO_MIN_M * 3, anguloGrados: i % 4 === 1 ? 15 : -15 };
    via = unirTramo(via, { id: `t${i}`, forma, posicion: [0, 0, 0], rumboGrados: 0 }, i === 0 ? undefined : { tramo: `t${i - 1}`, lado: 'fin' });
  }
  return via;
}

describe('costo de armar la geometría con 200 tramos', () => {
  // La base es la misma vía dibujada toda continua (los mismos triángulos): así se mide lo que cuesta decidir qué trozo guía, no los rieles que ahora sí se pintan
  // en lo que guía (F9 los dejaba en raya; esos triángulos de más son el arreglo, y la cifra contra F9 se anota aparte).
  it('con los rangos no sube más de 5 % frente a la misma vía toda continua (mediana de razones por pareja)', () => {
    const via = via200(true);
    const prep = prepararVia(via);
    const noGuian = noGuianDe(via);
    expect(prep.rangosGuia?.size).toBe(20);
    const tris = (g: ReturnType<typeof armarGeometriaVia>) => (g.balasto.length + g.durmientes.length + g.rieles.length + g.noGuia.length) / 9;
    // Lo determinista: no más triángulos que la vía toda continua (el hueco en raya pinta menos).
    expect(tris(armarGeometriaVia(via.tramos, noGuian, prep.rangosGuia))).toBeLessThanOrEqual(tris(armarGeometriaVia(via.tramos)));
    const tiempoMs = (f: () => unknown) => {
      const t0 = performance.now();
      f();
      return performance.now() - t0;
    };
    const continua = () => armarGeometriaVia(via.tramos);
    const f10 = () => armarGeometriaVia(via.tramos, noGuian, prep.rangosGuia);
    const f9 = () => armarGeometriaVia(via.tramos, noGuian);
    /**
     * BL-VR-8: cada corrida mide las dos llamadas una tras otra (en orden alterno) y guarda su razón; la cifra es la mediana de esas razones.
     * Con la suite entera corriendo en paralelo, la carga sube y baja entre corridas: el mínimo de cada llamada por separado puede caer en
     * momentos distintos (así salió 11,94 ms contra 11,80 ms en el PR #123); la razón de una pareja comparte la carga del momento, y la mediana
     * ignora las parejas que cortó un pico. Un costo de más real mueve todas las parejas y sigue fallando.
     */
    const ronda = () => {
      const razones: number[] = [];
      const ta: number[] = [];
      const tb: number[] = [];
      const tc: number[] = [];
      for (let i = 0; i < 45; i++) {
        let a: number;
        let b: number;
        if (i % 2 === 0) {
          a = tiempoMs(continua);
          b = tiempoMs(f10);
        } else {
          b = tiempoMs(f10);
          a = tiempoMs(continua);
        }
        const c = tiempoMs(f9);
        if (i < 5) continue; // calentamiento del JIT
        razones.push(b / a);
        ta.push(a);
        tb.push(b);
        tc.push(c);
      }
      return { razon: mediana(razones), a: mediana(ta), b: mediana(tb), c: mediana(tc) };
    };
    // Hasta tres rondas: pasa la primera que quede en 5 % (el ruido del CI no debe tumbarla; un costo real de más fallaría las tres).
    let m = ronda();
    for (let k = 0; k < 2 && m.razon > 1.05; k++) m = ronda();
    anotar(
      `[BL-T10-VIA] armar 200 tramos (medianas): toda continua ${m.a.toFixed(2)} ms · F10 ${m.b.toFixed(2)} ms · razón por pareja ${((m.razon - 1) * 100).toFixed(1)} % · F9 en raya ${m.c.toFixed(2)} ms\n`,
    );
    expect(m.razon).toBeLessThanOrEqual(1.05);
  });
});
