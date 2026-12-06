// F10 · BL-T10-PASOS: los pasos de lo unido y de varias en el contrato `seleccion` (`Gizmo.md` G2): tamaño, giro y mover, el acotado del paso de mover
// y las filas de pasos de «Más» en `accionesPara`.
import { describe, expect, it } from 'vitest';
import type { AccionSeleccion, Seleccion } from '../../../src/contratos/seleccion';
import {
  acotarPasoMoverM,
  accionesPara,
  FACTORES_ESCALA,
  gizmoEnReposo,
  PASO_GIZMO_M,
  PASO_MOVER_GRUPO_MAX_M,
  PASO_MOVER_GRUPO_MIN_M,
  PASO_MOVER_GRUPO_POR_DEFECTO_M,
  PASOS_GIRO_GRUPO,
  PASOS_MOVER_GRUPO_M,
} from '../../../src/contratos/seleccion';
import {
  CARRO_ESFUERZO_EJEMPLO,
  SELECCION_BIELA_BLOQUE,
  SELECCION_BIELA_PUNTO,
  SELECCION_BIELA_VARIAS_SOLDAR,
  SELECCION_BIELA_VARIAS_UNIR,
  SELECCION_CARRO_GRUPO,
  SELECCION_CARRO_TRES,
} from '../../../src/contratos/ejemplos';
import { PASO_MOVER_LIBRE_EJEMPLO } from '../../../src/contratos/ejemplos/seleccion';
import * as grupo from '../../../src/editor/grupo';
import { bielaManivela } from '../../../src/editor/ejemplos-mecanismos';
import { def } from '../actuadores/ayudas';

const BIELA = bielaManivela(def);
const PASOS = ['tamano', 'pasoGiro', 'pasoMover'];
const filas = (a: AccionSeleccion[]) => a.filter((x) => PASOS.includes(x.id));

describe('contrato · pasos de lo unido y de varias', () => {
  it('las constantes: tamaño ×½ … ×2, giro 1–90°, mover 0,1 · 0,25 · 0,5 · 1 m, libre 0,01–10 m, por defecto la celda', () => {
    expect(FACTORES_ESCALA).toEqual([0.5, 0.9, 1.1, 2]);
    expect(PASOS_GIRO_GRUPO).toEqual([1, 5, 15, 45, 90]);
    expect(PASOS_MOVER_GRUPO_M).toEqual([0.1, 0.25, 0.5, 1]);
    expect([PASO_MOVER_GRUPO_MIN_M, PASO_MOVER_GRUPO_MAX_M]).toEqual([0.01, 10]);
    expect(PASO_MOVER_GRUPO_POR_DEFECTO_M).toBe(0.5);
    expect(PASO_MOVER_GRUPO_POR_DEFECTO_M).toBe(PASO_GIZMO_M);
  });

  it('el editor no duplica las constantes: `src/editor/grupo.ts` reexporta las del contrato', () => {
    expect(grupo.FACTORES_ESCALA).toBe(FACTORES_ESCALA);
    expect(grupo.PASOS_GIRO_GRUPO).toBe(PASOS_GIRO_GRUPO);
    expect(grupo.PASOS_GRUPO_M).toBe(PASOS_MOVER_GRUPO_M);
  });

  it('acotarPasoMoverM: 0, negativo y 0,004 dan el mínimo; 12 da el máximo; acepta coma; redondea a 0,01; sin número, null', () => {
    expect(acotarPasoMoverM(0)).toBe(0.01);
    expect(acotarPasoMoverM(-3)).toBe(0.01);
    expect(acotarPasoMoverM(0.004)).toBe(0.01);
    expect(acotarPasoMoverM(12)).toBe(10);
    expect(acotarPasoMoverM('0,25')).toBe(0.25);
    expect(acotarPasoMoverM(' 0.5 ')).toBe(0.5);
    expect(acotarPasoMoverM(1.234)).toBe(1.23);
    expect(acotarPasoMoverM(PASO_MOVER_LIBRE_EJEMPLO.escrito)).toBe(PASO_MOVER_LIBRE_EJEMPLO.m);
    expect(acotarPasoMoverM('')).toBeNull();
    expect(acotarPasoMoverM('abc')).toBeNull();
    expect(acotarPasoMoverM(Number.NaN)).toBeNull();
    expect(acotarPasoMoverM(Number.POSITIVE_INFINITY)).toBeNull();
  });

  it('accionesPara: lo unido y varias traen Tamaño · Giro de a · Mover de a al final de «Más»', () => {
    for (const s of [SELECCION_BIELA_VARIAS_UNIR, SELECCION_BIELA_VARIAS_SOLDAR]) {
      const a = accionesPara(s, BIELA, def);
      expect(filas(a).map((x) => [x.id, x.etiqueta, x.lugar, x.disponible])).toEqual([
        ['tamano', 'Tamaño', 'mas', true],
        ['pasoGiro', 'Giro de a', 'mas', true],
        ['pasoMover', 'Mover de a', 'mas', true],
      ]);
      expect(a.slice(-3).map((x) => x.id)).toEqual(PASOS);
    }
  });

  it('accionesPara: con una pieza faltante, Tamaño sale apagado con su motivo y los pasos siguen', () => {
    const conZ1: Seleccion = { tipo: 'varias', piezas: ['b1', 'z1'] };
    for (const s of [SELECCION_CARRO_GRUPO, SELECCION_CARRO_TRES, conZ1]) {
      const a = filas(accionesPara(s, CARRO_ESFUERZO_EJEMPLO, def));
      expect(a.map((x) => x.id)).toEqual(PASOS);
      const tam = a.find((x) => x.id === 'tamano')!;
      const conFaltante = s === conZ1;
      expect(tam.disponible).toBe(!conFaltante);
      if (conFaltante) expect(tam.motivo).toMatch(/catálogo/);
      expect(a.find((x) => x.id === 'pasoMover')!.disponible).toBe(true);
    }
  });

  it('accionesPara: una pieza y un punto no tienen filas de pasos (sus pasos son fijos)', () => {
    expect(filas(accionesPara(SELECCION_BIELA_BLOQUE, BIELA, def))).toEqual([]);
    expect(filas(accionesPara(SELECCION_BIELA_PUNTO, BIELA, def))).toEqual([]);
  });

  it('EstadoGizmo.pasoM del grupo: por defecto 0,5 m; toma el elegido acotado; la pieza sigue en 0,5 m', () => {
    const piv = { posicion: [0, 0, 0] as [number, number, number], orientacionGrados: [0, 0, 0] as [number, number, number] };
    expect(gizmoEnReposo(SELECCION_BIELA_VARIAS_UNIR, BIELA, def, piv)!.pasoM).toBe(0.5);
    expect(gizmoEnReposo(SELECCION_BIELA_VARIAS_UNIR, BIELA, def, piv, { pasoGrupoM: 0.25 })!.pasoM).toBe(0.25);
    expect(gizmoEnReposo(SELECCION_BIELA_VARIAS_UNIR, BIELA, def, piv, { pasoGrupoM: 50 })!.pasoM).toBe(10);
    expect(gizmoEnReposo(SELECCION_BIELA_BLOQUE, BIELA, def, piv, { pasoGrupoM: 0.25 })!.pasoM).toBe(0.5);
  });
});
