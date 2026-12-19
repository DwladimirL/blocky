// BL-T12-BANDERA (criterio 9 de F12): F12 encendida para todos; `?f12=0` la apaga solo para comparar con F11.
import { describe, expect, it } from 'vitest';
import { f12Encendida } from '../../../src/arranque/contexto';
import { direccionParaEjemplo, ejemploGaleria, ID_EJEMPLO_ESCENARIO_CINTA } from '../../../src/primeros-pasos/galeria';

describe('f12Encendida', () => {
  it('encendida sin la bandera en la dirección', () => {
    expect(f12Encendida('')).toBe(true);
    expect(f12Encendida('?')).toBe(true);
    expect(f12Encendida('?escenario=lomas-y-tramo')).toBe(true);
  });
  it('encendida con ?f12 o ?f12=1', () => {
    expect(f12Encendida('?f12')).toBe(true);
    expect(f12Encendida('?f12=1')).toBe(true);
    expect(f12Encendida('?x=1&f12')).toBe(true);
  });
  it('apagada con ?f12=0, false, no u off', () => {
    expect(f12Encendida('?f12=0')).toBe(false);
    expect(f12Encendida('?x=1&f12=off')).toBe(false);
    expect(f12Encendida('?f12=false')).toBe(false);
    expect(f12Encendida('?f12=NO')).toBe(false);
  });
  it('si se repite, manda la última', () => {
    expect(f12Encendida('?f12=0&f12')).toBe(true);
    expect(f12Encendida('?f12&f12=0')).toBe(false);
  });
});

describe('galería con F12 encendida por defecto', () => {
  it('«Escenario con cinta» se abre directo, sin recargar, en la dirección de siempre', () => {
    const e = ejemploGaleria(ID_EJEMPLO_ESCENARIO_CINTA)!;
    expect(direccionParaEjemplo(e, '', f12Encendida(''))).toBeNull();
    expect(direccionParaEjemplo(e, '?via=ovalo', f12Encendida('?via=ovalo'))).toBeNull();
  });
});
