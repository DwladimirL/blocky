// BL-T13-REPARAR (extra tras BL-VR-18): los pasos de Ajustar llevan su medida en el nombre del historial.
import { describe, expect, it } from 'vitest';
import { cargarCatalogo, CATALOGO_F13 } from '../../../src/catalogo';
import { cambiarAjustePieza } from '../../../src/editor/ajuste-pieza';
import { nombrePasoAjuste, nombrePasoHelice } from '../../../src/editor/taller/ajustar';

const def = cargarCatalogo(CATALOGO_F13).obtener;

describe('nombres de los pasos de Ajustar con medida', () => {
  it('hélice: diámetro y paso en m, con coma decimal', () => {
    expect(nombrePasoHelice('diametroM', 0.3)).toBe('Diámetro de la hélice 0,3 m');
    expect(nombrePasoHelice('pasoM', 0.25)).toBe('Paso de la hélice 0,25 m');
  });
  it('escape: largo del péndulo en m y dientes sin unidad repetida', () => {
    const d = def('escape')!;
    const p = { uid: 'x1', tipo: 'escape', posicion: [0, 0, 0] as [number, number, number], rotacion: [0, 0, 0] as [number, number, number], enGrilla: true };
    const largo = cambiarAjustePieza(d, p, 'largoPenduloM', 0.5).pieza;
    expect(nombrePasoAjuste(d, largo, 'largoPenduloM')).toBe('Largo del péndulo 0,5 m');
    const dientes = cambiarAjustePieza(d, p, 'dientes', 20).pieza;
    expect(nombrePasoAjuste(d, dientes, 'dientes')).toBe('Dientes de la rueda 20');
  });
});
