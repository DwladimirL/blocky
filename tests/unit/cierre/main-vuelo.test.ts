// Cierre F2 (D-27): `main.ts` pone el perfil `cohete` con un propulsor y conecta el HUD de vuelo; los scripts de los e2e del cohete están en package.json.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { tipoVehiculoDe } from '../../../src/manejo/ordenes';
import paquete from '../../../package.json';
import { carroDeFilas } from '../carro/ayudas';
import { cohete, def } from '../cohete/ayudas';

const main = readFileSync(new URL('../../../src/main.ts', import.meta.url), 'utf8');

describe('perfil de entrada y HUD de vuelo', () => {
  it('un vehículo con propulsor es «cohete» y uno sin él es «tierra»', () => {
    expect(tipoVehiculoDe(cohete(), def)).toBe('cohete');
    expect(tipoVehiculoDe(carroDeFilas(5), def)).toBe('tierra');
  });

  it('main.ts usa ese perfil al probar y vuelve a «tierra» (por defecto) al taller', () => {
    expect(main).toContain("perfil('manejo', tipoVehiculoDe(g, def))");
    expect(main).toContain("perfil('taller')");
    expect(main).toMatch(/\(modo: PerfilEntrada\['modo'\], vehiculo: PerfilEntrada\['vehiculo'\] = 'tierra'\)/);
  });

  it('main.ts conecta el HUD de vuelo: lo crea al probar, lo suelta al salir y lo dibuja cada 100 ms', () => {
    expect(main).toContain('vuelo = crearSeguidorVuelo(g, def);');
    expect(main).toContain('vuelo = null;');
    expect(main).toContain('ui.mostrarHUDVuelo(vuelo ? vuelo.leer(prueba.telemetria, prueba.balance, ahora, aceleradorHud) : null);');
  });

  it('package.json trae los scripts cohete y vuelo, y los de antes', () => {
    const s = paquete.scripts as Record<string, string>;
    expect(s.cohete).toBe('node tests/e2e/cohete.cjs');
    expect(s.vuelo).toBe('node tests/e2e/vuelo.cjs');
    expect(s.carro).toBe('node tests/e2e/carro.cjs');
    expect(s.taller).toBe('node tests/e2e/taller.cjs');
  });
});
