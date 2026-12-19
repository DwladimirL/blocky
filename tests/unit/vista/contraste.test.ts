// BL-MJ-11: contraste medido de los pares de texto de `src/estilo/tokens.css` en los dos temas, normal (≥ 4,5:1) y alto contraste (≥ 7:1).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('../../../src/estilo/tokens.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/** Los tokens `--x: valor` del primer bloque cuyo selector es exactamente `selector`. */
function bloque(selector: string): Record<string, string> {
  const re = /([^{}]+)\{([^{}]*)\}/g;
  for (let m = re.exec(css); m; m = re.exec(css)) {
    if (m[1]!.trim() !== selector) continue;
    const t: Record<string, string> = {};
    for (const d of m[2]!.matchAll(/--([\w-]+)\s*:\s*([^;]+);/g)) t[d[1]!] = d[2]!.trim();
    return t;
  }
  throw new Error(`falta el bloque ${selector}`);
}

type Rgba = [number, number, number, number];
function color(v: string): Rgba {
  const h = /^#([0-9a-f]{6})$/i.exec(v);
  if (h) return [0, 2, 4].map((i) => parseInt(h[1]!.slice(i, i + 2), 16)).concat(1) as Rgba;
  const r = /^rgba?\(([^)]+)\)$/.exec(v);
  if (r) {
    const n = r[1]!.split(',').map((x) => Number(x.trim()));
    return [n[0]!, n[1]!, n[2]!, n[3] ?? 1];
  }
  throw new Error(`color ${v}`);
}
/** Un color con alfa sobre un fondo opaco. */
const sobre = (a: Rgba, f: Rgba): Rgba => [0, 1, 2].map((i) => a[i]! * a[3] + f[i]! * (1 - a[3])).concat(1) as Rgba;
function luminancia(c: Rgba): number {
  const f = (x: number) => ((x /= 255) <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
  return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
}
export function razon(a: Rgba, b: Rgba): number {
  const [x, y] = [luminancia(a), luminancia(b)].sort((p, q) => p - q);
  return (y! + 0.05) / (x! + 0.05);
}

const claro = bloque(':root, [data-theme="light"], :root[data-tema="claro"]');
const oscuro = { ...claro, ...bloque('[data-theme="dark"], :root[data-tema="oscuro"]') };
const altoClaro = { ...claro, ...bloque(':root[data-contraste="alto"]') };
const altoOscuro = { ...oscuro, ...bloque(':root[data-contraste="alto"][data-tema="oscuro"]') };

const FONDOS = ['bg', 'surface', 'surface-raised', 'surface-sunken'];
const TEXTOS = ['ink', 'ink-muted', 'better', 'worse', 'warn', 'energy', 'code-palabra', 'code-numero', 'code-nombre'];
const SOBRE_TINTE: [string, string][] = [['better', 'better-tint'], ['worse', 'worse-tint'], ['warn', 'warn-tint'], ['energy', 'energy-tint'], ['on-accent', 'accent']];
const BLANCO: Rgba = [255, 255, 255, 1];

function pares(t: Record<string, string>): { par: string; razon: number }[] {
  const r: { par: string; razon: number }[] = [];
  for (const tx of TEXTOS) for (const f of FONDOS) r.push({ par: `${tx}/${f}`, razon: razon(color(t[tx]!), color(t[f]!)) });
  for (const [tx, f] of SOBRE_TINTE) r.push({ par: `${tx}/${f}`, razon: razon(color(t[tx]!), color(t[f]!)) });
  // El HUD es una placa translúcida sobre el cielo: se mide sobre el fondo más claro posible (blanco).
  const hud = sobre(color(t['hud-bg']!), BLANCO);
  r.push({ par: 'hud-ink/hud-bg', razon: razon(color(t['hud-ink']!), hud) }, { par: 'hud-muted/hud-bg', razon: razon(color(t['hud-muted']!), hud) });
  return r;
}

const casos: [string, Record<string, string>, number][] = [
  ['claro', claro, 4.5],
  ['oscuro', oscuro, 4.5],
  ['claro · alto contraste', altoClaro, 7],
  ['oscuro · alto contraste', altoOscuro, 7],
];

describe('contraste de los tokens de texto (BL-MJ-11)', () => {
  for (const [nombre, t, minimo] of casos) {
    it(`${nombre}: todos los pares ≥ ${minimo}:1`, () => {
      const p = pares(t);
      const malos = p.filter((x) => x.razon < minimo).map((x) => `${x.par} ${x.razon.toFixed(2)}`);
      expect(malos).toEqual([]);
      const peor = p.reduce((a, b) => (b.razon < a.razon ? b : a));
      console.log(`[contraste] ${nombre}: ${p.length} pares, el peor ${peor.par} ${peor.razon.toFixed(2)}:1`);
    });
  }

  it('el oscuro del sistema repite el oscuro explícito (normal y alto contraste)', () => {
    const m = /@media \(prefers-color-scheme: dark\) \{\s*:root:not\(\[data-theme="light"\]\):not\(\[data-tema="claro"\]\) \{([^{}]*)\}/.exec(css);
    const m2 = /@media \(prefers-color-scheme: dark\) \{\s*:root\[data-contraste="alto"\]:not\(\[data-tema="claro"\]\):not\(\[data-theme="light"\]\) \{([^{}]*)\}/.exec(css);
    const leer = (s: string) => Object.fromEntries([...s.matchAll(/--([\w-]+)\s*:\s*([^;]+);/g)].map((d) => [d[1], d[2]!.trim()]));
    expect(m && m2).toBeTruthy();
    expect(leer(m![1]!)).toEqual(bloque('[data-theme="dark"], :root[data-tema="oscuro"]'));
    expect(leer(m2![1]!)).toEqual(bloque(':root[data-contraste="alto"][data-tema="oscuro"]'));
  });

  it('el alto contraste claro y oscuro definen los mismos tokens (ninguno queda con el valor del otro tema)', () => {
    expect(Object.keys(bloque(':root[data-contraste="alto"]')).sort()).toEqual(Object.keys(bloque(':root[data-contraste="alto"][data-tema="oscuro"]')).sort());
  });

  it('el tamaño del texto es una variable raíz con 100 · 125 · 150 %', () => {
    expect(css).toMatch(/:root \{ --escala-texto: 1; \}/);
    expect(css).toMatch(/:root\[data-texto="125"\] \{ --escala-texto: 1\.25; \}/);
    expect(css).toMatch(/:root\[data-texto="150"\] \{ --escala-texto: 1\.5; \}/);
  });

  it('menos movimiento apaga transiciones y animaciones (por atributo y por el sistema, salvo «normal»)', () => {
    expect(css).toMatch(/:root\[data-movimiento="reducido"\] \*[^{]*\{[^}]*transition-duration: 0\.01ms !important[^}]*animation-duration: 0\.01ms|:root\[data-movimiento="reducido"\] \*[^{]*\{[^}]*animation-duration: 0\.01ms !important[^}]*transition-duration: 0\.01ms/);
    expect(css).toMatch(/prefers-reduced-motion: reduce\) \{\s*:root:not\(\[data-movimiento="normal"\]\) \*/);
  });
});
