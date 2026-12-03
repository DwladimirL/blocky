// BL-T4-TALLER (a): ajustar un actuador en el taller: grupo, modo, reposo y activo dentro del recorrido, filas ▲▼ y un solo paso de deshacer.
import { describe, expect, it } from 'vitest';
import {
  acotarPosicion,
  cambiarActuador,
  configuracionInicial,
  decimalesDeActuador,
  filasDeActuador,
  grafoConActuador,
  mismaConfiguracion,
  pasoDeActuador,
  piezaConActuador,
  tambienMueve,
  textoPosicion,
  unidadPosicion,
} from '../../../src/editor/actuador';
import { tipoDeAjuste } from '../../../src/editor/motor';
import { htmlFilaCambio } from '../../../src/ui/panel-motor';
import { ModeloVehiculo } from '../../../src/vehiculo/modelo';
import { def, puerta, puertaCon } from './ayudas';

const bisagra = def('bisagra-motor')!;
const piston = def('piston')!;
const a1 = (g = puerta()) => g.piezas.find((p) => p.uid === 'a1')!;

describe('medidas del control', () => {
  it('la bisagra va de 1° en 1° y se lee en grados; el pistón de 0,05 m en 0,05 m y se lee en metros', () => {
    expect([pasoDeActuador(bisagra.actuador!), decimalesDeActuador(bisagra.actuador!), unidadPosicion(bisagra.actuador!)]).toEqual([1, 0, '°']);
    expect([pasoDeActuador(piston.actuador!), decimalesDeActuador(piston.actuador!), unidadPosicion(piston.actuador!)]).toEqual([0.05, 2, 'm']);
    expect(textoPosicion(bisagra.actuador!, 45)).toMatch(/^45\s°$/);
    expect(textoPosicion(piston.actuador!, 0.25)).toMatch(/^0,25\sm$/);
  });

  it('acotarPosicion recorta al recorrido, avisa y lleva el valor al paso', () => {
    expect(acotarPosicion(bisagra.actuador!, 120)).toEqual({ valor: 90, recortado: true });
    expect(acotarPosicion(bisagra.actuador!, -200)).toEqual({ valor: -90, recortado: true });
    expect(acotarPosicion(bisagra.actuador!, 30.4)).toEqual({ valor: 30, recortado: false });
    expect(acotarPosicion(piston.actuador!, 0.27).valor).toBe(0.25);
    expect(acotarPosicion(piston.actuador!, 0.8)).toEqual({ valor: 0.5, recortado: true });
    expect(acotarPosicion(piston.actuador!, Number.NaN).valor).toBe(0);
  });
});

describe('cambiarActuador', () => {
  it('el grupo solo vale de 1 a 9 o ninguno; cualquier otro valor queda en ninguno', () => {
    const p = a1();
    for (const [pedido, esperado] of [[3, 3], [9, 9], [null, null], [0, null], [10, null], [2.5, null]] as const) {
      expect(cambiarActuador(bisagra, p, { grupo: pedido }).config.grupo, String(pedido)).toBe(esperado);
    }
  });

  it('el modo solo es alternar o mantener', () => {
    expect(cambiarActuador(bisagra, a1(), { modo: 'mantener' }).config.modo).toBe('mantener');
    expect(cambiarActuador(bisagra, a1(), { modo: 'otro' as never }).config.modo).toBe('alternar');
  });

  it('reposo y activo se recortan al recorrido y la nota lo dice con su rango y unidad', () => {
    const r = cambiarActuador(bisagra, a1(), { reposo: -150, activo: 120 });
    expect(r.config).toMatchObject({ reposo: -90, activo: 90 });
    expect(r.notas).toHaveLength(2);
    expect(r.notas[0]).toContain('-90 a 90 °');
    expect(cambiarActuador(bisagra, a1(), { activo: 45 }).notas).toEqual([]);
  });

  it('una pieza sin configuración arranca sin grupo, alternar, reposo en 0 y activo en el máximo (configuracionInicial)', () => {
    expect(configuracionInicial(bisagra)).toEqual({ grupo: null, modo: 'alternar', reposo: 0, activo: 90 });
    expect(configuracionInicial(piston)).toEqual({ grupo: null, modo: 'alternar', reposo: 0, activo: 0.5 });
    expect(configuracionInicial(def('bloque')!)).toBeNull();
  });
});

describe('vista previa ▲▼', () => {
  it('con el activo más cerca del reposo, el tiempo de despliegue baja (verde) y las cifras llevan unidad y «qué las mueve»', () => {
    const antes = a1();
    const despues = piezaConActuador(antes, { ...antes.actuador!, activo: 45 });
    const filas = filasDeActuador(bisagra, antes, despues);
    expect(filas.map((f) => f.clave)).toEqual(['recorrido', 'esfuerzoMax', 'tiempoDespliegue']);
    const t = filas[2]!;
    expect(t.despues.valor).toBeLessThan(t.antes.valor!);
    const html = filas.map(htmlFilaCambio).join('');
    for (const u of ['°', 'N·m', 's']) expect(html).toContain(`bl-cifra__unidad">${u}<`);
    expect(htmlFilaCambio(t)).toContain('bl-mejor');
    expect(htmlFilaCambio(t)).toContain('data-mueve="');
    expect(htmlFilaCambio(filas[0]!)).not.toMatch(/bl-mejor|bl-peor/);
  });

  it('piezaConActuador no toca la pieza original y grafoConActuador solo vale para actuadores', () => {
    const g = puerta();
    const nuevo = grafoConActuador(g, def, 'a1', { grupo: 4, modo: 'mantener', reposo: 10, activo: 20 })!;
    expect(a1(nuevo).actuador).toEqual({ grupo: 4, modo: 'mantener', reposo: 10, activo: 20 });
    expect(a1(g).actuador!.grupo).toBe(1);
    expect(grafoConActuador(g, def, 'b7', { grupo: 4, modo: 'mantener', reposo: 0, activo: 0 })).toBeNull();
    expect(grafoConActuador(g, def, 'no-existe', { grupo: 4, modo: 'mantener', reposo: 0, activo: 0 })).toBeNull();
  });

  it('tipoDeAjuste da «actuador» para la bisagra y mismaConfiguracion distingue cada campo', () => {
    expect(tipoDeAjuste(bisagra)).toBe('actuador');
    expect(tipoDeAjuste(piston)).toBe('actuador');
    const c = { grupo: 1, modo: 'alternar', reposo: 0, activo: 90 } as const;
    expect(mismaConfiguracion(c, { ...c })).toBe(true);
    for (const cambio of [{ grupo: 2 }, { modo: 'mantener' }, { reposo: 5 }, { activo: 80 }] as const) expect(mismaConfiguracion(c, { ...c, ...cambio })).toBe(false);
  });
});

describe('«También mueve»', () => {
  it('lista los otros actuadores del mismo grupo; vacío sin grupo o si va solo', () => {
    const g = puerta();
    g.piezas.push({ uid: 'p9', tipo: 'piston', posicion: [1, 1, 1], rotacion: [0, 0, 0], enGrilla: true, actuador: { grupo: 1, modo: 'alternar', reposo: 0, activo: 0.5 } });
    expect(tambienMueve(g, def, a1(g), a1(g).actuador!)).toEqual(['Pistón']);
    expect(tambienMueve(puerta(), def, a1(), a1().actuador!)).toEqual([]);
    expect(tambienMueve(puertaCon({ grupo: null }), def, a1(), { ...a1().actuador!, grupo: null })).toEqual([]);
  });
});

describe('deshacer', () => {
  it('cambiar grupo, modo y posiciones es UN paso de deshacer y no deja paso si nada cambia', () => {
    const m = new ModeloVehiculo(puerta());
    const original = structuredClone(a1(m.grafo).actuador);
    expect(m.fijarActuador('a1', { grupo: 5, modo: 'mantener', reposo: 10, activo: 60 })).toBe(true);
    expect(a1(m.grafo).actuador).toEqual({ grupo: 5, modo: 'mantener', reposo: 10, activo: 60 });
    expect(m.fijarActuador('a1', { grupo: 5, modo: 'mantener', reposo: 10, activo: 60 })).toBe(false);
    m.deshacer();
    expect(a1(m.grafo).actuador).toEqual(original);
    m.rehacer();
    expect(a1(m.grafo).actuador!.grupo).toBe(5);
    expect(m.fijarActuador('no-existe', null)).toBe(false);
  });
});
