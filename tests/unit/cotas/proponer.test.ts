// BL-T23-COTAS-LOGICA · D-187: lo que se ofrece al tocar una cosa o dos, sin escribir un número.
import { describe, expect, it } from 'vitest';
import { ponerCota, proponer } from '../../../src/catalogo/malla/cotas';
import type { ParteDibujo } from '../../../src/contratos/rasgos';
import { bien, borde, caja, centro, circulo, con, cota, DER, dibujo, esquina, IZQ, lado } from './comun';

const D = dibujo(circulo('a', 30, [-90, 0.4]), circulo('b', 30.3, [80, 0]), caja('r', 200, 80, [0, 60]), caja('q', 60, 40, [150, -80], 20));
const tipos = (a: ParteDibujo, b?: ParteDibujo, d = D) => proponer(d, a, b).map((p) => p.tipo);

describe('qué se ofrece', () => {
  it('una cosa: su medida', () => {
    expect(tipos(borde('a'))).toEqual(['radio', 'centrado']);
    expect(tipos(centro('a'))).toEqual(['radio', 'centrado']);
    expect(tipos(lado('r', 0))).toEqual(['largo']);
    expect(proponer(D, lado('r', 0))[0]!.cotas[0]!.valor).toBe(200);
    expect(tipos(esquina('r', 0))).toEqual([]);
    expect(tipos(IZQ)).toEqual([]);
  });
  it('dos círculos: primero lo que ya casi se cumple, y con cuánto le falta', () => {
    const p = proponer(D, centro('a'), centro('b'));
    expect(p.slice(0, 2).map((x) => [x.tipo, x.casi])).toEqual([['igual', true], ['alineado', true]]);
    expect(p[1]!.cotas[0]!.eje).toBe('u');
    expect(p[1]!.faltaMm).toBeCloseTo(0.4, 6);
    expect(p.slice(2).every((x) => !x.casi)).toBe(true);
    expect(p[2]!.tipo).toBe('distancia');
    expect(new Set(p.map((x) => x.tipo))).toEqual(new Set(['igual', 'alineado', 'distancia', 'espejo', 'centrado', 'tangente']));
  });
  it('dos rectángulos enteros se igualan en ancho y alto a la vez', () => {
    const p = proponer(D, centro('q'), centro('r')).find((x) => x.tipo === 'igual')!;
    expect(p.cotas).toHaveLength(2);
    expect(con(D, ...p.cotas).rasgos.find((r) => r.id === 'q')!.forma).toMatchObject({ anchoMm: 200, altoMm: 80 });
  });
  it('un círculo y un borde, de la forma o de la cara, en cualquier orden', () => {
    expect(tipos(centro('a'), lado('r', 0))[0]).toBe('distancia');
    expect(tipos(centro('a'), lado('r', 0))).toContain('tangente');
    expect(proponer(D, IZQ, centro('a'))).toEqual(proponer(D, centro('a'), IZQ));
    expect(proponer(D, IZQ, centro('a'))[0]!.cotas[0]).toMatchObject({ tipo: 'distancia', valor: 160 });
  });
  it('dos lados: sin distancia si no son paralelos', () => {
    expect(tipos(lado('r', 1), DER)).toContain('distancia');
    expect(tipos(lado('q', 1), DER)).not.toContain('distancia');
    expect(tipos(lado('q', 1), DER)).toContain('angulo');
  });
  it('lo que ya está dicho no se vuelve a ofrecer, y todo lo que se ofrece se puede poner', () => {
    const d = con(D, { tipo: 'igual', a: borde('a'), b: borde('b') }, { tipo: 'alineado', a: centro('a'), b: centro('b') });
    const t = proponer(d, centro('a'), centro('b'));
    expect(t.map((x) => x.tipo)).not.toContain('igual');
    expect(t.filter((x) => x.tipo === 'alineado').map((x) => x.cotas[0]!.eje)).toEqual(['v']);
    for (const p of [...t, ...proponer(d, lado('r', 0), centro('a')), ...proponer(d, lado('r', 0), lado('q', 0))])
      for (const c of p.cotas) {
        const r = bien(ponerCota(d, cota(c)));
        if (c.valor !== undefined) expect(r.rasgos.map((x) => [x.centroMm, x.forma]), p.tipo).toEqual(d.rasgos.map((x) => [x.centroMm, x.forma]));
      }
  });
});
