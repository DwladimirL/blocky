// Cierre F3 tanda 2: los README de catálogo, física y stats dicen que hay transmisión, tren motriz y hoja del tren.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const leer = (carpeta: string) => readFileSync(new URL(`../../../src/${carpeta}/README.md`, import.meta.url), 'utf8');

describe('README de los nodos', () => {
  it('catalogo habla de la transmisión y ya no dice que el motor de cilindros falta en CATALOGO_BASE', () => {
    expect(leer('catalogo')).toContain('transmision');
    expect(leer('catalogo')).not.toContain('todavía no está en `CATALOGO_BASE`');
  });
  it('fisica habla del tren motriz', () => expect(leer('fisica')).toContain('tren-motriz.ts'));
  it('stats habla de la hoja del tren: parRueda y aceleracion', () => {
    expect(leer('stats')).toContain('parRueda');
    expect(leer('stats')).toContain('aceleracion');
  });
});
