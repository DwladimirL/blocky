// BL-T4-ACTUADORES · criterio 3 de F4: el arrastre de una aleta usa la orientación real de su cuerpo en cada paso, también en un vehículo de tierra:
// un alerón desplegado frena de verdad. Prueba numérica con el carro de referencia y una aleta sobre una bisagra con motor.
import { beforeAll, describe, expect, it } from 'vitest';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { carroCon, fija, iniciarRapier, Mesa } from './ayudas';

const VELOCIDAD_INICIAL = 30; // m/s

/** El carro con un alerón: una aleta de 0,5 × 0,5 m detrás de una bisagra con motor de eje X; plegada (0°) queda de canto al aire, desplegada (80°) de cara. */
function carroConAleron(): GrafoVehiculo {
  return carroCon(
    [
      { uid: 'a1', tipo: 'bisagra-motor', posicion: [-0.25, 0.625, -0.5], rotacion: [0, 0, -90], enGrilla: true, actuador: { grupo: 2, modo: 'alternar', reposo: 0, activo: 80 } },
      { uid: 'f1', tipo: 'aleta', posicion: [-0.25, 0.625, -0.875], rotacion: [90, 0, 90], enGrilla: true },
    ],
    [fija('ua1', 'b6', 'y+', 'a1', 'base'), fija('ua2', 'a1', 'salida', 'f1', 'x-')],
    [{ uid: 'cb1', desde: 'e1', hasta: 'a1' }],
  );
}

/** Metros que recorre el carro, sin acelerar, desde 30 m/s hasta bajar a 15 m/s con la bisagra del alerón en `objetivo`, y el estado de la bisagra al final. */
function metrosHastaLaMitad(objetivo: number): { metros: number; segundos: number; posicion: number } {
  const m = new Mesa(carroConAleron());
  m.correr(60);
  m.correr(120, { a1: objetivo });
  m.sim.fijarVelocidad([0, 0, VELOCIDAD_INICIAL]);
  let metros = 0;
  let pasos = 0;
  while (pasos < 6000) {
    m.paso({ a1: objetivo });
    pasos++;
    const v = m.cuerpoDe('b1').velocidadLineal;
    const rapidez = Math.hypot(v[0], v[1], v[2]);
    metros += rapidez / 60;
    if (rapidez < VELOCIDAD_INICIAL / 2) break;
  }
  const posicion = m.actuador('a1').posicion;
  m.liberar();
  return { metros, segundos: pasos / 60, posicion };
}

describe('alerón sobre bisagra con motor', () => {
  beforeAll(async () => {
    await iniciarRapier();
  });

  it('desplegado frena mucho más que plegado: los metros hasta bajar a la mitad de la velocidad se acortan', () => {
    const plegado = metrosHastaLaMitad(0);
    const desplegado = metrosHastaLaMitad(80);
    console.log(`alerón · metros hasta la mitad desde ${VELOCIDAD_INICIAL} m/s: plegado ${plegado.metros.toFixed(1)} m (${plegado.segundos.toFixed(1)} s), desplegado ${desplegado.metros.toFixed(1)} m (${desplegado.segundos.toFixed(1)} s)`);
    expect(Math.abs(plegado.posicion)).toBeLessThan(1);
    expect(desplegado.posicion).toBeGreaterThan(79);
    expect(plegado.metros).toBeGreaterThan(150);
    expect(desplegado.metros).toBeLessThan(plegado.metros * 0.85); // al menos un 15 % menos de recorrido
    expect(desplegado.segundos).toBeLessThan(plegado.segundos);
  });

  it('a medio camino frena a medio camino (la orientación real de la aleta cuenta en cada paso)', () => {
    const plegado = metrosHastaLaMitad(0).metros;
    const medio = metrosHastaLaMitad(40).metros;
    const desplegado = metrosHastaLaMitad(80).metros;
    expect(medio).toBeLessThan(plegado);
    expect(medio).toBeGreaterThan(desplegado);
  });
});
