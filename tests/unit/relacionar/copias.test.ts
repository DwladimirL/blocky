// F22 (D-193): copiar, pegar, duplicar y voltear llevan las relaciones que quedan enteras dentro; con el espejo encendido, manda la relación.
import { describe, expect, it } from 'vitest';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { copiarGrupo, pegarGrupo } from '../../../src/editor/copiar';
import { duplicarGrupo } from '../../../src/editor/grupo';
import { acomodar } from '../../../src/editor/relacionar';
import { aplicarEspejo, duplicarVolteado } from '../../../src/editor/simetria';
import { estadoDeRelaciones } from '../../../src/relaciones/resolver';
import { acomodada, def, grafo, pieza, pistonRelacionado, ref, U } from './ayudas';

const cumplen = (g: GrafoVehiculo) => [...estadoDeRelaciones(g, def, g.relaciones ?? []).values()];
/** El motor con su pistón, a un lado del plano central. */
const alLado = (): GrafoVehiculo => {
  const g = pistonRelacionado().grafo;
  const mover = (v: [number, number, number]) => [v[0] + 1, v[1], v[2]] as [number, number, number];
  return { ...g, piezas: g.piezas.map((p) => ({ ...p, posicion: mover(p.posicion as [number, number, number]) })), uniones: g.uniones.map((u) => (u.ancla ? { ...u, ancla: mover(u.ancla as [number, number, number]) } : u)) };
};
const TODAS = Object.values(U).filter((u) => u !== U.culata);

describe('copiar, pegar y duplicar', () => {
  it('las de adentro van con la copia, con su id y sus piezas nuevas, y se cumplen', () => {
    const g = pistonRelacionado().grafo;
    const c = copiarGrupo(g, def, TODAS);
    if (!c.ok) throw new Error(c.motivo);
    const r = pegarGrupo(g, def, c.copia, { pieza: null, punto: [5, 0, 0], normal: [0, 1, 0] });
    expect(r.ok).toBe(true);
    expect(r.grafo.relaciones!.map((x) => x.id)).toEqual(['rel1', 'rel2', 'rel3', 'rel4']);
    expect(r.grafo.relaciones!.slice(2).every((x) => r.piezas.includes(x.a.pieza) && r.piezas.includes(x.b.pieza))).toBe(true);
    expect(cumplen(r.grafo)).toEqual(Array(4).fill('cumple'));
    const d = duplicarGrupo(g, def, TODAS, [3, 0, 0]);
    expect(d.ok).toBe(true);
    expect(cumplen(d.grafo)).toEqual(Array(4).fill('cumple'));
  });

  it('la que sale del grupo se queda con la original', () => {
    const g = pistonRelacionado().grafo;
    const c = copiarGrupo(g, def, [U.piston, U.bloque]);
    expect(c.ok && c.copia.relaciones?.map((r) => r.id)).toEqual(['rel1']);
    const solo = copiarGrupo(g, def, [U.piston, U.tanque]);
    expect(solo.ok && 'relaciones' in solo.copia).toBe(false);
    expect(duplicarGrupo(g, def, [U.piston], [2, 0, 0]).grafo.relaciones).toHaveLength(2);
  });

  it('la unión que nombra una relación es la de la copia', () => {
    const g = pistonRelacionado().grafo;
    g.relaciones![0]!.union = 'u2';
    const r = duplicarGrupo(g, def, TODAS, [3, 0, 0]).grafo;
    const suya = r.relaciones![2]!.union!;
    expect(suya).not.toBe('u2');
    expect(r.uniones.some((u) => u.uid === suya)).toBe(true);
  });

  it('sin relaciones, la copia y el vehículo salen sin el campo', () => {
    const g = pistonRelacionado().grafo;
    delete g.relaciones;
    const c = copiarGrupo(g, def, TODAS);
    expect(c.ok && 'relaciones' in c.copia).toBe(false);
    expect('relaciones' in duplicarGrupo(g, def, TODAS, [3, 0, 0]).grafo).toBe(false);
    expect('relaciones' in duplicarVolteado({ ...alLado(), relaciones: undefined }, def, TODAS).grafo).toBe(true);
  });
});

describe('espejo', () => {
  it('«Duplicar volteado» refleja las de adentro y se cumplen del otro lado', () => {
    const g = alLado();
    const r = duplicarVolteado(g, def, TODAS);
    if (!r.ok) throw new Error(r.motivo);
    expect(r.grafo.relaciones).toHaveLength(4);
    expect(cumplen(r.grafo)).toEqual(Array(4).fill('cumple'));
  });

  it.each([
    ['coincidente', 'cara', 'cara', {}],
    ['distancia', 'cara', 'cara', { distanciaM: 0.12 }],
    ['angulo', 'cara', 'cara', { anguloGrados: 30 }],
    ['concentrica', 'eje', 'eje', {}],
    ['distancia', 'eje', 'eje', { distanciaM: 0.06 }],
    ['angulo', 'eje', 'eje', { anguloGrados: 45 }],
    ['coincidente', 'eje', 'cara', {}],
    ['angulo', 'eje', 'cara', { anguloGrados: 30 }],
  ] as const)('%s entre %s y %s, girada de cualquier manera', (tipo, a, b, medida) => {
    let hechas = 0;
    for (const rotacion of [[0, 0, 0], [20, 35, -50], [0, 90, 0], [90, 0, 45]] as [number, number, number][]) {
      for (const volteada of [false, true]) {
        const g = grafo([pieza('f', 'engranaje-chico', [2, 0, 0], { rotacion }), pieza('m', 'viga-chica', [2.6, 0.7, -0.9], { rotacion: [15, 5, 70] })]);
        const r = acomodada(g, { tipo, a: ref(g, 'm', a).ref, b: ref(g, 'f', b).ref, volteada, ...medida });
        // Si se meten una en otra, el espejo no la copia: se prueba con las demás.
        const v = duplicarVolteado(r.grafo, def, ['f', 'm']);
        if (!v.ok) continue;
        expect(cumplen(v.grafo)).toEqual(['cumple', 'cumple']);
        hechas++;
      }
    }
    expect(hechas).toBeGreaterThan(3);
  });

  it('en vivo, la gemela relacionada se queda en su sitio y se avisa; sin relación, sigue a su pieza', () => {
    const base = grafo([pieza('a', 'bloque', [1, 0, 0], { gemela: 'b' }), pieza('b', 'bloque', [-1, 0, 0], { gemela: 'a' }), pieza('c', 'bloque', [-1, -2, 0])]);
    const r = acomodar(base, def, { tipo: 'distancia', a: ref(base, 'b', 'cara', [0, -1, 0]).ref, b: ref(base, 'c', 'cara', [0, 1, 0]).ref });
    if (!r.ok) throw new Error(r.motivo);
    const sube = (g: GrafoVehiculo) => ({ ...g, piezas: g.piezas.map((p) => (p.uid === 'a' ? { ...p, posicion: [1, 1, 0] as [number, number, number] } : p)) });
    const con = aplicarEspejo(r.grafo, sube(r.grafo), def);
    expect(con.grafo.piezas.find((p) => p.uid === 'b')!.posicion).toEqual([-1, 0, 0]);
    expect(con.avisos[0]).toMatch(/^Espejo: .+ se queda donde está\. Manda su relación con /);
    expect(cumplen(con.grafo)).toEqual(['cumple']);
    const sin = aplicarEspejo(base, sube(base), def);
    expect(sin.grafo.piezas.find((p) => p.uid === 'b')!.posicion).toEqual([-1, 1, 0]);
    // Por donde la relación la deja, sí la sigue.
    const adelante = (g: GrafoVehiculo) => ({ ...g, piezas: g.piezas.map((p) => (p.uid === 'a' ? { ...p, posicion: [1, 0, 0.5] as [number, number, number] } : p)) });
    expect(aplicarEspejo(r.grafo, adelante(r.grafo), def).grafo.piezas.find((p) => p.uid === 'b')!.posicion).toEqual([-1, 0, 0.5]);
  });
});
