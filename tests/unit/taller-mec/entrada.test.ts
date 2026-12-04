// BL-T4-TALLER (b): teclas 1–9 y C, botones táctiles de grupo y cámara; si un dedo sale o la pestaña pierde el foco, todo vuelve a 0.
import { afterEach, describe, expect, it } from 'vitest';
import { BOTONES, BOTONES_GRUPO } from '../../../src/contratos/entrada';
import { EstadoEntrada } from '../../../src/entrada/entrada';

const manejo = () => {
  const e = new EstadoEntrada();
  e.cambiarPerfil({ modo: 'manejo', vehiculo: 'tierra' });
  return e;
};

describe('teclas de los grupos y de la cámara', () => {
  it('Digit1..9 y Numpad1..9 mantienen su grupo mientras están abajo', () => {
    BOTONES_GRUPO.forEach((boton, i) => {
      const n = i + 1;
      for (const codigo of [`Digit${n}`, `Numpad${n}`]) {
        const e = manejo();
        expect(e.procesarTecla(codigo, true), codigo).toBe(true);
        const a = e.leer(1);
        expect(a.botones[boton], codigo).toBe(true);
        expect(a.pulsados[boton], `${codigo} baja en este cuadro`).toBe(true);
        expect(e.leer(2).pulsados[boton], `${codigo} solo una vez`).toBe(false);
        e.procesarTecla(codigo, false);
        expect(e.leer(3).botones[boton], `${codigo} suelta`).toBe(false);
      }
    });
    expect(BOTONES_GRUPO).toHaveLength(9);
    for (const b of BOTONES_GRUPO) expect(BOTONES).toContain(b);
  });

  it('C pasa a la cámara siguiente una sola vez por pulsación', () => {
    const e = manejo();
    const avisos: string[] = [];
    e.alPulsarBoton = (b) => avisos.push(b);
    e.procesarTecla('KeyC', true);
    e.leer(1);
    e.leer(2);
    expect(avisos).toEqual(['camaraSiguiente']);
    e.procesarTecla('KeyC', false);
    e.leer(3);
    e.procesarTecla('KeyC', true);
    e.leer(4);
    expect(avisos).toEqual(['camaraSiguiente', 'camaraSiguiente']);
  });

  it('las teclas de grupo y C no mueven grupos en el taller (allí 1 a 6 son las vistas exactas de BL-VR-4)', () => {
    const e = new EstadoEntrada();
    e.procesarTecla('Digit1', true);
    const a = e.leer(1);
    expect(a.botones.grupo1).toBe(false);
    expect(a.pulsados.vistaFrente).toBe(true);
    expect(e.procesarTecla('KeyC', true)).toBe(false);
  });
});

describe('botones táctiles', () => {
  it('un botón de grupo mantenido por toque cuenta como pulsado y fuente «toque»', () => {
    const e = manejo();
    e.botonTactil('grupo3', true);
    const a = e.leer(1);
    expect(a.botones.grupo3).toBe(true);
    expect(a.fuente).toBe('toque');
  });

  it('el botón de cámara táctil se pulsa una vez', () => {
    const e = manejo();
    let veces = 0;
    e.alPulsarBoton = () => veces++;
    e.pulsarUnaVez('camaraSiguiente');
    e.leer(1);
    e.leer(2);
    expect(veces).toBe(1);
  });

  it('un toque más corto que un cuadro (baja y sube antes de leer) cuenta una vez: el grupo y la cámara no se pierden', () => {
    const e = manejo();
    let camaras = 0;
    e.alPulsarBoton = () => camaras++;
    e.botonTactil('grupo2', true);
    e.botonTactil('grupo2', false);
    e.botonTactil('camaraSiguiente', true);
    e.botonTactil('camaraSiguiente', false);
    const a = e.leer(1);
    expect(a.botones.grupo2).toBe(true);
    expect(a.pulsados.grupo2).toBe(true);
    expect(camaras).toBe(1);
    const b = e.leer(2);
    expect(b.botones.grupo2).toBe(false);
    expect(b.pulsados.grupo2).toBe(false);
  });

  it('al soltar o perder el foco, los grupos vuelven a 0', () => {
    const e = manejo();
    e.botonTactil('grupo1', true);
    e.procesarTecla('Digit2', true);
    expect(e.leer(1).botones.grupo1).toBe(true);
    e.soltarTodo();
    const a = e.leer(2);
    for (const b of BOTONES_GRUPO) expect(a.botones[b], b).toBe(false);
  });
});

describe('el evento de cámara siguiente', () => {
  const previo = (globalThis as { document?: unknown }).document;
  afterEach(() => {
    (globalThis as { document?: unknown }).document = previo;
  });

  it('por defecto, C sale como evento del documento («bl:camara-siguiente»); sin documento no falla', () => {
    const recibidos: string[] = [];
    (globalThis as { document?: unknown }).document = { dispatchEvent: (ev: { type: string }) => recibidos.push(ev.type) };
    (globalThis as { CustomEvent?: unknown }).CustomEvent ??= class {
      constructor(public type: string, public init?: unknown) {}
    };
    const e = manejo();
    e.procesarTecla('KeyC', true);
    e.leer(1);
    expect(recibidos).toEqual(['bl:camara-siguiente']);
    (globalThis as { document?: unknown }).document = undefined;
    e.procesarTecla('KeyC', false);
    e.procesarTecla('KeyC', true);
    expect(() => e.leer(2)).not.toThrow();
  });
});
