// BL-VR-45 (F20, F22, F23): una copia se lleva el color, el acabado y los pasos de la pieza, y un ensamble, sus relaciones de adentro.
import { describe, expect, it } from 'vitest';
import { avisosDescartadosAlAbrir } from '../../../src/arranque/planos';
import { cargarCatalogo } from '../../../src/catalogo';
import { CARRO_F20_EJEMPLO, RELACIONES_EJEMPLO } from '../../../src/contratos/ejemplos';
import { MAX_RELACIONES, problemaDeRelacion } from '../../../src/contratos/relaciones';
import type { GrafoVehiculo, ResultadoLectura } from '../../../src/contratos/vehiculo';
import { extrasDe } from '../../../src/editor/copiar';
import { escalarGrupo } from '../../../src/editor/grupo';
import { aplicarEspejo, duplicarVolteado } from '../../../src/editor/simetria';
import { guardarEnsamble, montarEnsamble, montarEnVacio } from '../../../src/ensambles';
import { grafoConPrefijo } from '../../../src/rieles/convoy';
import { sumarRelaciones } from '../../../src/vehiculo/copiar-relaciones';

const def = cargarCatalogo().obtener;
const CARRO = CARRO_F20_EJEMPLO;
const b1 = CARRO.piezas.find((p) => p.uid === 'b1')!;
const { nombre: _n, soldadura: _s, ...LIMPIA } = b1;
const suelta = (x: number): GrafoVehiculo => ({ nombre: 'Una pieza', piezas: [{ ...structuredClone(LIMPIA), posicion: [x, 0.25, 0] }], uniones: [], cables: [], controles: [] });

describe('una pieza', () => {
  it('copiada sale con su color, su acabado y sus pasos', () => {
    expect(extrasDe(b1)).toMatchObject({ color: 'azul', acabado: 'pintura', pasos: b1.pasos });
  });

  it('duplicada volteada, también, y pintar una pinta su gemela', () => {
    const r = duplicarVolteado(suelta(1), def, ['b1']);
    if (!r.ok) throw new Error(r.motivo);
    const copia = r.grafo.piezas.find((p) => p.uid !== 'b1')!;
    expect(copia).toMatchObject({ espejada: true, color: 'azul', acabado: 'pintura', pasos: b1.pasos, malla: b1.malla });
    const par = structuredClone(r.grafo);
    par.piezas[0]!.gemela = copia.uid;
    par.piezas[1]!.gemela = 'b1';
    const pintado = structuredClone(par);
    pintado.piezas[0]!.color = 'rojo';
    const e = aplicarEspejo(par, pintado, def);
    if (!e.ok) throw new Error(e.motivo);
    expect(e.grafo.piezas.map((p) => p.color)).toEqual(['rojo', 'rojo']);
  });

  it('agrandada pierde los pasos, que eran de la malla de antes, y conserva el color', () => {
    const r = escalarGrupo(suelta(0), def, ['b1'], 2);
    if (!r.ok) throw new Error(r.motivo);
    expect(r.grafo.piezas[0]!.pasos).toBeUndefined();
    expect(r.grafo.piezas[0]!.color).toBe('azul');
  });
});

describe('las relaciones en un ensamble', () => {
  const uids = ['b1', 'b2'];
  const adentro = RELACIONES_EJEMPLO.filter((r) => uids.includes(r.a.pieza) && uids.includes(r.b.pieza));

  it('se guardan las de adentro y se montan con los nombres de la copia, dos veces sin chocar', () => {
    const g = guardarEnsamble(CARRO, def, uids, 'Dos bloques');
    if (!g.ok) throw new Error(g.motivo);
    const punto = (id: string) => def('bloque')!.puntosUnion.findIndex((p) => p.id === id);
    const e = { ...g.ensamble, montaje: [{ pieza: 'b1', punto: punto('y-'), tipo: 'montaje' as const }] };
    const guardadas = g.ensamble.contenido.grafo.relaciones!;
    const enGrupo = new Set(g.ensamble.contenido.grafo.piezas.map((p) => p.uid));
    expect(guardadas.length).toBeGreaterThanOrEqual(adentro.length);
    for (const r of guardadas) expect(enGrupo.has(r.a.pieza) && enGrupo.has(r.b.pieza)).toBe(true);
    let destino: GrafoVehiculo = { nombre: 'Vacío', piezas: [], uniones: [], cables: [], controles: [] };
    for (const vez of [1, 2]) {
      // La segunda, encima de la primera: su base sobre el primer bloque.
      const donde = { pieza: destino.piezas[0]?.uid ?? '', punto: punto('y+'), montaje: 0 };
      const m = vez === 1 ? montarEnVacio(destino, def, e) : montarEnsamble(destino, def, e, donde);
      if (!m.ok) throw new Error(m.motivo);
      destino = m.grafo;
      const lista = destino.relaciones!;
      expect(lista).toHaveLength(guardadas.length * vez);
      expect(new Set(lista.map((r) => r.id)).size).toBe(lista.length);
      const hay = new Set(destino.piezas.map((p) => p.uid));
      for (const r of lista) {
        expect(problemaDeRelacion(r, (u) => hay.has(u))).toBeNull();
        if (r.union !== undefined) {
          const u = destino.uniones.find((x) => x.uid === r.union)!;
          expect([u.a.pieza, u.b.pieza].sort()).toEqual([r.a.pieza, r.b.pieza].sort());
        }
      }
    }
    expect(destino.relaciones!.some((r) => r.union !== undefined)).toBe(true);
  });

  it('pasado el tope, las que no caben se cuentan', () => {
    const llena = Array.from({ length: MAX_RELACIONES - 1 }, (_, i) => ({ ...RELACIONES_EJEMPLO[0]!, id: `rel${i + 1}` }));
    const mismas = new Map(uids.map((u) => [u, u]));
    const r = sumarRelaciones(llena, adentro, mismas, new Map());
    expect(r.relaciones).toHaveLength(MAX_RELACIONES);
    expect(r.sobran).toBe(adentro.length - 1);
    expect(r.relaciones!.at(-1)!.union).toBeUndefined();
  });

  it('un vehículo sin relaciones sigue sin el campo, y un vagón de la prueba no las lleva', () => {
    expect(sumarRelaciones(undefined, undefined, new Map(), new Map())).toEqual({ sobran: 0 });
    expect(grafoConPrefijo(CARRO, 'v2:').relaciones).toBeUndefined();
  });
});

it('al abrir un plano se dice lo de F20 que no se pudo leer', () => {
  const r = { ok: true, grafo: CARRO, faltantes: [], camposDescartados: [], descartesF20: [{ que: 'relacion', motivo: 'su id no vale' }] } as unknown as ResultadoLectura;
  expect(avisosDescartadosAlAbrir(r).join(' ')).toContain('Una relación no se pudo leer');
});
