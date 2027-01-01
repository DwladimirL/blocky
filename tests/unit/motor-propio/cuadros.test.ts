// F24: lo que leen el sonido y el dibujo en cada cuadro, y el grafo que se pone al día sin tocar el guardado.
import { beforeEach, describe, expect, it } from 'vitest';
import { EstadosDeCuadro } from '../../../src/arranque/motor-propio';
import type { EstadoMotorPropio } from '../../../src/contratos/motor-propio';
import { grafoAlDia, usarCodigoMotorPropio } from '../../../src/motor-propio/puerto';
import { carroCon, conCodigo, copiaDe, fabrica, UID } from './ayuda';

beforeEach(conCodigo);

describe('EstadosDeCuadro', () => {
  const e = { pieza: UID, rpm: 3000, sucesos: ['cambio-sube'] } as unknown as EstadoMotorPropio;
  const prueba = { tomarMotoresPropios: () => [e] };

  it('en pausa o en la repetición sigue igual, sin repetir sucesos; fuera de la prueba, vacío', () => {
    const c = new EstadosDeCuadro();
    c.poner(prueba, false);
    expect(c.estados).toEqual([e]);
    c.poner(prueba, true);
    expect(c.estados).toEqual([{ ...e, sucesos: [] }]);
    const quietos = c.estados;
    c.poner(prueba, true);
    expect(c.estados).toBe(quietos);
    c.poner(null, false);
    expect(c.estados).toEqual([]);
  });
});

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
