// «Manejar» (F21), lo que se ve alrededor de la conducción: las manos que siguen al volante sin enredarse, y la marca, el humo y la tierra que dejan las llantas.
import { describe, expect, it } from 'vitest';
import type { CarroEnPista } from '../../../src/taller-motores/manejar/carro';
import { Manos, SITIO } from '../../../src/taller-motores/manejar/manos';
import { ANCHO_M, Pista } from '../../../src/taller-motores/manejar/pista';
import { Rastro, queDeja } from '../../../src/taller-motores/manejar/vista/rastro';

const DT = 1 / 60;

describe('las manos en el volante', () => {
  /** Lleva el volante hasta `a` en `s` segundos y lo deja ahí un segundo; `mira` ve cada cuadro. */
  const girar = (m: Manos, de: number, a: number, s: number, mira?: (giro: number) => void) => {
    for (let i = 1; i <= (s + 1) * 60; i++) {
      const giro = de + (a - de) * Math.min(1, i / (s * 60));
      m.avanzar(DT, giro);
      mira?.(giro);
    }
  };
  it('en una curva normal van pegadas al aro: la izquierda baja cuando el volante gira a la izquierda', () => {
    const m = new Manos();
    girar(m, 0, 0.8, 0.5, (g) => {
      expect(m.manos[0].rad).toBeCloseTo(SITIO - g, 6);
      expect(m.manos[1].rad).toBeCloseTo(SITIO + g, 6);
      expect(m.manos[0].suelta + m.manos[1].suelta).toBe(0);
    });
  });
  it.each([7, -7])('en un giro largo (%d rad) se pasan el volante de una a otra: nunca lo sueltan las dos ni dan la vuelta con él', (giro) => {
    const m = new Manos();
    let pasos = 0;
    let antes = [false, false];
    girar(m, 0, giro, 1.8, () => {
      const aire = m.manos.map((x) => !!x.paso);
      expect(aire[0] && aire[1]).toBe(false);
      for (const x of m.manos) expect(Math.abs(x.rad - SITIO)).toBeLessThan(2.2);
      aire.forEach((v, i) => (pasos += v && !antes[i] ? 1 : 0));
      antes = aire;
    });
    expect(pasos).toBeGreaterThanOrEqual(3);
    // De regreso al centro, las dos acaban en su sitio y con la leva a la mano.
    girar(m, giro, 0, 1.4);
    for (const x of m.manos) expect(x.rad).toBeCloseTo(SITIO, 1);
    expect(m.alcanzaLeva(0) && m.alcanzaLeva(1)).toBe(true);
  });
  it('no salta de un cuadro a otro, ni con el volante más rápido que una mano', () => {
    const m = new Manos();
    let de = m.manos.map((x) => x.rad);
    girar(m, 0, 7, 0.5, () => {
      m.manos.forEach((x, i) => expect(Math.abs(x.rad - de[i]!)).toBeLessThan(0.5));
      de = m.manos.map((x) => x.rad);
    });
  });
});

describe('lo que dejan las llantas', () => {
  it('rodando no dejan nada; raspando pintan, y humo solo cuando la goma se quema', () => {
    expect(queDeja('asfalto', 0.8, 9, 40)).toEqual({ marca: 0, humo: 0, tierra: 0 });
    const poco = queDeja('asfalto', 1.2, 2.4, 20);
    expect(poco.marca).toBeGreaterThan(0.1);
    expect(poco.humo).toBe(0);
    expect(queDeja('asfalto', 2, 10, 20)).toEqual({ marca: 1, humo: 1, tierra: 0 });
  });
  it('en el pasto levantan tierra, más cuanto más corren, y no pintan', () => {
    expect(queDeja('pasto', 0.5, 0, 1).tierra).toBe(0);
    expect(queDeja('pasto', 0.5, 0, 25).tierra).toBeGreaterThan(queDeja('pasto', 0.5, 0, 10).tierra);
    expect(queDeja('pasto', 2, 10, 25)).toMatchObject({ marca: 0, humo: 0 });
  });

  const pista = new Pista();
  const mundo = () => {
    const sobre = (s: number, x: number): [number, number, number] => {
      const p = pista.punto(s);
      return [p.x + Math.cos(p.rumbo) * x, p.y, p.z - Math.sin(p.rumbo) * x];
    };
    return { sobre, terreno: { orilla: sobre }, luz: new Float32Array(Math.round(pista.largoM / pista.cadaM)).fill(1), pista } as unknown as ConstructorParameters<typeof Rastro>[0];
  };
  const carro = (e: Partial<Record<keyof CarroEnPista, unknown>>) =>
    ({ sM: 200, xM: 0, desvia: 0, vMs: 20, ladoMs: 0, rapidezMs: 20, resbalaDelante: 0.5, resbalaAtras: 0.5, arrastraDelanteMs: 0, arrastraAtrasMs: 0, marcha: { tren: { deslizaMs: 0 } }, ...e }) as unknown as CarroEnPista;
  const rodar = (r: Rastro, s: number, e: Parameters<typeof carro>[0], desde = 200) => {
    for (let i = 0; i < s * 60; i++) r.cuadro(DT, carro({ sM: desde + 20 * i * DT, ...e }));
  };
  it('un derrape de atrás pinta dos cintas y echa humo; al parar el derrape, el humo se acaba y la marca se queda', () => {
    const r = new Rastro(mundo());
    rodar(r, 1, {});
    expect(r.cuenta).toEqual({ nubes: 0, marcas: 0, chispas: 0 });
    rodar(r, 1, { resbalaAtras: 2, arrastraAtrasMs: 9 }, 220);
    const { nubes, marcas } = r.cuenta;
    expect(nubes).toBeGreaterThan(50);
    // 20 m con dos llantas, un pedazo cada 0,33 m (un cuadro).
    expect(marcas).toBeGreaterThan(100);
    expect(marcas).toBeLessThan(130);
    rodar(r, 4, {}, 240);
    expect(r.cuenta.nubes).toBe(0);
    expect(r.cuenta.marcas).toBeLessThan(marcas + 4);
    r.soltar();
  });
  it('raspando la baranda salen chispas del costado que toca, más cuanto más rápido, un golpe suelta una ráfaga, y se apagan en menos de un segundo', () => {
    const chispas = (e: Parameters<typeof carro>[0], s = 0.5) => {
      const r = new Rastro(mundo());
      rodar(r, s, { raspa: 0, choque: null, ...e });
      return r;
    };
    expect(chispas({}).cuenta.chispas).toBe(0);
    const [lento, rapido] = [chispas({ raspa: 1, vMs: 8 }), chispas({ raspa: 1, vMs: 30 })];
    expect(rapido.cuenta.chispas).toBeGreaterThan(4 * Math.max(1, lento.cuenta.chispas));
    expect(rapido.cuenta.marcas).toBe(0);
    const golpe = chispas({ choque: { deltaMs: 20, lado: -1 } as CarroEnPista['choque'] }, 1 / 60);
    expect(golpe.cuenta.chispas).toBeGreaterThan(50);
    rodar(golpe, 1, { raspa: 0, choque: null });
    expect(golpe.cuenta.chispas).toBe(0);
  });
  it('con dos llantas en el pasto, solo esas levantan tierra, y con menos calidad hay menos nubes', () => {
    const r = new Rastro(mundo());
    rodar(r, 1, { xM: ANCHO_M / 2 + 1.6 });
    const todas = r.cuenta.nubes;
    expect(todas).toBeGreaterThan(5);
    expect(r.cuenta.marcas).toBe(0);
    r.saltar();
    expect(r.cuenta.nubes).toBe(0);
    r.caben = 60;
    rodar(r, 1, { xM: ANCHO_M / 2 + 1.6 });
    expect(r.cuenta.nubes).toBeLessThan(todas / 2);
  });
  it('al volver a la pista, la marca no cruza de un sitio a otro', () => {
    const r = new Rastro(mundo());
    rodar(r, 0.5, { resbalaAtras: 2, arrastraAtrasMs: 9 });
    const antes = r.cuenta.marcas;
    r.saltar();
    r.cuadro(DT, carro({ sM: 900, resbalaAtras: 2, arrastraAtrasMs: 9 }));
    expect(r.cuenta.marcas).toBe(antes);
  });
});
