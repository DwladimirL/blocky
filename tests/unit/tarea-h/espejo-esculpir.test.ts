// BL · tarea H: esculpir la esquina de afuera de un Bloque con gemela no da un choque falso con su gemela (la caja de una esculpida
// es la justa de sus puntos, y en la gemela espejada se corre hacia su lado).
import { describe, expect, it } from 'vitest';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { cajaParaChoque } from '../../../src/editor/candidata';
import { esculpidoActual, moverPunto } from '../../../src/editor/esculpir';
import { aplicarEspejo, duplicarVolteado } from '../../../src/editor/simetria';
import { def } from '../simetria-f10/ayuda';

function dosBloques(): GrafoVehiculo {
  const base = { version: 1, piezas: [{ uid: 'b1', tipo: 'bloque', posicion: [0.25, 0.25, 0.25], rotacion: [0, 0, 0], enGrilla: true }], uniones: [], cables: [], controles: [] } as unknown as GrafoVehiculo;
  const d = duplicarVolteado(base, def, ['b1']);
  if (!d.ok) throw new Error(d.motivo);
  return d.grafo;
}

describe('tarea H: esculpir con espejo junto al plano', () => {
  it('llevar la esquina de afuera hacia afuera y abajo se aplica a las dos', () => {
    const antes = dosBloques();
    const q = esculpidoActual(antes, def, 'b1')!.puntos.find((p) => p.posicion[0] > 0 && p.posicion[1] > 0 && p.posicion[2] > 0)!;
    const m = moverPunto(antes, def, 'b1', q.id, [0.3, 0.1, 0.25], { vecinas: 'quietas' });
    expect(m.ok).toBe(true);
    const r = aplicarEspejo(antes, m.grafo, def);
    expect(r.ok, r.ok ? '' : r.motivo).toBe(true);
  });

  it('la caja justa de la gemela espejada se corre hacia su lado', () => {
    const antes = dosBloques();
    const q = esculpidoActual(antes, def, 'b1')!.puntos.find((p) => p.posicion[0] > 0 && p.posicion[1] > 0 && p.posicion[2] > 0)!;
    const m = moverPunto(antes, def, 'b1', q.id, [0.35, 0.25, 0.25], { vecinas: 'quietas' });
    const r = aplicarEspejo(antes, m.grafo, def);
    expect(r.ok).toBe(true);
    const b1 = r.grafo.piezas.find((p) => p.uid === 'b1')!;
    const b2 = r.grafo.piezas.find((p) => p.uid === 'b2')!;
    const c1 = cajaParaChoque(def('bloque')!, b1);
    const c2 = cajaParaChoque(def('bloque')!, b2);
    expect(c1.centro.x - c1.mitad[0]).toBeCloseTo(0, 6);
    expect(c2.centro.x + c2.mitad[0]).toBeCloseTo(0, 6);
  });
});
