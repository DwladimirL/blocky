// BL-T3-PANEL · el HTML de la vista previa ▲▼ del panel: toda cifra con unidad y «qué la mueve», verde si mejora y rojo si empeora, «—» con motivo.
import { describe, expect, it } from 'vitest';
import { cambiarCilindro, configuracionDe, filaDeCambio, filasDeMaterial, filasDeMotor, fijarNumeroDeCilindros, grafoConMaterial, grafoConMotor } from '../../../src/editor/motor';
import { htmlFilaCambio, textoChipMaterial } from '../../../src/ui/panel-motor';
import { def, vehiculoConMotor } from './ayudas';

const motor = (g: ReturnType<typeof vehiculoConMotor>) => g.piezas.find((p) => p.uid === 'm1')!;

describe('las filas de la vista previa del motor', () => {
  const g = vehiculoConMotor();
  const seis = grafoConMotor(g, def, 'm1', fijarNumeroDeCilindros(configuracionDe(def('motor-cilindros')!, motor(g)), 6).config).grafo;
  const filas = filasDeMotor(def, motor(g), motor(seis));
  const html = filas.map(htmlFilaCambio).join('');

  it('seis filas con unidad, flecha ▲ y «qué la mueve» en el title', () => {
    expect(filas).toHaveLength(6);
    for (const u of ['cm³', 'N·m', 'kW', 'rpm', 'L/h', 'kg']) expect(html).toContain(`bl-cifra__unidad">${u}<`);
    expect(html).toContain('▲');
    expect(html).toContain('title="');
    expect(html).toContain('data-mueve="');
  });

  it('el par sube en verde y el consumo en L/h sube en rojo; las rpm sin cambio no llevan color', () => {
    const fila = (clave: string) => htmlFilaCambio(filas.find((f) => f.clave === clave)!);
    expect(fila('parMotor')).toContain('bl-mejor');
    expect(fila('consumoMotor')).toContain('bl-peor');
    expect(fila('rpmMotor')).toContain('＝');
    expect(fila('rpmMotor')).not.toMatch(/bl-mejor|bl-peor/);
  });

  it('un valor que no se puede calcular sale «—» con su motivo, nunca 0', () => {
    const sin = filaDeCambio('x', { nombre: 'Par', valor: null, unidad: 'N·m', estimada: true, decimales: 0, queLaMueve: 'Sube con X.', motivo: 'el motor no tiene cilindros' }, { nombre: 'Par', valor: 120, unidad: 'N·m', estimada: true, decimales: 0, queLaMueve: 'Sube con X.' }, 'sube');
    const h = htmlFilaCambio(sin);
    expect(h).toContain('—');
    expect(h).toContain('el motor no tiene cilindros');
  });
});

describe('las filas de la vista previa del material', () => {
  it('masa y capacidad con unidad: acero en un bloque sube la masa (rojo) y lo que aguanta (verde)', () => {
    const g = vehiculoConMotor();
    const b = g.piezas.find((p) => p.uid === 'b1')!;
    const acero = grafoConMaterial(g, def, 'b1', 'acero').grafo.piezas.find((p) => p.uid === 'b1')!;
    const filas = filasDeMaterial(def, b, acero);
    const html = filas.map(htmlFilaCambio).join('');
    expect(filas.map((f) => f.antes.nombre)).toEqual(['Masa de la pieza', 'Par que aguanta', 'Carga que aguanta']);
    expect(html).toContain('bl-peor');
    expect(html).toContain('bl-mejor');
    expect(html).toMatch(/bl-cifra__unidad">N·m</);
  });

  it('el motor cambiado de ángulo (V) no cambia el par: la fila dice ＝', () => {
    const g = vehiculoConMotor();
    const v = grafoConMotor(g, def, 'm1', cambiarCilindro(cambiarCilindro(configuracionDe(def('motor-cilindros')!, motor(g)), 0, 'anguloBancadaGrados', 45).config, 1, 'anguloBancadaGrados', -45).config).grafo;
    const par = filasDeMotor(def, motor(g), motor(v)).find((f) => f.clave === 'parMotor')!;
    expect(par.sentido).toBe('igual');
    expect(htmlFilaCambio(par)).toContain('＝');
  });
});

describe('los chips de material', () => {
  it('nombre, densidad en kg/m³ y resistencia en MPa', () => {
    expect(textoChipMaterial({ id: 'acero', nombre: 'Acero', permitido: true, densidadKgM3: 7850, resistenciaMPa: 400 })).toBe('Acero · 7.850 kg/m³ · 400 MPa');
  });
});
