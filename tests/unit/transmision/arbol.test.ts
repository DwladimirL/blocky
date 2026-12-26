// El árbol de giro (F19, D-173): sale de las bridas y de los giros, y dice lo primero que corta el camino.
import { describe, expect, it } from 'vitest';
import { cargarCatalogo, CATALOGO_F13 } from '../../../src/catalogo';
import { ARBOL_TRANSMISION_EJEMPLO, CARRO_CONVERTIDOR_EJEMPLO, CARRO_TRANSMISION_EJEMPLO, CASOS_TRANSMISION_EJEMPLO, PIEZAS_TRANSMISION_EJEMPLO, UIDS_TRANSMISION as U } from '../../../src/contratos/ejemplos/transmision';
import type { Giro } from '../../../src/contratos/transmision';
import { nodosDeGiro, problemasDeArbol } from '../../../src/contratos/transmision';
import type { GrafoVehiculo, PiezaColocada, Union } from '../../../src/contratos/vehiculo';
import { arbolesDeGiro } from '../../../src/transmision';

const def = cargarCatalogo({ ...CATALOGO_F13, piezas: [...CATALOGO_F13.piezas.filter((d) => !d.piezaTransmision), ...PIEZAS_TRANSMISION_EJEMPLO] }).obtener;
const G = CARRO_TRANSMISION_EJEMPLO;
const arboles = (g: GrafoVehiculo) => arbolesDeGiro(g, def);
const pieza = (uid: string, tipo: string, z: number): PiezaColocada => ({ uid, tipo, posicion: [0, 0.55, z], rotacion: [0, 0, 0], enGrilla: false });
const giro = (uid: string, a: string, ba: string, b: string, bb: string): Giro => ({ uid, a: { pieza: a, brida: ba }, b: { pieza: b, brida: bb } });
const cambiar = (g: GrafoVehiculo, uid: string, f: (u: Union) => Union): GrafoVehiculo => ({ ...g, uniones: g.uniones.map((u) => (u.uid === uid ? f(u) : u)) });

describe('los ejemplos del contrato', () => {
  it('el carro entero, con embrague o con convertidor', () => {
    expect(arboles(G)).toEqual([ARBOL_TRANSMISION_EJEMPLO]);
    expect(arboles(CARRO_CONVERTIDOR_EJEMPLO)).toEqual([ARBOL_TRANSMISION_EJEMPLO]);
  });
  it.each(CASOS_TRANSMISION_EJEMPLO.map((c) => [c.nombre, c] as const))('%s', (_n, c) => {
    expect(arboles(c.grafo)).toEqual([c.arbol]);
    expect(problemasDeArbol(c.arbol)).toEqual([]);
  });
  it('no cambia el grafo', () => {
    const antes = JSON.stringify(G);
    arboles(G);
    expect(JSON.stringify(G)).toBe(antes);
  });
});

describe('cuándo hay árbol', () => {
  it('sin nada en la brida del motor, no: va por el camino de siempre', () => {
    expect(arboles({ ...G, uniones: G.uniones.filter((u) => u.uid !== 'u4') })).toEqual([]);
  });
  it('una unión fija que no es de bridas no lleva giro', () => {
    const suelto = cambiar(G, 'u5', ({ conector: _c, ...u }) => u);
    expect(arboles(suelto)[0]!.falta).toMatchObject({ codigo: 'falta-caja', pieza: U.acople, brida: 'z-' });
    // Ya están todas las piezas: falta unirlas, no ponerlas.
    expect(arboles(suelto)[0]!.falta!.porPoner).toBeUndefined();
  });
  it('dos motores, cada uno con el suyo', () => {
    const otro = { ...G, piezas: [...G.piezas, pieza('m2', 'motor-con-brida', 3), pieza('a2', 'acople', 2.65)], giros: [...G.giros!, giro('g9', 'm2', 'giro', 'a2', 'z+')] };
    const [uno, dos] = arboles(otro);
    expect(uno).toEqual(ARBOL_TRANSMISION_EJEMPLO);
    // La caja del primero no le sirve al segundo.
    expect(dos!.falta).toMatchObject({ codigo: 'falta-caja', pieza: 'a2', porPoner: [{ papel: 'caja', desde: 'a2' }, { papel: 'diferencial' }, { papel: 'cardan' }] });
  });
});

describe('por dónde pasa', () => {
  it('no importa cuál extremo se escribió primero, ni la pieza puesta al revés', () => {
    const alReves: GrafoVehiculo = {
      ...G,
      uniones: G.uniones.map((u) => (u.conector ? { ...u, a: u.b, b: u.a, conector: { a: u.conector.b, b: u.conector.a } } : u)),
      giros: G.giros!.map((g) => ({ ...g, a: g.b, b: g.a })),
    };
    expect(arboles(alReves)).toEqual([ARBOL_TRANSMISION_EJEMPLO]);
    const vuelta = (uid: string, lado: 'a' | 'b', id: string) => (g: GrafoVehiculo) => cambiar(g, uid, (u) => ({ ...u, [lado]: { ...u[lado], punto: id }, conector: { ...u.conector!, [lado]: { ...u.conector![lado], id } } }));
    expect(arboles(vuelta('u6', 'a', 'z+')(vuelta('u5', 'b', 'z-')(G)))).toEqual([ARBOL_TRANSMISION_EJEMPLO]);
  });
  it('la caja puede dar directo al diferencial', () => {
    const g: GrafoVehiculo = { ...G, piezas: G.piezas.filter((p) => p.uid !== U.cardan), uniones: G.uniones.filter((u) => u.uid !== 'u6'), giros: [giro('g1', U.caja, 'z-', U.diferencial, 'z+'), ...G.giros!.slice(1)] };
    expect(arboles(g)[0]).toMatchObject({ ruedas: [U.atrasIzq, U.atrasDer], falta: null });
  });
  it('sin cardán ni diferencial, primero se pone el diferencial', () => {
    const g: GrafoVehiculo = { ...G, piezas: G.piezas.filter((p) => p.uid !== U.cardan && p.uid !== U.diferencial), uniones: G.uniones.filter((u) => u.uid !== 'u6' && u.uid !== 'u7'), giros: [] };
    const f = arboles(g)[0]!.falta!;
    expect(f).toMatchObject({ codigo: 'falta-diferencial', pieza: U.caja, brida: 'z-' });
    expect(f.porPoner!.map((x) => x.papel)).toEqual(['diferencial', 'cardan']);
  });
  it('un diferencial central mueve otros dos: las cuatro ruedas', () => {
    const g: GrafoVehiculo = {
      ...G,
      piezas: [...G.piezas, pieza('d0', 'diferencial', 0), pieza('d2', 'diferencial', 1), pieza('k2', 'cardan', 0.5), pieza('k3', 'cardan', -0.5)],
      giros: [
        giro('h1', U.cardan, 'z-', 'd0', 'z+'),
        giro('h2', 'd0', 'x+', 'k2', 'z+'),
        giro('h3', 'k2', 'z-', 'd2', 'z+'),
        giro('h4', 'd0', 'x-', 'k3', 'z+'),
        giro('h5', 'k3', 'z-', U.diferencial, 'z+'),
        giro('h6', 'd2', 'x+', U.frenteIzq, 'eje'),
        giro('h7', 'd2', 'x-', U.frenteDer, 'eje'),
        ...G.giros!.slice(1),
      ],
    };
    const [a] = arboles(g);
    expect(a).toMatchObject({ ruedas: [U.frenteIzq, U.frenteDer, U.atrasIzq, U.atrasDer], falta: null });
    expect(problemasDeArbol(a!)).toEqual([]);
    expect(nodosDeGiro(a!.raiz)).toHaveLength(13);
  });
});

describe('lo que no va', () => {
  it('una pieza de antes en el camino se nombra', () => {
    const g: GrafoVehiculo = { ...G, piezas: [...G.piezas, pieza('a2', 'acople', 0)], uniones: G.uniones.filter((u) => u.uid !== 'u6'), giros: [giro('g1', U.caja, 'z-', 'a2', 'z+')] };
    expect(arboles(g)[0]!.falta).toMatchObject({ codigo: 'sigue', pieza: 'a2' });
  });
  it('al diferencial solo se entra por su entrada', () => {
    const g: GrafoVehiculo = { ...G, giros: [giro('g1', U.cardan, 'z-', U.diferencial, 'x+')] };
    expect(arboles(g)[0]!.falta).toMatchObject({ codigo: 'sigue', pieza: U.diferencial });
  });
  it('un giro roto corta y se nombra la pieza de después', () => {
    const g: GrafoVehiculo = { ...G, giros: G.giros!.map((x) => (x.uid === 'g1' ? { ...x, rota: true as const } : x)) };
    expect(arboles(g)[0]).toMatchObject({ ruedas: [], falta: { codigo: 'rota', pieza: U.diferencial } });
  });
});
