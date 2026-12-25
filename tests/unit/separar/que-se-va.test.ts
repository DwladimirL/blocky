// BL-T18-SEPARAR (D-164): qué se va al jalar lo elegido, qué se queda y qué dice la placa.
import { beforeAll, describe, expect, it } from 'vitest';
import { fijarCerrarLazo } from '../../../src/editor/conectores/candidatas';
import { cerrarLazoDeMotor } from '../../../src/editor/motor-chico/cerrar-lazo';
import { moverGrupo } from '../../../src/editor/grupo';
import { queSeVa, soltarGemelas, textoAlJalar, textoSeVa } from '../../../src/editor/separar';
import { conMotorMontado, delMotor, ID } from '../mesa/ayudas';
import { def, fila, poner, taller } from '../taller-f9/ayuda';

beforeAll(() => fijarCerrarLazo(cerrarLazoDeMotor));

/** Cinco bloques en fila: b1 al medio de b3-b1-b2-b4-b5. */
function cadena() {
  const t = taller();
  const a = poner(t.modelo, 'bloque');
  const r = [a];
  for (let i = 0; i < 4; i++) r.push(poner(t.modelo, 'bloque', { pieza: r[r.length - 1]!, punto: 'z+' }));
  return { ...t, piezas: r };
}

describe('qué se va', () => {
  it('la de la punta sale sola y el resto se queda', () => {
    const { modelo, piezas } = cadena();
    const v = queSeVa(modelo.grafo, def, [piezas[4]!])!;
    expect(v).toMatchObject({ van: [piezas[4]], cuelgan: [], motivo: 'sola', unida: true, conjunto: null });
    expect(v.uniones).toHaveLength(1);
    expect(textoAlJalar(v, 1)).toBe('al jalar sale sola');
    expect(textoSeVa(v, { nombreDe: (u) => u, tocada: piezas[4]! })).toBe('Se va 1 pieza · 25 kg · el resto se queda quieto');
  });

  it('la del medio de una cadena se lleva el tramo de la punta y se queda el lado que pesa más', () => {
    const { modelo, piezas } = cadena();
    const v = queSeVa(modelo.grafo, def, [piezas[3]!])!;
    expect(v).toMatchObject({ van: [piezas[3], piezas[4]], cuelgan: [piezas[4]], motivo: 'tramo' });
    expect(textoAlJalar(v, 1)).toBe('al jalar se van 2 piezas');
    expect(textoSeVa(v, { nombreDe: () => 'Bloque 4', tocada: piezas[3]! })).toBe('Se van 2 piezas · 50 kg · una cuelga de Bloque 4 · el resto se queda quieto');
  });

  it('con «Solo esta» sale una y lo que colgaba se queda en su sitio', () => {
    const { modelo, piezas } = cadena();
    const v = queSeVa(modelo.grafo, def, [piezas[3]!], { solo: true })!;
    expect(v).toMatchObject({ van: [piezas[3]], cuelgan: [piezas[4]], motivo: 'sola' });
    expect(v.uniones).toHaveLength(2);
  });

  it('una soldadura va entera', () => {
    const { modelo, piezas } = cadena();
    const g = modelo.grafo;
    for (const p of g.piezas) if (piezas.slice(3).includes(p.uid)) p.soldadura = 's1';
    const v = queSeVa(g, def, [piezas[4]!], { solo: true })!;
    expect(v).toMatchObject({ van: piezas.slice(3), motivo: 'soldadura' });
    expect(textoSeVa(v, { nombreDe: (u) => u.toUpperCase(), tocada: piezas[4]! })).toContain(`${piezas[4]!.toUpperCase()} va soldado a ${piezas[3]!.toUpperCase()}`);
  });

  it('un conjunto va entero desde afuera y pieza por pieza en la mesa', () => {
    const g = conMotorMontado();
    const motor = delMotor(g);
    const afuera = queSeVa(g, def, [motor[1]!])!;
    expect(afuera).toMatchObject({ van: motor, conjunto: ID, motivo: 'conjunto' });
    expect(textoSeVa(afuera, { nombreDe: (u) => u, tocada: motor[1]!, esMotor: true })).toContain('Se va el motor entero');
    const culata = motor[motor.length - 1]!;
    const adentro = queSeVa(g, def, [culata], { mesa: ID })!;
    expect(adentro).toMatchObject({ van: [culata], conjunto: null });
  });

  it('una con cable lo conserva y se cuenta', () => {
    const { modelo, piezas } = cadena();
    const g = modelo.grafo;
    g.cables.push({ uid: 'c1', desde: piezas[0]!, hasta: piezas[4]! } as (typeof g.cables)[number]);
    const v = queSeVa(g, def, [piezas[4]!])!;
    expect(v.cables).toBe(1);
    expect(textoSeVa(v, { nombreDe: (u) => u, tocada: piezas[4]! })).toContain('su cable se conserva');
  });

  it('una con gemela sale sola y las dos dejan de serlo; juntas, siguen siéndolo', () => {
    const { modelo, piezas } = cadena();
    const g = modelo.grafo;
    const [a, b] = [g.piezas.find((p) => p.uid === piezas[0])!, g.piezas.find((p) => p.uid === piezas[4])!];
    [a.gemela, b.gemela] = [b.uid, a.uid];
    expect(queSeVa(g, def, [b.uid])!.van).toEqual([b.uid]);
    soltarGemelas(g, new Set([a.uid, b.uid]));
    expect(a.gemela).toBe(b.uid);
    soltarGemelas(g, new Set([b.uid]));
    expect([a.gemela, b.gemela]).toEqual([undefined, undefined]);
  });

  it('una suelta no tiene nada que separar', () => {
    const { modelo, b2 } = fila();
    const r = moverGrupo(modelo.grafo, def, [b2], [0, 0, 5]);
    if (!r.ok) throw new Error(r.motivo);
    expect(queSeVa(r.grafo, def, [b2])).toMatchObject({ van: [b2], unida: false, uniones: [], cuelgan: [] });
  });
});
