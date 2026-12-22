// BL-T15-GRABAR: el contrato `src/contratos/repeticion.ts`: órdenes, cámaras y estado bien y mal armados, y lo que promete a los mandos.
import { describe, expect, it } from 'vitest';
import {
  camaraRepeticionBienFormada,
  esVelocidadRepeticion,
  estadoRepeticionBienFormado,
  mismaCamara,
  ordenRepeticionBienFormada,
  repeticionCaducada,
  SIN_PRUEBA_QUE_REPETIR,
  type EstadoRepeticion,
} from '../../../src/contratos/repeticion';

const ESTADO: EstadoRepeticion = {
  disponible: { ok: true },
  fallo: null,
  abiertaDesde: 'prueba',
  duracionS: 10,
  muestrasPorSegundo: 60,
  instanteS: 4,
  velocidad: 0.5,
  enMarcha: true,
  alFinal: false,
  camara: { tipo: 'pieza', pieza: 'c1' },
  camaras: [{ tipo: 'libre' }, { tipo: 'persecucion' }, { tipo: 'pieza', pieza: 'c1' }],
  marcas: [
    { tipo: 'se-abollo', instanteS: 2, piezas: ['b1'], nombres: ['Frente'] },
    { tipo: 'reaparicion', instanteS: 5, piezas: [], nombres: [] },
  ],
  lectura: { velocidadKmh: 12, altitudM: 0.4 },
};

describe('contrato de la repetición', () => {
  it('acepta las órdenes de D-132 y dice por qué rechaza las demás', () => {
    for (const o of [
      { orden: 'abrir', desde: 'taller' },
      { orden: 'cerrar' },
      { orden: 'reproducir' },
      { orden: 'pausar' },
      { orden: 'ir-a', instanteS: 3.2 },
      { orden: 'saltar', segundos: -0.5 },
      { orden: 'saltar-muestras', muestras: 1 },
      { orden: 'velocidad', velocidad: 0.25 },
      { orden: 'camara', camara: { tipo: 'persecucion' } },
    ])
      expect(ordenRepeticionBienFormada(o)).toEqual({ ok: true });
    for (const o of [null, {}, { orden: 'abrir' }, { orden: 'ir-a', instanteS: NaN }, { orden: 'saltar-muestras', muestras: 0.5 }, { orden: 'velocidad', velocidad: 2 }, { orden: 'camara', camara: { tipo: 'pieza' } }]) {
      const r = ordenRepeticionBienFormada(o);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.motivo.length).toBeGreaterThan(0);
    }
  });

  it('los motivos del taller, con su texto', () => {
    expect(SIN_PRUEBA_QUE_REPETIR).toMatchObject({ ok: false, motivo: 'sin-prueba' });
    expect(repeticionCaducada('abrir Mundo')).toEqual({ ok: false, motivo: 'caducada', texto: 'Ya no está: se borró al abrir Mundo. Prueba de nuevo.' });
  });

  it('velocidades y cámaras', () => {
    expect([1, 0.5, 0.25, 2, '1'].map(esVelocidadRepeticion)).toEqual([true, true, true, false, false]);
    expect(camaraRepeticionBienFormada({ tipo: 'dron' }).ok).toBe(false);
    expect(mismaCamara({ tipo: 'pieza', pieza: 'a' }, { tipo: 'pieza', pieza: 'a' })).toBe(true);
    expect(mismaCamara({ tipo: 'pieza', pieza: 'a' }, { tipo: 'pieza', pieza: 'b' })).toBe(false);
  });

  it('el estado: instante y marcas dentro de lo grabado, cámara entre las que hay y motivo si no está disponible', () => {
    expect(estadoRepeticionBienFormado(ESTADO)).toEqual({ ok: true });
    const mal: Partial<EstadoRepeticion>[] = [
      { instanteS: 11 },
      { duracionS: 12 },
      { abiertaDesde: null },
      { lectura: null },
      { camara: { tipo: 'pieza', pieza: 'otra' } },
      { marcas: [...ESTADO.marcas].reverse() },
      { marcas: [{ tipo: 'se-solto', instanteS: 1, piezas: [], nombres: [] }] },
      { marcas: [{ tipo: 'se-solto', instanteS: 1, piezas: ['b1'], nombres: [] }] },
      { disponible: { ok: false, motivo: 'no-cabe', texto: '' } },
    ];
    for (const m of mal) expect(estadoRepeticionBienFormado({ ...ESTADO, ...m }).ok).toBe(false);
  });
});
