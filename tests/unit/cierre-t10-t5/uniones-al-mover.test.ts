// Cierre de la tanda 5 de F10: una rueda movida (gizmo o modo técnico) no pierde su bisagra mientras su eje siga sobre el chasis; giro y forma con un
// extremo en un punto libre (D-90); Volteado lleva la bisagra en punto libre al otro lado.
import { describe, expect, it } from 'vitest';
import { cargarCatalogo } from '../../../src/catalogo';
import { CARRO_EJEMPLO, CARRO_CHASIS_ESCULPIDO_F10 } from '../../../src/contratos/ejemplos';
import type { GrafoVehiculo, Union } from '../../../src/contratos/vehiculo';
import { PUNTO_LIBRE } from '../../../src/contratos/vehiculo';
import { transformar } from '../../../src/editor/gizmo';
import { girarPieza } from '../../../src/editor/giro';
import { moverGrupo, unionesMovilesQueSiguen } from '../../../src/editor/grupo';
import { duplicarVolteado } from '../../../src/editor/simetria';
import { calcularTecnico } from '../../../src/editor/modo-tecnico';

const def = cargarCatalogo().obtener;
const unionDe = (g: GrafoVehiculo, uid: string): Union | undefined => g.uniones.find((u) => u.a.pieza === uid || u.b.pieza === uid);

describe('mover una rueda no le quita la bisagra', () => {
  it('con el gizmo a lo largo del costado: la bisagra sigue, en un punto libre del chasis con su ancla', () => {
    const r = transformar(structuredClone(CARRO_EJEMPLO), def, { tipo: 'pieza', pieza: 'r1' }, { modo: 'mover', delta: [0, 0, -0.25] });
    expect(r.ok).toBe(true);
    const u = unionDe(r.grafo, 'r1')!;
    expect(u.tipo).toBe('bisagra');
    expect(u.a).toMatchObject({ pieza: 'b1', punto: PUNTO_LIBRE, normal: [1, 0, 0] });
    expect(u.ancla).toEqual([0.5, 0.25, 0.25]);
    expect(r.avisos.join(' ')).not.toMatch(/suelto/);
  });

  it('corrida hasta el bloque de al lado, pasa a unirse a ese bloque en un punto libre', () => {
    // Sin la batería, que está arriba del bloque del medio y chocaría con la rueda.
    const g = structuredClone(CARRO_EJEMPLO);
    // Sin la rueda de atrás de ese lado, para que no choquen.
    g.piezas = g.piezas.filter((p) => p.uid !== 'e1' && p.uid !== 'r3');
    g.uniones = g.uniones.filter((u) => !['e1', 'r3'].includes(u.a.pieza) && !['e1', 'r3'].includes(u.b.pieza));
    g.controles = g.controles.filter((c) => c.pieza !== 'r3');
    g.cables = [];
    const r = moverGrupo(g, def, ['r1'], [0, 0, -0.5]);
    expect(r.ok).toBe(true);
    const u = unionDe(r.grafo, 'r1')!;
    expect(u.tipo).toBe('bisagra');
    expect([u.a.pieza, u.b.pieza]).toContain('b3');
    expect(u.ancla).toEqual([0.5, 0.25, 0]);
  });

  it('fuera del chasis (más allá de 3 cm) se suelta y lo avisa, como antes', () => {
    const r = moverGrupo(structuredClone(CARRO_EJEMPLO), def, ['r1'], [0.25, 0, 0]);
    expect(unionDe(r.grafo, 'r1')).toBeUndefined();
    expect(r.avisos.join(' ')).toMatch(/suelto/);
  });

  it('con el modo técnico (por números): Z 500 → 300 mm conserva la bisagra', () => {
    const r = calcularTecnico(structuredClone(CARRO_EJEMPLO), def, { tipo: 'pieza', pieza: 'r1' }, { posicionMm: [625, 250, 300], giroDecimas: [0, 1800, 0] });
    expect(r.ok).toBe(true);
    expect(unionDe(r.grafo, 'r1')?.tipo).toBe('bisagra');
  });

  it('mover el chasis con la rueda como grupo no toca la unión de adentro', () => {
    const r = moverGrupo(structuredClone(CARRO_EJEMPLO), def, ['b1', 'r1'], [0, 0.5, 0]);
    expect(r.grafo.uniones.find((u) => u.uid === 'u8')).toEqual(CARRO_EJEMPLO.uniones.find((u) => u.uid === 'u8'));
  });

  it('`unionesMovilesQueSiguen` no lleva fijas ni acoples', () => {
    const g = structuredClone(CARRO_EJEMPLO);
    const g2 = moverGrupo(g, def, ['m1'], [0, 0, 0]).grafo;
    expect(unionesMovilesQueSiguen(g, g2, def, new Set(['m1']))).toEqual([]);
  });
});

describe('giro y forma con un extremo en un punto libre (D-90)', () => {
  it('girar la rueda en punto libre pivota en su ancla (antes: «no encuentro el punto de unión»)', () => {
    const g = structuredClone(CARRO_CHASIS_ESCULPIDO_F10);
    const r = girarPieza(g, def, 'r1', 'x', 15);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.pivote).toEqual([0.5, 0.25, 0.5]);
  });

  it('estirar el chasis hacia afuera lleva el ancla de la rueda en punto libre con la cara, y la rueda con ella', () => {
    // Un bloque solo con su rueda (estirar el chasis entero corre también los bloques vecinos).
    const g = structuredClone(CARRO_EJEMPLO);
    g.piezas = g.piezas.filter((p) => p.uid === 'b1' || p.uid === 'r1');
    g.uniones = g.uniones.filter((u) => u.uid === 'u8');
    g.cables = [];
    g.controles = [];
    const u8 = g.uniones.find((u) => u.uid === 'u8')!;
    u8.a = { pieza: 'b1', punto: PUNTO_LIBRE, normal: [1, 0, 0] };
    u8.ancla = [0.5, 0.25, 0.6];
    g.piezas.find((p) => p.uid === 'r1')!.posicion = [0.625, 0.25, 0.6];
    const r = transformar(g, def, { tipo: 'pieza', pieza: 'b1' }, { modo: 'estirar', eje: 'x', cara: 1, deltaM: 0.5 });
    expect(r.ok).toBe(true);
    const u = r.grafo.uniones.find((x) => x.uid === 'u8')!;
    const b1 = r.grafo.piezas.find((p) => p.uid === 'b1')!;
    const r1 = r.grafo.piezas.find((p) => p.uid === 'r1')!;
    // La cara x+ del bloque estirado y la rueda siguen juntas: el ancla y el eje de la rueda (0,125 m adentro de su centro) en la misma X.
    expect(u.ancla![2]).toBeCloseTo(0.6, 3);
    expect(u.ancla![0]).toBeGreaterThan(0.5);
    expect(r1.posicion[0] - 0.125).toBeCloseTo(u.ancla![0], 3);
    expect(b1.posicion[0]).toBeGreaterThan(0.25);
  });
});

describe('Volteado de una rueda en punto libre', () => {
  it('la copia lleva su bisagra en un punto libre de la pareja, con el ancla reflejada', () => {
    const g = structuredClone(CARRO_EJEMPLO);
    g.piezas = g.piezas.filter((p) => p.uid !== 'r2');
    g.uniones = g.uniones.filter((u) => u.uid !== 'u9');
    const u8 = g.uniones.find((u) => u.uid === 'u8')!;
    u8.a = { pieza: 'b1', punto: PUNTO_LIBRE, normal: [1, 0, 0] };
    u8.ancla = [0.5, 0.25, 0.4];
    g.piezas.find((p) => p.uid === 'r1')!.posicion = [0.625, 0.25, 0.4];
    const r = duplicarVolteado(g, def, ['r1']);
    expect(r.ok).toBe(true);
    const copia = r.piezas[0]!;
    const u = unionDe(r.grafo, copia)!;
    expect(u).toMatchObject({ tipo: 'bisagra', a: { pieza: 'b2', punto: PUNTO_LIBRE, normal: [-1, 0, 0] }, ancla: [-0.5, 0.25, 0.4] });
    expect(r.avisos).toEqual(['Duplicado volteado en X = 0.']);
  });
});
