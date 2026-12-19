// BL-VR-17 · D1 (`Pinceles.md` v1.1, PI7): elegir el Pincel con teclado lleva el foco a la escena en un paso; Esc vuelve a la pestaña; con el dedo nada cambia.
import { describe, expect, it } from 'vitest';
import { FocoPincelTeclado, LECTURA_PINCEL_TECLADO, type TeclaFoco } from '../../../src/ui/modelar/foco-pincel';
import { htmlHojaModelar, htmlPincel } from '../../../src/ui/modelar/hoja-modelar';

function montar(pestanaInicial: string | null = null) {
  let foco = 'pestana';
  const cambios: boolean[] = [];
  const estado = { pest: pestanaInicial };
  const el = (n: string) => ({ focus: () => void (foco = n) });
  const f = new FocoPincelTeclado({
    lienzo: () => el('lienzo'),
    pestana: () => el('pestana'),
    primerControl: () => el('empujar'),
    esPestanaPincel: (d) => d === 'pestana-pincel',
    enPincel: () => estado.pest === 'pincel',
    alCambiar: (a) => void cambios.push(a),
  });
  return { f, estado, cambios, foco: () => foco };
}

function tecla(key: string, target: unknown, extra: Partial<TeclaFoco> = {}) {
  const e = { key, target, prevenido: false, parado: false, preventDefault: () => void (e.prevenido = true), stopPropagation: () => void (e.parado = true), ...extra };
  return e;
}

describe('D1 · el foco del Pincel con teclado', () => {
  it('Intro sobre la pestaña Pincel: el foco pasa a la escena en un paso, con la lectura', () => {
    const { f, estado, cambios, foco } = montar('malla');
    f.teclaEnHoja(tecla('Enter', 'pestana-pincel'));
    estado.pest = 'pincel'; // la hoja eligió la pestaña con el clic
    f.clicEnHoja('pestana-pincel');
    expect(foco()).toBe('lienzo');
    expect(f.activo).toBe(true);
    expect(cambios).toEqual([true]);
  });
  it('Espacio también; y si la hoja muestra el Pincel después del clic, entra entonces', () => {
    const { f, estado, foco } = montar('malla');
    f.teclaEnHoja(tecla(' ', 'pestana-pincel'));
    f.clicEnHoja('pestana-pincel');
    expect(foco()).toBe('pestana');
    estado.pest = 'pincel';
    f.pestanaCambio();
    expect(foco()).toBe('lienzo');
  });
  it('con el dedo o el ratón nada cambia: el foco no se mueve', () => {
    const { f, estado, cambios, foco } = montar('malla');
    f.punteroEnHoja();
    estado.pest = 'pincel';
    f.clicEnHoja('pestana-pincel');
    f.pestanaCambio();
    expect(foco()).toBe('pestana');
    expect(f.activo).toBe(false);
    expect(cambios).toEqual([]);
  });
  it('Tab desde la pestaña Pincel (ya activa) llega a la escena en un paso', () => {
    const { f, foco } = montar('pincel');
    const e = tecla('Tab', 'pestana-pincel');
    f.teclaEnHoja(e);
    expect(e.prevenido).toBe(true);
    expect(foco()).toBe('lienzo');
    // Mayús + Tab sigue siendo del navegador.
    const { f: g, foco: foco2 } = montar('pincel');
    const e2 = tecla('Tab', 'pestana-pincel', { shiftKey: true });
    g.teclaEnHoja(e2);
    expect(e2.prevenido).toBe(false);
    expect(foco2()).toBe('pestana');
  });
  it('en la escena, Esc vuelve a la pestaña (y no llega a la entrada del juego)', () => {
    const { f, foco, cambios } = montar('pincel');
    f.teclaEnHoja(tecla('Tab', 'pestana-pincel'));
    const e = tecla('Escape', 'lienzo');
    f.teclaEnLienzo(e);
    expect(e.prevenido && e.parado).toBe(true);
    expect(foco()).toBe('pestana');
    expect(f.activo).toBe(false);
    expect(cambios).toEqual([true, false]);
  });
  it('en la escena, Tab pasa a los controles del Pincel; Espacio, corchetes y flechas siguen a la entrada', () => {
    const { f, foco } = montar('pincel');
    f.teclaEnHoja(tecla('Tab', 'pestana-pincel'));
    for (const k of [' ', '[', ']', 'ArrowLeft']) {
      const e = tecla(k, 'lienzo');
      f.teclaEnLienzo(e);
      expect(e.prevenido, k).toBe(false);
    }
    expect(foco()).toBe('lienzo');
    f.teclaEnLienzo(tecla('Tab', 'lienzo'));
    expect(foco()).toBe('empujar');
  });
  it('fuera del modo teclado, Esc en la escena es de la entrada (suelta un nivel como siempre)', () => {
    const { f } = montar('pincel');
    const e = tecla('Escape', 'lienzo');
    f.teclaEnLienzo(e);
    expect(e.prevenido).toBe(false);
  });
  it('perder el foco de la escena o cambiar de pestaña quita el anillo y la lectura', () => {
    const { f, estado } = montar('pincel');
    f.teclaEnHoja(tecla('Tab', 'pestana-pincel'));
    f.focoFueraDelLienzo();
    expect(f.activo).toBe(false);
    f.teclaEnHoja(tecla('Tab', 'pestana-pincel'));
    estado.pest = 'malla';
    f.pestanaCambio();
    expect(f.activo).toBe(false);
  });
  it('la hoja dice «Pincel listo…» solo en modo teclado', () => {
    const p = { tipo: 'empujar', radioMm: 60, fuerza: 0.5, espejo: false, lectura: null, ofreceAfinar: true, motivoAfinar: null } as const;
    expect(htmlPincel(p, true)).toContain(LECTURA_PINCEL_TECLADO);
    expect(htmlPincel(p)).not.toContain('Pincel listo');
    expect(LECTURA_PINCEL_TECLADO).toMatch(/^Pincel listo: Espacio pinta, flechas mueven, corchetes cambian el radio/);
    expect(typeof htmlHojaModelar).toBe('function');
  });
});
