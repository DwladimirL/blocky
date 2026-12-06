// F10 · BL-T10-CONTRATOS: las seis acciones de D-93 (apagadas con «Llega en F10» hasta su bloque), Volteado y la selección amplia (Todo y Por caja).
import { describe, expect, it } from 'vitest';
import type { AccionTaller, ContextoAcciones, Seleccion } from '../../../src/contratos/seleccion';
import {
  ACCIONES_F10,
  accionesPara,
  accionesSinSeleccion,
  accionesTallerPara,
  CASOS_F10,
  esAccionF10,
  ETIQUETAS_F10,
  MOTIVO_LLEGA_EN_F10,
  motivoNoVolteado,
  seleccionDeLista,
  seleccionPorCaja,
  seleccionTodo,
} from '../../../src/contratos/seleccion';
import { grafoVacio } from '../../../src/contratos/vehiculo';
import {
  CAJA_DELANTERA_F10,
  CARRO_EJEMPLO,
  CARRO_ESFUERZO_EJEMPLO,
  CATALOGO_EJEMPLO,
  SELECCION_BIELA_BLOQUE,
  SELECCION_BIELA_PUNTO,
  SELECCION_CAJA_DELANTERA_F10,
  SELECCION_CARRO_FALTANTE,
  SELECCION_CARRO_GRUPO,
  SELECCION_CARRO_TRES,
} from '../../../src/contratos/ejemplos';
import { bielaManivela } from '../../../src/editor/ejemplos-mecanismos';
import { def } from '../actuadores/ayudas';

const BIELA = bielaManivela(def);
const F10: ContextoAcciones = { f10: {} };
const f10De = <T extends AccionTaller>(a: T[]) => a.filter((x) => esAccionF10(x.id));

describe('acciones de F10 (D-93)', () => {
  it('son seis, con etiqueta de BL-P8', () => {
    expect([...ACCIONES_F10]).toEqual(['elegirTodo', 'elegirCaja', 'duplicarVolteado', 'espejo', 'modoTecnico', 'guardarComoPieza']);
    expect(ETIQUETAS_F10).toEqual({ elegirTodo: 'Elegir todo', elegirCaja: 'Por caja', duplicarVolteado: 'Volteado', espejo: 'Espejo', modoTecnico: 'Modo técnico', guardarComoPieza: 'Guardar como pieza' });
  });

  it('sin `contexto.f10`, la barra y «Más» quedan como en F9', () => {
    for (const s of [SELECCION_BIELA_BLOQUE, SELECCION_BIELA_PUNTO] as Seleccion[]) expect(accionesTallerPara(s, BIELA, def)).toEqual(accionesPara(s, BIELA, def));
    for (const s of [SELECCION_CARRO_GRUPO, SELECCION_CARRO_TRES]) expect(accionesTallerPara(s, CARRO_ESFUERZO_EJEMPLO, def)).toEqual(accionesPara(s, CARRO_ESFUERZO_EJEMPLO, def));
    expect(accionesSinSeleccion(BIELA, def)).toEqual([]);
  });

  it('con `contexto.f10`, salen al final de «Más», apagadas con «Llega en F10», sin tocar lo de antes', () => {
    const casos: [Seleccion, typeof BIELA][] = [
      [SELECCION_BIELA_BLOQUE, BIELA],
      [SELECCION_BIELA_PUNTO, BIELA],
      [SELECCION_CARRO_GRUPO, CARRO_ESFUERZO_EJEMPLO],
      [SELECCION_CARRO_TRES, CARRO_ESFUERZO_EJEMPLO],
    ];
    for (const [s, g] of casos) {
      const antes = accionesPara(s, g, def, F10);
      const todas = accionesTallerPara(s, g, def, F10);
      expect(todas.slice(0, antes.length)).toEqual(antes);
      const nuevas = todas.slice(antes.length);
      expect(nuevas.map((a) => a.id)).toEqual(ACCIONES_F10.filter((id) => CASOS_F10[id].includes(s.tipo)));
      for (const a of nuevas) expect([a.lugar, a.disponible, a.motivo, a.etiqueta]).toEqual(['mas', false, MOTIVO_LLEGA_EN_F10, ETIQUETAS_F10[a.id as keyof typeof ETIQUETAS_F10]]);
      // la barra (primer nivel) no cambia
      expect(todas.filter((a) => a.lugar === 'barra')).toEqual(antes.filter((a) => a.lugar === 'barra'));
    }
  });

  it('en qué casos sale cada una', () => {
    expect(f10De(accionesTallerPara(SELECCION_BIELA_PUNTO, BIELA, def, F10)).map((a) => a.id)).toEqual(['espejo']);
    expect(f10De(accionesTallerPara(SELECCION_BIELA_BLOQUE, BIELA, def, F10)).map((a) => a.id)).toEqual([...ACCIONES_F10]);
    expect(accionesTallerPara({ tipo: 'nada' }, BIELA, def, F10)).toEqual([]);
    expect(accionesSinSeleccion(BIELA, def, F10).map((a) => [a.id, a.motivo])).toEqual([
      ['elegirTodo', MOTIVO_LLEGA_EN_F10],
      ['elegirCaja', MOTIVO_LLEGA_EN_F10],
      ['espejo', MOTIVO_LLEGA_EN_F10],
    ]);
  });

  it('encendidas por su bloque, llevan su propio motivo y su estado activo', () => {
    const ctx: ContextoAcciones = { f10: { listas: [...ACCIONES_F10], espejo: true, modoTecnico: false } };
    const de = (s: Seleccion, g = CARRO_ESFUERZO_EJEMPLO) => Object.fromEntries(f10De(accionesTallerPara(s, g, def, ctx)).map((a) => [a.id, a]));
    const tres = de(SELECCION_CARRO_TRES);
    for (const a of Object.values(tres)) expect(a.disponible).toBe(true);
    expect(tres.espejo!.activa).toBe(true);
    expect(tres.modoTecnico!.activa).toBe(false);
    const faltante = de(SELECCION_CARRO_FALTANTE);
    expect(faltante.duplicarVolteado!.disponible).toBe(false);
    expect(faltante.guardarComoPieza!.disponible).toBe(false);
    const todo = seleccionTodo(CARRO_EJEMPLO);
    expect(Object.fromEntries(f10De(accionesTallerPara(todo, CARRO_EJEMPLO, CATALOGO_EJEMPLO, ctx)).map((a) => [a.id, a.motivo]))).toMatchObject({ elegirTodo: 'Ya está todo elegido.' });
    expect(accionesSinSeleccion(grafoVacio(), CATALOGO_EJEMPLO, ctx)[0]!.motivo).toBe('No hay piezas que elegir.');
  });
});

describe('Volteado (BL-P8 Simetria.md)', () => {
  it('lo que cruza X = 0 no tiene otro lado', () => {
    const g = structuredClone(CARRO_EJEMPLO);
    g.piezas.push({ uid: 'c0', tipo: 'bloque', posicion: [0, 0.75, 0], rotacion: [0, 0, 0], enGrilla: true });
    expect(motivoNoVolteado(g, ['c0'])).toMatch(/X = 0/);
    expect(motivoNoVolteado(g, ['c0', 'b1'])).toBeNull();
    expect(motivoNoVolteado(g, ['b1'], () => true)).toMatch(/X = 0/);
    expect(motivoNoVolteado(g, [])).not.toBeNull();
  });
});

describe('selección amplia: Todo y Por caja (D-93)', () => {
  it('Todo da varias con todas, en el orden del grafo; una sola da pieza, ninguna nada', () => {
    const t = seleccionTodo(CARRO_EJEMPLO);
    expect(t).toEqual({ tipo: 'varias', piezas: CARRO_EJEMPLO.piezas.map((p) => p.uid) });
    expect(seleccionTodo(grafoVacio())).toEqual({ tipo: 'nada' });
    expect(seleccionDeLista(CARRO_EJEMPLO, ['m1', 'zz', 'm1'])).toEqual({ tipo: 'pieza', pieza: 'm1' });
  });

  it('la caja en el mundo elige por centro sin medidas, y lo que toca con ellas', () => {
    expect(SELECCION_CAJA_DELANTERA_F10).toEqual({ tipo: 'varias', piezas: ['b1', 'b2', 'r1', 'r2'] });
    expect(seleccionPorCaja({ ...CAJA_DELANTERA_F10, desde: [1, 0, 0.25] }, CARRO_EJEMPLO)).toEqual({ tipo: 'nada' });
    // con la media medida de las piezas, una caja fina en z = 0,3 toca lo de adelante (de 0,25 a 0,75 m) sin encerrar su centro (0,5)
    const fina = { marco: 'mundo' as const, desde: [-1, 0, 0.3] as [number, number, number], hasta: [1, 1, 0.3] as [number, number, number] };
    expect(seleccionPorCaja(fina, CARRO_EJEMPLO)).toEqual({ tipo: 'nada' });
    expect(seleccionPorCaja({ ...fina, medio: () => [0.25, 0.25, 0.25] }, CARRO_EJEMPLO)).toEqual({ tipo: 'varias', piezas: ['b1', 'b2', 'r1', 'r2'] });
  });

  it('la caja en pantalla usa la proyección o el rectángulo de la pieza, y suma a lo elegido', () => {
    const proyectar = (p: [number, number, number]) => (p[2] < 0 ? null : ([100 * p[0], 100 * p[1]] as [number, number]));
    const caja = { marco: 'pantalla' as const, desde: [0, 0] as [number, number], hasta: [100, 100] as [number, number], proyectar };
    expect(seleccionPorCaja(caja, CARRO_EJEMPLO)).toEqual({ tipo: 'varias', piezas: ['b1', 'b3', 'r1', 'e1'] });
    expect(seleccionPorCaja({ ...caja, rectangulo: (p) => (p.uid === 'm1' ? [-50, 0, 10, 10] : null) }, CARRO_EJEMPLO)).toEqual({ tipo: 'pieza', pieza: 'm1' });
    expect(seleccionPorCaja(caja, CARRO_EJEMPLO, { tipo: 'pieza', pieza: 'm1' })).toEqual({ tipo: 'varias', piezas: ['b1', 'b3', 'r1', 'm1', 'e1'] });
  });

  it('una pieza soldada arrastra a su grupo', () => {
    const g = structuredClone(CARRO_EJEMPLO);
    for (const p of g.piezas) if (p.uid === 'b1' || p.uid === 'b5') p.soldadura = 's1';
    expect(seleccionPorCaja(CAJA_DELANTERA_F10, g)).toEqual({ tipo: 'varias', piezas: ['b1', 'b2', 'b5', 'r1', 'r2'] });
  });
});
