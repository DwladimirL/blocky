// BL-T11-HOJAS: lo que se ve (la pieza moldeada con su malla, la hoja, la barra) y lo puro de las operaciones.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { aMalla } from '../../../src/catalogo/malla/nucleo/convertir';
import type { AccionSeleccion } from '../../../src/contratos/seleccion';
import { triangulosDeMalla } from '../../../src/contratos/malla';
import { geometriaDeMalla, lineasDeCaja } from '../../../src/render/caja-control';
import { reflejoEnX } from '../../../src/render/pincel';
import { conAccionesF11, contarControles, F11_A_MAS_EN_BARRA_CORTA, iconoAccion } from '../../../src/ui/barra-contextual';
import { htmlHojaModelar, type EstadoHojaModelar } from '../../../src/ui/modelar/hoja-modelar';
import { acotarCampo, caraDeArriba, mallaGruesaParaCaja, objetivosDe } from '../../../src/ui/modelar/operaciones';
import { conBloques, controlador, def } from './comun';

const bloque = () => {
  const { modelo, uids } = conBloques();
  const p = modelo.grafo.piezas.find((x) => x.uid === uids[0])!;
  const r = aMalla(p, def(p.tipo));
  if (!r.ok) throw new Error(r.motivo);
  return r.malla;
};

describe('La pieza moldeada se dibuja con su malla (pedido del central)', () => {
  it('geometriaPieza de escena.ts usa la malla de la pieza antes que la esculpida o la paramétrica', () => {
    const src = readFileSync('src/render/escena.ts', 'utf8');
    const cuerpo = src.slice(src.indexOf('function geometriaPieza('), src.indexOf('export class Escena'));
    expect(cuerpo).toMatch(/if \(p\.malla && p\.malla\.vertices\.length > 0\) return geometriaDeMalla\(p\.malla\);/);
    expect(cuerpo.indexOf('geometriaDeMalla')).toBeLessThan(cuerpo.indexOf('esculpidaDe'));
  });
  it('geometriaDeMalla de un Bloque da 12 triángulos en m, centrados (−0,25 a 0,25)', () => {
    const m = bloque();
    const g = geometriaDeMalla(m);
    expect(g.getAttribute('position').count).toBe(triangulosDeMalla(m) * 3);
    expect(g.boundingBox!.min.toArray()).toEqual([-0.25, -0.25, -0.25]);
    expect(g.boundingBox!.max.toArray()).toEqual([0.25, 0.25, 0.25]);
    expect(g.getAttribute('normal')).toBeDefined();
  });
  it('con posiciones en mm (la previa de la caja) dibuja la forma movida', () => {
    const m = bloque();
    const pos = m.vertices.flatMap((v) => [v.p[0], v.p[1] + 100, v.p[2]]);
    expect(geometriaDeMalla(m, pos).boundingBox!.max.y).toBeCloseTo(0.35, 6);
  });
  it('la caja de 3 × 3 × 3 tiene 54 líneas y el cursor del espejo se refleja en X', () => {
    expect(lineasDeCaja([3, 3, 3])).toHaveLength(54);
    expect(reflejoEnX({ punto: [0.3, 0.1, 0.2], normal: [1, 0, 0] })).toEqual({ punto: [-0.3, 0.1, 0.2], normal: [-1, 0, 0] });
  });
});

describe('Lo puro de las operaciones', () => {
  it('la cara de arriba de un Bloque, sus 6 caras como objetivo de Hueco y sus 6 vueltas para Bisel', () => {
    const m = bloque();
    const arriba = caraDeArriba(m)!;
    expect(m.caras.find((c) => c.id === arriba)!.v.every((v) => m.vertices.find((x) => x.id === v)!.p[1] === 250)).toBe(true);
    expect(objetivosDe('hueco', m)).toHaveLength(6);
    expect(objetivosDe('bisel', m).every((o) => o.id.startsWith('vuelta:'))).toBe(true);
  });
  it('los campos se acotan a mm enteros dentro de su rango', () => {
    expect(acotarCampo('hueco', 'hondo', 100.4)).toBe(100);
    expect(acotarCampo('bisel', 'tramos', 99)).toBe(8);
  });
  it('un Bloque de 8 esquinas es grueso para la caja', () => {
    expect(mallaGruesaParaCaja(bloque())).toBe(true);
  });
});

describe('La hoja (Malla.md, CajaControl.md, Pinceles.md)', () => {
  const estado = (pest: 'malla' | 'caja' | 'pincel') => {
    const { modelo, uids } = conBloques();
    const h = controlador(modelo);
    h.sel.elegir({ tipo: 'pieza', pieza: uids[0]! });
    h.sel.abrirHerramienta('modelar');
    h.c.elegirPestanaF11(pest);
    return h.c.estadoHojaF11() as EstadoHojaModelar;
  };
  it('la cabecera trae las 4 pestañas y la de Malla tiene V · A · C y las 8 operaciones', () => {
    const html = htmlHojaModelar(estado('malla'));
    for (const p of ['forma', 'malla', 'pincel', 'caja']) expect(html).toContain(`data-prueba="hoja-pestana-${p}"`);
    for (const c of ['vertice', 'arista', 'cara']) expect(html).toContain(`data-prueba="mod-clase-${c}"`);
    expect(html.match(/data-prueba="mod-abrir-/g)).toHaveLength(8);
    expect(html).toContain('m³');
  });
  it('la Caja muestra Puntos por lado (2–5) y la Pincel sus 4 pinceles con Afinar', () => {
    const caja = htmlHojaModelar(estado('caja'));
    for (const n of [2, 3, 4, 5]) expect(caja).toContain(`data-prueba="mod-caja-n-${n}"`);
    const pincel = htmlHojaModelar(estado('pincel'));
    for (const t of ['empujar', 'tirar', 'suavizar', 'aplanar']) expect(pincel).toContain(`data-prueba="mod-pincel-${t}"`);
    expect(pincel).toContain('data-prueba="mod-afinar"');
  });
  it('la hoja de Malla plegada no pasa de 18 controles', () => {
    expect(contarControles(htmlHojaModelar(estado('malla')), { sinAvanzado: true })).toBeLessThanOrEqual(18);
  });
});

describe('La barra con F11', () => {
  const a = (id: string, lugar: AccionSeleccion['lugar'] = 'barra') => ({ id, etiqueta: id, herramienta: null, disponible: true, lugar }) as unknown as AccionSeleccion;
  it('Combinar entra justo después de Unir y no se repite', () => {
    const r = conAccionesF11([a('mover'), a('unir'), a('quitar')], [a('combinar')]);
    expect(r.map((x) => x.id)).toEqual(['mover', 'unir', 'combinar', 'quitar']);
    expect(conAccionesF11(r, [a('combinar')]).map((x) => x.id)).toEqual(['mover', 'unir', 'combinar', 'quitar']);
  });
  it('cada acción de F11 tiene icono y las de menos uso van a «Más» en barra corta', () => {
    for (const id of ['combinar', 'hueco', 'extruir', 'bisel', 'todaLaVuelta']) expect(iconoAccion(id)).not.toBe('');
    expect(F11_A_MAS_EN_BARRA_CORTA).toContain('cuchilla');
  });
});
