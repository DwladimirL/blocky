// BL-INF-PARTIR: `main.ts` corto que llama a un archivo de enganche por nodo, y el taller repartido en archivos de menos de 700 líneas con la misma fachada.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as fachada from '../../../src/editor/taller';
import { archivosTs } from './fuente';

const lineas = (f: string) => readFileSync(f, 'utf8').split('\n').length;

describe('partir main.ts y taller.ts', () => {
  it('main.ts queda bajo 200 líneas y llama al `registrar…` de cada archivo de src/arranque/', () => {
    expect(lineas('src/main.ts')).toBeLessThan(200);
    const main = readFileSync('src/main.ts', 'utf8');
    for (const f of archivosTs('src/arranque').filter((x) => x !== 'contexto.ts')) {
      const fuente = readFileSync(`src/arranque/${f}`, 'utf8');
      const nombre = /export function (registrar\w+)\(/.exec(fuente)?.[1];
      expect(nombre, f).toBeDefined();
      expect(main, `${f}: ${nombre ?? ''}`).toContain(`${nombre ?? ''}(ctx`);
    }
  });

  it('cada archivo de src/editor/taller/ tiene menos de 700 líneas', () => {
    for (const f of archivosTs('src/editor/taller')) expect(lineas(`src/editor/taller/${f}`), f).toBeLessThan(700);
  });

  it('la fachada src/editor/taller.ts exporta lo mismo que antes de partirla', () => {
    expect(Object.keys(fachada).sort()).toEqual(['ID_PIEZA_BOCETO', 'Taller', 'eleccionTrasColocar', 'herramientaViejaDe', 'lugarDeNormal']);
    expect(typeof fachada.Taller).toBe('function');
    expect(fachada.ID_PIEZA_BOCETO).toBe('boceto');
  });
});
