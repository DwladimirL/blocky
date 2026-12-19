// BL-T14-LOGICA (F14, criterio 5, D-127): el trozo inicial no importa el editor de lógica ni su monitor de forma estática.
// Recorre los `import … from` y `export … from` (sin `import type` ni `import()`) desde las entradas de `index.html` y comprueba que
// `src/ui/logica/editor-logica.ts` y `monitor-logica.ts` solo se alcanzan por el `import()` de `src/ui/logica/cargar-logica.ts`.
// Las rutas son relativas a la raíz del repo (Vitest corre desde ahí); el proyecto no instala @types/node: solo `readFileSync` y `readdirSync`.
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const ENTRADAS = ['src/main.ts', 'src/pwa/registro.ts'];
const EDITOR = 'src/ui/logica/editor-logica.ts';
const MONITOR = 'src/ui/logica/monitor-logica.ts';

/** Las rutas relativas que un archivo importa en tiempo de ejecución (sin tipos ni `import()`). */
function importsEstaticos(codigo: string): string[] {
  const sinComentarios = codigo.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
  const fuera: string[] = [];
  const re = /(?:^|;|\n)\s*(import|export)\s+(type\s+)?([^;'"]*?)\s*from\s*['"]([^'"]+)['"]|(?:^|;|\n)\s*import\s*['"]([^'"]+)['"]/g;
  for (let m = re.exec(sinComentarios); m; m = re.exec(sinComentarios)) {
    if (m[5]) {
      fuera.push(m[5]);
      continue;
    }
    if (m[2] || !m[4]) continue; // `import type` / `export type`
    const cuerpo = m[3] ?? '';
    // `import { type A, type B } from` tampoco carga nada.
    const llaves = /^\{([\s\S]*)\}$/.exec(cuerpo.trim());
    if (llaves && (llaves[1] ?? '').split(',').every((x) => !x.trim() || /^type\s/.test(x.trim()))) continue;
    fuera.push(m[4]);
  }
  return fuera.filter((r) => r.startsWith('.') || r.startsWith('/'));
}

/** Todos los archivos de `src/`, con su ruta desde la raíz. */
function archivos(carpeta: string, fuera = new Set<string>()): Set<string> {
  for (const e of readdirSync(carpeta, { withFileTypes: true })) {
    const r = `${carpeta}/${e.name}`;
    if (e.isDirectory()) archivos(r, fuera);
    else fuera.add(r);
  }
  return fuera;
}
const TODOS = archivos('src');

/** `a/b/../c` → `a/c`. */
function normalizar(ruta: string): string {
  const partes: string[] = [];
  for (const p of ruta.split('/')) {
    if (p === '' || p === '.') continue;
    if (p === '..') partes.pop();
    else partes.push(p);
  }
  return partes.join('/');
}

function resolver(desde: string, r: string): string | null {
  const base = normalizar(r.startsWith('/') ? r : `${desde.slice(0, desde.lastIndexOf('/'))}/${r}`);
  for (const c of [base, `${base}.ts`, `${base}/index.ts`]) if (c.endsWith('.ts') && TODOS.has(c)) return c;
  return null; // CSS, JSON y otros recursos: no traen código de la lógica.
}

/** Cada archivo alcanzable desde las entradas sin `import()`, con quién lo trajo. */
function alcanzables(): Map<string, string> {
  const visto = new Map<string, string>();
  const cola = [...ENTRADAS];
  for (const e of cola) visto.set(e, '(entrada)');
  while (cola.length) {
    const f = cola.pop()!;
    for (const r of importsEstaticos(readFileSync(f, 'utf8'))) {
      const destino = resolver(f, r);
      if (destino && !visto.has(destino)) {
        visto.set(destino, f);
        cola.push(destino);
      }
    }
  }
  return visto;
}

describe('F14 · el editor de lógica fuera del trozo inicial (D-127)', () => {
  const grafo = alcanzables();
  const rel = new Set(grafo.keys());

  it('el recorrido llega al taller y a la interfaz (no es un grafo vacío)', () => {
    expect(rel.has('src/editor/taller/base.ts')).toBe(true);
    expect(rel.has('src/ui/interfaz.ts')).toBe(true);
    expect(rel.has('src/ui/logica/cargar-logica.ts')).toBe(true);
    expect(rel.has('src/ui/logica/eventos.ts')).toBe(true);
  });

  it('ninguna entrada importa editor-logica.ts ni monitor-logica.ts de forma estática', () => {
    expect(rel.has(EDITOR), `lo trae ${grafo.get(EDITOR)}`).toBe(false);
    expect(rel.has(MONITOR), `lo trae ${grafo.get(MONITOR)}`).toBe(false);
    expect(rel.has('src/ui/logica/texto-logica.ts')).toBe(false);
    expect(rel.has('src/ui/logica/plantillas-logica.ts')).toBe(false);
  });

  it('cargar-logica.ts los pide con import() y solo importa sus tipos', () => {
    const c = readFileSync('src/ui/logica/cargar-logica.ts', 'utf8');
    expect(c).toMatch(/import\(\s*'\.\/editor-logica'\s*\)/);
    expect(c).toMatch(/import\(\s*'\.\/monitor-logica'\s*\)/);
    expect(importsEstaticos(c).some((r) => /editor-logica|monitor-logica/.test(r))).toBe(false);
  });

  it('el detector de imports distingue tipos, import() y efectos', () => {
    const muestra = `import type { A } from './a';\nimport { type B } from './b';\nimport { C } from './c';\nimport './d.css';\nconst x = import('./e');\nexport { F } from './f';`;
    expect(importsEstaticos(muestra)).toEqual(['./c', './d.css', './f']);
  });
});
