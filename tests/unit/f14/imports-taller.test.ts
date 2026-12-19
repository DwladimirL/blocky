// F14 · criterio 9 (BL-T14-CARGA, D-124, D-125): lo que el taller importa al arrancar no importa la física de forma estática.
// Lee el grafo de imports desde `src/main.ts` y `src/pwa/registro.ts` (los dos <script> de index.html) sin contar los `import()` ni los `import type`.
// Si una función pura nueva hace falta en el arranque, va a `src/fisica/puras.ts` o `src/manejo/textos-prueba.ts`, no se importa del módulo de la física.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

// — El grafo de imports estáticos: solo lee el texto. `import type …` y `export type …` no cuentan (no dejan nada en el JS); `import { type A }` sí cuenta,
// porque con `verbatimModuleSyntax` queda `import {} from …` y el módulo se carga igual. Rutas relativas a la raíz del repo, con `/`. —
const RAIZ = new URL('../../../', import.meta.url);

const RE_ESTATICO = /(?:^|[;\n}])\s*(?:import|export)\s+(type\s+)?([^'";]*?)\s*from\s*['"]([^'"]+)['"]|(?:^|[;\n])\s*import\s*['"]([^'"]+)['"]/g;

/** `a/b/../c` → `a/c`. */
function normalizar(ruta: string): string {
  const out: string[] = [];
  for (const parte of ruta.split('/')) {
    if (parte === '' || parte === '.') continue;
    if (parte === '..') out.pop();
    else out.push(parte);
  }
  return out.join('/');
}

/** El texto de un archivo del repo, o null si no existe (o es una carpeta). */
function leer(rel: string): string | null {
  try {
    return readFileSync(new URL(rel, RAIZ), 'utf8');
  } catch {
    return null;
  }
}
const esArchivo = (rel: string): boolean => leer(rel) !== null;

function resolverRuta(desde: string, espec: string): string | null {
  const base = normalizar(`${desde.slice(0, desde.lastIndexOf('/'))}/${espec}`);
  for (const c of [base, `${base}.ts`, `${base}.js`, `${base}/index.ts`]) if (esArchivo(c)) return c;
  return null;
}

/** Quita comentarios de bloque y de línea (aproximado: basta para encontrar imports). */
function sinComentarios(texto: string): string {
  return texto.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1');
}

/** Imports estáticos de valor de un archivo de `src/`: rutas relativas a la raíz, o nombres de paquete (los que no empiezan por `.`). */
function importsDe(archivo: string): string[] {
  const texto = sinComentarios(leer(archivo) ?? '');
  const salida: string[] = [];
  for (const m of texto.matchAll(RE_ESTATICO)) {
    const espec = m[3] ?? m[4];
    if (!espec || m[1] || espec.endsWith('.css')) continue;
    if (!espec.startsWith('.')) salida.push(espec);
    else {
      const r = resolverRuta(archivo, espec);
      if (r) salida.push(r);
    }
  }
  return salida;
}

const esPaquete = (m: string): boolean => !m.startsWith('src/') && !m.startsWith('tests/');

/** Todo lo que se alcanza desde `entrada` por imports estáticos, con el camino más corto que lo trajo. */
function alcanzables(entrada: string): Map<string, string[]> {
  const camino = new Map<string, string[]>([[entrada, [entrada]]]);
  const cola = [entrada];
  while (cola.length > 0) {
    const actual = cola.shift()!;
    if (esPaquete(actual)) continue;
    for (const a of importsDe(actual)) {
      if (camino.has(a)) continue;
      camino.set(a, [...camino.get(actual)!, a]);
      cola.push(a);
    }
  }
  return camino;
}

/** Lo que solo entra en el trozo de la física (`src/fisica/modulo-fisica.ts`). */
const DE_LA_FISICA = [
  'src/fisica/modulo-fisica.ts',
  'src/fisica/simulacion.ts',
  'src/fisica/cinta.ts',
  'src/fisica/objetos.ts',
  'src/fisica/actuadores.ts',
  'src/fisica/acoples.ts',
  'src/fisica/contacto.ts',
  'src/vehiculo/colliders-malla.ts',
  'src/manejo/prueba.ts',
];
const esDeLaFisica = (m: string): boolean => DE_LA_FISICA.includes(m) || m.startsWith('@dimforge/rapier3d');

function quienLoTrae(entrada: string): string[] {
  const camino = alcanzables(entrada);
  const out: string[] = [];
  for (const [m, c] of camino) if (esDeLaFisica(m)) out.push(c.join(' → '));
  return out;
}

describe('F14 · criterio 9: el arranque no importa la física', () => {
  it('desde src/main.ts no se llega a simulacion.ts ni a @dimforge/rapier3d* por imports estáticos', () => {
    expect(quienLoTrae('src/main.ts')).toEqual([]);
  });

  it('desde src/pwa/registro.ts tampoco (el registro del service worker solo espera la carga)', () => {
    expect(quienLoTrae('src/pwa/registro.ts')).toEqual([]);
  });

  it('el grafo se lee de verdad: desde src/main.ts llegan más de 300 módulos, y src/fisica/cargar.ts entre ellos', () => {
    const m = alcanzables('src/main.ts');
    expect(m.size).toBeGreaterThan(300);
    expect(m.has('src/fisica/cargar.ts')).toBe(true);
    expect(m.has('src/fisica/puras.ts')).toBe(true);
  });

  it('el trozo de la física sí llega a Rapier y a SesionPrueba (si no, la prueba de arriba no probaría nada)', () => {
    const m = alcanzables('src/fisica/modulo-fisica.ts');
    expect(m.has('@dimforge/rapier3d-compat')).toBe(true);
    expect(m.has('src/manejo/prueba.ts')).toBe(true);
    expect(m.has('src/fisica/simulacion.ts')).toBe(true);
  });

  it('cargar.ts importa el trozo solo con import() (y tipos con import type)', () => {
    expect(importsDe('src/fisica/cargar.ts').filter((m) => !esPaquete(m))).toEqual([]);
    const texto = leer('src/fisica/cargar.ts') ?? '';
    expect(texto).toMatch(/import\('\.\/modulo-fisica'\)/);
  });

  it('puras.ts y textos-prueba.ts no importan nada de la física', () => {
    for (const f of ['src/fisica/puras.ts', 'src/manejo/textos-prueba.ts']) {
      expect([...alcanzables(f).keys()].filter(esDeLaFisica), f).toEqual([]);
    }
  });

  it('lee bien los casos de borde: import type no cuenta, import { type X } y export … from sí', () => {
    // `src/arranque/contexto.ts` trae `SesionPrueba` solo como tipo.
    expect(importsDe('src/arranque/contexto.ts')).not.toContain('src/manejo/prueba.ts');
    // `simulacion.ts` reexporta lo puro con `export { … } from './puras'`.
    expect(importsDe('src/fisica/simulacion.ts')).toContain('src/fisica/puras.ts');
  });
});
