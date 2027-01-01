// F24: el grafo que se pone al día sin tocar el guardado.
import { beforeEach, describe, expect, it } from 'vitest';
import { grafoAlDia, usarCodigoMotorPropio } from '../../../src/motor-propio/puerto';
import { carroCon, conCodigo, copiaDe, fabrica, UID } from './ayuda';

beforeEach(conCodigo);

describe('grafoAlDia', () => {
  it('no escribe el grafo que recibe y devuelve siempre el mismo', () => {
    const g = carroCon({ ...copiaDe(fabrica('v8-cruzado')), masaKg: 1 });
    const antes = JSON.stringify(g);
    const a = grafoAlDia(g);
    expect(grafoAlDia(g)).toBe(a);
    expect(JSON.stringify(g)).toBe(antes);
    expect(a.piezas.find((p) => p.uid === UID)!.motorPropio!.masaKg).toBeGreaterThan(50);
  });
  it('sin motor propio, o sin su código, es el mismo grafo', () => {
    const g = carroCon({ ...copiaDe(fabrica('v8-cruzado')), masaKg: 1 });
    const sin = { ...g, piezas: g.piezas.filter((p) => p.uid !== UID) };
    expect(grafoAlDia(sin)).toBe(sin);
    usarCodigoMotorPropio(null);
    expect(grafoAlDia(g)).toBe(g);
  });
});
