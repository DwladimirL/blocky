// BL-VR-19 · punto 3 (`Dano.md` DA1, DA2): lo que la escena del taller dibuja con el daño, en lo que se puede ver sin navegador. Qué piezas llevan el contorno
// discontinuo `--diag-pasado` (las que cuelgan de una unión rota) y de dónde salen los números de las insignias (las filas de la hoja abierta). El dibujo en
// sí (contorno y sprites) lo mira `tests/unit/vr19/taller-dano.cjs` en Chromium.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { cargarCatalogo, CATALOGO_F13 } from '../../../src/catalogo';
import { CARRO_EJEMPLO } from '../../../src/contratos/ejemplos';
import { piezasSueltasPorRotas } from '../../../src/diagnostico/rotas';
import { filasDeHojaDano } from '../../../src/render/escena';

const def = cargarCatalogo(CATALOGO_F13).obtener;
const escena = readFileSync(new URL('../../../src/render/escena.ts', import.meta.url), 'utf8');

/** Una hoja falsa con `querySelector`/`querySelectorAll`, como la arma `mostrarResumenDano`. */
function raizCon(hidden: boolean, filas: { pieza: string; n: string }[]): ParentNode {
  const lis = filas.map((f) => ({ dataset: { pieza: f.pieza }, querySelector: () => ({ textContent: f.n }) }));
  const hoja = { hidden, isConnected: true, querySelectorAll: () => lis };
  return { querySelector: (sel: string) => (sel === '.bl-hoja-dano' ? hoja : null) } as unknown as ParentNode;
}

describe('contorno de lo suelto', () => {
  it('lo llevan las piezas que cuelgan de una unión rota; nada sin daño', () => {
    const g = structuredClone(CARRO_EJEMPLO);
    expect(piezasSueltasPorRotas(g, def).size).toBe(0);
    g.uniones.find((u) => u.uid === 'u8')!.rota = true;
    expect([...piezasSueltasPorRotas(g, def)]).toEqual(['r1']);
  });
  it('la escena lo dibuja discontinuo con el color --diag-pasado y lleva la cuenta', () => {
    expect(escena).toMatch(/new LineDashedMaterial\(\{ color: this\.colores\.diagPasado!/);
    expect(escena).toContain("borde.name = 'bl-contorno-suelta'");
    expect(escena).toContain('this.sueltasDibujadas++');
  });
});

describe('insignias numeradas', () => {
  it('salen de las filas de la hoja abierta, con su número', () => {
    expect(filasDeHojaDano(raizCon(false, [{ pieza: 'r1', n: '1' }, { pieza: 'b1', n: '2' }]))).toEqual([
      { pieza: 'r1', n: 1 },
      { pieza: 'b1', n: 2 },
    ]);
  });
  it('con la hoja cerrada, sin hoja o sin documento, ninguna', () => {
    expect(filasDeHojaDano(raizCon(true, [{ pieza: 'r1', n: '1' }]))).toEqual([]);
    expect(filasDeHojaDano({ querySelector: () => null } as unknown as ParentNode)).toEqual([]);
    expect(filasDeHojaDano(null)).toEqual([]);
  });
  it('las dibuja con --hud-bg y --hud-ink y las pone o quita al abrir o cerrar la hoja', () => {
    expect(escena).toContain("token('--hud-bg'");
    expect(escena).toContain("token('--hud-ink'");
    expect(escena).toMatch(/classList\?\.contains\('bl-hoja-dano'\)\)\) this\.ponerInsigniasDano\(\)/);
  });
});
