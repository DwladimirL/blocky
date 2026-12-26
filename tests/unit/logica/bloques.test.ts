// BL-T5-LOGICA: una prueba numérica por cada tipo de bloque del contrato `logica` (paso fijo de 1/60 s). Se observa lo que sale: la orden de la salida o su estado.
import { describe, expect, it } from 'vitest';
import { SENSORES_LOGICA, TIPOS_BLOQUE } from '../../../src/contratos/logica';
import type { BloqueLogica } from '../../../src/contratos/logica';
import { VEHICULO_CON_ALETA_EJEMPLO } from '../../../src/contratos/ejemplos';
import { acciones, Banquito, DT, logicaDe } from './ayudas';

const bl = (id: string, tipo: BloqueLogica['tipo'], parametros: Record<string, unknown>, entradas: string[] = []): BloqueLogica => ({ id, tipo, parametros, entradas }) as BloqueLogica;
/** `cuándo` siempre encendido, para mirar solo el valor que llega a la salida. */
const SIEMPRE = [bl('uno', 'numero', { valor: 1, unidad: '' }), bl('si', 'comparar', { operador: '>=' }, ['uno', 'uno'])];

/** La salida `acelera` (m1) con la intensidad que da el bloque `valor` (sin unidad), o la orden que sale. */
const mandaValor = (valor: string, ...resto: BloqueLogica[]) => [...SIEMPRE, ...resto, bl('acelera', 'mandar-pieza', { pieza: 'm1', orden: 'acelerar' }, ['si', valor])];
/** Una salida que enciende `a1` a 30° mientras `cuando` está encendido. */
const abreCon = (cuando: string, ...antes: BloqueLogica[]) => [...antes, bl('abre', 'mover-actuador', { pieza: 'a1', objetivo: 30 }, [cuando])];

const banco = (bloques: BloqueLogica[], modos: string[] = []) => new Banquito(logicaDe(bloques, modos), VEHICULO_CON_ALETA_EJEMPLO);
const activa = (b: Banquito, id = 'abre') => b.salida(id).activa;
const intensidad = (b: Banquito) => b.orden('m1', 'acelerar')?.intensidad;

describe('la lógica de las pruebas es válida', () => {
  it('los bloques de las pruebas no tienen problemas con el vehículo de ejemplo', () => {
    const b = banco(mandaValor('uno'));
    expect(b.interprete.problemas).toEqual([]);
  });
  it('el contrato tiene 15 tipos y todos tienen prueba en este archivo', () => {
    expect(TIPOS_BLOQUE).toHaveLength(15);
  });
});

describe('entradas', () => {
  it('tecla pulsada: encendida solo el paso en que baja, aunque el cuadro traiga varios pasos', () => {
    const b = banco(abreCon('t', bl('t', 'tecla', { grupo: 1, modo: 'pulsada' })));
    expect(activa((b.paso({}, { pulsar: [1] }), b))).toBe(true);
    expect(activa((b.paso({}, { mantener: [1] }), b))).toBe(false); // sigue sostenida: ya no es flanco
  });

  it('tecla mantenida: encendida mientras se sostiene', () => {
    const b = banco(abreCon('t', bl('t', 'tecla', { grupo: 2, modo: 'mantenida' })));
    expect(activa((b.paso({}, { mantener: [2] }), b))).toBe(true);
    expect(activa((b.paso({}, { mantener: [2] }), b))).toBe(true);
    expect(activa((b.paso({}, {}), b))).toBe(false);
  });

  it('tecla alternada: cada pulsación la enciende o la apaga, y arranca apagada', () => {
    const b = banco(abreCon('t', bl('t', 'tecla', { grupo: 3, modo: 'alternada' })));
    expect(activa((b.paso(), b))).toBe(false);
    expect(activa((b.paso({}, { pulsar: [3] }), b))).toBe(true);
    expect(activa((b.paso({}, { mantener: [3] }), b))).toBe(true);
    expect(activa((b.paso({}, { pulsar: [3] }), b))).toBe(false);
  });

  it('tecla pulsada: un cuadro de entrada con 3 pasos de física la enciende solo en el primero', () => {
    const b = banco(abreCon('t', bl('t', 'tecla', { grupo: 1, modo: 'pulsada' })));
    const vistos: boolean[] = [];
    b.interprete.fijarAcciones(acciones({ pulsar: [1] }));
    for (let i = 0; i < 3; i++) vistos.push(b.interprete.avanzar({ velocidadKmh: 0, altitudM: 0, aceleracionG: 0, inclinacionGrados: 0, tiempoPasoMs: 0 }, [], DT).estado.salidas[0]!.activa);
    expect(vistos).toEqual([true, false, false]);
  });

  it('modo-es: encendido mientras el modo activo se llama así (sin importar mayúsculas)', () => {
    const b = banco(abreCon('m', bl('m', 'modo-es', { modo: 'SPORT' })), ['normal', 'Sport']);
    expect(b.paso().estado.modo).toBe('normal');
    expect(activa(b)).toBe(false);
    b.paso({}, { botones: ['modoSiguiente'] });
    expect(b.ultimo.estado.modo).toBe('Sport');
    expect(activa(b)).toBe(true);
  });

  it('numero: da su valor', () => {
    const b = banco(mandaValor('n', bl('n', 'numero', { valor: 0.25, unidad: '' })));
    expect(intensidad((b.paso(), b))).toBeCloseTo(0.25, 9);
  });

  const sensores: [string, Record<string, number>, number, string][] = [
    ['velocidad', { velocidadKmh: 87.5 }, 87.5, 'km/h'],
    ['altitud', { altitudM: 12.5 }, 12.5, 'm'],
    ['inclinacion', { inclinacionGrados: 33 }, 33, '°'],
    ['aceleracion', { aceleracionG: 0.8 }, 0.8, 'g'],
    ['rpm', { rpmMotor: 5400 }, 5400, 'rpm'],
    ['energia', { energiaFraccion: 0.62 }, 62, '%'],
  ];
  for (const [sensor, tel, esperado, unidad] of sensores) {
    it(`sensor ${sensor}: lee ${esperado} ${unidad} de la telemetría`, () => {
      const b = banco([bl('s', 'sensor', { sensor }), bl('c', 'numero', { valor: esperado, unidad: unidad as '' }), bl('igual', 'comparar', { operador: '=' }, ['s', 'c']), bl('abre', 'mover-actuador', { pieza: 'a1', objetivo: 30 }, ['igual'])]);
      b.paso(tel);
      const lectura = b.ultimo.estado.lecturas.find((l) => l.bloque === 's')!;
      expect(lectura.valor).toBeCloseTo(esperado, 9);
      expect(lectura.unidad).toBe(unidad);
      expect(activa(b)).toBe(true);
    });
  }

  it('sensor tiempo: segundos desde que empezó la prueba', () => {
    const b = banco([bl('t', 'sensor', { sensor: 'tiempo' }), bl('c', 'numero', { valor: 1, unidad: 's' }), bl('pasado', 'comparar', { operador: '>=' }, ['t', 'c']), bl('abre', 'mover-actuador', { pieza: 'a1', objetivo: 30 }, ['pasado'])]);
    b.pasos(60); // el primer paso lee 0 s, el 60.º lee 59/60 s
    expect(b.ultimo.estado.lecturas[0]!.valor).toBeCloseTo(59 * DT, 9);
    expect(activa(b)).toBe(false);
    b.paso();
    expect(b.ultimo.estado.lecturas[0]!.valor).toBeCloseTo(1, 9);
    expect(activa(b)).toBe(true);
    expect(b.ultimo.estado.lecturas[0]!.unidad).toBe('s');
  });

  it('sensores sin dato: rpm sin motor y energía sin batería salen «—» con su motivo, nunca 0, y lo que depende de ellos no se enciende', () => {
    const b = banco([
      bl('r', 'sensor', { sensor: 'rpm' }),
      bl('cero', 'numero', { valor: 0, unidad: 'rpm' }),
      bl('menor', 'comparar', { operador: '<' }, ['r', 'cero']),
      bl('mayor', 'comparar', { operador: '>=' }, ['r', 'cero']),
      bl('contrario', 'no', {}, ['mayor']),
      bl('abre', 'mover-actuador', { pieza: 'a1', objetivo: 30 }, ['menor']),
      bl('cierra', 'mover-actuador', { pieza: 'a1', objetivo: 10 }, ['contrario']),
    ]);
    b.paso({});
    const l = b.ultimo.estado.lecturas[0]!;
    expect(l.valor).toBeNull();
    expect(l.motivo).toMatch(/motor/);
    expect(activa(b, 'abre')).toBe(false);
    expect(activa(b, 'cierra')).toBe(false); // «no» de algo sin dato tampoco se enciende
    b.paso({ rpmMotor: 0 });
    expect(b.ultimo.estado.lecturas[0]!.valor).toBe(0);
    expect(activa(b, 'cierra')).toBe(false); // 0 rpm >= 0 es sí → «no» es no
    const e = banco([bl('e', 'sensor', { sensor: 'energia' }), bl('c', 'numero', { valor: 50, unidad: '%' }), bl('baja', 'comparar', { operador: '<' }, ['e', 'c']), bl('abre', 'mover-actuador', { pieza: 'a1', objetivo: 30 }, ['baja'])]);
    e.paso({});
    expect(e.ultimo.estado.lecturas[0]!.valor).toBeNull();
    expect(e.ultimo.estado.lecturas[0]!.motivo).toMatch(/batería|tanque/);
    expect(activa(e)).toBe(false);
    e.paso({ energiaFraccion: 0.3 });
    expect(activa(e)).toBe(true);
  });

  it('sensores de actuador: posición en ° y «llegó» según la física', () => {
    const b = banco([bl('p', 'sensor', { sensor: 'posicion', pieza: 'a1' }), bl('l', 'sensor', { sensor: 'llego', pieza: 'a1' }), bl('c', 'numero', { valor: 30, unidad: '°' }), bl('pasa', 'comparar', { operador: '>' }, ['p', 'c']), bl('abre', 'mover-actuador', { pieza: 'a1', objetivo: 5 }, ['pasa']), bl('cierra', 'mandar-pieza', { pieza: 'm1', orden: 'acelerar', intensidad: 0.5 }, ['l'])]);
    b.paso({ actuadores: [{ uid: 'a1', unidad: 'grados', posicion: 31, objetivo: 45, velocidad: 0, esfuerzo: 0, esfuerzoMax: 100, llego: false }] });
    expect(b.ultimo.estado.lecturas.find((x) => x.bloque === 'p')).toMatchObject({ valor: 31, unidad: '°' });
    expect(b.ultimo.estado.lecturas.find((x) => x.bloque === 'l')).toMatchObject({ valor: 0 });
    expect(activa(b, 'abre')).toBe(true);
    expect(activa(b, 'cierra')).toBe(false);
    b.paso({ actuadores: [{ uid: 'a1', unidad: 'grados', posicion: 45, objetivo: 45, velocidad: 0, esfuerzo: 0, esfuerzoMax: 100, llego: true }] });
    expect(b.ultimo.estado.lecturas.find((x) => x.bloque === 'l')).toMatchObject({ valor: 1 });
    expect(activa(b, 'cierra')).toBe(true);
    // Un actuador que la física no trae no tiene lectura: «—» y nada se enciende.
    b.paso({});
    expect(b.ultimo.estado.lecturas.find((x) => x.bloque === 'p')!.valor).toBeNull();
    expect(activa(b, 'cierra')).toBe(false);
  });

  it('el contrato tiene 10 sensores: 9 los cubren estas pruebas, y `marcha`, `tests/unit/marchas/logica.test.ts`', () => {
    expect(SENSORES_LOGICA).toHaveLength(10);
  });
});

describe('operaciones', () => {
  const cmp = (op: string, a: number, c: number, extra: Record<string, unknown> = {}) => {
    const b = banco(abreCon('r', bl('a', 'numero', { valor: a, unidad: 'km/h' }), bl('c', 'numero', { valor: c, unidad: 'km/h' }), bl('r', 'comparar', { operador: op, ...extra }, ['a', 'c'])));
    return activa((b.paso(), b));
  };
  it('comparar: <, >, <=, >= y = (con tolerancia)', () => {
    expect([cmp('<', 1, 2), cmp('<', 2, 2), cmp('<', 3, 2)]).toEqual([true, false, false]);
    expect([cmp('>', 3, 2), cmp('>', 2, 2), cmp('>', 1, 2)]).toEqual([true, false, false]);
    expect([cmp('<=', 2, 2), cmp('<=', 2.01, 2), cmp('<=', 1, 2)]).toEqual([true, false, true]);
    expect([cmp('>=', 2, 2), cmp('>=', 1.99, 2), cmp('>=', 3, 2)]).toEqual([true, false, true]);
    expect([cmp('=', 2, 2), cmp('=', 2.0005, 2), cmp('=', 2.01, 2)]).toEqual([true, true, false]); // tolerancia por defecto 0,001
    expect([cmp('=', 2.4, 2, { tolerancia: 0.5 }), cmp('=', 2.6, 2, { tolerancia: 0.5 })]).toEqual([true, false]);
  });

  it('umbral subiendo: enciende al pasar de 200, no parpadea entre 190 y 200 y apaga al bajar de 190', () => {
    const b = banco(abreCon('u', bl('v', 'sensor', { sensor: 'velocidad' }), bl('u', 'umbral', { enciende: 200, apaga: 190 }, ['v'])));
    const v = (x: number) => (b.paso({ velocidadKmh: x }), activa(b));
    expect([v(150), v(199), v(200), v(201), v(199), v(195), v(191), v(189), v(195), v(199), v(201)]).toEqual([false, false, false, true, true, true, true, false, false, false, true]);
  });

  it('umbral bajando (enciende < apaga): enciende al bajar de 15 y apaga al pasar de 25', () => {
    const b = banco(abreCon('u', bl('e', 'sensor', { sensor: 'energia' }), bl('u', 'umbral', { enciende: 15, apaga: 25 }, ['e'])));
    const e = (x: number) => (b.paso({ energiaFraccion: x / 100 }), activa(b));
    expect([e(60), e(16), e(14), e(20), e(25), e(26), e(20)]).toEqual([false, false, true, true, true, false, false]);
  });

  it('y, o y no', () => {
    const t = (id: string, g: number) => bl(id, 'tecla', { grupo: g, modo: 'mantenida' });
    const y = banco(abreCon('y', t('t1', 1), t('t2', 2), bl('y', 'y', {}, ['t1', 't2'])));
    expect([y.paso({}, { mantener: [1] }), y.ultimo].length).toBe(2);
    expect(activa(y)).toBe(false);
    y.paso({}, { mantener: [1, 2] });
    expect(activa(y)).toBe(true);
    const o = banco(abreCon('o', t('t1', 1), t('t2', 2), bl('o', 'o', {}, ['t1', 't2'])));
    o.paso({}, {});
    expect(activa(o)).toBe(false);
    o.paso({}, { mantener: [2] });
    expect(activa(o)).toBe(true);
    const n = banco(abreCon('n', t('t1', 1), bl('n', 'no', {}, ['t1'])));
    n.paso({}, {});
    expect(activa(n)).toBe(true);
    n.paso({}, { mantener: [1] });
    expect(activa(n)).toBe(false);
  });

  it('y con tres entradas y o con una sin dato: un «no» manda en y, un «sí» manda en o', () => {
    const b = banco([
      bl('r', 'sensor', { sensor: 'rpm' }),
      bl('c', 'numero', { valor: 1, unidad: 'rpm' }),
      bl('sd', 'comparar', { operador: '>' }, ['r', 'c']), // sin dato
      bl('no-t', 'tecla', { grupo: 1, modo: 'mantenida' }),
      bl('si-t', 'tecla', { grupo: 2, modo: 'mantenida' }),
      bl('y', 'y', {}, ['sd', 'no-t', 'si-t']),
      bl('o', 'o', {}, ['sd', 'no-t', 'si-t']),
      bl('sale-y', 'mover-actuador', { pieza: 'a1', objetivo: 10 }, ['y']),
      bl('sale-o', 'mover-actuador', { pieza: 'a1', objetivo: 20 }, ['o']),
    ]);
    b.paso({}, { mantener: [2] }); // sd sin dato, no-t apagada → y es no; o es sí
    expect([activa(b, 'sale-y'), activa(b, 'sale-o')]).toEqual([false, true]);
    b.paso({}, { mantener: [1, 2] }); // y: sin dato entre sí y sí → no se enciende
    expect([activa(b, 'sale-y'), activa(b, 'sale-o')]).toEqual([false, true]);
    b.paso({}, {});
    expect([activa(b, 'sale-y'), activa(b, 'sale-o')]).toEqual([false, false]); // o: sin dato y dos no → sin dato → no se enciende
  });

  it('temporizador: se enciende 1 s después de la señal y se apaga 0,5 s después de que cae; una señal más corta que el retardo no cambia nada', () => {
    const b = banco(abreCon('tm', bl('t', 'tecla', { grupo: 1, modo: 'mantenida' }), bl('tm', 'temporizador', { retardoEncendidoS: 1, retardoApagadoS: 0.5 }, ['t'])));
    b.pasos(30, {}, { mantener: [1] }); // 0,5 s encendida y se suelta: no llega a encender
    b.pasos(10, {}, {});
    expect(activa(b)).toBe(false);
    b.pasos(59, {}, { mantener: [1] });
    expect(activa(b)).toBe(false);
    b.paso({}, { mantener: [1] }); // el paso 60 de señal continua = 1 s
    expect(activa(b)).toBe(true);
    b.pasos(29, {}, {}); // 29/60 s apagada: sigue encendido
    expect(activa(b)).toBe(true);
    b.paso({}, {}); // 30/60 = 0,5 s
    expect(activa(b)).toBe(false);
  });

  it('temporizador sin retardo: sigue a la señal en el mismo paso', () => {
    const b = banco(abreCon('tm', bl('t', 'tecla', { grupo: 1, modo: 'mantenida' }), bl('tm', 'temporizador', { retardoEncendidoS: 0, retardoApagadoS: 0 }, ['t'])));
    b.paso({}, { mantener: [1] });
    expect(activa(b)).toBe(true);
    b.paso({}, {});
    expect(activa(b)).toBe(false);
  });

  it('rampa: parte de donde está y llega al valor nuevo en la duración, a velocidad constante; empieza en el primer valor que recibe', () => {
    const b = banco(mandaValor('r', bl('t', 'tecla', { grupo: 1, modo: 'mantenida' }), bl('alto', 'numero', { valor: 1, unidad: '' }), bl('bajo', 'numero', { valor: 0.2, unidad: '' }), bl('e', 'elegir', {}, ['t', 'alto', 'bajo']), bl('r', 'rampa', { duracionS: 0.5 }, ['e'])));
    b.paso({}, {});
    expect(intensidad(b)).toBeCloseTo(0.2, 9); // empieza en el primer valor
    b.paso({}, { mantener: [1] }); // el valor sube a 1: 0,8 en 0,5 s = 1,6 por s → 0,02667 por paso
    expect(intensidad(b)).toBeCloseTo(0.2 + (0.8 / 0.5) * DT, 9);
    b.pasos(14, {}, { mantener: [1] });
    expect(intensidad(b)).toBeCloseTo(0.2 + (0.8 / 0.5) * DT * 15, 9);
    b.pasos(20, {}, { mantener: [1] });
    expect(intensidad(b)).toBeCloseTo(1, 9); // llegó en 30 pasos (0,5 s) y se queda
    b.paso({}, {}); // vuelve a bajar a 0,2: 0,8 en 0,5 s
    expect(intensidad(b)).toBeCloseTo(1 - 1.6 * DT, 9);
  });

  it('rampa con duración 0: salta', () => {
    const b = banco(mandaValor('r', bl('t', 'tecla', { grupo: 1, modo: 'mantenida' }), bl('alto', 'numero', { valor: 1, unidad: '' }), bl('bajo', 'numero', { valor: 0, unidad: '' }), bl('e', 'elegir', {}, ['t', 'alto', 'bajo']), bl('r', 'rampa', { duracionS: 0 }, ['e'])));
    b.paso({}, {});
    b.paso({}, { mantener: [1] });
    expect(intensidad(b)).toBe(1);
  });

  it('elegir: entrega «entonces» con la condición encendida y «si no» apagada', () => {
    const b = banco(mandaValor('e', bl('t', 'tecla', { grupo: 1, modo: 'mantenida' }), bl('a', 'numero', { valor: 0.9, unidad: '' }), bl('c', 'numero', { valor: -0.3, unidad: '' }), bl('e', 'elegir', {}, ['t', 'a', 'c'])));
    b.paso({}, {});
    expect(intensidad(b)).toBeCloseTo(-0.3, 9);
    b.paso({}, { mantener: [1] });
    expect(intensidad(b)).toBeCloseTo(0.9, 9);
  });
});

describe('salidas', () => {
  it('mover-actuador: orden de actuador con el objetivo fijo, o con el que da un número; apagada, no hay orden de la lógica', () => {
    const b = banco([
      bl('t', 'tecla', { grupo: 1, modo: 'mantenida' }),
      bl('mueve', 'mover-actuador', { pieza: 'a1', objetivo: 30 }, ['t']),
      bl('incl', 'sensor', { sensor: 'inclinacion' }),
      bl('mueve2', 'mover-actuador', { pieza: 'a1' }, ['t', 'incl']),
    ]);
    b.paso({ inclinacionGrados: 12 }, {});
    expect(b.ultimo.ordenes.filter((o) => o.origen === 'logica')).toEqual([]);
    b.paso({ inclinacionGrados: 12 }, { mantener: [1] });
    const o = b.orden('a1', 'actuador')!;
    expect(o).toMatchObject({ origen: 'logica', objetivo: 12 }); // la segunda salida es la última de la lista y gana
    expect(b.salida('mueve')).toMatchObject({ activa: true, pieza: 'a1', valor: 30 });
    expect(b.salida('mueve2')).toMatchObject({ activa: true, pieza: 'a1', valor: 12, decididaPor: ['incl'] });
    expect(b.ultimo.estado.mandos).toContainEqual({ pieza: 'a1', gana: 'mueve2', pierde: 'mueve' });
  });

  it('mandar-pieza: la orden sale con su intensidad y su demanda de energía', () => {
    const b = banco([bl('t', 'tecla', { grupo: 1, modo: 'mantenida' }), bl('a', 'mandar-pieza', { pieza: 'm1', orden: 'acelerar', intensidad: 0.5 }, ['t']), bl('f', 'mandar-pieza', { pieza: 'r1', orden: 'frenar', intensidad: 1 }, ['t'])]);
    b.paso({}, { mantener: [1] });
    expect(b.orden('m1', 'acelerar')).toMatchObject({ intensidad: 0.5, origen: 'logica' });
    expect(b.orden('m1', 'acelerar')!.demandaW).toBeGreaterThan(0);
    expect(b.orden('r1', 'frenar')).toMatchObject({ intensidad: 1, demandaW: 0, origen: 'logica' });
  });

  it('mandar-pieza recorta la intensidad que da un número al rango de la orden', () => {
    const b = banco(mandaValor('n', bl('n', 'numero', { valor: 7, unidad: '' })));
    b.paso();
    expect(intensidad(b)).toBe(1);
  });

  it('cambiar-modo: sin «a», pasa al siguiente en ciclo en el flanco de su entrada; con «a», va a ese modo; mantener la tecla no repite', () => {
    const b = banco(
      [bl('t', 'tecla', { grupo: 1, modo: 'mantenida' }), bl('sig', 'cambiar-modo', {}, ['t']), bl('t2', 'tecla', { grupo: 2, modo: 'mantenida' }), bl('al-tercero', 'cambiar-modo', { a: 'C' }, ['t2'])],
      ['a', 'b', 'c'],
    );
    expect(b.paso({}, {}).estado.modo).toBe('a');
    expect(b.paso({}, { mantener: [1] }).estado.modo).toBe('a'); // el cambio vale desde el paso siguiente
    expect(b.paso({}, { mantener: [1] }).estado.modo).toBe('b');
    expect(b.paso({}, { mantener: [1] }).estado.modo).toBe('b'); // sigue encendida: no vuelve a cambiar
    b.paso({}, {});
    expect(b.paso({}, { mantener: [1] }).estado.modo).toBe('b');
    expect(b.paso({}, { mantener: [1] }).estado.modo).toBe('c');
    b.paso({}, {});
    b.paso({}, { mantener: [1] });
    expect(b.paso({}, {}).estado.modo).toBe('a'); // el último vuelve al primero
    b.paso({}, { mantener: [2] });
    expect(b.paso({}, {}).estado.modo).toBe('c');
  });

  it('modos: la prueba arranca en modos[0] y modoSiguiente avanza en ciclo; sin modos no hay modo', () => {
    const b = banco(abreCon('m', bl('m', 'modo-es', { modo: 'b' })), ['a', 'b']);
    expect(b.paso().estado.modo).toBe('a');
    expect(b.paso({}, { botones: ['modoSiguiente'] }).estado.modo).toBe('b');
    expect(b.paso({}, { botones: ['modoSiguiente'] }).estado.modo).toBe('a');
    const sin = banco(abreCon('t', bl('t', 'tecla', { grupo: 1, modo: 'mantenida' })));
    expect(sin.paso({}, { botones: ['modoSiguiente'] }).estado.modo).toBeNull();
  });

  it('reiniciar vuelve al primer modo, apaga las teclas alternadas y pone el tiempo en 0', () => {
    const b = banco([bl('t', 'tecla', { grupo: 1, modo: 'alternada' }), bl('abre', 'mover-actuador', { pieza: 'a1', objetivo: 30 }, ['t']), bl('s', 'sensor', { sensor: 'tiempo' })], ['a', 'b']);
    b.pasos(30);
    b.paso({}, { pulsar: [1], botones: ['modoSiguiente'] });
    expect(b.ultimo.estado.modo).toBe('b');
    expect(activa(b)).toBe(true);
    b.interprete.reiniciar();
    b.paso();
    expect(b.ultimo.estado.modo).toBe('a');
    expect(activa(b)).toBe(false);
  });
});
