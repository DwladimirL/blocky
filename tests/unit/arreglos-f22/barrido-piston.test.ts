// BL-T22-AJUSTES, A1: la cuarta parte del barrido de 480 casos que empieza por la pareja «P» (`barrido.ts`). En cuatro archivos, para que corran a la vez.
import { expect, it } from 'vitest';
import { barrer } from './barrido';

it('armar el motor empezando por la pareja P: ni mal y callado, ni negado, en ningún caso', () => {
  const casos = barrer('P');
  expect(casos).toHaveLength(120);
  expect(casos.filter((c) => c.resultado !== 'bien').map((c) => `${c.orden}, ${c.postura}, al revés ${c.alReves}: ${c.resultado}, ${c.detalle}`)).toEqual([]);
}, 120_000);
