// F9 · BL-T9-EDITOR: `aplicarAccion(id)` hace lo que dice cada acción de `accionesPara`; una apagada no hace nada y da su motivo; cada cambio es un paso de deshacer.
import { describe, expect, it, vi } from 'vitest';
import { seleccionDePiezas } from '../../../src/editor/seleccion';
import { fila, pieza, poner } from './ayuda';

describe('taller F9 · acciones por id', () => {
  it('Duplicar deja la copia al lado, elegida; Deshacer la quita', () => {
    const f = fila();
    f.sel.elegir({ tipo: 'pieza', pieza: f.b2 });
    const antes = f.modelo.vista.piezas.length;
    const r = f.sel.aplicarAccion('duplicar');
    expect(r.ok).toBe(true);
    expect(f.modelo.vista.piezas).toHaveLength(antes + 1);
    expect(f.sel.seleccion.tipo).toBe('pieza');
    const copia = f.sel.piezas[0]!;
    expect(copia).not.toBe(f.b2);
    // +X choca con la rueda: la copia va al primer lado libre (−X), a 0,5 m.
    expect(Math.abs(pieza(f.modelo, copia).posicion[0] - pieza(f.modelo, f.b2).posicion[0])).toBeCloseTo(0.5, 6);
    f.modelo.deshacer();
    expect(f.modelo.vista.piezas).toHaveLength(antes);
    expect(f.sel.seleccion).toEqual({ tipo: 'nada' });
  });

  it('Quitar saca lo elegido en un solo paso de deshacer', () => {
    const f = fila();
    f.sel.elegir(seleccionDePiezas([f.b2, f.b3]));
    expect(f.sel.aplicarAccion('quitar').ok).toBe(true);
    expect(f.modelo.vista.piezas.map((p) => p.uid).sort()).toEqual([f.b1, f.r].sort());
    expect(f.sel.seleccion.tipo).toBe('nada');
    f.modelo.deshacer();
    expect(f.modelo.vista.piezas).toHaveLength(4);
  });

  it('Soldar usa soldar(): dos bloques que se tocan quedan soldados y elegidos; Separar lo deshace', () => {
    const f = fila();
    f.sel.elegir(seleccionDePiezas([f.b1, f.b2]));
    expect(f.sel.aplicarAccion('soldar').ok).toBe(true);
    const s = pieza(f.modelo, f.b1).soldadura;
    expect(s).toBeTruthy();
    expect(pieza(f.modelo, f.b2).soldadura).toBe(s);
    // Ya soldadas: Soldar sale apagado con el motivo del contrato, y aplicar no cambia nada.
    const r = f.sel.aplicarAccion('soldar');
    expect(r.ok).toBe(false);
    expect(!r.ok && r.motivo).toMatch(/Ya están soldadas/);
    expect(f.sel.separar().ok).toBe(true);
    expect(pieza(f.modelo, f.b1).soldadura).toBeUndefined();
  });

  it('una acción apagada no hace nada y devuelve el motivo del botón', () => {
    const f = fila();
    f.sel.elegir(seleccionDePiezas([f.b1, f.b2, f.r]));
    const n = f.modelo.vista;
    const r = f.sel.aplicarAccion('soldar');
    expect(r).toEqual({ ok: false, motivo: f.sel.acciones().find((a) => a.id === 'soldar')!.motivo });
    expect(f.modelo.vista).toBe(n);
    expect(f.sel.aplicarAccion('quitarPunto').ok).toBe(false);
    f.sel.elegir({ tipo: 'nada' });
    expect(f.sel.aplicarAccion('quitar')).toEqual({ ok: false, motivo: 'No hay nada elegido.' });
  });

  it('Copiar, Pegar, Encuadrar y Guardar pasan por sus oyentes; Anclar al banco alterna', () => {
    const f = fila();
    const pegar = vi.fn();
    const encuadrar = vi.fn();
    const guardar = vi.fn();
    f.sel.ponerOyentes({ pegar, encuadrar, guardarEnsamble: guardar });
    f.sel.elegir({ tipo: 'pieza', pieza: f.b1 });
    expect(f.sel.acciones().find((a) => a.id === 'pegar')!.disponible).toBe(false);
    expect(f.sel.aplicarAccion('copiar').ok).toBe(true);
    expect(f.sel.hayCopia).toBe(true);
    expect(f.sel.aplicarAccion('pegar').ok).toBe(true);
    expect(pegar).toHaveBeenCalledWith(expect.objectContaining({ tipo: 'bloque' }));
    f.sel.aplicarAccion('encuadrar');
    expect(encuadrar).toHaveBeenCalledWith([f.b1]);
    f.sel.aplicarAccion('guardar');
    expect(guardar).toHaveBeenCalledWith([f.b1]);
    expect(f.sel.aplicarAccion('anclarBanco').ok).toBe(true);
    expect(f.modelo.vista.anclaBanco).toBe(f.b1);
    expect(f.sel.acciones().find((a) => a.id === 'anclarBanco')!.etiqueta).toBe('Soltar del banco');
    f.sel.aplicarAccion('anclarBanco');
    expect(f.modelo.vista.anclaBanco ?? null).toBeNull();
  });

  it('Modelar, Conectar y Ajustar abren su herramienta; tocar la abierta la cierra', () => {
    const f = fila();
    const m = poner(f.modelo, 'bisagra-motor', { pieza: f.b2, punto: 'y+' });
    f.sel.elegir({ tipo: 'pieza', pieza: m });
    expect(f.sel.acciones()[0]!.id).toBe('ajustar');
    expect(f.sel.aplicarAccion('ajustar').ok).toBe(true);
    expect(f.sel.herramienta).toBe('ajustar');
    expect(f.sel.acciones().find((a) => a.id === 'ajustar')!.activa).toBe(true);
    f.sel.aplicarAccion('ajustar');
    expect(f.sel.herramienta).toBeNull();
    expect(f.sel.aplicarAccion('conectar').ok).toBe(true);
    expect([f.sel.herramienta, f.sel.pestana]).toEqual(['conectar', 'unir']);
  });

  it('Quitar punto y Sumar punto sobre la escultura, con Deshacer', () => {
    const f = fila();
    f.sel.elegir({ tipo: 'pieza', pieza: f.b2 });
    expect(f.sel.sumarPuntoJunto().ok).toBe(true);
    expect(f.sel.seleccion).toMatchObject({ tipo: 'punto', pieza: f.b2, punto: 'p1' });
    expect(pieza(f.modelo, f.b2).esculpido!.puntos.some((p) => p.id === 'p1')).toBe(true);
    expect(f.sel.aplicarAccion('quitarPunto').ok).toBe(true);
    expect(pieza(f.modelo, f.b2).esculpido!.puntos.some((p) => p.id === 'p1')).toBe(false);
    expect(f.sel.seleccion).toEqual({ tipo: 'pieza', pieza: f.b2 });
    // Las esquinas no se quitan (apagado).
    f.sel.elegirPunto(f.b2, 'v0');
    expect(f.sel.aplicarAccion('quitarPunto').ok).toBe(false);
    // «Sumar punto» de la barra alterna el modo de tocar la superficie.
    expect(f.sel.aplicarAccion('sumarPunto').ok).toBe(true);
    expect(f.sel.sumandoPunto).toBe(true);
  });

  it('renombrar desde la placa: comprueba el nombre y vacío vuelve al del catálogo', () => {
    const f = fila();
    f.sel.elegir({ tipo: 'pieza', pieza: f.b1 });
    expect(f.sel.renombrar('Chasis').ok).toBe(true);
    expect(pieza(f.modelo, f.b1).nombre).toBe('Chasis');
    expect(f.sel.nombre()).toBe('Chasis');
    f.sel.elegir({ tipo: 'pieza', pieza: f.b2 });
    expect(f.sel.renombrar('Chasis').ok).toBe(false);
    f.sel.elegir({ tipo: 'pieza', pieza: f.b1 });
    expect(f.sel.renombrar('').ok).toBe(true);
    expect(pieza(f.modelo, f.b1).nombre).toBeUndefined();
  });

  it('Tamaño ×2 del grupo, y no si choca', () => {
    const f = fila();
    f.sel.elegir(seleccionDePiezas([f.b2]));
    expect(f.sel.escalar(3).ok).toBe(false);
    expect(f.sel.escalar(2).ok).toBe(false);
    f.sel.elegir(seleccionDePiezas([f.b1, f.b2, f.b3]));
    const r = f.sel.escalar(0.5);
    expect(r.ok, !r.ok ? r.motivo : '').toBe(true);
    expect(pieza(f.modelo, f.b2).parametros?.escala).toEqual([0.5, 0.5, 0.5]);
  });
});
