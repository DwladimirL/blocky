import { describe, expect, it } from 'vitest';
import { cargarCatalogo } from '../../src/catalogo';
import { CARRO_EJEMPLO, CARRO_EJEMPLO_JSON, CATALOGO_EJEMPLO } from '../../src/contratos/ejemplos';
import { FORMATO_GRAFO, VERSION_GRAFO } from '../../src/contratos/vehiculo';
import { ModeloVehiculo, piezasSueltas } from '../../src/vehiculo/modelo';
import { aTexto, leerGrafo, serializarGrafo } from '../../src/vehiculo/serializacion';

const def = cargarCatalogo(CATALOGO_EJEMPLO).obtener;
const existe = (t: string) => !!def(t);

describe('GrafoVehiculo y su JSON versionado (modelo-vehiculo)', () => {
  it('ida y vuelta por JSON sin perder nada, con formato y versión', () => {
    const s = serializarGrafo(CARRO_EJEMPLO);
    expect(s.formato).toBe(FORMATO_GRAFO);
    expect(s.version).toBe(VERSION_GRAFO);
    const r = leerGrafo(aTexto(CARRO_EJEMPLO), existe);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.grafo).toEqual(CARRO_EJEMPLO);
      expect(r.faltantes).toEqual([]);
      expect(r.soloLectura).toBe(false);
    }
  });

  it('una pieza que ya no existe en el catálogo carga como «pieza faltante», sin fallar entero', () => {
    const g = structuredClone(CARRO_EJEMPLO_JSON);
    g.grafo.piezas[0]!.tipo = 'pieza-borrada';
    const r = leerGrafo(g, existe);
    expect(r.ok && r.faltantes).toEqual(['b1']);
  });

  it('una versión más nueva abre en solo lectura con el motivo; basura no abre', () => {
    const r = leerGrafo({ ...CARRO_EJEMPLO_JSON, version: VERSION_GRAFO + 1 }, existe);
    expect(r.ok && r.soloLectura).toBe(true);
    expect(leerGrafo('{no es json', existe).ok).toBe(false);
    expect(leerGrafo({ formato: 'otro' }, existe).ok).toBe(false);
  });

  it('el modelo coloca, quita, deshace y rehace; una pieza sin unión queda suelta, no se borra', () => {
    const m = new ModeloVehiculo(CARRO_EJEMPLO);
    expect(piezasSueltas(m.grafo)).toEqual([]);
    m.quitar('b3');
    expect(m.grafo.piezas.some((p) => p.uid === 'b3')).toBe(false);
    expect(m.grafo.cables).toHaveLength(1);
    expect(m.sueltas()).toContain('e1');
    m.deshacer();
    expect(m.grafo).toEqual(CARRO_EJEMPLO);
    m.rehacer();
    expect(m.grafo.piezas).toHaveLength(CARRO_EJEMPLO.piezas.length - 1);
  });
});
