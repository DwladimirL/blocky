// F22 (relaciones): acomodar una pieza por sus caras, ejes, bordes y esquinas.
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../../../src/contratos/comunes';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { relacionesPosibles } from '../../../src/relaciones/ecuaciones';
import { referenciasDe, type ReferenciaPuesta } from '../../../src/relaciones/referencia';
import { crearRelacion, estadoDeRelaciones, piezasEnPoses, resolverRelaciones } from '../../../src/relaciones/resolver';
import type { ClaseReferencia, RelacionPosicion, TipoRelacion } from '../../../src/relaciones/tipos';
import { def, escalado, fija, grafo, movida, pieza, ref, resolver } from './ayudas';

const hacer = (g: GrafoVehiculo, id: string, tipo: TipoRelacion, a: ReferenciaPuesta, b: ReferenciaPuesta, medida = {}): RelacionPosicion => {
  const r = crearRelacion(g, def, id, tipo, a.ref, b.ref, medida);
  if (!r.ok) throw new Error(r.motivo);
  return r.relacion;
};
/** `m` girada y lejos de `f`, que está quieta. */
const dos = (tipoM: string, tipoF: string, rotacion: Vec3 = [20, 35, -50]) => grafo([pieza('f', tipoF, [0, 0, 0]), pieza('m', tipoM, [1.3, 0.7, -0.9], { rotacion })]);
const angulo = (a: Vector3, b: Vector3) => (Math.acos(Math.min(1, Math.max(-1, a.dot(b)))) * 180) / Math.PI;
/** Con el plano ya cambiado, la relación se cumple: la prueba no usa las cuentas del resolver por dentro. */
const cumple = (g: GrafoVehiculo, rs: RelacionPosicion[]) => {
  const r = resolver(g, rs);
  const despues = { ...g, piezas: piezasEnPoses(g, r.poses) };
  const guardadas = rs.map((x) => (r.volteadas.includes(x.id) ? { ...x, sentido: x.sentido === 1 ? (-1 as const) : (1 as const) } : x));
  for (const e of estadoDeRelaciones(despues, def, guardadas).values()) expect(e).toBe('cumple');
};

describe('una relación', () => {
  it('coincidente entre dos caras: enfrentadas en el mismo plano, y quedan 3 movimientos (1 giro, 2 avances)', () => {
    const g = dos('bloque', 'bloque');
    const [a, b] = [ref(g, 'm', 'cara'), ref(g, 'f', 'cara', [0, 1, 0])];
    const rs = [hacer(g, 'r', 'coincidente', a, b)];
    const r = resolver(g, rs);
    const n = movida(g, a, r.poses);
    expect(n.direccion!.y).toBeCloseTo(-1, 6);
    expect(n.punto.y).toBeCloseTo(0.25, 6);
    expect(r.libertad).toEqual({ total: 3, giros: 1, avances: 2 });
    expect(r.poses.has('f')).toBe(false);
    cumple(g, rs);
  });

  it('«Voltear» (sentido 1) deja las dos caras mirando al mismo lado', () => {
    const g = dos('bloque', 'bloque');
    const [a, b] = [ref(g, 'm', 'cara'), ref(g, 'f', 'cara', [0, 1, 0])];
    const n = movida(g, a, resolver(g, [{ ...hacer(g, 'r', 'coincidente', a, b), sentido: 1 }]).poses);
    expect(n.direccion!.y).toBeCloseTo(1, 6);
    expect(n.punto.y).toBeCloseTo(0.25, 6);
  });

  it('concéntrica: el agujero del engranaje queda en la línea del agujero de la viga, y puede girar y correr', () => {
    const g = dos('engranaje-chico', 'viga-chica');
    const [a, b] = [ref(g, 'm', 'eje'), ref(g, 'f', 'eje', undefined, [0.075, 0, 0])];
    const rs = [hacer(g, 'r', 'concentrica', a, b)];
    const r = resolver(g, rs);
    const n = movida(g, a, r.poses);
    expect(n.punto.x).toBeCloseTo(0.075, 6);
    expect(n.punto.y).toBeCloseTo(0, 6);
    expect(Math.abs(n.direccion!.z)).toBeCloseTo(1, 6);
    expect(r.libertad).toEqual({ total: 2, giros: 1, avances: 1 });
    cumple(g, rs);
  });

  it('a distancia entre dos caras: enfrentadas y a 120 mm, hacia afuera de la que se queda', () => {
    const g = dos('bloque', 'bloque');
    const [a, b] = [ref(g, 'm', 'cara'), ref(g, 'f', 'cara', [0, 0, 1])];
    const n = movida(g, a, resolver(g, [hacer(g, 'r', 'distancia', a, b, { distanciaM: 0.12 })]).poses);
    expect(n.punto.z).toBeCloseTo(0.37, 6);
    expect(n.direccion!.z).toBeCloseTo(-1, 6);
  });

  it('a distancia entre dos ejes: paralelos y a 60 mm uno del otro', () => {
    const g = dos('engranaje-chico', 'engranaje-chico');
    const [a, b] = [ref(g, 'm', 'eje'), ref(g, 'f', 'eje')];
    const n = movida(g, a, resolver(g, [hacer(g, 'r', 'distancia', a, b, { distanciaM: 0.06 })]).poses);
    expect(Math.hypot(n.punto.x, n.punto.y)).toBeCloseTo(0.06, 6);
    expect(Math.abs(n.direccion!.z)).toBeCloseTo(1, 6);
  });

  it.each([0, 30, 90, 180])('ángulo de %s° entre dos caras', (grados) => {
    const g = dos('bloque', 'bloque');
    const [a, b] = [ref(g, 'm', 'cara'), ref(g, 'f', 'cara', [0, 1, 0])];
    const rel = hacer(g, 'r', 'angulo', a, b, { anguloGrados: grados });
    const n = movida(g, a, resolver(g, [rel]).poses);
    // 0° es paralelas con su sentido: enfrentadas.
    expect(angulo(n.direccion!, b.direccion!.clone().negate())).toBeCloseTo(grados, 3);
  });

  it.each([0, 25, 90])('un eje a %s° de una cara', (grados) => {
    const g = dos('engranaje-chico', 'bloque');
    const [a, b] = [ref(g, 'm', 'eje'), ref(g, 'f', 'cara', [0, 1, 0])];
    const n = movida(g, a, resolver(g, [hacer(g, 'r', 'angulo', a, b, { anguloGrados: grados })]).poses);
    expect((Math.asin(Math.min(1, Math.abs(n.direccion!.y))) * 180) / Math.PI).toBeCloseTo(grados, 3);
  });

  it('un cilindro toca una cara con su costado; el eje de un agujero cae en la cara', () => {
    const g = dos('engranaje-chico', 'bloque');
    const cara = ref(g, 'f', 'cara', [0, 1, 0]);
    const ejes = referenciasDe(g, def, 'm', 'eje');
    const alto = (a: ReferenciaPuesta) => movida(g, a, resolver(g, [hacer(g, 'r', 'coincidente', a, cara)]).poses).punto.y;
    expect(alto(ejes.find((e) => !e.hueco)!)).toBeCloseTo(0.25 + 0.05, 5);
    expect(alto(ejes.find((e) => e.hueco)!)).toBeCloseTo(0.25, 6);
  });

  it('todas las parejas de clases y todas las relaciones que ofrecen se cumplen, desde cualquier giro', () => {
    const clases: ClaseReferencia[] = ['cara', 'eje', 'arista', 'punto'];
    let hechas = 0;
    for (const rotacion of [[0, 0, 0], [20, 35, -50], [180, 0, 0], [0, 90, 90]] as Vec3[]) {
      const g = dos('viga-chica', 'viga', rotacion);
      for (const x of clases) {
        for (const y of clases) {
          for (const tipo of relacionesPosibles(x, y)) {
            cumple(g, [hacer(g, 'r', tipo, ref(g, 'm', x), ref(g, 'f', y), tipo === 'distancia' ? { distanciaM: 0.33 } : tipo === 'angulo' ? { anguloGrados: 40 } : {})]);
            hechas++;
          }
        }
      }
    }
    expect(hechas).toBe(4 * [...clases].flatMap((x) => clases.map((y) => relacionesPosibles(x, y).length)).reduce((s, n) => s + n, 0));
  });
});

describe('varias relaciones', () => {
  const engranajeEnViga = () => {
    const g = dos('engranaje-chico', 'viga-chica');
    const eje = hacer(g, 'eje', 'concentrica', ref(g, 'm', 'eje'), ref(g, 'f', 'eje', undefined, [0.075, 0, 0]));
    const cara = hacer(g, 'cara', 'coincidente', ref(g, 'm', 'cara'), ref(g, 'f', 'cara', [0, 0, 1]));
    return { g, eje, cara };
  };

  it('eje y cara: el engranaje queda montado y solo puede girar', () => {
    const { g, eje, cara } = engranajeEnViga();
    const r = resolver(g, [eje, cara]);
    expect(r.poses.get('m')!.posicion.map((x) => Math.round(x * 1e6) / 1e6 || 0)).toEqual([0.075, 0, 0.025]);
    expect(r.libertad).toEqual({ total: 1, giros: 1, avances: 0 });
    expect(r.sobran).toEqual([]);
    cumple(g, [eje, cara]);
  });

  it('monta igual por cualquiera de las dos caras: si el sentido del eje estorba, lo voltea y lo dice', () => {
    const { g, eje, cara } = engranajeEnViga();
    const volteadas = referenciasDe(g, def, 'm', 'cara').map((c) => {
      const rs = [eje, { ...cara, a: c.ref }];
      cumple(g, rs);
      return resolver(g, rs).volteadas;
    });
    expect(volteadas.sort((x, y) => x.length - y.length)).toEqual([[], ['eje']]);
  });

  it('tres caras de un bloque contra otro: fijo', () => {
    const g = dos('bloque', 'bloque');
    // Cada cara, tomada en el marco de la pieza: girada no mira a los ejes del vehículo.
    const recta = grafo([g.piezas[0]!, { ...g.piezas[1]!, rotacion: [0, 0, 0] }]);
    const c = (d: Vec3) => ref(recta, 'm', 'cara', d);
    const rs = [
      hacer(g, 'x', 'distancia', c([1, 0, 0]), ref(g, 'f', 'cara', [-1, 0, 0]), { distanciaM: 0.1 }),
      hacer(g, 'y', 'coincidente', c([0, -1, 0]), ref(g, 'f', 'cara', [0, 1, 0])),
      { ...hacer(g, 'z', 'coincidente', c([0, 0, 1]), ref(g, 'f', 'cara', [0, 0, 1])), sentido: 1 as const },
    ];
    const r = resolver(g, rs);
    expect(r.poses.get('m')!.posicion.map((x) => Math.round(x * 1e6) / 1e6 || 0)).toEqual([-0.6, 0.5, 0]);
    expect(r.libertad.total).toBe(0);
    cumple(g, rs);
  });

  it('si no caben juntas no mueve nada: dice cuál y con cuál choca', () => {
    const { g, eje, cara } = engranajeEnViga();
    const lejos = hacer(g, 'lejos', 'distancia', ref(g, 'm', 'cara'), ref(g, 'f', 'cara', [0, 0, 1]), { distanciaM: 0.2 });
    const r = resolverRelaciones(g, def, [eje, cara, lejos]);
    expect(r).toMatchObject({ ok: false, codigo: 'contradice', relacion: 'lejos', con: ['cara'] });
  });

  it('la que repite lo que otra ya pide se avisa, y no quita movimientos', () => {
    const { g, eje, cara } = engranajeEnViga();
    const r = resolver(g, [eje, cara, { ...cara, id: 'otra' }]);
    expect(r.sobran).toEqual(['otra']);
    expect(r.libertad.total).toBe(1);
  });

  it('una apagada no cuenta', () => {
    const { g, eje, cara } = engranajeEnViga();
    expect(resolver(g, [{ ...cara, apagada: true }, eje]).libertad.total).toBe(2);
    expect(resolverRelaciones(g, def, [{ ...eje, apagada: true }])).toMatchObject({ ok: false, codigo: 'nada' });
  });

  it('acomodada, volver a resolver no la mueve', () => {
    const { g, eje, cara } = engranajeEnViga();
    const g2 = { ...g, piezas: piezasEnPoses(g, resolver(g, [eje, cara]).poses) };
    const p = resolver(g2, [eje, cara]).poses.get('m')!;
    expect(new Vector3(...p.posicion).distanceTo(new Vector3(...g2.piezas[1]!.posicion))).toBeLessThan(1e-3);
  });
});

describe('lo que se mueve', () => {
  it('lo unido va entero, sin deformarse, y el plano no cambia', () => {
    const g = grafo([pieza('f', 'bloque', [0, 0, 0]), pieza('m', 'bloque', [2, 0, 0]), pieza('n', 'bloque', [2, 0.5, 0])], [fija('u', 'm', 'n')]);
    const antes = structuredClone(g);
    const r = resolver(g, [hacer(g, 'r', 'coincidente', ref(g, 'm', 'cara', [0, 0, 1]), ref(g, 'f', 'cara', [0, 1, 0]))]);
    expect([...r.poses.keys()]).toEqual(['m', 'n']);
    const [m, n] = ['m', 'n'].map((u) => new Vector3(...r.poses.get(u)!.posicion));
    expect(m!.distanceTo(n!)).toBeCloseTo(0.5, 9);
    expect(g).toEqual(antes);
  });

  it('entre dos piezas ya unidas, o de la misma, dice por qué no', () => {
    const g = grafo([pieza('m', 'bloque', [0, 0, 0]), pieza('n', 'bloque', [0, 0.5, 0])], [fija('u', 'm', 'n')]);
    const [a, b] = [ref(g, 'm', 'cara', [1, 0, 0]), ref(g, 'n', 'cara', [1, 0, 0])];
    expect(resolverRelaciones(g, def, [hacer(g, 'r', 'coincidente', a, b)])).toMatchObject({ ok: false, codigo: 'misma-pieza' });
    expect(crearRelacion(g, def, 'r', 'coincidente', a.ref, ref(g, 'm', 'cara', [0, 0, 1]).ref)).toMatchObject({ ok: false, codigo: 'misma-pieza' });
  });

  it('medidas y parejas que no valen', () => {
    const g = dos('bloque', 'bloque');
    const [a, b, p] = [ref(g, 'm', 'cara'), ref(g, 'f', 'cara'), ref(g, 'f', 'punto')];
    for (const distanciaM of [-0.1, 101, NaN]) expect(crearRelacion(g, def, 'r', 'distancia', a.ref, b.ref, { distanciaM })).toMatchObject({ ok: false, codigo: 'medida' });
    expect(crearRelacion(g, def, 'r', 'angulo', a.ref, b.ref, { anguloGrados: 181 })).toMatchObject({ ok: false, codigo: 'medida' });
    expect(crearRelacion(g, def, 'r', 'concentrica', a.ref, b.ref)).toMatchObject({ ok: false, codigo: 'no-combinan' });
    expect(crearRelacion(g, def, 'r', 'paralela', a.ref, p.ref)).toMatchObject({ ok: false, codigo: 'no-combinan' });
  });
});

describe('cuando el vehículo cambia', () => {
  const pegados = () => {
    const g = grafo([pieza('f', 'bloque', [0, 0, 0]), pieza('m', 'bloque', [1, 1, 0])]);
    return { g, r: hacer(g, 'r', 'coincidente', ref(g, 'm', 'cara', [0, -1, 0]), ref(g, 'f', 'cara', [0, 1, 0])) };
  };

  it('al estirar la que se queda, la relación sigue en la misma cara', () => {
    const { g, r } = pegados();
    const alta = { ...g, piezas: [{ ...g.piezas[0]!, ...escalado([1, 3, 1]) }, g.piezas[1]!] };
    expect(resolver(alta, [r]).poses.get('m')!.posicion[1]).toBeCloseTo(1, 6);
  });

  it('si la pieza se quitó queda perdida, y las demás siguen', () => {
    const { g, r } = pegados();
    const h = { ...g, piezas: [...g.piezas, pieza('k', 'bloque', [0, 0, 3])] };
    const lateral = hacer(h, 'l', 'coincidente', ref(h, 'm', 'cara', [0, 0, 1]), ref(h, 'k', 'cara', [0, 0, -1]));
    const sinF = { ...h, piezas: h.piezas.filter((p) => p.uid !== 'f') };
    const s = resolver(sinF, [r, lateral]);
    expect(s.perdidas).toEqual(['r']);
    expect(s.poses.get('m')!.posicion[2]).toBeCloseTo(2.5, 6);
    expect(resolverRelaciones(sinF, def, [r])).toMatchObject({ ok: false, codigo: 'perdida', relacion: 'r' });
    expect([...estadoDeRelaciones(sinF, def, [r, lateral, { ...lateral, id: 'q', apagada: true }])]).toEqual([['r', 'perdida'], ['l', 'choca'], ['q', 'apagada']]);
  });
});
