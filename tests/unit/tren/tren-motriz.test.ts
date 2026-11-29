// Contrato `tren-motriz` (D-30) y `capacidad-carga` (D-31), con números y sin Rapier: el camino de fuerza de cada motor, el par que llega
// a cada rueda, el reparto entre ruedas y entre motores, y lo que pasa cuando una pieza del camino aguanta menos de lo que se pide.
import { describe, expect, it } from 'vitest';
import { capacidadDeSeccion } from '../../../src/catalogo/materiales';
import { calcularMotorCilindros, CONFIGURACION_MOTOR_BASE } from '../../../src/catalogo/motor';
import { crearCajaFija, DIAMETRO_EJE_M, parMaxEjeNm, PIEZA_EJE } from '../../../src/catalogo/transmision';
import { calcularTren, capacidadParDePiezaNm, planTren } from '../../../src/fisica/tren-motriz';
import { catalogoCon, grafoDe } from './ayudas';

const PAR_MOTOR = calcularMotorCilindros(CONFIGURACION_MOTOR_BASE).parMaxNm; // ≈ 177 N·m
const POTENCIA_W = calcularMotorCilindros(CONFIGURACION_MOTOR_BASE).potenciaKW * 1000;
const def = catalogoCon();
const M = 'motor-cilindros';
const E = 'eje-transmision';
const C = 'caja-cambios';
const R = 'rueda';

const todoAFondo = (uids: string[]) => Object.fromEntries(uids.map((u) => [u, 1]));

describe('tren-motriz: el camino de fuerza', () => {
  it('un motor unido directo a una rueda la mueve con su par, sin multiplicarlo', () => {
    const g = grafoDe({ piezas: [{ uid: 'm', tipo: M }, { uid: 'r', tipo: R }], uniones: [['m', 'r', 'x+', 'eje']] });
    const plan = planTren(g, def);
    expect(plan.implicito).toBe(false);
    expect(plan.motores[0]!.modo).toBe('directo');
    expect(plan.motores[0]!.ramas.map((r) => [r.rueda, r.ganancia])).toEqual([['r', 1]]);
    const s = calcularTren(plan, { acelerador: todoAFondo(['m']) });
    expect(s.parRuedaNm.get('r')).toBeCloseTo(PAR_MOTOR, 6);
    expect(s.limites).toEqual([]);
  });

  it('con una caja 3:1 el par llega a una rueda que no está unida al motor, multiplicado por 3', () => {
    const g = grafoDe({
      piezas: [{ uid: 'm', tipo: M }, { uid: 'c', tipo: C }, { uid: 'e', tipo: E }, { uid: 'r', tipo: R }],
      uniones: [['m', 'c', 'z+', 'entrada'], ['c', 'e', 'salida', 'x-'], ['e', 'r', 'x+', 'eje']],
    });
    const plan = planTren(g, def);
    expect(plan.motores[0]!.modo).toBe('transmision');
    expect(plan.motores[0]!.ramas[0]!.piezas).toEqual(['m', 'c', 'e', 'r']);
    const s = calcularTren(plan, { acelerador: todoAFondo(['m']) });
    expect(s.parRuedaNm.get('r')).toBeCloseTo(3 * PAR_MOTOR, 6);
  });

  it('dos cajas en serie multiplican sus relaciones; entrar por la salida invierte la relación', () => {
    const doble = catalogoCon([crearCajaFija('caja-2', 'Caja 2:1', 2)]);
    const g = grafoDe({
      piezas: [{ uid: 'm', tipo: M }, { uid: 'c1', tipo: C }, { uid: 'c2', tipo: 'caja-2' }, { uid: 'r', tipo: R }],
      uniones: [['m', 'c1', 'z+', 'entrada'], ['c1', 'c2', 'salida', 'entrada'], ['c2', 'r', 'salida', 'eje']],
    });
    expect(calcularTren(planTren(g, doble), { acelerador: todoAFondo(['m']) }).parRuedaNm.get('r')).toBeCloseTo(6 * PAR_MOTOR, 6);
    // El motor se une por la salida de la caja: el par baja a un tercio (la caja funciona al revés).
    const alReves = grafoDe({ piezas: [{ uid: 'm', tipo: M }, { uid: 'c', tipo: C }, { uid: 'r', tipo: R }], uniones: [['m', 'c', 'z+', 'salida'], ['c', 'r', 'entrada', 'eje']] });
    expect(calcularTren(planTren(alReves, def), { acelerador: todoAFondo(['m']) }).parRuedaNm.get('r')).toBeCloseTo(PAR_MOTOR / 3, 6);
  });

  it('un eje con dos ruedas las mueve en partes iguales y no pierde par en el reparto', () => {
    const g = grafoDe({
      piezas: [{ uid: 'm', tipo: M }, { uid: 'e', tipo: E }, { uid: 'r1', tipo: R }, { uid: 'r2', tipo: R }],
      uniones: [['m', 'e', 'z+', 'y+'], ['e', 'r1', 'x+', 'eje'], ['e', 'r2', 'x-', 'eje']],
    });
    const s = calcularTren(planTren(g, def), { acelerador: todoAFondo(['m']) });
    expect(s.parRuedaNm.get('r1')).toBeCloseTo(PAR_MOTOR / 2, 6);
    expect(s.parRuedaNm.get('r2')).toBeCloseTo(PAR_MOTOR / 2, 6);
    expect((s.parRuedaNm.get('r1') ?? 0) + (s.parRuedaNm.get('r2') ?? 0)).toBeCloseTo(PAR_MOTOR, 6);
  });

  it('dos motores en el mismo camino suman su par en la rueda; con un solo motor es la mitad', () => {
    const uno = grafoDe({ piezas: [{ uid: 'a', tipo: M }, { uid: 'e', tipo: E }, { uid: 'r', tipo: R }], uniones: [['a', 'e', 'z+', 'x-'], ['e', 'r', 'x+', 'eje']] });
    const dos = grafoDe({
      piezas: [{ uid: 'a', tipo: M }, { uid: 'b', tipo: M }, { uid: 'e', tipo: E }, { uid: 'r', tipo: R }],
      uniones: [['a', 'e', 'z+', 'x-'], ['b', 'e', 'base', 'y+'], ['e', 'r', 'x+', 'eje']],
    });
    const parUno = calcularTren(planTren(uno, def), { acelerador: todoAFondo(['a']) }).parRuedaNm.get('r')!;
    const parDos = calcularTren(planTren(dos, def), { acelerador: todoAFondo(['a', 'b']) }).parRuedaNm.get('r')!;
    expect(parDos).toBeCloseTo(2 * parUno, 6);
  });

  it('el acelerador escala el par; con el acelerador hacia atrás el par es negativo; sin acelerador, 0', () => {
    const g = grafoDe({ piezas: [{ uid: 'm', tipo: M }, { uid: 'r', tipo: R }], uniones: [['m', 'r', 'x+', 'eje']] });
    const plan = planTren(g, def);
    expect(calcularTren(plan, { acelerador: { m: 0.5 } }).parRuedaNm.get('r')).toBeCloseTo(PAR_MOTOR / 2, 6);
    expect(calcularTren(plan, { acelerador: { m: -1 } }).parRuedaNm.get('r')).toBeCloseTo(-PAR_MOTOR, 6);
    expect(calcularTren(plan, { acelerador: { m: 0 } }).parRuedaNm.get('r') ?? 0).toBe(0);
  });

  it('un motor sin camino a ninguna rueda no mueve nada y se dice', () => {
    const g = grafoDe({ piezas: [{ uid: 'm', tipo: M }, { uid: 'e', tipo: E }, { uid: 'r', tipo: R }], uniones: [['m', 'e', 'z+', 'x-']] });
    const s = calcularTren(planTren(g, def), { acelerador: todoAFondo(['m']) });
    expect(s.sinCamino).toEqual(['m']);
    expect(s.parRuedaNm.size).toBe(0);
  });

  it('sin piezas de transmisión ni motor unido a una rueda, reparte por cable: su par entra al montón común y se suma', () => {
    const g = grafoDe({ piezas: [{ uid: 'a', tipo: M }, { uid: 'b', tipo: M }, { uid: 'r', tipo: R }], uniones: [] });
    const plan = planTren(g, def);
    expect(plan.implicito).toBe(true);
    const s = calcularTren(plan, { acelerador: todoAFondo(['a', 'b']) });
    expect(s.implicito.parNm).toBeCloseTo(2 * PAR_MOTOR, 6);
    expect(s.implicito.potenciaW).toBeCloseTo(2 * POTENCIA_W, 3);
    expect(s.parRuedaNm.size).toBe(0);
    // Un motor sin orden de acelerar no aporta.
    expect(calcularTren(plan, { acelerador: todoAFondo(['a']) }).implicito.parNm).toBeCloseTo(PAR_MOTOR, 6);
  });
});

describe('tren-motriz: combustible y curva de potencia', () => {
  const g = grafoDe({ piezas: [{ uid: 'm', tipo: M }, { uid: 'r', tipo: R }], uniones: [['m', 'r', 'x+', 'eje']] });
  const plan = planTren(g, def);

  it('sin combustible el motor da 0 de par y lo dice; con la mitad, la mitad', () => {
    const sin = calcularTren(plan, { acelerador: { m: 1 }, combustible: { m: 0 } });
    expect(sin.parRuedaNm.get('r') ?? 0).toBe(0);
    expect(sin.sinCombustible).toEqual(['m']);
    const mitad = calcularTren(plan, { acelerador: { m: 1 }, combustible: { m: 0.5 } });
    expect(mitad.parRuedaNm.get('r')).toBeCloseTo(PAR_MOTOR / 2, 6);
    expect(mitad.sinCombustible).toEqual([]);
  });

  it('a muchas rpm el par baja por la potencia (P ÷ ω) y pasado el tope de giro el motor no empuja más', () => {
    const omegaTope = (calcularMotorCilindros(CONFIGURACION_MOTOR_BASE).rpmMax * 2 * Math.PI) / 60;
    // Con la rueda al 95 % del tope de giro: ω del motor > ω de la potencia máxima, así que el par es P ÷ ω.
    const w = omegaTope * 0.95;
    const alto = calcularTren(plan, { acelerador: { m: 1 }, omegaRueda: new Map([['r', w]]) }).parRuedaNm.get('r')!;
    expect(alto).toBeCloseTo(POTENCIA_W / w, 6);
    expect(alto).toBeLessThan(PAR_MOTOR);
    expect(calcularTren(plan, { acelerador: { m: 1 }, omegaRueda: new Map([['r', omegaTope * 1.01]]) }).parRuedaNm.get('r') ?? 0).toBe(0);
    // Con la caja 3:1 el motor gira 3 veces más rápido que la rueda: llega al tope con una rueda a un tercio de ω.
    const conCaja = grafoDe({ piezas: [{ uid: 'm', tipo: M }, { uid: 'c', tipo: C }, { uid: 'r', tipo: R }], uniones: [['m', 'c', 'z+', 'entrada'], ['c', 'r', 'salida', 'eje']] });
    const planCaja = planTren(conCaja, def);
    expect(calcularTren(planCaja, { acelerador: { m: 1 }, omegaRueda: new Map([['r', omegaTope / 3 + 1]]) }).parRuedaNm.get('r') ?? 0).toBe(0);
    expect(calcularTren(planCaja, { acelerador: { m: 1 }, omegaRueda: new Map([['r', omegaTope / 3 - 1]]) }).parRuedaNm.get('r')!).toBeGreaterThan(0);
  });
});

/** Un eje de madera con el diámetro justo para aguantar `parNm` N·m: «una pieza de 100 N·m». */
function ejeQueAguanta(parNm: number) {
  const k = capacidadDeSeccion('madera', { forma: 'redonda', diametroM: 1 }).parMaxNm; // el par crece con d³
  const d = Math.cbrt(parNm / k);
  return { ...PIEZA_EJE, id: `eje-${parNm}`, collider: { tipo: 'cilindro' as const, radio: d / 2, alto: 1, eje: 'x' as const }, material: 'madera' as const, materialesPermitidos: ['madera' as const] };
}

describe('capacidad-carga: lo que aguanta cada pieza del camino (D-31, D-17)', () => {
  it('el material y la sección dan el par que aguanta el eje: la madera de 8 cm ≈ 580 N·m y el acero, 10 veces', () => {
    expect(capacidadDeSeccion('madera', { forma: 'redonda', diametroM: DIAMETRO_EJE_M }).parMaxNm).toBeGreaterThan(560);
    expect(capacidadDeSeccion('madera', { forma: 'redonda', diametroM: DIAMETRO_EJE_M }).parMaxNm).toBeLessThan(600);
    expect(parMaxEjeNm('acero') / parMaxEjeNm('madera')).toBeCloseTo(10, 6);
    // La pieza colocada usa su material: un eje de madera aguanta menos que el de fábrica.
    const g = grafoDe({ piezas: [{ uid: 'e', tipo: E, material: 'madera' }, { uid: 'f', tipo: E }], uniones: [] });
    expect(capacidadParDePiezaNm(g, def, 'e')).toBeCloseTo(parMaxEjeNm('madera'), 6);
    expect(capacidadParDePiezaNm(g, def, 'f')).toBeCloseTo(parMaxEjeNm(), 6);
  });

  it('una pieza de 100 N·m no mueve lo que pide 500: el motor se ahoga, baja a 100 y dice cuánto se pedía', () => {
    const d100 = ejeQueAguanta(100);
    const cat = catalogoCon([d100]);
    expect(capacidadParDePiezaNm(grafoDe({ piezas: [{ uid: 'e', tipo: d100.id }], uniones: [] }), cat, 'e')).toBeCloseTo(100, 6);
    // Tres motores base (≈ 531 N·m en total) empujan por ese eje hasta una rueda.
    const g = grafoDe({
      piezas: [{ uid: 'a', tipo: M }, { uid: 'b', tipo: M }, { uid: 'c', tipo: M }, { uid: 'e', tipo: d100.id }, { uid: 'r', tipo: R }],
      uniones: [['a', 'e', 'z+', 'x-'], ['b', 'e', 'base', 'y+'], ['c', 'e', 'base', 'y-'], ['e', 'r', 'x+', 'eje']],
    });
    const s = calcularTren(planTren(g, cat), { acelerador: todoAFondo(['a', 'b', 'c']) });
    expect(s.parRuedaNm.get('r')).toBeCloseTo(100, 6);
    expect(s.limites).toHaveLength(1);
    expect(s.limites[0]).toMatchObject({ uid: 'e', tipo: 'motor-ahogado' });
    expect(s.limites[0]!.pedidoNm).toBeCloseTo(3 * PAR_MOTOR, 6);
    expect(s.limites[0]!.capacidadNm).toBeCloseTo(100, 6);
    // Cada motor baja en la misma proporción: ninguno se rompe ni se apaga, cada uno da lo que le toca.
    const permitido = s.motores.map((m) => m.fraccionPermitida);
    expect(permitido[0]).toBeCloseTo(100 / (3 * PAR_MOTOR), 6);
    expect(new Set(permitido.map((x) => x.toFixed(9))).size).toBe(1);
  });

  it('pedir menos de lo que aguanta no limita: 1 motor de 177 N·m por una pieza de 500 pasa entero', () => {
    const d500 = ejeQueAguanta(500);
    const cat = catalogoCon([d500]);
    const g = grafoDe({ piezas: [{ uid: 'a', tipo: M }, { uid: 'e', tipo: d500.id }, { uid: 'r', tipo: R }], uniones: [['a', 'e', 'z+', 'x-'], ['e', 'r', 'x+', 'eje']] });
    const s = calcularTren(planTren(g, cat), { acelerador: todoAFondo(['a']) });
    expect(s.limites).toEqual([]);
    expect(s.parRuedaNm.get('r')).toBeCloseTo(PAR_MOTOR, 6);
  });

  it('una caja de cambios multiplica lo que carga la pieza de después: un eje débil tras la caja limita el par de la rueda', () => {
    const d100 = ejeQueAguanta(100);
    const cat = catalogoCon([d100]);
    // Motor → caja 3:1 → eje de 100 N·m → rueda: tras la caja pasan 3 × 177 = 531 N·m.
    const despues = grafoDe({
      piezas: [{ uid: 'm', tipo: M }, { uid: 'c', tipo: C }, { uid: 'e', tipo: d100.id }, { uid: 'r', tipo: R }],
      uniones: [['m', 'c', 'z+', 'entrada'], ['c', 'e', 'salida', 'x-'], ['e', 'r', 'x+', 'eje']],
    });
    const sD = calcularTren(planTren(despues, cat), { acelerador: todoAFondo(['m']) });
    expect(sD.parRuedaNm.get('r')).toBeCloseTo(100, 6);
    expect(sD.limites[0]!.pedidoNm).toBeCloseTo(3 * PAR_MOTOR, 6);
    // El mismo eje antes de la caja solo carga 177 N·m: la rueda recibe (100 ÷ 177) × 3 × 177 = 300 N·m.
    const antes = grafoDe({
      piezas: [{ uid: 'm', tipo: M }, { uid: 'e', tipo: d100.id }, { uid: 'c', tipo: C }, { uid: 'r', tipo: R }],
      uniones: [['m', 'e', 'z+', 'x-'], ['e', 'c', 'x+', 'entrada'], ['c', 'r', 'salida', 'eje']],
    });
    const sA = calcularTren(planTren(antes, cat), { acelerador: todoAFondo(['m']) });
    expect(sA.parRuedaNm.get('r')).toBeCloseTo(300, 6);
    expect(sA.limites[0]).toMatchObject({ uid: 'e', tipo: 'motor-ahogado' });
    expect(sA.limites[0]!.pedidoNm).toBeCloseTo(PAR_MOTOR, 6);
  });

  it('el límite lo pone la pieza más débil del camino, aunque haya otras más fuertes', () => {
    const d100 = ejeQueAguanta(100);
    const cat = catalogoCon([d100]);
    const g = grafoDe({
      piezas: [{ uid: 'm', tipo: M }, { uid: 'fuerte', tipo: E, material: 'acero' }, { uid: 'debil', tipo: d100.id }, { uid: 'r', tipo: R }],
      uniones: [['m', 'fuerte', 'z+', 'x-'], ['fuerte', 'debil', 'x+', 'x-'], ['debil', 'r', 'x+', 'eje']],
    });
    const s = calcularTren(planTren(g, cat), { acelerador: todoAFondo(['m']) });
    expect(s.limites.map((l) => l.uid)).toEqual(['debil']);
  });
});
