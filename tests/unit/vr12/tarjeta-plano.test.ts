// BL-VR-12: la foto de cada tarjeta de «Mis planos» a 192 × 120 con el nombre del plano como `alt`; «sin imagen» del mismo tamaño.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { ResumenPlano } from '../../../src/contratos/planos';
import { FOTO_PLANO_ALTO_PX, FOTO_PLANO_ANCHO_PX, htmlTarjetaPlano } from '../../../src/ui/interfaz';

const css = readFileSync(new URL('../../../src/ui/estilos.css', import.meta.url), 'utf8');
// BL-VR-13: las medidas salen de tokens.css (--plano-foto-ancho/alto, --planos-caja-ancho); aquí se comprueba el token y su valor.
const tokens = readFileSync(new URL('../../../src/estilo/tokens.css', import.meta.url), 'utf8');

function plano(cambios: Partial<ResumenPlano> = {}): ResumenPlano {
  return { id: 'p1', nombre: 'Carro "rojo" <1>', actualizado: 0, piezas: 7, miniatura: 'data:image/png;base64,AAAA', ...cambios } as ResumenPlano;
}

function regla(selector: string): string {
  const i = css.indexOf(`${selector} {`);
  expect(i, `falta la regla ${selector}`).toBeGreaterThanOrEqual(0);
  return css.slice(i, css.indexOf('}', i));
}

describe('BL-VR-12 · tarjeta de «Mis planos»', () => {
  it('la foto mide 192 × 120 (16:10) y lleva el nombre como alt, escapado', () => {
    expect([FOTO_PLANO_ANCHO_PX, FOTO_PLANO_ALTO_PX]).toEqual([192, 120]);
    const html = htmlTarjetaPlano(plano());
    expect(html).toMatch(/<img class="bl-plano__foto" src="data:image\/png;base64,AAAA" alt="Carro &quot;rojo&quot; &lt;1&gt;" width="192" height="120" \/>/);
    expect(html).not.toContain('alt=""');
  });

  it('sin foto, «sin imagen» ocupa el mismo hueco y dice de qué plano es', () => {
    const html = htmlTarjetaPlano(plano({ miniatura: null }));
    expect(html).not.toContain('<img');
    expect(html).toMatch(/<span class="bl-plano__foto bl-plano__sin" role="img" aria-label="Carro &quot;rojo&quot; &lt;1&gt;: sin imagen">sin imagen<\/span>/);
  });

  it('los botones siguen con su nombre y la tarjeta con su marca de prueba', () => {
    const html = htmlTarjetaPlano(plano());
    expect(html).toContain('data-prueba="plano"');
    expect(html).toContain('data-prueba="cargar-plano" aria-label="Cargar Carro &quot;rojo&quot; &lt;1&gt;"');
    expect(html).toContain('aria-label="Exportar Carro');
    expect(html).toContain('aria-label="Borrar Carro');
  });

  it('CSS: 192 × 120 en M y A; al ancho de la tarjeta, 16:10, en CH y CV', () => {
    const foto = regla('.bl-plano__foto');
    expect(foto).toContain('width: var(--plano-foto-ancho)');
    expect(foto).toContain('height: var(--plano-foto-alto)');
    expect(tokens).toContain('--plano-foto-ancho: 192px;');
    expect(tokens).toContain('--plano-foto-alto: 120px;');
    expect(foto).toContain('aspect-ratio: 16 / 10');
    expect(regla('.bl-plano')).toContain('grid-template-columns: var(--plano-foto-ancho)');
    const chica = regla('body[data-clase="CH"] .bl-plano__foto, body[data-clase="CV"] .bl-plano__foto');
    expect(chica).toContain('width: 100%');
    expect(chica).toContain('height: auto');
    expect(css).not.toMatch(/width: 96px; height: 60px/);
  });
});

describe('BL-VR-12 · caja de Planos', () => {
  it('en M y A la caja se ensancha y la lista va en columnas; en CH y CV, una sola', () => {
    expect(readFileSync(new URL('../../../src/ui/interfaz.ts', import.meta.url), 'utf8')).toContain('class="bl-modal__caja bl-modal__caja--planos"');
    expect(regla('.bl-modal__caja--planos')).toContain('width: min(var(--planos-caja-ancho), 100%)');
    expect(tokens).toContain('--planos-caja-ancho: 880px;');
    expect(regla('.bl-modal__caja--planos .bl-planos__lista')).toContain('grid-template-columns: repeat(auto-fill, minmax(400px, 1fr))');
    expect(regla('body[data-clase="CH"] .bl-modal__caja--planos .bl-planos__lista, body[data-clase="CV"] .bl-modal__caja--planos .bl-planos__lista')).toContain('grid-template-columns: minmax(0, 1fr)');
  });
});
