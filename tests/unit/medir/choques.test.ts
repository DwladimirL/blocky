// F22 (medir): qué piezas se meten una en otra.
import { describe, expect, it } from 'vitest';
import { ejemplosDelTaller } from '../../../src/arranque/ejemplos';
import type { Vec3 } from '../../../src/contratos/comunes';
import { BLOQUE_MALLA_EJEMPLO } from '../../../src/contratos/ejemplos/malla';
import type { GrafoVehiculo, Union } from '../../../src/contratos/vehiculo';
import { bielaManivela, EJE_Y } from '../../../src/editor/ejemplos-mecanismos';
import { choquesDe, masJusto, revisarChoques, revisarVuelta } from '../../../src/medir/choques';
import { KITS_DE_FABRICA } from '../../../src/primeros-pasos/kits';
import { conVolante, motorAMano, UIDS } from '../motor-chico/ayudas';
import { def, escalado, fija, grafo, pieza } from '../relaciones/ayudas';

const encimados = (d: Vec3, rotacion: Vec3 = [0, 0, 0]) => grafo([pieza('a', 'bloque', [0, 1, 0]), pieza('b', 'bloque', d, { rotacion })]);

describe('choques', () => {
  it('dos bloques metidos 10 cm: cuánto se meten y dónde', () => {
    const [c, ...mas] = choquesDe(encimados([0.4, 1, 0]), def);
    expect(mas).toEqual([]);
    expect(c).toMatchObject({ a: 'a', b: 'b', aproximado: false });
    expect(c!.seMeteM).toBeCloseTo(0.1, 9);
    expect(c!.centro.map((x) => +x.toFixed(6))).toEqual([0.2, 1, 0]);
    expect([c!.min, c!.max].map((v) => v.map((x) => +x.toFixed(6)))).toEqual([[0.15, 0.75, -0.25], [0.25, 1.25, 0.25]]);
  });
  it('da lo mismo con todo girado', () => {
    // El mismo par, girado 90° y corrido.
    const g = grafo([pieza('a', 'bloque', [3, 0, 0], { rotacion: [0, 0, 90] }), pieza('b', 'bloque', [3, 0.4, 0], { rotacion: [0, 0, 90] })]);
    expect(choquesDe(g, def)[0]!.seMeteM).toBeCloseTo(0.1, 9);
  });
  it('pegados cara con cara, o cerca, no chocan', () => {
    expect(choquesDe(encimados([0.5, 1, 0]), def)).toEqual([]);
    expect(choquesDe(encimados([0.52, 1, 0]), def)).toEqual([]);
    expect(choquesDe(encimados([0.72, 1, 0], [0, 45, 0]), def)).toEqual([]);
  });
  it('cuenta desde 0,5 mm, también en piezas chicas', () => {
    expect(choquesDe(encimados([0.4996, 1, 0]), def)).toEqual([]);
    expect(choquesDe(encimados([0.4993, 1, 0]), def)[0]!.seMeteM).toBeCloseTo(0.0007, 6);
    const vigas = (y: number) => grafo([pieza('a', 'viga-chica', [0, 0, 0]), pieza('b', 'viga-chica', [0, y, 0])]);
    expect(choquesDe(vigas(0.0496), def)).toEqual([]);
    expect(choquesDe(vigas(0.049), def)[0]!.seMeteM).toBeCloseTo(0.001, 6);
  });
  it('un eje más grueso que su agujero: dice cuál, cuánto le sobra y las dos medidas', () => {
    const gordo: typeof def = (t) => {
      const d = def(t);
      return d && t === 'eje-chico' ? { ...d, segunMedidas: undefined, conectores: d.conectores!.map((c) => ({ ...c, radioM: 0.011 })) } : d;
    };
    const g = grafo([pieza('v', 'viga-chica', [0, 0, 0]), pieza('e', 'eje-chico', [0.025, 0, 0], { rotacion: [0, 90, 0] })]);
    const [c] = choquesDe(g, gordo);
    expect(c!.seMeteM).toBeCloseTo(0.001, 9);
    expect(c!.noCabe).toMatchObject({ entra: 'e', agujero: 'v' });
    expect([c!.noCabe!.diametroEntraM, c!.noCabe!.diametroAgujeroM].map((x) => +x.toFixed(6))).toEqual([0.022, 0.02]);
  });
  it('mira la forma y no la caja: la punta de una pieza ahusada no choca con lo que está a su lado', () => {
    const g = grafo([pieza('a', 'bloque', [0, 0, 0], { parametros: { escala: [1, 1, 1], ahusado: 0.9, densidadKgM3: 500 } }), pieza('b', 'bloque', [0.28, 0.3, 0], escalado([0.5, 0.5, 0.5]))]);
    expect(choquesDe(g, def)).toEqual([]);
    expect(choquesDe({ ...g, piezas: [pieza('a', 'bloque', [0, 0, 0]), g.piezas[1]!] }, def)).toHaveLength(1);
  });
  it('unidas con una fija siguen contando; soldadas o engranadas, no', () => {
    const g = encimados([0.4, 1, 0]);
    expect(choquesDe({ ...g, uniones: [fija('u', 'a', 'b')] }, def)).toHaveLength(1);
    expect(choquesDe({ ...g, piezas: g.piezas.map((p) => ({ ...p, soldadura: 's' })) }, def)).toEqual([]);
    const e: Union = { uid: 'u', tipo: 'engranaje', a: { pieza: 'a', punto: 'x' }, b: { pieza: 'b', punto: 'x' } };
    expect(choquesDe({ ...g, uniones: [e] }, def)).toEqual([]);
  });
  it('un eje en el agujero de su viga no choca', () => {
    expect(choquesDe(grafo([pieza('v', 'viga-chica', [0, 0, 0]), pieza('e', 'eje-chico', [0.025, 0, 0], { rotacion: [0, 90, 0] })]), def)).toEqual([]);
  });
  it('de a trozos: avanza de a una pareja, y solo mira las piezas que se le piden', () => {
    const g = grafo([0, 0.4, 0.8, 1.2].map((x, i) => pieza(`b${i}`, 'bloque', [x, 0, 0])));
    const pasos = [...revisarChoques(g, def)];
    expect(pasos.map((p) => [p.hechas, p.total, p.nuevo !== null])).toEqual([[1, 3, true], [2, 3, true], [3, 3, true]]);
    expect(choquesDe(g, def, { solo: new Set(['b0']) }).map((c) => [c.a, c.b])).toEqual([['b0', 'b1']]);
  });
});

describe('la vuelta completa y lo más justo', () => {
  const todo = (g: GrafoVehiculo, uid: string | null, paso?: number) => {
    const it = revisarVuelta(g, def, uid, paso);
    for (let n = 1; ; n++) {
      const x = it.next();
      if (x.done) return { ...x.value, posturas: n - 1 };
      expect(x.value.hechas).toBe(n);
    }
  };
  it('el hueco entre dos bloques sueltos, y entre qué puntos', () => {
    const h = masJusto(encimados([0.516, 1, 0]), def)!;
    expect(h.distanciaM).toBeCloseTo(0.016, 6);
    expect([h.desde[0], h.hasta[0]].map((x) => +x.toFixed(4))).toEqual([0.25, 0.266]);
    expect(masJusto(encimados([0.7, 1, 0]), def)).toBeNull();
    expect(masJusto(encimados([0.5, 1, 0]), def)).toBeNull();
    // Fijas una a la otra no se mueven entre sí.
    expect(masJusto({ ...encimados([0.516, 1, 0]), uniones: [fija('u', 'a', 'b')] }, def)).toBeNull();
  });
  it('una manivela que solo toca un bloque a media vuelta: dice en qué ángulo', () => {
    const g = bielaManivela(def);
    expect(choquesDe(g, def)).toEqual([]);
    // Derecha llega hasta z = 0,25; inclinada, hasta 0,41: el bloque, desde 0,375, solo estorba de ese lado.
    const conEstorbo = { ...g, piezas: [...g.piezas, pieza('x', 'bloque', [1.25, EJE_Y + 0.15, 0.5], escalado([0.5, 0.5, 0.5]))] };
    const r = todo(conEstorbo, 'c1');
    expect(r.posturas).toBe(24);
    expect(r.girado).toBeCloseTo(360, 3);
    const c = r.choques.find((x) => [x.a, x.b].includes('x'))!;
    expect([c.a, c.b].sort()).toEqual(['d1', 'x']);
    expect(Math.sin((c.grados * Math.PI) / 180)).toBeGreaterThan(0.7);
  });
  it('el motor chico da la vuelta sin choques y con su hueco más angosto', () => {
    const r = todo(conVolante(motorAMano()), UIDS.ciguenal);
    expect(r.choques).toEqual([]);
    expect(r.girado).toBeCloseTo(360, 3);
  });
  it('sin nada que gire mira una sola postura', () => {
    expect(todo(encimados([0.4, 1, 0]), null)).toMatchObject({ posturas: 1, girado: 0, choques: [{ a: 'a', b: 'b', grados: 0 }] });
  });
});

describe('sin falsos avisos en los vehículos del juego', () => {
  const ej = ejemplosDelTaller(def);
  const bien = ['primera-biela', 'motor-banco', 'chasis-esculpido', 'locomotora', 'tren', 'carro', 'chasis-escalera', 'cohete', 'brazo'];
  it.each(bien)('%s', (id) => expect(choquesDe(ej[id]!(), def)).toEqual([]));
  it.each(KITS_DE_FABRICA.map((k) => [k.id, k] as const))('kit %s', (_, k) => expect(choquesDe(k.crear(), def)).toEqual([]));
  it('el motor chico, en toda la vuelta', () => {
    for (let angulo = 0; angulo < 360; angulo += 30) expect(choquesDe(conVolante(motorAMano({ angulo })), def)).toEqual([]);
  });
  it('dos ejemplos sí traen piezas metidas una en otra', () => {
    const tipos = (id: string) => {
      const g = ej[id]!();
      return choquesDe(g, def).map((c) => [c.a, c.b].map((u) => g.piezas.find((p) => p.uid === u)!.tipo).sort());
    };
    expect(tipos('primer-reloj')).toEqual([['bloque', 'engranaje-40']]);
    expect(tipos('primer-motor')).toEqual([['bloque', 'bloque']]);
  });
});

describe('mallas cargadas', () => {
  it('dos esferas moldeadas de 1 472 triángulos: cuánto se meten', () => {
    const [n, m, r] = [32, 24, 250];
    const vertices = [{ id: 0, p: [0, r, 0] as Vec3 }, { id: 1, p: [0, -r, 0] as Vec3 }];
    const id = (i: number, k: number) => 2 + (i - 1) * n + (k % n);
    for (let i = 1; i < m; i++) for (let k = 0; k < n; k++) {
      const [t, f] = [(Math.PI * i) / m, (2 * Math.PI * k) / n];
      vertices.push({ id: id(i, k), p: [r * Math.sin(t) * Math.cos(f), r * Math.cos(t), r * Math.sin(t) * Math.sin(f)].map(Math.round) as Vec3 });
    }
    const v: number[][] = [];
    for (let k = 0; k < n; k++) {
      v.push([0, id(1, k + 1), id(1, k)], [1, id(m - 1, k), id(m - 1, k + 1)]);
      for (let i = 1; i < m - 1; i++) v.push([id(i, k), id(i, k + 1), id(i + 1, k)], [id(i, k + 1), id(i + 1, k + 1), id(i + 1, k)]);
    }
    const malla = { ...BLOQUE_MALLA_EJEMPLO, vertices, caras: v.map((x, i) => ({ ...BLOQUE_MALLA_EJEMPLO.caras[0]!, id: i + 1, v: x })) } as typeof BLOQUE_MALLA_EJEMPLO;
    const g = grafo([pieza('a', 'bloque', [0, 0, 0], { malla }), pieza('b', 'bloque', [0.3, 0.1, 0], { malla, rotacion: [10, 20, 30] })]);
    const [c] = choquesDe(g, def);
    expect(c!.aproximado).toBe(false);
    // Dos esferas de radio r a distancia d se meten 2r − d; las de facetas, algo menos.
    const debe = 0.5 - Math.hypot(0.3, 0.1);
    expect(c!.seMeteM / debe).toBeGreaterThan(0.95);
    expect(c!.seMeteM / debe).toBeLessThan(1.02);
  });
});
