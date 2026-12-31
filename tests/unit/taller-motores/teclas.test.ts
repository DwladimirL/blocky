// Taller de motores (F21): teclas → acciones, y el gas vuelve a 0 al perder el foco.
import { describe, expect, it } from 'vitest';
import { conectarTeclasMotor, type AccionMotor } from '../../../src/entrada/taller-motores';

function montar() {
  const v = Object.assign(new EventTarget(), { document: new EventTarget() });
  const ejes = { gas: 0, freno: 0, nitroso: 0 };
  const acciones: AccionMotor[] = [];
  const soltar = conectarTeclasMotor({ accion: (a) => acciones.push(a), eje: (e, x) => (ejes[e] = x) }, v as unknown as Window);
  const tecla = (tipo: 'keydown' | 'keyup', code: string, mas = {}) => v.dispatchEvent(Object.assign(new Event(tipo), { code, ...mas }));
  return { v, ejes, acciones, tecla, soltar };
}

describe('teclas del taller de motores', () => {
  it('el gas sigue mientras quede una de sus teclas puesta', () => {
    const t = montar();
    t.tecla('keydown', 'ArrowUp');
    t.tecla('keydown', 'KeyW');
    t.tecla('keyup', 'ArrowUp');
    expect(t.ejes.gas).toBe(1);
    t.tecla('keyup', 'KeyW');
    expect(t.ejes.gas).toBe(0);
  });
  it('al perder el foco o esconder la página, gas y freno vuelven a 0', () => {
    const t = montar();
    t.tecla('keydown', 'ArrowUp');
    t.tecla('keydown', 'KeyS');
    t.v.dispatchEvent(new Event('blur'));
    expect(t.ejes).toEqual({ gas: 0, freno: 0, nitroso: 0 });
    t.tecla('keydown', 'ArrowUp');
    t.v.document.dispatchEvent(new Event('visibilitychange'));
    expect(t.ejes.gas).toBe(0);
  });
  it('las de «Crear sonido»: muestra, gráfica y salir', () => {
    const t = montar();
    for (const k of ['KeyP', 'KeyH', 'Escape']) t.tecla('keydown', k);
    expect(t.acciones).toEqual(['muestra', 'grafica', 'salir']);
  });
  it('una acción por pulsación, y nada con Ctrl ni tras desconectar', () => {
    const t = montar();
    t.tecla('keydown', 'KeyE');
    t.tecla('keydown', 'KeyE', { repeat: true });
    t.tecla('keydown', 'KeyR', { ctrlKey: true });
    t.soltar();
    t.tecla('keydown', 'KeyT');
    expect(t.acciones).toEqual(['subir']);
  });
});
