import { readdirSync, readFileSync } from 'node:fs';
import { defineConfig } from 'vitest/config';

const TODAS = 'tests/unit/**/*.test.ts';

/**
 * Las pruebas que miden tiempo (usan `performance.now`) van al final y de una en una: con la máquina repartida entre cientos de archivos, un tope justo falla sin que el código haya cambiado
 * (BL-VR-46). Se reconocen solas: no hay lista que mantener.
 */
const DE_RITMO = archivos('tests/unit').filter((f) => f.endsWith('.test.ts') && readFileSync(f, 'utf8').includes('performance.now'));

function archivos(carpeta: string): string[] {
  return readdirSync(carpeta, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? archivos(`${carpeta}/${e.name}`) : [`${carpeta}/${e.name}`]));
}

const comun = { environment: 'node' as const, testTimeout: 20000 };

export default defineConfig({
  test: {
    projects: [
      { test: { ...comun, name: 'unidad', include: [TODAS], exclude: DE_RITMO, sequence: { groupOrder: 0 } } },
      { test: { ...comun, name: 'ritmo', include: DE_RITMO, fileParallelism: false, sequence: { groupOrder: 1 } } },
    ],
  },
});
