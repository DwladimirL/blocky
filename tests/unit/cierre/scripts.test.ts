// Cierre T1: los scripts de los e2e están en package.json (no corren en el CI).
import { describe, expect, it } from 'vitest';
import paquete from '../../../package.json';

describe('package.json', () => {
  it('trae los scripts carro y taller', () => {
    const s = paquete.scripts as Record<string, string>;
    expect(s.carro).toBe('node tests/e2e/carro.cjs');
    expect(s.taller).toBe('node tests/e2e/taller.cjs');
  });
});
