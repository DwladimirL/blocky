// F16 · BL-T16-CONTRATOS: `conectores.ts` (D-137 a D-140): la tabla de parejas entera, los validadores y las medidas de la cuadrícula y del imán.
import { describe, expect, it } from 'vitest';
import {
  CLASES_CONECTOR,
  erroresDeConectores,
  GIRO_MANO_GRADOS,
  IMAN_AGARRA_M,
  IMAN_AGARRA_MAX_M,
  IMAN_SUELTA_M,
  MOTIVOS_NO_ENCAJA,
  parejaDeConectores,
  parejaUnidaBienFormada,
  PASO_CUADRICULA_FINO_M,
  PASO_CUADRICULA_M,
  radiosIman,
  type ClaseConector,
  type Conector,
} from '../../../src/contratos/conectores';
import { CATALOGO_EJEMPLO, CONECTOR_AGUJERO_EJEMPLO, CONECTOR_BASE_EJEMPLO, CONECTOR_BOTON_EJEMPLO, CONECTOR_EJE_EJEMPLO, CONECTOR_EJE_GRUESO_EJEMPLO, CONECTOR_PASADOR_EJEMPLO } from '../../../src/contratos/ejemplos';
import { erroresDePieza } from '../../../src/contratos/catalogo';

const EJEMPLOS = [CONECTOR_BOTON_EJEMPLO, CONECTOR_BASE_EJEMPLO, CONECTOR_AGUJERO_EJEMPLO, CONECTOR_EJE_EJEMPLO, CONECTOR_PASADOR_EJEMPLO];

describe('tabla de parejas (D-138)', () => {
  // [en la mano][puesta] → unión, o el código de por qué no. Las filas y columnas del pistón y el cilindro son de F17 (D-151) y las de la brida, de F19 (D-173); las de F16 no cambian.
  const TABLA: Record<ClaseConector, Record<ClaseConector, string>> = {
    boton: { boton: 'fija', pasador: 'boton-y-varilla', agujero: 'boton-y-agujero', eje: 'boton-y-varilla', embolo: 'embolo-y-otro', camisa: 'camisa-y-otro', brida: 'brida-y-otro' },
    pasador: { boton: 'boton-y-varilla', pasador: 'dos-que-entran', agujero: 'fija', eje: 'dos-que-entran', embolo: 'embolo-y-otro', camisa: 'camisa-y-otro', brida: 'brida-y-otro' },
    agujero: { boton: 'boton-y-agujero', pasador: 'fija', agujero: 'dos-agujeros', eje: 'bisagra/mano', embolo: 'embolo-y-otro', camisa: 'camisa-y-otro', brida: 'brida-y-otro' },
    eje: { boton: 'boton-y-varilla', pasador: 'dos-que-entran', agujero: 'bisagra/puesta', eje: 'dos-que-entran', embolo: 'embolo-y-otro', camisa: 'camisa-y-otro', brida: 'brida-y-otro' },
    embolo: { boton: 'embolo-y-otro', pasador: 'embolo-y-otro', agujero: 'embolo-y-otro', eje: 'embolo-y-otro', embolo: 'embolo-y-otro', camisa: 'corredera/puesta', brida: 'brida-y-otro' },
    camisa: { boton: 'camisa-y-otro', pasador: 'camisa-y-otro', agujero: 'camisa-y-otro', eje: 'camisa-y-otro', embolo: 'corredera/mano', camisa: 'camisa-y-otro', brida: 'brida-y-otro' },
    brida: { boton: 'brida-y-otro', pasador: 'brida-y-otro', agujero: 'brida-y-otro', eje: 'brida-y-otro', embolo: 'brida-y-otro', camisa: 'brida-y-otro', brida: 'fija' },
  };
  for (const mano of CLASES_CONECTOR) {
    for (const puesta of CLASES_CONECTOR) {
      it(`${mano} con ${puesta} → ${TABLA[mano][puesta]}`, () => {
        const r = parejaDeConectores({ clase: mano, radioM: 0.03 }, { clase: puesta, radioM: 0.03 });
        expect(r.encaja ? (r.union === 'bisagra' ? `bisagra/${r.giraEn}` : r.union === 'corredera' ? `corredera/${r.deslizaEn}` : r.union) : r.codigo).toBe(TABLA[mano][puesta]);
        if (!r.encaja && r.codigo !== 'muy-grueso') expect(r.motivo).toBe(MOTIVOS_NO_ENCAJA[r.codigo]);
      });
    }
  }
  it('lo que entra no puede ser más grueso que el agujero, en los dos sentidos; igual de grueso sí', () => {
    const motivo = 'el eje es más grueso que el agujero';
    expect(parejaDeConectores(CONECTOR_EJE_GRUESO_EJEMPLO, CONECTOR_AGUJERO_EJEMPLO)).toEqual({ encaja: false, codigo: 'muy-grueso', motivo, medidasMm: [100, 80] });
    expect(parejaDeConectores(CONECTOR_AGUJERO_EJEMPLO, CONECTOR_EJE_GRUESO_EJEMPLO)).toEqual({ encaja: false, codigo: 'muy-grueso', motivo, medidasMm: [100, 80] });
    expect(parejaDeConectores({ clase: 'pasador', radioM: 0.05 }, CONECTOR_AGUJERO_EJEMPLO)).toMatchObject({ motivo: 'el pasador es más grueso que el agujero' });
    expect(parejaDeConectores({ clase: 'eje', radioM: 0.04 }, CONECTOR_AGUJERO_EJEMPLO).encaja).toBe(true);
  });
  it('botón y base encajan sin mirar su ancho', () => {
    expect(parejaDeConectores(CONECTOR_BOTON_EJEMPLO, { ...CONECTOR_BASE_EJEMPLO, radioM: 0.01 })).toEqual({ encaja: true, union: 'fija' });
  });
});

describe('validar conectores', () => {
  it('los de ejemplo valen, y una definición puede traerlos', () => {
    expect(erroresDeConectores(EJEMPLOS)).toEqual([]);
    const pieza = CATALOGO_EJEMPLO.piezas[0]!;
    expect(erroresDePieza({ ...pieza, conectores: EJEMPLOS })).toEqual(erroresDePieza(pieza));
    expect(erroresDePieza({ ...pieza, conectores: [CONECTOR_EJE_EJEMPLO, CONECTOR_EJE_EJEMPLO] })).toContain('el conector «eje» está repetido');
  });
  const ROTOS: [string, Partial<Record<keyof Conector, unknown>>][] = [
    ['id vacío', { id: '' }],
    ['id con espacios', { id: 'mi eje' }],
    ['clase desconocida', { clase: 'iman' }],
    ['un eje hembra', { sexo: 'hembra' }],
    ['posición sin números', { posicion: [0, NaN, 0] }],
    ['eje no unitario', { eje: [2, 0, 0] }],
    ['radio 0', { radioM: 0 }],
    ['largo infinito', { largoM: Infinity }],
    ['punto libre', { punto: 'libre' }],
  ];
  it.each(ROTOS)('%s: un error', (_n, cambio) => {
    expect(erroresDeConectores([{ ...CONECTOR_EJE_EJEMPLO, ...cambio } as Conector])).toHaveLength(1);
  });
});

describe('Union.conector', () => {
  const a = { pieza: 'p1', punto: 'x+' };
  const b = { pieza: 'p2', punto: 'agujero-1+' };
  const eje = { id: 'eje', clase: 'eje' };
  const agujero = { id: 'agujero-1', clase: 'agujero' };
  it('vale si la pareja da el tipo de la unión', () => {
    expect(parejaUnidaBienFormada({ a: eje, b: agujero }, { tipo: 'bisagra', a, b })).toBe(true);
    expect(parejaUnidaBienFormada({ a: { id: 'pasador', clase: 'pasador' }, b: agujero }, { tipo: 'fija', a, b })).toBe(true);
  });
  it('no vale con otro tipo de unión, una pareja imposible, un extremo libre o datos rotos', () => {
    const bisagra = { tipo: 'bisagra' as const, a, b };
    expect(parejaUnidaBienFormada({ a: eje, b: agujero }, { tipo: 'fija', a, b })).toBe(false);
    expect(parejaUnidaBienFormada({ a: agujero, b: agujero }, bisagra)).toBe(false);
    expect(parejaUnidaBienFormada({ a: eje, b: agujero }, { ...bisagra, b: { pieza: 'p2', punto: 'libre' } })).toBe(false);
    for (const x of [null, 'eje', [], {}, { a: eje }, { a: eje, b: { id: 7, clase: 'agujero' } }, { a: eje, b: { id: 'x', clase: '__proto__' } }]) expect(parejaUnidaBienFormada(x, bisagra)).toBe(false);
  });
});

describe('cuadrícula e imán', () => {
  it('el paso fino divide exacto al de botones, a la viga (0,2 m) y a la celda (0,5 m)', () => {
    for (const m of [PASO_CUADRICULA_M, 0.2, 0.5]) expect(m / PASO_CUADRICULA_FINO_M).toBeCloseTo(Math.round(m / PASO_CUADRICULA_FINO_M), 9);
    expect(0.5 / PASO_CUADRICULA_M).toBe(4);
  });
  it('agarra a 0,12 m o 28 px, lo mayor, hasta 0,25 m, y siempre suelta más lejos', () => {
    expect(radiosIman(0.001)).toEqual({ agarraM: IMAN_AGARRA_M, sueltaM: IMAN_SUELTA_M });
    expect(radiosIman(0.005).agarraM).toBeCloseTo(0.14, 9);
    expect(radiosIman(1).agarraM).toBe(IMAN_AGARRA_MAX_M);
    for (const m of [0, 0.004, 0.02, NaN, Infinity]) expect(radiosIman(m).sueltaM).toBeGreaterThan(radiosIman(m).agarraM);
  });
  it('gira 90° con conector o cuadrícula y 15° en superficie suelta', () => {
    expect(GIRO_MANO_GRADOS).toEqual({ conector: 90, cuadricula: 90, superficie: 15 });
  });
});
