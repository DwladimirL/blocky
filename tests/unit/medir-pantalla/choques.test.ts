// F22 (BL-T22-MEDIR): la revisión por trozos, con su vuelta completa, el arreglo de una medida y cuándo queda vieja.
import { describe, expect, it } from 'vitest';
import { ejemplosDelTaller } from '../../../src/arranque/ejemplos';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { choquesDe, masJusto } from '../../../src/medir/choques';
import { KITS_DE_FABRICA } from '../../../src/primeros-pasos/kits';
import { buscarArreglo, firmaDeRevision, RECORRIDO, revisarTodo, textoArreglo, textoChoque, textoJusto, tituloChoques, type Revision } from '../../../src/ui/choques';
import { def, grafo, pieza } from '../relaciones/ayudas';

function hasta<T>(g: Generator<unknown, T, void>): T {
  for (;;) {
    const x = g.next();
    if (x.done) return x.value;
  }
}
const revisar = (g: GrafoVehiculo): Revision => hasta(revisarTodo(g, def));
const dichos = (g: GrafoVehiculo) => revisar(g).choques.map((c) => textoChoque(g, def, c));

describe('lo que dice', () => {
  it('el que más se mete, primero', () => {
    const g = grafo([pieza('a', 'bloque', [0, 0.25, 0]), pieza('b', 'bloque', [0.4, 0.25, 0]), pieza('c', 'bloque', [-0.45, 0.25, 0])]);
    expect(dichos(g)).toEqual(['Bloque 1 se mete 100 mm en Bloque 2.', 'Bloque 1 se mete 50 mm en Bloque 3.']);
    expect(revisar(g).recorrido).toBe('armado');
  });
  it('un eje más grueso que su agujero sale siempre, con las dos medidas', () => {
    // El eje de 80 mm en el agujero de 60 mm de la leva, a lo largo de su eje.
    const leva = pieza('l', 'leva', [0, 1, 0]);
    const eje = [[0, 0, 0], [0, 90, 0], [90, 0, 0], [0, 0, 90]].map((rotacion) => pieza('e', 'eje-transmision', [0, 1, 0], { rotacion: rotacion as [number, number, number] }));
    const dice = eje.flatMap((e) => dichos(grafo([leva, e]))).filter((t) => t.includes('agujero'));
    expect(dice.length).toBeGreaterThan(0);
    for (const t of dice) expect(t).toMatch(/ se mete 10 mm en .+: el .+ mide 80 mm y el agujero 60 mm\.$/);
  });
  it('títulos y recorrido', () => {
    expect([0, 1, 3].map(tituloChoques)).toEqual(['Nada choca', '1 choque', '3 choques']);
    expect(RECORRIDO.armado).toContain('solo como está armado');
  });
});

describe('los de fábrica, armados y dando la vuelta: nada choca, o un choque real con su nombre', () => {
  const REALES: Record<string, string[]> = {
    // Lo que se ve al girar está dibujado así de verdad: barras que pasan por donde está otra pieza.
    'primer-reloj': ['Bancada se mete 100 mm en Engranaje de 40.', 'Segundero se mete 50 mm en Bancada al girar 120°.', 'Segundero se mete 5 mm en Engranaje de 40 al girar 210°.', 'Escape se mete 0,6 mm en Bancada al girar 15°.'],
    'primer-motor': ['Biela se mete 20 mm en Manivela.', 'Pistón se mete 6,3 mm en Biela al girar 90°.'],
    brazo: ['Motor eléctrico se mete 50 mm en Bloque 7 al girar 15°.'],
    'capas-carro': ['Eje simple se mete 79,8 mm en Rueda 1.'],
    'capas-carro-pasado': ['Eje simple se mete 79,8 mm en Rueda 1.'],
    'capas-carro-sindato': ['Eje simple se mete 79,8 mm en Rueda 1.'],
  };
  const todos: [string, () => GrafoVehiculo][] = [...Object.entries(ejemplosDelTaller(def)), ...KITS_DE_FABRICA.map((k) => [k.id, () => k.crear()] as [string, () => GrafoVehiculo])];
  it.each(todos)('%s', (id, crear) => expect(dichos(crear())).toEqual(REALES[id] ?? []));
  it('armado, lo más justo es lo que da `masJusto` de una vez', () => {
    for (const [, crear] of todos) {
      const g = crear();
      const [porTrozos, entero] = [revisar(g).justo, masJusto(g, def)];
      if (!entero) continue;
      if (porTrozos!.grados === 0) expect(porTrozos!.distanciaM).toBeCloseTo(entero.distanciaM, 9);
      else expect(porTrozos!.distanciaM).toBeLessThan(entero.distanciaM);
    }
  });
  it('dice entre qué y a cuántos grados', () => {
    const g = KITS_DE_FABRICA.find((k) => k.id === 'kit-motor')!.crear();
    const r = revisar(g);
    expect(r.recorrido).toBe('vuelta');
    expect(textoJusto(g, def, r.justo)).toMatch(/^Lo más justo: [\d,]+ mm entre .+ y .+, a \d+°\.$/);
    expect(textoJusto(g, def, null)).toBe('');
  });
});

describe('el arreglo de una sola medida', () => {
  const con = (largo: number, mas: GrafoVehiculo['piezas'] = []) => grafo([pieza('e', 'eje-chico', [0, 0.25, 0], { medidas: { largo } }), pieza('b', 'bloque', [0.325, 0.25, 0]), ...mas]);
  const arreglo = (g: GrafoVehiculo) => hasta(buscarArreglo(g, def, revisar(g).choques[0]!));
  it('el valor más parecido que quita el choque, con su número, y sin tocar lo que recibe', () => {
    const g = con(200);
    const antes = structuredClone(g);
    const a = arreglo(g)!;
    expect(textoArreglo(g, def, a)).toBe('Dejar el largo del Eje chico en 150 mm');
    expect(a.nombre).toBe('Largo 150 mm');
    expect(choquesDe(a.grafo, def)).toEqual([]);
    expect(g).toEqual(antes);
  });
  it('si ninguna medida lo quita, no se inventa', () => {
    expect(arreglo(grafo([pieza('a', 'bloque', [0, 0.25, 0]), pieza('b', 'bloque', [0.4, 0.25, 0])]))).toBeNull();
    // El centro del eje está dentro del bloque: ni el más corto sale.
    expect(arreglo(grafo([pieza('e', 'eje-chico', [0.3, 0.25, 0]), pieza('b', 'bloque', [0.325, 0.25, 0])]))).toBeNull();
  });
});

describe('cuándo queda vieja', () => {
  const g = grafo([pieza('a', 'bloque', [0, 0.25, 0]), pieza('b', 'eje-chico', [1, 0.25, 0])]);
  const firma = firmaDeRevision(g);
  const con = (mas: object) => firmaDeRevision({ ...g, piezas: [{ ...g.piezas[0]!, ...mas }, g.piezas[1]!] });
  it('mover, girar, estirar o quitar una pieza', () => {
    for (const mas of [{ posicion: [0.1, 0.25, 0] }, { rotacion: [0, 15, 0] }, { medidas: { largo: 150 } }]) expect(con(mas)).not.toBe(firma);
    expect(firmaDeRevision({ ...g, piezas: g.piezas.slice(1) })).not.toBe(firma);
  });
  it('ponerle nombre o pintarla, no; y deshacer hasta ahí la devuelve', () => {
    expect(con({ nombre: 'Base', color: '#ffffff' })).toBe(firma);
    expect(con({})).toBe(firma);
  });
});
