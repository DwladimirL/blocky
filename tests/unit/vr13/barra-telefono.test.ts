// BL-VR-13: la barra de arriba en el teléfono vertical (clase CV, 390 × 844). Aquí, lo que se puede ver sin navegador:
//   «?» y «Aa» van en «Más» de arriba (no suman a la barra en ninguna clase); en CV la barra junta los huecos, el FPS no se encoge
//   y, con texto a 125–150 %, la barra no se agranda; la cuenta de primer nivel del taller en clase grande no cambia.
// La medida real (nada sale de los 390 px ni se pisa, con texto 100/125/150) la hace barra-telefono.cjs en Chromium.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ENTRADAS_MAS_ARRIBA } from '../../../src/ui/barra-contextual';

const leer = (r: string) => readFileSync(new URL(`../../../${r}`, import.meta.url), 'utf8');
const distribucion = leer('src/ui/distribucion.css').replace(/\/\*[\s\S]*?\*\//g, '');
const interfaz = leer('src/ui/interfaz.ts');

/** Los controles que la plantilla pone en la barra de arriba (`<header class="bl-barra">`). */
function controlesDeLaBarra(): string[] {
  const html = interfaz.slice(interfaz.indexOf('<header class="bl-barra">'), interfaz.indexOf('</header>'));
  return [...html.matchAll(/<button[^>]*data-prueba="([^"]+)"/g)].map((m) => m[1]!);
}

describe('barra de arriba en el teléfono vertical (BL-VR-13)', () => {
  it('«?» y «Aa» viven en «Más» de arriba, no en la barra', () => {
    const selectores = ENTRADAS_MAS_ARRIBA.map((e) => e.selector);
    expect(selectores).toContain('[data-prueba="ayuda"]');
    expect(selectores).toContain('[data-prueba="vista"]');
    expect(controlesDeLaBarra()).not.toContain('ayuda');
    expect(controlesDeLaBarra()).not.toContain('vista');
  });

  it('la plantilla de la barra no suma controles (subir, ↶, ↷, Lógica, Planos, Probar)', () => {
    expect(controlesDeLaBarra()).toEqual(['subir-nivel', 'deshacer', 'rehacer', 'logica', 'planos', 'probar']);
  });

  it('en CV: huecos de --space-1, FPS sin encogerse y la barra a 100 % aunque el texto crezca', () => {
    expect(distribucion).toMatch(/body\[data-clase="CV"\] \.bl-barra \{ gap: var\(--space-1\);/);
    expect(distribucion).toContain('body[data-clase="CV"] .bl-barra > .bl-fps { flex: none; }');
    expect(distribucion).toMatch(/:root\[data-texto\] body\[data-clase="CV"\]\[data-compacto="si"\] #bl-app > \.bl-barra[^{]*\{ zoom: 1; \}/);
  });

  it('presupuesto de ancho en 390 px: FPS, 5 botones de 44 px y «Probar» caben con sus huecos', () => {
    // Medido en Chromium a 390 × 844 y texto 100 % (barra-telefono.cjs): FPS 49 px, ↶ ↷ Lógica Planos «Más» 44 px, «Probar ▶» 76 px,
    // 7 huecos de 4 px (el separador puede quedar en 0) y 4 px de borde a cada lado. A 110 % (lo que pedía vista.css con texto grande) «Probar» salía 24 px: por eso la barra queda a 100 % en CV.
    const controles = [49, 44, 44, 44, 44, 44, 76];
    const huecos = 7 * 4;
    const bordes = 2 * 4;
    const total = controles.reduce((a, b) => a + b, 0) + huecos + bordes;
    expect(total).toBe(381);
    expect(total).toBeLessThanOrEqual(390);
    expect(controles.slice(1, 6).every((w) => w >= 44)).toBe(true); // toque mínimo (--touch-min)
  });
});
