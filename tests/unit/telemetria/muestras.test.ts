// BL-MJ-9: el búfer guarda y recorta bien, una muestra cada 100 ms, corrida nueva al reiniciar, y lo no medible sale «—» con su motivo (nunca 0).
import { describe, expect, it } from 'vitest';
import { BuferTelemetria, CAPACIDAD_MUESTRAS, MOTIVOS, RegistroTelemetria, VARIABLES, medir, type ClaveVariable, type Medida } from '../../../src/telemetria/muestras';
import { PruebaFalsa } from './falsa';

const todas = (x: number): Record<ClaveVariable, Medida> => Object.fromEntries(VARIABLES.map((v) => [v.clave, { valor: x }])) as Record<ClaveVariable, Medida>;

describe('BuferTelemetria', () => {
  it('guarda 5 min a una muestra cada 0,1 s (3 000)', () => {
    expect(CAPACIDAD_MUESTRAS).toBe(3000);
    expect(new BuferTelemetria().capacidad).toBe(3000);
  });

  it('guarda en orden y, lleno, recorta lo más viejo', () => {
    const b = new BuferTelemetria(5);
    for (let i = 0; i < 8; i++) b.agregar(i / 10, todas(i));
    expect(b.largo).toBe(5);
    expect([0, 1, 2, 3, 4].map((k) => b.tiempo(k))).toEqual([0.3, 0.4, 0.5, 0.6, 0.7]);
    expect([0, 1, 2, 3, 4].map((k) => b.valor('velocidad', k))).toEqual([3, 4, 5, 6, 7]);
    expect(b.rango('velocidad')).toEqual({ min: 3, max: 7 });
  });

  it('busca la muestra más cercana a un tiempo, también tras dar la vuelta', () => {
    const b = new BuferTelemetria(4);
    for (let i = 0; i < 6; i++) b.agregar(i / 10, todas(i));
    expect(b.cercana(0)).toBe(0);
    expect(b.cercana(0.31)).toBe(1);
    expect(b.cercana(0.36)).toBe(2);
    expect(b.cercana(9)).toBe(3);
  });

  it('guarda lo no medible como null con su motivo, no como 0', () => {
    const b = new BuferTelemetria(3);
    b.agregar(0, { ...todas(1), rpm: { valor: null, motivo: MOTIVOS.sinMotor } });
    expect(b.valor('rpm', 0)).toBeNull();
    expect(b.medible('rpm')).toBe(false);
    expect(b.rango('rpm')).toBeNull();
    expect(b.motivos.rpm).toBe(MOTIVOS.sinMotor);
    expect(b.medible('velocidad')).toBe(true);
  });

  it('vaciar deja el búfer listo para otra corrida', () => {
    const b = new BuferTelemetria(3);
    b.agregar(0, { ...todas(1), rpm: { valor: null, motivo: 'x' } });
    b.vaciar();
    expect(b.largo).toBe(0);
    expect(b.motivos.rpm).toBeNull();
    expect(b.cercana(1)).toBe(-1);
  });
});

describe('medir', () => {
  it('un carro eléctrico: velocidad, rpm, potencia eléctrica, energía usada y altura; combustible «—» con motivo', () => {
    const p = PruebaFalsa.electrico();
    p.telemetria = { ...p.telemetria, velocidadKmh: 36, altitudM: 1.25, rpmMotor: 2400 };
    p.balance = { ...p.balance, consumoW: 15000, cargaTotalWh: 480 };
    const m = medir(p, { cargaWh: 500, litros: 0 });
    expect(m.velocidad.valor).toBe(36);
    expect(m.rpm.valor).toBe(2400);
    expect(m.potencia.valor).toBe(15);
    expect(m.energia.valor).toBe(20);
    expect(m.altura.valor).toBe(1.25);
    expect(m.combustible).toEqual({ valor: null, motivo: MOTIVOS.sinTanque });
  });

  it('sin motor ni batería: rpm, potencia y energía salen «—» con motivo, nunca 0', () => {
    const p = new PruebaFalsa();
    const m = medir(p, { cargaWh: 0, litros: 0 });
    expect(m.rpm).toEqual({ valor: null, motivo: MOTIVOS.sinMotor });
    expect(m.potencia).toEqual({ valor: null, motivo: MOTIVOS.sinBateria });
    expect(m.energia).toEqual({ valor: null, motivo: MOTIVOS.sinBateria });
  });

  it('motor de cilindros con tanque: cuenta litros usados; sin batería la potencia dice que se mide en el banco', () => {
    const p = new PruebaFalsa();
    p.conMotorCilindros = true;
    p.telemetria.rpmMotor = 3000;
    p.balanceCombustible = { ...p.balanceCombustible, capacidadTotalL: 40, litrosTotal: 39.5 };
    const m = medir(p, { cargaWh: 0, litros: 40 });
    expect(m.combustible.valor).toBeCloseTo(0.5, 9);
    expect(m.potencia).toEqual({ valor: null, motivo: MOTIVOS.potenciaCilindros });
  });

  it('en el banco la potencia es la que mide el freno (dinamómetro o ejes)', () => {
    const p = new PruebaFalsa();
    p.telemetria.ejesBanco = [
      { uid: 'a', rpm: 1000, parNm: 10, potenciaKW: 1.5 },
      { uid: 'b', rpm: 1000, parNm: 10, potenciaKW: 2 },
    ];
    expect(medir(p, { cargaWh: 0, litros: 0 }).potencia.valor).toBe(3.5);
    p.telemetria.dinamometro = { uid: 'm', cargaNm: 50, rpm: 3000, parNm: 50, potenciaKW: 15.7, curvaMedida: [] };
    expect(medir(p, { cargaWh: 0, litros: 0 }).potencia.valor).toBe(15.7);
  });

  it('un número que no es finito no se guarda como tal: sale «—» con motivo', () => {
    const p = new PruebaFalsa();
    p.telemetria.velocidadKmh = NaN;
    expect(medir(p, { cargaWh: 0, litros: 0 }).velocidad.valor).toBeNull();
  });
});

describe('RegistroTelemetria', () => {
  it('toma una muestra cada 0,1 s de prueba (10 por segundo), no una por cuadro', () => {
    const r = new RegistroTelemetria();
    const p = PruebaFalsa.electrico();
    r.cuadro(p);
    p.avanzar(3, (q) => r.cuadro(q));
    expect(r.bufer.largo).toBe(31);
    for (let k = 1; k < r.bufer.largo; k++) expect(r.bufer.tiempo(k) - r.bufer.tiempo(k - 1)).toBeCloseTo(0.1, 1);
  });

  it('la energía usada se cuenta desde el inicio de la corrida', () => {
    const r = new RegistroTelemetria();
    const p = PruebaFalsa.electrico();
    p.balance = { ...p.balance, cargaTotalWh: 400 };
    r.cuadro(p);
    p.avanzar(1, (q) => {
      q.balance = { ...q.balance, cargaTotalWh: q.balance.cargaTotalWh - 0.1 };
      r.cuadro(q);
    });
    const ult = r.bufer.largo - 1;
    expect(r.bufer.valor('energia', 0)).toBe(0);
    expect(r.bufer.valor('energia', ult)).toBeCloseTo(6, 6);
  });

  it('fuera de la prueba no muestrea y la corrida queda; una prueba nueva o un reinicio empiezan otra', () => {
    const r = new RegistroTelemetria();
    const p = PruebaFalsa.electrico();
    p.avanzar(1, (q) => r.cuadro(q));
    const largo = r.bufer.largo;
    r.cuadro(null);
    r.cuadro(null);
    expect(r.bufer.largo).toBe(largo);
    expect(r.corridas).toBe(1);
    // Reinicio: el tiempo de la misma prueba vuelve a 0.
    p.tiempoS = 0;
    r.cuadro(p);
    expect(r.corridas).toBe(2);
    expect(r.bufer.largo).toBe(1);
    // Otra prueba.
    const q = PruebaFalsa.electrico();
    r.cuadro(q);
    expect(r.corridas).toBe(3);
  });

  it('más de 5 min de prueba: se queda con los últimos 5 min', () => {
    const r = new RegistroTelemetria();
    const p = PruebaFalsa.electrico();
    p.avanzar(320, (q) => {
      q.telemetria.velocidadKmh = q.tiempoS;
      r.cuadro(q);
    });
    expect(r.bufer.largo).toBe(3000);
    const t0 = r.bufer.tiempo(0);
    const t1 = r.bufer.tiempo(r.bufer.largo - 1);
    expect(t1 - t0).toBeCloseTo(299.9, 0);
    expect(t1).toBeCloseTo(320, 0);
  });
});
