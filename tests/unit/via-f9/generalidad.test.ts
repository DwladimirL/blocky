// BL-T9-VIA (criterio 9 de F9, RD-30): nada trata un tren o una vía de ejemplo como caso especial. La guía por segmento sale de la medida de cada trazo,
// la pendiente del HUD de la vía bajo el centro de cualquier creación, y la compensación del acelerador vale para cualquier vehículo con motor.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { TramoVia } from '../../../src/contratos/rieles';
import type { Vec3 } from '../../../src/contratos/comunes';
import { avanzarEnVia, largoTramoM, medidasDeTramo, muestrearVia, PENDIENTE_MAX_PCT, prepararVia, RADIO_MIN_M, rangosQueGuian, validarVia } from '../../../src/contratos/rieles';

/** Generador pseudoaleatorio repetible. */
function azar(semilla: number) {
  let s = semilla >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

function trazoAlAzar(r: () => number, i: number): TramoVia {
  const puntos: Vec3[] = [[0, 0, 0]];
  let x = 0;
  let y = 0;
  let z = 0;
  const n = 3 + Math.floor(r() * 5);
  for (let k = 1; k < n; k++) {
    z += 1 + r() * 7;
    x += (r() - 0.5) * 6;
    y += (r() - 0.5) * 1.5;
    puntos.push([x, y, z]);
  }
  return { id: `l${i}`, forma: { tipo: 'libre', puntos }, posicion: [0, 0, 0], rumboGrados: r() * 360 };
}

describe('guía por segmento en trazos al azar', () => {
  it('300 trazos: hay rangos solo si el contrato marca radio o pendiente; los rangos están dentro del tramo, ordenados, y fuera de ellos no se muestrea ni se avanza', () => {
    const r = azar(9);
    let conRangos = 0;
    for (let i = 0; i < 300; i++) {
      const t = trazoAlAzar(r, i);
      const via = { id: 'v', nombre: 'v', tramos: [t] };
      const fallos = validarVia(via);
      const m = medidasDeTramo(t);
      const marca = m.radioMinM < RADIO_MIN_M - 1e-3 || m.pendienteMaxPct > PENDIENTE_MAX_PCT + 1e-3;
      expect(fallos.some((f) => f.tipo === 'curva-cerrada' || f.tipo === 'pendiente-excesiva')).toBe(marca);
      const rangos = rangosQueGuian(t);
      if (!marca) {
        expect(rangos).toBeNull();
        continue;
      }
      expect(rangos).not.toBeNull();
      const prep = prepararVia(via);
      if (rangos!.length === 0) {
        expect(prep.guian.has(t.id)).toBe(false);
        continue;
      }
      conRangos++;
      const L = largoTramoM(t);
      let antes = -1;
      for (const [a, b] of rangos!) {
        expect(a).toBeGreaterThan(antes);
        expect(b).toBeGreaterThan(a);
        expect(b).toBeLessThanOrEqual(L + 1e-9);
        antes = b;
        // Dentro de un rango se muestrea; avanzar desde su mitad hacia afuera se para en su borde (si no es el final del tramo).
        const medio = (a + b) / 2;
        expect(muestrearVia(prep, { tramo: t.id, distanciaM: medio, sentido: 1 })).not.toBeNull();
        const ida = avanzarEnVia(prep, { tramo: t.id, distanciaM: medio, sentido: 1 }, L);
        expect(ida.finDeVia).toBe(true);
        expect(ida.posicion.distanciaM).toBeCloseTo(b, 6);
      }
      // Entre dos rangos no hay muestra.
      for (let k = 1; k < rangos!.length; k++) {
        const hueco = (rangos![k - 1]![1] + rangos![k]![0]) / 2;
        expect(muestrearVia(prep, { tramo: t.id, distanciaM: hueco, sentido: 1 })).toBeNull();
      }
    }
    expect(conRangos).toBeGreaterThan(10);
  });

  it('el código de este bloque no nombra trenes, vías ni piezas de ejemplo', () => {
    const archivos = ['src/rieles/guia.ts', 'src/contratos/rieles.ts', 'src/stats/tren-via.ts', 'src/fisica/simulacion.ts', 'src/manejo/prueba.ts'];
    for (const f of archivos) expect(readFileSync(f, 'utf8')).not.toMatch(/LOCOMOTORA_EJEMPLO|TREN_ROTULA_EJEMPLO|VAGON_EJEMPLO|OVALO_EJEMPLO|CUESTA_EJEMPLO|'ovalo-ejemplo'|'cuesta-ejemplo'/);
  });
});
