// BL-T20-PESO: desde `src/main.ts` no se llega por imports estáticos a lo que se carga al usarlo. Lee el texto como `tests/unit/f14/imports-taller.test.ts`: `import type` no cuenta,
// `import { type X }` sí (con `verbatimModuleSyntax` el módulo se carga igual).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const RE = /(?:^|[;\n}])\s*(?:import|export)\s+(type\s+)?(?:[^'";]*?)\s*from\s*['"](\.[^'"]+)['"]|(?:^|[;\n])\s*import\s*['"](\.[^'"]+)['"]/g;
function esArchivo(f: string): boolean {
  try {
    return readFileSync(f, 'utf8') !== null;
  } catch {
    return false;
  }
}
const unir = (desde: string, espec: string) => new URL(espec, `file:///${desde}`).pathname.slice(1);

function importsDe(archivo: string): string[] {
  const texto = readFileSync(archivo, 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1');
  return [...texto.matchAll(RE)].flatMap((m) => {
    const espec = m[2] ?? m[3]!;
    if (m[1] || espec.endsWith('.css')) return [];
    const base = unir(archivo, espec);
    const r = [base, `${base}.ts`, `${base}/index.ts`].find(esArchivo);
    return r ? [r] : [];
  });
}

/** Lo que se alcanza desde `src/main.ts`, con el camino más corto. */
function alcanzables(): Map<string, string[]> {
  const camino = new Map([['src/main.ts', ['src/main.ts']]]);
  for (const [f, c] of camino) for (const a of importsDe(f)) if (!camino.has(a)) camino.set(a, [...c, a]);
  return camino;
}

const AL_USARLO: Record<string, string[]> = {
  'capas de análisis': ['src/perezoso/capas.ts', 'src/ui/capas.ts'],
  'plano con cotas y compartir': ['src/perezoso/plano-con-cotas.ts', 'src/ui/dibujo-tecnico.ts', 'src/ui/compartir.ts'],
  instrucciones: ['src/perezoso/instrucciones.ts', 'src/ui/instrucciones.ts'],
  desafíos: ['src/perezoso/desafios.ts', 'src/ui/desafios.ts'],
  'vía, escenario y convoy': ['src/perezoso/mundo.ts', 'src/perezoso/convoy.ts', 'src/ui/modo-via.ts', 'src/ui/modo-escenario.ts', 'src/editor/modo-via.ts', 'src/editor/modo-escenario.ts'],
  'biblioteca de ensambles': ['src/perezoso/biblioteca-ensambles.ts'],
  'medir y choques': ['src/perezoso/medir.ts', 'src/ui/medir.ts', 'src/ui/choques.ts'],
  repetición: ['src/perezoso/repeticion.ts', 'src/ui/repeticion.ts'],
  'kits y ejemplos': ['src/perezoso/ejemplos.ts', 'src/arranque/ejemplos.ts', 'src/primeros-pasos/kits.ts'],
  Modelar: ['src/perezoso/modelar.ts', 'src/ui/modelar/controlador.ts', 'src/editor/dibujo/controlador.ts', 'src/arranque/dibujo.ts', 'src/arranque/pasos.ts'],
};

describe('BL-T20-PESO: lo que se carga al usarlo no está en el arranque', () => {
  const m = alcanzables();
  it('el grafo se lee de verdad', () => {
    expect(m.size).toBeGreaterThan(300);
    expect(m.has('src/perezoso/cargador.ts')).toBe(true);
    expect(m.has('src/editor/taller/modelar-conectar.ts')).toBe(true);
  });
  for (const [parte, archivos] of Object.entries(AL_USARLO))
    it(parte, () => {
      for (const f of archivos) {
        expect(esArchivo(f), f).toBe(true);
        expect(m.get(f)?.join(' → ')).toBeUndefined();
      }
    });
});
