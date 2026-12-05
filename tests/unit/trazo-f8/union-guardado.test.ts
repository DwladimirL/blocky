// F8 tanda 4 (BL-T8-TRAZO): un trazo libre se une a los tramos fijos por sus extremos; la vía mixta se guarda y carga igual,
// y el tren la recorre de punta a punta con las funciones de la vía del contrato (las mismas que usa la guía de BL-T8-VIA).
import { describe, expect, it } from 'vitest';
import { avanzarEnVia, conexionesDeVia, extremosLibres, leerVia, prepararVia, serializarVia, validarVia, type Via } from '../../../src/contratos/rieles';
import { EditorVia, LARGO_UNION_TRAZO_M, puntosDeLibre } from '../../../src/rieles/editor-via';
import { poses } from './ayudas';

/**
 * Dos rectos fijos y un hueco en ese: «a» de [0, 0, 0] a [0, 0, 4] (hacia +Z) y «b» de [4, 0, 24] hacia +Z. El trazo los une: sale del fin de «a»,
 * pasa por [2, 0, 14] y llega al inicio de «b». (Un hueco de curva de radio 4 m, como la «c» del óvalo, no se cierra con un trazo sin pasar el radio mínimo:
 * la curva libre del contrato mide en sus segmentos de punta menos radio que el del círculo por el que pasa; ver la entrega.)
 */
export const DOS_RECTOS: Via = {
  id: 'dos-rectos',
  nombre: 'Dos rectos',
  tramos: [
    { id: 'a', forma: { tipo: 'recto', largoM: 4 }, posicion: [0, 0, 0], rumboGrados: 0 },
    { id: 'b', forma: { tipo: 'recto', largoM: 4 }, posicion: [4, 0, 24], rumboGrados: 0 },
  ],
};
const sinC = (): Via => structuredClone(DOS_RECTOS);

function cerrarConTrazo(ed: EditorVia): void {
  ed.elegir('trazo');
  ed.anadirPunto([0.2, 0, 4.1]); // cerca del extremo libre de «a»: el trazo sale de ahí
  ed.anadirPunto([2, 0, 14]);
  ed.anadirPunto([3.8, 0, 24.2]); // cerca del extremo libre de «b»: el trazo llega ahí
}

describe('trazo libre unido a los tramos fijos', () => {
  it('empieza en un extremo libre: sale de él (sin hueco ni giro) con un primer tramo recto en su dirección', () => {
    const ed = new EditorVia(sinC());
    ed.elegir('trazo');
    ed.anadirPunto([0.3, 0, 4.4]);
    const t = ed.tramoTrazo!;
    expect(t).not.toBeNull();
    expect(t.posicion).toEqual([0, 0, 4]);
    expect(t.rumboGrados).toBe(0);
    expect(puntosDeLibre(t)[1]).toEqual([0, 0, 4 + LARGO_UNION_TRAZO_M]);
    expect(conexionesDeVia(ed.via).some((c) => [c.a.tramo, c.b.tramo].includes(t.id) && [c.a.tramo, c.b.tramo].includes('a'))).toBe(true);
    // El tercer punto, cerca y en línea, acorta el tramo recto de salida (no hace un rizo hacia atrás).
    ed.anadirPunto([0, 0, 5]);
    expect(puntosDeLibre(ed.tramoTrazo!)[1]![2]).toBeLessThan(5);
  });

  it('une dos tramos fijos: el trazo entra por el otro extremo, los tres guían y solo quedan los dos finales de vía', () => {
    const ed = new EditorVia(sinC());
    cerrarConTrazo(ed);
    expect(validarVia(ed.via)).toEqual([]);
    expect(extremosLibres(ed.via).map((e) => `${e.tramo}:${e.lado}`).sort()).toEqual(['a:inicio', 'b:fin']);
    expect(conexionesDeVia(ed.via)).toHaveLength(2);
    // Llegó al extremo: el trazo ya no sigue, el próximo toque empieza otro.
    ed.anadirPunto([20, 0, 20]);
    expect(ed.via.tramos.filter((t) => t.forma.tipo === 'libre')).toHaveLength(1);
    expect(ed.pendiente).toEqual([20, 0, 20]);
  });

  it('tocar el fin libre de otro trazo lo retoma en vez de empezar uno nuevo', () => {
    const ed = new EditorVia();
    ed.elegir('trazo');
    ed.anadirPunto([0, 0, 0]);
    ed.anadirPunto([0, 0, 5]);
    ed.listo();
    ed.anadirPunto([0.3, 0, 5.2]);
    expect(ed.via.tramos).toHaveLength(1);
    ed.anadirPunto([0, 0, 10]);
    expect(puntosDeLibre(ed.via.tramos[0]!)).toHaveLength(3);
  });

  it('la vía mixta (tramos fijos + trazo) se guarda y se carga igual, ida y vuelta', () => {
    const ed = new EditorVia(sinC());
    cerrarConTrazo(ed);
    const texto = JSON.stringify(serializarVia(ed.via));
    const r = leerVia(texto);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.via).toEqual(ed.via);
    expect(JSON.stringify(serializarVia(r.via))).toBe(texto);
    expect(poses(r.via)).toBe(poses(ed.via));
    expect(validarVia(r.via)).toEqual([]);
  });

  it('el tren la recorre: avanzando sobre la vía preparada pasa de «a» al trazo y a «b», y frena al final de la vía', () => {
    const ed = new EditorVia(sinC());
    cerrarConTrazo(ed);
    const prep = prepararVia(ed.via);
    const idTrazo = ed.via.tramos.find((t) => t.forma.tipo === 'libre')!.id;
    expect(prep.guian.has(idTrazo)).toBe(true);
    const total = [...prep.largos.values()].reduce((a, b) => a + b, 0);
    let pos = { tramo: 'a', distanciaM: 0, sentido: 1 as const } as Parameters<typeof avanzarEnVia>[1];
    const vistos = new Set<string>();
    let recorrido = 0;
    let fin = false;
    while (!fin && recorrido < total + 1) {
      const r = avanzarEnVia(prep, pos, 0.1);
      fin = r.finDeVia;
      pos = r.posicion;
      vistos.add(pos.tramo);
      recorrido += 0.1;
    }
    expect([...vistos]).toEqual(['a', idTrazo, 'b']);
    expect(fin).toBe(true);
    expect(recorrido).toBeGreaterThan(total - 0.2);
  });
});
