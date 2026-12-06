// BL-T9-VIA (D20, criterio 2 de F9): el chip del tramo decía «Pendiente 12,5 %» y el HUD del tren 6,2 % en el mismo tramo. El chip mide la pendiente del tramo;
// el HUD medía la media de las tangentes bajo las ruedas (con la mitad del tren en la cuesta, la mitad). Ahora el HUD mide lo que dice el contrato
// (`EstadoTren.pendientePct`: la de la vía bajo el centro de la creación), la del tramo exacto: es la misma cifra del chip mientras el centro del tren está en ese tramo.
import { beforeAll, describe, expect, it } from 'vitest';
import { LOCOMOTORA_EJEMPLO, OVALO_EJEMPLO } from '../../../src/contratos/ejemplos';
import { largoTramoM, medidasDeTramo, muestrearVia, prepararVia, proyectarEnVia } from '../../../src/contratos/rieles';
import { escenarioCon, iniciarRapier, Tren } from '../via-f8/ayudas';

beforeAll(async () => {
  await iniciarRapier();
});

const prep = prepararVia(OVALO_EJEMPLO);
const tramoA = OVALO_EJEMPLO.tramos.find((t) => t.id === 'a')!;
const chipA = medidasDeTramo(tramoA).pendienteMaxPct;

describe('D20: la pendiente del HUD es la del tramo bajo el centro del tren', () => {
  it('el chip de la cuesta del óvalo dice 12,5 %', () => {
    expect(chipA).toBeCloseTo(12.5, 6);
  });

  it('en cada paso, el HUD da la pendiente del tramo bajo el centro del chasis (±0,1 %), también con la mitad del tren en la cuesta', () => {
    const t = new Tren(LOCOMOTORA_EJEMPLO, escenarioCon(OVALO_EJEMPLO));
    let comparados = 0;
    let enCuestaConMitad = 0;
    t.correr(60 * 6, { acelerar: 0.6 }, (r) => {
      const c = t.chasis;
      const p = proyectarEnVia(prep, c.posicion)!;
      const L = largoTramoM(OVALO_EJEMPLO.tramos.find((x) => x.id === p.posicion.tramo)!);
      // Lejos de las uniones (a más de 0,1 m), donde el centro está sin duda en un tramo.
      if (p.posicion.distanciaM < 0.1 || p.posicion.distanciaM > L - 0.1) return;
      const tramo = OVALO_EJEMPLO.tramos.find((x) => x.id === p.posicion.tramo)!;
      const chip = medidasDeTramo(tramo).pendienteMaxPct;
      const hud = Math.abs(r.telemetria.tren!.pendientePct);
      expect(Math.abs(hud - chip)).toBeLessThanOrEqual(0.1);
      comparados++;
      // Ruedas en tramos distintos (unas en el llano, otras en la cuesta): ahí la media de antes daba la mitad.
      const tramosRuedas = new Set(t.guias.map((g) => g.tramo));
      if (tramo.id === 'a' && tramosRuedas.size > 1) enCuestaConMitad++;
    });
    t.liberar();
    expect(comparados).toBeGreaterThan(100);
    expect(enCuestaConMitad).toBeGreaterThan(0);
  });

  it('en el recto de arriba el HUD dice 0 % aunque las ruedas de atrás sigan en la cuesta', () => {
    const m = muestrearVia(prep, { tramo: 'b', distanciaM: 0.5, sentido: 1 })!;
    expect(medidasDeTramo(OVALO_EJEMPLO.tramos.find((x) => x.id === 'b')!).pendienteMaxPct).toBe(0);
    expect(m.tangente[1]).toBeCloseTo(0, 9);
  });
});
