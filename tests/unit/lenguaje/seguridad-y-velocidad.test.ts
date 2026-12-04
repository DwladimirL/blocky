// BL-T5-LENGUAJE · el texto nunca se ejecuta (D-38, criterio 8 de F5), el lenguaje es general (criterio 3) y traducir es rápido.
import { describe, expect, it } from 'vitest';
import { bloquesATexto, textoABloques } from '../../../src/logica/lenguaje';
import { def, ok, TODO } from './ayuda';

// El código del lenguaje como texto (Vite lo trae al probar; el proyecto no instala @types/node).
const CRUDOS = import.meta.glob('../../../src/logica/lenguaje/*.ts', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const FUENTES = Object.keys(CRUDOS).map((r) => r.split('/').pop() as string);
const codigo = (f: string): string => CRUDOS[Object.keys(CRUDOS).find((r) => r.endsWith(`/${f}`)) as string] as string;

describe('el texto nunca se ejecuta', () => {
  it('el lenguaje tiene su analizador a mano: ningún archivo usa eval, new Function, import dinámico, require ni nada del navegador', () => {
    expect(FUENTES.length).toBeGreaterThanOrEqual(8);
    const prohibidos = [/\beval\s*\(/, /\bnew\s+Function\b/, /\bFunction\s*\(/, /\bimport\s*\(/, /\brequire\s*\(/, /\bsetTimeout\s*\(\s*['"`]/, /\bdocument\b/, /\bwindow\b/, /\bglobalThis\b/, /\blocalStorage\b/, /\bfetch\s*\(/, /\bXMLHttpRequest\b/, /\bWorker\b/, /\bchild_process\b/];
    for (const f of FUENTES) for (const p of prohibidos) expect(codigo(f), `${f} ${p}`).not.toMatch(p);
  });

  it('el lenguaje no importa nada fuera de los contratos y de sí mismo (sin dependencias nuevas)', () => {
    for (const f of FUENTES) for (const m of codigo(f).matchAll(/from '([^']+)'/g)) expect(m[1], f).toMatch(/^(\.\/|\.\.\/\.\.\/contratos\/)/);
  });

  it('un texto con código de navegador es solo texto: da errores y no se ejecuta', () => {
    (globalThis as { __ejecutado?: boolean }).__ejecutado = false;
    for (const t of ['cuando tecla 1: (globalThis.__ejecutado = true)', 'eval("globalThis.__ejecutado = true")', 'cuando tecla 1: Tornamesa a `${globalThis.__ejecutado = true}`', '${globalThis.__ejecutado = true}', '__proto__', 'cuando tecla 1: __proto__ a 1', 'cuando tecla 1: constructor a 1°', 'cuando modo __proto__: modo siguiente']) {
      const r = textoABloques(t, TODO, def);
      expect(r.ok, t).toBe(false);
    }
    expect((globalThis as { __ejecutado?: boolean }).__ejecutado).toBe(false);
  });

  it('nombres como «__proto__», «constructor» o «toString» son nombres normales: no tocan los objetos del lenguaje', () => {
    const g = { ...TODO, piezas: TODO.piezas.map((p) => (p.uid === 'a1' ? { ...p, nombre: '__proto__' } : p.uid === 'a2' ? { ...p, nombre: 'constructor' } : p.uid === 'p1' ? { ...p, nombre: 'toString' } : p)) };
    const l = ok('cuando tecla 1: __proto__ a 10°\ncuando tecla 2: constructor a 10°\ncuando tecla 3: toString a 0,1 m', g);
    expect(l.bloques.filter((b) => b.tipo === 'mover-actuador').map((b) => (b.parametros as { pieza: string }).pieza)).toEqual(['a1', 'a2', 'p1']);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(bloquesATexto(l, g, def)).toContain('__proto__ a 10°');
  });

  it('traducir no cambia el vehículo ni la lógica de entrada (D-11)', () => {
    const antes = JSON.stringify(TODO);
    const l = ok('modos: uno, dos\ncuando tecla 1: Tornamesa a 10°');
    const copia = JSON.stringify(l);
    bloquesATexto(l, TODO, def);
    expect(JSON.stringify(TODO)).toBe(antes);
    expect(JSON.stringify(l)).toBe(copia);
  });
});

describe('el lenguaje es general', () => {
  it('ninguna palabra del código del lenguaje nombra un objeto concreto (puerta, alerón, spoiler)', () => {
    for (const f of FUENTES) expect(codigo(f), f).not.toMatch(/puerta|aler[óo]n|spoiler/i);
  });

  it('cualquier nombre de pieza sirve: una pieza llamada «Puerta» o «Alerón» es un nombre como otro', () => {
    const g = { ...TODO, piezas: TODO.piezas.map((p) => (p.uid === 'a1' ? { ...p, nombre: 'Alerón' } : p.uid === 'a2' ? { ...p, nombre: 'Puerta' } : p)) };
    const l = ok('cuando tecla 1: Alerón a 30°\ncuando tecla 2 y Alerón llegó: Puerta a -45°', g);
    expect(l.bloques.filter((b) => b.tipo === 'mover-actuador').map((b) => (b.parametros as { pieza: string }).pieza)).toEqual(['a1', 'a2']);
  });
});

describe('velocidad', () => {
  const regla = (i: number): string =>
    [
      `# regla ${i}`,
      `cuando tecla ${(i % 9) + 1} o modo sport: Tornamesa a ${(i % 80) + 1}°`,
      `cuando velocidad > ${100 + i} km/h, hasta bajar de ${90 + i} km/h y no mientras tecla ${(i % 9) + 1}: Codo a -${(i % 80) + 1}° en 1 s`,
      `cuando (tecla ${(i % 9) + 1} y Tornamesa llegó), después de 1 s: Extensión a 0,3 m`,
      'cuando energía < 10 %, hasta subir de 20 %: Motor a si modo sport entonces 1 si no 0,4',
    ].join('\n');
  // 100 líneas de reglas (más comentarios)
  const texto100 = ['modos: normal, sport', ...Array.from({ length: 25 }, (_, i) => regla(i))].join('\n');

  it('el texto de prueba tiene 100 líneas de reglas y comentarios y se traduce bien', () => {
    expect(texto100.split('\n')).toHaveLength(126);
    expect(textoABloques(texto100, TODO, def).ok).toBe(true);
  });

  it('traducir 100 líneas toma menos de 50 ms en Node (la mediana de 20 corridas, y la primera, en frío, también)', () => {
    const t0 = performance.now();
    const primera = textoABloques(texto100, TODO, def);
    const frio = performance.now() - t0;
    expect(primera.ok).toBe(true);
    const tiempos: number[] = [];
    for (let k = 0; k < 20; k++) {
      const a = performance.now();
      textoABloques(texto100, TODO, def);
      tiempos.push(performance.now() - a);
    }
    tiempos.sort((x, y) => x - y);
    const mediana = tiempos[10] as number;
    console.log(`[medido] texto → bloques, 100 líneas de reglas: primera (en frío) ${frio.toFixed(2)} ms · mediana ${mediana.toFixed(2)} ms · peor ${(tiempos[19] as number).toFixed(2)} ms`);
    expect(frio).toBeLessThan(50);
    expect(mediana).toBeLessThan(50);
  });

  it('bloques → texto de la misma lógica (100 reglas) también toma menos de 50 ms', () => {
    const r = textoABloques(texto100, TODO, def);
    if (!r.ok) throw new Error('no traduce');
    const tiempos: number[] = [];
    for (let k = 0; k < 20; k++) {
      const a = performance.now();
      bloquesATexto(r.logica, TODO, def);
      tiempos.push(performance.now() - a);
    }
    tiempos.sort((x, y) => x - y);
    console.log(`[medido] bloques → texto, ${r.logica.bloques.length} bloques en 100 reglas: mediana ${(tiempos[10] as number).toFixed(2)} ms · peor ${(tiempos[19] as number).toFixed(2)} ms`);
    expect(tiempos[10]).toBeLessThan(50);
  });

  it('un texto enorme con muchos errores tampoco se cuelga', () => {
    const malo = Array.from({ length: 2000 }, () => 'cuando tecla 1 y (: Alta a').join('\n');
    const a = performance.now();
    const r = textoABloques(malo, TODO, def);
    expect(r.ok).toBe(false);
    expect(performance.now() - a).toBeLessThan(1000);
  });

  it('un texto con demasiadas reglas da un error claro en vez de una lógica que el archivo no acepta', () => {
    const grande = Array.from({ length: 800 }, () => 'cuando tecla 1 y tecla 2: Tornamesa a 10°').join('\n');
    const r = textoABloques(grande, TODO, def);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errores[0]!.mensaje).toMatch(/demasiado grande/);
  });
});
