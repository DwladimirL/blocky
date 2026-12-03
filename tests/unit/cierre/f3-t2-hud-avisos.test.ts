// Cierre F3 tanda 2 (BL-T3-TREN y BL-T3-PANEL): los avisos de la física («Motor ahogado», «Rueda patina», «Sin combustible», «Motor sin camino a las ruedas»)
// salen en el HUD de manejo de todo vehículo, también un carro eléctrico, y `__blocky.estado()` expone el balance de combustible.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CARRO_EJEMPLO, TELEMETRIA_EJEMPLO } from '../../../src/contratos/ejemplos';
import { calcularHojaCarro } from '../../../src/stats/carro';
import { avisosDeTren, crearSeguidorAvisos, crearSeguidorVuelo, datosVuelo, htmlHudVuelo, textoAvisoTren } from '../../../src/ui/hud-vuelo';
import { def } from '../tren/ayudas';

const main = readFileSync(new URL('../../../src/main.ts', import.meta.url), 'utf8');
const BALANCE = { cargaTotalWh: 0, capacidadTotalWh: 0 };

describe('avisos del tren motriz en la telemetría', () => {
  it('sin `sinCombustible` ni `sinCamino`, o con listas vacías o mal formadas, no hay avisos', () => {
    expect(avisosDeTren(TELEMETRIA_EJEMPLO)).toEqual([]);
    expect(avisosDeTren(undefined)).toEqual([]);
    expect(avisosDeTren({ sinCombustible: [], sinCamino: [] })).toEqual([]);
    expect(avisosDeTren({ sinCombustible: 'x', sinCamino: [1, null] })).toEqual([]);
  });

  it('dicen cuántos motores y qué los causa y los arregla', () => {
    const a = avisosDeTren({ sinCombustible: ['m1', 'm2', 'm1'], sinCamino: ['m3'] });
    expect(a.map((x) => x.tipo)).toEqual(['sin-combustible', 'sin-camino']);
    expect(textoAvisoTren(a[0]!)).toBe('Sin combustible: 2 motores detenidos');
    expect(textoAvisoTren(a[1]!)).toBe('Motor sin camino a las ruedas: 1 motor sin mover el vehículo');
    for (const x of a) expect(x.queLoMueve.length).toBeGreaterThan(40);
    expect(textoAvisoTren(avisosDeTren({ sinCombustible: ['m1'] })[0]!)).toBe('Sin combustible: 1 motor detenido');
  });
});

describe('el seguidor del HUD para un carro eléctrico', () => {
  it('`crearSeguidorVuelo` sigue dando null para el carro, y el seguidor de avisos lo reemplaza sin HUD de vuelo', () => {
    expect(crearSeguidorVuelo(CARRO_EJEMPLO, def)).toBeNull();
    const s = crearSeguidorAvisos(CARRO_EJEMPLO, def);
    expect(s.conVuelo).toBe(false);
    const quieto = s.leer(TELEMETRIA_EJEMPLO, BALANCE, 0);
    expect(htmlHudVuelo(quieto)).toBe('');
  });

  it('con `limites`, `sinCombustible` y `sinCamino` en la telemetría el carro muestra los tres avisos y nada del HUD de vuelo', () => {
    const s = crearSeguidorAvisos(CARRO_EJEMPLO, def);
    const t = {
      ...TELEMETRIA_EJEMPLO,
      limites: [{ uid: 'e1', tipo: 'motor-ahogado' as const, pedidoNm: 520, capacidadNm: 300 }],
      sinCombustible: ['m1'],
      sinCamino: ['m2'],
    };
    const d = s.leer(t, BALANCE, 0);
    expect(d.capacidad).toHaveLength(1);
    expect(d.tren).toHaveLength(2);
    const html = htmlHudVuelo(d);
    expect(html).toContain('Motor ahogado');
    expect(html).toContain('Sin combustible');
    expect(html).toContain('Motor sin camino a las ruedas');
    expect(html).toContain('data-prueba="aviso-tren"');
    expect(html).not.toContain('bl-vuelo__cifras');
  });

  it('un HUD de vuelo completo también lleva los avisos del tren', () => {
    const telemetria = { ...TELEMETRIA_EJEMPLO, sinCombustible: ['m1'] };
    const d = datosVuelo({ telemetria, velocidadVerticalMs: 0, balance: BALANCE, hoja: calcularHojaCarro(CARRO_EJEMPLO, def) });
    expect(htmlHudVuelo(d)).toContain('Sin combustible');
  });
});

describe('main.ts', () => {
  it('crea el seguidor de vuelo y, si no hay, el de avisos, sin quitar la línea de la prueba de F2', () => {
    expect(main).toContain('vuelo = crearSeguidorVuelo(g, def);');
    expect(main).toContain('vuelo ??= crearSeguidorAvisos(g, def);');
    expect(main).toContain('ui.mostrarHUDVuelo(vuelo ? vuelo.leer(prueba.telemetria, prueba.balance, ahora, aceleradorHud) : null);');
  });

  it('`__blocky.estado()` expone `balanceCombustible`', () => {
    expect(main).toContain('balanceCombustible: prueba?.balanceCombustible ?? null,');
  });
});
