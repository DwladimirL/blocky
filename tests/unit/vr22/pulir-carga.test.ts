// BL-VR-22: detalles de la revisión en vivo de F14 (desvíos 2, 3 y 5; el 1, el foco de la placa, lo comprueba `tests/e2e/humo.cjs`).
import { describe, expect, it } from 'vitest';
import { pintarFranjaTrasEntrar } from '../../../src/arranque/desafios';
import { ayudaFranja, TEXTO_FRANJA_CARGANDO } from '../../../src/ui/desafios';
import { lugarColumna } from '../../../src/ui/camara-taller';
import { esCaraLatina } from '../../../src/pwa/fuentes';

describe('franja del desafío mientras carga la física (desvío 2)', () => {
  it('en el taller pide «Probar ▶»; mientras carga dice que carga; en la prueba solo lo que pide', () => {
    expect(ayudaFranja('Llega a 30 km/h.', false)).toBe('Llega a 30 km/h. Pulsa «Probar ▶» para intentarlo.');
    expect(ayudaFranja('Llega a 30 km/h.', false, true)).toBe(`Llega a 30 km/h. ${TEXTO_FRANJA_CARGANDO}`);
    expect(ayudaFranja('Llega a 30 km/h.', false, true)).not.toContain('Pulsa');
    expect(ayudaFranja('Llega a 30 km/h.', true, true)).toBe('Llega a 30 km/h.');
  });

  it('pintarFranjaTrasEntrar marca «cargando» solo mientras espera, y repinta sin él', async () => {
    let resolver: () => void = () => {};
    const carga = new Promise<void>((r) => (resolver = r));
    let prueba = false;
    const pintadas: [boolean, boolean | undefined][] = [];
    const espera = pintarFranjaTrasEntrar((p, c) => pintadas.push([p, c]), () => prueba, () => true, {
      estado: () => 'cargando',
      cargar: () => carga.then(() => void (prueba = true)),
    });
    expect(pintadas).toEqual([[false, true]]);
    resolver();
    await espera;
    expect(pintadas.at(-1)![0]).toBe(true);
    expect(pintadas.at(-1)![1]).toBeFalsy();
  });

  it('con la física lista no marca «cargando»', () => {
    const pintadas: (boolean | undefined)[] = [];
    pintarFranjaTrasEntrar((_p, c) => pintadas.push(c), () => false, () => true, { estado: () => 'lista', cargar: () => Promise.resolve() });
    expect(pintadas).toEqual([false]);
  });
});

describe('columna de la cámara y «◀ Taller» (desvío 3)', () => {
  const barra = { izquierda: 8, arriba: 8, derecha: 300, abajo: 52 };
  it('en «A» con Lógica abierta (zona libre desde x = 0) baja hasta debajo del grupo izquierdo de la barra', () => {
    expect(lugarColumna({ arriba: 0, abajo: 0, izquierda: 0, derecha: 400 }, 8, barra)).toEqual({ izquierda: 8, arriba: 60 });
  });
  it('a la derecha del grupo, o ya debajo de la barra, queda donde estaba', () => {
    expect(lugarColumna({ arriba: 0, abajo: 0, izquierda: 300, derecha: 0 }, 8, barra)).toEqual({ izquierda: 308, arriba: 8 });
    expect(lugarColumna({ arriba: 56, abajo: 0, izquierda: 0, derecha: 0 }, 8, barra)).toEqual({ izquierda: 8, arriba: 64 });
    expect(lugarColumna({ arriba: 0, abajo: 0, izquierda: 0, derecha: 0 })).toEqual({ izquierda: 8, arriba: 8 });
  });
});

describe('fuentes para jugar sin red (desvío 5)', () => {
  it('toma las caras latin y latin-ext de Google, no las otras', () => {
    expect(esCaraLatina('U+0000-00FF, U+0131, U+0152-0153, U+2000-206F')).toBe(true);
    expect(esCaraLatina('U+0100-02BA, U+02BD-02C5, U+1E00-1E9F')).toBe(true);
    expect(esCaraLatina('U+0301, U+0400-045F, U+0490-0491')).toBe(false);
    expect(esCaraLatina('U+0102-0103, U+0110-0111, U+1EA0-1EF9')).toBe(false);
  });
  it('sin rango propio (todo Unicode) o con comodín, también', () => {
    expect(esCaraLatina('U+0-10FFFF')).toBe(true);
    expect(esCaraLatina('U+00??')).toBe(true);
    expect(esCaraLatina('')).toBe(false);
  });
});
