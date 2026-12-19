// BL-T11-CSG (D-95, criterio 13 de F11): unir e intersecar en el CSG propio, con la resta revisada. Volúmenes contra el cálculo a mano (1 %).
import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../../../src/contratos/comunes';
import { MOTIVO_PARTE_EN_DOS } from '../../../src/contratos/malla';
import {
  intersecar,
  intersecarSinRevisar,
  poligono,
  restar,
  restarRevisado,
  revisarSolido,
  solidoCaja,
  solidoCilindro,
  unir,
  unirSinRevisar,
  volumenPoligonos,
  type Poligono,
  type ResultadoBooleana,
} from '../../../src/catalogo/parametricas/csg';

const cerca = (real: number, esperado: number) => expect(Math.abs(real - esperado) / esperado).toBeLessThan(0.01);
const caja = (c: Vec3, lado = 1) => solidoCaja(c, [lado, lado, lado]);

function vale(r: ResultadoBooleana): {
  poligonos: Poligono[];
  volumen: number;
} {
  if (!r.ok) throw new Error(`no se aplica: ${r.motivo}`);
  const rev = revisarSolido(r.poligonos);
  expect(rev.cerrado).toBe(true);
  expect(rev.cruzado).toBe(false);
  expect(rev.cuerpos).toBe(1);
  expect(rev.volumen).toBeGreaterThan(0);
  return r;
}

describe('dos cajas que se cruzan', () => {
  const a = caja([0, 0, 0]);
  const b = caja([0.5, 0.5, 0.5]);
  it('unir: 1 + 1 − 0,5³ = 1,875 m³', () => cerca(vale(unir(a, b)).volumen, 1.875));
  it('intersecar: 0,5³ = 0,125 m³', () => cerca(vale(intersecar(a, b)).volumen, 0.125));
  it('restar revisada: 1 − 0,125 = 0,875 m³', () => cerca(vale(restarRevisado(a, b)).volumen, 0.875));
  it('es conmutativa en volumen', () => {
    cerca(vale(unir(b, a)).volumen, 1.875);
    cerca(vale(intersecar(b, a)).volumen, 0.125);
  });
  it('no toca las entradas', () => {
    const antes = JSON.stringify([a, b]);
    unir(a, b);
    intersecar(a, b);
    expect(JSON.stringify([a, b])).toBe(antes);
  });
});

describe('una dentro de otra', () => {
  const grande = caja([0, 0, 0], 2);
  const chica = caja([0.2, -0.1, 0.3], 0.5);
  it('unir da la grande: 8 m³', () => cerca(vale(unir(grande, chica)).volumen, 8));
  it('unir al revés también', () => cerca(vale(unir(chica, grande)).volumen, 8));
  it('intersecar da la chica: 0,125 m³', () => cerca(vale(intersecar(grande, chica)).volumen, 0.125));
  it('restar la chica deja un hueco interior cerrado: una pieza (la pared del hueco no es otro cuerpo), 7,875 m³', () => {
    const r = revisarSolido(restar(grande, chica));
    expect(r).toMatchObject({ cerrado: true, cruzado: false, cuerpos: 1 });
    cerca(r.volumen, 7.875);
    cerca(vale(restarRevisado(grande, chica)).volumen, 7.875);
  });
});

describe('dos cajas que solo se tocan por una cara', () => {
  const a = caja([0, 0, 0]);
  const b = caja([1, 0, 0]);
  it('unir: un solo cuerpo de 2 m³', () => cerca(vale(unir(a, b)).volumen, 2));
  it('intersecar: no se aplica, no-cabe', () => {
    const r = intersecar(a, b);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.codigo).toBe('no-cabe');
  });
  it('unir con la cara a medias (escalón): 1 + 0,5³ = 1,125 m³', () => cerca(vale(unir(a, caja([0.75, 0.2, 0.1], 0.5))).volumen, 1.125));
});

describe('dos cajas que no se tocan', () => {
  const a = caja([0, 0, 0]);
  const b = caja([3, 0, 0]);
  it('intersecar: no-cabe', () => {
    const r = intersecar(a, b);
    expect(r).toMatchObject({ ok: false, codigo: 'no-cabe' });
    expect(intersecarSinRevisar(a, b)).toHaveLength(0);
  });
  it('unir: no se aplica (dos cuerpos), se-cruza', () => {
    const r = unir(a, b);
    expect(r).toMatchObject({ ok: false, codigo: 'se-cruza' });
    expect(revisarSolido(unirSinRevisar(a, b)).cuerpos).toBe(2);
  });
});

describe('cilindro y caja', () => {
  // Caja 1 × 0,5 × 1 (0,5 m³); cilindro r 0,2 m, largo 1 m en Y, centrado: dentro de la caja va 0,5 m de su largo.
  const c = solidoCaja([0, 0, 0], [1, 0.5, 1]);
  const cil = solidoCilindro([0, 0, 0], 0.2, 1, 'y');
  const dentro = Math.PI * 0.2 ** 2 * 0.5;
  it('unir: 0,5 + π·0,04·0,5 = 0,5628 m³', () => cerca(vale(unir(c, cil)).volumen, 0.5 + dentro));
  it('intersecar: π·0,04·0,5 = 0,0628 m³', () => cerca(vale(intersecar(c, cil)).volumen, dentro));
  it('cilindro de lado (eje X) que sale por dos caras: intersecar = π·0,01·1', () =>
    cerca(vale(intersecar(c, solidoCilindro([0, 0, 0], 0.1, 3, 'x'))).volumen, Math.PI * 0.01));
  it('restar el cilindro (agujero pasante) sigue en una pieza: 0,5 − 0,0628', () => cerca(vale(restarRevisado(c, cil)).volumen, 0.5 - dentro));
});

describe('resta e intersección que parten en dos', () => {
  const barra = solidoCaja([0, 0, 0], [2, 0.5, 0.5]);
  const tajo = solidoCaja([0, 0, 0], [0.2, 2, 2]);
  it('restar un tajo que atraviesa: parte-en-dos con el motivo del contrato', () => {
    const r = restarRevisado(barra, tajo);
    expect(r).toEqual({
      ok: false,
      motivo: MOTIVO_PARTE_EN_DOS,
      codigo: 'parte-en-dos',
    });
    // Sin revisar, la resta de siempre da los dos trozos: 2 × 0,9 × 0,25 = 0,45 m³.
    cerca(volumenPoligonos(restar(barra, tajo)), 0.45);
  });
  it('intersecar una U con una barra que cruza sus dos brazos: parte-en-dos', () => {
    const u = restar(solidoCaja([0, 0, 0], [1, 1, 0.5]), solidoCaja([0, 0.25, 0], [0.5, 1, 1]));
    cerca(volumenPoligonos(u), 0.5 - 0.5 * 0.75 * 0.5);
    const r = intersecar(u, solidoCaja([0, 0.25, 0], [2, 0.2, 0.2]));
    expect(r).toMatchObject({ ok: false, codigo: 'parte-en-dos' });
  });
  it('restar todo: no se aplica', () => {
    const r = restarRevisado(caja([0, 0, 0], 0.5), caja([0, 0, 0], 2));
    expect(r.ok).toBe(false);
  });
});

describe('revisarSolido', () => {
  it('una caja: cerrada, un cuerpo, sin cruces, 1 m³, 12 triángulos', () => {
    expect(revisarSolido(caja([0, 0, 0]))).toEqual({
      cerrado: true,
      largoAbierto: 0,
      cuerpos: 1,
      cruzado: false,
      volumen: expect.closeTo(1, 9),
      triangulos: 12,
    });
  });
  it('una caja sin su tapa: abierta', () => {
    expect(revisarSolido(caja([0, 0, 0]).slice(1)).cerrado).toBe(false);
  });
  it('dos cajas superpuestas sin operar: se cruzan', () => {
    expect(revisarSolido([...caja([0, 0, 0]), ...caja([0.5, 0.5, 0.5])]).cruzado).toBe(true);
  });
  it('tolera uniones en T (una cara partida contra una entera)', () => {
    // Caja cuya cara +X está partida en dos: las aristas de las caras vecinas tienen un vértice en medio.
    const ps = caja([0, 0, 0]).filter((p) => !(p.n[0] > 0.9));
    const x = 0.5;
    const a = poligono([
      [x, -0.5, -0.5],
      [x, 0.5, -0.5],
      [x, 0.5, 0],
      [x, -0.5, 0],
    ]);
    const b = poligono([
      [x, -0.5, 0],
      [x, 0.5, 0],
      [x, 0.5, 0.5],
      [x, -0.5, 0.5],
    ]);
    expect(a!.n[0]).toBeGreaterThan(0.9);
    const r = revisarSolido([...ps, a!, b!]);
    expect(r.cerrado).toBe(true);
    expect(r.cuerpos).toBe(1);
  });
});
