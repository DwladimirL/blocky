// BL-VR-13: las medidas de la foto de plano, de la caja de Planos y el velo de los diálogos salen de src/estilo/tokens.css;
// estilos.css y dibujo-tecnico.css las usan por su token y no quedan escritas a mano.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const leer = (r: string) => readFileSync(new URL(`../../../${r}`, import.meta.url), 'utf8');
const sinComentarios = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '');
const tokens = sinComentarios(leer('src/estilo/tokens.css'));
const estilos = sinComentarios(leer('src/ui/estilos.css'));
const dibujo = sinComentarios(leer('src/ui/dibujo-tecnico.css'));

/** Las declaraciones de una regla (la primera cuyo selector es exactamente `sel`). */
function regla(css: string, sel: string): string {
  const i = css.indexOf(`${sel} {`);
  expect(i, `falta la regla ${sel}`).toBeGreaterThanOrEqual(0);
  return css.slice(css.indexOf('{', i) + 1, css.indexOf('}', i));
}

describe('tokens de la ola B (BL-VR-13)', () => {
  it('tokens.css define las cuatro medidas con su valor', () => {
    expect(tokens).toMatch(/--plano-foto-ancho:\s*192px;/);
    expect(tokens).toMatch(/--plano-foto-alto:\s*120px;/);
    expect(tokens).toMatch(/--planos-caja-ancho:\s*880px;/);
    expect(tokens).toMatch(/--velo-dialogo:\s*rgba\(0, 0, 0, 0\.35\);/);
  });

  it('la foto de plano y la caja de Planos usan sus tokens', () => {
    expect(regla(estilos, '.bl-plano')).toContain('grid-template-columns: var(--plano-foto-ancho) minmax(0, 1fr)');
    const foto = regla(estilos, '.bl-plano__foto');
    expect(foto).toContain('width: var(--plano-foto-ancho)');
    expect(foto).toContain('height: var(--plano-foto-alto)');
    expect(regla(estilos, '.bl-modal__caja--planos')).toContain('width: min(var(--planos-caja-ancho), 100%)');
  });

  it('el velo de Planos y el del plano con cotas usan --velo-dialogo', () => {
    expect(regla(estilos, '.bl-modal')).toContain('background: var(--velo-dialogo)');
    expect(regla(dibujo, '.bl-dt')).toContain('background: var(--velo-dialogo)');
  });

  it('ninguna de esas medidas queda escrita a mano fuera de tokens.css', () => {
    for (const [nombre, css] of [['estilos.css', estilos], ['dibujo-tecnico.css', dibujo]] as const) {
      expect(css, `${nombre}: velo a mano`).not.toMatch(/rgba\(\s*0,\s*0,\s*0,\s*0?\.35\s*\)/);
      expect(css, `${nombre}: caja de Planos a mano`).not.toContain('880px');
      expect(css, `${nombre}: foto de plano a mano`).not.toContain('192px');
    }
    // 120px se usa en estilos.css para otra cosa (la banda de avisos); en las reglas de la foto no.
    expect(regla(estilos, '.bl-plano__foto')).not.toContain('120px');
  });
});
