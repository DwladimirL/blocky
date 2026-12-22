// BL-T17-HOJA (D-154, D-155): la hoja cuenta los motores armados a mano, no contradice a la prueba y no repite el reconocimiento de un grafo que no cambió.
import { beforeAll, describe, expect, it } from 'vitest';
import { calcularMotorCilindros } from '../../../src/catalogo/motor/calculo';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { primerMotor } from '../../../src/contratos/ejemplos';
import { iniciarRapier } from '../../../src/fisica/simulacion';
import { calcularHoja, MOTIVO_POTENCIA_ARMADO } from '../../../src/stats/calculo';
import { motoresArmados } from '../../../src/vehiculo/reconocer-mecanismos';
import { carroArmado, carroSinMotor, conMotor, conMotorDeCatalogo, correr, def, vehiculoGrande } from './ayudas';

beforeAll(async () => {
  await iniciarRapier();
});

/** El segundo motor va encima del primero: colgado atrás, el carro se sienta y arrastra la cola. */
const dosMotores = (): GrafoVehiculo => conMotor(carroArmado('con'), primerMotor(), 'z', [0, 2.5, 0]);
const parDe = (g: GrafoVehiculo) => motoresArmados(g, def).map((m) => calcularMotorCilindros(m.configuracion).parMaxNm);

describe('la hoja con motores armados', () => {
  it('con uno: par en las ruedas, 0 a 30 y potencia salen de él, con unidad y qué los mueve', () => {
    const g = carroArmado('con');
    const h = calcularHoja(g, def);
    expect(h.parRueda.valor).toBeCloseTo(parDe(g)[0]!, 6);
    expect(h.aceleracion.valor).toBeGreaterThan(0);
    expect(h.potenciaMotor.valor).toBeGreaterThan(0);
    for (const c of [h.parRueda, h.aceleracion, h.potenciaMotor]) {
      expect(c.unidad).not.toBe('');
      expect(c.queLaMueve).not.toBe('');
      expect(c.motivo).toBeUndefined();
    }
    expect(h.potencia).toMatchObject({ valor: null, motivo: MOTIVO_POTENCIA_ARMADO });
  });

  it('con dos suma el par de los dos y baja el 0 a 30', () => {
    const g = dosMotores();
    expect(motoresArmados(g, def)).toHaveLength(2);
    const [uno, dos] = [calcularHoja(carroArmado('con'), def), calcularHoja(g, def)];
    expect(dos.parRueda.valor).toBeCloseTo(2 * uno.parRueda.valor!, 6);
    expect(dos.potenciaMotor.valor).toBeCloseTo(2 * uno.potenciaMotor.valor!, 6);
    expect(dos.aceleracion.valor!).toBeLessThan(uno.aceleracion.valor!);
  });

  it('armado y de catálogo a la vez: suma los dos; el que no tiene combustible no cuenta', () => {
    const [armado] = parDe(carroArmado('con'));
    const deCatalogo = calcularHoja(conMotorDeCatalogo(carroArmado('sin-cable'), 'at1'), def).parRueda.valor!;
    expect(calcularHoja(conMotorDeCatalogo(carroArmado('con'), 'at1'), def).parRueda.valor).toBeCloseTo(armado! + deCatalogo, 6);
    expect(calcularHoja(conMotorDeCatalogo(carroArmado('con'), null), def).parRueda.valor).toBeCloseTo(armado!, 6);
  });

  it('lo que no se puede calcular sale «—» con su motivo real', () => {
    for (const caso of ['sin-tanque', 'sin-cable'] as const) {
      const h = calcularHoja(carroArmado(caso), def);
      for (const c of [h.parRueda, h.aceleracion, h.velocidadMax]) expect(c, `${caso}: ${c.nombre}`).toMatchObject({ valor: null, motivo: 'ningún tanque con combustible tiene cable al motor de cilindros' });
    }
    // En la mesa, sin ruedas: tiene motor, pero nada que mover.
    const mesa = calcularHoja(primerMotor(), def);
    for (const c of [mesa.parRueda, mesa.aceleracion]) expect(c).toMatchObject({ valor: null, motivo: 'no hay ruedas' });
    expect(calcularHoja(carroSinMotor(), def).parRueda).toMatchObject({ valor: null, motivo: 'no hay motor de cilindros' });
  });
});

describe('la hoja y la prueba no se contradicen', () => {
  const casos: Record<string, () => GrafoVehiculo> = {
    'con tanque': () => carroArmado('con'),
    'sin tanque': () => carroArmado('sin-tanque'),
    'tanque sin cable': () => carroArmado('sin-cable'),
    'dos armados': dosMotores,
    'armado y de catálogo': () => conMotorDeCatalogo(carroArmado('con'), 'at1'),
    'armado sin cable y de catálogo': () => conMotorDeCatalogo(carroArmado('sin-cable'), 'at1'),
    'los dos sin cable': () => conMotorDeCatalogo(carroArmado('sin-cable'), null),
  };
  it.each(Object.keys(casos))('%s', (id) => {
    const g = casos[id]!();
    const hoja = calcularHoja(g, def);
    // Contra el mismo vehículo sin acelerar: uno cargado de un lado rueda un poco solo.
    const [aFondo, suelto] = [correr(g, 6).kmh, correr(g, 6, { acelerar: 0 }).kmh];
    if (hoja.parRueda.valor !== null) expect(aFondo - suelto).toBeGreaterThan(4);
    else {
      expect(hoja.parRueda.motivo).toBeTruthy();
      expect(aFondo).toBeCloseTo(suelto, 6);
    }
  });
});

describe('un solo reconocimiento por grafo', () => {
  it('el mismo grafo da el mismo resultado sin repetirlo; uno cambiado se vuelve a reconocer', () => {
    const g = carroArmado('con');
    const m = motoresArmados(g, def);
    expect(motoresArmados(g, def)).toBe(m);
    calcularHoja(g, def);
    expect(motoresArmados(g, def)).toBe(m);
    expect(motoresArmados({ ...g, uniones: g.uniones.filter((u) => u.uid !== 'au5') }, def)).toEqual([]);
    // También si alguien le quita una unión en sitio.
    g.uniones.splice(g.uniones.findIndex((u) => u.uid === 'au5'), 1);
    expect(motoresArmados(g, def)).toEqual([]);
  });

  it('ritmo: la hoja entera de 100 piezas con un motor de 40 (mediana, grafo nuevo cada vez)', () => {
    const base = vehiculoGrande();
    expect(base.piezas).toHaveLength(100);
    expect(motoresArmados(base, def)[0]!.cilindros).toHaveLength(4);
    const copias = Array.from({ length: 200 }, () => structuredClone(base));
    const ms = copias.map((g) => {
      const t = performance.now();
      calcularHoja(g, def);
      return performance.now() - t;
    });
    const medidos = ms.slice(50).sort((a, b) => a - b);
    const mediana = medidos[Math.floor(medidos.length / 2)]!;
    console.log(`[BL-T17-HOJA] hoja de 100 piezas con motor de 40: mediana ${mediana.toFixed(2)} ms (tope 4 ms, D-155)`);
    // El tope de 4 ms se mide con la máquina libre (≈ 1,7 ms); aquí corre junto a las demás pruebas, así que solo cae si se dispara.
    expect(mediana).toBeLessThan(12);
  });
});
