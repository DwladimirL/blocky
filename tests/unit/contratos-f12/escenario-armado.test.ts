// F12 · BL-T12-CONTRATOS: `EscenarioArmadoGuardado` v1 y `leerEscenarioArmado` puro (D-105), con PA-22 c (varios con nombre por terreno, .json de ida y vuelta).
import { describe, expect, it } from 'vitest';
import {
  BASE_ESCENARIOS,
  ELEMENTOS_ESCENARIO_MAX,
  escenarioArmadoVacio,
  escenariosDeTerreno,
  FORMATO_ESCENARIO,
  leerEscenarioArmado,
  NOMBRE_ESCENARIO_MAX,
  nombreEscenarioLibre,
  VERSION_ESCENARIO,
} from '../../../src/contratos/escenario-armado';
import { BASE_VIAS } from '../../../src/rieles/almacen';
import {
  CAJA_SUELTA_EJEMPLO,
  ESCENARIO_ARMADO_CON_FALLOS_EJEMPLO,
  ESCENARIO_ARMADO_EJEMPLO,
  ESCENARIO_ARMADO_VACIO_EJEMPLO,
} from '../../../src/contratos/ejemplos/f12';

const json = (x: unknown) => JSON.stringify(x);

describe('escenario armado guardado (D-105)', () => {
  it('formato, versión y base de datos propios, aparte de las vías', () => {
    expect(FORMATO_ESCENARIO).toBe('blocky.escenario');
    expect(VERSION_ESCENARIO).toBe(1);
    expect(BASE_ESCENARIOS).toBe('blocky-escenarios');
    expect(BASE_ESCENARIOS).not.toBe(BASE_VIAS);
  });
  it('exportar a .json e importar devuelve lo mismo, sin descartes', () => {
    const r = leerEscenarioArmado(json(ESCENARIO_ARMADO_EJEMPLO));
    expect(r).toEqual({ ok: true, escenario: ESCENARIO_ARMADO_EJEMPLO, descartados: [] });
    expect(leerEscenarioArmado(JSON.parse(json(ESCENARIO_ARMADO_EJEMPLO)))).toEqual(r);
  });
  it('devuelve una copia: cambiarla no toca la entrada', () => {
    const r = leerEscenarioArmado(ESCENARIO_ARMADO_EJEMPLO);
    if (!r.ok) throw new Error(r.motivo);
    r.escenario.elementos[0]!.posicion[0] = 99;
    expect(ESCENARIO_ARMADO_EJEMPLO.elementos[0]!.posicion[0]).toBe(2);
  });
  it('lo mal armado se descarta con su motivo y el resto carga', () => {
    const r = leerEscenarioArmado(json(ESCENARIO_ARMADO_CON_FALLOS_EJEMPLO));
    if (!r.ok) throw new Error(r.motivo);
    expect(r.escenario.elementos.map((e) => e.id)).toEqual([CAJA_SUELTA_EJEMPLO.id]);
    expect(r.descartados).toEqual([
      { indice: 0, id: 'sin-masa', motivo: 'masa no positiva' },
      { indice: 1, id: 'un-punto', motivo: 'recorrido de menos de dos puntos' },
      { indice: 2, id: 'cinta-rota', motivo: 'velocidad de la cinta no numérica' },
      { indice: 3, id: 'rampa-del-terreno', motivo: 'el tipo rampa es del terreno, no se arma' },
      { indice: 5, id: CAJA_SUELTA_EJEMPLO.id, motivo: 'id repetido' },
    ]);
  });
  it('un elemento sin id se descarta sin id', () => {
    const r = leerEscenarioArmado({ ...ESCENARIO_ARMADO_EJEMPLO, elementos: [42] });
    expect(r.ok && r.descartados).toEqual([{ indice: 0, motivo: 'no es un elemento' }]);
  });
  it(`más de ${ELEMENTOS_ESCENARIO_MAX} elementos: carga el tope y avisa del resto`, () => {
    const muchos = Array.from({ length: ELEMENTOS_ESCENARIO_MAX + 3 }, (_, i) => ({ ...CAJA_SUELTA_EJEMPLO, id: `c${i}` }));
    const r = leerEscenarioArmado({ ...ESCENARIO_ARMADO_EJEMPLO, elementos: muchos });
    if (!r.ok) throw new Error(r.motivo);
    expect(r.escenario.elementos).toHaveLength(ELEMENTOS_ESCENARIO_MAX);
    expect(r.descartados).toHaveLength(3);
  });
  it('lo que no es un escenario no carga, con su motivo', () => {
    const casos: [unknown, string][] = [
      ['{no', 'el archivo no es JSON'],
      [{ ...ESCENARIO_ARMADO_EJEMPLO, formato: 'blocky.via' }, 'el archivo no es un escenario de Blocky'],
      [null, 'el archivo no es un escenario de Blocky'],
      [{ ...ESCENARIO_ARMADO_EJEMPLO, version: 2 }, 'el escenario es de una versión más nueva (2) que la del juego (1)'],
      [{ ...ESCENARIO_ARMADO_EJEMPLO, version: undefined }, 'el escenario no dice su versión'],
      [{ ...ESCENARIO_ARMADO_EJEMPLO, id: '' }, 'el escenario no tiene id'],
      [{ ...ESCENARIO_ARMADO_EJEMPLO, base: undefined }, 'el escenario no dice su terreno'],
      [{ ...ESCENARIO_ARMADO_EJEMPLO, nombre: '  ' }, 'el nombre está vacío'],
      [{ ...ESCENARIO_ARMADO_EJEMPLO, nombre: 'x'.repeat(NOMBRE_ESCENARIO_MAX + 1) }, `el nombre pasa de ${NOMBRE_ESCENARIO_MAX} caracteres`],
      [{ ...ESCENARIO_ARMADO_EJEMPLO, creado: 5 }, 'las fechas del escenario no son texto'],
      [{ ...ESCENARIO_ARMADO_EJEMPLO, elementos: {} }, 'el escenario no trae su lista de elementos'],
    ];
    for (const [datos, motivo] of casos) expect(leerEscenarioArmado(datos)).toEqual({ ok: false, motivo });
  });
  it('al importar en un terreno, uno de otro terreno no carga', () => {
    expect(leerEscenarioArmado(ESCENARIO_ARMADO_EJEMPLO, 'ejemplo').ok).toBe(true);
    expect(leerEscenarioArmado(ESCENARIO_ARMADO_EJEMPLO, 'lomas')).toEqual({ ok: false, motivo: 'el escenario es de otro terreno (ejemplo)' });
  });
});

describe('varios escenarios con nombre por terreno (PA-22 c)', () => {
  const otroTerreno = { ...ESCENARIO_ARMADO_EJEMPLO, id: 'esc-lomas', base: 'lomas', nombre: 'Cinta y empujador' };
  const lista = [ESCENARIO_ARMADO_VACIO_EJEMPLO, otroTerreno, ESCENARIO_ARMADO_EJEMPLO];
  it('el id no depende del terreno: dos del mismo terreno conviven', () => {
    expect(ESCENARIO_ARMADO_EJEMPLO.base).toBe(ESCENARIO_ARMADO_VACIO_EJEMPLO.base);
    expect(ESCENARIO_ARMADO_EJEMPLO.id).not.toBe(ESCENARIO_ARMADO_VACIO_EJEMPLO.id);
  });
  it('«Mis escenarios» de un terreno: solo los suyos, del más reciente al más viejo', () => {
    expect(escenariosDeTerreno(lista, 'ejemplo').map((e) => e.id)).toEqual(['esc-ejemplo-1', 'esc-ejemplo-2']);
    expect(escenariosDeTerreno(lista, 'lomas').map((e) => e.id)).toEqual(['esc-lomas']);
    expect(escenariosDeTerreno(lista, 'banco')).toEqual([]);
  });
  it('nombre libre al importar o duplicar: suma (2), (3)… solo dentro del terreno', () => {
    expect(nombreEscenarioLibre(lista, 'ejemplo', 'Nuevo')).toBe('Nuevo');
    expect(nombreEscenarioLibre(lista, 'ejemplo', ' Vacío ')).toBe('Vacío (2)');
    expect(nombreEscenarioLibre([...lista, { base: 'ejemplo', nombre: 'Vacío (2)' }], 'ejemplo', 'Vacío')).toBe('Vacío (3)');
    expect(nombreEscenarioLibre(lista, 'banco', 'Vacío')).toBe('Vacío');
    const largo = 'x'.repeat(NOMBRE_ESCENARIO_MAX);
    const libre = nombreEscenarioLibre([{ base: 'ejemplo', nombre: largo }], 'ejemplo', largo);
    expect(libre.length).toBe(NOMBRE_ESCENARIO_MAX);
    expect(libre.endsWith(' (2)')).toBe(true);
  });
  it('un escenario vacío nuevo se lee bien', () => {
    const v = escenarioArmadoVacio('esc-nuevo', 'ejemplo', ' Mi pista ', '2026-12-18T18:00:00.000-08:00');
    expect(v.nombre).toBe('Mi pista');
    expect(leerEscenarioArmado(json(v))).toEqual({ ok: true, escenario: v, descartados: [] });
  });
});
