// F19 (BL-T19-CAJA, D-177): se reconoce la caja del contrato, sus relaciones, la reversa con un engranaje de paso, y lo que le falta a una casi caja.
import { describe, expect, it } from 'vitest';
import { CATALOGO_F13 } from '../../../src/catalogo';
import { CAJA_ARMADA_EJEMPLO, CAJA_ARMADA_ESPERADA, CASOS_CASI_CAJA_EJEMPLO } from '../../../src/contratos/ejemplos/transmision';
import { REVERSA } from '../../../src/contratos/transmision';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { leerCaja, leerCajaDe } from '../../../src/transmision/caja-armada';
import { cajaDe, conDientes, conPaso, correrCollarin, def } from './ayudas';

const copia = (g: GrafoVehiculo): GrafoVehiculo => structuredClone(g);

describe('leer una caja armada', () => {
  it('la del contrato da lo que tiene que dar', () => {
    const l = leerCaja(CAJA_ARMADA_EJEMPLO, def)!;
    expect({ ...l.caja, marchas: l.caja!.marchas.map((m) => ({ ...m, aguantaNm: null })) }).toEqual(CAJA_ARMADA_ESPERADA);
  });

  it('lo que aguanta sale de `parCajaNm`: 3 881 N·m que entran a 2 : 1', () => {
    const [primera, segunda] = leerCaja(CAJA_ARMADA_EJEMPLO, def)!.caja!.marchas;
    expect(primera!.aguantaNm! / primera!.relacion).toBeCloseTo(3881.25, 1);
    expect(segunda!.aguantaNm! / segunda!.relacion).toBeCloseTo(7762.5, 1);
  });

  it.each([
    [16, 32, 2],
    [24, 24, 1],
    [12, 36, 3],
  ])('%i mueve a %i: %i a 1', (entra, sale, relacion) => {
    const g = conDientes(copia(CAJA_ARMADA_EJEMPLO), { n1: entra, n2: sale });
    expect(leerCaja(g, def)!.caja!.marchas.find((m) => m.engranaje === 'n2')!.relacion).toBeCloseTo(relacion, 4);
  });

  it('las marchas van de la de más fuerza a la de más velocidad, estén donde estén', () => {
    const g = conDientes(copia(CAJA_ARMADA_EJEMPLO), { n1: 24, n2: 24, n3: 12, n4: 36 });
    expect(leerCaja(g, def)!.caja!.marchas.map((m) => [m.marcha, m.engranaje, m.relacion])).toEqual([[1, 'n4', 3], [2, 'n2', 1]]);
  });

  it('poner las piezas y las uniones en otro orden da la misma caja', () => {
    const igual = leerCaja(CAJA_ARMADA_EJEMPLO, def);
    for (let i = 1; i < 11; i++) {
      const g = copia(CAJA_ARMADA_EJEMPLO);
      g.piezas = [...g.piezas.slice(i), ...g.piezas.slice(0, i)];
      g.uniones = [...g.uniones.slice(i).reverse(), ...g.uniones.slice(0, i)];
      expect(leerCaja(g, def)).toEqual(igual);
    }
  });

  it('el collarín corrido pone la marcha de ese lado; a medio camino, neutro', () => {
    const puesta = (dz: number) => cajaDe(correrCollarin(CAJA_ARMADA_EJEMPLO, dz)).caja.marchas.find((m) => m.puesta)?.marcha ?? 0;
    expect([puesta(0.025), puesta(0), puesta(-0.025), puesta(0.012)]).toEqual([1, 0, 2, 0]);
  });

  it('un engranaje de paso da vuelta el giro: es la reversa', () => {
    const { caja } = cajaDe(conPaso());
    expect(caja.marchas.map((m) => m.marcha)).toEqual([1, REVERSA]);
    expect(caja.marchas[1]).toMatchObject({ engranaje: 'n4', relacion: 2 });
  });

  it.each(CASOS_CASI_CAJA_EJEMPLO)('casi una caja: $nombre', ({ grafo, casi }) => {
    expect(leerCaja(grafo, def)).toEqual({ casi });
  });

  it('casi una caja: sin collarín, con él suelto, sin la brida de entrada y sin engranajes al lado', () => {
    const sin = (uid: string) => ({ ...CAJA_ARMADA_EJEMPLO, piezas: CAJA_ARMADA_EJEMPLO.piezas.filter((p) => p.uid !== uid), uniones: CAJA_ARMADA_EJEMPLO.uniones.filter((u) => u.a.pieza !== uid && u.b.pieza !== uid) });
    expect(leerCaja(sin('o1'), def)).toEqual({ casi: { codigo: 'falta-collarin', pieza: 'e2', arreglo: { que: 'poner', tipo: 'collarin', eje: 'e2' } } });
    expect(leerCaja(sin('f1'), def)).toEqual({ casi: { codigo: 'falta-brida-entrada', pieza: 'e1', arreglo: { que: 'poner', tipo: 'brida-chica', eje: 'e1' } } });
    const suelto = copia(CAJA_ARMADA_EJEMPLO);
    const u = suelto.uniones.find((x) => x.uid === 'u9')!;
    Object.assign(u, { tipo: 'bisagra', ancla: [0.075, 0.5, 0], eje: [0, 0, 1] });
    delete u.conector!.fijoAlEje;
    expect(leerCaja(suelto, def)).toEqual({ casi: { codigo: 'collarin-suelto', pieza: 'o1', arreglo: { que: 'fijar', union: 'u9' } } });
    const solo = { ...CAJA_ARMADA_EJEMPLO, uniones: CAJA_ARMADA_EJEMPLO.uniones.filter((x) => x.tipo !== 'engranaje') };
    expect(leerCaja(solo, def)).toEqual({ casi: { codigo: 'sin-marchas', pieza: 'o1', arreglo: null } });
  });

  it('un segundo collarín no la cuelga: vale el que cambia marchas y se cuenta el otro', () => {
    const g = copia(CAJA_ARMADA_EJEMPLO);
    g.piezas.push({ ...g.piezas.find((p) => p.uid === 'o1')!, uid: 'a0', posicion: [-0.075, 0.5, 0] });
    g.uniones.push({ ...structuredClone(g.uniones.find((x) => x.uid === 'u9')!), uid: 'u20', a: { pieza: 'a0', punto: 'z+' }, b: { pieza: 'e1', punto: 'x+' } });
    expect(leerCajaDe(g, def, null)!.datos).toMatchObject({ otrosCollarines: 1, caja: { collarin: 'o1' } });
  });

  it('un vehículo sin collarín ni brida no se mira, y lo ya leído no se repite', () => {
    expect(leerCaja({ ...CAJA_ARMADA_EJEMPLO, piezas: CAJA_ARMADA_EJEMPLO.piezas.filter((p) => !['o1', 'f1', 'f2'].includes(p.uid)) }, def)).toBeNull();
    expect(leerCajaDe(CAJA_ARMADA_EJEMPLO, def, null)).toBe(leerCajaDe(CAJA_ARMADA_EJEMPLO, def, null));
    expect(CATALOGO_F13.piezas.map((p) => p.id)).toContain('collarin');
  });
});
