// BL-MEC · parte 1: la herramienta «Unir», los agujeros de las piezas con agujeros, el contrato de las uniones nuevas y el giro continuo en el panel.
import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { admiteUnion, validarCatalogo } from '../../../src/contratos/catalogo';
import { actuadorBienFormado, camposUnionBienFormados, type GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { CATALOGO_BASE } from '../../../src/catalogo/piezas-base';
import { cambiarActuador, mismaConfiguracion, rpmMaxDeActuador } from '../../../src/editor/actuador';
import { HerramientaUnir } from '../../../src/editor/herramienta-unir';
import { acotarRecorrido, desunir, unionEntre, unir } from '../../../src/editor/unir';
import { agujeroCercano, agujerosLocales } from '../../../src/vehiculo/agujeros';
import { leerGrafo, serializarGrafo } from '../../../src/vehiculo/serializacion';
import { evaluarSoldadura } from '../../../src/vehiculo/soldadura';
import { def } from '../actuadores/ayudas';
import { bielaManivela } from './ayudas';

const dosBloques = (): GrafoVehiculo => ({
  nombre: 'dos',
  piezas: [
    { uid: 'b1', tipo: 'bloque', posicion: [0, 0.25, 0], rotacion: [0, 0, 0], enGrilla: true },
    { uid: 'b2', tipo: 'bloque', posicion: [0.5, 0.25, 0], rotacion: [0, 0, 0], enGrilla: true },
  ],
  uniones: [{ uid: 'u1', tipo: 'fija', a: { pieza: 'b1', punto: 'x+' }, b: { pieza: 'b2', punto: 'x-' } }],
  cables: [],
  controles: [],
});

describe('contrato de las uniones de mecanismo', () => {
  it('corredera y rótula entran donde entra la bisagra', () => {
    expect(admiteUnion(['fija', 'bisagra'], 'corredera')).toBe(true);
    expect(admiteUnion(['fija', 'bisagra'], 'rotula')).toBe(true);
    expect(admiteUnion(['fija'], 'corredera')).toBe(false);
    expect(admiteUnion(['bisagra'], 'fija')).toBe(false);
  });

  it('ancla, eje y recorrido: se validan y los mal armados se descartan al leer el plano', () => {
    expect(camposUnionBienFormados({ tipo: 'corredera', ancla: [1, 2, 3], eje: [0, 1, 0], recorrido: [-0.4, 0.1] })).toBe(true);
    expect(camposUnionBienFormados({ tipo: 'corredera', recorrido: [0.1, 0.4] })).toBe(false); // el 0 (como se armó) tiene que quedar dentro
    expect(camposUnionBienFormados({ tipo: 'bisagra', recorrido: [-0.1, 0.1] })).toBe(false);
    expect(camposUnionBienFormados({ tipo: 'bisagra', eje: [0, 2, 0] })).toBe(false);
    const g = bielaManivela();
    const r = leerGrafo(JSON.parse(JSON.stringify(serializarGrafo(g))), (t) => !!def(t));
    expect(r.ok && r.grafo.uniones).toEqual(g.uniones);
    const roto = structuredClone(g);
    roto.uniones.find((u) => u.tipo === 'corredera')!.recorrido = [5, -5];
    const r2 = leerGrafo(JSON.parse(JSON.stringify(serializarGrafo(roto))), (t) => !!def(t));
    expect(r2.ok).toBe(true);
    if (r2.ok) expect(r2.grafo.uniones.find((u) => u.tipo === 'corredera')!.recorrido).toBeUndefined();
  });

  it('el giro continuo del actuador se valida: rpm finita y distinta de 0', () => {
    const base = { grupo: 1, modo: 'alternar' as const, reposo: 0, activo: 90 };
    expect(actuadorBienFormado({ ...base, giro: { rpm: 15 } })).toBe(true);
    expect(actuadorBienFormado({ ...base, giro: { rpm: 0 } })).toBe(false);
    expect(actuadorBienFormado({ ...base, giro: { rpm: 'rápido' } })).toBe(false);
  });

  it('el catálogo con la viga y el eje sigue validando', () => {
    expect(validarCatalogo(CATALOGO_BASE).ok).toBe(true);
    expect(def('viga')?.agujeros).toEqual({ pasoM: 0.2, aLoLargo: 'x', eje: 'z', radioM: 0.04 });
  });
});

describe('«Unir»', () => {
  it('cambia la unión fija que ya junta las piezas por una bisagra con ancla y eje, en un solo grafo nuevo', () => {
    const g = dosBloques();
    const r = unir(g, def, 'b1', 'b2', { tipo: 'bisagra', ancla: [0.26, 0.4, 0.01], eje: 'x' });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.cambiada).toBe(true);
    expect(r.grafo.uniones).toHaveLength(1);
    expect(r.union).toMatchObject({ uid: 'u1', tipo: 'bisagra', ancla: [0.25, 0.4, 0], eje: [1, 0, 0] });
    expect(g.uniones[0]!.tipo).toBe('fija'); // no toca el grafo de entrada
  });

  it('suma una unión nueva para cerrar un lazo, con el recorrido de la corredera recortado a pasos de 0,05 m', () => {
    const g = dosBloques();
    g.uniones = [];
    const r = unir(g, def, 'b1', 'b2', { tipo: 'corredera', eje: 'y', recorrido: [-0.42, 0.03] });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.cambiada).toBe(false);
      expect(r.union.recorrido).toEqual([-0.4, 0.05]);
      expect(r.notas.length).toBe(1);
    }
    expect(acotarRecorrido([0.2, 0.3]).recorrido).toEqual([0, 0.3]);
    expect(acotarRecorrido([0, 0]).recorrido).toEqual([0, 0.05]);
  });

  it('no une una pieza consigo misma, ni dos de la misma soldadura, ni con un punto que no admite el tipo', () => {
    const g = dosBloques();
    expect(unir(g, def, 'b1', 'b1', { tipo: 'bisagra' }).ok).toBe(false);
    const s = structuredClone(g);
    s.piezas.forEach((p) => (p.soldadura = 's1'));
    const r = unir(s, def, 'b1', 'b2', { tipo: 'bisagra' });
    expect(r.ok).toBe(false);
    const b = structuredClone(g);
    b.piezas.push({ uid: 'e1', tipo: 'bateria', posicion: [0, 0.625, 0], rotacion: [0, 0, 0], enGrilla: true });
    const r2 = unir(b, def, 'b1', 'e1', { tipo: 'bisagra' });
    expect(r2.ok).toBe(false);
    if (!r2.ok) expect(r2.motivo).toBe('Batería no admite bisagra');
  });

  it('una bisagra, corredera o rótula no se suelda', () => {
    const r = unir(dosBloques(), def, 'b1', 'b2', { tipo: 'rotula' });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const ev = evaluarSoldadura(r.grafo, def, ['b1', 'b2']);
    expect(ev.ok).toBe(false);
  });

  it('desunir quita la unión y deja las piezas donde estaban', () => {
    const r = desunir(dosBloques(), 'b1', 'b2');
    expect(r.ok && r.grafo.uniones.length).toBe(0);
    expect(desunir({ ...dosBloques(), uniones: [] }, 'b1', 'b2').ok).toBe(false);
  });
});

describe('agujeros de la viga', () => {
  const viga = (escalaX = 1) => ({ uid: 'v1', tipo: 'viga', posicion: [0, 1, 0] as [number, number, number], rotacion: [0, 0, 0] as [number, number, number], enGrilla: false, parametros: { escala: [escalaX, 1, 1] as [number, number, number], ahusado: 0, densidadKgM3: 600 } });

  it('uno cada 0,2 m, centrados; crecen con el largo', () => {
    expect(agujerosLocales(def('viga')!, viga()).map((c) => c[0])).toEqual([-0.4, -0.2, 0, 0.2, 0.4]);
    expect(agujerosLocales(def('viga')!, viga(2))).toHaveLength(10);
    expect(agujerosLocales(def('viga')!, viga(0.4))).toHaveLength(2);
    expect(agujerosLocales(def('bloque')!, { ...viga(), tipo: 'bloque' })).toEqual([]);
  });

  it('un toque sobre la cara se pega al agujero de abajo; lejos de todos, no', () => {
    const h = agujeroCercano(def('viga')!, viga(), new Vector3(0.22, 1.03, 0.05));
    expect(h?.posicion.toArray()).toEqual([0.2, 1, 0]);
    expect(h?.eje.toArray()).toEqual([0, 0, 1]);
    expect(agujeroCercano(def('viga')!, viga(), new Vector3(0.1, 1.1, 0.05))).toBeNull();
  });
});

describe('herramienta «Unir» del taller', () => {
  it('primer toque: pieza y giro (pegado al agujero); segundo: la otra; Unir aplica y vuelve a empezar', () => {
    const g: GrafoVehiculo = {
      nombre: 'vigas',
      piezas: [
        { uid: 'v1', tipo: 'viga', posicion: [0, 1, 0], rotacion: [0, 0, 0], enGrilla: false },
        { uid: 'v2', tipo: 'viga', posicion: [0.8, 1, 0.1], rotacion: [0, 0, 0], enGrilla: false },
      ],
      uniones: [],
      cables: [],
      controles: [],
    };
    const h = new HerramientaUnir();
    expect(h.estado(g, def).paso).toBe('elegir-a');
    h.tocar(g, def, { pieza: 'v1', punto: new Vector3(0.41, 1.02, 0.05), normal: new Vector3(0, 0, 1) });
    let e = h.estado(g, def);
    expect(e.paso).toBe('elegir-b');
    expect(e.ancla).toEqual([0.4, 1, 0]);
    expect(e.enAgujero).toBe(true);
    expect(e.eje).toBe('z');
    h.tocar(g, def, { pieza: 'v2', punto: new Vector3(0.4, 1, 0.05), normal: new Vector3(0, 0, -1) });
    e = h.estado(g, def);
    expect(e.paso).toBe('listo');
    expect(e.puede).toBe(true);
    expect(h.elegidas).toEqual(['v1', 'v2']);
    const r = h.confirmar(g, def);
    expect(r.ok).toBe(true);
    if (r.ok) expect(unionEntre(r.grafo, 'v1', 'v2')).toMatchObject({ tipo: 'bisagra', ancla: [0.4, 1, 0], eje: [0, 0, 1] });
    expect(h.estado(g, def).paso).toBe('elegir-a');
  });

  it('tocar el vacío empieza de nuevo; corredera con su recorrido', () => {
    const g = dosBloques();
    const h = new HerramientaUnir();
    h.tocar(g, def, { pieza: 'b1', punto: new Vector3(0.25, 0.3, 0), normal: new Vector3(1, 0, 0) });
    h.tocar(g, def, null);
    expect(h.estado(g, def).paso).toBe('elegir-a');
    h.tocar(g, def, { pieza: 'b1', punto: new Vector3(0.25, 0.3, 0), normal: new Vector3(1, 0, 0) });
    h.tocar(g, def, { pieza: 'b2', punto: new Vector3(0.25, 0.3, 0), normal: new Vector3(-1, 0, 0) });
    expect(h.estado(g, def).existente).toBe('fija');
    h.fijarTipo('corredera');
    h.fijarEje('y');
    h.empujarRecorrido(0, -1);
    h.empujarRecorrido(1, -1);
    const e = h.estado(g, def);
    expect(e.recorrido).toEqual([-0.05, 0.45]);
    const r = h.confirmar(g, def);
    expect(r.ok && r.union).toMatchObject({ tipo: 'corredera', eje: [0, 1, 0], recorrido: [-0.05, 0.45] });
  });
});

describe('giro continuo en el panel de la bisagra', () => {
  const d = def('bisagra-motor')!;
  const p = { uid: 'm1', tipo: 'bisagra-motor', posicion: [0, 0, 0] as [number, number, number], rotacion: [0, 0, 0] as [number, number, number], enGrilla: true };

  it('rpm hasta la velocidad de la pieza (90 °/s = 15 rpm), sin 0; null vuelve a ir y volver', () => {
    expect(rpmMaxDeActuador(d.actuador!)).toBe(15);
    expect(rpmMaxDeActuador(def('piston')!.actuador!)).toBe(0);
    const r = cambiarActuador(d, p, { giroRpm: 40 });
    expect(r.config.giro).toEqual({ rpm: 15 });
    expect(r.notas.length).toBe(1);
    expect(cambiarActuador(d, p, { giroRpm: -7 }).config.giro).toEqual({ rpm: -7 });
    const sin = cambiarActuador(d, { ...p, actuador: r.config }, { giroRpm: null });
    expect(sin.config.giro).toBeUndefined();
    expect(mismaConfiguracion(r.config, sin.config)).toBe(false);
  });
});
