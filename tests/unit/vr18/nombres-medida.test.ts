// BL-VR-18: los pasos de Modelar, del modo técnico, de esculpir y de conectar dicen su medida en el historial («Extruir 140 mm», «Bisel 40 mm»,
// «Mover X 187 mm»), no el nombre leído del cambio («Moldear pieza», «Mover pieza»).
import { describe, expect, it } from 'vitest';
import { CARRO_EJEMPLO } from '../../../src/contratos/ejemplos';
import type { Seleccion } from '../../../src/contratos/seleccion';
import { conCampo, EditorTecnico, nombreCampoPaso, nombrePasoTecnico } from '../../../src/editor/modo-tecnico';
import { nombreMoverPunto } from '../../../src/editor/taller/esculpir';
import { nombrePasoForma } from '../../../src/editor/taller/modelar-conectar';
import { nombrePasoCaja, nombrePasoOperacion, nombrePasoPincel } from '../../../src/ui/modelar/controlador';
import { ModeloVehiculo } from '../../../src/vehiculo/modelo';
import { conBloques, controlador, def } from '../hojas-f11/comun';

const ultimo = (m: ModeloVehiculo) => m.historial.pasos().at(-1)!.nombre;

function abierto() {
  const { modelo, uids } = conBloques();
  const h = controlador(modelo);
  h.sel.elegir({ tipo: 'pieza', pieza: uids[0]! });
  h.sel.abrirHerramienta('modelar');
  return { modelo, uids, ...h };
}

describe('Modelar · Malla: el paso dice la operación y su medida', () => {
  it('Extruir con el largo por defecto queda «Extruir 140 mm»', () => {
    const { c, modelo } = abierto();
    c.abrirOperacionF11('extruir');
    expect(c.aplicarOperacionF11().ok).toBe(true);
    expect(ultimo(modelo)).toBe('Extruir 140 mm');
  });
  it('Hueco de 100 mm y luego Bisel de 40 mm: dos pasos con su medida; deshacer los nombra', () => {
    const { c, modelo } = abierto();
    c.abrirOperacionF11('hueco');
    expect(c.aplicarOperacionF11().ok).toBe(true);
    expect(ultimo(modelo)).toBe('Hueco 100 mm');
    c.abrirOperacionF11('bisel');
    c.campoOperacionF11('ancho', 40);
    expect(c.aplicarOperacionF11().ok).toBe(true);
    expect(ultimo(modelo)).toBe('Bisel 40 mm');
    expect(modelo.historial.siguienteDeshacer).toBe('Bisel 40 mm');
  });
  it('los nombres de cada operación, el pincel y la caja (puros)', () => {
    const o = (op: string, valores: Record<string, number> = {}, atravesar = false) => nombrePasoOperacion({ op: op as never, valores, atravesar });
    expect(o('hueco', {}, true)).toBe('Hueco de lado a lado');
    expect(o('barrer', { largo: 250.5 })).toBe('Barrer 250,5 mm');
    expect(o('bisel', { ancho: 20, tramos: 3 })).toBe('Redondeo 20 mm');
    expect(o('bucle')).toBe('Bucle al 50 %');
    expect(o('bucle', { cortes: 3 })).toBe('Bucle de 3 cortes');
    expect(o('subdividir', { veces: 2 })).toBe('Subdividir 2 veces');
    expect(o('cuchilla')).toBe('Cuchilla');
    expect(nombrePasoPincel('empujar', 60)).toBe('Empujar 60 mm');
    expect(nombrePasoCaja('Punto de la caja · X +10 mm')).toBe('Caja · X +10 mm');
    expect(nombrePasoCaja('Caja de control')).toBe('Caja de control');
  });
});

describe('Modo técnico: el paso dice lo que se movió, giró o estiró', () => {
  const pieza = (u: string): Seleccion => ({ tipo: 'pieza', pieza: u });
  it('mover la rueda en X 187 mm queda «Mover X 187 mm»; deshacer vuelve como estaba', () => {
    const modelo = new ModeloVehiculo(CARRO_EJEMPLO);
    const ed = new EditorTecnico(modelo, def, { seleccion: pieza('r1') });
    const l = ed.lectura()!;
    expect(l.valores.posicionMm[0]).toBe(625);
    expect(ed.aplicar(conCampo(l.valores, 'posicionX', 812)).ok).toBe(true);
    expect(ultimo(modelo)).toBe('Mover X 187 mm');
    modelo.deshacer();
    expect(modelo.grafo).toEqual(CARRO_EJEMPLO);
  });
  it('posición y giro juntos: un paso, los dos con su medida', () => {
    const modelo = new ModeloVehiculo(CARRO_EJEMPLO);
    const ed = new EditorTecnico(modelo, def, { seleccion: pieza('r1') });
    const l = ed.lectura()!;
    ed.aplicar(conCampo(conCampo(l.valores, 'posicionX', 812), 'giroX', 7.5));
    expect(ultimo(modelo)).toBe('Mover X 187 mm · Girar X 7,5°');
    expect(modelo.historial.largo).toBe(2);
  });
  it('los nombres de cada campo (puros)', () => {
    expect(nombreCampoPaso('posicionZ', 1000, 750)).toBe('Mover Z -250 mm');
    expect(nombreCampoPaso('giroY', 15, 30)).toBe('Girar Y 15°');
    expect(nombreCampoPaso('tamanoX', 500, 750)).toBe('Tamaño X 750 mm');
    expect(nombreCampoPaso('escala', 100, 150)).toBe('Escala 150 %');
    expect(nombrePasoTecnico([])).toBe('Modo técnico');
  });
});

describe('Esculpir y conectar: nombres con medida (puros)', () => {
  it('mover un punto de control dice cuánto', () => {
    expect(nombreMoverPunto('P3', 0.5)).toBe('Mover el punto P3 0,5 m');
    expect(nombreMoverPunto('P1', -0.1)).toBe('Mover el punto P1 -0,1 m');
  });
  it('cambiar la forma de un Bloque dice el tamaño nuevo, el ahusado o la densidad', () => {
    const { modelo, uids } = conBloques();
    const p = modelo.grafo.piezas.find((x) => x.uid === uids[0])!;
    const d = def(p.tipo)!;
    expect(nombrePasoForma(d, p, { ...p, parametros: { escala: [1.5, 1, 1], ahusado: 0, densidadKgM3: (d.masa as { densidadKgM3: number }).densidadKgM3 } })).toBe('Tamaño X 750 mm');
    expect(nombrePasoForma(d, p, { ...p, parametros: { escala: [1, 1, 1], ahusado: 0.3, densidadKgM3: 2700 } })).toBe('Ahusado 30 % · Densidad 2700 kg/m³');
    expect(nombrePasoForma(d, p, p)).toBe(`Forma de ${d.nombre}`);
  });
});
