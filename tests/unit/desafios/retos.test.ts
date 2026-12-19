// BL-MJ-8 · los cinco retos con la física de verdad (la misma cadena que la prueba, sin tocarla): cada uno lo logran dos creaciones distintas,
// una creación que no alcanza sale «Falta» con su cifra, y una prueba cortada a mitad sale «Falta» con lo que llegó a medir (o «—» con su motivo).
import { beforeAll, describe, expect, it } from 'vitest';
import { erroresDeResultado, type ResultadoIntento } from '../../../src/contratos/desafios';
import { CARRO_EJEMPLO } from '../../../src/contratos/ejemplos';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { DESAFIOS, textoCorto } from '../../../src/desafios';
import { primerReloj } from '../../../src/editor/ejemplos-mecanismos';
import { camionDeReferencia } from '../../../src/mundo/camion-referencia';
import { coheteGaleria } from '../../../src/primeros-pasos/galeria';
import { carroDeFilas } from '../carro/ayudas';
import { cohete, pilotoVertical } from '../cohete/ayudas';
import { def, iniciarRapier, intentar, type Mando, type Vista } from './ayudas';

beforeAll(async () => {
  await iniciarRapier();
});

/** Lo que todo resultado cumple: contrato sin errores, cifra con unidad y el texto «Logrado: …» o «Falta: …». */
function bienFormado(r: ResultadoIntento): void {
  expect(erroresDeResultado(r)).toEqual([]);
  expect(r.alcanzada.unidad).toBe(r.meta.unidad);
  expect(textoCorto(r)).toMatch(/^(Logrado|Falta): /);
  if (r.alcanzada.valor === null) expect(r.alcanzada.motivo).toBeTruthy();
}

const logrado = (r: ResultadoIntento) => {
  bienFormado(r);
  expect(r.estado, r.motivo).toBe('logrado');
};
const falta = (r: ResultadoIntento) => {
  bienFormado(r);
  expect(r.estado, r.motivo).toBe('falta');
};

const aFondo = (): Mando => ({ acelerar: 1 });
/** A fondo, con un giro corto al salir para no ir derecho a la rampa del terreno de F0. */
const aFondoDesviado = (v: Vista): Mando => ({ acelerar: 1, girar: v.paso < 120 ? 0.3 : 0 });
/** Acelera hasta 55 km/h (desviándose de la rampa) y frena con todo. */
function acelerarYFrenar(): (v: Vista) => Mando {
  let frenando = false;
  return (v) => {
    if (!frenando && (v.muestra?.velocidadKmh ?? 0) >= 55) frenando = true;
    return frenando ? { frenar: true } : { acelerar: 1, girar: v.paso < 90 ? 0.4 : 0 };
  };
}
/** El piloto vertical de las pruebas de vuelo, con el empuje que se pida (`empuje(paso)`). */
function pilotoCohete(empuje: (paso: number) => number = () => 1): (v: Vista) => Mando {
  return (v) => {
    const e = empuje(v.paso);
    const m = pilotoVertical(e)(v.paso, v.ultimo?.estado ?? ({ cuerpos: [] } as never));
    return { acelerar: e, cabeceo: m.cabeceo ?? 0, guinada: m.guinada ?? 0 };
  };
}
const quieto = (): Mando => ({});

/** Un carro de 4 filas con un bloque de acero como carga (≈ 1,3 t). */
function carroConAcero(): GrafoVehiculo {
  const g = carroDeFilas(4);
  g.nombre = 'Carro con carga de acero';
  g.piezas.find((p) => p.uid === 'b1i')!.material = 'acero';
  return g;
}

it('hay cinco retos, los del encargo', () => {
  expect(DESAFIOS.map((d) => d.id)).toEqual(['cuesta', 'carga-500', 'volar-200', 'frenar-50', 'reloj-1min']);
});

describe('Subir la cuesta', () => {
  it('lo logran el carro de ejemplo y el camión de dos motores', () => {
    for (const g of [CARRO_EJEMPLO, camionDeReferencia({ motores: 2 })]) {
      const r = intentar('cuesta', g, aFondo, { maxS: 40 }).resultado;
      logrado(r);
      expect(r.alcanzada.valor).toBeGreaterThanOrEqual(r.meta.valor!);
    }
  });
  it('el camión de un motor se queda a mitad: «Falta» con la altura subida', () => {
    const r = intentar('cuesta', camionDeReferencia({ motores: 1 }), aFondo, { maxS: 40 }).resultado;
    falta(r);
    expect(r.alcanzada.valor).toBeGreaterThan(1);
    expect(r.alcanzada.valor).toBeLessThan(r.meta.valor!);
    expect(r.motivo).toMatch(/^subiste [\d,]+ m de 7,3 m/);
  });
  it('cortada a los 2 s: «Falta» con lo poco que subió', () => {
    const r = intentar('cuesta', CARRO_EJEMPLO, aFondo, { maxS: 40, cortarEnS: 2 }).resultado;
    falta(r);
    expect(r.alcanzada.valor).toBeLessThan(1);
    expect(r.motivo).toContain('antes de salir de la prueba');
  });
});

describe('Llevar 500 kg 100 m', () => {
  it('lo logran el camión de referencia y un carro con carga de acero', () => {
    for (const g of [camionDeReferencia({ motores: 2 }), carroConAcero()]) {
      const r = intentar('carga-500', g, aFondoDesviado, { maxS: 90 }).resultado;
      logrado(r);
      expect(r.alcanzada.unidad).toBe('m');
      expect(r.alcanzada.valor).toBeGreaterThanOrEqual(100);
    }
  });
  it('el carro de ejemplo pesa 280 kg: «Falta» con su masa, sin moverse', () => {
    const i = intentar('carga-500', CARRO_EJEMPLO, aFondoDesviado, { maxS: 90 });
    falta(i.resultado);
    expect(i.resultado.alcanzada.unidad).toBe('kg');
    expect(i.resultado.motivo).toBe('tu creación pesa 280 kg de 500 kg.');
    expect(i.pasos).toBe(1);
  });
  it('cortada a los 5 s: «Falta» con los metros que llevó', () => {
    const r = intentar('carga-500', camionDeReferencia(), aFondoDesviado, { maxS: 90, cortarEnS: 5 }).resultado;
    falta(r);
    expect(r.alcanzada.unidad).toBe('m');
    expect(r.alcanzada.valor).toBeGreaterThan(0);
    expect(r.alcanzada.valor).toBeLessThan(100);
  });
});

describe('Volar 200 m', () => {
  it('lo logran el cohete de la galería y un cohete distinto: un bloque más alto y sin aletas', () => {
    for (const g of [coheteGaleria(), cohete({ bloquesExtra: 1, aletas: 0 })]) {
      const r = intentar('volar-200', g, pilotoCohete(), { maxS: 60, cohete: true }).resultado;
      logrado(r);
      expect(r.alcanzada.valor).toBeGreaterThanOrEqual(200);
    }
  });
  it('con el empuje cortado a los 2,5 s el cohete cae antes: «Falta» con los metros por el aire', () => {
    const r = intentar('volar-200', coheteGaleria(), pilotoCohete((p) => (p < 150 ? 1 : 0)), { maxS: 30, cohete: true }).resultado;
    falta(r);
    expect(r.alcanzada.valor).toBeGreaterThan(10);
    expect(r.alcanzada.valor).toBeLessThan(200);
    expect(r.motivo).toMatch(/^llegaste a \d+ m de 200 m/);
  });
  it('un carro no despega: «Falta», 0 m por el aire', () => {
    const r = intentar('volar-200', CARRO_EJEMPLO, aFondo, { maxS: 5 }).resultado;
    falta(r);
    expect(r.alcanzada.valor).toBe(0);
    expect(r.motivo).toMatch(/^no despegó/);
  });
});

describe('Frenar desde 50 km/h', () => {
  it('lo logran el carro de ejemplo y el camión de referencia', () => {
    for (const g of [CARRO_EJEMPLO, camionDeReferencia()]) {
      const r = intentar('frenar-50', g, acelerarYFrenar(), { maxS: 60 }).resultado;
      logrado(r);
      expect(r.alcanzada.valor).toBeLessThan(15);
      expect(r.alcanzada.valor).toBeGreaterThan(2);
    }
  });
  it('sin «Frenar» en las ruedas rueda cientos de metros: «Falta» con la distancia', () => {
    const sinFreno: GrafoVehiculo = { ...CARRO_EJEMPLO, controles: CARRO_EJEMPLO.controles.filter((x) => x.accion !== 'frenar') };
    const r = intentar('frenar-50', sinFreno, acelerarYFrenar(), { maxS: 60 }).resultado;
    falta(r);
    expect(r.alcanzada.valor).toBeGreaterThan(15);
  });
  it('cortada antes de llegar a 50 km/h: «—» con la velocidad a la que llegó', () => {
    const r = intentar('frenar-50', CARRO_EJEMPLO, acelerarYFrenar(), { maxS: 60, cortarEnS: 1.5 }).resultado;
    falta(r);
    expect(r.alcanzada.valor).toBeNull();
    expect(r.alcanzada.motivo).toMatch(/^Llegaste a \d+ km\/h de 50 km\/h/);
  });
});

describe('Reloj que no atrasa', () => {
  it('lo logran «Mi primer reloj» (30 dientes, 2 s) y uno de 60 dientes con péndulo de 0,249 m (1 s)', () => {
    for (const g of [primerReloj(def), primerReloj(def, { escape: { largoPenduloM: 0.249, dientes: 60 } })]) {
      const r = intentar('reloj-1min', g, quieto, { maxS: 62 }).resultado;
      logrado(r);
      expect(r.alcanzada.valor).toBeLessThanOrEqual(1);
    }
  }, 60_000);
  it('con el péndulo de 1 s en la rueda de 30 dientes va al doble: «Falta», adelantó casi 60 s', () => {
    const r = intentar('reloj-1min', primerReloj(def, { escape: { largoPenduloM: 0.25, dientes: 30 } }), quieto, { maxS: 62 }).resultado;
    falta(r);
    expect(r.alcanzada.valor).toBeGreaterThan(55);
    expect(r.motivo).toContain('adelantó');
  }, 60_000);
  it('cortada a los 20 s: «—», hace falta 1 minuto para medir', () => {
    const r = intentar('reloj-1min', primerReloj(def), quieto, { maxS: 62, cortarEnS: 20 }).resultado;
    falta(r);
    expect(r.alcanzada.valor).toBeNull();
    expect(r.alcanzada.motivo).toMatch(/^La prueba duró 20 s de 60 s/);
  });
  it('sin escape: «Falta» al momento, sin reloj que medir', () => {
    const i = intentar('reloj-1min', CARRO_EJEMPLO, quieto, { maxS: 62 });
    falta(i.resultado);
    expect(i.pasos).toBe(1);
    expect(i.resultado.alcanzada.motivo).toMatch(/no tiene escape/);
  });
});
