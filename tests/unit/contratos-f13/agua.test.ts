// F13 · BL-T13-CONTRATOS: el elemento `agua` del mundo (D-114, D-119) y la forma de la estimación de flotación.
import { describe, expect, it } from 'vitest';
import type { ElementoMundo, FlotacionVehiculo } from '../../../src/contratos/mundo';
import { DENSIDAD_AGUA_KGM3, densidadFluido, dentroDeAguaXZ, elementoBienFormado } from '../../../src/contratos/mundo';
import { AGUA_LAGO_EJEMPLO, AGUA_MAR_EJEMPLO, ESCENARIO_MAR_EJEMPLO } from '../../../src/contratos/ejemplos/f13';

const con = (cambio: Partial<ElementoMundo>): ElementoMundo => ({ ...AGUA_MAR_EJEMPLO, ...cambio });
const motivo = (e: unknown) => {
  const r = elementoBienFormado(e);
  return r.ok ? null : r.motivo;
};

describe('elemento agua (D-114)', () => {
  it('el agua del Mar y la del Lago son válidas; el Lago usa 1 000 kg/m³', () => {
    expect(elementoBienFormado(AGUA_MAR_EJEMPLO)).toEqual({ ok: true });
    expect(elementoBienFormado(AGUA_LAGO_EJEMPLO)).toEqual({ ok: true });
    expect(densidadFluido(AGUA_LAGO_EJEMPLO)).toBe(DENSIDAD_AGUA_KGM3);
    expect(DENSIDAD_AGUA_KGM3).toBe(1000);
    expect(densidadFluido(AGUA_MAR_EJEMPLO)).toBe(1025);
  });
  it('todo el terreno «Mar» de ejemplo es válido', () => {
    for (const e of ESCENARIO_MAR_EJEMPLO.geometria) expect([e.id, elementoBienFormado(e)]).toEqual([e.id, { ok: true }]);
  });
  it('casos malos: sin agua, nivel fuera de la caja, densidad fuera de rango, oleaje no booleano, girada', () => {
    expect(motivo(con({ agua: undefined }))).toMatch(/nivel/);
    expect(motivo(con({ agua: { nivelM: Number.NaN } }))).toMatch(/nivel/);
    expect(motivo(con({ agua: { nivelM: 0.5 } }))).toMatch(/fuera de su caja/);
    expect(motivo(con({ agua: { nivelM: -10.5 } }))).toMatch(/fuera de su caja/);
    expect(motivo(con({ agua: { nivelM: 0, densidadKgM3: 13000 } }))).toMatch(/densidad/);
    expect(motivo(con({ agua: { nivelM: 0, densidadKgM3: 0 } }))).toMatch(/densidad/);
    expect(motivo(con({ agua: { nivelM: 0, conOleaje: 'sí' as unknown as boolean } }))).toMatch(/oleaje/);
    expect(motivo(con({ rotacion: [0, 15, 0] }))).toMatch(/girada/);
  });
  it('el nivel puede estar justo en el fondo o en el techo de la caja', () => {
    expect(elementoBienFormado(con({ agua: { nivelM: -10 } }))).toEqual({ ok: true });
    expect(elementoBienFormado(con({ agua: { nivelM: 0 } }))).toEqual({ ok: true });
  });
  it('dentroDeAguaXZ mira la planta de la caja', () => {
    expect(dentroDeAguaXZ(AGUA_LAGO_EJEMPLO, 0, 40)).toBe(true);
    expect(dentroDeAguaXZ(AGUA_LAGO_EJEMPLO, 30, 70)).toBe(true);
    expect(dentroDeAguaXZ(AGUA_LAGO_EJEMPLO, 30.1, 40)).toBe(false);
    expect(dentroDeAguaXZ(AGUA_LAGO_EJEMPLO, 0, 9)).toBe(false);
  });
  it('la estimación de flotación lleva cifras con unidad y «—» con motivo', () => {
    const f: FlotacionVehiculo = {
      vehiculo: {
        flota: true,
        masaAFlote: { nombre: 'Masa a flote', valor: 1000, unidad: 'kg', estimada: true, queLaMueve: 'La sube más volumen; la baja un fluido menos denso.', decimales: 0 },
        calado: { nombre: 'Calado', valor: 0.3, unidad: 'm', estimada: true, queLaMueve: 'Lo sube más masa; lo baja más volumen.', decimales: 2 },
      },
      piezas: [
        {
          pieza: 'c1',
          flota: null,
          masaAFlote: { nombre: 'Masa a flote', valor: null, unidad: 'kg', estimada: true, queLaMueve: '—', motivo: 'sin material', decimales: 0 },
          calado: { nombre: 'Calado', valor: null, unidad: 'm', estimada: true, queLaMueve: '—', motivo: 'sin material', decimales: 2 },
          motivo: 'sin material',
        },
      ],
    };
    expect(f.vehiculo.masaAFlote.unidad).toBe('kg');
    expect(f.vehiculo.calado.unidad).toBe('m');
    expect(f.piezas[0]!.calado.valor).toBeNull();
  });
});
