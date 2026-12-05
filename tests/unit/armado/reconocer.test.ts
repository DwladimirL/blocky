// F6 tanda 3 (D-63): cilindro + corredera + biela-manivela armada → motor armado, con la carrera y λ de la biela y su configuración paramétrica equivalente.
import { describe, expect, it } from 'vitest';
import { calcularMotorCilindros } from '../../../src/catalogo/motor';
import { primerMotor } from '../../../src/contratos/ejemplos';
import { motoresArmados, reconocerMecanismos } from '../../../src/vehiculo/reconocer-mecanismos';
import { bielaManivela } from '../mecanismos/ayudas';
import { def, dosCilindros, transformado } from './ayudas';

const motorDe = (ms: ReturnType<typeof reconocerMecanismos>) => ms.find((m) => m.tipo === 'motor-armado');

describe('reconocer el motor armado', () => {
  it('«Mi primer motor»: la biela-manivela de siempre y además un motor de 1 cilindro con carrera 100 mm, biela 200 mm y λ 0,25', () => {
    const ms = reconocerMecanismos(primerMotor(), def);
    expect(ms.map((m) => m.tipo)).toEqual(['biela-manivela', 'motor-armado']);
    const m = motorDe(ms)!;
    const c = m.motor!.cilindros[0]!;
    expect(c).toMatchObject({ cilindro: 'k1', piston: ['p1'], biela: ['d1'], carreraMm: 100, largoBielaMm: 200, desfaseMm: 0, anguloPasadorGrados: 0 });
    expect(c.lambda).toBeCloseTo(0.25, 6);
    expect(m.motor!.ciguenal).toEqual(['c1']);
    expect(m.motor!.configuracion).toMatchObject({ cilindros: [{ diametroMm: 80, carreraMm: 100 }], mecanica: { largoBielaMm: 200, compresion: 10, mezcla: 1, avanceGrados: 15 } });
    expect(m.avisos).toEqual([]);
  });

  it('sus cifras salen de `calcularMotorCilindros` con la configuración equivalente; cada una con unidad y qué la mueve', () => {
    const m = motorDe(reconocerMecanismos(primerMotor(), def))!;
    const res = calcularMotorCilindros(m.motor!.configuracion);
    const valor = (n: string) => m.cifras.find((c) => c.nombre === n)!.valor;
    expect(valor('Cilindrada')).toBe(Math.round(res.cilindradaCm3).toLocaleString('es'));
    expect(valor('Par máximo')).toBe((Math.round(res.parMaxNm * 10) / 10).toLocaleString('es'));
    expect(res.curva).toHaveLength(13);
    expect(res.detonacion?.nivel).toBe('ninguna');
    expect(m.cifras.every((c) => c.unidad && c.queLaMueve)).toBe(true);
  });

  it('la mecánica del cilindro (compresión, mezcla, avance) y su diámetro entran al motor; la detonación sale como aviso', () => {
    const m = motorDe(reconocerMecanismos(primerMotor({ diametroMm: 100, mecanica: { compresion: 14, mezcla: 1.1, avanceGrados: 35 } }), def))!;
    expect(m.motor!.configuracion.cilindros[0]!.diametroMm).toBe(100);
    expect(calcularMotorCilindros(m.motor!.configuracion).detonacion!.nivel).toBe('fuerte');
    expect(m.avisos.join(' ')).toMatch(/Detona fuerte/);
  });

  it('otra manivela da otra carrera: 0,06 m → 120 mm', () => {
    const [m] = motoresArmados(primerMotor({ radioM: 0.06, largoBielaM: 0.22 }), def);
    expect(m!.cilindros[0]!.carreraMm).toBe(120);
    expect(m!.cilindros[0]!.largoBielaMm).toBe(220);
  });

  it('varios cilindros sobre el mismo cigüeñal son un solo motor y suman cilindrada y par', () => {
    const [uno] = motoresArmados(primerMotor(), def);
    const ms = motoresArmados(dosCilindros(), def);
    expect(ms).toHaveLength(1);
    const dos = ms[0]!;
    expect(dos.cilindros.map((c) => c.cilindro)).toEqual(['k1', 'k2']);
    expect(dos.cilindros[1]!.anguloPasadorGrados).toBeCloseTo(180, 3);
    const r1 = calcularMotorCilindros(uno!.configuracion);
    const r2 = calcularMotorCilindros(dos.configuracion);
    expect(r2.cilindros).toHaveLength(2);
    expect(r2.cilindradaCm3).toBeCloseTo(2 * r1.cilindradaCm3, 6);
    expect(r2.parMaxNm).toBeCloseTo(2 * r1.parMaxNm, 6);
  });

  it('sin tanque cableado lo reconoce igual y avisa que no arranca', () => {
    const m = motorDe(reconocerMecanismos(primerMotor({ sinTanque: true }), def))!;
    expect(m.avisos.join(' ')).toMatch(/Sin tanque cableado al cilindro/);
  });

  it('sin cilindro no hay motor: «Mi primera biela» sigue siendo solo una biela-manivela', () => {
    expect(reconocerMecanismos(bielaManivela(), def).map((m) => m.tipo)).toEqual(['biela-manivela']);
    expect(motoresArmados(bielaManivela(), def)).toEqual([]);
  });

  it('un cilindro de costado (su eje no va a lo largo de la corredera) no es la guía: no hay motor', () => {
    const g = primerMotor();
    g.piezas.find((p) => p.uid === 'k1')!.rotacion = [0, 0, 90];
    expect(motoresArmados(g, def)).toEqual([]);
  });

  it('criterio 10: el mismo armado con otros nombres, girado 90° y en otro sitio da las mismas cifras', () => {
    const [a] = motoresArmados(primerMotor(), def);
    const [b] = motoresArmados(transformado(primerMotor(), 90, [3, 0, -2], 'otro-'), def);
    expect(b).toBeDefined();
    expect(b!.cilindros[0]!.cilindro).toBe('otro-k1');
    expect(b!.cilindros[0]!.carreraMm).toBeCloseTo(a!.cilindros[0]!.carreraMm, 3);
    expect(b!.cilindros[0]!.largoBielaMm).toBeCloseTo(a!.cilindros[0]!.largoBielaMm, 3);
    expect(calcularMotorCilindros(b!.configuracion).parMaxNm).toBeCloseTo(calcularMotorCilindros(a!.configuracion).parMaxNm, 3);
  });
});
