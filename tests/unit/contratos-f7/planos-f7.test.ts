// BL-T7-CONTRATOS: el contrato de F7 es aditivo (D-33): un plano de F6 se lee igual, VERSION_GRAFO no sube y los vehículos de ejemplo de F7 hacen ida y vuelta.
import { describe, expect, it } from 'vitest';
import { cargarCatalogo } from '../../../src/catalogo';
import { aTexto, leerGrafo } from '../../../src/vehiculo/serializacion';
import { VERSION_GRAFO } from '../../../src/contratos/vehiculo';
import { AVION_EJEMPLO, CARRO_ESFUERZO_EJEMPLO, RED_FLUJO_EJEMPLO, VEHICULO_MOTOR_Y_ESCAPE_JSON, PUERTA_EJEMPLO_JSON, CARRO_EJEMPLO_JSON } from '../../../src/contratos/ejemplos';

const todos = () => true;

describe('planos de F6 con el contrato de F7', () => {
  it('VERSION_GRAFO sigue en 1', () => {
    expect(VERSION_GRAFO).toBe(1);
  });

  it('los planos de ejemplo de F6 y de antes se leen igual: sin descartes ni migración', () => {
    for (const s of [VEHICULO_MOTOR_Y_ESCAPE_JSON, PUERTA_EJEMPLO_JSON, CARRO_EJEMPLO_JSON]) {
      const r = leerGrafo(JSON.parse(JSON.stringify(s)), todos);
      expect(r.ok).toBe(true);
      if (!r.ok) continue;
      expect(r.grafo).toEqual(s.grafo);
      expect(r.camposDescartados).toBeUndefined();
      expect(r.migrado).toBe(false);
      // Ida y vuelta: escribirlo de nuevo da el mismo texto.
      expect(aTexto(r.grafo)).toBe(aTexto(s.grafo));
    }
  });

  it('los vehículos de ejemplo de F7 hacen ida y vuelta; la pieza fuera del catálogo se lee como faltante', () => {
    const cat = cargarCatalogo();
    const existe = (t: string) => cat.obtener(t) !== undefined;
    for (const g of [AVION_EJEMPLO, RED_FLUJO_EJEMPLO, CARRO_ESFUERZO_EJEMPLO]) {
      const r = leerGrafo(aTexto(g), existe);
      expect(r.ok).toBe(true);
      if (!r.ok) continue;
      expect(r.grafo).toEqual(g);
      expect(r.faltantes).toEqual(g === CARRO_ESFUERZO_EJEMPLO ? ['z1'] : []);
    }
  });
});
