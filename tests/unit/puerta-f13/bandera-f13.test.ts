// BL-T13-BANDERA (criterio 9 de F13): F13 encendida para todos. Sin `f13` en la dirección, encendida; `?f13=0` (o `false`, `no`, `off`) la apaga, solo para
// comparar con F12 si algo falla. El contrato (`banderaEncendida`) no cambia.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { f13Encendida } from '../../../src/arranque/contexto';
import { banderaEncendida, BANDERA_F13 } from '../../../src/contratos/banderas';

describe('F13 encendida por defecto (f13Encendida)', () => {
  it.each([
    ['', true],
    ['?f13', true],
    ['?f13=1', true],
    ['?escenario=lago', true],
    ['?f13=0', false],
    ['?x=1&f13=off', false],
    ['?f13=false', false],
    ['?f13=no', false],
    ['?f13=OFF&escenario=mar', false],
    ['?f13=0&f13', true],
  ])('«%s» → %s', (search, encendida) => {
    expect(f13Encendida(search)).toBe(encendida);
  });

  it('el contrato no cambia: `banderaEncendida` sigue apagada si falta', () => {
    expect(banderaEncendida('', BANDERA_F13)).toBe(false);
  });

  it('el arranque la lee con `f13Encendida`, no con `banderaEncendida`', () => {
    const fuente = readFileSync('src/arranque/contexto.ts', 'utf8');
    expect(fuente).toContain('const f13 = f13Encendida(location.search);');
    expect(fuente).not.toMatch(/banderaEncendida\(location\.search, BANDERA_F13\)/);
  });
});
