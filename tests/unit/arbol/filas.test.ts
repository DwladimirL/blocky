// Nodo `arbol-piezas` (F20, D-188, `ArbolPiezas.md`): del vehículo a las filas del árbol, con los vehículos de fábrica y con uno de 300 piezas.
import { describe, expect, it } from 'vitest';
import { ejemplosDelTaller } from '../../../src/arranque/ejemplos';
import { CATALOGO_F13 } from '../../../src/catalogo';
import type { ConjuntoPiezas, GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { alTocarFila, arbolDe, caminoHasta, CLAVE_RAIZ, dondeEsta, enPlural, filasDe, marcaDe, type NodoArbol, nodoDe, paraBuscar } from '../../../src/editor/arbol';

const POR_ID = new Map(CATALOGO_F13.piezas.map((p) => [p.id, p]));
const def = (id: string) => POR_ID.get(id);
const EJEMPLOS = ejemplosDelTaller(def);
const carro = () => EJEMPLOS.carro!();
const hojas = (n: NodoArbol): NodoArbol[] => (n.hijos.length ? n.hijos.flatMap(hojas) : [n]);
const todas = (n: NodoArbol): NodoArbol[] => [n, ...n.hijos.flatMap(todas)];
const conjunto = (id: string, nombre: string): ConjuntoPiezas => ({ id, nombre, posicion: [0, 0, 0], rotacion: [0, 0, 0] });
const nombres = (g: GrafoVehiculo, abiertas: string[], texto = '') => filasDe(arbolDe(g, def), new Set(abiertas), texto).map((f) => f.nodo.nombre);

/** Doce hileras de 25 bloques, repartidas en diez conjuntos, con medidas distintas cada tres. */
function de300(): GrafoVehiculo {
  const g = carro();
  const base = g.piezas.find((p) => p.tipo === 'bloque')!;
  g.conjuntos = Array.from({ length: 10 }, (_, i) => conjunto(`c${i}`, `Parte ${i}`));
  g.piezas = Array.from({ length: 300 }, (_, i) => ({ ...base, uid: `x${i}`, posicion: [(i % 25) / 2, 0.5, Math.floor(i / 25) / 2], conjunto: `c${i % 10}`, ...(i % 3 ? {} : { parametros: { escala: [1, 1 + (i % 7) / 10, 1] as [number, number, number], ahusado: 0, densidadKgM3: 400 } }) }));
  g.uniones = [];
  return g;
}

describe('el árbol de los vehículos de fábrica', () => {
  it.each(Object.keys(EJEMPLOS))('%s: cada pieza sale una sola vez y ninguna falta', (id) => {
    const g = EJEMPLOS[id]!();
    const [raiz, relaciones] = arbolDe(g, def);
    expect(hojas(raiz!).flatMap((n) => n.uids).sort()).toEqual(g.piezas.map((p) => p.uid).sort());
    expect(relaciones!.clase).toBe('relaciones');
    // Las claves recuerdan qué está abierto: no se repiten. Y todo tiene nombre.
    const claves = todas(raiz!).map((n) => n.clave);
    expect(new Set(claves).size).toBe(claves.length);
    expect(todas(raiz!).every((n) => n.nombre.trim() && n.cuantas === n.uids.length)).toBe(true);
  });

  it('R1: la raíz abierta y «Relaciones» al final; las iguales juntas y la única sin número', () => {
    expect(nombres(carro(), [CLAVE_RAIZ])).toEqual(['Carro de ejemplo', 'Bloques', 'Ruedas', 'Motor eléctrico', 'Batería', 'Relaciones']);
    expect(filasDe(arbolDe(carro(), def), new Set([CLAVE_RAIZ])).map((f) => [f.nivel, f.nodo.cuantas])).toEqual([[0, 12], [1, 6], [1, 4], [1, 1], [1, 1], [0, 0]]);
  });

  it('R8: sin piezas no hay filas', () => {
    expect(arbolDe({ ...carro(), piezas: [] }, def)).toEqual([]);
  });
});

describe('piezas iguales', () => {
  const ruedas = (g: GrafoVehiculo) => arbolDe(g, def)[0]!.hijos.filter((n) => n.tipo === 'rueda').map((n) => [n.clase, n.cuantas]);
  it('dónde están, su nombre, su daño y su conjunto no las separan; su medida y su material sí', () => {
    const g = carro();
    const r = g.piezas.filter((p) => p.tipo === 'rueda');
    r[0]!.nombre = 'La de adelante';
    r[1]!.rotacion = [0, 90, 0];
    expect(ruedas(g)).toEqual([['iguales', 4]]);
    r[2]!.material = 'acero';
    r[3]!.parametros = { escala: [1, 2, 1], ahusado: 0, densidadKgM3: 400 };
    expect(ruedas(g)).toEqual([['iguales', 2], ['pieza', 1], ['pieza', 1]]);
  });

  it('un conjunto tiene su fila, y sus iguales se cuentan aparte de las de fuera', () => {
    const g = carro();
    g.conjuntos = [conjunto('k', 'Eje de atrás'), conjunto('vacio', 'Nada')];
    for (const p of g.piezas.filter((x) => x.tipo === 'rueda').slice(0, 2)) p.conjunto = 'k';
    const [raiz] = arbolDe(g, def);
    expect(raiz!.hijos.map((n) => n.nombre)).toEqual(['Eje de atrás', 'Bloques', 'Ruedas', 'Motor eléctrico', 'Batería']);
    expect(raiz!.hijos[0]!.hijos.map((n) => [n.nombre, n.cuantas])).toEqual([['Ruedas', 2]]);
  });

  it('el plural de los nombres del catálogo', () => {
    expect(['Pistón', 'Rueda de tren', 'Motor eléctrico', 'Viga con agujeros', 'Eje', 'Luz', 'Árbol de levas'].map(enPlural)).toEqual(['Pistones', 'Ruedas de tren', 'Motores eléctricos', 'Vigas con agujeros', 'Ejes', 'Luces', 'Árboles de levas']);
  });
});

describe('buscar', () => {
  it('R6: sin acentos ni mayúsculas, con el camino abierto aunque estuviera cerrado', () => {
    const g = carro();
    g.piezas.find((p) => p.tipo === 'bateria')!.conjunto = 'k';
    g.conjuntos = [conjunto('k', 'Energía')];
    expect(nombres(g, [], 'BATERIA')).toEqual(['Carro de ejemplo', 'Energía', 'Batería']);
    expect(nombres(g, [], 'electrico')).toEqual(['Carro de ejemplo', 'Motor eléctrico']);
    expect(paraBuscar('  Cigüeñal   LARGO ')).toBe('ciguenal largo');
  });
  it('encuentra por su nombre una de las iguales', () => {
    const g = carro();
    g.piezas.find((p) => p.tipo === 'rueda')!.nombre = 'Izquierda';
    expect(nombres(g, [], 'izq')).toEqual(['Carro de ejemplo', 'Ruedas', 'Izquierda']);
  });
  it('R7: nada cuadra, ninguna fila; el nombre del vehículo no cuenta', () => {
    expect(nombres(carro(), [], 'ventana')).toEqual([]);
    expect(nombres(carro(), [], 'ejemplo')).toEqual([]);
  });
});

describe('lo elegido', () => {
  const [raiz] = arbolDe(carro(), def);
  const ruedas = raiz!.hijos[1]!;
  const una = ruedas.hijos[2]!;
  it('R2: la fila entera, y una marca en lo que la contiene', () => {
    const son = new Set(ruedas.uids);
    expect([marcaDe(ruedas, son), marcaDe(una, son), marcaDe(raiz!, son), marcaDe(raiz!.hijos[0]!, son)]).toEqual(['todo', 'todo', 'parte', null]);
  });
  it('de lo elegido a su fila y a lo que hay que abrir para verla', () => {
    expect(nodoDe([raiz!], una.uids)?.clave).toBe(una.clave);
    expect(caminoHasta(una)).toEqual([ruedas.clave, CLAVE_RAIZ]);
    expect(nodoDe([raiz!], ruedas.uids)?.clave).toBe(ruedas.clave);
    expect(nodoDe([raiz!], raiz!.uids)?.clase).toBe('raiz');
    expect([dondeEsta([raiz!], una.uids), dondeEsta([raiz!], ruedas.uids), dondeEsta([raiz!], raiz!.uids)]).toEqual(['Ruedas', 'Carro de ejemplo', null]);
  });
  it('tocar elige, tocar otra vez suelta, y sumando se suma y se quita', () => {
    expect(alTocarFila(ruedas, ['otra'], false)).toEqual([...ruedas.uids]);
    expect(alTocarFila(ruedas, ruedas.uids, false)).toEqual([]);
    expect(alTocarFila(una, ['otra'], true)).toEqual(['otra', ...una.uids]);
    expect(alTocarFila(una, ruedas.uids, true)).toEqual(ruedas.uids.filter((u) => u !== una.uids[0]));
  });
});

describe('ritmo', () => {
  it('300 piezas en diez conjuntos: el árbol y sus filas, con todo abierto, en 16 ms o menos (la mediana de 15)', () => {
    const g = de300();
    const abiertas = new Set(todas(arbolDe(g, def)[0]!).map((n) => n.clave));
    const veces = Array.from({ length: 15 }, () => {
      const t = performance.now();
      const filas = filasDe(arbolDe(g, def), abiertas);
      expect(filas.length).toBeGreaterThan(300);
      return performance.now() - t;
    }).sort((a, b) => a - b);
    expect(veces[7]!).toBeLessThanOrEqual(16);
  });
});
