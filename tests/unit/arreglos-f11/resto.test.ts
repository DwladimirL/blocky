// BL-T11-ARREGLOS: arreglos 11, 13, 15, 16 y 17 de BL-F11-VIVO (Rueda con Modelar apagado y su motivo, alertas en el pie, aristas de la vista previa,
// Triángulos de la caja afinada, objetivos cortos).
import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { aMalla } from '../../../src/catalogo/malla/nucleo/convertir';
import type { MallaPieza } from '../../../src/contratos/malla';
import { candidataEnSuelo } from '../../../src/editor/candidata';
import { segmentosDeAristas } from '../../../src/render/caja-control';
import { objetivosCortos, OBJETIVOS_MAX_HOJA } from '../../../src/ui/modelar/controlador';
import { htmlOperacion } from '../../../src/ui/modelar/hoja-modelar';
import { conBloques, controlador, def, pieza } from '../hojas-f11/comun';

describe('11 · Rueda: Modelar apagado con su motivo', () => {
  it('con una Rueda elegida la barra suma Modelar apagado y dice que no se moldea', () => {
    const { modelo } = conBloques();
    const c = candidataEnSuelo(modelo.grafo, def, 'rueda', new Vector3(2, 0, 0), [0, 0, 0])!;
    modelo.colocar(c.pieza, c.uniones, c.controles);
    const h = controlador(modelo);
    h.sel.elegir({ tipo: 'pieza', pieza: c.pieza.uid });
    const [a] = h.c.accionesBarraF11();
    expect(a?.id).toBe('modelar');
    expect(a?.disponible).toBe(false);
    expect(a?.motivo).toMatch(/^La Rueda.* no se moldea/);
  });
  it('con un Bloque la barra no suma nada (Modelar ya viene en ella); Repetir va en «Más»', () => {
    const { modelo, uids } = conBloques();
    const h = controlador(modelo);
    h.sel.elegir({ tipo: 'pieza', pieza: uids[0]! });
    expect(h.c.accionesBarraF11().map((a) => [a.id, a.lugar])).toEqual([['repetir', 'mas']]);
  });
});

describe('13 · el motivo y las cifras van en el pie fijo', () => {
  it('la alerta de la operación está dentro de .bl-mod__pie, antes de Cancelar · Aplicar', () => {
    const html = htmlOperacion(
      { op: 'hueco', objetivo: 'Cara de arriba', objetivos: [], objetivoElegido: 'sel', campos: [], despues: null, motivo: 'no cabe: 520 mm', lectura: 'Hondo −520 mm' },
      null,
    );
    const pie = html.slice(html.indexOf('bl-mod__pie'));
    expect(pie).toMatch(/mod-op-motivo[\s\S]*mod-cancelar/);
  });
});

describe('15 · aristas de la vista previa', () => {
  it('un Bloque de fábrica da sus 12 aristas (sin las diagonales de los triángulos)', () => {
    const { modelo, uids } = conBloques();
    const m = (aMalla(pieza(modelo, uids[0]!), def('bloque')) as { ok: true; malla: MallaPieza }).malla;
    expect(segmentosDeAristas(m).length).toBe(12 * 6);
  });
});

describe('16 · Triángulos con la caja afinada', () => {
  it('al abrir la caja sobre un Bloque de 8 esquinas, Triángulos dice los de la malla afinada', () => {
    const { modelo, uids } = conBloques();
    const h = controlador(modelo);
    h.sel.elegir({ tipo: 'pieza', pieza: uids[0]! });
    h.sel.abrirHerramienta('modelar');
    h.c.elegirPestanaF11('caja');
    const e = h.c.estadoHojaF11()!;
    expect(e.caja?.afinada).toMatch(/12 → 48/);
    expect(e.cifras?.triangulos).toBe(48);
  });
});

describe('17 · objetivos cortos en la hoja', () => {
  it('con muchas caras queda una por nombre, «Todas las caras» y la elegida', () => {
    const lista = [{ id: 'todas', nombre: 'Todas las caras' }, ...Array.from({ length: 40 }, (_, i) => ({ id: `cara:${i}`, nombre: `Cara de atrás ${i + 1}` })), { id: 'cara:99', nombre: 'Cara de arriba 1' }];
    const r = objetivosCortos(lista, 'cara:20');
    expect(r.length).toBeLessThanOrEqual(OBJETIVOS_MAX_HOJA);
    expect(r.map((x) => x.id)).toEqual(['todas', 'cara:0', 'cara:20', 'cara:99']);
    expect(objetivosCortos(lista.slice(0, 5), 'x')).toHaveLength(5);
  });
});
