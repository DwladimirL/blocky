// BL-T5-LENGUAJE · ida y vuelta con lógicas armadas al azar (y con bloques compartidos, comentarios y nombres difíciles): lo que sale del editor de botones se escribe y se vuelve a leer.
import { describe, expect, it } from 'vitest';
import { logicaBienFormada, validarLogica } from '../../../src/contratos/logica';
import type { BloqueLogica, LogicaVehiculo, OperadorComparar, UnidadLogica } from '../../../src/contratos/logica';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { bloquesATexto, nombreATexto, numeroATexto, textoABloques } from '../../../src/logica/lenguaje';
import { arboles, def, errores, notasDeSalidas, ok, TODO, vuelta } from './ayuda';

// — Un generador de lógicas válidas, con semilla —
function generador(semilla: number) {
  let s = semilla;
  const azar = () => (s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  const entero = (n: number) => Math.floor(azar() * n);
  const de = <T,>(l: readonly T[]): T => l[entero(l.length)] as T;
  const bloques: BloqueLogica[] = [];
  let n = 0;
  const nuevo = (tipo: BloqueLogica['tipo'], parametros: Record<string, unknown>, entradas: string[] = [], nota?: string): string => {
    const id = `g${++n}`;
    bloques.push({ id, tipo, parametros, entradas, ...(nota ? { nota } : {}) } as unknown as BloqueLogica);
    return id;
  };
  const numeros = [0, 1, -1, 0.5, 0.3, 12.5, 100, 200, 1e-7, 250000, -3.75, 0.001, 33.3, 190];
  const sensores: [Record<string, unknown>, UnidadLogica][] = [
    [{ sensor: 'velocidad' }, 'km/h'], [{ sensor: 'altitud' }, 'm'], [{ sensor: 'inclinacion' }, '°'], [{ sensor: 'aceleracion' }, 'g'], [{ sensor: 'rpm' }, 'rpm'], [{ sensor: 'energia' }, '%'], [{ sensor: 'tiempo' }, 's'],
    [{ sensor: 'posicion', pieza: 'a1' }, '°'], [{ sensor: 'posicion', pieza: 'a2' }, '°'], [{ sensor: 'posicion', pieza: 'p1' }, 'm'],
  ];
  const compartibles: string[] = [];
  const compartir = (id: string): string => {
    if (azar() < 0.15) compartibles.push(id);
    return id;
  };
  const unidadEnCurso = (u: UnidadLogica): [Record<string, unknown>, UnidadLogica][] => sensores.filter(([, x]) => x === u);

  const numero = (u: UnidadLogica, prof: number): string => {
    const r = azar();
    if (r < 0.3 && unidadEnCurso(u).length) return compartir(nuevo('sensor', de(unidadEnCurso(u))[0]));
    if (r < 0.65 || prof <= 0) return compartir(nuevo('numero', { valor: de(numeros), unidad: u }));
    if (r < 0.85) return compartir(nuevo('rampa', { duracionS: de([0, 0.5, 2, 30]) }, [numero(u, prof - 1)]));
    return compartir(nuevo('elegir', {}, [cond(prof - 1), numero(u, prof - 1), numero(u, prof - 1)]));
  };
  const cond = (prof: number): string => {
    const r = azar();
    if (compartibles.length && r < 0.1) return de(compartibles.filter((id) => bloques.find((b) => b.id === id && ['tecla', 'modo-es', 'comparar', 'umbral', 'y', 'o', 'no', 'temporizador'].includes(b.tipo)))) ?? nuevo('tecla', { grupo: 1, modo: 'alternada' });
    if (prof <= 0 || r < 0.3) {
      const t = entero(4);
      if (t === 0) return compartir(nuevo('tecla', { grupo: 1 + entero(9), modo: de(['pulsada', 'mantenida', 'alternada']) }));
      if (t === 1) return compartir(nuevo('modo-es', { modo: de(['uno', 'dos']) }));
      if (t === 2) return compartir(nuevo('sensor', { sensor: 'llego', pieza: de(['a1', 'a2', 'p1']) }));
      const [sensor, u] = de(sensores);
      return compartir(nuevo('umbral', { enciende: de(numeros), apaga: de(numeros) }, [compartir(nuevo('sensor', sensor))]));
      void u;
    }
    const t = entero(6);
    if (t === 0) {
      const [, u] = de(sensores);
      const op = de<OperadorComparar>(['<', '>', '<=', '>=', '=']);
      return compartir(nuevo('comparar', op === '=' && azar() < 0.5 ? { operador: op, tolerancia: de([0, 0.5, 2]) } : { operador: op }, [numero(u, prof - 1), numero(u, prof - 1)]));
    }
    if (t === 1) {
      const [, u] = de(sensores);
      return compartir(nuevo('umbral', { enciende: de(numeros), apaga: de(numeros) }, [numero(u, prof - 1)]));
    }
    if (t === 2 || t === 3) return compartir(nuevo(t === 2 ? 'y' : 'o', {}, Array.from({ length: 2 + entero(3) }, () => cond(prof - 1))));
    if (t === 4) return compartir(nuevo('no', {}, [cond(prof - 1)]));
    return compartir(nuevo('temporizador', { retardoEncendidoS: de([0, 1, 0.5]), retardoApagadoS: de([0, 2, 0.25]) }, [cond(prof - 1)]));
  };

  const salida = (): void => {
    const nota = azar() < 0.3 ? de(['nota uno', 'dos\ntres', 'con «comillas» y # almohadilla']) : undefined;
    const t = entero(4);
    if (t === 0) {
      const pieza = de(['a1', 'a2', 'p1']);
      const u: UnidadLogica = pieza === 'p1' ? 'm' : '°';
      const [mn, mx] = pieza === 'p1' ? [0, 0.5] : [-90, 90];
      const valorFijo = mn + (mx - mn) * azar();
      if (azar() < 0.5) nuevo('mover-actuador', { pieza, objetivo: Math.round(valorFijo * 100) / 100 }, [cond(3)], nota);
      else if (azar() < 0.3) nuevo('mover-actuador', { pieza }, [cond(3), nuevo('numero', { valor: Math.round(valorFijo * 100) / 100, unidad: u })], nota);
      else nuevo('mover-actuador', { pieza }, [cond(3), nuevo('rampa', { duracionS: 1.5 }, [numero(u, 2)])], nota);
    } else if (t === 1) {
      const [pieza, orden] = de([['m1', 'acelerar'], ['r1', 'frenar'], ['r2', 'girar'], ['r3', 'acelerar'], ['q1', 'empujar'], ['q1', 'guinada']] as const);
      if (azar() < 0.5) nuevo('mandar-pieza', { pieza, orden, intensidad: orden === 'frenar' ? 0.5 : -0.5 }, [cond(3)], nota);
      else nuevo('mandar-pieza', { pieza, orden }, [cond(3), nuevo('rampa', { duracionS: 1 }, [nuevo('numero', { valor: 0.5, unidad: '' })])], nota);
    } else {
      nuevo('cambiar-modo', azar() < 0.5 ? {} : { a: de(['uno', 'dos']) }, [cond(3)], nota);
    }
  };
  const generar = (): LogicaVehiculo => {
    for (let i = 0, k = 1 + entero(4); i < k; i++) salida();
    return { modos: ['uno', 'dos'], bloques };
  };
  return generar;
}

describe('lógicas al azar', () => {
  it('300 lógicas válidas: bloques → texto → bloques da los mismos bloques (sin id), el texto es estable y lo que vuelve es válido', () => {
    for (let semilla = 1; semilla <= 300; semilla++) {
      const l = generador(semilla)();
      expect(logicaBienFormada(l), `semilla ${semilla}`).toBe(true);
      expect(validarLogica(l, TODO, def), `semilla ${semilla}`).toEqual([]);
      const { texto, logica, texto2 } = vuelta(l, TODO);
      expect(arboles(logica), `semilla ${semilla}\n${texto}`).toEqual(arboles(l));
      expect(texto2, `semilla ${semilla}`).toBe(texto);
      expect(logicaBienFormada(logica)).toBe(true);
      expect(validarLogica(logica, TODO, def), `semilla ${semilla}`).toEqual([]);
      // las notas de las salidas viven en las salidas; sin las de bloques interiores, la nota de cada salida es la suya
      expect(notasDeSalidas(logica).map((x) => x ?? '')).toEqual(notasDeSalidas(l).map((x) => (x ?? '').replace(/\s+$/, '')));
      // el texto normalizado, vuelto a leer y escrito, no cambia ni los id
      const otra = textoABloques(texto, TODO, def);
      expect(otra.ok && otra.logica).toEqual(logica);
    }
  });
});

describe('lo que arma el editor de botones', () => {
  it('un bloque compartido por varias reglas se repite en cada una; el texto vuelve a bloques equivalentes', () => {
    const l: LogicaVehiculo = {
      modos: [],
      bloques: [
        { id: 'k', tipo: 'tecla', parametros: { grupo: 6, modo: 'mantenida' }, entradas: [] },
        { id: 'v', tipo: 'sensor', parametros: { sensor: 'velocidad' }, entradas: [] },
        { id: 'c', tipo: 'numero', parametros: { valor: 50, unidad: 'km/h' }, entradas: [] },
        { id: 'r', tipo: 'comparar', parametros: { operador: '>' }, entradas: ['v', 'c'] },
        { id: 'y', tipo: 'y', parametros: {}, entradas: ['k', 'r'] },
        { id: 's1', tipo: 'mover-actuador', parametros: { pieza: 'a1', objetivo: 10 }, entradas: ['y'] },
        { id: 's2', tipo: 'mover-actuador', parametros: { pieza: 'a2', objetivo: 20 }, entradas: ['y'] },
        { id: 's3', tipo: 'mandar-pieza', parametros: { pieza: 'm1', orden: 'acelerar', intensidad: 1 }, entradas: ['r'] },
      ],
    };
    const { texto, logica } = vuelta(l, TODO);
    expect(texto).toBe(
      ['mientras tecla 6 y velocidad > 50 km/h: Tornamesa a 10°', 'mientras tecla 6 y velocidad > 50 km/h: Codo a 20°', 'cuando velocidad > 50 km/h: Motor a 1'].join('\n'),
    );
    expect(arboles(logica)).toEqual(arboles(l));
    // cada regla trae sus propios bloques: 6 + 6 + 4
    expect(logica.bloques).toHaveLength(16);
  });

  it('los comentarios de bloques interiores pasan a la regla (sin repetirse, de fuera hacia dentro) y los de la salida van al final', () => {
    const l: LogicaVehiculo = {
      modos: [],
      bloques: [
        { id: 'k', tipo: 'tecla', parametros: { grupo: 1, modo: 'alternada' }, entradas: [], nota: 'la tecla' },
        { id: 'y', tipo: 'y', parametros: {}, entradas: ['k', 'k'], nota: 'dos veces' },
        { id: 's', tipo: 'mover-actuador', parametros: { pieza: 'a1', objetivo: 10 }, entradas: ['y'], nota: 'la salida' },
      ],
    };
    const t = bloquesATexto(l, TODO, def);
    expect(t).toBe('# dos veces\n# la tecla\n# la salida\ncuando tecla 1 y tecla 1: Tornamesa a 10°');
    expect(notasDeSalidas(ok(t))).toEqual(['dos veces\nla tecla\nla salida']);
  });

  it('una constante conectada a un objetivo se escribe como objetivo fijo (se normaliza) y los id nuevos son b1, b2…', () => {
    const l: LogicaVehiculo = {
      modos: [],
      bloques: [
        { id: 'k', tipo: 'tecla', parametros: { grupo: 1, modo: 'alternada' }, entradas: [] },
        { id: 'n', tipo: 'numero', parametros: { valor: 30, unidad: '°' }, entradas: [] },
        { id: 's', tipo: 'mover-actuador', parametros: { pieza: 'a1' }, entradas: ['k', 'n'] },
      ],
    };
    const { texto, logica } = vuelta(l, TODO);
    expect(texto).toBe('cuando tecla 1: Tornamesa a 30°');
    expect(logica.bloques).toEqual([
      { id: 'b1', tipo: 'tecla', parametros: { grupo: 1, modo: 'alternada' }, entradas: [] },
      { id: 'b2', tipo: 'mover-actuador', parametros: { pieza: 'a1', objetivo: 30 }, entradas: ['b1'] },
    ]);
  });

  it('un ciclo o una entrada que no existe salen como «???» y no cuelgan el traductor', () => {
    const l: LogicaVehiculo = {
      modos: [],
      bloques: [
        { id: 'a', tipo: 'no', parametros: {}, entradas: ['b'] },
        { id: 'b', tipo: 'no', parametros: {}, entradas: ['a'] },
        { id: 's', tipo: 'cambiar-modo', parametros: {}, entradas: ['a'] },
        { id: 't', tipo: 'cambiar-modo', parametros: {}, entradas: ['no-existe'] },
      ],
    };
    expect(bloquesATexto(l, TODO, def)).toBe('cuando no no ???: modo siguiente\ncuando ???: modo siguiente');
  });

  it('muchos bloques compartidos que se multiplican al repetirlos no se comen la memoria (se corta con «???»)', () => {
    const bloques: BloqueLogica[] = [{ id: 'c0', tipo: 'tecla', parametros: { grupo: 1, modo: 'alternada' }, entradas: [] }];
    for (let i = 1; i <= 40; i++) bloques.push({ id: `c${i}`, tipo: 'y', parametros: {}, entradas: [`c${i - 1}`, `c${i - 1}`] });
    bloques.push({ id: 's', tipo: 'cambiar-modo', parametros: {}, entradas: ['c40'] });
    const t0 = performance.now();
    const t = bloquesATexto({ modos: [], bloques }, TODO, def);
    expect(performance.now() - t0).toBeLessThan(500);
    expect(t).toContain('???');
  });

  it('sin catálogo, las piezas se nombran con el id de su tipo y el verbo de la orden siempre se escribe', () => {
    const l: LogicaVehiculo = { modos: [], bloques: [{ id: 's', tipo: 'mandar-pieza', parametros: { pieza: 'r1', orden: 'acelerar', intensidad: 1 }, entradas: [''] }] };
    expect(bloquesATexto(l, { ...TODO, piezas: TODO.piezas }, undefined)).toBe('cuando ???: "rueda 1" acelerar a 1');
    expect(bloquesATexto({ modos: [], bloques: [{ id: 's', tipo: 'mover-actuador', parametros: { pieza: 'p1', objetivo: 0.3 }, entradas: [''] }] }, TODO)).toBe('cuando ???: Extensión a 0,3 m');
  });
});

describe('nombres', () => {
  const conNombres = (...nombres: string[]): GrafoVehiculo => ({
    ...TODO,
    piezas: TODO.piezas.map((p) => {
      const i = ['a1', 'a2', 'p1', 'a9'].indexOf(p.uid);
      return i >= 0 && nombres[i] !== undefined ? { ...p, nombre: nombres[i] } : p;
    }),
  });

  it('un nombre que choca con el lenguaje, con espacios, con comillas o con tilde se escribe entre comillas y se vuelve a leer', () => {
    const nombres = ['a', 'velocidad', 'Mi "brazo"', 'ñandú ‹3›'];
    const g = conNombres(...nombres);
    const l: LogicaVehiculo = {
      modos: [],
      bloques: ['a1', 'a2', 'p1', 'a9'].map((pieza, i) => ({ id: `s${i}`, tipo: 'mover-actuador', parametros: { pieza, objetivo: pieza === 'p1' ? 0.1 : 10 }, entradas: [''] }) as BloqueLogica),
    };
    const sinHuecos: LogicaVehiculo = { ...l, bloques: l.bloques.flatMap((b, i) => [{ id: `k${i}`, tipo: 'tecla', parametros: { grupo: i + 1, modo: 'alternada' }, entradas: [] } as BloqueLogica, { ...b, entradas: [`k${i}`] }]) };
    const { texto, logica } = vuelta(sinHuecos, g);
    expect(texto).toContain('"a" a 10°');
    expect(texto).toContain('"velocidad" a 10°');
    expect(texto).toContain('"Mi \\"brazo\\"" a 0,1 m');
    expect(arboles(logica)).toEqual(arboles(sinHuecos));
  });

  it('nombreATexto: una palabra sola va sin comillas; lo demás, con comillas y escapes', () => {
    expect(nombreATexto('Tornamesa')).toBe('Tornamesa');
    expect(nombreATexto('Extensión')).toBe('Extensión');
    expect(nombreATexto('Rueda 1')).toBe('"Rueda 1"');
    expect(nombreATexto('siguiente')).toBe('"siguiente"');
    expect(nombreATexto('Energía')).toBe('"Energía"');
    expect(nombreATexto('a"b')).toBe('"a\\"b"');
    expect(nombreATexto('a\\b')).toBe('"a\\\\b"');
    expect(nombreATexto('2da')).toBe('"2da"');
  });

  it('las comillas curvas del teléfono sirven igual que las rectas, y el nombre sin tilde o con otras mayúsculas encuentra la pieza', () => {
    expect(ok('cuando tecla 1: “puerta izquierda” a 90°').bloques[1]).toMatchObject({ parametros: { pieza: 'a9' } });
    expect(ok('cuando tecla 1: «PUERTA  izquierda» a 90°').bloques[1]).toMatchObject({ parametros: { pieza: 'a9' } });
    expect(ok('cuando tecla 1: extension a 0,3 m').bloques[1]).toMatchObject({ parametros: { pieza: 'p1' } });
    expect(ok('cuando tecla 1: TORNAMESA a 10°').bloques[1]).toMatchObject({ parametros: { pieza: 'a1' } });
  });

  it('una pieza sin nombre propio se cita por su nombre por defecto', () => {
    const l = ok('cuando tecla 1: "Rueda 2" frenar a 1');
    expect(l.bloques[1]).toMatchObject({ parametros: { pieza: 'r2' } });
    expect(bloquesATexto(l, TODO, def)).toBe('cuando tecla 1: "Rueda 2" frenar a 1');
  });

  it('la tecla de una pieza llamada como una palabra reservada en una condición: «"llegó" llegó»', () => {
    const g = conNombres('llegó');
    const t = 'cuando "llegó" llegó: Codo a 10°';
    expect(textoABloques(t, g, def).ok).toBe(true);
    expect(bloquesATexto(ok(t, g), g, def)).toBe(t);
  });
});

describe('números', () => {
  it('numeroATexto: coma decimal y nunca notación científica; el texto vuelve al mismo número', () => {
    for (const n of [0, 1, -1, 0.5, 0.3, 12.5, 1e-7, 1.5e-7, 123456.789, 1e6, -0.001, 0.1 + 0.2]) {
      const t = numeroATexto(n);
      expect(t).not.toMatch(/e/i);
      expect(t).not.toContain('.');
      expect(Number(t.replace(',', '.'))).toBe(n);
    }
    expect(numeroATexto(-0)).toBe('0');
  });

  it('acepta punto o coma y el signo menos de teclado y el típico («−»)', () => {
    expect(ok('cuando tecla 1: Tornamesa a −30°').bloques[1]).toMatchObject({ parametros: { objetivo: -30 } });
    expect(ok('cuando tecla 1: Extensión a 0.25 m').bloques[1]).toMatchObject({ parametros: { objetivo: 0.25 } });
    expect(ok('cuando tecla 1: Tornamesa a 45 º').bloques[1]).toMatchObject({ parametros: { objetivo: 45 } });
  });

  it('un número enorme se rechaza con un error y no rompe', () => {
    expect(errores('cuando velocidad > 99999999 km/h: Tornamesa a 1°')[0]!.mensaje).toMatch(/fuera de lo permitido/);
  });
});
