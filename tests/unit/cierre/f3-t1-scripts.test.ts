// Cierre F3 tanda 1: cada e2e tiene su script en package.json y su archivo en tests/e2e/.
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const raiz = resolve(__dirname, '..', '..', '..');
const scripts = (JSON.parse(readFileSync(resolve(raiz, 'package.json'), 'utf8')) as { scripts: Record<string, string> }).scripts;

describe('scripts de package.json', () => {
  it.each(['carro', 'taller', 'cohete', 'vuelo', 'forma'])('«npm run %s» corre su e2e y el archivo existe', (nombre) => {
    expect(scripts[nombre]).toBe(`node tests/e2e/${nombre}.cjs`);
    expect(existsSync(resolve(raiz, 'tests', 'e2e', `${nombre}.cjs`))).toBe(true);
  });
});
