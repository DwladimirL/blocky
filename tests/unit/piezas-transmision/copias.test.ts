// F19 (BL-T19-PIEZAS, criterio 10): cada copia lleva sus giros, con uids nuevos; quitar una pieza se lleva los suyos, y Deshacer deja el vehículo idéntico.
import { describe, expect, it } from 'vitest';
import type { ConvoyEnVia } from '../../../src/contratos/rieles';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { copiarGrupo, extrasDe, pegarGrupo } from '../../../src/editor/copiar';
import { duplicarGrupo } from '../../../src/editor/grupo';
import { duplicarVolteado } from '../../../src/editor/simetria';
import { guardarEnsamble, subgrafoDe } from '../../../src/ensambles/guardar';
import { montarEnVacio } from '../../../src/ensambles/montar';
import { armarGrafoConvoy } from '../../../src/rieles/convoy';
import { completo, def, girosDichos, llega, modeloCon, pieza } from './ayudas';

const g = completo();
const TODAS = g.piezas.map((p) => p.uid);
const dosVeces = (x: GrafoVehiculo) => {
  expect(girosDichos(x)).toEqual([...girosDichos(g), ...girosDichos(g)].sort());
  const uids = [...x.piezas, ...x.uniones, ...(x.giros ?? [])].map((y) => y.uid);
  expect(new Set(uids).size).toBe(uids.length);
};

describe('las copias', () => {
  it('copiar y pegar el carro entero', () => {
    const c = copiarGrupo(g, def, TODAS);
    if (!c.ok) throw new Error(c.motivo);
    const r = pegarGrupo(g, def, c.copia, { pieza: null, punto: [4, 0, 0], normal: [0, 1, 0] });
    expect(r.ok).toBe(true);
    dosVeces(r.grafo);
  });
  it('duplicar', () => {
    const m = modeloCon(g);
    m.aplicarCambio(duplicarGrupo(g, def, TODAS, [3, 0, 0]).grafo);
    dosVeces(m.grafo);
  });
  it('duplicar volteado', () => {
    // Todo el carro a un lado del plano central: cada pieza tiene otro lado.
    const aUnLado = { ...g, piezas: g.piezas.map((p) => ({ ...p, posicion: [p.posicion[0] + 2, p.posicion[1], p.posicion[2]] as [number, number, number] })), uniones: g.uniones.map((u) => (u.ancla ? { ...u, ancla: [u.ancla[0] + 2, u.ancla[1], u.ancla[2]] as [number, number, number] } : u)) };
    const r = duplicarVolteado(aUnLado, def, TODAS);
    expect(r.motivo).toBeUndefined();
    dosVeces(r.grafo);
  });
  it('un ensamble guardado, y montado', () => {
    const e = guardarEnsamble(g, def, TODAS, 'Mi carro');
    if (!e.ok) throw new Error(e.motivo);
    expect(girosDichos(e.ensamble.contenido.grafo)).toEqual(girosDichos(g));
    const r = montarEnVacio({ nombre: '', piezas: [], uniones: [], cables: [], controles: [] }, def, e.ensamble);
    if (!r.ok) throw new Error(r.motivo);
    expect(girosDichos(r.grafo)).toEqual(girosDichos(g));
  });
  it('un conjunto: solo los giros que tienen las dos piezas', () => {
    expect(subgrafoDe(g, new Set([pieza(g, 'cardan').uid]), 'x', (v) => v).giros).toBeUndefined();
  });
  it('dos vagones del mismo plano, cada uno con sus giros; el que se maneja dice si es irrompible', () => {
    const convoy = { creaciones: [{ id: 'a', plano: null }, { id: 'b', plano: null }] } as unknown as ConvoyEnVia;
    const r = armarGrafoConvoy(convoy, { ...g, irrompible: true }, () => null).grafo;
    dosVeces(r);
    expect(r.irrompible).toBe(true);
  });
  it('una pieza copiada lleva sus ajustes a mano', () => {
    expect(extrasDe({ ...pieza(g, 'caja-marchas'), transmision: { engraneAnchoMm: 40 } }).transmision).toEqual({ engraneAnchoMm: 40 });
  });
});

describe('quitar y deshacer', () => {
  for (const tipo of ['acople', 'caja-marchas', 'cardan', 'diferencial', 'rueda'])
    it(`quitar ${tipo} se lleva sus giros, y Deshacer los devuelve`, () => {
      const m = modeloCon(g);
      const p = tipo === 'rueda' ? m.grafo.piezas.find((x) => x.uid === 'r3')! : pieza(m.grafo, tipo);
      m.quitar(p.uid);
      expect((m.grafo.giros ?? []).some((x) => x.a.pieza === p.uid || x.b.pieza === p.uid)).toBe(false);
      expect(llega(m.grafo)).toBe(false);
      m.deshacer();
      expect(m.grafo).toEqual(g);
    });
});
