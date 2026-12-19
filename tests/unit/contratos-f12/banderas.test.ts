// F12 · BL-T12-CONTRATOS: `banderaEncendida` pura para `?f12` (D-108).
import { describe, expect, it } from 'vitest';
import { BANDERA_F12, banderaEncendida } from '../../../src/contratos/banderas';

describe('bandera ?f12 (D-108)', () => {
  it('encendida con o sin valor, sola o junto a otras', () => {
    for (const s of ['?f12', 'f12', '?f12=1', '?f12=true', '?x=2&f12', '?f12&x=2', '?f12=', '?f12=sí']) expect([s, banderaEncendida(s, BANDERA_F12)]).toEqual([s, true]);
  });
  it('apagada si falta o con 0, false, no u off', () => {
    for (const s of ['', '?', '?f11', '?f120', '?xf12=1', '?f12=0', '?f12=false', '?f12=OFF', '?f12=no']) expect([s, banderaEncendida(s, BANDERA_F12)]).toEqual([s, false]);
  });
  it('repetida, manda la última; sin nombre, apagada', () => {
    expect(banderaEncendida('?f12=0&f12=1', 'f12')).toBe(true);
    expect(banderaEncendida('?f12=1&f12=0', 'f12')).toBe(false);
    expect(banderaEncendida('?f12', '')).toBe(false);
  });
  it('sirve para otras banderas', () => {
    expect(banderaEncendida('?f13', 'f13')).toBe(true);
  });
});
