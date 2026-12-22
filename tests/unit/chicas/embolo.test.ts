// F17 (D-151, BL-T17-KIT): el pistón entra en el cilindro del bloque, desliza en él y lo que no corresponde dice por qué.
import { describe, expect, it } from 'vitest';
import { MOTOR_CHICO_EJEMPLO, UIDS_MOTOR_CHICO as U, puntosMotorChico } from '../../../src/contratos/ejemplos/motor-chico';
import { CONECTORES_MOTOR as K } from '../../../src/contratos/motor-chico';
import { Banco, pz } from './ayudas';

const pieza = (uid: string) => structuredClone(MOTOR_CHICO_EJEMPLO.piezas.find((p) => p.uid === uid)!);
const { cilindro, tapa, eje } = puntosMotorChico();
const [bloque, piston, biela] = [pieza(U.bloque), pieza(U.piston), pieza(U.biela)];

describe('émbolo en camisa', () => {
  it('el pistón entra por la boca, queda centrado en el cilindro y desliza por donde cabe', () => {
    const b = new Banco(bloque);
    const r = b.tomar(piston.tipo).apuntar(tapa, [0, 1, 0]);
    expect(r.encaje).toMatchObject({ estado: 'conector', union: 'corredera', noEncaja: null });
    expect(r.encaje.candidatos[r.encaje.elegido!]!.nombre).toBe('cilindro del Bloque de motor');
    const c = r.candidata!;
    expect(c.valida).toBe(true);
    expect(c.pieza.posicion[1]).toBeCloseTo(cilindro[1], 4);
    expect(c.uniones).toHaveLength(1);
    expect(c.uniones[0]).toMatchObject({ tipo: 'corredera', a: { pieza: bloque.uid, punto: K.bloque.cilindro }, b: { punto: K.piston.costado }, recorrido: [-0.03, 0.03] });
    expect(Math.abs(c.uniones[0]!.eje![1])).toBeCloseTo(1, 6);
  });

  it('un pistón más ancho no entra, con las dos medidas', () => {
    const r = new Banco(bloque).tomar(piston.tipo, { diametro: 60 }).apuntar(tapa, [0, 1, 0]);
    expect(r.encaje.noEncaja).toMatchObject({ codigo: 'muy-grueso', medidasMm: [60, 50] });
  });

  it('con un pistón dentro, el cilindro está ocupado', () => {
    const r = new Banco(bloque, { ...piston, posicion: cilindro }).tomar(piston.tipo).apuntar(tapa, [0, 1, 0]);
    expect(r.encaje.noEncaja).toMatchObject({ codigo: 'ocupado', con: piston.uid });
  });

  it('una biela en el cilindro dice que ahí solo entra un pistón', () => {
    const r = new Banco(bloque).tomar(biela.tipo).apuntar(tapa, [0, 1, 0]);
    expect(r.encaje.noEncaja).toMatchObject({ codigo: 'camisa-y-otro' });
  });

  it('al llevar el pistón a la biela habla su bulón: gira en ella', () => {
    const suelta = pz('d', biela.tipo, [0, 1, 0]);
    const r = new Banco(suelta).tomar(piston.tipo).apuntar([0.01, 1.05, 0], [1, 0, 0]);
    expect(r.encaje).toMatchObject({ estado: 'conector', union: 'bisagra', noEncaja: null });
  });

  it('el bloque también puede ir al pistón ya puesto', () => {
    const r = new Banco(pz('p', piston.tipo, [0, 1, 0])).tomar(bloque.tipo).apuntar([0, 1, 0.025], [0, 0.2, 1]);
    const c = r.encaje.candidatos.find((x) => x.mano === K.bloque.cilindro);
    expect(c?.resultado).toMatchObject({ encaja: true, union: 'corredera', deslizaEn: 'mano' });
  });
  it('el eje del cigüeñal sigue siendo un agujero del bloque', () => {
    const r = new Banco(bloque).tomar(pieza(U.ciguenal).tipo).apuntar([0.05, eje[1], 0], [1, 0, 0]);
    expect(r.encaje).toMatchObject({ estado: 'conector', union: 'bisagra', noEncaja: null });
  });
});

describe('el volante en la punta del cigüeñal', () => {
  const sinVolante = () => {
    const g = structuredClone(MOTOR_CHICO_EJEMPLO);
    g.piezas = g.piezas.filter((p) => p.uid !== U.volante);
    g.uniones = g.uniones.filter((u) => u.a.pieza !== U.volante && u.b.pieza !== U.volante);
    return g;
  };
  it('queda fijo al cigüeñal y no al bloque, aunque la punta y el costado estén a ras', () => {
    const g = sinVolante();
    const c = g.piezas.find((p) => p.uid === U.ciguenal)!;
    const b = new Banco();
    b.grafo = g;
    const punta: [number, number, number] = [c.posicion[0] + 0.05, c.posicion[1] + 0.004, c.posicion[2] + 0.003];
    const r = b.tomar('motor-volante', { diametro: 100 }).apuntar(punta, [1, 0.2, 0.2]);
    expect(r.encaje).toMatchObject({ estado: 'cuadricula', union: 'fija' });
    expect(r.candidata!.uniones.map((u) => [u.tipo, u.a.pieza])).toEqual([['fija', U.ciguenal]]);
    const v = b.soltar();
    expect(v.posicion[1]).toBeCloseTo(c.posicion[1], 6);
    expect(v.posicion[2]).toBeCloseTo(c.posicion[2], 6);
  });
});
