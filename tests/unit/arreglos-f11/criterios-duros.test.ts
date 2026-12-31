// BL-T11-ARREGLOS: los arreglos 1–6 de BL-F11-VIVO (criterios duros de F11): barra de subelemento encendida, Fusionar, Deshacer de la primera operación,
// el aviso «una vez», el pincel sobre una pieza sin afinar, la masa «—» con una malla abierta, «Choque» en los stats y el teclado de las asas N y B.
import { describe, expect, it } from 'vitest';
import { aMalla } from '../../../src/catalogo/malla/nucleo/convertir';
import { fusionarVertices } from '../../../src/catalogo/malla/operaciones/poligonal';
import { BARRA_SUBELEMENTO, MOTIVO_LLEGA_EN_F11 } from '../../../src/contratos/seleccion';
import type { AccionesEntrada } from '../../../src/contratos/entrada';
import { validarMalla, type MallaPieza } from '../../../src/contratos/malla';
import { calcularHoja } from '../../../src/stats/calculo';
import { lineaChoque, mallaCerrada, resumenMallas } from '../../../src/stats/mallas';
import { htmlChoqueVehiculo } from '../../../src/ui/modelar/choque-stats';
import { articuloDe, htmlCombinar } from '../../../src/ui/modelar/hoja-modelar';
import { AVISO_UNA_VEZ_MALLA, aristasDeCara, caraDeArriba } from '../../../src/ui/modelar/operaciones';
import { empezarTrazo } from '../../../src/editor/malla/pinceles';
import { conBloques, controlador, def, pieza } from '../hojas-f11/comun';

function abierto(dos = false) {
  const { modelo, uids } = conBloques(dos);
  const h = controlador(modelo);
  h.sel.elegir({ tipo: 'pieza', pieza: uids[0]! });
  h.sel.abrirHerramienta('modelar');
  return { modelo, uids, ...h };
}

function enMalla() {
  const h = abierto();
  h.c.elegirPestanaF11('malla');
  h.c.abrirOperacionF11('subdividir');
  expect(h.c.aplicarOperacionF11().ok).toBe(true);
  return { ...h, p: pieza(h.modelo, h.uids[0]!) };
}

function teclas(p: Partial<AccionesEntrada['pulsados']>): AccionesEntrada {
  return { pulsados: p } as unknown as AccionesEntrada;
}

describe('1 · barra de vértice, arista y cara encendida (criterios 15 y 19)', () => {
  it('con el contexto del controlador ninguna acción de la clase sale «Llega en F11»', () => {
    const { c, sel, p } = enMalla();
    const arriba = caraDeArriba(p.malla!)!;
    for (const clase of ['vertice', 'arista', 'cara'] as const) {
      const ids = clase === 'cara' ? [arriba] : clase === 'arista' ? [aristasDeCara(p.malla!, arriba)[0]!] : p.malla!.vertices.slice(0, 2).map((v) => v.id);
      sel.elegirSubelemento(p.uid, clase, ids);
      const acciones = sel.accionesMoldear({ listas: c.listasF11() });
      for (const id of BARRA_SUBELEMENTO[clase]) {
        const a = acciones.find((x) => x.id === id)!;
        expect(a, `${clase}·${id}`).toBeDefined();
        expect(a.motivo ?? null, `${clase}·${id}`).not.toBe(MOTIVO_LLEGA_EN_F11);
      }
      expect(acciones.find((x) => x.id === 'quitarSubelemento')?.disponible).toBe(true);
    }
    // Sin el contexto (como antes en la barra), salían apagadas.
    sel.elegirSubelemento(p.uid, 'cara', [arriba]);
    expect(sel.accionesMoldear().find((x) => x.id === 'extruir')?.motivo).toBe(MOTIVO_LLEGA_EN_F11);
  });
  it('«Toda la vuelta» se enciende con una arista: el camino con el dedo', () => {
    const { c, sel, p } = enMalla();
    const arriba = caraDeArriba(p.malla!)!;
    sel.elegirSubelemento(p.uid, 'arista', [aristasDeCara(p.malla!, arriba)[0]!]);
    expect(sel.accionesMoldear({ listas: c.listasF11() }).find((x) => x.id === 'todaLaVuelta')?.disponible).toBe(true);
  });
  it('Fusionar junta dos vértices de una arista en uno; la malla queda cerrada y válida, y es un paso de deshacer', () => {
    const { c, sel, p, modelo } = enMalla();
    const arriba = caraDeArriba(p.malla!)!;
    const [a, b] = aristasDeCara(p.malla!, arriba)[0]!.split('-').map(Number) as [number, number];
    sel.elegirSubelemento(p.uid, 'vertice', [a, b]);
    const antes = p.malla!.vertices.length;
    expect(c.accion('fusionar')).toEqual({ ok: true });
    const m = pieza(modelo, p.uid).malla!;
    expect(m.vertices.length).toBe(antes - 1);
    expect(validarMalla(m).ok).toBe(true);
    expect(sel.subelemento?.ids).toEqual([a]);
    modelo.deshacer();
    expect(pieza(modelo, p.uid).malla!.vertices.length).toBe(antes);
  });
  it('Fusionar con un vértice solo dice por qué', () => {
    const m = aMalla(pieza(conBloques().modelo, conBloques().uids[0]!), def('bloque')) as { ok: true; malla: MallaPieza };
    const r = fusionarVertices(m.malla, { vertices: [m.malla.vertices[0]!.id] });
    expect(r.ok).toBe(false);
  });
});

describe('2 · Deshacer la primera operación y el aviso «una vez» (criterio 12)', () => {
  it('Deshacer el Hueco devuelve la hoja a Forma y dice que el Bloque vuelve a ser de fábrica', () => {
    const { c, modelo, uids, avisos } = abierto();
    c.elegirPestanaF11('malla');
    c.abrirOperacionF11('hueco');
    expect(c.aplicarOperacionF11().ok).toBe(true);
    expect(c.estadoHojaF11()!.lectura).toMatch(/^Hueco/);
    modelo.deshacer();
    expect(pieza(modelo, uids[0]!).malla).toBeUndefined();
    expect(c.estadoHojaF11()).toBeNull();
    expect(c.pestanaF11).toBeNull();
    expect(avisos.at(-1)).toMatch(/^Deshacer: Hueco · el Bloque.* vuelve a ser de fábrica\.$/);
  });
  it('el aviso de pasar a malla sale con la primera operación y no al abrir la segunda', () => {
    const { c } = abierto();
    c.elegirPestanaF11('malla');
    c.abrirOperacionF11('hueco');
    c.aplicarOperacionF11();
    expect(c.estadoHojaF11()!.aviso).toBe(AVISO_UNA_VEZ_MALLA);
    c.abrirOperacionF11('hueco');
    expect(c.estadoHojaF11()!.aviso).toBeNull();
  });
  it('deshacer la segunda operación quita su lectura, sin volver a Forma', () => {
    const { c, modelo } = abierto();
    c.elegirPestanaF11('malla');
    c.abrirOperacionF11('hueco');
    c.aplicarOperacionF11();
    c.abrirOperacionF11('subdividir');
    c.aplicarOperacionF11();
    expect(c.estadoHojaF11()!.lectura).toMatch(/^Subdividir/);
    modelo.deshacer();
    const e = c.estadoHojaF11()!;
    expect(e.pest).toBe('malla');
    expect(e.lectura).toBeNull();
  });
});

describe('3 · pincel sobre una pieza sin afinar (criterio 17)', () => {
  it('un trazo que no mueve ningún vértice afina la pieza ahí (un paso de deshacer) y lo dice', async () => {
    const { c, modelo, uids, avisos } = abierto();
    c.elegirPestanaF11('pincel');
    const r = empezarTrazo(modelo.grafo, def, uids[0]!, { tipo: 'empujar', radioMm: 60, fuerza: 0.5, espejo: false });
    expect(r.ok).toBe(true);
    // Sin escena: el dibujo de la previa va a una escena de Three vacía.
    const { Scene } = await import('three');
    (c as unknown as { h: { escena: { scene: unknown } } }).h.escena.scene = new Scene();
    const m11 = (c as unknown as { m11: { trazo: unknown; ultimoToque: unknown } }).m11;
    m11.trazo = (r as { estado: unknown }).estado;
    // El toque, en el centro de la cara de arriba (marco de la pieza, mm).
    const yArriba = Math.max(...(aMalla(pieza(modelo, uids[0]!), def('bloque')) as { ok: true; malla: MallaPieza }).malla.vertices.map((v) => v.p[1]));
    m11.ultimoToque = { uid: uids[0]!, puntoMm: [0, yArriba, 0] };
    const pasos = modelo.puedeDeshacer();
    c.soltarTrazoF11 = c.soltarTrazoF11.bind(c);
    c.soltarTrazoF11();
    const p = pieza(modelo, uids[0]!);
    expect(p.malla).toBeDefined();
    expect(p.malla!.caras.length).toBeGreaterThan(6);
    expect(c.estadoHojaF11()!.lectura).toMatch(/Afinar · \d+ → \d+ triángulos/);
    expect(avisos.at(-1)).toMatch(/se afinó/);
    expect(pasos || modelo.puedeDeshacer()).toBe(true);
  });
});

describe('4 y 5 · malla abierta y «Choque» en los stats (criterios 12 y 18)', () => {
  function vehiculoConMalla(abrir: boolean) {
    const { modelo, uids } = conBloques();
    const p = pieza(modelo, uids[0]!);
    const m = (aMalla(p, def('bloque')) as { ok: true; malla: MallaPieza }).malla;
    if (abrir) m.caras = m.caras.slice(1);
    const g = structuredClone(modelo.grafo);
    g.piezas[0]!.malla = m;
    return g;
  }
  it('con una malla abierta la masa sale «—» con su motivo, nunca un número', () => {
    const g = vehiculoConMalla(true);
    expect(mallaCerrada(g.piezas[0]!.malla!)).toBe(false);
    const h = calcularHoja(g, def);
    expect(h.masa.valor).toBeNull();
    expect(h.masa.motivo).toMatch(/malla abierta/);
    expect(h.centroMasaAltura.valor).toBeNull();
  });
  it('con la malla cerrada la masa es un número', () => {
    const g = vehiculoConMalla(false);
    expect(mallaCerrada(g.piezas[0]!.malla!)).toBe(true);
    expect(calcularHoja(g, def).masa.valor).toBeGreaterThan(0);
  });
  it('«Choque» sale en los stats solo con piezas con malla: exacto, aproximado o «—»', () => {
    const { modelo } = conBloques();
    expect(htmlChoqueVehiculo(modelo.grafo)).toBe('');
    const g = vehiculoConMalla(false);
    expect(lineaChoque(resumenMallas(g))?.dato).toBe('sin');
    g.piezas[0]!.malla!.convexos = [{ puntos: [] }] as unknown as MallaPieza['convexos'];
    expect(lineaChoque(resumenMallas(g))).toMatchObject({ valor: 'exacto', dato: 'exacto' });
    g.piezas[0]!.malla!.choqueAproximado = true;
    const l = lineaChoque(resumenMallas(g))!;
    expect(l.valor).toBe('aproximado');
    expect(l.detalle).toMatch(/1 pieza pasa el tope de piezas de choque: algún hueco no cuenta al chocar/);
    expect(htmlChoqueVehiculo(g)).toMatch(/data-choque="aprox"/);
    expect(htmlChoqueVehiculo(vehiculoConMalla(true))).toMatch(/data-choque="sin"[\s\S]*malla abierta/);
  });
});

describe('6 · teclado de las asas N y B (Gizmo.md v4)', () => {
  it('con Extruir, ↑ alarga 10 mm; con Hueco, ↓ ahonda 10 mm; con Bisel, → ensancha 10 mm', () => {
    const { c, p } = enMalla();
    void p;
    c.abrirOperacionF11('extruir');
    expect(c.teclas(teclas({ gizmoArriba: true }))).toBe(true);
    expect(c.estadoHojaF11()!.op!.campos.find((x) => x.id === 'largo')!.valor).toBe(150);
    c.cancelarOperacionF11();
    c.abrirOperacionF11('hueco');
    c.teclas(teclas({ gizmoAbajo: true }));
    expect(c.estadoHojaF11()!.op!.campos.find((x) => x.id === 'hondo')!.valor).toBe(110);
    c.cancelarOperacionF11();
    c.abrirOperacionF11('bisel');
    c.teclas(teclas({ gizmoDerecha: true }));
    expect(c.estadoHojaF11()!.op!.campos.find((x) => x.id === 'ancho')!.valor).toBe(60);
  });
});

describe('12 · el artículo de la pieza en Combinar', () => {
  it('«la Varilla», «el Bloque»', () => {
    expect(articuloDe('Varilla 1')).toBe('la');
    expect(articuloDe('Bloque 1')).toBe('el');
    expect(articuloDe('Batería')).toBe('la');
    const html = htmlCombinar({ tipo: 'restar', base: 'Bloque 1', herramienta: 'Bloque 2', guardarHerramienta: false, despues: null, motivo: null }, null);
    expect(html).toMatch(/El Bloque 2 hace el hueco en el Bloque 1/);
    expect(html).toMatch(/Guardar el Bloque 2/);
  });
});
