// BL-T20-PESO: el tope del JS que se baja antes de ver el taller. Si salta, dice qué archivos crecieron o llegaron desde `base.json`: lo que no hace falta para ver el taller se carga al
// usarlo, con `crearTrozo` y `abrirTrozo` de `src/perezoso/cargador.ts`. El tope no se sube; la base se pone al día con `node tests/unit/peso/medir-trozos.mjs --base`.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const TOPE_KB = 900;
const nodo = (globalThis as unknown as { process: { execPath: string; env: Record<string, string | undefined> } }).process;

interface Peso {
  kB: number;
  modulos: Record<string, number>;
}

/** Los que más crecieron, de mayor a menor. */
export function loQueCrecio(antes: Peso, ahora: Peso, cuantos = 12): string[] {
  return Object.entries(ahora.modulos)
    .map(([m, kB]) => ({ m, mas: kB - (antes.modulos[m] ?? 0), nuevo: !(m in antes.modulos) }))
    .filter((x) => x.mas >= 0.2)
    .sort((a, b) => b.mas - a.mas)
    .slice(0, cuantos)
    .map((x) => `  +${x.mas.toFixed(1)} kB  ${x.m}${x.nuevo ? ' (nuevo)' : ''}`);
}

it('dice qué creció y qué es nuevo, de mayor a menor', () => {
  const antes = { kB: 3, modulos: { a: 1, b: 2 } };
  expect(loQueCrecio(antes, { kB: 9, modulos: { a: 2.5, b: 2.1, c: 4.4 } })).toEqual(['  +4.4 kB  c (nuevo)', '  +1.5 kB  a']);
});

it(`el JS de antes del taller pesa menos de ${TOPE_KB} kB con gzip`, { timeout: 120_000 }, () => {
  const guion = new URL('./medir-trozos.mjs', import.meta.url);
  // En otro proceso: Vitest corre con NODE_ENV=test y la construcción de verdad no.
  const ahora = JSON.parse(execFileSync(nodo.execPath, [guion.pathname], { encoding: 'utf8', env: { ...nodo.env, NODE_ENV: 'production' }, maxBuffer: 1 << 26 })) as Peso;
  const antes = JSON.parse(readFileSync(new URL('./base.json', import.meta.url), 'utf8')) as Peso;
  expect(Object.keys(ahora.modulos).length).toBeGreaterThan(300);
  expect(ahora.kB, `${ahora.kB} kB (tope ${TOPE_KB}, base ${antes.kB}). Creció:\n${loQueCrecio(antes, ahora).join('\n')}\n`).toBeLessThan(TOPE_KB);
});
