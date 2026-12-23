// F17 (BL-T17-KIT): qué encaja con qué en el juego chico, con qué motivo no, y el imán a su escala (D-138, D-149).
import { describe, expect, it } from 'vitest';
import { radiosParaMano } from '../../../src/editor/conectores/iman';
import { radiosIman } from '../../../src/contratos/conectores';
import { chocaConAlguna } from '../../../src/editor/candidata';
import { Banco, con, def, pz } from './ayudas';
import { placa } from './encaje-placa';

const VIGA = pz('v1', 'viga-chica', [0, 1, 0], [0, 0, 0], { medidas: { largo: 200 } });
/** El agujero 3 de la viga de 200 mm está a 25 mm de su mitad. */
const AGUJERO: [number, number, number] = [0.025, 1, 0.0125];

describe('lo que encaja', () => {
  it('un eje entra en un agujero y gira; un pasador entra y queda fijo', () => {
    for (const [tipo, union] of [['eje-chico', 'bisagra'], ['pasador', 'fija']] as const) {
      const b = new Banco(VIGA).tomar(tipo);
      const r = b.apuntar(AGUJERO);
      expect(r.encaje).toMatchObject({ estado: 'conector', union });
      expect(r.encaje.candidatos[0]!.nombre).toContain('agujero 3');
      const p = b.soltar();
      expect(p.posicion).toEqual([0.025, 1, 0]);
      expect(b.grafo.uniones).toMatchObject([{ tipo: union, a: { pieza: 'v1' }, b: { pieza: p.uid }, conector: { a: { id: 'agujero-2', clase: 'agujero' } } }]);
    }
  });

  it('un casquillo, una viga y un engranaje van sobre un eje, a pasos de 25 mm', () => {
    for (const tipo of ['casquillo', 'viga-chica', 'engranaje-chico']) {
      const b = new Banco(pz('e1', 'eje-chico', [0, 1, 0], [0, 90, 0], { medidas: { largo: 200 } })).tomar(tipo);
      const r = b.apuntar([0, 1.01, 0.052], [1, 0.2, 0]);
      expect(r.encaje, tipo).toMatchObject({ estado: 'conector', union: 'bisagra', noEncaja: null });
      expect(b.soltar().posicion[2], tipo).toBeCloseTo(0.05, 6);
    }
  });

  it('un pasador une dos vigas cruzadas en un solo paso', () => {
    const b = new Banco(VIGA, pz('v2', 'viga-chica', [0.025, 1, 0.025], [0, 0, 90], { medidas: { largo: 50 } })).tomar('pasador');
    b.apuntar([0.025, 1, 0.0375]);
    b.soltar();
    expect(b.grafo.uniones.map((u) => [u.tipo, u.a.pieza]).sort()).toEqual([['fija', 'v1'], ['fija', 'v2']]);
  });

  it('una viga sobre el canto de otra agarra sus botones de 25 mm y queda fija; la flecha la corre uno', () => {
    const b = new Banco(VIGA).tomar('viga-chica', { largo: 100 });
    const r = b.apuntar([0.03, 1.025, 0], [0, 1, 0.3]);
    expect(r.encaje).toMatchObject({ estado: 'cuadricula', union: 'fija' });
    expect(r.pasoM).toBe(0.025);
    expect(r.agarrados).toHaveLength(4);
    const x = r.candidata!.pieza.posicion[0];
    expect(b.mano.mover([1, 0, 0])).toBe(true);
    expect(b.mano.resultado!.candidata!.pieza.posicion[0]).toBeCloseTo(x + 0.025, 6);
    const p = b.soltar();
    expect(p.posicion[1]).toBeCloseTo(1.05, 6);
    expect(b.grafo.uniones[0]).toMatchObject({ tipo: 'fija', a: { pieza: 'v1', punto: 'y+' }, b: { punto: 'y-' }, conector: { a: { clase: 'boton' }, b: { clase: 'boton' } } });
  });

  it('una viga sobre un Bloque va cada 25 mm; un Bloque sobre otro sigue cada 125', () => {
    const bloque = pz('b1', 'bloque', [0, 0.25, 0]);
    const b = new Banco(bloque).tomar('viga-chica', { largo: 100 });
    const r = b.apuntar([0.06, 0.5, 0.1], [0, 1, 0.2], { lejosM: 1 });
    expect(r.encaje).toMatchObject({ estado: 'cuadricula', union: 'fija' });
    expect(r.agarrados).toHaveLength(4);
    const p = b.soltar();
    expect(p.posicion[0]).toBeCloseTo(0.05, 6);
    expect(b.grafo.uniones[0]!.conector!.a.id).toMatch(/^boton-y\+:\d+$/);
    const grande = new Banco(bloque).tomar('bloque');
    const g = grande.apuntar([0.14, 0.5, 0], [0, 1, 0.2], { lejosM: 2 });
    expect(g.pasoM).toBe(0.125);
    expect(g.candidata!.pieza.posicion[0]).toBeCloseTo(0.125, 6);
    expect(g.agarrados).toHaveLength(12);
  });

  it('«Siguiente» pasa por los agujeros de la viga', () => {
    const b = new Banco(VIGA).tomar('eje-chico');
    b.apuntar(AGUJERO);
    const vistos = new Set<number>();
    for (let i = 0; i < 4; i++) {
      vistos.add(b.mano.resultado!.candidata!.pieza.posicion[0]);
      expect(b.mano.siguiente(1, { rayo: { origen: [0.025, 1, 0.6], dir: [0, 0, -1] }, metrosPorPx: () => 5e-4 })).toBe(true);
    }
    expect(vistos.size).toBe(4);
  });
});

describe('lo que no encaja dice por qué', () => {
  it('un casquillo no entra en un agujero: las dos medidas y dónde va', () => {
    const r = new Banco(VIGA).tomar('casquillo').apuntar(AGUJERO);
    expect(r.encaje.noEncaja).toMatchObject({ codigo: 'muy-grueso', medidasMm: [40, 20] });
    expect(r.candidata!.valida).toBe(false);
    expect(placa('casquillo', r)).toBe('No entra: mide 40 mm y el agujero, 20. Va sobre un Eje chico');
  });

  it('una Varilla de siempre es más gruesa que el agujero chico', () => {
    const r = new Banco(VIGA).tomar('varilla').apuntar(AGUJERO);
    expect(r.encaje.noEncaja).toMatchObject({ codigo: 'muy-grueso', medidasMm: [60, 20] });
  });

  it('dos agujeros piden antes un eje', () => {
    for (const tipo of ['viga-chica', 'engranaje-chico']) {
      const r = new Banco(VIGA).tomar(tipo).apuntar(AGUJERO);
      expect(r.encaje.noEncaja?.codigo, tipo).toBe('dos-agujeros');
      expect(placa(tipo, r)).toBe(`${def(tipo)!.nombre} · pon antes un Eje chico, y entra en él`);
    }
  });

  it('un agujero con un eje está ocupado', () => {
    const b = new Banco(VIGA).tomar('eje-chico');
    b.apuntar(AGUJERO);
    b.soltar();
    expect(b.tomar('pasador').apuntar(AGUJERO).encaje.noEncaja).toMatchObject({ codigo: 'ocupado' });
  });
});

describe('el choque a escala', () => {
  const choca = (dz: number) => chocaConAlguna(con(VIGA), def, pz('v2', 'viga-chica', [0, 1, dz]));
  it('dos vigas a ras no chocan, y metidas 6 mm sí (con el margen de las grandes, 10 mm, pasarían)', () => {
    expect(choca(0.025)).toBe(false);
    expect(choca(0.019)).toBe(true);
  });
  it('dos bloques siguen con sus 10 mm', () => {
    const b = con(pz('b1', 'bloque', [0, 0, 0]));
    expect(chocaConAlguna(b, def, pz('b2', 'bloque', [0.491, 0, 0]))).toBe(false);
    expect(chocaConAlguna(b, def, pz('b2', 'bloque', [0.489, 0, 0]))).toBe(true);
  });
});

describe('el imán a escala', () => {
  it('es la mitad del lado corto, con 24 px como mínimo con el dedo y 12 con el ratón; suelta a 1,5 veces', () => {
    expect(radiosParaMano(0.025, 0.0001, false).agarraM).toBeCloseTo(0.0125, 9);
    expect(radiosParaMano(0.025, 0.002, false).agarraM).toBeCloseTo(0.024, 9);
    expect(radiosParaMano(0.025, 0.002, true).agarraM).toBeCloseTo(0.048, 9);
    expect(radiosParaMano(0.5, 0.0001, false).agarraM).toBeCloseTo(0.12, 9);
    expect(radiosParaMano(0.025, 1, true).agarraM).toBe(0.25);
    const r = radiosParaMano(0.025, 0.002, true);
    expect(r.sueltaM / r.agarraM).toBeCloseTo(1.5, 9);
  });
  it('con una pieza de siempre, el de siempre', () => {
    for (const px of [0, 0.001, 0.005, 0.1, Number.NaN]) for (const t of [true, false]) expect(radiosParaMano(null, px, t)).toEqual(radiosIman(px));
  });
  it('a 20 mm del agujero agarra con el dedo y no con el ratón', () => {
    const punto: [number, number, number] = [0.045, 1.018, 0.0125];
    const con = (tactil: boolean) => new Banco(pz('v1', 'viga-chica', [0.025, 1, 0], [0, 0, 0], { medidas: { largo: 50 } })).tomar('eje-chico').apuntar(punto, [0, 0, 1], { mmPorPx: 1.2, tactil }).encaje.estado;
    expect(con(true)).toBe('conector');
    expect(con(false)).not.toBe('conector');
  });
});
