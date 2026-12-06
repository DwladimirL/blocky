// BL-T9-VIA (D21, criterio 3 de F9): con el eje a 0,5 la locomotora de ejemplo no arrancaba en la rampa del 12,5 % del óvalo y no salía «Falta fuerza».
// Causa raíz: el acelerador se aplicaba dos veces. El par de los motores ya llega escalado por lo que pide el acelerador (`demandaW / consumoW`, en la física)
// y cada rueda volvía a multiplicar por su mando: la fuerza en el riel era el eje al cuadrado (0,5 → 25 %: 333 N, y la rampa pide ≈ 525 N).
// Arreglo (src/fisica/simulacion.ts, `compensacionAcelerador`): la fuerza queda lineal con el eje (0,5 → 667 N) y la locomotora sube. A fondo nada cambia.
// El eje táctil es lineal (src/entrada/controles-tactiles.ts, `leerJoystick`, sin curva): no es la causa.
import { beforeAll, describe, expect, it } from 'vitest';
import { LOCOMOTORA_EJEMPLO, OVALO_EJEMPLO } from '../../../src/contratos/ejemplos';
import { compensacionAcelerador } from '../../../src/fisica/simulacion';
import { leerJoystick } from '../../../src/entrada/controles-tactiles';
import { traccionMaxRielN, datosTrenVia } from '../../../src/stats/tren-via';
import { def, encadenar, escenarioCon, iniciarRapier, Tren } from '../via-f8/ayudas';

beforeAll(async () => {
  await iniciarRapier();
});

/** La tracción en el riel en los primeros pasos desde parado, en llano, con el eje dado. */
function traccionArrancando(eje: number): number {
  const recta = encadenar('recta', [{ tipo: 'recto', largoM: 20 }]);
  const t = new Tren(LOCOMOTORA_EJEMPLO, escenarioCon(recta, [0, 0, 10]));
  t.correr(30, { acelerar: eje });
  const n = t.estadoTren!.traccionN;
  t.liberar();
  return n;
}

describe('D21: el acelerador a medias', () => {
  it('el eje táctil es lineal: el dedo a media base da 0,5 (fuera de la zona muerta)', () => {
    expect(leerJoystick(0, -50, 100).acelerar).toBeCloseTo(0.5, 6);
    expect(leerJoystick(0, -25, 100).acelerar).toBeCloseTo(0.25, 6);
  });

  it('la compensación deshace la primera escala solo cuando hay acelerador; a fondo y sin acelerador vale 1', () => {
    expect(compensacionAcelerador(0.5, 0.5)).toBeCloseTo(2, 9);
    expect(compensacionAcelerador(1, 1)).toBe(1);
    expect(compensacionAcelerador(0.6, 0)).toBe(1);
    expect(compensacionAcelerador(0, 0)).toBe(1);
  });

  it('la tracción en el riel es lineal con el eje (antes iba con su cuadrado: 0,5 → 25 %)', () => {
    const fondo = traccionArrancando(1);
    const maxima = traccionMaxRielN(datosTrenVia(LOCOMOTORA_EJEMPLO, def)).valor!;
    expect(fondo).toBeCloseTo(maxima, 0);
    for (const eje of [0.25, 0.5, 0.75]) {
      const f = traccionArrancando(eje);
      expect(f / fondo).toBeCloseTo(eje, 2);
    }
  });

  it('con el eje a 0,5 la locomotora de ejemplo sube la rampa del 12,5 % del óvalo desde parada', () => {
    const t = new Tren(LOCOMOTORA_EJEMPLO, escenarioCon(OVALO_EJEMPLO));
    const tramos: string[] = [];
    t.correr(60 * 8, { acelerar: 0.5 }, () => tramos.push(t.guias[0]!.tramo ?? ''));
    t.liberar();
    // Empieza en la cuesta «a» y llega al recto de arriba «b» (antes se quedaba en «a» entre 1,1 y 1,5 m, a 0,2–0,9 km/h).
    expect(tramos[0]).toBe('a');
    expect(tramos).toContain('b');
    expect(t.avisos).not.toContain('fuera-de-via');
  });
});
