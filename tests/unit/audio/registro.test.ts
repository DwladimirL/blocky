import { describe, expect, it } from 'vitest';
import { cilindrosDelVehiculo, lugarSonido, masaDelVehiculo, rotuloSonido, rotuloViento } from '../../../src/audio/registro';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import type { DefinicionPieza } from '../../../src/contratos/catalogo';

const defs: Record<string, Partial<DefinicionPieza>> = {
  bloque: { categoria: 'estructura' as DefinicionPieza['categoria'], masaKg: 10 } as Partial<DefinicionPieza>,
  cil: { categoria: 'motor-cilindros', masaKg: 50 } as Partial<DefinicionPieza>,
  elec: { categoria: 'motor', masaKg: 20 } as Partial<DefinicionPieza>,
};
const def = (t: string) => defs[t] as DefinicionPieza | undefined;
const grafo = (piezas: object[]) => ({ piezas, uniones: [] }) as unknown as GrafoVehiculo;

describe('arranque del sonido', () => {
  it('cilindros: los del motor con más; 4 si no está configurado; 0 si solo eléctrico', () => {
    expect(cilindrosDelVehiculo(grafo([{ uid: 'a', tipo: 'elec' }]), def)).toBe(0);
    expect(cilindrosDelVehiculo(grafo([{ uid: 'a', tipo: 'cil' }]), def)).toBe(4);
    expect(cilindrosDelVehiculo(grafo([{ uid: 'a', tipo: 'cil', motor: { cilindros: [{}, {}] } }, { uid: 'b', tipo: 'cil', motor: { cilindros: [{}, {}, {}, {}, {}, {}] } }]), def)).toBe(6);
  });
  it('masa: suma de las piezas con definición', () => {
    expect(masaDelVehiculo(grafo([]), def)).toBe(0);
    expect(masaDelVehiculo(grafo([{ uid: 'a', tipo: 'nada' }]), def)).toBe(0);
  });
  it('el botón dice qué hace y el volumen lleva su unidad', () => {
    expect(rotuloSonido({ volumen: 0.7, silencio: true, viento: false }).icono).toBe('🔇');
    expect(rotuloSonido({ volumen: 0.7, silencio: false, viento: false }).etiqueta).toContain('70 %');
  });
  it('el del viento dice cómo está y desde qué velocidad se oye', () => {
    expect(rotuloViento({ volumen: 0.7, silencio: false, viento: true })).toContain('encendido');
    expect(rotuloViento({ volumen: 0.7, silencio: false, viento: false })).toMatch(/apagado.*18 km\/h/);
  });
  it('el botón va abajo a la izquierda de la zona libre en el taller y bajo el HUD, a la derecha, en la prueba', () => {
    const r = { arriba: 60, abajo: 40, izquierda: 244, derecha: 312 };
    expect(lugarSonido(r, false)).toEqual({ izquierda: 252, abajo: 48 });
    expect(lugarSonido(r, true, 194)).toEqual({ derecha: 320, arriba: 202 });
    expect(lugarSonido(r, true, 0)).toEqual({ derecha: 320, arriba: 68 });
  });
});
