// BL-MJ-9: lo puro del panel de gráficas: marcas de tiempo, escala, lectura con unidad o «—» con motivo, dónde va y cuántas muestras se dibujan.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { cifraTexto, escalaY, lecturaDe, limitesPanel, lugarTelemetria, marcasTiempo, muestrasADibujar } from '../../../src/ui/telemetria';
import { MOTIVOS, RegistroTelemetria, VARIABLES } from '../../../src/telemetria/muestras';
import { PruebaFalsa } from './falsa';

const variable = (c: string) => VARIABLES.find((v) => v.clave === c)!;

describe('panel de telemetría', () => {
  it('marcas de tiempo: un paso redondo, como mucho 7 marcas', () => {
    expect(marcasTiempo(0, 3)).toEqual([0, 0.5, 1, 1.5, 2, 2.5, 3]);
    expect(marcasTiempo(0, 5)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(marcasTiempo(0, 30)).toEqual([0, 5, 10, 15, 20, 25, 30]);
    expect(marcasTiempo(12.3, 312.3)).toEqual([60, 120, 180, 240, 300]);
    for (const [a, b] of [[0, 0.4], [0, 7], [5, 95], [0, 300]] as const) {
      const m = marcasTiempo(a, b);
      expect(m.length).toBeGreaterThanOrEqual(1);
      expect(m.length).toBeLessThanOrEqual(7);
    }
  });

  it('escala vertical con aire; una línea plana no queda pegada al borde; sin datos, null', () => {
    expect(escalaY({ min: 0, max: 100 })).toEqual({ min: -5, max: 105 });
    expect(escalaY({ min: 3, max: 3 })).toEqual({ min: 2, max: 4 });
    expect(escalaY(null)).toBeNull();
  });

  it('la lectura lleva unidad y coma decimal; lo no medible, «—» con su motivo', () => {
    const r = new RegistroTelemetria();
    const p = new PruebaFalsa();
    p.telemetria.velocidadKmh = 42.25;
    r.cuadro(p);
    expect(lecturaDe(r.bufer, variable('velocidad'), 0)).toEqual({ texto: '42,3 km/h' });
    expect(lecturaDe(r.bufer, variable('rpm'), 0)).toEqual({ texto: '—', motivo: MOTIVOS.sinMotor });
    expect(lecturaDe(r.bufer, variable('velocidad'), -1).texto).toBe('—');
    expect(cifraTexto(3.5, 0)).toBe('4');
  });

  it('en la prueba va arriba a la izquierda bajo el HUD; en el taller, abajo a la derecha de la zona libre', () => {
    const r = { arriba: 50, abajo: 120, izquierda: 200, derecha: 10 };
    expect(lugarTelemetria(r, true, 180)).toEqual({ izquierda: 208, arriba: 188 });
    expect(lugarTelemetria(r, true, 0)).toEqual({ izquierda: 208, arriba: 58 });
    expect(lugarTelemetria(r, false)).toEqual({ derecha: 18, abajo: 128 });
  });

  it('dibuja como mucho una muestra por px, siempre con la última', () => {
    expect(muestrasADibujar(0, 300)).toEqual([]);
    expect(muestrasADibujar(5, 300)).toEqual([0, 1, 2, 3, 4]);
    const m = muestrasADibujar(3000, 388);
    expect(m.length).toBeLessThanOrEqual(389);
    expect(m[0]).toBe(0);
    expect(m[m.length - 1]).toBe(2999);
  });

  it('cada variable tiene unidad, columna del CSV, qué la mueve, rayas propias y un token de tokens.css que existe', () => {
    const tokens = readFileSync('src/estilo/tokens.css', 'utf8');
    for (const v of VARIABLES) {
      expect(v.unidad.length, v.clave).toBeGreaterThan(0);
      expect(v.queLaMueve.length, v.clave).toBeGreaterThan(20);
      expect(tokens, v.token).toContain(`${v.token}:`);
    }
    expect(new Set(VARIABLES.map((v) => v.token)).size).toBe(VARIABLES.length);
    expect(new Set(VARIABLES.map((v) => v.rayas.join('-'))).size).toBe(VARIABLES.length);
  });

  it('el CSS del panel no escribe colores a mano (todo sale de tokens.css)', () => {
    const css = readFileSync('src/ui/telemetria.css', 'utf8');
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(/i);
  });
});

describe('limitesPanel', () => {
  it('en un teléfono el panel no baja hasta el joystick ni el freno, ni tapa el botón de sonido de la derecha', () => {
    const vista = { ancho: 390, alto: 844 };
    const joystick = { izquierda: 16, arriba: 680, derecha: 156, abajo: 820 };
    const freno = { izquierda: 300, arriba: 720, derecha: 374, abajo: 820 };
    const sonido = { izquierda: 338, arriba: 230, derecha: 382, abajo: 274 };
    const l = limitesPanel({ izquierda: 8, arriba: 254 }, [joystick, freno, sonido], vista);
    expect(l.anchoMax).toBe(338 - 8 - 8);
    expect(l.altoMax).toBe(680 - 254 - 8);
  });

  it('sin nada que estorbe: 440 px de ancho y hasta abajo de la ventana', () => {
    expect(limitesPanel({ izquierda: 8, arriba: 250 }, [], { ancho: 1280, alto: 800 })).toEqual({ anchoMax: 440, altoMax: 542 });
  });

  it('un control fuera de su franja (abajo a la derecha, lejos) no lo recorta', () => {
    const l = limitesPanel({ izquierda: 8, arriba: 250 }, [{ izquierda: 1100, arriba: 600, derecha: 1250, abajo: 760 }], { ancho: 1280, alto: 800 });
    expect(l).toEqual({ anchoMax: 440, altoMax: 542 });
  });
});
