// BL-T2-VUELO · hallazgos 10 y 7: el joystick lee cada eje por separado (arriba + un lado a tope = acelerar 1 y girar 1)
// y el botón de freno tiene estado presionado.
import { describe, expect, it } from 'vitest';
import { EstadoEntrada } from '../../../src/entrada/entrada';
import { readFileSync } from 'node:fs';
import fuente from '../../../src/entrada/controles-tactiles.ts?raw';
import { ALCANCE_DEDO, EJES_JOYSTICK, leerJoystick, ZONA_MUERTA } from '../../../src/entrada/controles-tactiles';

const R = 66; // radio de la base de 132 px

describe('joystick táctil (hallazgo 10)', () => {
  it('arriba y a la derecha a tope (la esquina del recuadro) da acelerar 1 y girar 1', () => {
    const l = leerJoystick(R, -R, R);
    expect(l.suelta).toBe(false);
    expect(l.acelerar).toBe(1);
    expect(l.girar).toBe(1);
  });

  it('arriba y a la izquierda a tope da acelerar 1 y girar −1', () => {
    const l = leerJoystick(-R, -R, R);
    expect(l.acelerar).toBe(1);
    expect(l.girar).toBe(-1);
  });

  it('abajo y a un lado a tope: reversa a tope y giro a tope', () => {
    const l = leerJoystick(R, R, R);
    expect(l.acelerar).toBe(-1);
    expect(l.girar).toBe(1);
  });

  it('antes el recorte al círculo dejaba (0,74 ; 0,67): ahora el eje lateral no baja de 1 con el gas a tope', () => {
    // Punto de la medición de la revisión: dedo a tope de lado (x = R) con 90 % de gas (y = −0,9 R).
    const l = leerJoystick(R, -0.9 * R, R);
    expect(l.girar).toBe(1);
    expect(l.acelerar).toBeCloseTo(0.9, 5);
  });

  it('los dos ejes son independientes: un eje a tope no recorta al otro, en todo el recuadro', () => {
    for (const nx of [-1, -0.5, 0.3, 1]) {
      for (const ny of [-1, -0.5, 0.3, 1]) {
        const l = leerJoystick(nx * R, -ny * R, R);
        expect(l.girar).toBeCloseTo(nx, 10);
        expect(l.acelerar).toBeCloseTo(ny, 10);
      }
    }
  });

  it('más allá del recuadro cada eje se acota a ±1', () => {
    const l = leerJoystick(1.1 * R, -1.1 * R, R);
    expect(l.girar).toBe(1);
    expect(l.acelerar).toBe(1);
  });

  it('zona muerta: un dedo casi en el centro no mueve nada', () => {
    const l = leerJoystick(ZONA_MUERTA * R * 0.9, -ZONA_MUERTA * R * 0.9, R);
    expect(l.girar).toBe(0);
    expect(l.acelerar).toBe(0);
  });

  it('si el dedo sale del área táctil (más de 1,6 radios), suelta: ejes en 0', () => {
    const l = leerJoystick(ALCANCE_DEDO * R * 1.01, 0, R);
    expect(l.suelta).toBe(true);
    expect(l.girar).toBe(0);
    expect(l.acelerar).toBe(0);
  });

  it('con el dedo en la esquina del recuadro (1,41 radios) todavía no suelta', () => {
    expect(leerJoystick(R, -R, R).suelta).toBe(false);
  });

  it('la perilla se dibuja dentro del recuadro de la base', () => {
    const l = leerJoystick(5 * R, -5 * R, R);
    expect(l.suelta).toBe(true);
    const m = leerJoystick(1.1 * R, -1.1 * R, R);
    expect(Math.abs(m.perillaX)).toBeLessThanOrEqual(R);
    expect(Math.abs(m.perillaY)).toBeLessThanOrEqual(R);
  });

  it('con el estado de entrada: arriba + lado a tope da las mismas acciones que W + D del teclado', () => {
    const toque = new EstadoEntrada();
    toque.cambiarPerfil({ modo: 'manejo', vehiculo: 'tierra' });
    const l = leerJoystick(R, -R, R);
    toque.fijarEje('girar', l.girar);
    toque.fijarEje('acelerar', l.acelerar);
    const teclado = new EstadoEntrada();
    teclado.cambiarPerfil({ modo: 'manejo', vehiculo: 'tierra' });
    teclado.procesarTecla('KeyW', true);
    teclado.procesarTecla('KeyD', true);
    expect(toque.leer(1).ejes).toEqual(teclado.leer(1).ejes);
  });

  it('al soltar o perder el foco, todos los ejes vuelven a 0 (regla de CLAUDE.md)', () => {
    const e = new EstadoEntrada();
    e.cambiarPerfil({ modo: 'manejo', vehiculo: 'tierra' });
    e.fijarEje('girar', 1);
    e.fijarEje('acelerar', 1);
    e.soltarTodo();
    const a = e.leer(1);
    expect(a.ejes.girar).toBe(0);
    expect(a.ejes.acelerar).toBe(0);
  });
});

describe('segundo joystick con un cohete: cabeceo y guiñada', () => {
  /** Lo que hace el segundo joystick con un punto del dedo: lo mismo que `crearControlesTactiles`. */
  const mover = (e: EstadoEntrada, dx: number, dy: number) => {
    const l = leerJoystick(dx, dy, R);
    e.fijarEje(EJES_JOYSTICK.vuelo.lateral, l.suelta ? 0 : l.girar);
    e.fijarEje(EJES_JOYSTICK.vuelo.vertical, l.suelta ? 0 : l.acelerar);
  };
  const cohete = () => {
    const e = new EstadoEntrada();
    e.cambiarPerfil({ modo: 'manejo', vehiculo: 'cohete' });
    return e;
  };

  it('arriba = cabeceo +1 (nariz hacia adelante), abajo = −1; derecha = guiñada +1, izquierda = −1', () => {
    const e = cohete();
    mover(e, 0, -R);
    expect(e.leer(1).ejes).toMatchObject({ cabeceo: 1, guinada: 0, acelerar: 0, girar: 0 });
    mover(e, 0, R);
    expect(e.leer(2).ejes.cabeceo).toBe(-1);
    mover(e, R, 0);
    expect(e.leer(3).ejes).toMatchObject({ guinada: 1, cabeceo: 0 });
    mover(e, -R, 0);
    expect(e.leer(4).ejes.guinada).toBe(-1);
  });

  it('cabeceo y guiñada a la vez en la esquina del recuadro; el primer joystick sigue siendo del empuje', () => {
    const e = cohete();
    e.fijarEje(EJES_JOYSTICK.marcha.vertical, 1); // el dedo izquierdo empuja
    mover(e, R, -R);
    expect(e.leer(1).ejes).toMatchObject({ acelerar: 1, cabeceo: 1, guinada: 1 });
  });

  it('al soltar o salir del área táctil, cabeceo y guiñada vuelven a 0', () => {
    const e = cohete();
    mover(e, R, -R);
    mover(e, 3 * R, 0); // el dedo se va lejos
    expect(e.leer(1).ejes).toMatchObject({ cabeceo: 0, guinada: 0 });
    mover(e, R, -R);
    e.soltarTodo(); // pestaña sin foco
    expect(e.leer(2).ejes).toMatchObject({ cabeceo: 0, guinada: 0 });
  });

  it('el segundo joystick solo se muestra con el perfil «cohete»', () => {
    expect(fuente).toContain("estado.perfil.vehiculo === 'cohete'");
    expect(fuente).toMatch(/baseVuelo\.hidden = !vuelo/);
  });
});

describe('botón de freno presionado (hallazgo 7)', () => {
  const css = readFileSync(new URL('../../../src/ui/estilos.css', import.meta.url), 'utf8');
  it('hay una regla de estado presionado con el relleno de acento del contrato', () => {
    expect(css).toMatch(/\.bl-boton--presionado[^{]*\{[^}]*background: var\(--bl-color-acento\)/);
  });

  it('el botón se marca presionado al bajar el dedo y se desmarca al soltar, cancelar o perder la captura', () => {
    expect(fuente).toContain("classList.toggle('bl-boton--presionado', presionado)");
    expect(fuente).toContain("'aria-pressed'");
    expect(fuente).toMatch(/pointerdown[\s\S]*marcarFreno\(true\)/);
    expect(fuente).toMatch(/\['pointerup', 'pointercancel', 'lostpointercapture'\][\s\S]*marcarFreno\(false\)/);
  });
});
