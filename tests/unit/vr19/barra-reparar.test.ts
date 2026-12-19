// BL-VR-19 · punto 2 (`Dano.md` DA3/DA4): «Reparar» es la primera acción de la barra contextual con una pieza dañada elegida (abollada o con una unión rota),
// y hace lo mismo que «Reparar lo elegido» de la placa: un paso del historial («Reparar» o «Reparar lo elegido») que se deshace.
import { describe, expect, it } from 'vitest';
import { cargarCatalogo, CATALOGO_F13 } from '../../../src/catalogo';
import { CARRO_EJEMPLO } from '../../../src/contratos/ejemplos';
import { accionesPara, hayDanoEn } from '../../../src/contratos/seleccion';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { EditorSeleccion } from '../../../src/editor/seleccion';
import { barraCorta, htmlBarraContextual, iconoAccion, repararPrimero } from '../../../src/ui/barra-contextual';
import { EVENTO_REPARAR } from '../../../src/ui/resumen-dano';
import { ModeloVehiculo } from '../../../src/vehiculo/modelo';

const cat = cargarCatalogo(CATALOGO_F13);
const def = cat.obtener;
/** El carro con la cabina (b1) abollada y la bisagra de la rueda r1 (u8) rota. */
const danado = (): GrafoVehiculo => {
  const g = structuredClone(CARRO_EJEMPLO);
  g.piezas.find((p) => p.uid === 'b1')!.dano = { abolladura: 0.69, punto: [0, 0.1, 0.25] };
  g.uniones.find((u) => u.uid === 'u8')!.rota = true;
  return g;
};

describe('hayDanoEn (pura)', () => {
  it('sí con una pieza abollada o una unión rota que la toca; no sin daño', () => {
    const g = danado();
    expect(hayDanoEn(g, ['b1'])).toBe(true);
    expect(hayDanoEn(g, ['r1'])).toBe(true);
    expect(hayDanoEn(g, ['b6'])).toBe(false);
    expect(hayDanoEn(CARRO_EJEMPLO, ['b1', 'r1'])).toBe(false);
  });
});

describe('accionesPara con daño', () => {
  it('pieza dañada: Reparar primero, en la barra y disponible; el resto como siempre', () => {
    const g = danado();
    const a = accionesPara({ tipo: 'pieza', pieza: 'r1' }, g, def);
    expect(a[0]).toMatchObject({ id: 'reparar', etiqueta: 'Reparar', lugar: 'barra', disponible: true, herramienta: null });
    expect(a.slice(1).map((x) => x.id)).toEqual(accionesPara({ tipo: 'pieza', pieza: 'r1' }, CARRO_EJEMPLO, def).map((x) => x.id));
  });
  it('lo unido y varias con daño también la llevan primero; sin daño, no sale', () => {
    const g = danado();
    expect(accionesPara({ tipo: 'varias', piezas: ['b1', 'b6'] }, g, def)[0]!.id).toBe('reparar');
    expect(accionesPara({ tipo: 'grupo', ancla: 'b1', piezas: ['b1', 'b2'] }, g, def)[0]!.id).toBe('reparar');
    expect(accionesPara({ tipo: 'pieza', pieza: 'b6' }, g, def).some((x) => x.id === 'reparar')).toBe(false);
    expect(accionesPara({ tipo: 'pieza', pieza: 'b1' }, CARRO_EJEMPLO, def).some((x) => x.id === 'reparar')).toBe(false);
  });
  it('la barra lo dibuja primero con [data-accion=reparar], también en la barra corta del teléfono', () => {
    const a = accionesPara({ tipo: 'pieza', pieza: 'b1' }, danado(), def);
    const html = htmlBarraContextual(barraCorta(a, true));
    expect(html.indexOf('data-accion="reparar"')).toBe(html.indexOf('data-accion='));
    expect(html).toContain('data-prueba="ctx-reparar"');
    expect(iconoAccion('reparar')).not.toBe(iconoAccion('ajustar'));
  });
});

describe('el editor del taller y «Reparar»', () => {
  it('las acciones del editor la llevan y la barra la pone primero (antes que Espejo); aplicarla no falla ni cambia el grafo (lo repara el taller al oír bl:reparar)', () => {
    const m = new ModeloVehiculo(danado());
    const sel = new EditorSeleccion(m, def, { contextoF10: () => ({ listas: ['espejo', 'modoTecnico'] }) });
    sel.elegir({ tipo: 'pieza', pieza: 'r1' });
    const enBarra = repararPrimero(sel.acciones());
    expect(enBarra[0]!.id).toBe('reparar');
    expect(enBarra.filter((a) => a.id === 'reparar')).toHaveLength(1);
    expect(repararPrimero(accionesPara({ tipo: 'pieza', pieza: 'b6' }, danado(), def)).map((a) => a.id)).toEqual(accionesPara({ tipo: 'pieza', pieza: 'b6' }, danado(), def).map((a) => a.id));
    const antes = JSON.stringify(m.vista);
    expect(sel.aplicarAccion('reparar').ok).toBe(true);
    expect(JSON.stringify(m.vista)).toBe(antes);
  });
  it('lo que hace bl:reparar con lo elegido: un paso «Reparar» del historial que se deshace (ModeloVehiculo.reparar, como la placa)', () => {
    expect(EVENTO_REPARAR).toBe('bl:reparar');
    const m = new ModeloVehiculo(danado());
    expect(m.reparar(['r1'])).toEqual({ uniones: 1, piezas: 0 });
    expect(m.historial.siguienteDeshacer).toBe('Reparar');
    expect(m.vista.uniones.find((u) => u.uid === 'u8')!.rota).toBeUndefined();
    m.deshacer();
    expect(m.vista.uniones.find((u) => u.uid === 'u8')!.rota).toBe(true);
  });
});
