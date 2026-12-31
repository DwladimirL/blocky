import { describe, expect, it } from 'vitest';
import { apagarPaso, cambiarPaso, dependencias, idDePasoLibre, insertarPaso, moverPaso, MOTIVOS_LISTA, pasoNuevo, quitarPaso } from '../../../src/catalogo/malla/pasos';
import type { PasoPieza } from '../../../src/contratos/pasos';
import { problemaDePasos } from '../../../src/contratos/pasos';
import { huellaDeMalla } from '../../../src/contratos/rasgos';
import { agujero, CINCO, huella, listo, refAristas, refCaras, rehecha } from './comun';

const hueco = agujero('r1', 60, [0, 0], 60);
const canto: PasoPieza = { id: 'p2', tipo: 'bisel', aristas: refAristas([], (p) => p[0] === 250 && p[2] === 250), anchoMm: 20, segmentos: 1 };
const enElPiso: PasoPieza = { id: 'p3', tipo: 'extruir', caras: refCaras([hueco], [0, 1, 0], 190), distanciaMm: -10, margenMm: 10 };
const lista = [hueco, canto, enElPiso, agujero('r4', 20, [150, 150]), { id: 'p5', tipo: 'repetir', que: 'r4', patron: CINCO } as PasoPieza];
const ids = (l: readonly PasoPieza[]) => l.map((p) => p.id).join();

describe('cambiar la lista', () => {
  it('no toca la que recibe, y lo que da se puede guardar', () => {
    const antes = JSON.stringify(lista);
    const todas = [cambiarPaso(lista, 'p2', { anchoMm: 30 }), apagarPaso(lista, 'p2'), quitarPaso(lista, 'p2'), moverPaso(lista, 'p2', 4), insertarPaso(lista, agujero('r9', 10, [-150, 0]), 'r1')].map(listo);
    expect(JSON.stringify(lista)).toBe(antes);
    for (const l of todas) {
      const r = rehecha(l);
      expect(problemaDePasos({ lista: r.lista, huella: huellaDeMalla(r.malla) }, r.malla)).toBeNull();
    }
    expect(todas.map(ids)).toEqual(['r1,p2,p3,r4,p5', 'r1,p2,p3,r4,p5', 'r1,p3,r4,p5', 'r1,p3,r4,p5,p2', 'r1,r9,p2,p3,r4,p5']);
  });
  it('apagar y encender uno de en medio deja todo como estaba', () => {
    const sin = listo(apagarPaso(lista, 'p2'));
    expect(rehecha(sin).estados.map((e) => e.estado)).toEqual(['bien', 'apagado', 'bien', 'bien', 'bien']);
    expect(huella(listo(apagarPaso(rehecha(sin).lista, 'p2', false)))).toBe(huella(lista));
  });
  it('mueve pasos independientes y rechaza uno dependiente, nombrando el otro', () => {
    expect(dependencias(lista)).toEqual(new Map([['r1', new Set()], ['p2', new Set()], ['p3', new Set(['r1'])], ['r4', new Set()], ['p5', new Set(['r4'])]]));
    const movida = listo(moverPaso(lista, 'p2', 0));
    expect(rehecha(movida).estados.every((e) => e.estado === 'bien')).toBe(true);
    expect(rehecha(movida).volumenMm3 / rehecha(lista).volumenMm3).toBeCloseTo(1, 3);
    expect(moverPaso(lista, 'p3', 0)).toEqual({ ok: false, motivo: MOTIVOS_LISTA.dependeDe, otro: 'r1' });
    expect(moverPaso(lista, 'r1', 3)).toEqual({ ok: false, motivo: MOTIVOS_LISTA.loUsan, otro: 'p3' });
    expect(moverPaso(lista, 'p5', 2)).toEqual({ ok: false, motivo: MOTIVOS_LISTA.dependeDe, otro: 'r4' });
  });
  it('lo que no se puede', () => {
    expect(quitarPaso(lista, 'r4')).toEqual({ ok: false, motivo: MOTIVOS_LISTA.repetido, otro: 'p5' });
    expect(cambiarPaso(lista, 'p2', { tipo: 'corte' })).toMatchObject({ ok: false, motivo: MOTIVOS_LISTA.tipo });
    expect(cambiarPaso(lista, 'p2', { anchoMm: 0 })).toMatchObject({ ok: false, otro: 'p2' });
    expect(cambiarPaso(lista, 'x', {})).toMatchObject({ ok: false, motivo: MOTIVOS_LISTA.noEsta });
    expect(insertarPaso(lista, hueco, null)).toMatchObject({ ok: false });
    expect(insertarPaso(lista, hueco, 'x')).toMatchObject({ ok: false, motivo: MOTIVOS_LISTA.noEsta });
    const rin: PasoPieza = { id: 'p1', tipo: 'girar', plano: { origenMm: [0, 0, 0], normal: [0, 0, 1], ejeU: [1, 0, 0] }, perfilMm: [[0, 0], [100, 0], [100, 50], [0, 50]], eje: { puntoMm: [0, 0], direccion: [0, 1] } };
    const l = [rin, canto];
    for (const r of [apagarPaso(l, 'p1'), quitarPaso(l, 'p1'), moverPaso(l, 'p1', 1), moverPaso(l, 'p2', 0), insertarPaso(l, hueco, null)]) expect(r).toMatchObject({ ok: false, motivo: MOTIVOS_LISTA.primero });
    expect(listo(quitarPaso([rin], 'p1'))).toEqual([]);
  });
  it('un paso nuevo toma un id libre', () => {
    expect(idDePasoLibre(lista)).toBe('p6');
    expect(pasoNuevo(lista, { tipo: 'dibujo', rasgo: (hueco as PasoPieza & { tipo: 'dibujo' }).rasgo })).toMatchObject({ id: 'p6', rasgo: { id: 'p6' } });
    expect(pasoNuevo([], { tipo: 'corte', puntoMm: [0, 0, 0], normal: [1, 0, 0] })).toMatchObject({ id: 'p1' });
  });
});
