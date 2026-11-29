// BL-T2-VUELO · hallazgo 5: «Blocky» se lee en modo oscuro sobre el cielo claro (y sobre el cielo negro del espacio):
// la marca lleva su propia placa del HUD. Contraste de la tinta sobre la placa, con el cielo más claro y el más oscuro detrás, ≥ 4,5:1.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { FRANJAS_ESTANDAR } from '../../../src/mundo/escenarios';

type RGB = [number, number, number];
const hex = (h: string): RGB => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as RGB;
const luz = ([r, g, b]: RGB) => {
  const c = [r, g, b].map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
};
const contraste = (a: RGB, b: RGB) => {
  const [x, y] = [luz(a), luz(b)].sort((p, q) => q - p);
  return (x! + 0.05) / (y! + 0.05);
};
const tokens = readFileSync(new URL('../../../src/estilo/tokens.css', import.meta.url), 'utf8');
const estilos = readFileSync(new URL('../../../src/ui/estilos.css', import.meta.url), 'utf8');
const token = (n: string) => new RegExp(`${n}:\\s*([^;]+);`).exec(tokens)![1]!.trim();

describe('la marca «Blocky» se lee en los dos temas sobre cualquier cielo (hallazgo 5)', () => {
  const regla = /\.bl-marca\s*\{([^}]*)\}/.exec(estilos)![1]!;

  it('usa la tinta y la placa del HUD (tokens), no la tinta del tema', () => {
    expect(regla).toContain('color: var(--hud-ink)');
    expect(regla).toContain('background: var(--hud-bg)');
  });

  it('contraste ≥ 4,5:1 con el cielo más claro, el más oscuro y el horizonte detrás de la placa', () => {
    const m = /rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)/.exec(token('--hud-bg'))!;
    const placa: RGB = [Number(m[1]), Number(m[2]), Number(m[3])];
    const alfa = Number(m[4]);
    const tinta = hex(token('--hud-ink'));
    const cielos = [...FRANJAS_ESTANDAR.map((f) => f.colorCielo), '#ffffff', token('--sky-0-horizon'), token('--sky-space')];
    for (const cielo of cielos) {
      const fondo = hex(cielo);
      const efectivo = placa.map((c, i) => c * alfa + fondo[i]! * (1 - alfa)) as RGB;
      const razon = contraste(tinta, efectivo);
      expect(razon, `cielo ${cielo}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('antes: la tinta clara del tema oscuro sobre el cielo claro no llegaba ni a 2:1 (el hallazgo)', () => {
    const tintaOscuro = hex('#ecf0f2');
    expect(contraste(tintaOscuro, hex(FRANJAS_ESTANDAR[0]!.colorCielo))).toBeLessThan(2);
  });
});
