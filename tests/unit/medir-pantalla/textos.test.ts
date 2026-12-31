// F22 (BL-T22-MEDIR): lo que dice la barra de Medir para cada par de cosas, con su unidad.
import { describe, expect, it } from 'vitest';
import { medir } from '../../../src/medir/medir';
import { masaDeGrupo } from '../../../src/medir/masa';
import { datosDePieza } from '../../../src/ui/inspector/pieza';
import { centroDeMasaDe, dichoDeDos, dichoDeUna, nombreDeReferencia, textoCifra } from '../../../src/ui/medir';
import { def, fija, grafo, pieza, ref } from '../relaciones/ayudas';

const g = grafo([pieza('a', 'bloque', [0, 0.25, 0]), pieza('b', 'bloque', [-1, 0.55, 0]), pieza('e1', 'eje-chico', [0, 1, 0]), pieza('e2', 'eje-chico', [0, 1, -0.15]), pieza('v', 'viga-chica', [2, 1, 0])]);
const de = (x: ReturnType<typeof ref>, y: ReturnType<typeof ref>) => dichoDeDos(medir(x, y));

describe('una sola cosa', () => {
  it('un eje da su diámetro y su largo', () => expect(dichoDeUna(ref(g, 'e1', 'eje'))).toMatchObject({ grande: 'Ø 20 mm', detalle: 'Largo 100 mm. Toca otra cosa para medir entre las dos.' }));
  it('un agujero, su diámetro', () => expect(dichoDeUna(ref(g, 'v', 'eje')).grande).toBe('Ø 20 mm'));
  it('una cara, su área', () => expect(dichoDeUna(ref(g, 'a', 'cara', [0, 1, 0]))).toMatchObject({ grande: '2.500 cm²', detalle: 'Área. Toca otra cosa para medir entre las dos.' }));
  it('un borde, su largo', () => expect(dichoDeUna(ref(g, 'a', 'arista', [1, 0, 0]))).toMatchObject({ grande: '500 mm', detalle: 'Largo. Toca otra cosa para medir entre las dos.' }));
  it('una esquina no inventa nada', () => expect(dichoDeUna(ref(g, 'a', 'punto'))).toMatchObject({ grande: '', detalle: 'Una esquina no mide nada sola. Toca otra cosa.' }));
});

describe('entre dos cosas', () => {
  const [arribaA, arribaB, e1, e2] = [ref(g, 'a', 'cara', [0, 1, 0]), ref(g, 'b', 'cara', [0, 1, 0]), ref(g, 'e1', 'eje'), ref(g, 'e2', 'eje')];
  it('dos caras paralelas', () => expect(de(arribaA, arribaB)).toMatchObject({ grande: '300 mm · 0°', detalle: 'De cara a cara. Ancho 0, alto 300, fondo 0 mm.' }));
  it('dos ejes paralelos', () => expect(de(e1, e2)).toMatchObject({ grande: '150 mm · 0°', detalle: 'De eje a eje. Ancho 0, alto 0, fondo 150 mm.' }));
  it('un eje y una cara', () => expect(de(e1, arribaA)).toMatchObject({ grande: '500 mm · 0°', detalle: 'Del eje a la cara. Ancho 0, alto 500, fondo 0 mm.' }));
  it('dos caras a escuadra: en línea recta y con su ángulo', () => expect(de(arribaA, ref(g, 'a', 'cara', [0, 0, 1]))).toMatchObject({ grande: '353,6 mm · 90°', detalle: 'En línea recta, entre los dos toques. Ancho 0, alto 250, fondo 250 mm.' }));
  it('con una esquina no hay ángulo, y dice por qué', () => {
    const d = de(ref(g, 'a', 'punto', undefined, [0.25, 0.5, 0.25]), arribaB);
    expect(d.grande).toMatch(/^[\d.,]+ mm$/);
    expect(d.detalle).toContain('Sin ángulo: un punto no mira a ningún lado.');
  });
});

it('los nombres dicen de qué pieza es', () => {
  expect([ref(g, 'a', 'cara', [0, 1, 0]), ref(g, 'a', 'cara', [1, 0, 0]), ref(g, 'e1', 'eje'), ref(g, 'a', 'arista', [1, 0, 0]), ref(g, 'a', 'punto')].map((r) => nombreDeReferencia(g, def, r))).toEqual(['Cara de arriba del Bloque 1', 'Cara izquierda del Bloque 1', 'Eje chico 1', 'Borde del Bloque 1', 'Esquina del Bloque 1']);
  expect(nombreDeReferencia(g, def, ref(g, 'v', 'eje'))).toMatch(/^Agujero \d de la Viga chica$/);
});

it('un número redondo se lee sin decimales y lo que falta sale «—»', () => {
  const c = { nombre: 'x', unidad: 'mm', estimada: true, queLaMueve: '', decimales: 1 };
  expect([20, 20.04, 20.05, -0.01, null].map((valor) => textoCifra({ ...c, valor }))).toEqual(['20 mm', '20 mm', '20,1 mm', '0 mm', '— mm']);
});

describe('el centro de masa de lo elegido', () => {
  const carro = { ...g, uniones: [fija('u', 'a', 'b')] };
  it('visto desde el del vehículo', () => {
    expect(centroDeMasaDe(carro, def, ['a'], 'del carro').texto).toBe('50 cm a la izquierda · 15 cm abajo');
    expect(centroDeMasaDe(carro, def, ['a', 'b'], 'del carro').texto).toBe('Justo en el del carro');
  });
  it('la masa que ya da la sección «Pieza» es la misma cuenta', () => {
    for (const uids of [['a'], ['a', 'e1'], ['v', 'e1', 'e2']]) expect(datosDePieza(g, def, uids, 'del carro').masa.valor).toBeCloseTo(masaDeGrupo(g, def, uids).masaKg, 9);
  });
});
