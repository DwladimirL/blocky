// BL-VR-23: el diagnóstico del taller reconoce el tanque cableado a un motor armado a mano (D-63) y ya no dice «sin combustible» cuando lo tiene.
import { describe, expect, it } from 'vitest';
import { CARRO_EJEMPLO, primerMotor } from '../../../src/contratos/ejemplos';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { diagnosticarTaller } from '../../../src/diagnostico/diagnostico';
import { calcularHojaCarro } from '../../../src/stats/carro';
import { motoresConCombustible } from '../../../src/stats/tren';
import { def, dosCilindros } from '../armado/ayudas';

const diagnosticar = (g: GrafoVehiculo) => diagnosticarTaller(g, def, calcularHojaCarro(g, def));
const avisoCombustible = (g: GrafoVehiculo) => diagnosticar(g).causantes.filter((c) => c.deficit?.recurso === 'combustible');

describe('combustible del motor armado a mano', () => {
  it('«Mi primer motor» con su tanque cableado: ni aviso ni pieza en rojo', () => {
    const g = primerMotor();
    expect([...motoresConCombustible(g, def)]).toEqual(['k1']);
    expect(diagnosticar(g)).toMatchObject({ marcadas: [], causantes: [] });
  });

  it('sin tanque, o con el tanque sin cable, el aviso sigue saliendo sobre el cilindro', () => {
    for (const g of [primerMotor({ sinTanque: true }), { ...primerMotor(), cables: [] }]) {
      expect(motoresConCombustible(g, def).size).toBe(0);
      expect(avisoCombustible(g)).toMatchObject([{ uid: 'k1', deficit: { disponible: 0, unidad: 'L/h' } }]);
    }
  });

  it('con el tanque vacío no tiene combustible', () => {
    expect(motoresConCombustible(primerMotor(), def, { t1: 0 }).size).toBe(0);
  });

  it('dos cilindros son un motor: basta el tanque cableado a cualquiera de los dos, como en la física', () => {
    const g = dosCilindros();
    for (const cables of [g.cables, g.cables.filter((c) => c.hasta === 'k1'), g.cables.filter((c) => c.hasta === 'k2')]) {
      expect(cables.length).toBeGreaterThan(0);
      expect([...motoresConCombustible({ ...g, cables }, def)]).toEqual(['k1']);
      expect(avisoCombustible({ ...g, cables })).toEqual([]);
    }
  });

  it('un vehículo sin motor de cilindros no gana ninguno', () => {
    expect(motoresConCombustible(CARRO_EJEMPLO, def).size).toBe(0);
  });
});
