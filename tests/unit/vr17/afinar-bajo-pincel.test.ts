// BL-VR-17 · D3 (`Pinceles.md` v1.1, PI1): el primer toque en una pieza gruesa afina solo bajo el pincel (más un anillo de vecinas), no la pieza entera.
import { describe, expect, it } from 'vitest';
import { aMalla } from '../../../src/catalogo/malla/nucleo/convertir';
import { triangulosDeMalla, validarMalla, type MallaPieza } from '../../../src/contratos/malla';
import { afinarBajoPincel, afinarPieza, carasTocadasPorPincel, conAnilloDeVecinas, empezarTrazo, SUBDIVIDIR_PINCEL } from '../../../src/editor/malla/pinceles';
import { conBloques, controlador, def, pieza } from '../hojas-f11/comun';

/** Antes de BL-VR-17 (medido por BL-F11-VIVO en 810fbb4): el primer toque en un Bloque lo dejaba en 2 368 triángulos de 3 072. */
const ANTES_TRIANGULOS = 2368;

function bloque() {
  const { modelo, uids } = conBloques();
  const m = (aMalla(pieza(modelo, uids[0]!), def('bloque')) as { ok: true; malla: MallaPieza }).malla;
  const arriba = Math.max(...m.vertices.map((v) => v.p[1]));
  return { modelo, uids, m, arriba };
}

describe('caras que toca el pincel', () => {
  it('en un Bloque de fábrica, el toque en medio de la cara de arriba toca esa cara aunque ningún vértice caiga en el radio', () => {
    const { m, arriba } = bloque();
    const tocadas = carasTocadasPorPincel(m, [0, arriba, 0], 60);
    expect(tocadas).toHaveLength(1);
    const anillo = conAnilloDeVecinas(m, tocadas);
    expect(anillo).toHaveLength(5); // la de arriba y las cuatro de los lados; la de abajo no
  });
});

describe('afinar bajo el pincel', () => {
  it('con un Bloque y radio 60 mm: muchos menos triángulos que antes, la malla es válida y la cara de abajo sigue siendo una sola', () => {
    const { m, arriba } = bloque();
    const r = afinarBajoPincel(m, [0, arriba, 0], 60, SUBDIVIDIR_PINCEL);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const t = triangulosDeMalla(r.malla);
    console.log(`BL-VR-17 · Bloque, radio 60 mm, toque arriba: 12 → ${t} triángulos (antes ${ANTES_TRIANGULOS})`);
    expect(t).toBeLessThan(ANTES_TRIANGULOS / 4);
    expect(validarMalla(r.malla).ok).toBe(true);
    const abajo = Math.min(...m.vertices.map((v) => v.p[1]));
    const enAbajo = (mm: MallaPieza) => {
      const pos = new Map(mm.vertices.map((v) => [v.id, v.p]));
      return mm.caras.filter((c) => c.v.every((id) => pos.get(id)![1] === abajo));
    };
    // Una sola cara, con sus cuatro esquinas (gana los puntos medios del borde de las vecinas partidas: así no hay grietas).
    expect(enAbajo(r.malla)).toHaveLength(1);
    expect(enAbajo(m)[0]!.v.every((id) => enAbajo(r.malla)[0]!.v.includes(id))).toBe(true);
  });
  it('lo fino queda cerca del toque: las caras partidas están a menos de la mitad del Bloque del punto', () => {
    const { m, arriba } = bloque();
    const r = afinarBajoPincel(m, [0, arriba, 0], 60, SUBDIVIDIR_PINCEL);
    if (!r.ok) throw new Error(r.motivo);
    const cerca = carasTocadasPorPincel(r.malla, [0, arriba, 0], 60);
    expect(cerca.length).toBeGreaterThan(4);
    const lejos = r.malla.caras.length - carasTocadasPorPincel(r.malla, [0, arriba, 0], 260).length;
    expect(lejos).toBeLessThan(r.malla.caras.length / 2);
  });
  it('en una esquina también afina solo ahí y la malla es válida', () => {
    const { m, arriba } = bloque();
    const x = Math.max(...m.vertices.map((v) => v.p[0])) - 20;
    const r = afinarBajoPincel(m, [x, arriba, 0], 60, SUBDIVIDIR_PINCEL);
    if (!r.ok) throw new Error(r.motivo);
    expect(triangulosDeMalla(r.malla)).toBeLessThan(ANTES_TRIANGULOS / 4);
    expect(validarMalla(r.malla).ok).toBe(true);
  });
  it('si no cabe en el tope, no se aplica y dice por qué con la cifra', () => {
    const { m, arriba } = bloque();
    const r = afinarBajoPincel(m, [0, arriba, 0], 60, SUBDIVIDIR_PINCEL, 100);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.motivo).toMatch(/^Afinar pasaría el tope: \d+ triángulos de 100$/);
  });
  it('sin subdividir, sigue el motivo de antes', () => {
    const { m, arriba } = bloque();
    expect(afinarBajoPincel(m, [0, arriba, 0], 60, null).ok).toBe(false);
  });
  it('afinarPieza con el punto usa lo mismo (un paso de deshacer)', () => {
    const { modelo, uids, arriba } = bloque();
    const r = afinarPieza(modelo.grafo, def, uids[0]!, { radioMm: 60, puntoMm: [0, arriba, 0] });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(triangulosDeMalla(r.grafo.piezas[0]!.malla!)).toBeLessThan(ANTES_TRIANGULOS / 4);
  });
});

describe('el primer toque en el taller (trazo que no movió nada)', () => {
  it('afina solo bajo el pincel y la lectura da la cifra', async () => {
    const { modelo, uids } = conBloques();
    const { c, sel } = controlador(modelo);
    sel.elegir({ tipo: 'pieza', pieza: uids[0]! });
    sel.abrirHerramienta('modelar');
    c.elegirPestanaF11('pincel');
    const r = empezarTrazo(modelo.grafo, def, uids[0]!, { tipo: 'empujar', radioMm: 60, fuerza: 0.5, espejo: false });
    if (!r.ok) throw new Error('no empezó');
    const { Scene } = await import('three');
    (c as unknown as { h: { escena: { scene: unknown } } }).h.escena.scene = new Scene();
    const m11 = (c as unknown as { m11: { trazo: unknown; ultimoToque: unknown; pincel: { radioMm: number } } }).m11;
    m11.pincel.radioMm = 60;
    m11.trazo = r.estado;
    const arriba = Math.max(...(aMalla(pieza(modelo, uids[0]!), def('bloque')) as { ok: true; malla: MallaPieza }).malla.vertices.map((v) => v.p[1]));
    m11.ultimoToque = { uid: uids[0]!, puntoMm: [0, arriba, 0] };
    c.soltarTrazoF11();
    const m = pieza(modelo, uids[0]!).malla!;
    expect(validarMalla(m).ok).toBe(true);
    const t = triangulosDeMalla(m);
    expect(t).toBeLessThan(ANTES_TRIANGULOS / 4);
    expect(c.estadoHojaF11()!.lectura).toBe(`Afinar · 12 → ${t} triángulos bajo el pincel: pinta otra vez`);
  });
});
