// BL-T12-ARREGLOS: la pieza Cinta en el taller: Ajustar con su velocidad (BL-F12-VIVO 7), lona arriba al apoyarla en una cara de costado (8) y la paleta (12).
import { describe, expect, it } from 'vitest';
import { Quaternion, Vector3 } from 'three';
import { cargarCatalogo, CATALOGO_CON_CINTA } from '../../../src/catalogo';
import { tieneAjuste } from '../../../src/contratos/seleccion';
import type { GrafoVehiculo, PiezaColocada } from '../../../src/contratos/vehiculo';
import { cambiarAjustePieza, filasAjustePieza, filasDeAjustePieza, tipoDeAjustePieza } from '../../../src/editor/ajuste-pieza';
import { candidataEnSuperficie } from '../../../src/editor/encaje-superficie';
import { tipoDeAjuste } from '../../../src/editor/motor';
import { cuaternionDe } from '../../../src/vehiculo/geometria';

const cat = cargarCatalogo(CATALOGO_CON_CINTA);
const def = cat.obtener;
const dCinta = def('cinta')!;
const cinta: PiezaColocada = { uid: 'k1', tipo: 'cinta', posicion: [0, 0, 0], rotacion: [0, 0, 0], enGrilla: true };

describe('Cinta en la paleta (C1)', () => {
  it('va justo tras la Bisagra con motor', () => {
    const ids = CATALOGO_CON_CINTA.piezas.map((p) => p.id);
    expect(ids[ids.indexOf('bisagra-motor') + 1]).toBe('cinta');
  });
});

describe('Ajustar · Cinta (C3)', () => {
  it('la Cinta tiene Ajustar con la velocidad de la lona en m/s, rango del catálogo', () => {
    expect(tieneAjuste(dCinta)).toBe(true);
    expect(tipoDeAjuste(dCinta)).toBe('cinta');
    expect(tipoDeAjustePieza(dCinta)).toBe('cinta');
    const [f] = filasAjustePieza(dCinta, cinta);
    expect(f).toMatchObject({ campo: 'velocidadMs', unidad: 'm/s', valor: dCinta.cinta!.porDefectoMs, min: dCinta.cinta!.velocidadMs[0], max: dCinta.cinta!.velocidadMs[1] });
  });

  it('cambiar la velocidad la guarda en la pieza; fuera de rango se recorta con aviso', () => {
    const r = cambiarAjustePieza(dCinta, cinta, 'velocidadMs', -1.5);
    expect(r.pieza.cinta).toEqual({ velocidadMs: -1.5 });
    expect(r.aviso).toBeUndefined();
    const fuera = cambiarAjustePieza(dCinta, cinta, 'velocidadMs', 50);
    expect(fuera.pieza.cinta!.velocidadMs).toBe(dCinta.cinta!.velocidadMs[1]);
    expect(fuera.aviso).toMatch(/m\/s/);
    const g: GrafoVehiculo = { nombre: 'x', piezas: [cinta], uniones: [], cables: [], controles: [] };
    const filas = filasDeAjustePieza(g, def, cinta, r.pieza);
    expect(filas[0]!.antes.unidad).toBe('m/s');
    expect(filas[0]!.despues.valor).toBe(-1.5);
  });
});

describe('Cinta apoyada en una cara (C2, BL-F12-VIVO 8)', () => {
  const bloque: PiezaColocada = { uid: 'b1', tipo: 'bloque', posicion: [0, 0, 0], rotacion: [0, 0, 0], enGrilla: true };
  const g = { nombre: 'x', piezas: [bloque], uniones: [], cables: [], controles: [] };
  const arribaDeLaLona = (p: PiezaColocada) => new Vector3(0, 1, 0).applyQuaternion(cuaternionDe(p.rotacion) as Quaternion);

  it('en la cara de arriba la lona mira arriba', () => {
    const c = candidataEnSuperficie(g, def, 'cinta', { pieza: 'b1', punto: [0, 0.25, 0], normal: [0, 1, 0], aproximada: false });
    expect(arribaDeLaLona(c!.pieza).y).toBeGreaterThan(0.99);
  });

  it('en una cara de costado la lona sigue arriba (no queda de pie)', () => {
    for (const normal of [[0, 0, 1], [1, 0, 0], [0, 0, -1]] as [number, number, number][]) {
      const punto = normal.map((x) => x * 0.25) as [number, number, number];
      const c = candidataEnSuperficie(g, def, 'cinta', { pieza: 'b1', punto, normal, aproximada: false });
      expect(arribaDeLaLona(c!.pieza).y).toBeGreaterThan(0.99);
    }
  });
});
