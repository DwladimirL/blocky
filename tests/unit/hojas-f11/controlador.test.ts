// BL-T11-HOJAS: el controlador de las pestañas de Modelar (criterios 13–17): pestañas, operaciones con vista previa en mm, un paso de deshacer,
// Combinar con 2 piezas, la Caja (afina una vez la malla gruesa) y el Pincel. Sin escena: lo que se dibuja se prueba aparte.
import { describe, expect, it } from 'vitest';
import { AVISO_UNA_VEZ_MALLA } from '../../../src/ui/modelar/operaciones';
import { conBloques, controlador, pieza } from './comun';

function abierto(dos = false) {
  const { modelo, uids } = conBloques(dos);
  const h = controlador(modelo);
  h.sel.elegir({ tipo: 'pieza', pieza: uids[0]! });
  h.sel.abrirHerramienta('modelar');
  return { modelo, uids, ...h };
}

describe('Pestañas de Modelar (BL-P9: Forma · Malla · Pincel · Caja)', () => {
  it('un Bloque tiene las 4 pestañas y Malla abre la hoja de F11', () => {
    const { c } = abierto();
    expect(c.pestanasHoja()).toEqual(['dibujar', 'forma', 'malla', 'pincel', 'caja']);
    expect(c.elegirPestanaF11('malla')).toEqual({ ok: true });
    expect(c.pestanaF11).toBe('malla');
    const e = c.estadoHojaF11()!;
    expect(e.pest).toBe('malla');
    expect(e.pestanas).toEqual(['dibujar', 'forma', 'malla', 'pincel', 'caja']);
    expect(e.cifras?.volumenM3).toBeCloseTo(0.125, 6);
    expect(e.operaciones.map((o) => o.id)).toEqual(['hueco', 'extruir', 'barrer', 'bisel', 'bucle', 'subdividir', 'cuchilla', 'dibujarCara']);
  });
  it('Forma cierra la hoja de F11 (vuelve la de F9)', () => {
    const { c } = abierto();
    c.elegirPestanaF11('malla');
    c.elegirPestanaF11('forma');
    expect(c.pestanaF11).toBeNull();
    expect(c.estadoHojaF11()).toBeNull();
  });
  it('sin Modelar abierto, Malla no se abre y dice por qué', () => {
    const { modelo, uids } = conBloques();
    const h = controlador(modelo);
    h.sel.elegir({ tipo: 'pieza', pieza: uids[0]! });
    expect(h.c.elegirPestanaF11('malla').ok).toBe(false);
    expect(h.avisos.at(-1)).toMatch(/Modelar/);
  });
});

describe('Malla: operaciones con vista previa en mm (criterio 14)', () => {
  it('Hueco de 100 mm en la cara de arriba: la previa dice cuánto baja el volumen, Aplicar es un paso de deshacer y avisa una vez', () => {
    const { c, modelo, uids } = abierto();
    expect(c.abrirOperacionF11('hueco')).toEqual({ ok: true });
    const e = c.estadoHojaF11()!;
    expect(e.op?.op).toBe('hueco');
    expect(e.op?.objetivo).toMatch(/arriba/i);
    expect(e.op?.campos.find((x) => x.id === 'hondo')?.valor).toBe(100);
    expect(e.op?.motivo).toBeNull();
    expect(e.op!.despues!.volumenM3!).toBeLessThan(e.cifras!.volumenM3!);
    expect(c.aplicarOperacionF11()).toEqual({ ok: true });
    const p = pieza(modelo, uids[0]!);
    expect(p.malla).toBeDefined();
    expect(c.estadoHojaF11()!.aviso).toBe(AVISO_UNA_VEZ_MALLA);
    // Otra operación sobre la misma pieza: el aviso no se repite.
    c.abrirOperacionF11('bisel');
    // La vuelta de arriba tras el hueco es el marco de 100 mm: el bisel llega hasta 49 mm (el motivo lo dice), 40 mm cabe.
    expect(c.estadoHojaF11()!.op?.motivo).toMatch(/49 mm/);
    c.campoOperacionF11('ancho', 40);
    expect(c.aplicarOperacionF11().ok).toBe(true);
    expect(c.estadoHojaF11()!.aviso).toBeNull();
    modelo.deshacer();
    modelo.deshacer();
    expect(pieza(modelo, uids[0]!).malla).toBeUndefined();
  });
  it('un campo que no cabe (hueco de 600 mm en un Bloque de 500) da el motivo, marca el campo y no aplica', () => {
    const { c, modelo, uids } = abierto();
    c.abrirOperacionF11('hueco');
    c.campoOperacionF11('hondo', 600);
    const e = c.estadoHojaF11()!;
    expect(e.op?.motivo).toBeTruthy();
    expect(e.op?.campos.find((x) => x.id === 'hondo')?.malo).toBe(true);
    expect(c.aplicarOperacionF11().ok).toBe(false);
    expect(pieza(modelo, uids[0]!).malla).toBeUndefined();
    expect(c.estadoHojaF11()!.error).toMatch(/No se aplicó/);
  });
  it('Esc cierra la operación sin tocar la pieza; Enter la aplica', () => {
    const { c, modelo, uids } = abierto();
    c.abrirOperacionF11('extruir');
    expect(c.subirNivel()).toBe(true);
    expect(c.estadoHojaF11()!.op).toBeNull();
    c.abrirOperacionF11('extruir');
    expect(c.teclas({ pulsados: { colocar: true } } as never)).toBe(true);
    expect(pieza(modelo, uids[0]!).malla).toBeDefined();
  });
  it('la barra por clase abre la operación (Hueco, Bisel; «Toda la vuelta» es Bisel por arista)', () => {
    const { c } = abierto();
    expect(c.accion('hueco')).toEqual({ ok: true });
    expect(c.estadoHojaF11()!.op?.op).toBe('hueco');
    expect(c.accion('todaLaVuelta')).toEqual({ ok: true });
    expect(c.estadoHojaF11()!.op?.op).toBe('bisel');
    expect(c.claseSubelementoF11).toBe('arista');
    expect(c.accion('quitar')).toBeNull();
  });
});

describe('Combinar (2 piezas, criterio 13)', () => {
  it('con dos Bloques elegidos la barra ofrece Combinar; Restar quita la herramienta en un paso de deshacer', () => {
    const { modelo, uids } = conBloques(true);
    const h = controlador(modelo);
    h.sel.elegir({ tipo: 'varias', piezas: [uids[0]!, uids[1]!] });
    const [a] = h.c.accionesBarraF11();
    expect(a).toMatchObject({ id: 'combinar', disponible: true });
    expect(h.c.accion('combinar')).toEqual({ ok: true });
    const e = h.c.estadoHojaF11()!;
    expect(e.combinar?.tipo).toBe('restar');
    expect(e.combinar?.motivo).toBeNull();
    expect(e.combinar!.despues!.volumenM3!).toBeLessThan(0.125);
    expect(h.c.aplicarCombinarF11().ok).toBe(true);
    expect(modelo.grafo.piezas.map((p) => p.uid)).toEqual([uids[0]]);
    expect(h.sel.seleccion).toEqual({ tipo: 'pieza', pieza: uids[0] });
    modelo.deshacer();
    expect(modelo.grafo.piezas).toHaveLength(2);
  });
  it('con una sola pieza no hay Combinar en la barra', () => {
    const { modelo, uids } = conBloques();
    const h = controlador(modelo);
    h.sel.elegir({ tipo: 'pieza', pieza: uids[0]! });
    expect(h.c.accionesBarraF11().filter((a) => a.lugar === 'barra')).toEqual([]);
  });
});

describe('Caja de control (criterio 16)', () => {
  it('al abrirla sobre un Bloque de 8 esquinas lo afina una vez; mover un punto 250 mm y Aplicar deforma la malla en un paso', () => {
    const { c, modelo, uids } = abierto();
    expect(c.elegirPestanaF11('caja')).toEqual({ ok: true });
    const e = c.estadoHojaF11()!;
    expect(e.caja?.afinada).toMatch(/12 → 48 triángulos/);
    expect(e.caja?.n).toBe(3);
    expect(c.gizmoTapado()).toBe(true);
    c.elegirPuntoCajaF11(26);
    c.moverPuntoCajaF11(1, 250);
    expect(c.estadoHojaF11()!.caja?.lectura).toMatch(/250/);
    expect(c.aplicarCajaF11()).toEqual({ ok: true });
    const p = pieza(modelo, uids[0]!);
    expect(p.malla).toBeDefined();
    expect(Math.max(...p.malla!.vertices.map((v) => v.p[1]))).toBeGreaterThan(250);
    modelo.deshacer();
    expect(pieza(modelo, uids[0]!).malla).toBeUndefined();
  });
  it('Puntos por lado cambia de 3 a 4 y las flechas mueven el punto de a 10 mm', () => {
    const { c } = abierto();
    c.elegirPestanaF11('caja');
    c.puntosCajaF11(4);
    expect(c.estadoHojaF11()!.caja?.n).toBe(4);
    expect(c.teclas({ pulsados: { asaSiguiente: true } } as never)).toBe(true);
    expect(c.teclas({ pulsados: { gizmoArriba: true } } as never)).toBe(true);
    expect(c.estadoHojaF11()!.caja?.lectura).toMatch(/10 mm/);
    expect(c.subirNivel()).toBe(true);
  });
});

describe('Pincel (criterio 17)', () => {
  it('radio y fuerza se acotan, ] [ cambian el radio, el gizmo se tapa y Afinar pide un toque antes', () => {
    const { c } = abierto();
    c.elegirPestanaF11('pincel');
    c.ajustarPincelF11(5, 3);
    let p = c.estadoHojaF11()!.pincel!;
    expect([p.radioMm, p.fuerza]).toEqual([10, 1]);
    c.teclas({ pulsados: { siguientePunto: true } } as never);
    expect(c.estadoHojaF11()!.pincel!.radioMm).toBe(20);
    expect(c.gizmoTapado()).toBe(true);
    p = c.estadoHojaF11()!.pincel!;
    expect(p.ofreceAfinar).toBe(true);
    expect(c.afinarF11().ok).toBe(false);
    expect(c.estadoHojaF11()!.error).toMatch(/Pinta una vez/);
  });
  it('soltar sin trazo no hace nada (dedo fuera o foco perdido)', () => {
    const { c } = abierto();
    c.elegirPestanaF11('pincel');
    expect(c.punteroF11('cancelar', 0, 0)).toBe(false);
    c.soltarPunterosF11();
  });
});

describe('Con lo elegido en la pieza (BL-T11-SUBSEL)', async () => {
  const { aristasDeCara, caraDeArriba } = await import('../../../src/ui/modelar/operaciones');
  /** Un Bloque ya en malla (un Subdividir aplicado), Modelar abierto en Malla. */
  function enMalla() {
    const h = abierto();
    h.c.elegirPestanaF11('malla');
    h.c.abrirOperacionF11('subdividir');
    expect(h.c.aplicarOperacionF11().ok).toBe(true);
    const p = pieza(h.modelo, h.uids[0]!);
    return { ...h, p };
  }
  it('Cuchilla con 2 aristas opuestas de la cara de arriba corta por sus medios', () => {
    const { c, sel, p, modelo } = enMalla();
    const arriba = caraDeArriba(p.malla!)!;
    const [a, , b] = aristasDeCara(p.malla!, arriba);
    // BL-VR-9: sin aristas elegidas la Cuchilla sigue disponible (abre en modo Plano); con 2 aristas abre en Libre.
    expect(c.estadoHojaF11()!.operaciones.find((o) => o.id === 'cuchilla')?.disponible).toBe(true);
    expect(sel.elegirSubelemento(p.uid, 'arista', [a!, b!]).ok).toBe(true);
    expect(c.estadoHojaF11()!.operaciones.find((o) => o.id === 'cuchilla')?.disponible).toBe(true);
    c.abrirOperacionF11('cuchilla');
    const e = c.estadoHojaF11()!;
    expect(e.op?.plano?.modo).toBe('libre');
    expect(e.op?.motivo).toBeNull();
    const caras = p.malla!.caras.length;
    expect(c.aplicarOperacionF11().ok).toBe(true);
    expect(pieza(modelo, p.uid).malla!.caras.length).toBeGreaterThan(caras);
  });
  it('Dibujar cara pide 3 o 4 vértices; «Toda la vuelta» con una arista elige su vuelta y abre el Bisel', () => {
    const { c, sel, p } = enMalla();
    expect(c.estadoHojaF11()!.operaciones.find((o) => o.id === 'dibujarCara')?.motivo).toMatch(/3 o 4 vértices/);
    const arriba = caraDeArriba(p.malla!)!;
    const [a] = aristasDeCara(p.malla!, arriba);
    sel.elegirSubelemento(p.uid, 'arista', [a!]);
    expect(c.accion('todaLaVuelta')).toEqual({ ok: true });
    expect(sel.subelemento!.ids.length).toBeGreaterThan(1);
    expect(c.estadoHojaF11()!.op?.op).toBe('bisel');
    expect(c.estadoHojaF11()!.op?.objetivoElegido).toBe('sel');
  });
  it('la clase de la hoja (V · A · C) es la de la selección de subelementos', () => {
    const { c, sel } = enMalla();
    c.elegirClaseF11('vertice');
    expect(sel.claseSubelemento).toBe('vertice');
    sel.elegirClaseSubelemento('cara');
    expect(c.claseSubelementoF11).toBe('cara');
    expect(c.accion('quitarSubelemento')).toEqual({ ok: true });
  });
});
