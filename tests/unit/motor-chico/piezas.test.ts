// F17 (D-151): las seis piezas de motor cumplen su contrato, con cualquier medida, y el cilindro toma su diámetro de las medidas.
import { describe, expect, it } from 'vitest';
import { CATALOGO_F13 } from '../../../src/catalogo';
import { ajusteDeCilindro } from '../../../src/catalogo/motor/armado';
import { PIEZAS_F17 } from '../../../src/catalogo/motor-chico';
import { validarCatalogo, type MedidasPieza } from '../../../src/contratos/catalogo';
import { primerMotor } from '../../../src/contratos/ejemplos';
import { erroresDePiezaMotor, MEDIDAS_MOTOR, PAPELES_MOTOR, papelDeTipo, TIPO_DE_PAPEL } from '../../../src/contratos/motor-chico';
import { defAjustada, masaKg } from '../../../src/vehiculo/geometria';
import { def } from './ayudas';

describe('las seis piezas', () => {
  it('son las del contrato, en el orden en que se arma, y el catálogo del juego las trae', () => {
    expect(PIEZAS_F17.map((d) => d.id)).toEqual(PAPELES_MOTOR.map((p) => TIPO_DE_PAPEL[p]));
    for (const d of PIEZAS_F17) expect(erroresDePiezaMotor(d), d.id).toEqual([]);
    const v = validarCatalogo(CATALOGO_F13);
    expect(v.ok, JSON.stringify(v)).toBe(true);
    for (const d of PIEZAS_F17) expect(def(d.id)?.id).toBe(d.id);
  });

  it('siguen valiendo en los extremos de cada medida: su forma, sus puntos y sus conectores', () => {
    for (const d of PIEZAS_F17) {
      const ms = MEDIDAS_MOTOR[papelDeTipo(d.id)!];
      const extremos = ms.reduce<MedidasPieza[]>((xs, m) => xs.flatMap((x) => [m.min, m.max].map((v) => ({ ...x, [m.id]: v }))), [{}]);
      for (const medidas of extremos) {
        const con = defAjustada(d, { medidas });
        const v = validarCatalogo({ ...CATALOGO_F13, piezas: CATALOGO_F13.piezas.map((x) => (x.id === d.id ? con : x)) });
        expect(v.ok, `${d.id} ${JSON.stringify(medidas)} ${JSON.stringify(v)}`).toBe(true);
        for (const s of con.stats) expect(s.unidad).not.toBe('');
      }
    }
  });

  it('el motor de fábrica pesa entre 6 y 12 kg, y más grande pesa más', () => {
    const pesos = Object.fromEntries(PIEZAS_F17.map((d) => [papelDeTipo(d.id)!, masaKg(d, { uid: 'x', tipo: d.id, posicion: [0, 0, 0], rotacion: [0, 0, 0], enGrilla: false })]));
    const total = Object.values(pesos).reduce((a, b) => a + b, 0);
    console.log(`[motor-chico] peso de fábrica: ${total.toFixed(2)} kg · ${Object.entries(pesos).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(' · ')}`);
    expect(total).toBeGreaterThan(6);
    expect(total).toBeLessThan(12);
    for (const d of PIEZAS_F17) {
      const m = MEDIDAS_MOTOR[papelDeTipo(d.id)!].filter((x) => x.id !== 'angulo');
      const con = (v: 'min' | 'max') => masaKg(d, { uid: 'x', tipo: d.id, posicion: [0, 0, 0], rotacion: [0, 0, 0], enGrilla: false, medidas: Object.fromEntries(m.map((x) => [x.id, x[v]])) });
      expect(con('max'), d.id).toBeGreaterThan(con('min'));
    }
  });
});

describe('el diámetro del cilindro', () => {
  it('sale de `medidas.diametro` en el bloque, y de donde salía en los demás', () => {
    const bloque = def(TIPO_DE_PAPEL.bloque)!;
    expect(ajusteDeCilindro(bloque, {}).diametroMm).toBe(50);
    expect(ajusteDeCilindro(bloque, { medidas: { diametro: 85 } }).diametroMm).toBe(85);
    const k = primerMotor().piezas.find((p) => p.tipo === 'cilindro-combustion')!;
    const d = def(k.tipo)!;
    expect(ajusteDeCilindro(d, k)).toEqual(ajusteDeCilindro(d, { ...k, medidas: { diametro: 999 } }));
  });
});
