// F17 (D-152): «listo» contra la geometría, con carreras de 80 a 120 mm.
import { describe, it } from 'vitest';
import { barrer } from './barrido';

describe('barrido de medidas', () => {
  it('carreras de 80 a 120 mm: listo si y solo si da la vuelta', { timeout: 120_000 }, () => barrer((mm) => mm > 75));
});
