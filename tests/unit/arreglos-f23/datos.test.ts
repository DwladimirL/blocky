// BL-T23-ARREGLOS · H3, H10 y H12: rehacer sin congelar, la rosca del tamaño de la fórmula y lo que dicen las medidas.
import RAPIER from '@dimforge/rapier3d-compat';
import { beforeAll, describe, expect, it } from 'vitest';
import type { PasoPieza } from '../../../src/contratos/pasos';
import type { PlanoCara, PuntoCara } from '../../../src/contratos/rasgos';
import { triangulosDeMalla, volumenMallaMm3 } from '../../../src/contratos/malla';
import type { MallaPieza } from '../../../src/contratos/malla';
import { TOPE_TRIANGULOS_MALLA } from '../../../src/catalogo/malla/nucleo/topes';
import type { DibujoVivo } from '../../../src/editor/dibujo/controlador';
import { MedidasDibujo, type DibujoDeCara } from '../../../src/editor/dibujo/medidas';
import { empezarGirar, piezaGirada } from '../../../src/editor/malla/girar';
import { piezaConLista } from '../../../src/editor/pasos';
import { ControlPasos } from '../../../src/ui/modelar/pasos-control';
import { htmlBarraMedidas } from '../../../src/ui/modelar/medidas';
import { conBloques, def, pieza } from '../hojas-f11/comun';

beforeAll(() => RAPIER.init());

const PLANO: PlanoCara = { origenMm: [0, 0, 250], normal: [0, 0, 1], ejeU: [1, 0, 0] };
const CARA: PuntoCara[][] = [[[-250, -250], [250, -250], [250, 250], [-250, 250]]];
const circulo = (id: string, centroMm: PuntoCara, radioMm: number): DibujoVivo => ({ id, plano: PLANO, centroMm, giroGrados: 0, forma: { tipo: 'circulo', radioMm }, hondoMm: 0 }) as DibujoVivo;

describe('H10 · un círculo girado queda dentro del 2 % de la fórmula', () => {
  it.each([[5, 40], [15, 90], [25, 110], [40, 150]])('radio %i, a %i mm del eje', (r, a) => {
    const { modelo, uids } = conBloques();
    const p = pieza(modelo, uids[0]!);
    const e = empezarGirar(p, circulo('r1', [a - 250, 0], r), CARA);
    if (!e.ok) throw new Error(e.motivo);
    const eje = { ...e.estado.eje, a: [-250, -250] as PuntoCara, b: [-250, 250] as PuntoCara };
    const g = piezaGirada(p, def('bloque'), { ...e.estado, eje, grados: 360, queda: 'sola' });
    if (!g.ok) throw new Error(g.motivo);
    expect(Math.abs(volumenMallaMm3(g.pieza.malla!) / (2 * Math.PI ** 2 * a * r * r) - 1)).toBeLessThan(0.02);
    expect(triangulosDeMalla(g.pieza.malla!)).toBeLessThanOrEqual(TOPE_TRIANGULOS_MALLA);
  });
});

describe('H3 · cambiar el primer agujero no congela la pantalla sin decirlo', () => {
  const RIN: PasoPieza[] = [
    { id: 'p1', tipo: 'girar', plano: { origenMm: [0, 0, 0], normal: [0, 0, 1], ejeU: [1, 0, 0] }, perfilMm: [[40, -40], [200, -40], [200, 40], [40, 40]], eje: { puntoMm: [0, 0], direccion: [0, 1] } },
    { id: 'r1', tipo: 'dibujo', rasgo: { id: 'r1', plano: { origenMm: [0, 40, 0], normal: [0, 1, 0], ejeU: [1, 0, 0] }, centroMm: [120, 0], giroGrados: 0, forma: { tipo: 'circulo', radioMm: 20 }, hondoMm: 20, atravesar: true } },
    { id: 'p3', tipo: 'repetir', que: 'r1', patron: { clase: 'circulo', centroMm: [0, 0, 0], eje: [0, 1, 0], cantidad: 5 } },
  ] as PasoPieza[];

  function montar(lista: PasoPieza[]) {
    const { modelo, uids } = conBloques();
    const uid = uids[0]!;
    const r = piezaConLista(pieza(modelo, uid), def('bloque'), lista, { conChoque: true });
    if (!r.ok) throw new Error(r.motivo);
    modelo.aplicarConNombre({ ...structuredClone(modelo.grafo), piezas: [r.pieza] } as never, 'rin');
    const reparto: string[] = [];
    let t: ControlPasos;
    const c = (t = new ControlPasos({
      modelo,
      def,
      aplicar: (x, _p, nombre) => modelo.aplicarConNombre(x, nombre),
      conChoque: (m: MallaPieza) => (reparto.push(t.estado()!.rehaciendo ? 'avisado' : 'sin avisar'), { ...m, convexos: [m.vertices.map((v) => v.p)], choqueAproximado: true }),
      despues: (f) => f(),
    }));
    c.mirar(uid);
    return { c, reparto, ver: () => pieza(modelo, uid) };
  }

  it('el rin se rehace sin pasar por el reparto general, que era lo que congelaba, y sigue hueco', () => {
    const t = montar(RIN);
    t.c.elegir('r1');
    t.c.sumar('ancho', 1);
    expect(t.reparto).toEqual([]);
    expect(t.c.estado()!.aviso).toBeNull();
    expect(t.ver().malla!.convexos!.length).toBeGreaterThan(1);
  });

  it('si una pieza con muchas caras lo necesita, primero se dice «Rehaciendo…»', () => {
    const t = montar([
      { id: 'r1', tipo: 'dibujo', rasgo: { id: 'r1', plano: PLANO, centroMm: [-150, 0], giroGrados: 0, forma: { tipo: 'circulo', radioMm: 30 }, hondoMm: 40 } },
      { id: 'p2', tipo: 'repetir', que: 'r1', patron: { clase: 'fila', direccion: [1, 0, 0], pasoMm: 70, cantidad: 5 } },
    ] as PasoPieza[]);
    t.c.elegir('r1');
    t.c.sumar('ancho', 1);
    expect(t.reparto).toEqual(['avisado']);
  });
});

describe('H12 · las medidas dicen por qué falta un botón, y que algo quedó encima', () => {
  function montar(...rasgos: DibujoVivo[]) {
    let d = { plano: PLANO, cara: { plano: PLANO, contornoMm: [[[-250, -250], [250, -250], [250, 250], [-250, 250]]] }, rasgos, todos: rasgos } as unknown as DibujoDeCara;
    return new MedidasDibujo({ dibujo: () => d, guardar: (r) => ((d = { ...d, rasgos: r, todos: r }), null), enPantalla: ([u, v]) => ({ x: u, y: v }), jalando: () => false, avisar: () => {} });
  }
  const en = (rasgo: string) => ({ rasgo, parte: 'centro' }) as const;

  it('con los dos Ø puestos, «Iguales» no está y se dice por qué; con uno solo, está', () => {
    const m = montar(circulo('r1', [-110, 40], 40), circulo('r2', [110, -20], 25));
    (m.tocar(en('r1')), m.poner('diametro'), m.elegirCota(null), m.tocar(en('r1')), m.tocar(en('r2')));
    expect(m.estado()!.nota).toBeNull();
    (m.elegirCota(null), m.tocar(en('r2')), m.poner('diametro'), m.elegirCota(null), m.tocar(en('r1')), m.tocar(en('r2')));
    expect(m.estado()!.ofertas.map((o) => o.id)).not.toContain('igual');
    expect(m.estado()!.nota).toMatch(/^«Iguales» no sale: los dos ya tienen su Ø/);
    expect(htmlBarraMedidas(m.estado()!)).toContain('data-prueba="medidas-nota"');
  });

  it('dos «Centrado» quedan uno sobre otro, y se avisa', () => {
    const m = montar(circulo('r1', [-110, 40], 40), circulo('r2', [110, -20], 25));
    (m.tocar(en('r1')), m.poner('centrado'));
    expect(m.estado()!.aviso).toBeNull();
    (m.tocar(en('r2')), m.poner('centrado'));
    expect(m.estado()!.aviso).toMatchObject({ motivo: 'encima', texto: 'Quedó con el mismo centro que Círculo 1. Deshacer lo revierte.' });
  });
});
