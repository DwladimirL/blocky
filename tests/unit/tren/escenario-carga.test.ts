// Escenario `carga` (`?escenario=carga`): una cuesta donde se nota cuánto empuja el tren motriz. El camión de dos motores la sube; el de uno no.
import { beforeAll, describe, expect, it } from 'vitest';
import { camionDeReferencia } from '../../../src/mundo/camion-referencia';
import { CARGA, escenarioPorId } from '../../../src/mundo/escenarios';
import { Banco, iniciarRapier } from './ayudas';

beforeAll(async () => {
  await iniciarRapier();
});

/** La altura más alta del centro del camión en `segundos` a fondo desde el arranque. */
function alturaMaxima(motores: 1 | 2, segundos: number): number {
  const b = new Banco(camionDeReferencia({ motores }), CARGA);
  b.correr(60, {});
  let ymax = -Infinity;
  b.correr(60 * segundos, { acelerar: 1 }, () => {
    ymax = Math.max(ymax, b.posicion.y);
  });
  b.liberar();
  return ymax;
}

describe('escenario de carga', () => {
  it('se elige con `?escenario=carga` y trae una cuesta de 14° con su meseta', () => {
    expect(escenarioPorId('carga')).toBe(CARGA);
    expect(escenarioPorId('no-existe').id).not.toBe('carga');
    const cuesta = CARGA.geometria.find((e) => e.id === 'cuesta')!;
    expect(cuesta.rotacion[0]).toBe(-14);
    const meseta = CARGA.geometria.find((e) => e.id === 'meseta')!;
    // La cara de arriba de la meseta está a la altura a la que llega la cuesta: 30 m × sen 14° ≈ 7,26 m.
    expect(meseta.posicion[1] + meseta.medidas[1] / 2).toBeCloseTo(30 * Math.sin((14 * Math.PI) / 180), 1);
  });

  it('el camión de dos motores sube la cuesta hasta la meseta (a 7 m de altura) y el de un motor no pasa de la mitad', () => {
    const dos = alturaMaxima(2, 8);
    const uno = alturaMaxima(1, 20);
    // eslint-disable-next-line no-console
    console.log(`altura máxima en la cuesta: 2 motores ${dos.toFixed(2)} m, 1 motor ${uno.toFixed(2)} m`);
    expect(dos).toBeGreaterThan(6.5);
    expect(uno).toBeLessThan(5);
  });
});
