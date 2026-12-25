// BL-VR-33 (F18, D-165): lo suelto no cuenta para el vehículo, ni en la hoja ni en la prueba; sigue siendo su propio cuerpo.
import { beforeAll, describe, expect, it } from 'vitest';
import { cargarCatalogo } from '../../../src/catalogo';
import { accionesVacias } from '../../../src/contratos/entrada';
import { CARRO_EJEMPLO } from '../../../src/contratos/ejemplos';
import type { GrafoVehiculo, PiezaColocada, Union } from '../../../src/contratos/vehiculo';
import { iniciarRapier } from '../../../src/fisica/simulacion';
import { SesionPrueba } from '../../../src/manejo/prueba';
import { SUELO_CON_RAMPA } from '../../../src/mundo/escenarios';
import { cifrasEnElAgua } from '../../../src/stats/agua';
import { calcularHoja } from '../../../src/stats/calculo';
import { calcularAire } from '../../../src/vistas/aire';
import { escenaMuda } from '../repeticion/ayudas';
import { masaKg } from '../../../src/vehiculo/geometria';
import { partesUnidas, piezasSinUnir, vehiculoUnido } from '../../../src/vehiculo/unido';

const catalogo = cargarCatalogo();
const def = (t: string) => catalogo.obtener(t);

const bloque = (uid: string, x: number): PiezaColocada => ({ uid, tipo: 'bloque', posicion: [x, 0.25, 0], rotacion: [0, 0, 0], enGrilla: true });
const con = (g: GrafoVehiculo, ...piezas: PiezaColocada[]): GrafoVehiculo => ({ ...g, piezas: [...g.piezas, ...piezas] });

function aFondo(g: GrafoVehiculo, segundos = 5) {
  const s = new SesionPrueba(g, def, SUELO_CON_RAMPA, escenaMuda, () => {}, { f12: true, f13: true });
  const a = accionesVacias({ modo: 'manejo', vehiculo: 'tierra' });
  a.ejes.acelerar = 1;
  s.fijarAcciones(a);
  for (let i = 0; i < segundos * 60; i++) s.avanzar(1 / 60);
  const kmh = s.telemetria.velocidadKmh;
  s.salir();
  return kmh;
}

beforeAll(async () => {
  await iniciarRapier();
});

describe('qué está suelto', () => {
  it('todo unido: el mismo grafo, sin copiar', () => {
    expect(piezasSinUnir(CARRO_EJEMPLO, def).size).toBe(0);
    expect(vehiculoUnido(CARRO_EJEMPLO, def)).toBe(CARRO_EJEMPLO);
  });

  it('un bloque sin unión sale suelto, aunque sea el primero de la lista, y se van sus cables y controles', () => {
    const g: GrafoVehiculo = { ...CARRO_EJEMPLO, piezas: [bloque('suelto', 3), ...CARRO_EJEMPLO.piezas], cables: [...CARRO_EJEMPLO.cables, { uid: 'cx', desde: CARRO_EJEMPLO.piezas[0]!.uid, hasta: 'suelto' }], controles: [...CARRO_EJEMPLO.controles, { pieza: 'suelto', accion: 'frenar', invertir: false }] };
    expect([...piezasSinUnir(g, def)]).toEqual(['suelto']);
    const u = vehiculoUnido(g, def);
    expect(u.piezas).toEqual(CARRO_EJEMPLO.piezas);
    expect(u.cables).toEqual(CARRO_EJEMPLO.cables);
    expect(u.controles).toEqual(CARRO_EJEMPLO.controles);
  });

  it('cualquier unión une, también un acople; una rota no; la soldadura sí', () => {
    const piezas = [bloque('a', 0), bloque('b', 1), bloque('c', 2), { ...bloque('d', 3), soldadura: 's' }, { ...bloque('e', 4), soldadura: 's' }];
    const union = (uid: string, a: string, b: string, extra: Partial<Union> = {}): Union => ({ uid, tipo: 'fija', a: { pieza: a, punto: 'x+' }, b: { pieza: b, punto: 'x-' }, ...extra }) as Union;
    const p = partesUnidas({ piezas, uniones: [union('1', 'a', 'b', { tipo: 'engranaje' }), union('2', 'b', 'c', { rota: true })] });
    expect(p.get('a')).toBe(p.get('b'));
    expect(p.get('c')).not.toBe(p.get('b'));
    expect(p.get('d')).toBe(p.get('e'));
  });

  it('un bloque suelto más pesado que cualquier pieza del carro no pasa por el vehículo', () => {
    const kg = (p: PiezaColocada) => masaKg(def(p.tipo)!, p);
    const grande: PiezaColocada = { ...bloque('grande', 4), material: 'madera' };
    expect(kg(grande)).toBeGreaterThan(Math.max(...CARRO_EJEMPLO.piezas.map(kg)));
    const g = con(CARRO_EJEMPLO, grande);
    expect(piezasSinUnir(g, def)).toEqual(new Set(['grande']));
  });

  it('en un convoy, cada creación tiene su núcleo', () => {
    const g = con(CARRO_EJEMPLO, bloque('otro', 3));
    expect(piezasSinUnir(g, def, new Map([['otro', 'vagon']])).size).toBe(0);
  });
});

describe('las cuentas', () => {
  it('la hoja da las mismas cifras con un bloque suelto cerca o lejos, y la masa dice qué no cuenta', () => {
    const base = calcularHoja(CARRO_EJEMPLO, def);
    for (const x of [3, 20]) {
      const h = calcularHoja(con(CARRO_EJEMPLO, bloque('suelto', x)), def);
      for (const k of Object.keys(base) as (keyof typeof base)[]) expect(h[k].valor, k).toBe(base[k].valor);
      expect(h.masa.queLaMueve).toMatch(/No cuenta 1 pieza suelta \(\d+ kg\): únela para que cuente\.$/);
    }
    expect(base.masa.queLaMueve).not.toMatch(/suelta/);
  });

  it('una batería o un motor sueltos no dan ni reciben energía en la hoja', () => {
    const bateria = CARRO_EJEMPLO.piezas.find((p) => (def(p.tipo)?.energia.capacidadWh ?? 0) > 0)!;
    const motor = CARRO_EJEMPLO.piezas.find((p) => def(p.tipo)?.categoria === 'motor')!;
    const g = con(CARRO_EJEMPLO, { ...bateria, uid: 'bat2', posicion: [5, 0.25, 0] }, { ...motor, uid: 'mot2', posicion: [7, 0.25, 0] });
    g.cables = [...g.cables, { uid: 'cx', desde: 'bat2', hasta: 'mot2' }];
    const base = calcularHoja(CARRO_EJEMPLO, def);
    const h = calcularHoja(g, def);
    for (const k of ['potencia', 'autonomia', 'balanceEnergia', 'velocidadMax'] as const) expect(h[k].valor, k).toBe(base[k].valor);
  });

  it('el aire y el agua del taller tampoco lo cuentan', () => {
    const g = con(CARRO_EJEMPLO, bloque('suelto', 20));
    expect(calcularAire(g, def, null as never, 60, 12).arrastreN).toBeCloseTo(calcularAire(CARRO_EJEMPLO, def, null as never, 60, 12).arrastreN, 9);
    expect(cifrasEnElAgua(g, def)).toEqual(cifrasEnElAgua(CARRO_EJEMPLO, def));
  });
});

describe('la prueba', () => {
  it('un bloque suelto a 3 m o a 20 m no cambia la velocidad del carro (antes, 38,9 y 28,5 km/h en vez de 42,1)', () => {
    const solo = aFondo(CARRO_EJEMPLO);
    expect(solo).toBeGreaterThan(35);
    for (const x of [3, 20]) expect(Math.abs(aFondo(con(CARRO_EJEMPLO, bloque('suelto', x))) - solo), `a ${x} m`).toBeLessThan(0.5);
  }, 60_000);

  it('otro carro suelto al lado, cableado y con sus controles, no se mueve solo ni frena al primero', () => {
    const lejos = (g: GrafoVehiculo): GrafoVehiculo => {
      const n = (u: string) => `z-${u}`;
      return {
        ...g,
        piezas: g.piezas.slice(0, -1).map((p) => ({ ...p, uid: n(p.uid), posicion: [p.posicion[0] + 8, p.posicion[1], p.posicion[2]] }) as PiezaColocada),
        uniones: g.uniones.map((u) => ({ ...u, uid: n(u.uid), a: { ...u.a, pieza: n(u.a.pieza) }, b: { ...u.b, pieza: n(u.b.pieza) } })),
        cables: g.cables.map((c) => ({ uid: n(c.uid), desde: n(c.desde), hasta: n(c.hasta) })),
        controles: g.controles.map((c) => ({ ...c, pieza: n(c.pieza) })),
      };
    };
    const z = lejos(CARRO_EJEMPLO);
    const quedan = new Set(z.piezas.map((p) => p.uid));
    const g: GrafoVehiculo = {
      ...CARRO_EJEMPLO,
      piezas: [...CARRO_EJEMPLO.piezas, ...z.piezas],
      uniones: [...CARRO_EJEMPLO.uniones, ...z.uniones.filter((u) => quedan.has(u.a.pieza) && quedan.has(u.b.pieza))],
      cables: [...CARRO_EJEMPLO.cables, ...z.cables.filter((c) => quedan.has(c.desde) && quedan.has(c.hasta))],
      controles: [...CARRO_EJEMPLO.controles, ...z.controles.filter((c) => quedan.has(c.pieza))],
    };
    expect([...piezasSinUnir(g, def)].every((u) => u.startsWith('z-'))).toBe(true);
    expect(Math.abs(aFondo(g) - aFondo(CARRO_EJEMPLO))).toBeLessThan(0.5);
  }, 60_000);
});
