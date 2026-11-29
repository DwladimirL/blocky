// Hoja de stats del tren motriz: par en rueda, velocidad máxima y aceleración estimados con los motores de cilindros y la transmisión,
// cada cifra con su unidad y qué la mueve, y contrastados con lo que mide la física con las mismas fórmulas.
import { beforeAll, describe, expect, it } from 'vitest';
import { calcularMotorCilindros, CONFIGURACION_MOTOR_BASE } from '../../../src/catalogo/motor';
import { camionDeReferencia } from '../../../src/mundo/camion-referencia';
import { calcularHoja } from '../../../src/stats/calculo';
import { CLAVES_TREN, cifrasTren, motoresConCombustible } from '../../../src/stats/tren';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { CARRO_EJEMPLO } from '../../../src/contratos/ejemplos';
import { Banco, def, iniciarRapier, pasosHasta } from './ayudas';

const PAR_MOTOR = calcularMotorCilindros(CONFIGURACION_MOTOR_BASE).parMaxNm;

beforeAll(async () => {
  await iniciarRapier();
});

describe('par en rueda', () => {
  it('con una caja 3:1 el par en las ruedas es 3 veces el del motor; con dos motores, el doble', () => {
    expect(cifrasTren(camionDeReferencia({ motores: 1 }), def).parRueda.valor).toBeCloseTo(3 * PAR_MOTOR, 6);
    expect(cifrasTren(camionDeReferencia({ motores: 2 }), def).parRueda.valor).toBeCloseTo(6 * PAR_MOTOR, 6);
  });

  it('un eje débil baja el par en rueda a lo que aguanta: con ejes de madera, 580 N·m en vez de 1 060', () => {
    const par = cifrasTren(camionDeReferencia({ motores: 2, materialEje: 'madera' }), def).parRueda.valor!;
    expect(par).toBeLessThan(600);
    expect(par).toBeGreaterThan(570);
  });
});

describe('aceleración y velocidad máxima: la estimación contra la medida', () => {
  for (const motores of [1, 2] as const) {
    it(`el camión de ${motores} motor(es): el tiempo de 0 a 30 km/h estimado queda a menos de 12 % del medido`, () => {
      const g = camionDeReferencia({ motores });
      const estimado = cifrasTren(g, def).aceleracion.valor!;
      const b = new Banco(g);
      const medido = pasosHasta(b, 30) / 60;
      b.liberar();
      // eslint-disable-next-line no-console
      console.log(`${motores} motor(es): 0 a 30 km/h estimado ${estimado.toFixed(2)} s, medido ${medido.toFixed(2)} s`);
      expect(Math.abs(estimado - medido) / medido).toBeLessThan(0.12);
    });

    it(`el camión de ${motores} motor(es): la velocidad máxima de la hoja queda a menos de 10 % de la medida a fondo`, () => {
      const g = camionDeReferencia({ motores });
      const estimada = calcularHoja(g, def).velocidadMax.valor!;
      const b = new Banco(g);
      b.correr(60, {});
      b.correr(60 * 60, { acelerar: 1 });
      const medida = b.rapidez * 3.6;
      b.liberar();
      // eslint-disable-next-line no-console
      console.log(`${motores} motor(es): velocidad máxima estimada ${estimada.toFixed(1)} km/h, medida ${medida.toFixed(1)} km/h`);
      expect(Math.abs(estimada - medida) / medida).toBeLessThan(0.1);
    });
  }

  it('dos motores aceleran más: la cifra de tiempo baja y la velocidad máxima sube', () => {
    const uno = camionDeReferencia({ motores: 1 });
    const dos = camionDeReferencia({ motores: 2 });
    expect(cifrasTren(dos, def).aceleracion.valor!).toBeLessThan(cifrasTren(uno, def).aceleracion.valor!);
    expect(calcularHoja(dos, def).velocidadMax.valor!).toBeGreaterThan(calcularHoja(uno, def).velocidadMax.valor!);
  });

  it('un carro eléctrico de F0 sigue con su velocidad máxima de siempre (el tren no la cambia)', () => {
    const v = calcularHoja(CARRO_EJEMPLO, def).velocidadMax.valor!;
    expect(v).toBeGreaterThan(50);
    expect(v).toBeLessThan(100);
  });
});

describe('sin dato: «—» con su motivo, nunca 0', () => {
  const sinTanque: GrafoVehiculo = (() => {
    const g = camionDeReferencia();
    return { ...g, cables: [] };
  })();
  const sinMotor: GrafoVehiculo = (() => {
    const g = camionDeReferencia();
    return { ...g, piezas: g.piezas.filter((p) => !p.uid.startsWith('motor-')), uniones: g.uniones.filter((u) => !u.a.pieza.startsWith('motor-') && !u.b.pieza.startsWith('motor-')), cables: [], controles: g.controles.filter((c) => !c.pieza.startsWith('motor-')) };
  })();

  it('sin cable del tanque al motor no hay par ni velocidad máxima, y dicen por qué', () => {
    expect(motoresConCombustible(sinTanque, def).size).toBe(0);
    const t = cifrasTren(sinTanque, def);
    expect(t.parRueda.valor).toBeNull();
    expect(t.parRueda.motivo).toMatch(/tanque/);
    expect(t.aceleracion.valor).toBeNull();
    const v = calcularHoja(sinTanque, def).velocidadMax;
    expect(v.valor).toBeNull();
    expect(v.motivo).toMatch(/tanque/);
  });

  it('sin motor de cilindros el tren no tiene cifras', () => {
    const t = cifrasTren(sinMotor, def);
    expect(t.parRueda.valor).toBeNull();
    expect(t.parRueda.motivo).toBe('no hay motor de cilindros');
    expect(calcularHoja(sinMotor, def).velocidadMax.valor).toBeNull();
  });

  it('un motor unido a una caja pero sin camino a ninguna rueda lo dice', () => {
    const g = camionDeReferencia({ motores: 1 });
    const cortado = { ...g, uniones: g.uniones.filter((u) => !(u.a.pieza === 'caja' && u.b.pieza === 'eje-tras')) };
    const t = cifrasTren(cortado, def);
    expect(t.parRueda.valor).toBeNull();
    expect(t.parRueda.motivo).toMatch(/camino/);
  });
});

describe('toda cifra lleva unidad y dice qué la sube o la baja', () => {
  it('las cifras del tren motriz, con motor y sin él', () => {
    for (const g of [camionDeReferencia(), CARRO_EJEMPLO]) {
      const t = cifrasTren(g, def);
      for (const k of CLAVES_TREN) {
        expect(t[k].unidad.trim()).not.toBe('');
        expect(t[k].queLaMueve.trim()).not.toBe('');
        expect(t[k].estimada).toBe(true);
        if (t[k].valor === null) expect(t[k].motivo).toBeTruthy();
      }
    }
  });
});
