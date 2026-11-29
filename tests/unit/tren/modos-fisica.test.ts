// Los dos modos del tren motriz mixto (D-30) en la física: por cable («como hoy», sin piezas de transmisión) y el motor unido directo a su rueda.
import { beforeAll, describe, expect, it } from 'vitest';
import { carroDeFilas } from '../carro/ayudas';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { planTren } from '../../../src/fisica/tren-motriz';
import { calcularHoja } from '../../../src/stats/calculo';
import { Banco, def, iniciarRapier } from './ayudas';

beforeAll(async () => {
  await iniciarRapier();
});

/** El carro de 3 filas de F1 con un motor de cilindros y un tanque en vez del motor eléctrico y la batería. */
function carroDeCilindros(): GrafoVehiculo {
  const g = carroDeFilas(3);
  return { ...g, piezas: g.piezas.map((p) => (p.uid === 'm1' ? { ...p, tipo: 'motor-cilindros' } : p.uid === 'e1' ? { ...p, tipo: 'tanque-combustible' } : p)) };
}

/** Dos motores de cilindros, cada uno con su rueda unida directo a su costado (sin eje ni caja), más dos ruedas libres delante y detrás. */
function carroDeMotoresDirectos(): GrafoVehiculo {
  const piezas: GrafoVehiculo['piezas'] = [];
  const uniones: GrafoVehiculo['uniones'] = [];
  const colocar = (uid: string, tipo: string, posicion: [number, number, number], rotacion: [number, number, number] = [0, 0, 0]) => piezas.push({ uid, tipo, posicion, rotacion, enGrilla: false });
  let n = 0;
  const unir = (tipo: 'fija' | 'bisagra', a: string, pa: string, b: string, pb: string) => uniones.push({ uid: `u${++n}`, tipo, a: { pieza: a, punto: pa }, b: { pieza: b, punto: pb } });
  for (const [i, z] of [[0, 0.5], [1, 0], [2, -0.5]] as const) colocar(`b${i}`, 'bloque', [0, 0.25, z]);
  unir('fija', 'b0', 'z-', 'b1', 'z+');
  unir('fija', 'b1', 'z-', 'b2', 'z+');
  colocar('mi', 'motor-cilindros', [0.5, 0.25, 0]);
  colocar('md', 'motor-cilindros', [-0.5, 0.25, 0]);
  unir('fija', 'b1', 'x+', 'mi', 'x-');
  unir('fija', 'b1', 'x-', 'md', 'x+');
  colocar('ri', 'rueda', [0.875, 0.25, 0], [0, 180, 0]);
  colocar('rd', 'rueda', [-0.875, 0.25, 0]);
  unir('bisagra', 'mi', 'x+', 'ri', 'eje');
  unir('bisagra', 'md', 'x-', 'rd', 'eje');
  colocar('f1', 'rueda', [0.375, 0.25, 0.5], [0, 180, 0]);
  colocar('f2', 'rueda', [-0.375, 0.25, 0.5]);
  colocar('t1', 'rueda', [0.375, 0.25, -0.5], [0, 180, 0]);
  colocar('t2', 'rueda', [-0.375, 0.25, -0.5]);
  unir('bisagra', 'b0', 'x+', 'f1', 'eje');
  unir('bisagra', 'b0', 'x-', 'f2', 'eje');
  unir('bisagra', 'b2', 'x+', 't1', 'eje');
  unir('bisagra', 'b2', 'x-', 't2', 'eje');
  colocar('tanque', 'tanque-combustible', [0, 0.65, 0]);
  unir('fija', 'b1', 'y+', 'tanque', 'base');
  return {
    nombre: 'Motores directos',
    piezas,
    uniones,
    cables: [{ uid: 'c1', desde: 'tanque', hasta: 'mi' }, { uid: 'c2', desde: 'tanque', hasta: 'md' }],
    controles: [
      { pieza: 'mi', accion: 'acelerar', invertir: false },
      { pieza: 'md', accion: 'acelerar', invertir: false },
      ...['ri', 'rd', 'f1', 'f2', 't1', 't2'].map((pieza) => ({ pieza, accion: 'frenar' as const, invertir: false })),
    ],
  };
}

describe('por cable («como hoy»): sin piezas de transmisión', () => {
  it('un carro con motor de cilindros y tanque se mueve como uno eléctrico: todas las ruedas con orden de acelerar reciben par', () => {
    const g = carroDeCilindros();
    expect(planTren(g, def).implicito).toBe(true);
    const b = new Banco(g);
    b.correr(60, {});
    b.correr(30, { acelerar: 1 });
    for (const uid of ['r1', 'r2', 'r3', 'r4']) expect(b.ultimo.ruedas.find((r) => r.pieza === uid)!.traccionN).toBeGreaterThan(50);
    b.correr(180, { acelerar: 1 });
    expect(b.rapidez * 3.6).toBeGreaterThan(8);
    expect(b.litrosTotal).toBeLessThan(60);
    // La hoja de stats ya cuenta el motor de cilindros: velocidad máxima de la hoja con número.
    expect(calcularHoja(g, def).velocidadMax.valor).toBeGreaterThan(20);
    b.liberar();
  });

  it('sin combustible se detiene: el mismo carro con el tanque vacío no avanza', () => {
    const b = new Banco(carroDeCilindros(), undefined, undefined, { litros: { e1: 0 } });
    b.correr(60, {});
    b.correr(120, { acelerar: 1 });
    expect(b.rapidez * 3.6).toBeLessThan(1);
    expect(b.ultimo.telemetria.sinCombustible).toEqual(['m1']);
    b.liberar();
  });
});

describe('un motor unido directo a su rueda', () => {
  it('cada motor mueve solo la rueda a la que está unido; las ruedas libres no reciben par', () => {
    const g = carroDeMotoresDirectos();
    const plan = planTren(g, def);
    expect(plan.motores.map((m) => [m.uid, m.modo, m.ramas.map((r) => r.rueda)])).toEqual([
      ['mi', 'directo', ['ri']],
      ['md', 'directo', ['rd']],
    ]);
    const b = new Banco(g);
    b.correr(60, {});
    b.correr(30, { acelerar: 1 });
    const trac = (uid: string) => b.ultimo.ruedas.find((r) => r.pieza === uid)!.traccionN;
    expect(trac('ri')).toBeGreaterThan(100);
    expect(trac('rd')).toBeGreaterThan(100);
    for (const libre of ['f1', 'f2', 't1', 't2']) expect(Math.abs(trac(libre))).toBeLessThan(5);
    b.correr(240, { acelerar: 1 });
    expect(b.rapidez * 3.6).toBeGreaterThan(8);
    b.liberar();
  });
});
