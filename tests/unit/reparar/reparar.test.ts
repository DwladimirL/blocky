// BL-T13-REPARAR (D-121): el daño de la prueba entra al grafo como un paso del historial que se deshace; «Reparar» (una, lo elegido, todo) lo quita, también
// como un paso; un plano con daño se guarda y se abre igual (VERSION_GRAFO 1) y un plano de F12, sin daño, no cambia.
import { describe, expect, it } from 'vitest';
import { cargarCatalogo, CATALOGO_F13 } from '../../../src/catalogo';
import type { DanoDePrueba } from '../../../src/contratos/dano';
import { CARRO_EJEMPLO } from '../../../src/contratos/ejemplos';
import { unionesSinRomper, VERSION_GRAFO, type GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { aplicarDano, danoEnGrafo, grafoConDano, nombrePasoReparar, puntoDeUnion, reparar, rotasDePiezas, textoReparado } from '../../../src/vehiculo/dano';
import { ModeloVehiculo } from '../../../src/vehiculo/modelo';
import { leerGrafo, serializarGrafo } from '../../../src/vehiculo/serializacion';

const cat = cargarCatalogo(CATALOGO_F13);
const def = cat.obtener;
const existe = (t: string) => !!def(t);

const DANO: DanoDePrueba = {
  abolladuras: [
    { pieza: 'b1', abolladura: 0.69, punto: [0, 0.1, 0.25] },
    { pieza: 'b2', abolladura: 0.53, punto: [0, 0, 0.25] },
  ],
  unionesRotas: ['u4'],
};
const carro = (): GrafoVehiculo => structuredClone(CARRO_EJEMPLO);

describe('aplicarDano (puro)', () => {
  it('escribe dano en las piezas y rota en las uniones, sin cambiar la entrada', () => {
    const g = carro();
    const antes = JSON.stringify(g);
    const d = aplicarDano(g, DANO);
    expect(JSON.stringify(g)).toBe(antes);
    expect(d.piezas.find((p) => p.uid === 'b1')?.dano).toEqual({ abolladura: 0.69, punto: [0, 0.1, 0.25] });
    expect(d.uniones.find((u) => u.uid === 'u4')?.rota).toBe(true);
    expect(danoEnGrafo(d)).toEqual({ abolladas: ['b1', 'b2'], rotas: ['u4'] });
    expect(unionesSinRomper(d.uniones).some((u) => u.uid === 'u4')).toBe(false);
  });
  it('ignora uids que no están y abolladuras mal armadas; sin daño devuelve el mismo grafo', () => {
    const g = carro();
    expect(aplicarDano(g, { abolladuras: [], unionesRotas: [] })).toBe(g);
    expect(aplicarDano(g, { abolladuras: [{ pieza: 'nada', abolladura: 0.5, punto: [0, 0, 0] }], unionesRotas: ['u99'] })).toBe(g);
    expect(aplicarDano(g, { abolladuras: [{ pieza: 'b1', abolladura: 2, punto: [0, 0, 0] }], unionesRotas: [] })).toBe(g);
  });
  it('una segunda prueba deja la abolladura mayor', () => {
    const g1 = aplicarDano(carro(), DANO);
    const g2 = aplicarDano(g1, { abolladuras: [{ pieza: 'b1', abolladura: 0.4, punto: [0, 0, 0] }, { pieza: 'b2', abolladura: 0.9, punto: [1, 0, 0] }], unionesRotas: ['u4'] });
    expect(g2.piezas.find((p) => p.uid === 'b1')?.dano?.abolladura).toBe(0.69);
    expect(g2.piezas.find((p) => p.uid === 'b2')?.dano).toEqual({ abolladura: 0.9, punto: [1, 0, 0] });
  });
});

describe('reparar (puro)', () => {
  it('una pieza: su abolladura y las uniones rotas que la tocan', () => {
    const g = aplicarDano(carro(), DANO);
    expect(rotasDePiezas(g, ['b3'])).toEqual(['u4']);
    const r = reparar(g, ['b3']);
    expect(r).toMatchObject({ uniones: 1, piezas: 0 });
    expect(r.grafo.uniones.find((u) => u.uid === 'u4')).not.toHaveProperty('rota');
    expect(r.grafo.piezas.find((p) => p.uid === 'b1')?.dano).toBeDefined();
    const r1 = reparar(g, ['b1']);
    expect(r1).toMatchObject({ uniones: 1, piezas: 1 });
    expect(r1.grafo.piezas.find((p) => p.uid === 'b1')).not.toHaveProperty('dano');
  });
  it('todo: el grafo queda sin daño; sin nada que reparar devuelve el mismo grafo', () => {
    const g = aplicarDano(carro(), DANO);
    const r = reparar(g, null);
    expect(r).toMatchObject({ uniones: 1, piezas: 2 });
    expect(grafoConDano(r.grafo)).toBe(false);
    expect(JSON.stringify(r.grafo)).toBe(JSON.stringify(carro()));
    const g0 = carro();
    expect(reparar(g0, null)).toEqual({ grafo: g0, uniones: 0, piezas: 0 });
  });
  it('textos del paso y de la placa (DA5)', () => {
    expect(nombrePasoReparar(null)).toBe('Reparar todo');
    expect(nombrePasoReparar(['b1'])).toBe('Reparar');
    expect(nombrePasoReparar(['b1', 'b2'])).toBe('Reparar lo elegido');
    expect(textoReparado({ uniones: 1, piezas: 2 })).toBe('Reparado: 1 unión y 2 piezas');
    expect(textoReparado({ uniones: 2, piezas: 0 })).toBe('Reparado: 2 uniones');
    expect(textoReparado({ uniones: 0, piezas: 1 })).toBe('Reparado: 1 pieza');
  });
  it('el disco de la unión rota va en el punto a de la unión', () => {
    const g = carro();
    const u = g.uniones.find((x) => x.uid === 'u4')!;
    const p = puntoDeUnion(g, def, u)!;
    // b1 está en z = 0,5 y su cara z- en z = 0,25.
    expect(p[2]).toBeCloseTo(0.25, 6);
    expect(puntoDeUnion(g, def, { ...u, ancla: [1, 2, 3] })).toEqual([1, 2, 3]);
  });
});

describe('ModeloVehiculo: daño y reparar como pasos del historial', () => {
  it('«Daño de la prueba» se deshace y se rehace', () => {
    const m = new ModeloVehiculo(carro());
    expect(m.aplicarDanoDePrueba(DANO)).toBe(true);
    expect(m.historial.siguienteDeshacer).toBe('Daño de la prueba');
    expect(grafoConDano(m.grafo)).toBe(true);
    m.deshacer();
    expect(grafoConDano(m.grafo)).toBe(false);
    expect(JSON.stringify(m.grafo)).toBe(JSON.stringify(carro()));
    m.rehacer();
    expect(danoEnGrafo(m.grafo)).toEqual({ abolladas: ['b1', 'b2'], rotas: ['u4'] });
  });
  it('sin daño no deja paso', () => {
    const m = new ModeloVehiculo(carro());
    expect(m.aplicarDanoDePrueba({ abolladuras: [], unionesRotas: [] })).toBe(false);
    expect(m.puedeDeshacer()).toBe(false);
  });
  it('reparar una pieza y deshacer; reparar todo y deshacer', () => {
    const m = new ModeloVehiculo(carro());
    m.aplicarDanoDePrueba(DANO);
    expect(m.reparar(['b2'])).toEqual({ uniones: 0, piezas: 1 });
    expect(m.historial.siguienteDeshacer).toBe('Reparar');
    expect(danoEnGrafo(m.grafo)).toEqual({ abolladas: ['b1'], rotas: ['u4'] });
    m.deshacer();
    expect(danoEnGrafo(m.grafo)).toEqual({ abolladas: ['b1', 'b2'], rotas: ['u4'] });
    expect(m.reparar(null)).toEqual({ uniones: 1, piezas: 2 });
    expect(m.historial.siguienteDeshacer).toBe('Reparar todo');
    expect(grafoConDano(m.grafo)).toBe(false);
    expect(m.reparar(null)).toBeNull();
    m.deshacer();
    expect(grafoConDano(m.grafo)).toBe(true);
    m.deshacer();
    expect(grafoConDano(m.grafo)).toBe(false);
    expect(m.historial.pasos().map((p) => p.nombre)).toContain('Daño de la prueba');
  });
  it('el filtro del espejo no rechaza el daño ni la reparación', () => {
    const m = new ModeloVehiculo(carro());
    m.ponerFiltro(() => ({ ok: false, motivo: 'chocaría' }));
    expect(m.aplicarDanoDePrueba(DANO)).toBe(true);
    expect(m.reparar(null)).not.toBeNull();
  });
});

describe('planos con daño (VERSION_GRAFO 1)', () => {
  it('guardar y abrir un plano con daño lo conserva', () => {
    const g = aplicarDano(carro(), DANO);
    const s = serializarGrafo(g);
    expect(s.version).toBe(VERSION_GRAFO);
    expect(VERSION_GRAFO).toBe(1);
    const r = leerGrafo(JSON.stringify(s), existe);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(danoEnGrafo(r.grafo)).toEqual({ abolladas: ['b1', 'b2'], rotas: ['u4'] });
    expect(r.danosDescartados ?? []).toEqual([]);
  });
  it('un plano de F12 (sin daño) se abre igual que antes', () => {
    const g = carro();
    const r = leerGrafo(JSON.stringify(serializarGrafo(g)), existe);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(grafoConDano(r.grafo)).toBe(false);
    expect(JSON.stringify(serializarGrafo(r.grafo))).toBe(JSON.stringify(serializarGrafo(g)));
  });
});
