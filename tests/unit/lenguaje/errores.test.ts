// BL-T5-LENGUAJE · errores que enseñan (criterio 7 de F5): línea, columna y un mensaje en español que dice qué se esperaba; sin excepciones;
// un nombre que no existe se sugiere por parecido y nunca se crea; una unidad que no casa con el actuador es un error con su línea.
import { describe, expect, it } from 'vitest';
import { bloquesATexto, textoABloques } from '../../../src/logica/lenguaje';
import { BRAZO_EJEMPLO, def, errores, ok, TODO, VEHICULO_CON_ALETA_EJEMPLO } from './ayuda';

const uno = (texto: string, g = TODO) => {
  const e = errores(texto, g);
  expect(e).toHaveLength(1);
  return e[0]!;
};

describe('lo que falta o sobra en la línea', () => {
  it('falta la unidad: dice cuál se esperaba y dónde iría', () => {
    expect(uno('cuando velocidad > 200: Tornamesa a 10°')).toMatchObject({ linea: 1, columna: 23, mensaje: 'Falta la unidad: ¿km/h?', sugerencia: expect.stringContaining('200 km/h') });
    expect(uno('cuando energía > 10: Motor a 1')).toMatchObject({ columna: 20, mensaje: 'Falta la unidad: ¿%?' });
    expect(uno('cuando tecla 1: Tornamesa a 30')).toMatchObject({ columna: 31, mensaje: 'Falta la unidad: ¿°?' });
    expect(uno('cuando tecla 1, después de 1: Tornamesa a 30°')).toMatchObject({ mensaje: 'Falta la unidad: ¿s?' });
    expect(uno('cuando tecla 1: Tornamesa a 30° en 2')).toMatchObject({ mensaje: 'Falta la unidad: ¿s?' });
  });

  it('después de «a» va un valor', () => {
    const e = uno('cuando tecla 1: Tornamesa a');
    expect(e).toMatchObject({ linea: 1, columna: 28 });
    expect(e.mensaje).toMatch(/Después de «a» va un valor/);
  });

  it('falta «a»: «Tornamesa 30°»', () => {
    expect(uno('cuando tecla 1: Tornamesa 30°')).toMatchObject({ columna: 27, mensaje: expect.stringMatching(/va «a» y el valor/) });
  });

  it('falta «:» y falta la acción', () => {
    expect(uno('cuando tecla 1')).toMatchObject({ columna: 15, mensaje: expect.stringMatching(/Falta «:»/) });
    expect(uno('cuando tecla 1 Tornamesa a 10°')).toMatchObject({ columna: 16, mensaje: expect.stringMatching(/va «:»/) });
  });

  it('una línea que no empieza con «cuando» ni con «modos:»', () => {
    expect(uno('Tornamesa a 30°')).toMatchObject({ linea: 1, columna: 1, mensaje: expect.stringMatching(/empieza con «cuando»/) });
  });

  it('sobra algo al final: una regla por línea', () => {
    expect(uno('cuando tecla 1: Tornamesa a 90° y Motor a 1')).toMatchObject({ columna: 33, sugerencia: expect.stringMatching(/Una regla por línea/) });
  });

  it('un paréntesis sin cerrar, una condición a medias y un carácter que no existe', () => {
    expect(uno('cuando (tecla 1 o tecla 2: Tornamesa a 90°')).toMatchObject({ mensaje: expect.stringMatching(/cerrar el paréntesis/) });
    expect(uno('cuando velocidad > 5 km/h y: Tornamesa a 30°')).toMatchObject({ mensaje: expect.stringMatching(/Aquí va una condición/) });
    expect(uno('cuando tecla 1: @')).toMatchObject({ columna: 17, mensaje: 'Carácter inesperado «@».' });
  });

  it('unas comillas sin cerrar', () => {
    expect(uno('cuando tecla 1: "Tornamesa a 90°')).toMatchObject({ columna: 17, mensaje: expect.stringMatching(/cerrar las comillas/) });
  });

  it('una coma que no lleva a nada, y «hasta» fuera de una comparación', () => {
    expect(uno('cuando tecla 1, algo: Tornamesa a 1°')).toMatchObject({ mensaje: expect.stringMatching(/Después de la coma/) });
    expect(uno('cuando tecla 1, hasta algo: Tornamesa a 1°')).toMatchObject({ mensaje: expect.stringMatching(/«hasta» va justo después de una comparación/) });
  });

  it('una tecla que no existe o sin número', () => {
    expect(uno('cuando tecla 10: Tornamesa a 1°')).toMatchObject({ columna: 14, mensaje: expect.stringMatching(/de 1 a 9/) });
    expect(uno('cuando tecla: Tornamesa a 1°')).toMatchObject({ mensaje: expect.stringMatching(/número de la tecla/) });
  });

  it('demasiadas condiciones juntas', () => {
    const t = `cuando ${Array.from({ length: 9 }, (_, i) => `tecla ${i + 1}`).join(' y ')}: Tornamesa a 1°`;
    expect(uno(t)).toMatchObject({ mensaje: expect.stringMatching(/demasiadas condiciones unidas con «y»/) });
  });

  it('una unidad que no existe sugiere la más parecida', () => {
    expect(uno('cuando velocidad > 200 kmh: Tornamesa a 1°')).toMatchObject({ columna: 24, mensaje: expect.stringMatching(/«kmh» no es una unidad/), sugerencia: '¿Quisiste decir «km/h»?' });
  });

  it('una palabra de condición mal escrita sugiere la correcta', () => {
    expect(uno('cuando velcidad > 5 km/h: Tornamesa a 1°')).toMatchObject({ columna: 8, sugerencia: '¿Quisiste decir «velocidad»?' });
  });

  it('un hueco «???» (lo que deja el editor de bloques en una regla incompleta) no se traduce', () => {
    expect(uno('cuando tecla 1: ??? a 30°')).toMatchObject({ columna: 17, mensaje: expect.stringMatching(/Falta completar/) });
  });
});

describe('piezas y modos que no existen', () => {
  it('una pieza que no existe da su sugerencia por parecido', () => {
    expect(uno('cuando tecla 1: Alta a 30°', VEHICULO_CON_ALETA_EJEMPLO)).toMatchObject({ linea: 1, columna: 17, mensaje: 'No hay ninguna pieza llamada «Alta».', sugerencia: '¿Quisiste decir «Aleta»?' });
    // las mayúsculas no importan: «aleta» es «Aleta»
    expect(ok('cuando tecla 1: aleta a 30°', VEHICULO_CON_ALETA_EJEMPLO).bloques[1]).toMatchObject({ parametros: { pieza: 'a1' } });
  });

  it('sin parecido, la sugerencia enseña los nombres que sí hay', () => {
    const e = uno('cuando tecla 1: Zzzzzzz a 30°', VEHICULO_CON_ALETA_EJEMPLO);
    expect(e.sugerencia).toMatch(/Las piezas de este vehículo son: «Aleta»/);
  });

  it('también en «llegó» y «posición de»', () => {
    expect(uno('cuando Tornamesaa llegó: Tornamesa a 1°').sugerencia).toBe('¿Quisiste decir «Tornamesa»?');
    expect(uno('cuando posición de Codoo > 1°: Tornamesa a 1°').sugerencia).toBe('¿Quisiste decir «Codo»?');
  });

  it('un nombre que no existe nunca crea la pieza: el vehículo queda igual', () => {
    const antes = JSON.stringify(TODO);
    const r = textoABloques('cuando tecla 1: Fantasma a 30°', TODO, def);
    expect(r.ok).toBe(false);
    expect(JSON.stringify(TODO)).toBe(antes);
    expect(r).not.toHaveProperty('logica');
  });

  it('el nombre con espacios sin comillas dice cómo escribirlo', () => {
    expect(uno('cuando tecla 1: puerta izquierda a 90°')).toMatchObject({ mensaje: 'Los nombres con espacios van entre comillas: "puerta izquierda".' });
    expect(uno('cuando puerta izquierda llegó: Tornamesa a 90°')).toMatchObject({ columna: 8, mensaje: expect.stringMatching(/entre comillas: "puerta izquierda"/) });
    expect(ok('cuando tecla 1: "puerta izquierda" a 90°').bloques[1]).toMatchObject({ parametros: { pieza: 'a9' } });
  });

  it('un modo que no existe: con sugerencia, con la lista y sin modos', () => {
    expect(uno('modos: normal, sport\ncuando modo sprot: Tornamesa a 10°')).toMatchObject({ linea: 2, columna: 13, mensaje: 'No hay un modo llamado «sprot».', sugerencia: '¿Quisiste decir «sport»?' });
    expect(uno('modos: normal, sport\ncuando modo zzz: Tornamesa a 10°').sugerencia).toBe('Los modos son: «normal», «sport».');
    expect(uno('cuando modo sport: Tornamesa a 10°')).toMatchObject({ mensaje: expect.stringMatching(/no tiene modos/), sugerencia: expect.stringMatching(/modos: normal, sport/) });
    expect(uno('cuando tecla 1: modo siguiente')).toMatchObject({ mensaje: expect.stringMatching(/No hay modos a los que pasar/) });
    expect(uno('modos: normal\ncuando tecla 1: modo sprot')).toMatchObject({ linea: 2, sugerencia: expect.stringMatching(/normal/) });
  });
});

describe('unidades, recorridos y órdenes', () => {
  it('grados en un pistón y metros en una bisagra son errores con su línea', () => {
    expect(uno('cuando tecla 1: Extensión a 30°', BRAZO_EJEMPLO.piezas.some((p) => p.nombre === 'Extensión') ? BRAZO_EJEMPLO : TODO)).toMatchObject({
      linea: 1,
      columna: 29,
      mensaje: '«Extensión» es un pistón y se mueve en m, no en °.',
      sugerencia: 'Escribe el objetivo en m: Extensión a 30 m',
    });
    expect(uno('\n\ncuando tecla 1: Tornamesa a 0,3 m')).toMatchObject({ linea: 3, mensaje: '«Tornamesa» es una bisagra con motor y se mueve en grados (°), no en m.' });
  });

  it('un objetivo fuera del recorrido del actuador', () => {
    expect(uno('cuando tecla 1: Tornamesa a 120°')).toMatchObject({ columna: 29, mensaje: 'El objetivo 120° queda fuera del recorrido de «Tornamesa» (de -90° a 90°).' });
    expect(uno('cuando tecla 1: Extensión a 0,9 m').mensaje).toMatch(/de 0 m a 0,5 m/);
  });

  it('un valor de otra unidad conectado a un actuador', () => {
    expect(uno('cuando tecla 1: Tornamesa a velocidad')).toMatchObject({ mensaje: '«Tornamesa» se mueve en ° y este valor está en km/h.' });
    expect(uno('cuando tecla 1: Tornamesa a si tecla 2 entonces 1° si no 2 m').mensaje).toMatch(/° con m/);
  });

  it('comparar unidades distintas', () => {
    expect(uno('cuando velocidad > 5 m: Tornamesa a 1°')).toMatchObject({ columna: 20, mensaje: expect.stringMatching(/Se compara km\/h con m/) });
  });

  it('la intensidad: sin unidad y dentro de su rango', () => {
    expect(uno('cuando tecla 1: Motor a 2')).toMatchObject({ mensaje: expect.stringMatching(/de −1 a 1; 2 se pasa/) });
    expect(uno('cuando tecla 1: "Rueda 1" frenar a -1')).toMatchObject({ mensaje: expect.stringMatching(/de 0 a 1/) });
    expect(uno('cuando tecla 1: Motor a 0,5 s')).toMatchObject({ mensaje: expect.stringMatching(/sin unidad/) });
  });

  it('una pieza que no es actuador no «llega» ni tiene posición', () => {
    expect(uno('cuando Motor llegó: Tornamesa a 1°')).toMatchObject({ columna: 8, mensaje: '«Motor» no es un actuador: solo un actuador «llega» a su objetivo.' });
    expect(uno('cuando posición de Motor > 1°: Tornamesa a 1°').mensaje).toMatch(/no es un actuador/);
  });

  it('una orden que la pieza no recibe, o un verbo en un actuador', () => {
    expect(uno('cuando tecla 1: Motor frenar a 1')).toMatchObject({ columna: 17, mensaje: '«Motor» no recibe la orden «frenar»; acepta: acelerar.' });
    expect(uno('cuando tecla 1: Cohete girar a 1').mensaje).toMatch(/acepta: empujar, cabeceo, guinada/);
    expect(uno('cuando tecla 1: Tornamesa girar a 1').mensaje).toMatch(/es un actuador/);
    expect(uno('cuando tecla 1: "Bloque 1" a 1').mensaje).toMatch(/no recibe órdenes/);
  });

  it('un umbral con los límites al revés', () => {
    expect(uno('cuando velocidad > 200 km/h, hasta bajar de 210 km/h: Tornamesa a 1°')).toMatchObject({ columna: 45, mensaje: expect.stringMatching(/menor o igual que el de encender \(200\)/) });
    expect(uno('cuando velocidad < 200 km/h, hasta subir de 200 km/h: Tornamesa a 1°').mensaje).toMatch(/mayor que el de encender/);
    expect(uno('cuando velocidad > 200 km/h, hasta subir de 210 km/h: Tornamesa a 1°').mensaje).toMatch(/Con «>» va «hasta bajar de»/);
    expect(uno('cuando velocidad >= 200 km/h, hasta bajar de 190 km/h: Tornamesa a 1°').mensaje).toMatch(/solo va con > o </);
    expect(uno('cuando velocidad > 200 km/h, hasta bajar de 190: Tornamesa a 1°').mensaje).toMatch(/Falta la unidad: ¿km\/h\?/);
  });

  it('un comentario demasiado largo', () => {
    expect(uno(`# ${'x'.repeat(250)}\ncuando tecla 1: Tornamesa a 1°`)).toMatchObject({ linea: 2, columna: 1, mensaje: expect.stringMatching(/pasan de 200 caracteres/) });
  });

  it('el tiempo no puede pasar de una hora', () => {
    expect(uno('cuando tecla 1, después de 4000 s: Tornamesa a 1°').mensaje).toMatch(/pasa de 3600 s/);
  });
});

describe('los modos', () => {
  it('una sola línea «modos:», sin repetir nombres, sin pasar de ocho y con comas', () => {
    expect(uno('modos: uno, dos\nmodos: tres')).toMatchObject({ linea: 2, mensaje: expect.stringMatching(/Ya hay una línea «modos:» \(la 1\)/) });
    expect(uno('modos: uno, Uno')).toMatchObject({ columna: 13, mensaje: 'El modo «Uno» está repetido.' });
    expect(uno('modos: a1, a2, a3, a4, a5, a6, a7, a8, a9').mensaje).toMatch(/demasiados modos/);
    expect(uno('modos:').mensaje).toMatch(/van los nombres de los modos/);
    expect(uno('modos: uno dos')).toMatchObject({ mensaje: expect.stringMatching(/va una coma/), sugerencia: 'Si el nombre lleva espacios, va entre comillas: "uno dos".' });
    expect(uno('modos: a')).toMatchObject({ mensaje: expect.stringMatching(/palabra del lenguaje/), sugerencia: 'Escríbelo así: "a"' });
  });
});

describe('varios errores a la vez, sin excepciones', () => {
  it('da todos los errores, ordenados por línea y columna', () => {
    const e = errores('cuando tecla 1: Alta a 30°\ncuando tecla 99: Tornamesa a 1°\n\ncuando tecla 2: Tornamesa a 500°');
    expect(e.map((x) => [x.linea, x.columna])).toEqual([[1, 17], [2, 14], [4, 29]]);
  });

  it('cualquier basura devuelve ok: false sin lanzar', () => {
    const basura = ['(((', ')))', '###', '"', '"""', 'cuando', 'cuando :', 'cuando : :', 'modos: ,', 'modos: ,,,', '??? ??? ???', 'cuando tecla 1: modo "', '\u0000\u0001', '°°°', 'cuando 5 > > 3:', 'cuando si si si: a a a', ':::', ',,,,', 'cuando tecla 1, , , :', "cuando x': y", '-', '--5', '1,,2', 'cuando tecla 1: Motor a 1,'];
    for (const t of basura) {
      expect(() => textoABloques(t, TODO, def)).not.toThrow();
      expect(textoABloques(t, TODO, def).ok, t).toBe(t === '###' ? true : false);
    }
  });

  it('textos al azar nunca lanzan (mil de ellos)', () => {
    const piezas = ['cuando', 'tecla', 'mientras', 'modo', 'y', 'o', 'no', 'a', ':', ',', '(', ')', '>', '<', '=', '±', '°', '%', '1', '2,5', '-3', 'km/h', 's', 'velocidad', 'energía', 'Tornamesa', '"Rueda 1"', 'Motor', 'llegó', 'hasta', 'bajar', 'subir', 'de', 'después', 'apagar', 'tras', 'en', 'si', 'entonces', 'posición', 'siguiente', 'modos', '#', '???', '\n'];
    let semilla = 12345;
    const azar = () => (semilla = (semilla * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
    for (let k = 0; k < 1000; k++) {
      const n = 1 + Math.floor(azar() * 14);
      const t = Array.from({ length: n }, () => piezas[Math.floor(azar() * piezas.length)]).join(' ');
      expect(() => textoABloques(t, TODO, def), t).not.toThrow();
    }
  });

  it('un error no cambia la lógica que ya corre: el resultado no trae lógica', () => {
    const r = textoABloques('cuando tecla 1: Alta a 30°', TODO, def);
    expect(r.ok).toBe(false);
    expect(Object.keys(r)).toEqual(['ok', 'errores']);
  });

  it('bloques con ranuras vacías salen con «???» y ese texto no se traduce de vuelta hasta completarlo', () => {
    const texto = bloquesATexto({ modos: [], bloques: [{ id: 's', tipo: 'mover-actuador', parametros: { objetivo: 30 }, entradas: [''] }] }, TODO, def);
    expect(texto).toBe('cuando ???: ??? a 30°');
    expect(errores(texto)[0]!.mensaje).toMatch(/Falta completar/);
  });
});
