// F17 (D-152): «listo» contra la geometría, con carreras de 40 a 75 mm, y el diámetro del pistón contra el del cilindro.
import { describe, expect, it } from 'vitest';
import { diagnosticarMotor } from '../../../src/vehiculo/guia-motor';
import { def, motorAMano, UIDS } from './ayudas';
import { barrer, giraDeVerdad, pasos } from './barrido';

describe('barrido de medidas', () => {
  it('carreras de 40 a 75 mm: listo si y solo si da la vuelta', { timeout: 120_000 }, () => barrer((mm) => mm <= 75));

  it('diámetro del cilindro × del pistón, en todos sus pasos: el pistón más ancho no entra', () => {
    for (const diametro of pasos('bloque', 'diametro'))
      for (const diametroPiston of pasos('bloque', 'diametro')) {
        const op = { carrera: 50, largo: 100, alto: 150, diametro, diametroPiston };
        const d = diagnosticarMotor(motorAMano(op), def)!;
        expect(d.listo, `${diametro}/${diametroPiston}`).toBe(giraDeVerdad(op));
        if (!d.listo) expect(d.faltas[0]!.accion).toEqual({ tipo: 'ajustar', pieza: UIDS.piston, medida: 'diametro', valor: diametro });
      }
  });
});
