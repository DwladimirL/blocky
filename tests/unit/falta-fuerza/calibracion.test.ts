// Calibración de «Falta fuerza» (D-36) contra la física: el par mínimo en rueda con el que el camión de referencia sube la cuesta de 14°
// de `?escenario=carga`, comparado con lo que pide la fórmula; y la invalidación de D-36: con el par en rueda subido a la cifra del aviso, sube.
// El par en rueda se varía con una caja de relación distinta (misma masa: 35 kg), así la masa y el radio no cambian.
import { beforeAll, describe, expect, it } from 'vitest';
import { crearCajaFija } from '../../../src/catalogo';
import type { EscenarioMundo } from '../../../src/contratos/mundo';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { calcularFaltaFuerza, datosCuesta, type DeficitRecurso } from '../../../src/diagnostico/falta-fuerza';
import { camionDeReferencia } from '../../../src/mundo/camion-referencia';
import { CARGA } from '../../../src/mundo/escenarios';
import { calcularHojaCarro } from '../../../src/stats/carro';
import { crearSeguidorVuelo } from '../../../src/ui/hud-vuelo';
import type { BuscarDef } from '../../../src/vehiculo/geometria';
import { Banco, catalogoCon, iniciarRapier } from '../tren/ayudas';

beforeAll(async () => {
  await iniciarRapier();
});

/** La cuesta de `?escenario=carga` sin los 10 m de llano para arrancar: el camión sale casi detenido al pie (como quien quedó atascado). */
const AL_PIE: EscenarioMundo = {
  ...CARGA,
  id: 'carga-al-pie',
  geometria: CARGA.geometria.map((e) => (e.id === 'suelo' ? e : { ...e, posicion: [e.posicion[0], e.posicion[1], e.posicion[2] - 8.4] as [number, number, number] })),
};
/** Altura del centro del camión que cuenta como «llegó a la meseta» (la meseta está a 7,26 m), como en `escenario-carga.test.ts`. */
const LLEGA_M = 6.5;

/** El camión de un motor con una caja de relación `relacion` (la de serie es 3:1). */
function camionConCaja(relacion: number): { grafo: GrafoVehiculo; def: BuscarDef } {
  const def = catalogoCon([crearCajaFija('caja-prueba', 'Caja de prueba', relacion)]);
  const base = camionDeReferencia({ motores: 1 });
  return { grafo: { ...base, piezas: base.piezas.map((p) => (p.uid === 'caja' ? { ...p, tipo: 'caja-prueba' } : p)) }, def };
}

const parRueda = (relacion: number) => {
  const c = camionConCaja(relacion);
  return calcularHojaCarro(c.grafo, c.def).parRueda.valor!;
};

/** La altura más alta del camión en 25 s a fondo. */
function alturaMaxima(relacion: number, escenario: EscenarioMundo): number {
  const c = camionConCaja(relacion);
  const b = new Banco(c.grafo, escenario, c.def);
  b.correr(60, {});
  let y = -Infinity;
  b.correr(60 * 25, { acelerar: 1 }, () => {
    y = Math.max(y, b.posicion.y);
  });
  b.liberar();
  return y;
}

/** Búsqueda binaria de la relación mínima con la que llega a la meseta; devuelve su par en rueda, en N·m. */
function parMinimoQueSube(escenario: EscenarioMundo): number {
  let baja = 3; // 531 N·m: no sube
  let alta = 5; // 885 N·m: sube
  expect(alturaMaxima(baja, escenario)).toBeLessThan(LLEGA_M);
  expect(alturaMaxima(alta, escenario)).toBeGreaterThan(LLEGA_M);
  for (let i = 0; i < 7; i++) {
    const m = (baja + alta) / 2;
    if (alturaMaxima(m, escenario) > LLEGA_M) alta = m;
    else baja = m;
  }
  return parRueda(alta);
}

const UNO = camionConCaja(3);
const X = (calcularFaltaFuerza(datosCuesta(UNO.grafo, UNO.def, calcularHojaCarro(UNO.grafo, UNO.def)), 14) as { deficit: DeficitRecurso }).deficit.pedido;

describe('calibración contra la cuesta de 14°', () => {
  it('la fórmula pide 838 N·m; el par mínimo que sube desde el pie queda dentro del 15 % y por debajo (la cifra alcanza)', () => {
    const minimo = parMinimoQueSube(AL_PIE);
    // eslint-disable-next-line no-console
    console.log(`falta-fuerza: X = ${X.toFixed(0)} N·m (fórmula), mínimo real desde el pie = ${minimo.toFixed(0)} N·m (${(((X - minimo) / minimo) * 100).toFixed(1)} % por encima)`);
    expect(X).toBeCloseTo(837.8, 0);
    expect(minimo).toBeLessThanOrEqual(X);
    expect((X - minimo) / minimo).toBeLessThan(0.15);
  }, 120_000);

  it('con los 10 m de llano para tomar impulso basta menos par: el impulso ayuda, la cifra sigue alcanzando', () => {
    const minimo = parMinimoQueSube(CARGA);
    // eslint-disable-next-line no-console
    console.log(`falta-fuerza: mínimo real con impulso (?escenario=carga) = ${minimo.toFixed(0)} N·m`);
    expect(minimo).toBeLessThan(X);
  }, 120_000);
});

describe('invalidación de D-36: con el par en rueda subido a X, el camión sube', () => {
  const relacionX = (3 * Math.ceil(X)) / parRueda(3);

  it('la caja que lleva el par en rueda a la cifra del aviso (838 N·m) da ese par', () => {
    expect(parRueda(relacionX)).toBeGreaterThanOrEqual(Math.ceil(X) - 0.01);
    expect(parRueda(relacionX)).toBeLessThan(Math.ceil(X) + 1);
  });

  it('desde el pie y en `?escenario=carga`, con ese par llega a la meseta', () => {
    expect(alturaMaxima(relacionX, AL_PIE)).toBeGreaterThan(LLEGA_M);
    expect(alturaMaxima(relacionX, CARGA)).toBeGreaterThan(LLEGA_M);
  }, 60_000);
});

describe('en la prueba: el seguidor del HUD con la física', () => {
  /** Corre el camión a fondo en `?escenario=carga` y lee el seguidor cada 100 ms, como el bucle del juego. */
  function avisos(motores: 1 | 2, segundos: number): { textos: Set<string>; primeroS: number | null } {
    const grafo = camionDeReferencia({ motores });
    const def = camionConCaja(3).def;
    const seg = crearSeguidorVuelo(grafo, def)!;
    const b = new Banco(grafo, CARGA, def);
    b.correr(60, {});
    const textos = new Set<string>();
    let primeroS: number | null = null;
    b.correr(60 * segundos, { acelerar: 1 }, (r, i) => {
      if (i % 6 !== 0) return;
      const d = seg.leer(r.telemetria, { cargaTotalWh: 0, capacidadTotalWh: 0 }, (i / 60) * 1000, 1);
      if (d.faltaFuerza?.deficit) {
        textos.add(`${Math.ceil(d.faltaFuerza.deficit.pedido)}/${Math.round(d.faltaFuerza.deficit.disponible)}`);
        primeroS ??= i / 60;
      }
    });
    b.liberar();
    return { textos, primeroS };
  }

  it('con un motor sale el aviso con X ≈ 820 N·m e Y = 531 N·m, poco después de detenerse (≈ 9 s)', () => {
    const { textos, primeroS } = avisos(1, 14);
    // eslint-disable-next-line no-console
    console.log(`falta-fuerza: aviso a los ${primeroS?.toFixed(1)} s con ${[...textos].join(', ')}`);
    expect(primeroS).not.toBeNull();
    expect(primeroS!).toBeGreaterThan(9);
    expect(primeroS!).toBeLessThan(11.5);
    for (const t of textos) {
      const [x, y] = t.split('/').map(Number);
      expect(x).toBeGreaterThan(800);
      expect(x).toBeLessThan(845);
      expect(y).toBe(531);
    }
  }, 60_000);

  it('con dos motores sube y no sale', () => {
    expect(avisos(2, 10).primeroS).toBeNull();
  }, 60_000);
});
