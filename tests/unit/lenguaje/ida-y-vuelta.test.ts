// BL-T5-LENGUAJE · ida y vuelta (criterio 6 de F5): bloques → texto → bloques da los mismos bloques (salvo los `id` y los bloques compartidos, que se repiten),
// y texto → bloques → texto da el mismo texto normalizado. Para los tres ejemplos del contrato y para cada línea de la sintaxis.
import { describe, expect, it } from 'vitest';
import { EJEMPLOS_LOGICA } from '../../../src/contratos/ejemplos';
import { logicaBienFormada, validarLogica } from '../../../src/contratos/logica';
import type { LogicaVehiculo } from '../../../src/contratos/logica';
import { bloquesATexto, normalizarTexto, textoABloques } from '../../../src/logica/lenguaje';
import { arboles, BRAZO_EJEMPLO, def, notasDeSalidas, ok, sinVacias, TODO, VEHICULO_CON_ALETA_EJEMPLO, vuelta } from './ayuda';

describe('bloques → texto → bloques con los tres ejemplos del contrato', () => {
  it.each(EJEMPLOS_LOGICA.map((e) => [e.id, e] as const))('«%s»: los mismos bloques (sin los id) y el texto no cambia en la segunda vuelta', (_id, e) => {
    const { texto, logica, texto2 } = vuelta(e.logica, e.grafo);
    expect(arboles(logica)).toEqual(arboles(e.logica));
    expect(logica.modos).toEqual(e.logica.modos);
    expect(notasDeSalidas(logica)).toEqual(notasDeSalidas(e.logica));
    expect(texto2).toBe(texto);
  });

  it.each(EJEMPLOS_LOGICA.map((e) => [e.id, e] as const))('«%s»: lo que sale es una lógica bien formada y sin problemas', (_id, e) => {
    const { logica } = vuelta(e.logica, e.grafo);
    expect(logicaBienFormada(logica)).toBe(true);
    expect(validarLogica(logica, e.grafo, def)).toEqual([]);
  });

  it('el ejemplo sin bloques compartidos vuelve idéntico salvo los id (mismos tipos, parámetros, entradas y orden)', () => {
    const e = EJEMPLOS_LOGICA[0]!;
    const { logica } = vuelta(e.logica, e.grafo);
    const sinId = (l: LogicaVehiculo) => l.bloques.map((b) => ({ tipo: b.tipo, parametros: b.parametros, nota: b.nota, n: b.entradas.length }));
    expect(sinId(logica)).toEqual(sinId(e.logica));
    expect(logica.bloques.map((b) => b.id)).toEqual(['b1', 'b2', 'b3', 'b4', 'b5', 'b6', 'b7']);
  });

  it('los bloques compartidos se repiten en el texto: «tecla 5» y «Tornamesa llegó» salen en cada regla que los usa', () => {
    const texto = bloquesATexto(EJEMPLOS_LOGICA[1]!.logica, BRAZO_EJEMPLO, def);
    expect(texto).toBe(
      ['# Primero la base', 'cuando tecla 5: Tornamesa a 45°', 'cuando tecla 5 y Tornamesa llegó: Codo a -30°', 'cuando tecla 5 y Tornamesa llegó, después de 1 s: Extensión a 0,3 m'].join('\n'),
    );
  });

  it('el texto de los tres ejemplos', () => {
    expect(bloquesATexto(EJEMPLOS_LOGICA[0]!.logica, VEHICULO_CON_ALETA_EJEMPLO, def)).toBe(
      ['modos: normal, sport', '', '# Despliegue suave', 'cuando tecla 2 o modo sport: Aleta a 30°', '', '# Freno aerodinámico', 'cuando velocidad > 200 km/h, hasta bajar de 190 km/h: Aleta a 70°'].join('\n'),
    );
    expect(bloquesATexto(EJEMPLOS_LOGICA[2]!.logica, EJEMPLOS_LOGICA[2]!.grafo, def)).toBe(
      [
        'modos: eco, turbo',
        '',
        'cuando tecla 3 pulsada: modo siguiente',
        'cuando energía < 15 %, hasta subir de 25 %: modo eco',
        'mientras tecla 4: Motor a (si modo turbo entonces 1 si no 0,4) en 0,5 s',
        'cuando velocidad < 5 km/h y no mientras tecla 4: "Rueda 1" frenar a 1',
      ].join('\n'),
    );
  });
});

const SINTAXIS = [
  'modos: normal, sport',
  'cuando tecla 2 o modo sport: aleta a 30°',
  'cuando velocidad > 200 km/h, hasta bajar de 190 km/h: aleta a 70°',
  'cuando tecla 5: base a 45°',
  'cuando tecla 5 y base llegó: codo a -30°',
  'cuando tecla 5 y codo llegó, después de 1 s: pinza a 0,3 m',
  'cuando energía < 10 %: motor a 0',
  'cuando tecla 9 pulsada: modo siguiente',
];

// La sintaxis del encargo usa los nombres «aleta», «base», «codo» y «pinza»: un vehículo que los tiene.
const GRAFO_SINTAXIS = {
  ...TODO,
  piezas: TODO.piezas.map((p) => (p.uid === 'a1' ? { ...p, nombre: 'base' } : p.uid === 'a2' ? { ...p, nombre: 'codo' } : p.uid === 'p1' ? { ...p, nombre: 'pinza' } : p.uid === 'a9' ? { ...p, nombre: 'aleta' } : p.uid === 'm1' ? { ...p, nombre: 'motor' } : p)),
};

describe('texto → bloques → texto con la sintaxis del lenguaje', () => {
  it.each(SINTAXIS.map((l) => [l] as const))('«%s» vuelve igual', (linea) => {
    const texto = linea.startsWith('modos:') ? `${linea}\ncuando tecla 1: aleta a 10°` : `modos: normal, sport\n${linea}`;
    const r = normalizarTexto(texto, GRAFO_SINTAXIS, def);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.texto.split('\n').filter((l) => l !== '')).toContain(linea);
  });

  it('el texto completo de la sintaxis vuelve igual (salvo las líneas en blanco y el nombre de la pieza)', () => {
    const texto = [
      'modos: normal, sport',
      '',
      '# alerón de ejemplo',
      'cuando tecla 2 o modo sport: aleta a 30°',
      'cuando velocidad > 200 km/h, hasta bajar de 190 km/h: aleta a 70°',
      '',
      '# brazo de tres actuadores, en secuencia',
      'cuando tecla 5: base a 45°',
      'cuando tecla 5 y base llegó: codo a -30°',
      'cuando tecla 5 y codo llegó, después de 1 s: pinza a 0,3 m',
      '',
      'cuando energía < 10 %: motor a 0',
      'cuando tecla 9 pulsada: modo siguiente',
    ].join('\n');
    const r = textoABloques(texto, GRAFO_SINTAXIS, def);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const t2 = bloquesATexto(r.logica, GRAFO_SINTAXIS, def);
    expect(sinVacias(t2)).toBe(sinVacias(texto));
    // texto normalizado → bloques → texto: estable
    const r2 = textoABloques(t2, GRAFO_SINTAXIS, def);
    expect(r2.ok && r2.logica).toEqual(r.logica);
    expect(r2.ok && bloquesATexto(r2.logica, GRAFO_SINTAXIS, def)).toBe(t2);
    // los comentarios sobreviven en la nota de la primera regla de cada grupo
    expect(notasDeSalidas(r.logica)).toEqual(['alerón de ejemplo', undefined, 'brazo de tres actuadores, en secuencia', undefined, undefined, undefined, undefined]);
    expect(validarLogica(r.logica, GRAFO_SINTAXIS, def)).toEqual([]);
  });

  it('cada regla de la sintaxis da los bloques esperados', () => {
    const l = ok('modos: normal, sport\ncuando tecla 2 o modo sport: "puerta izquierda" a 30°\ncuando velocidad > 200 km/h, hasta bajar de 190 km/h: "puerta izquierda" a 70°', TODO);
    expect(l.bloques.map((b) => b.tipo)).toEqual(['tecla', 'modo-es', 'o', 'mover-actuador', 'sensor', 'umbral', 'mover-actuador']);
  });
});

describe('la forma normalizada', () => {
  it('es estable: texto → bloques → texto → bloques → texto no cambia nada, ni los id', () => {
    const t = bloquesATexto(EJEMPLOS_LOGICA[2]!.logica, EJEMPLOS_LOGICA[2]!.grafo, def);
    const a = textoABloques(t, EJEMPLOS_LOGICA[2]!.grafo, def);
    expect(a.ok).toBe(true);
    if (!a.ok) return;
    const t2 = bloquesATexto(a.logica, EJEMPLOS_LOGICA[2]!.grafo, def);
    const b = textoABloques(t2, EJEMPLOS_LOGICA[2]!.grafo, def);
    expect(t2).toBe(t);
    expect(b).toEqual(a);
  });

  it('acepta decimales con punto o con coma, «grados» o «°» y las tildes o no, y los escribe con coma, con ° y con tilde', () => {
    const r = normalizarTexto('cuando energia < 10 %, hasta subir de 20 %: Motor a 0.5\ncuando tecla 1: Tornamesa a 30 grados\ncuando tecla 2: Extension a 0.25 m', TODO, def);
    expect(r).toEqual({ ok: true, texto: ['cuando energía < 10 %, hasta subir de 20 %: Motor a 0,5', 'cuando tecla 1: Tornamesa a 30°', 'cuando tecla 2: Extensión a 0,25 m'].join('\n') });
  });

  it('un comentario al final de la línea pasa a ser el de la regla, encima', () => {
    const r = normalizarTexto('cuando tecla 1: Tornamesa a 30° # abre un poco', TODO, def);
    expect(r).toEqual({ ok: true, texto: '# abre un poco\ncuando tecla 1: Tornamesa a 30°' });
  });

  it('un comentario sin regla debajo se guarda con la última regla', () => {
    const l = ok('cuando tecla 1: Tornamesa a 30°\n# al final');
    expect(notasDeSalidas(l)).toEqual(['al final']);
  });

  it('con varias líneas de comentario, la nota lleva un salto de línea entre ellas y el texto las vuelve a separar', () => {
    const l = ok('# uno\n#\n# tres\ncuando tecla 1: Tornamesa a 30°');
    expect(notasDeSalidas(l)).toEqual(['uno\n\ntres']);
    expect(bloquesATexto(l, TODO, def)).toBe('# uno\n#\n# tres\ncuando tecla 1: Tornamesa a 30°');
  });

  it('los comentarios se normalizan: sin líneas vacías al principio ni al final, y la segunda lectura da lo mismo que la primera', () => {
    const primera = ok('#\n# uno\n#\ncuando tecla 1: Tornamesa a 30°');
    expect(notasDeSalidas(primera)).toEqual(['uno']);
    expect(ok(bloquesATexto(primera, TODO, def))).toEqual(primera);
    expect(notasDeSalidas(ok('#\ncuando tecla 1: Tornamesa a 30°'))).toEqual([undefined]);
  });

  it('un texto vacío es una lógica vacía y viceversa', () => {
    expect(ok('')).toEqual({ modos: [], bloques: [] });
    expect(ok('   \n\n# nada')).toEqual({ modos: [], bloques: [] });
    expect(bloquesATexto({ modos: [], bloques: [] }, TODO, def)).toBe('');
  });

  it('las líneas con \\r\\n se leen igual que con \\n', () => {
    expect(ok('modos: uno, dos\r\ncuando tecla 1: modo siguiente\r\n')).toEqual(ok('modos: uno, dos\ncuando tecla 1: modo siguiente'));
  });
});
