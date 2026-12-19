// BL-VR-13: «Menos movimiento» y el tema llegan a tiempo.
//   - el script en línea de index.html pone los mismos atributos que `aplicarPreferencias` (src/ui/vista.ts) antes del primer dibujo;
//   - src/ui/capas.ts lee `movimientoReducido()` de la hoja Vista y oye `bl:vista-cambio`, no `matchMedia` directo.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { aplicarPreferencias, leerPreferencias } from '../../../src/ui/vista';

const leer = (r: string) => readFileSync(new URL(`../../../${r}`, import.meta.url), 'utf8');

/** El script en línea (sin `src`) de index.html. */
function scriptEnLinea(): string {
  const m = leer('index.html').match(/<script>([\s\S]*?)<\/script>/);
  expect(m, 'index.html no trae el script en línea').not.toBeNull();
  return m![1]!;
}

/** Un <html> de mentira que anota sus atributos. */
function raizFalsa() {
  const attrs = new Map<string, string>();
  return {
    attrs,
    setAttribute: (n: string, v: string) => void attrs.set(n, v),
    removeAttribute: (n: string) => void attrs.delete(n),
  };
}

/** Corre el script en línea con `crudo` en `blocky.vista`; `tirar` simula Safari privado (getItem lanza). */
function correr(crudo: string | null, tirar = false) {
  const raiz = raizFalsa();
  const localStorage = { getItem: (k: string) => { if (tirar) throw new Error('privado'); return k === 'blocky.vista' ? crudo : null; } };
  new Function('localStorage', 'document', scriptEnLinea())(localStorage, { documentElement: raiz });
  return Object.fromEntries(raiz.attrs);
}

/** Lo que pondría `aplicarPreferencias` con lo mismo guardado. */
function comoVista(crudo: string | null) {
  const raiz = raizFalsa();
  aplicarPreferencias(raiz as unknown as HTMLElement, leerPreferencias({ getItem: () => crudo, setItem: () => {}, removeItem: () => {} }));
  return Object.fromEntries(raiz.attrs);
}

describe('vista antes del primer dibujo (BL-VR-13)', () => {
  it('el script en línea va en <head>, antes de los módulos, y es corto', () => {
    const html = leer('index.html');
    expect(html.indexOf('<script>')).toBeLessThan(html.indexOf('</head>'));
    expect(html.indexOf('<script>')).toBeLessThan(html.indexOf('src="/src/main.ts"'));
    expect(scriptEnLinea().trim().split('\n').length).toBeLessThanOrEqual(8);
  });

  it.each([
    JSON.stringify({ tema: 'oscuro', contraste: 'alto', tamanoTexto: 150, movimientoReducido: true }),
    JSON.stringify({ tema: 'claro', tamanoTexto: 125, movimientoReducido: false }),
    JSON.stringify({ tema: 'sistema', contraste: 'normal', tamanoTexto: 100, movimientoReducido: null }),
    JSON.stringify({ tema: 'morado', tamanoTexto: 200, movimientoReducido: 'si' }),
    '{roto',
    null,
  ])('pone lo mismo que aplicarPreferencias con %s', (crudo) => {
    expect(correr(crudo)).toEqual(comoVista(crudo));
  });

  it('sin localStorage (navegación privada) no rompe ni pone nada', () => {
    expect(() => correr(null, true)).not.toThrow();
    expect(correr(null, true)).toEqual({});
  });

  it('capas.ts sigue a la hoja Vista y no a matchMedia', () => {
    const capas = leer('src/ui/capas.ts');
    expect(capas).not.toContain('matchMedia');
    expect(capas).toMatch(/import \{[^}]*movimientoReducido[^}]*\} from '\.\/vista'/);
    expect(capas).toContain('EVENTO_VISTA_CAMBIO');
  });
});
