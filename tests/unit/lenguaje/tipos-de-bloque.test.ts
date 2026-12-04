// BL-T5-LENGUAJE · cada tipo de bloque del contrato tiene su palabra: texto → bloques con los bloques exactos (los id salen en el orden del texto: b1, b2…),
// y bloques → texto de lo que se arma con botones.
import { describe, expect, it } from 'vitest';
import { TIPOS_BLOQUE } from '../../../src/contratos/logica';
import type { BloqueLogica, LogicaVehiculo } from '../../../src/contratos/logica';
import { bloquesATexto } from '../../../src/logica/lenguaje';
import { def, ok, TODO, vuelta } from './ayuda';

const B = (id: string, tipo: BloqueLogica['tipo'], parametros: Record<string, unknown>, entradas: string[] = [], nota?: string): BloqueLogica =>
  ({ id, tipo, parametros, entradas, ...(nota !== undefined ? { nota } : {}) }) as BloqueLogica;
const texto = (l: LogicaVehiculo) => bloquesATexto(l, TODO, def);

describe('entradas', () => {
  it('tecla: alternada («tecla N»), mantenida («mientras tecla N») y pulsada («tecla N pulsada»)', () => {
    for (const [t, modo] of [['tecla 2', 'alternada'], ['mientras tecla 3', 'mantenida'], ['tecla 4 pulsada', 'pulsada']] as const) {
      const l = ok(`cuando ${t}: Tornamesa a 10°`);
      expect(l.bloques).toEqual([B('b1', 'tecla', { grupo: Number(t.replace(/\D/g, '')), modo }), B('b2', 'mover-actuador', { pieza: 'a1', objetivo: 10 }, ['b1'])]);
      expect(texto(l)).toBe(t.startsWith('mientras') ? `${t}: Tornamesa a 10°` : `cuando ${t}: Tornamesa a 10°`);
    }
  });

  it('modo-es: «modo sport» (y respeta cómo se escribió el modo en la línea «modos:»)', () => {
    const l = ok('modos: Normal, Sport\ncuando modo sport: Tornamesa a 10°');
    expect(l.bloques[0]).toEqual(B('b1', 'modo-es', { modo: 'Sport' }));
    expect(texto(l)).toBe('modos: Normal, Sport\n\ncuando modo Sport: Tornamesa a 10°');
  });

  it('sensor: cada uno con su palabra y su unidad', () => {
    const casos: [string, Record<string, unknown>, string][] = [
      ['velocidad > 1 km/h', { sensor: 'velocidad' }, 'km/h'],
      ['altitud > 1 m', { sensor: 'altitud' }, 'm'],
      ['inclinación > 1°', { sensor: 'inclinacion' }, '°'],
      ['aceleración > 1 g', { sensor: 'aceleracion' }, 'g'],
      ['rpm > 1 rpm', { sensor: 'rpm' }, 'rpm'],
      ['energía > 1 %', { sensor: 'energia' }, '%'],
      ['tiempo > 1 s', { sensor: 'tiempo' }, 's'],
      ['posición de Codo > 1°', { sensor: 'posicion', pieza: 'a2' }, '°'],
      ['posición de Extensión > 1 m', { sensor: 'posicion', pieza: 'p1' }, 'm'],
    ];
    for (const [c, sensor, unidad] of casos) {
      const l = ok(`cuando ${c}: Tornamesa a 10°`);
      expect(l.bloques.slice(0, 2)).toEqual([B('b1', 'sensor', sensor), B('b2', 'numero', { valor: 1, unidad })]);
      expect(texto(l)).toBe(`cuando ${c}: Tornamesa a 10°`);
    }
  });

  it('sensor «llegó»: sí/no de un actuador', () => {
    const l = ok('cuando Codo llegó: Tornamesa a 10°');
    expect(l.bloques[0]).toEqual(B('b1', 'sensor', { sensor: 'llego', pieza: 'a2' }));
    expect(texto(l)).toBe('cuando Codo llegó: Tornamesa a 10°');
  });

  it('numero: una constante con su unidad, en la comparación', () => {
    for (const [t, unidad, valor] of [['10 km/h', 'km/h', 10], ['0,5 m', 'm', 0.5], ['-3°', '°', -3], ['2 g', 'g', 2], ['800 rpm', 'rpm', 800], ['15 %', '%', 15], ['4 s', 's', 4]] as const) {
      const sensor = { km: 'velocidad', m: 'altitud', '°': 'inclinación', g: 'aceleración', rpm: 'rpm', '%': 'energía', s: 'tiempo' }[unidad === 'km/h' ? 'km' : unidad] as string;
      const l = ok(`cuando ${sensor} > ${t}: Tornamesa a 10°`);
      expect(l.bloques[1]).toEqual(B('b2', 'numero', { valor, unidad }));
    }
  });
});

describe('operaciones', () => {
  it('comparar: los cinco operadores y el margen de «=»', () => {
    for (const op of ['<', '>', '<=', '>=', '='] as const) {
      const l = ok(`cuando velocidad ${op} 50 km/h: Tornamesa a 10°`);
      expect(l.bloques[2]).toEqual(B('b3', 'comparar', { operador: op }, ['b1', 'b2']));
      expect(texto(l)).toBe(`cuando velocidad ${op} 50 km/h: Tornamesa a 10°`);
    }
    const t = ok('cuando velocidad = 100 km/h ± 2 km/h: Tornamesa a 10°');
    expect(t.bloques[2]).toEqual(B('b3', 'comparar', { operador: '=', tolerancia: 2 }, ['b1', 'b2']));
    expect(texto(t)).toBe('cuando velocidad = 100 km/h ± 2 km/h: Tornamesa a 10°');
  });

  it('comparar acepta «≥», «≤» y «==» (los pone el teléfono) y compara dos sensores', () => {
    expect(ok('cuando velocidad ≥ 5 km/h: Tornamesa a 1°').bloques[2]).toMatchObject({ parametros: { operador: '>=' } });
    expect(ok('cuando velocidad ≤ 5 km/h: Tornamesa a 1°').bloques[2]).toMatchObject({ parametros: { operador: '<=' } });
    expect(ok('cuando velocidad == 5 km/h: Tornamesa a 1°').bloques[2]).toMatchObject({ parametros: { operador: '=' } });
    expect(ok('cuando posición de Codo > posición de Tornamesa: Cohete empujar a 1').bloques.map((b) => b.tipo)).toEqual(['sensor', 'sensor', 'comparar', 'mandar-pieza']);
  });

  it('umbral con histéresis: subiendo («>» … «hasta bajar de») y bajando («<» … «hasta subir de»)', () => {
    const sube = ok('cuando velocidad > 200 km/h, hasta bajar de 190 km/h: Tornamesa a 70°');
    expect(sube.bloques).toEqual([B('b1', 'sensor', { sensor: 'velocidad' }), B('b2', 'umbral', { enciende: 200, apaga: 190 }, ['b1']), B('b3', 'mover-actuador', { pieza: 'a1', objetivo: 70 }, ['b2'])]);
    const baja = ok('cuando energía < 15 %, hasta subir de 25 %: Motor a 0');
    expect(baja.bloques[1]).toEqual(B('b2', 'umbral', { enciende: 15, apaga: 25 }, ['b1']));
    expect(texto(sube)).toBe('cuando velocidad > 200 km/h, hasta bajar de 190 km/h: Tornamesa a 70°');
    expect(texto(baja)).toBe('cuando energía < 15 %, hasta subir de 25 %: Motor a 0');
  });

  it('y, o, no: la «y» pega más que la «o»; los paréntesis cambian el orden; una cadena es un solo bloque', () => {
    const l = ok('cuando tecla 1 o tecla 2 y tecla 3 y no tecla 4: Tornamesa a 1°');
    expect(l.bloques.map((b) => b.tipo)).toEqual(['tecla', 'tecla', 'tecla', 'tecla', 'no', 'y', 'o', 'mover-actuador']);
    expect(l.bloques[5]).toEqual(B('b6', 'y', {}, ['b2', 'b3', 'b5']));
    expect(l.bloques[6]).toEqual(B('b7', 'o', {}, ['b1', 'b6']));
    expect(texto(l)).toBe('cuando tecla 1 o tecla 2 y tecla 3 y no tecla 4: Tornamesa a 1°');
    const p = ok('cuando (tecla 1 o tecla 2) y tecla 3: Tornamesa a 1°');
    expect(p.bloques.map((b) => b.tipo)).toEqual(['tecla', 'tecla', 'o', 'tecla', 'y', 'mover-actuador']);
    expect(texto(p)).toBe('cuando (tecla 1 o tecla 2) y tecla 3: Tornamesa a 1°');
    expect(texto(ok('cuando no (tecla 1 y tecla 2): Tornamesa a 1°'))).toBe('cuando no (tecla 1 y tecla 2): Tornamesa a 1°');
    expect(texto(ok('cuando no no tecla 1: Tornamesa a 1°'))).toBe('cuando no no tecla 1: Tornamesa a 1°');
  });

  it('una «y» dentro de otra «y» entre paréntesis se conserva como bloques anidados', () => {
    const l = ok('cuando (tecla 1 y tecla 2) y tecla 3: Tornamesa a 1°');
    expect(l.bloques.filter((b) => b.tipo === 'y')).toHaveLength(2);
    expect(texto(l)).toBe('cuando (tecla 1 y tecla 2) y tecla 3: Tornamesa a 1°');
  });

  it('temporizador: «después de» (al encender), «apagar tras» (al apagar), los dos juntos, y uno dentro de otro', () => {
    expect(ok('cuando tecla 1, después de 1 s: Tornamesa a 1°').bloques[1]).toEqual(B('b2', 'temporizador', { retardoEncendidoS: 1, retardoApagadoS: 0 }, ['b1']));
    expect(ok('cuando tecla 1, apagar tras 2,5 s: Tornamesa a 1°').bloques[1]).toEqual(B('b2', 'temporizador', { retardoEncendidoS: 0, retardoApagadoS: 2.5 }, ['b1']));
    const los2 = ok('cuando tecla 1, después de 1 s, apagar tras 2 s: Tornamesa a 1°');
    expect(los2.bloques[1]).toEqual(B('b2', 'temporizador', { retardoEncendidoS: 1, retardoApagadoS: 2 }, ['b1']));
    expect(texto(los2)).toBe('cuando tecla 1, después de 1 s, apagar tras 2 s: Tornamesa a 1°');
    const doble = ok('cuando (tecla 1, después de 1 s), apagar tras 2 s: Tornamesa a 1°');
    expect(doble.bloques.map((b) => b.tipo)).toEqual(['tecla', 'temporizador', 'temporizador', 'mover-actuador']);
    expect(texto(doble)).toBe('cuando (tecla 1, después de 1 s), apagar tras 2 s: Tornamesa a 1°');
    const dentro = ok('cuando (tecla 1, después de 1 s) o tecla 2: Tornamesa a 1°');
    expect(texto(dentro)).toBe('cuando (tecla 1, después de 1 s) o tecla 2: Tornamesa a 1°');
  });

  it('un temporizador sin retardos se escribe «después de 0 s» y vuelve igual', () => {
    const l = ok('cuando tecla 1, después de 0 s: Tornamesa a 1°');
    expect(l.bloques[1]).toEqual(B('b2', 'temporizador', { retardoEncendidoS: 0, retardoApagadoS: 0 }, ['b1']));
    expect(texto(l)).toBe('cuando tecla 1, después de 0 s: Tornamesa a 1°');
  });

  it('rampa: «valor en N s», también sobre un sensor y encadenada', () => {
    const l = ok('cuando tecla 1: Tornamesa a 30° en 2 s');
    expect(l.bloques).toEqual([B('b1', 'tecla', { grupo: 1, modo: 'alternada' }), B('b2', 'numero', { valor: 30, unidad: '°' }), B('b3', 'rampa', { duracionS: 2 }, ['b2']), B('b4', 'mover-actuador', { pieza: 'a1' }, ['b1', 'b3'])]);
    expect(texto(l)).toBe('cuando tecla 1: Tornamesa a 30° en 2 s');
    expect(texto(ok('cuando tecla 1: Tornamesa a inclinación en 2 s en 3 s'))).toBe('cuando tecla 1: Tornamesa a inclinación en 2 s en 3 s');
  });

  it('elegir: «si … entonces … si no …», con paréntesis cuando hace falta', () => {
    const l = ok('modos: eco, turbo\ncuando tecla 1: Motor a si modo turbo entonces 1 si no 0,4');
    expect(l.bloques.map((b) => b.tipo)).toEqual(['tecla', 'modo-es', 'numero', 'numero', 'elegir', 'mandar-pieza']);
    expect(l.bloques[4]).toEqual(B('b5', 'elegir', {}, ['b2', 'b3', 'b4']));
    expect(texto(l)).toBe('modos: eco, turbo\n\ncuando tecla 1: Motor a si modo turbo entonces 1 si no 0,4');
    // rampa sobre toda la elección, y rampa solo sobre la segunda opción: son distintas
    const toda = '(si modo turbo entonces 1 si no 0,4) en 1 s';
    const una = 'si modo turbo entonces 1 si no 0,4 en 1 s';
    expect(texto(ok(`modos: eco, turbo\ncuando tecla 1: Motor a ${toda}`))).toContain(`Motor a ${toda}`);
    expect(texto(ok(`modos: eco, turbo\ncuando tecla 1: Motor a ${una}`))).toContain(`Motor a ${una}`);
    expect(ok(`modos: eco, turbo\ncuando tecla 1: Motor a ${toda}`).bloques.map((b) => b.tipo)).not.toEqual(ok(`modos: eco, turbo\ncuando tecla 1: Motor a ${una}`).bloques.map((b) => b.tipo));
    const anidado = 'modos: eco, turbo\ncuando tecla 1: Motor a si tecla 2 entonces (si modo turbo entonces 1 si no 0) si no 0,4';
    expect(texto(ok(anidado))).toBe(anidado.replace('modos: eco, turbo\n', 'modos: eco, turbo\n\n'));
  });
});

describe('salidas', () => {
  it('mover-actuador con objetivo fijo (° en una bisagra, m en un pistón) y con valor que viene de un bloque', () => {
    expect(ok('cuando tecla 1: Tornamesa a -30°').bloques[1]).toEqual(B('b2', 'mover-actuador', { pieza: 'a1', objetivo: -30 }, ['b1']));
    expect(ok('cuando tecla 1: Extensión a 0,3 m').bloques[1]).toEqual(B('b2', 'mover-actuador', { pieza: 'p1', objetivo: 0.3 }, ['b1']));
    const dinamico = ok('cuando tecla 1: Tornamesa a posición de Codo');
    expect(dinamico.bloques[2]).toEqual(B('b3', 'mover-actuador', { pieza: 'a1' }, ['b1', 'b2']));
    expect(texto(dinamico)).toBe('cuando tecla 1: Tornamesa a posición de Codo');
  });

  it('mandar-pieza: la orden por defecto de la pieza no lleva verbo; las demás sí', () => {
    const motor = ok('cuando tecla 1: Motor a 0,5');
    expect(motor.bloques[1]).toEqual(B('b2', 'mandar-pieza', { pieza: 'm1', orden: 'acelerar', intensidad: 0.5 }, ['b1']));
    expect(texto(motor)).toBe('cuando tecla 1: Motor a 0,5');
    expect(texto(ok('cuando tecla 1: Motor acelerar a 0,5'))).toBe('cuando tecla 1: Motor a 0,5');
    expect(ok('cuando tecla 1: "Rueda 1" frenar a 1').bloques[1]).toMatchObject({ parametros: { pieza: 'r1', orden: 'frenar', intensidad: 1 } });
    expect(ok('cuando tecla 1: "Rueda 1" girar a -0,5').bloques[1]).toMatchObject({ parametros: { orden: 'girar', intensidad: -0.5 } });
    for (const orden of ['empujar', 'cabeceo', 'guinada'] as const) {
      const l = ok(`cuando tecla 1: Cohete ${orden} a 1`);
      expect(l.bloques[1]).toMatchObject({ parametros: { pieza: 'q1', orden, intensidad: 1 } });
      // «empujar» es la primera orden de un propulsor: no lleva verbo
      expect(texto(l)).toBe(orden === 'empujar' ? 'cuando tecla 1: Cohete a 1' : `cuando tecla 1: Cohete ${orden} a 1`);
    }
  });

  it('mandar-pieza con la intensidad que da un bloque (un sensor sin unidad no existe: una elección o una rampa)', () => {
    const l = ok('cuando tecla 1: Motor a 1 en 2 s');
    expect(l.bloques.map((b) => b.tipo)).toEqual(['tecla', 'numero', 'rampa', 'mandar-pieza']);
    expect(l.bloques[3]).toEqual(B('b4', 'mandar-pieza', { pieza: 'm1', orden: 'acelerar' }, ['b1', 'b3']));
    expect(texto(l)).toBe('cuando tecla 1: Motor a 1 en 2 s');
  });

  it('cambiar-modo: «modo siguiente» o «modo <nombre>»', () => {
    const l = ok('modos: eco, turbo\ncuando tecla 3 pulsada: modo siguiente\ncuando energía < 10 %: modo eco');
    expect(l.bloques.filter((b) => b.tipo === 'cambiar-modo')).toEqual([B('b2', 'cambiar-modo', {}, ['b1']), B('b6', 'cambiar-modo', { a: 'eco' }, ['b5'])]);
    expect(texto(l)).toBe('modos: eco, turbo\n\ncuando tecla 3 pulsada: modo siguiente\ncuando energía < 10 %: modo eco');
  });
});

describe('el orden de las líneas es la prioridad', () => {
  it('las salidas salen en el orden del texto (la última gana) y el texto las devuelve en el de los bloques', () => {
    const l = ok('cuando tecla 1: Tornamesa a 10°\ncuando tecla 2: Tornamesa a 20°');
    expect(l.bloques.filter((b) => b.tipo === 'mover-actuador').map((b) => (b.parametros as { objetivo: number }).objetivo)).toEqual([10, 20]);
    const al_reves: LogicaVehiculo = { ...l, bloques: [...l.bloques.slice(0, 2).reverse(), ...l.bloques.slice(2)] };
    expect(texto(al_reves).split('\n').map((x) => x.replace(/^.*: /, ''))).toEqual(['Tornamesa a 10°', 'Tornamesa a 20°']);
    expect(texto(l)).toBe('cuando tecla 1: Tornamesa a 10°\ncuando tecla 2: Tornamesa a 20°');
  });
});

describe('cobertura de tipos', () => {
  it('el lenguaje sabe decir los quince tipos de bloque del contrato', () => {
    const grande = ok(
      [
        'modos: eco, turbo',
        'cuando tecla 1 y modo turbo y velocidad > 10 km/h y Codo llegó y no tecla 2, después de 1 s: Tornamesa a si tecla 3 entonces 30° si no 10° en 1 s',
        'cuando (velocidad < 10 km/h, hasta subir de 20 km/h) o tecla 3 pulsada: modo siguiente',
        'cuando mientras tecla 4: Motor a 0,5',
      ].join('\n'),
    );
    expect(new Set(grande.bloques.map((b) => b.tipo))).toEqual(new Set(TIPOS_BLOQUE));
    const { logica } = vuelta(grande, TODO);
    expect(logica.bloques.map((b) => b.tipo)).toEqual(grande.bloques.map((b) => b.tipo));
  });
});
