// F17 (BL-T17-KIT): la gemela del espejo y la copia volteada llevan la medida elegida.
import { describe, expect, it } from 'vitest';
import { duplicarVolteado, fantasmaGemelo } from '../../../src/editor/simetria';
import { con, def, pz } from './ayudas';

describe('las medidas en el espejo', () => {
  const viga = pz('v1', 'viga-chica', [0.4, 1, 0], [0, 0, 0], { medidas: { largo: 400 } });
  it('el fantasma del otro lado y la copia volteada miden lo mismo', () => {
    expect(fantasmaGemelo(con(viga), def, viga)!.medidas).toEqual({ largo: 400 });
    const r = duplicarVolteado(con(viga), def, ['v1']);
    const copia = (r as unknown as { grafo: { piezas: (typeof viga)[] } }).grafo.piezas.find((p) => p.uid !== 'v1')!;
    expect(copia).toMatchObject({ tipo: 'viga-chica', medidas: { largo: 400 }, posicion: [-0.4, 1, 0] });
    expect(copia.medidas).not.toBe(viga.medidas);
  });
});
