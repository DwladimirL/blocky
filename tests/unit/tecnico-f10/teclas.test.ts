// BL-T10-TECNICO: las teclas del modo técnico y de F10 en `src/entrada/entrada.ts` (M, Ctrl + A/C/V; Tab, Intro, ↑ ↓ y Esc con un campo de la hoja en foco).
import { describe, expect, it } from 'vitest';
import { TECLAS_F10 } from '../../../src/contratos/seleccion';
import { botonTecnicoDeTecla, conectarTeclasTecnico, EstadoEntrada, type BotonTecnico } from '../../../src/entrada/entrada';

const sin = { ctrl: false, shift: false, alt: false };
const taller = () => {
  const e = new EstadoEntrada();
  e.cambiarPerfil({ modo: 'taller', vehiculo: 'tierra' });
  return e;
};

describe('teclas del taller de F10', () => {
  it('M es el espejo en el taller; en la prueba sigue siendo «modo siguiente»', () => {
    const e = taller();
    expect(e.procesarTecla('KeyM', true)).toBe(true);
    const a = e.leer(1);
    expect(a.pulsados.espejo).toBe(true);
    expect(a.pulsados.modoSiguiente).toBe(false);
    const m = new EstadoEntrada();
    m.cambiarPerfil({ modo: 'manejo', vehiculo: 'tierra' });
    m.procesarTecla('KeyM', true);
    expect(m.leer(1).pulsados.modoSiguiente).toBe(true);
    expect(TECLAS_F10.espejo).toContain('KeyM');
  });
  it('Ctrl + A elige todo; Ctrl + C y Ctrl + V siguen copiando y pegando', () => {
    const e = taller();
    expect(e.procesarTecla('KeyA', true, { ctrl: true, shift: false })).toBe(true);
    expect(e.leer(1).pulsados.elegirTodo).toBe(true);
    e.procesarTecla('KeyC', true, { ctrl: true, shift: false });
    expect(e.leer(2).pulsados.copiar).toBe(true);
    e.procesarTecla('KeyV', true, { ctrl: true, shift: false });
    expect(e.leer(3).pulsados.pegar).toBe(true);
  });
  it('A sin Ctrl sigue moviendo la cámara', () => {
    const e = taller();
    e.procesarTecla('KeyA', true);
    expect(e.leer(1).ejes.camaraX).toBe(-1);
    expect(e.leer(2).pulsados.elegirTodo).toBe(false);
  });
});

describe('teclas de la hoja técnica', () => {
  it('Tab, Mayús + Tab, Intro, ↑ ↓, Mayús + ↑ ↓ y Esc salen como sus botones', () => {
    expect(botonTecnicoDeTecla('Tab', sin)).toBe('tecnicoCampoSiguiente');
    expect(botonTecnicoDeTecla('Tab', { ...sin, shift: true })).toBe('tecnicoCampoAnterior');
    expect(botonTecnicoDeTecla('Enter', sin)).toBe('tecnicoAplicar');
    expect(botonTecnicoDeTecla('NumpadEnter', sin)).toBe('tecnicoAplicar');
    expect(botonTecnicoDeTecla('ArrowUp', sin)).toBe('tecnicoSubir');
    expect(botonTecnicoDeTecla('ArrowDown', sin)).toBe('tecnicoBajar');
    expect(botonTecnicoDeTecla('ArrowUp', { ...sin, shift: true })).toBe('tecnicoSubir10');
    expect(botonTecnicoDeTecla('ArrowDown', { ...sin, shift: true })).toBe('tecnicoBajar10');
    expect(botonTecnicoDeTecla('Escape', sin)).toBe('subirNivel');
  });
  it('los dígitos, la coma, ⌫ y ← → son del campo; Ctrl y Alt, del navegador', () => {
    for (const c of ['Digit1', 'Comma', 'Period', 'Backspace', 'ArrowLeft', 'ArrowRight', 'Minus']) expect(botonTecnicoDeTecla(c, sin)).toBeNull();
    expect(botonTecnicoDeTecla('Enter', { ...sin, ctrl: true })).toBeNull();
    expect(botonTecnicoDeTecla('ArrowUp', { ...sin, alt: true })).toBeNull();
  });

  /** Una raíz y un evento de teclado de mentira (Vitest corre en Node, sin DOM). */
  function armar() {
    let oyente: ((e: unknown) => void) | null = null;
    const hijos = new Set<unknown>();
    const raiz = { addEventListener: (_: string, f: (e: unknown) => void) => (oyente = f), removeEventListener: () => (oyente = null), contains: (x: unknown) => hijos.has(x) } as unknown as HTMLElement;
    const pulsados: BotonTecnico[] = [];
    const soltar = conectarTeclasTecnico(raiz, (b) => pulsados.push(b));
    const tecla = (target: { tagName: string; closest?: (s: string) => unknown }, code: string, key = code, mod: Partial<{ shiftKey: boolean }> = {}) => {
      hijos.add(target);
      const ev = { target, code, key, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...mod, parado: false, prevenido: false, stopPropagation() { this.parado = true; }, preventDefault() { this.prevenido = true; } };
      oyente!(ev);
      return ev;
    };
    return { pulsados, tecla, soltar, activo: () => oyente !== null };
  }

  it('con un campo en foco, sus teclas no llegan al juego ni al navegador', () => {
    const a = armar();
    const campo = { tagName: 'INPUT' };
    const tab = a.tecla(campo, 'Tab');
    expect(a.pulsados).toEqual(['tecnicoCampoSiguiente']);
    expect(tab.parado && tab.prevenido).toBe(true);
    const sube = a.tecla(campo, 'ArrowUp', 'ArrowUp', { shiftKey: true });
    expect(a.pulsados.at(-1)).toBe('tecnicoSubir10');
    expect(sube.parado).toBe(true);
    // Un dígito es del campo: se escribe (sin preventDefault) pero tampoco llega al juego (1 sería la vista de frente).
    const uno = a.tecla(campo, 'Digit1', '1');
    expect(uno.parado).toBe(true);
    expect(uno.prevenido).toBe(false);
    expect(a.pulsados).toHaveLength(2);
  });
  it('Intro o Espacio sobre una tecla del teclado numérico son del botón (la trampa de F8)', () => {
    const a = armar();
    const boton = { tagName: 'BUTTON', closest: (s: string) => (s === 'button' ? {} : null) };
    const intro = a.tecla(boton, 'Enter', 'Enter');
    expect(intro.parado).toBe(true);
    expect(intro.prevenido).toBe(false);
    expect(a.tecla(boton, 'Space', ' ').parado).toBe(true);
    expect(a.pulsados).toEqual([]);
    a.soltar();
    expect(a.activo()).toBe(false);
  });
});
