// BL-T5-TEXTO · `ErrorTexto.largo` y `.reemplazo` (contrato lenguaje-dsl, criterio 7 de F5): el trozo que se subraya y lo que pone «Usar «…»».
import { describe, expect, it } from 'vitest';
import { textoABloques } from '../../../src/logica/lenguaje';
import { aplicarReemplazo, etiquetaReemplazo } from '../../../src/editor/logica/texto';
import { def, TODO } from './ayuda';

const uno = (texto: string) => {
  const r = textoABloques(texto, TODO, def);
  if (r.ok) throw new Error('se esperaba un error');
  expect(r.errores).toHaveLength(1);
  return r.errores[0]!;
};
/** El texto después de aceptar la sugerencia, y que ya se traduce. */
const arreglado = (texto: string) => {
  const e = uno(texto);
  const t = aplicarReemplazo(texto, e).texto;
  expect(textoABloques(t, TODO, def).ok).toBe(true);
  return { e, t, etiqueta: etiquetaReemplazo(texto, e) };
};

describe('nombre de pieza o de modo con sugerencia', () => {
  it('una pieza mal escrita: subraya el nombre y lo cambia por el parecido', () => {
    const { e, t, etiqueta } = arreglado('cuando tecla 1: Tornamsa a 30°');
    expect(e).toMatchObject({ columna: 17, largo: 8, reemplazo: 'Tornamesa' });
    expect(t).toBe('cuando tecla 1: Tornamesa a 30°');
    expect(etiqueta).toBe('Tornamesa');
  });
  it('un nombre entre comillas: subraya con las comillas y el reemplazo las lleva si hacen falta', () => {
    const { e, t } = arreglado('cuando tecla 1: "Rueda 9" frenar a 1');
    expect(e).toMatchObject({ columna: 17, largo: 9, reemplazo: '"Rueda 1"' });
    expect(t).toBe('cuando tecla 1: "Rueda 1" frenar a 1');
  });
  it('un modo mal escrito', () => {
    const { e, t } = arreglado('modos: normal, sport\ncuando modo sprot: Tornamesa a 10°');
    expect(e).toMatchObject({ linea: 2, columna: 13, largo: 5, reemplazo: 'sport' });
    expect(t.split('\n')[1]).toBe('cuando modo sport: Tornamesa a 10°');
  });
  it('un nombre que no se parece a ninguno: sin reemplazo, y nunca se crea', () => {
    const e = uno('cuando tecla 1: Zzzzzzz a 30°');
    expect(e.reemplazo).toBeUndefined();
    expect(e.largo).toBe(7);
  });
  it('un nombre con espacios sin comillas: lo pone entre comillas', () => {
    const { e, t } = arreglado('cuando puerta izquierda llegó: Tornamesa a 90°');
    expect(e).toMatchObject({ columna: 8, largo: 16, reemplazo: '"puerta izquierda"' });
    expect(t).toBe('cuando "puerta izquierda" llegó: Tornamesa a 90°');
  });
});

describe('palabra desconocida', () => {
  it('un sensor mal escrito', () => {
    const { e, t } = arreglado('cuando velcidad > 5 km/h: Tornamesa a 1°');
    expect(e).toMatchObject({ columna: 8, largo: 8, reemplazo: 'velocidad' });
    expect(t).toBe('cuando velocidad > 5 km/h: Tornamesa a 1°');
  });
  it('una unidad mal escrita', () => {
    const { e, t } = arreglado('cuando velocidad > 200 kmh: Tornamesa a 1°');
    expect(e).toMatchObject({ columna: 24, largo: 3, reemplazo: 'km/h' });
    expect(t).toBe('cuando velocidad > 200 km/h: Tornamesa a 1°');
  });
  it('un carácter que el lenguaje no lee: se subraya ese carácter', () => {
    expect(uno('cuando tecla 1: @')).toMatchObject({ columna: 17, largo: 1 });
  });
});

describe('número sin unidad', () => {
  it('se inserta la unidad tras el número (largo 0) y el botón lee «200 km/h»', () => {
    const { e, t, etiqueta } = arreglado('cuando velocidad > 200: Tornamesa a 10°');
    expect(e).toMatchObject({ columna: 23, largo: 0, reemplazo: ' km/h' });
    expect(t).toBe('cuando velocidad > 200 km/h: Tornamesa a 10°');
    expect(etiqueta).toBe('200 km/h');
  });
  it('grados pegados al número', () => {
    const { t, etiqueta } = arreglado('cuando tecla 1: Tornamesa a 30');
    expect(t).toBe('cuando tecla 1: Tornamesa a 30°');
    expect(etiqueta).toBe('30°');
  });
  it('porcentaje y segundos', () => {
    expect(arreglado('cuando energía > 10: Motor a 1').t).toBe('cuando energía > 10 %: Motor a 1');
    expect(arreglado('cuando tecla 1, después de 2: Tornamesa a 1°').t).toBe('cuando tecla 1, después de 2 s: Tornamesa a 1°');
  });
});

it('todo error trae un largo cuando señala un trozo de la línea', () => {
  const r = textoABloques('cuando tecla 10: Tornamesa a 1°\ncuando tecla 1: Motor frenar a 1\ncuando tecla 1: Tornamesa a 120°', TODO, def);
  if (r.ok) throw new Error('se esperaban errores');
  for (const e of r.errores) expect(e.largo).toBeGreaterThan(0);
});
