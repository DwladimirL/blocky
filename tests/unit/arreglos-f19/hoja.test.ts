// BL-T19-ARREGLOS · H2, H5 y H8: la hoja no promete lo que el carro no hace, y dice qué le falta.
import { beforeAll, describe, expect, it } from 'vitest';
import { ejemplosDelTaller } from '../../../src/arranque/ejemplos';
import { diagnosticarTaller } from '../../../src/diagnostico/diagnostico';
import { iniciarRapier } from '../../../src/fisica/simulacion';
import { calcularHoja, MOTIVO_POTENCIA_CILINDROS } from '../../../src/stats/calculo';
import { cifrasTransmision } from '../../../src/stats/transmision';
import { motorSinRuedas } from '../../../src/transmision';
import { carroCompleto, chasisDeEscalera, correr, def, probar, RECTA, sin, uidDe } from './ayudas';

beforeAll(iniciarRapier);

describe('H2 · el carro que no anda', () => {
  it.each(['motor-cilindros', 'motor-electrico'] as const)('con %s y sin transmisión, par y velocidad salen «—» con lo que falta, y el consejo lo nombra', (motor) => {
    const g = chasisDeEscalera(motor);
    const h = calcularHoja(g, def);
    for (const c of [h.velocidadMax, h.parRueda, h.aceleracion]) expect(c, c.clave).toMatchObject({ valor: null, motivo: expect.stringContaining('falta la transmisión') });
    const d = diagnosticarTaller(g, def, h);
    expect(d.causantes[0]).toMatchObject({ uid: 'm1', motivo: expect.stringContaining('falta la transmisión') });
  });

  it('sin el acople, lo que falta es el acople; suelto del motor, también se dice', () => {
    const g = carroCompleto();
    const a = uidDe(g, 'acople');
    expect(calcularHoja(sin(g, a), def).parRueda).toMatchObject({ valor: null, motivo: expect.stringContaining('falta el acople') });
    const suelto = { ...g, uniones: g.uniones.filter((u) => !(u.a.pieza === 'm1' && u.b.pieza === a) && !(u.b.pieza === 'm1' && u.a.pieza === a)) };
    expect(motorSinRuedas(suelto, def)).toMatchObject({ motor: 'm1', falta: 'suelto' });
  });

  it('un carro de antes, que anda por cable, sigue igual: tiene par y nadie le pide una transmisión', () => {
    const carro = ejemplosDelTaller(def).carro!();
    expect(motorSinRuedas(carro, def)).toBeNull();
    const h = calcularHoja(carro, def);
    expect(h.velocidadMax.valor).toBeGreaterThan(20);
    const s = probar(carro);
    correr(s, 3, 1);
    expect(s.telemetria.velocidadKmh).toBeGreaterThan(20);
  });
});

describe('H5 · con motor de cilindros no se dice «no hay motor»', () => {
  it('la Potencia manda a «Potencia del motor», y las dos autonomías se distinguen por su nombre', () => {
    const h = calcularHoja(carroCompleto(), def);
    expect(h.potencia).toMatchObject({ valor: null, motivo: MOTIVO_POTENCIA_CILINDROS });
    expect(MOTIVO_POTENCIA_CILINDROS).toContain(h.potenciaMotor.nombre);
    expect(h.autonomia.nombre).not.toBe(h.autonomiaCombustible.nombre);
    expect([h.autonomia.nombre, h.autonomiaCombustible.nombre]).toEqual(['Autonomía de la batería', 'Autonomía del combustible']);
  });
  it('sin ningún motor sí lo dice', () => {
    expect(calcularHoja(sin(chasisDeEscalera(), 'm1'), def).potencia.motivo).toBe('no hay motor');
  });
});

describe('H8 · las velocidades de la hoja son las que el carro alcanza', () => {
  const AJUSTES = { fabrica: {}, 'dos marchas': { 'caja-marchas': { marchas: [2, 1] } }, convertidor: { acople: { acople: 'convertidor' as const } } };
  const casos = (['motor-cilindros', 'motor-electrico'] as const).flatMap((m) => (Object.keys(AJUSTES) as (keyof typeof AJUSTES)[]).map((a) => [m, a] as const));
  it.each(casos)('%s, %s: la máxima a 5 y de 0 a 30 a 15 por ciento de lo medido', (motor, ajuste) => {
    const g = carroCompleto(motor, AJUSTES[ajuste]);
    const h = calcularHoja(g, def);
    const s = probar(g, RECTA);
    correr(s, 0.5, 0);
    let [max, a30] = [0, 0];
    correr(s, motor === 'motor-cilindros' ? 45 : 25, 1, (t) => {
      max = Math.max(max, s.telemetria.velocidadKmh);
      if (!a30 && s.telemetria.velocidadKmh >= 30) a30 = t;
    });
    expect(Math.abs(h.velocidadMax.valor! / max - 1), `hoja ${h.velocidadMax.valor}, medida ${max}`).toBeLessThan(0.05);
    expect(Math.abs(h.aceleracion.valor! / a30 - 1), `hoja ${h.aceleracion.valor}, medido ${a30}`).toBeLessThan(0.15);
  });

  it('cada marcha dice hasta dónde llega de verdad: las largas no llegan a las vueltas del motor', () => {
    const g = carroCompleto();
    const marchas = cifrasTransmision(g, def)[0]!.hoja.marchas.filter((m) => m.marcha > 0).map((m) => m.velocidad.valor!);
    expect(Math.max(...marchas)).toBeCloseTo(calcularHoja(g, def).velocidadMax.valor!, 3);
    // Con más marcha y el mismo motor, la 5.ª no corre más que la 4.ª: ya no hay agarre para empujar más aire.
    expect(marchas[4]!).toBeCloseTo(marchas[3]!, 1);
    expect(marchas[0]!).toBeLessThan(marchas[1]!);
  });

  it('con una rueda motriz en el aire no inventa una velocidad ni pone 0', () => {
    expect(calcularHoja(sin(carroCompleto(), 'r1'), def).velocidadMax).toMatchObject({ valor: null, motivo: expect.stringContaining('no agarran') });
  });
});
