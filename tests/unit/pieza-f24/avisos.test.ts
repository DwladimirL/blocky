// F24 (`MotorPropio.md`, M18 a M23): qué dice la prueba de un motor propio, una cosa a la vez y en el orden del contrato.
import { describe, expect, it } from 'vitest';
import { ESTADO_EN_MARCHA_EJEMPLO, ESTADO_ROTO_EJEMPLO } from '../../../src/contratos/ejemplos/motor-propio';
import type { EstadoMotorPropio } from '../../../src/contratos/motor-propio';
import type { AvisoTransmision } from '../../../src/ui/marchas';
import { avisoDelMotor, type LoDemas } from '../../../src/ui/motor-propio/avisos';
import { barraDeVueltas, subeSola } from '../../../src/ui/motor-propio/manejo';
import { entero } from '../../../src/ui/motor-propio/numero';

const nada: LoDemas = { noEnciende: '', rpmCorte: 7200, enCorte: false, siguiente: null, irrompible: false, deTransmision: null, yaCerca: false };
const con = (e: Partial<EstadoMotorPropio>): EstadoMotorPropio => ({ ...ESTADO_EN_MARCHA_EJEMPLO, causa: '', esfuerzo: null, ...e }) as EstadoMotorPropio;
const vueltas = (valor: number, limite = 7611) => ({ uso: valor / limite, cifras: { que: 'Vueltas', valor, limite, unidad: 'rpm' } }) as EstadoMotorPropio['esfuerzo'];
const falta: AvisoTransmision = { tipo: 'falta', titulo: 'Falta el cardán.', detalle: 'x' };
const dice = (e: EstadoMotorPropio, o: Partial<LoDemas> = {}) => {
  const a = avisoDelMotor(e, { ...nada, ...o });
  return a && `${a.tipo} | ${a.titulo} ${a.detalle}`;
};

describe('el aviso del motor al manejar', () => {
  it('andando y sano no dice nada, y deja pasar lo de la transmisión', () => {
    expect(avisoDelMotor(con({}), nada)).toBeNull();
    expect(avisoDelMotor(con({}), { ...nada, deTransmision: falta })).toBe(falta);
  });

  it('roto va antes que todo, con su causa', () => {
    expect(avisoDelMotor(ESTADO_ROTO_EJEMPLO, { ...nada, enCorte: true, deTransmision: falta })).toMatchObject({ tipo: 'rota', titulo: 'Motor roto.' });
    expect(dice(con({ estado: 'roto', causa: 'una biela se partió' }))).toBe('rota | Motor roto. Una biela se partió. Repáralo en el taller.');
  });

  it('no enciende: el motivo, sin repetir el título', () => {
    const causa = 'No enciende: el diésel necesita 13:1 o más de compresión. Súbela';
    expect(dice(con({ estado: 'apagado', causa }), { noEnciende: causa })).toBe('no | No enciende. El diésel necesita 13:1 o más de compresión. Súbela.');
  });

  it('sin combustible: acabado, o sin tanque', () => {
    expect(dice(con({ estado: 'apagado', causa: 'Se acabó el combustible del tanque' }))).toBe('gas | Sin combustible. El motor se apagó. ⟲ empieza de nuevo con el tanque lleno.');
    expect(dice(con({ estado: 'apagado', causa: 'No le llega combustible: falta un tanque' }))).toBe('gas | Sin combustible. Falta un tanque.');
  });

  it('lo que le falta a la transmisión va antes que por romperse', () => {
    expect(avisoDelMotor(con({ esfuerzo: vueltas(7540) }), { ...nada, deTransmision: falta })).toBe(falta);
  });

  it('por romperse, desde el 90 %, con las dos cifras; con «Irrompible», no', () => {
    expect(dice(con({ esfuerzo: vueltas(7540) }))).toBe('cerca | Por romperse. 7540 de 7611 rpm: suelta el gas o sube la marcha.');
    expect(avisoDelMotor(con({ esfuerzo: vueltas(7540) }), { ...nada, irrompible: true })).toBeNull();
    // Ya puesto, se queda hasta bajar del 85 %: al borde no parpadea.
    const par = (uso: number) => con({ esfuerzo: { uso, cifras: { que: 'Presión', valor: uso * 100, limite: 100, unidad: 'bar' } } as EstadoMotorPropio['esfuerzo'] });
    expect(avisoDelMotor(par(0.87), nada)).toBeNull();
    expect(dice(par(0.87), { yaCerca: true })).toBe('cerca | Por romperse. Presión: 87 de 100 bar: suelta el gas.');
  });

  it('en su corte, un motor sano dice «En el corte»; si el corte pasa de lo que aguanta, avisa antes', () => {
    const e = con({ esfuerzo: vueltas(7190) });
    expect(dice(e, { enCorte: true, siguiente: '4.ª' })).toBe('corte | En el corte. A 7200 rpm no sube más: pasa a 4.ª.');
    expect(dice(e, { enCorte: true })).toBe('corte | En el corte. A 7200 rpm no sube más: suelta el gas.');
    expect(dice(e, { enCorte: true, rpmCorte: 8800 })).toMatch(/^cerca \| Por romperse/);
  });
});

describe('la barra de vueltas', () => {
  it('la marca del corte queda adentro y lo lleno no se sale', () => {
    for (const [rpm, corte, aguanta] of [[0, 7200, 7611], [7200, 7200, 7611], [12000, 7200, 7611], [9000, 9000, null]] as const) {
      const b = barraDeVueltas(rpm, corte, aguanta);
      expect(b.llena).toBeGreaterThanOrEqual(0);
      expect(b.llena).toBeLessThanOrEqual(100);
      expect(b.marca).toBeGreaterThan(50);
      expect(b.marca).toBeLessThanOrEqual(100);
      expect(b.pasa).toBe(rpm >= corte);
    }
  });
  it('las rpm van sin punto de miles hasta 9999, como en el contrato', () => {
    expect([entero(7200.4), entero(10160)]).toEqual(['7200', '10.160']);
  });
});

it('H4 de la revisión en vivo: en Auto no pide soltar el gas mientras quede marcha; en la última, en reversa y en Manual sí', () => {
  const t = (puesta: number, modo: 'automatico' | 'manual' = 'automatico') => subeSola({ falta: null, modo, puesta, marchas: 7 });
  expect([t(0), t(1), t(6)]).toEqual([true, true, true]);
  expect([t(7), t(-1), t(3, 'manual'), subeSola(undefined)]).toEqual([false, false, false, false]);
});

it('H9: rebotando en el corte (ruedas patinando con mucho nitroso), un golpe de empuje no es «Por romperse» hasta que el daño se acumula', () => {
  const golpe = (dano: number) => con({ rpm: 7150, dano, esfuerzo: { uso: 27 / 22, cifras: { que: 'empuje en los pistones', valor: 27, limite: 22, unidad: 'bar' } } as EstadoMotorPropio['esfuerzo'] });
  expect(dice(golpe(0.1), { enCorte: true })).toBe('corte | En el corte. A 7200 rpm no sube más: suelta el gas.');
  expect(dice(golpe(0.3), { enCorte: true })).toMatch(/^cerca \| Por romperse/);
  expect(avisoDelMotor(golpe(0.1), nada)).toBeNull();
  expect(dice({ ...golpe(0.1), rpm: 4000 })).toMatch(/^cerca \| Por romperse/);
});
