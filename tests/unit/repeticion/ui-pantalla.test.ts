// BL-T15-REPETICION (`Repeticion.md` v2): lo que calcula la pantalla de la repetición (tiempos, marcas juntas, cámaras y la fila de «Más»), sin navegador.
import { describe, expect, it } from 'vitest';
import { repeticionCaducada, SIN_PRUEBA_QUE_REPETIR, type CamaraRepeticion, type DisponibilidadRepeticion, type MarcaRepeticion } from '../../../src/contratos/repeticion';
import { detalleRepeticionMas } from '../../../src/ui/barra-contextual';
import { camaraAlTocar, camaraQueSigue, juntarMarcas, MARCA_PX, marcaCercana, textoCamaraPieza, textoIrAMarca, textoMarca, textoTiempo, textoTiempoHablado } from '../../../src/ui/repeticion';

const marca = (tipo: MarcaRepeticion['tipo'], instanteS: number, ...nombres: string[]): MarcaRepeticion => ({ tipo, instanteS, piezas: nombres.map((_, i) => `p${i}`), nombres });

describe('repetición: los tiempos llevan coma y unidad', () => {
  it('escribe el instante y la duración', () => {
    expect(textoTiempo(6.42, 10)).toBe('6,4 de 10,0 s');
    expect(textoTiempoHablado(6.42, 10)).toBe('6,4 de 10 segundos');
    expect(textoTiempoHablado(1, 4.25)).toBe('1,0 de 4,3 segundos');
  });
});

describe('repetición: qué dice cada marca', () => {
  it('nombra la pieza con su artículo y cuenta las demás', () => {
    expect(textoMarca(marca('se-solto', 6.2, 'Brazo'))).toBe('Se soltó el Brazo');
    expect(textoMarca(marca('se-abollo', 6.2, 'Rueda', 'Bloque', 'Motor'))).toBe('Se abolló la Rueda y 2 más');
    expect(textoMarca(marca('reaparicion', 3))).toBe('Reapareció');
  });

  it('la placa es la más cercana a 0,5 s o menos; a igual distancia, lo que se soltó', () => {
    const m = [marca('se-abollo', 2, 'A'), marca('se-solto', 2, 'B'), marca('se-abollo', 4, 'C')];
    expect(marcaCercana(m, 1.4)).toBeNull();
    expect(marcaCercana(m, 1.5)).toBe(m[1]);
    expect(marcaCercana(m, 2)).toBe(m[1]);
    expect(marcaCercana(m, 3.6)).toBe(m[2]);
    expect(marcaCercana([], 1)).toBeNull();
  });
});

describe('repetición: las marcas que se pisan van juntas', () => {
  it('a 44 px o más, cada una sola', () => {
    const r = juntarMarcas([marca('se-abollo', 1, 'A'), marca('se-solto', 2, 'B')], MARCA_PX);
    expect(r.map((d) => [d.enS, d.juntas, d.cuenta])).toEqual([[1, false, 1], [2, false, 1]]);
  });

  it('a menos de 44 px, una con la cuenta y la forma de lo más importante', () => {
    const r = juntarMarcas([marca('se-abollo', 5.6, 'Bloque'), marca('se-solto', 6, 'Brazo')], MARCA_PX);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ primeraS: 5.6, juntas: true, cuenta: 2 });
    expect(r[0]!.enS).toBeCloseTo(5.8);
    expect(r[0]!.principal.tipo).toBe('se-solto');
    expect(textoIrAMarca(r[0]!)).toBe('Ir a 5,6 s: Se soltó el Brazo y 1 más');
  });

  it('una marca de varias piezas lleva su cuenta sin sumarla dos veces', () => {
    const [d] = juntarMarcas([marca('se-abollo', 5.6, 'Bloque', 'Motor')], 80);
    expect(d).toMatchObject({ juntas: false, cuenta: 2 });
    expect(textoIrAMarca(d!)).toBe('Ir a 5,6 s: Se abolló el Bloque y 1 más');
  });

  it('juntar no deja dos dibujos a menos de 44 px, sea cual sea el ancho', () => {
    const muchas = Array.from({ length: 40 }, (_, i) => marca(i % 3 ? 'se-abollo' : 'se-solto', ((i * 7919) % 1000) / 100, `P${i}`)).sort((a, b) => a.instanteS - b.instanteS);
    for (const pxPorS of [28, 45, 80, 200]) {
      const r = juntarMarcas(muchas, pxPorS);
      for (let i = 1; i < r.length; i++) expect((r[i]!.enS - r[i - 1]!.enS) * pxPorS).toBeGreaterThanOrEqual(MARCA_PX - 1e-6);
      expect(r.reduce((s, d) => s + d.cuenta, 0)).toBe(40);
    }
  });
});

describe('repetición: las cámaras', () => {
  const camaras: CamaraRepeticion[] = [{ tipo: 'libre' }, { tipo: 'persecucion' }, { tipo: 'pieza', pieza: 'c1' }, { tipo: 'pieza', pieza: 'c2' }];

  it('«Pieza» dice cuál y tocarla otra vez pasa a la siguiente', () => {
    expect(textoCamaraPieza(camaras, camaras[2]!)).toBe('Pieza (1 de 2)');
    expect(textoCamaraPieza(camaras, camaras[0]!)).toBe('Pieza');
    expect(textoCamaraPieza(camaras.slice(0, 3), camaras[2]!)).toBe('Pieza');
    expect(camaraAlTocar('pieza', camaras, camaras[0]!)).toBe(camaras[2]);
    expect(camaraAlTocar('pieza', camaras, camaras[2]!)).toBe(camaras[3]);
    expect(camaraAlTocar('pieza', camaras, camaras[3]!)).toBe(camaras[2]);
    expect(camaraAlTocar('pieza', camaras.slice(0, 2), camaras[0]!)).toBeNull();
  });

  it('C da la vuelta por todas', () => {
    expect(camaras.map((c) => camaraQueSigue(camaras, c))).toEqual([camaras[1], camaras[2], camaras[3], camaras[0]]);
  });
});

describe('repetición: la fila de «Más» dice su motivo', () => {
  it('cada motivo sale con su texto', () => {
    const poca: DisponibilidadRepeticion = { ok: false, motivo: 'poca-grabacion', texto: 'Falta poco', grabadoS: 0.4 };
    expect(detalleRepeticionMas({ ok: true }, 10)).toBe('Última prueba · 10 s');
    expect(detalleRepeticionMas({ ok: true }, 3.13)).toBe('Última prueba · 3,1 s');
    expect(detalleRepeticionMas(SIN_PRUEBA_QUE_REPETIR, 0)).toBe('Prueba el vehículo primero: se graban los últimos 10 s.');
    expect(detalleRepeticionMas(repeticionCaducada('abrir Mundo'), 0)).toBe('Ya no está: se borró al abrir Mundo. Prueba de nuevo.');
    expect(detalleRepeticionMas(poca, 0.4)).toBe('Falta poco');
  });
});
