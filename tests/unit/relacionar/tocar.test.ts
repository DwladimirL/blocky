// F22 (D-187, `RelacionesPosicion.md` § Cómo funciona 3 y 4): qué se toca bajo el dedo, en qué orden y qué recorre Tab.
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../../../src/contratos/comunes';
import type { PiezaColocada } from '../../../src/contratos/vehiculo';
import { esculpidoActual } from '../../../src/editor/esculpir';
import { nombreDeReferencia, tocables, tocablesALaVista } from '../../../src/editor/relacionar';
import { conPistonSuelto, def, eje, escalado, grafo, pieza, rayo, ref, U } from './ayudas';

const ARRIBA: Vec3 = [0, 3, 0];

describe('lo que se toca en cada pieza', () => {
  it.each([
    ['bloque', 'cara'],
    ['rueda', 'cara'],
    ['engranaje-chico', 'eje'],
    ['viga', 'eje'],
    ['viga-chica', 'cara'],
  ])('%s, en medio de su cara más grande: %s', (tipo, clase) => {
    const g = grafo([pieza('a', tipo, [0, 0, 0], )]);
    const cara = ref(g, 'a', 'cara');
    const de = cara.punto.clone().addScaledVector(cara.direccion!, 1);
    expect(tocables(g, def, rayo(de.toArray(), cara.punto.toArray()))[0]!.clase).toBe(clase);
  });

  it('una pared redonda da su eje, la boca de un agujero da el del agujero, y la cara plana de al lado, la cara', () => {
    const g = conPistonSuelto();
    const [x, y, z] = [0.3, 0.6, 0.1];
    const piston = tocables(g, def, rayo([x, y, 2], [x, y, z]));
    expect(piston[0]!.ref).toMatchObject({ pieza: U.piston, clase: 'eje', conector: 'costado' });
    const bloque = tocables(g, def, rayo([0.01, 3, 0.01], [0.01, 0, 0.01]));
    expect(bloque[0]!.ref).toMatchObject({ pieza: U.bloque, clase: 'eje', conector: 'cilindro' });
    const borde = tocables(g, def, rayo([0.045, 3, 0.01], [0.045, 0, 0.01]))[0]!;
    expect(borde.ref).toMatchObject({ pieza: U.bloque, clase: 'cara' });
    expect(nombreDeReferencia(g, def, borde.ref)).toMatch(/^Cara de arriba · /);
  });

  it('por el costado del pistón se llega a su bulón: por la punta, primero; por el centro, con «Lo de atrás»', () => {
    // Parado: el bulón va a lo largo de X.
    const g = conPistonSuelto([0.3, 0.6, 0.1], [0, 0, 0]);
    expect(tocables(g, def, rayo([2, 0.6, 0.1], [0.3, 0.6, 0.1]))[0]!.ref.conector).toBe('bulon');
    // En diagonal también, aunque la punta queda 5 mm hundida.
    expect(tocables(g, def, rayo([0.6, 1.06, 0.4], [0.325, 0.6, 0.1]))[0]!.ref.conector).toBe('bulon');
    expect(tocables(g, def, rayo([0.3, 0.6, 2], [0.3, 0.6, 0.1])).map((t) => t.ref.conector).slice(0, 2)).toEqual(['costado', 'bulon']);
  });

  it('una pieza esculpida: sus caras de hoy, también la inclinada', () => {
    const base = grafo([pieza('a', 'bloque', [0, 0, 0])]);
    const esculpido = structuredClone(esculpidoActual(base, def, 'a')!);
    // Las esquinas de arriba de adelante bajan: la cara de arriba queda en rampa.
    for (const p of esculpido.puntos) if (p.posicion[1] > 0 && p.posicion[2] > 0) p.posicion[1] -= 0.2;
    const g = grafo([{ ...base.piezas[0]!, esculpido }]);
    const t = tocables(g, def, rayo([0.02, 3, 0.03], [0.02, 0, 0.03]))[0]!;
    expect(t.clase).toBe('cara');
    expect(t.direccion!.y).toBeLessThan(0.95);
    expect(t.direccion!.z).toBeGreaterThan(0.3);
  });

  it('nada: el aire, una pieza oculta y lo que se llevó el corte', () => {
    const g = grafo([pieza('a', 'bloque', [0, 0, 0]), pieza('b', 'bloque', [0, -1, 0])]);
    expect(tocables(g, def, rayo([5, 3, 0], [5, 0, 0]))).toEqual([]);
    expect(tocables(g, def, rayo(ARRIBA, [0, 0, 0]), { oculta: (u) => u === 'a' })[0]!.ref.pieza).toBe('b');
    expect(tocables(g, def, rayo(ARRIBA, [0, 0, 0]), { cortado: (p) => p.y > 0 }).every((t) => t.ref.pieza === 'b')).toBe(true);
  });
});

describe('qué gana bajo el dedo', () => {
  it('lo macizo antes que lo transparente; lo de atrás sigue en la lista, marcado', () => {
    const g = grafo([pieza('a', 'bloque', [0, 0, 0]), pieza('b', 'bloque', [0, -1, 0])]);
    expect(tocables(g, def, rayo(ARRIBA, [0, 0, 0])).map((t) => [t.ref.pieza, t.atras])).toEqual([['a', false], ['b', true]]);
    expect(tocables(g, def, rayo(ARRIBA, [0, 0, 0]), { transparente: (u) => u === 'a' }).map((t) => t.ref.pieza)).toEqual(['b', 'a']);
  });

  it('con el bulón tocado, el agujero vacío de la biela gana al cilindro por el que se ve; con el costado, gana el cilindro', () => {
    const g = conPistonSuelto();
    const r = rayo([0.002, 3, 0.002], [0.002, 0, 0.002]);
    expect(tocables(g, def, r)[0]!.ref.conector).toBe('cilindro');
    expect(tocables(g, def, r, { conRedondo: eje(g, U.piston, 'bulon') })[0]!.ref).toMatchObject({ pieza: U.biela, conector: 'cabeza' });
    // De lado, por la boca del cilindro, sin que el rayo llegue al agujero.
    const deLado = tocables(g, def, rayo([0.31, 1.26, 0.29], [0, 0.7, 0]), { conRedondo: eje(g, U.piston, 'bulon') });
    expect(deLado.slice(0, 2).map((t) => t.ref.conector)).toEqual(['cabeza', 'cilindro']);
    expect(tocables(g, def, r, { conRedondo: eje(g, U.piston, 'costado') })[0]!.ref.conector).toBe('cilindro');
  });

  it('un agujero ya ocupado no gana', () => {
    // Por el canto de la viga: el agujero va de lado a lado por debajo.
    const g = (piezas: PiezaColocada[]) => grafo([pieza('v', 'viga-chica', [0, 0, 0]), pieza('m', 'eje-chico', [1, 0, 0]), ...piezas]);
    const porElAgujero = (x: PiezaColocada[]) => tocables(g(x), def, rayo([0.025, 3, 0], [0.025, 0, 0]), { conRedondo: eje(g(x), 'm', 'eje') })[0]!.ref.conector;
    expect(porElAgujero([])).toBe('agujero-2');
    expect(porElAgujero([pieza('e', 'eje-chico', [0.025, 0, 0], { rotacion: [0, 90, 0] })])).toBeUndefined();
  });
});

describe('Tab', () => {
  const todo = () => true;
  it('recorre lo que se ve, del más cercano a la cámara al más lejano, y deja lo tapado para el final', () => {
    const g = grafo([pieza('a', 'bloque', [0, 0, 0]), pieza('b', 'bloque', [0, 0, -2])]);
    const l = tocablesALaVista(g, def, new Vector3(0, 0.6, 3), todo);
    expect(l).toHaveLength(12);
    const vistos = l.filter((t) => !t.atras);
    expect(vistos.map((t) => t.ref.pieza)).toEqual(['a', 'a', 'b']);
    expect(vistos[0]!.direccion!.z).toBe(1);
    expect(l.findIndex((t) => t.atras)).toBe(vistos.length);
  });

  it('solo lo que está en pantalla', () => {
    const g = grafo([pieza('a', 'bloque', [0, 0, 0]), pieza('b', 'viga', [5, 0, 0], escalado([1, 1, 1]))]);
    expect(tocablesALaVista(g, def, new Vector3(0, 0, 3), (p) => p.x < 1).every((t) => t.ref.pieza === 'a')).toBe(true);
  });

  it('desde arriba, la biela se ve por el cilindro', () => {
    const g = conPistonSuelto();
    const l = tocablesALaVista(g, def, new Vector3(0, 3, 0.01), todo);
    expect(l.find((t) => t.ref.conector === 'cabeza')!.atras).toBe(false);
  });
});
