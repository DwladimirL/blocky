// BL-VR-23: la hoja «?» y la ayuda al pasar no comparten clase, y + y − de la repetición valen en un teclado español.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { codigoEnRepeticion, conectarTeclado, EstadoEntrada } from '../../../src/entrada/entrada';

const leer = (ruta: string) => readFileSync(new URL(`../../../${ruta}`, import.meta.url), 'utf8');

describe('la hoja de atajos', () => {
  it('solo `ayuda-teclas.css` da estilo a `.bl-ayuda`; la ayuda al pasar tiene su clase', () => {
    expect(leer('src/ui/barra-contextual.css')).not.toMatch(/\.bl-ayuda\s*[{,[]/);
    expect(leer('src/ui/barra-contextual.css')).toMatch(/\.bl-globo-ayuda \{/);
    expect(leer('src/ui/barra-contextual.ts')).toContain("className = 'bl-globo-ayuda'");
    expect(leer('src/ui/ayuda-teclas.css')).toMatch(/^\.bl-ayuda \{/m);
  });
});

describe('+ y − de la repetición', () => {
  it.each([
    ['BracketRight', '+', 'Equal'],
    ['Slash', '-', 'Minus'],
    ['Equal', '=', 'Equal'],
    ['NumpadAdd', '+', 'NumpadAdd'],
    ['KeyW', 'w', 'KeyW'],
  ])('%s con «%s» es %s', (codigo, caracter, esperado) => expect(codigoEnRepeticion(codigo, caracter)).toBe(esperado));

  it('la tecla + española acerca mientras se mantiene y se suelta, también si el carácter cambió al soltarla', () => {
    const oyentes = new Map<string, (e: unknown) => void>();
    const ventana = { addEventListener: (t: string, f: (e: unknown) => void) => oyentes.set(t, f), removeEventListener: () => undefined };
    const g = globalThis as Record<string, unknown>;
    const antes = { HTMLElement: g.HTMLElement, document: g.document };
    g.HTMLElement = class {};
    g.document = { addEventListener: () => undefined, removeEventListener: () => undefined };
    try {
      const estado = new EstadoEntrada();
      const soltar = conectarTeclado(estado, ventana as unknown as Window);
      const tecla = (key: string) => ({ code: 'BracketRight', key, target: null, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, repeat: false, preventDefault: () => undefined });
      estado.fijarRepeticion(true);
      oyentes.get('keydown')!(tecla('+'));
      expect(estado.leer(0).botones.repeticionAcercar).toBe(true);
      expect(estado.leer(1).botones.repeticionAcercar).toBe(true);
      oyentes.get('keyup')!(tecla('*'));
      expect(estado.leer(2).botones.repeticionAcercar).toBe(false);
      soltar();
    } finally {
      Object.assign(g, antes);
    }
  });
});
