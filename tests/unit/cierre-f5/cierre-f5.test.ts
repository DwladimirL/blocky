// BL-T5-CIERRE (F5): el paso del objetivo de una bisagra en el editor de lógica (5°, decidido el 2026-12-04) y el encuadre de un vehículo alto
// en la zona libre (defecto 2 de la revisión en vivo). El defecto 1 (borrador del plano anterior) lo prueba `tests/e2e/cierre-f5.cjs`, que necesita DOM.
import { describe, expect, it } from 'vitest';
import { Quaternion, Vector3 } from 'three';
import { cargarCatalogo } from '../../../src/catalogo';
import { BRAZO_EJEMPLO, VEHICULO_CON_ALETA_EJEMPLO } from '../../../src/contratos/ejemplos';
import { contextoCambios, elegirPiezaEntonces, fijarObjetivo, PASO_BISAGRA_LOGICA_GRADOS } from '../../../src/editor/logica/cambios';
import { pasoDeActuador } from '../../../src/editor/actuador';
import { reglaNueva } from '../../../src/editor/logica/regla';
import { ALEJAR_MAX, CamaraSeguimiento, factorAlejar, poseCarro } from '../../../src/render/camara-seguimiento';

const def = cargarCatalogo().obtener;

describe('paso del objetivo de una bisagra en Botones', () => {
  const c = contextoCambios(VEHICULO_CON_ALETA_EJEMPLO, def, []);
  const aleta = c.piezas.find((p) => c.actuador(p.uid)?.unidad === '°')!;

  it('es de 5° en el editor de lógica y el panel del actuador sigue en 1°', () => {
    expect(PASO_BISAGRA_LOGICA_GRADOS).toBe(5);
    expect(c.actuador(aleta.uid)!.paso).toBe(5);
    const a = def(VEHICULO_CON_ALETA_EJEMPLO.piezas.find((p) => p.uid === aleta.uid)!.tipo)!.actuador!;
    expect(pasoDeActuador(a)).toBe(1);
  });

  it('con «+» desde 0° se llega a 70° (14 toques) y un valor suelto se lleva al múltiplo de 5° más cercano', () => {
    const barra = c.actuador(aleta.uid)!;
    let r = fijarObjetivo(elegirPiezaEntonces(reglaNueva(), aleta.uid, c), 0, c);
    for (let i = 0; i < 14; i++) r = fijarObjetivo(r, (r.entonces.tipo === 'mover' ? r.entonces.objetivo : 0) + barra.paso, c);
    expect(r.entonces.tipo === 'mover' && r.entonces.objetivo).toBe(Math.min(70, barra.max));
    expect(fijarObjetivo(r, 33, c).entonces).toMatchObject({ objetivo: 35 });
  });

  it('el pistón del brazo conserva su paso de 0,05 m', () => {
    const cb = contextoCambios(BRAZO_EJEMPLO, def, []);
    expect(cb.actuador('p1')!.paso).toBe(0.05);
    expect(cb.actuador('a1')!.paso).toBe(5);
  });
});

describe('factorAlejar (vehículo alto bajo el monitor)', () => {
  it('no aleja un vehículo que ya cabe y no acerca más que lo de siempre', () => {
    expect(factorAlejar(1, { arriba: 500, abajo: 700 }, { arriba: 402, abajo: 844 }, 25)).toBe(1);
  });

  it('aleja lo justo para que el borde de arriba quede bajo el monitor (cifras de la revisión en vivo, 390 × 844)', () => {
    const f = factorAlejar(1, { arriba: 290, abajo: 756 }, { arriba: 402, abajo: 844 }, 25);
    expect(f).toBeGreaterThan(1.5);
    expect(f).toBeLessThan(1.8);
    // Con la cámara alejada f veces, lo que se ve se achica como 1/f alrededor del centro de la zona: el borde de arriba queda dentro.
    const centro = (402 + 844) / 2;
    expect(centro - (centro - 290) / f).toBeGreaterThanOrEqual(402 + 25 - 1e-6);
  });

  it('tiene tope y no se rompe con una zona sin alto', () => {
    expect(factorAlejar(1, { arriba: -5000, abajo: 5000 }, { arriba: 0, abajo: 844 }, 25)).toBe(ALEJAR_MAX);
    expect(factorAlejar(1.4, { arriba: 0, abajo: 10 }, { arriba: 400, abajo: 400 }, 25)).toBe(1.4);
  });

  it('la cámara de persecución con alejar = 1 y sin elevar queda donde siempre; alejada, en la misma dirección desde la mira', () => {
    const cam = new CamaraSeguimiento();
    cam.reiniciar(false);
    const pos = new Vector3(0, 0.5, 0);
    cam.actualizar(pos, new Quaternion(), 1 / 60, true);
    const siempre = poseCarro(pos, new Vector3(0, 0, 1));
    expect(cam.posicion.distanceTo(siempre.posicion)).toBeLessThan(1e-9);
    cam.alejar = 2;
    cam.elevarMiraM = 1;
    cam.actualizar(pos, new Quaternion(), 1 / 60, true);
    const mira = siempre.mira.clone().add(new Vector3(0, 1, 0));
    expect(cam.mira.distanceTo(mira)).toBeLessThan(1e-9);
    expect(cam.posicion.distanceTo(mira)).toBeCloseTo(2 * siempre.posicion.distanceTo(siempre.mira), 6);
  });
});
