// BL-MJ-8 · contrato `desafios`: validadores puros, ejemplos y los cinco retos bien armados.
import { describe, expect, it } from 'vitest';
import { cumple, erroresDeDesafio, erroresDeDesafios, erroresDeProgreso, erroresDeResultado, esMejor, type ResultadoIntento } from '../../../src/contratos/desafios';
import { DESAFIO_EJEMPLO, PROGRESO_EJEMPLO, RESULTADO_FALTA_EJEMPLO, RESULTADO_LOGRADO_EJEMPLO } from '../../../src/contratos/ejemplos/desafios';
import { DESAFIOS } from '../../../src/desafios';
import { escenarioPorId } from '../../../src/mundo/escenarios';

describe('contrato desafios', () => {
  it('los ejemplos cumplen el contrato', () => {
    expect(erroresDeDesafio(DESAFIO_EJEMPLO)).toEqual([]);
    expect(erroresDeResultado(RESULTADO_FALTA_EJEMPLO)).toEqual([]);
    expect(erroresDeResultado(RESULTADO_LOGRADO_EJEMPLO)).toEqual([]);
    expect(erroresDeProgreso(PROGRESO_EJEMPLO)).toEqual([]);
  });

  it('los cinco retos cumplen el contrato y su terreno existe', () => {
    expect(erroresDeDesafios(DESAFIOS)).toEqual([]);
    for (const d of DESAFIOS) expect(escenarioPorId(d.terreno).id, d.id).toBe(d.terreno);
  });

  it('rechaza un reto sin unidad, con meta 0 o con id repetido', () => {
    const malo = { ...DESAFIO_EJEMPLO, condicion: { ...DESAFIO_EJEMPLO.condicion, unidad: '', meta: 0 } };
    const e = erroresDeDesafio(malo);
    expect(e.some((x) => x.includes('sin unidad'))).toBe(true);
    expect(e.some((x) => x.includes('mayor que 0'))).toBe(true);
    expect(erroresDeDesafios([DESAFIO_EJEMPLO, DESAFIO_EJEMPLO])).toContain('id repetido: volar-200');
  });

  it('rechaza un resultado incoherente: «Logrado» sin cifra, «—» sin motivo, unidades distintas', () => {
    const sinCifra: ResultadoIntento = { ...RESULTADO_LOGRADO_EJEMPLO, alcanzada: { ...RESULTADO_LOGRADO_EJEMPLO.alcanzada, valor: null } };
    const e = erroresDeResultado(sinCifra);
    expect(e).toContain('«Logrado» sin cifra alcanzada');
    expect(e.some((x) => x.includes('nunca 0'))).toBe(true);
    const unidades: ResultadoIntento = { ...RESULTADO_FALTA_EJEMPLO, meta: { ...RESULTADO_FALTA_EJEMPLO.meta, unidad: 'km' } };
    expect(erroresDeResultado(unidades)).toContain('unidades distintas: m y km');
  });

  it('cumple y esMejor según la comparación', () => {
    expect(cumple({ comparacion: 'al-menos', meta: 200 }, 200)).toBe(true);
    expect(cumple({ comparacion: 'al-menos', meta: 200 }, 199.9)).toBe(false);
    expect(cumple({ comparacion: 'menos-de', meta: 15 }, 15)).toBe(false);
    expect(cumple({ comparacion: 'a-lo-sumo', meta: 1 }, 1)).toBe(true);
    expect(cumple({ comparacion: 'al-menos', meta: 1 }, null)).toBe(false);
    expect(esMejor('al-menos', 150, 143)).toBe(true);
    expect(esMejor('menos-de', 12, 14)).toBe(true);
    expect(esMejor('menos-de', 16, null)).toBe(true);
  });

  it('progreso: rechaza versión desconocida y estados raros', () => {
    expect(erroresDeProgreso({ version: 2, retos: [] })).toEqual(['versión 2 desconocida']);
    expect(erroresDeProgreso({ version: 1, retos: [{ desafio: 'x', estado: 'estrellas', mejor: 1, unidad: 'm', intentos: 1 }] })).toEqual(['reto 0: estado desconocido']);
  });
});
