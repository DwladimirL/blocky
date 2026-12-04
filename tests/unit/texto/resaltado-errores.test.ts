// BL-T5-TEXTO · escribir y ver: el resaltado parte la línea sin perder nada y sin HTML; cada error se subraya en su tramo; la línea de estado.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { textoABloques } from '../../../src/logica/lenguaje';
import { estadoTexto, textoDeError, tramoDeError, trozosDeLinea } from '../../../src/editor/logica/texto';
import { LOGICA_DOS_MODOS_EJEMPLO } from '../../../src/contratos/ejemplos';
import { def, VEHICULO_CON_ALETA_EJEMPLO } from './ayuda';

describe('resaltado', () => {
  const lineas = [
    'cuando velocidad > 200 km/h, hasta bajar de 190 km/h: "Aleta 1" a 70° # freno',
    'modos: normal, sport',
    'mientras tecla 4: Motor a (si modo turbo entonces 1 si no 0,4) en 0,5 s',
    'cuando tecla 1: ??? a 30°',
    'cuando tecla 1: <img src=x onerror=alert(1)>',
    '   ',
    '',
  ];
  it('los trozos juntos dan la línea exacta, espacios incluidos', () => {
    for (const l of lineas) expect(trozosDeLinea(l).map((t) => t.texto).join('')).toBe(l);
  });
  it('palabras, cifras con su unidad, nombres y comentarios', () => {
    const t = trozosDeLinea(lineas[0]!);
    const de = (clase: string) => t.filter((x) => x.clase === clase).map((x) => x.texto);
    expect(de('palabra')).toEqual(['cuando', 'velocidad', 'hasta', 'bajar', 'de', 'a']);
    expect(de('numero')).toEqual(['200 km/h', '190 km/h', '70°']);
    expect(de('nombre')).toEqual(['"Aleta 1"']);
    expect(de('comentario')).toEqual(['# freno']);
    expect(trozosDeLinea(lineas[1]!).filter((x) => x.clase === 'nombre').map((x) => x.texto)).toEqual(['normal', 'sport']);
    expect(trozosDeLinea(lineas[3]!).some((x) => x.clase === 'falta' && x.texto === '???')).toBe(true);
  });
  it('lo que el lenguaje no lee queda como texto plano, nunca como marcado', () => {
    const t = trozosDeLinea('cuando tecla 1: @<b>hola</b>');
    expect(t[t.length - 1]).toEqual({ texto: ' @<b>hola</b>', clase: 'plano' });
  });
  it('la pantalla del modo Texto no pone lo escrito como HTML ni ejecuta texto (D-38, criterio 8)', () => {
    const src = readFileSync('src/ui/logica/texto-logica.ts', 'utf8');
    expect(src).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML|eval\(|new Function/);
  });
});

describe('errores marcados', () => {
  it('el tramo subrayado es el largo del error, o la palabra de antes si señala un lugar', () => {
    expect(tramoDeError('cuando tecla 1: Alta a 30°', { columna: 17, largo: 4 })).toEqual({ desde: 16, hasta: 20 });
    expect(tramoDeError('cuando velocidad > 200: x', { columna: 23, largo: 0 })).toEqual({ desde: 19, hasta: 22 });
    expect(tramoDeError('cuando tecla 1', { columna: 15 })).toEqual({ desde: 13, hasta: 14 });
  });
  it('todos los errores, en orden, con «Línea N, columna C.» y su sugerencia', () => {
    const r = textoABloques('cuando tecla 1: Alta a 30°\n\ncuando velocidad > 200: Aleta a 10°', VEHICULO_CON_ALETA_EJEMPLO, def);
    if (r.ok) throw new Error('se esperaban errores');
    expect(r.errores.map((e) => e.linea)).toEqual([1, 3]);
    expect(textoDeError(r.errores[0]!)).toEqual({ donde: 'Línea 1, columna 17.', mensaje: 'No hay ninguna pieza llamada «Alta». ¿Quisiste decir «Aleta»?' });
  });
});

describe('línea de estado', () => {
  const g = VEHICULO_CON_ALETA_EJEMPLO;
  const corre = LOGICA_DOS_MODOS_EJEMPLO;
  it('sin cambios: «✓ 2 reglas · corre esta versión», y no hay nada que aplicar', () => {
    const texto = 'modos: normal, sport\ncuando tecla 2 o modo sport: Aleta a 30°\ncuando velocidad > 200 km/h, hasta bajar de 190 km/h: Aleta a 70°';
    expect(estadoTexto(texto, textoABloques(texto, g, def), corre, false)).toMatchObject({ texto: '✓ 2 reglas · corre esta versión', tono: 'bien', aplicable: false });
  });
  it('con un error: lo dice y corre la versión anterior; «Aplicar» no se ofrece', () => {
    const texto = 'cuando tecla 2: Alta a 30°';
    expect(estadoTexto(texto, textoABloques(texto, g, def), corre, true)).toMatchObject({ texto: '! 1 error · corre la versión anterior (2 reglas)', tono: 'aviso', aplicable: false });
  });
  it('con «???» (hueco del modo Botones) no se ofrece aplicar', () => {
    const texto = 'cuando tecla 2: ??? a 30°';
    const e = estadoTexto(texto, textoABloques(texto, g, def), corre, true);
    expect(e).toMatchObject({ aplicable: false, conHuecos: true });
    expect(e.texto).toContain('completa los ???');
  });
  it('cambiado y sin errores: «Sin aplicar», y se puede aplicar', () => {
    const texto = 'cuando tecla 2: Aleta a 45°';
    expect(estadoTexto(texto, textoABloques(texto, g, def), corre, true)).toMatchObject({ texto: 'Sin aplicar (1 regla) · corre la versión anterior (2 reglas)', aplicable: true });
  });
  it('vacío: «Sin reglas · nada corre»', () => {
    expect(estadoTexto('', textoABloques('', g, def), null, false)).toMatchObject({ texto: 'Sin reglas · nada corre', tono: 'vacio' });
  });
});
