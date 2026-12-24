// F17 (BL-T17-KIT, D-153): dos engranajes chicos que se tocan engranan solos; uno que no llega o de otro tamaño lo dice.
import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../../../src/contratos/comunes';
import type { PiezaColocada } from '../../../src/contratos/vehiculo';
import { ModeloVehiculo } from '../../../src/vehiculo/modelo';
import { relacionAcople } from '../../../src/vehiculo/acoples';
import { engranar, engranesDe } from '../../../src/vehiculo/engranar';
import { Banco, con, def, pz } from './ayudas';
import { placa } from './encaje-placa';

const TODOS = [8, 12, 16, 20, 24, 28, 32, 36, 40];
const g = (uid: string, dientes: number, posicion: Vec3, rotacion: Vec3 = [0, 0, 0]): PiezaColocada => pz(uid, 'engranaje-chico', posicion, rotacion, { medidas: { dientes } });
const caso = (a: PiezaColocada, b: PiezaColocada) => engranar(con(a, b), def, a, b);
const distancia = (a: number, b: number) => ((a + b) * 0.00625) / 2;

describe('engranar', () => {
  it('cualquier par de 8 a 40 dientes engrana a su distancia, con la relación de sus dientes y al revés', () => {
    for (const a of TODOS)
      for (const b of TODOS) {
        const r = caso(g('a', a, [0, 0, 0]), g('b', b, [distancia(a, b), 0, 0]));
        expect(r, `${a}–${b}`).toMatchObject({ caso: 'engranan', con: 'a', sentido: 'al revés' });
        if (r?.caso === 'engranan') expect(r.relacion).toBeCloseTo(-a / b, 9);
      }
  });

  it('si faltan menos de 12,5 mm, dice cuántos', () => {
    const d = distancia(16, 32);
    const con_ = (hueco: number) => caso(g('a', 16, [0, 0, 0]), g('b', 32, [0, d + hueco, 0]));
    expect(con_(0.0015)?.caso).toBe('engranan');
    expect(con_(0.006)).toMatchObject({ caso: 'faltan', faltaMm: 6, texto: 'Faltan 6 mm para que engranen' });
    expect(con_(0.012)).toMatchObject({ caso: 'faltan', faltaMm: 12 });
    expect(con_(0.013)).toBeNull();
  });

  it('uno de hoy con uno chico no engrana y dice los dos tamaños, en cualquier orden', () => {
    const grande = pz('a', 'engranaje-8', [0, 0, 0]);
    const chico = g('b', 16, [0.15, 0, 0]);
    for (const r of [caso(grande, chico), caso(chico, grande)]) {
      expect(r).toMatchObject({ caso: 'modulos' });
      expect(r!.texto).toMatch(/^No engranan: sus dientes son de distinto tamaño: (25 y 6|6 y 25) mm\. Usa dos chicos$/);
    }
    expect(relacionAcople(con(grande, chico), def, 'a', 'b', 'engranaje')).toMatchObject({ ok: false, motivo: 'sus dientes son de distinto tamaño: 25 y 6 mm. Usa dos chicos' });
  });

  it('dos de hoy no engranan solos: siguen con «Unir», con la relación de siempre', () => {
    const [a, b] = [pz('a', 'engranaje-8', [0, 0, 0]), pz('b', 'engranaje-24', [0.4, 0, 0])];
    expect(caso(a, b)).toBeNull();
    expect(relacionAcople(con(a, b), def, 'a', 'b', 'engranaje')).toMatchObject({ ok: true, relacion: expect.closeTo(-1 / 3, 9) });
    // La holgura de siempre: 30 mm entre centros y 60 sobre el eje.
    const ok = (x: number, z: number) => relacionAcople(con(a, pz('b', 'engranaje-24', [x, 0, z])), def, 'a', 'b', 'engranaje').ok;
    expect([ok(0.429, 0.059), ok(0.431, 0), ok(0.4, 0.061)]).toEqual([true, false, false]);
  });

  it('en otro plano o cruzados no se dicen nada', () => {
    const d = distancia(16, 16);
    expect(caso(g('a', 16, [0, 0, 0]), g('b', 16, [d, 0, 0.025]))).toBeNull();
    expect(caso(g('a', 16, [0, 0, 0]), g('b', 16, [d, 0, 0], [0, 90, 0]))).toBeNull();
  });

  it('un engranaje entre dos engrana con los dos', () => {
    const r = engranesDe(con(g('a', 16, [0, 0, 0]), g('c', 8, [0.2, 0, 0])), def, g('b', 24, [0.125, 0, 0]));
    expect(r.map((e) => [e.caso, e.con])).toEqual([['engranan', 'a'], ['faltan', 'c']].slice(0, r.length));
    const exacto = engranesDe(con(g('a', 16, [0, 0, 0]), g('c', 8, [0.225, 0, 0])), def, g('b', 24, [0.125, 0, 0]));
    expect(exacto.map((e) => e.con)).toEqual(['a', 'c']);
  });
});

describe('al soltarlo en su eje', () => {
  /** Una viga de 400 mm con dos ejes a 150 mm: lo que separa uno de 16 y uno de 32. */
  const banco = () =>
    new Banco(
      pz('v1', 'viga-chica', [0, 1, 0], [0, 0, 0], { medidas: { largo: 400 } }),
      pz('e1', 'eje-chico', [-0.075, 1, 0], [0, 90, 0], { medidas: { largo: 100 } }),
      pz('e2', 'eje-chico', [0.075, 1, 0], [0, 90, 0], { medidas: { largo: 100 } }),
      g('g1', 16, [-0.075, 1, 0.025]),
    );
  const PUNTA: Vec3 = [0.075, 1.01, 0.028];

  it('se une al eje y al otro engranaje en el mismo paso, y la placa dice la relación y el sentido', () => {
    const b = banco().tomar('engranaje-chico', { dientes: 32 });
    const r = b.apuntar(PUNTA, [0, 1, 0.4]);
    expect(r.encaje).toMatchObject({ estado: 'conector', union: 'bisagra' });
    expect(placa('engranaje-chico', r)).toContain('va a girar · Engranan · 2 : 1 · el de 32 gira a la mitad y al revés');
    const c = r.candidata!;
    expect(c.valida).toBe(true);
    expect(c.uniones.map((u) => [u.tipo, u.a.pieza])).toEqual([['bisagra', 'e2'], ['engranaje', 'g1']]);
    expect(new Set(c.uniones.map((u) => u.uid)).size).toBe(2);
    // Un solo paso de Deshacer.
    const m = new ModeloVehiculo(b.grafo);
    m.colocar(c.pieza, c.uniones, c.controles);
    expect(m.vista.uniones).toHaveLength(2);
    m.deshacer();
    expect(m.vista.uniones).toHaveLength(0);
    expect(m.vista.piezas).toHaveLength(4);
  });

  it('con 28 dientes quedan a 12,5 mm: se pone igual, sin engranar', () => {
    const r = banco().tomar('engranaje-chico', { dientes: 28 }).apuntar(PUNTA, [0, 1, 0.4]);
    expect(r.engrane).toBeNull();
    expect(r.candidata).toMatchObject({ valida: true });
    expect(r.candidata!.uniones.map((u) => u.tipo)).toEqual(['bisagra']);
  });

  it('al lado de uno de hoy se pone sin unión y la placa dice los dos tamaños', () => {
    const b = new Banco(pz('e2', 'eje-chico', [0.075, 1, 0], [0, 90, 0], { medidas: { largo: 100 } }), pz('g1', 'engranaje-8', [-0.075, 1, 0.025])).tomar('engranaje-chico', { dientes: 16 });
    const r = b.apuntar(PUNTA, [0, 1, 0.4]);
    expect(r.candidata!.valida).toBe(true);
    expect(r.candidata!.uniones.map((u) => u.tipo)).toEqual(['bisagra']);
    expect(placa('engranaje-chico', r)).toContain('No engranan: sus dientes son de distinto tamaño: 25 y 6 mm. Usa dos chicos');
  });
});
