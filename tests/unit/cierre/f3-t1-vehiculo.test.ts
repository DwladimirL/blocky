// Cierre F3 tanda 1 (D-33): `material` y `motor` en `PiezaColocada`, guardados y leídos; un plano de antes sigue cargando.
import { describe, expect, it } from 'vitest';
import { cargarCatalogo } from '../../../src/catalogo';
import { esculpidoInicial } from '../../../src/catalogo/parametricas/esculpido';
import type { ConfiguracionMotorCilindros } from '../../../src/contratos/catalogo';
import { CARRO_EJEMPLO, CATALOGO_EJEMPLO } from '../../../src/contratos/ejemplos';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { aTexto, leerGrafo } from '../../../src/vehiculo/serializacion';

const cat = cargarCatalogo();
const bloque = cat.obtener('bloque')!;
const existe = (t: string) => !!cat.obtener(t) || !!cargarCatalogo(CATALOGO_EJEMPLO).obtener(t);

const MOTOR: ConfiguracionMotorCilindros = {
  cilindros: [
    { posicionMm: 400, anguloBancadaGrados: -45, diametroMm: 80, carreraMm: 90 },
    { posicionMm: 800, anguloBancadaGrados: 45, diametroMm: 80, carreraMm: 90 },
  ],
  material: 'acero',
};

function grafoCon(extra: Record<string, unknown>): GrafoVehiculo {
  return {
    nombre: 'Prueba',
    piezas: [{ uid: 'p1', tipo: 'bloque', posicion: [0, 0.25, 0], rotacion: [0, 0, 0], enGrilla: true, ...extra }],
    uniones: [],
    cables: [],
    controles: [],
  } as GrafoVehiculo;
}

describe('PiezaColocada con material y motor (D-33)', () => {
  it('guarda y lee una pieza esculpida con material y motor sin perder nada', () => {
    const esc = { ...esculpidoInicial(bloque), huecos: [{ id: 'h1', tipo: 'caja' as const, posicion: [0, 0, 0] as [number, number, number], medidas: [0.2, 0.2, 0.2] as [number, number, number] }] };
    const g = grafoCon({ esculpido: esc, material: 'acero', motor: MOTOR });
    const r = leerGrafo(aTexto(g), existe);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.grafo).toEqual(g);
    expect(r.grafo.piezas[0]!.material).toBe('acero');
    expect(r.grafo.piezas[0]!.motor).toEqual(MOTOR);
    expect(r.grafo.piezas[0]!.esculpido).toEqual(esc);
    expect(r.camposDescartados).toBeUndefined();
  });

  it('un plano de antes (sin material ni motor) sigue cargando igual', () => {
    const r = leerGrafo(aTexto(CARRO_EJEMPLO), existe);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.grafo).toEqual(CARRO_EJEMPLO);
    for (const p of r.grafo.piezas) {
      expect(p.material).toBeUndefined();
      expect(p.motor).toBeUndefined();
    }
  });

  it('un material desconocido o un motor mal armado se descartan y la pieza se abre sin ellos', () => {
    const r = leerGrafo(aTexto(grafoCon({ material: 'oro', motor: { cilindros: [{ posicionMm: 'x' }] } })), existe);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.grafo.piezas[0]!.material).toBeUndefined();
    expect(r.grafo.piezas[0]!.motor).toBeUndefined();
    expect(r.camposDescartados).toEqual(['p1']);
  });
});
