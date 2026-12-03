// Cierre F3 tandas 1 y 2: cada e2e tiene su script en package.json y su archivo en tests/e2e/.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import paquete from '../../../package.json';

const scripts = paquete.scripts as Record<string, string>;

describe('scripts de package.json', () => {
  it.each(['carro', 'taller', 'cohete', 'vuelo', 'forma', 'tren', 'panel'])('«npm run %s» corre su e2e y el archivo existe', (nombre) => {
    expect(scripts[nombre]).toBe(`node tests/e2e/${nombre}.cjs`);
    const texto = readFileSync(new URL(`../../e2e/${nombre}.cjs`, import.meta.url), 'utf8');
    expect(texto.length).toBeGreaterThan(100);
  });
});
