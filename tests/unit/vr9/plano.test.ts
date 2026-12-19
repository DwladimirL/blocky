// BL-VR-9: el corte por plano (`src/catalogo/malla/operaciones/plano.ts`): por cada eje, inclinado, por cara y con línea; casos límite (no toca, se lo lleva
// todo, tangente a una cara, por un vértice); espejo; tope; y el tiempo con 3 072 triángulos.
import { describe, expect, it } from 'vitest';
import { mallaCaja } from '../../../src/contratos/ejemplos/malla';
import { triangulosDeMalla, validarMalla } from '../../../src/contratos/malla';
import {
  MOTIVOS_CORTE_PLANO,
  cortarPorPlano,
  cortarPorPlanoConEspejo,
  esPlanoCentral,
  planoPorCara,
  planoPorEje,
  planoPorLinea,
  reflejarPlanoX,
} from '../../../src/catalogo/malla/operaciones/plano';
import { cortarConLineaMalla } from '../../../src/ui/modelar/corte-plano';
import { esfera, medirMs, valida, volumenM3 } from './comun';

// Una caja de 1 000 × 500 × 500 mm centrada en el origen: 0,25 m³.
const caja = () => mallaCaja(1000, 500, 500);
const V = 0.25;

describe('corte por un eje', () => {
  it.each([
    ['x', 0, V / 2],
    ['x', 250, V * 0.75],
    ['y', 0, V / 2],
    ['y', 100, V * 0.7],
    ['z', -125, V / 4],
  ] as const)('eje %s a %i mm del centro deja lo de atrás de la flecha', (eje, dist, vol) => {
    const m = valida(cortarPorPlano(caja(), planoPorEje(caja(), eje, dist, 0)));
    expect(volumenM3(m)).toBeCloseTo(vol, 4);
    // Todo lo que queda está del lado opuesto a la normal (+eje).
    const k = { x: 0, y: 1, z: 2 }[eje];
    for (const v of m.vertices) expect(v.p[k]).toBeLessThanOrEqual(dist + 1);
  });
  it('Invertir quita el otro lado', () => {
    const m = valida(cortarPorPlano(caja(), planoPorEje(caja(), 'x', 250, 0, true)));
    expect(volumenM3(m)).toBeCloseTo(V / 4, 4);
    for (const v of m.vertices) expect(v.p[0]).toBeGreaterThanOrEqual(249);
  });
  it('inclinado 30° por el centro del eje Y: queda la mitad y la tapa sale inclinada', () => {
    const m = valida(cortarPorPlano(caja(), planoPorEje(caja(), 'y', 0, 30)));
    expect(volumenM3(m)).toBeCloseTo(V / 2, 3);
    const ys = new Set(m.vertices.map((v) => v.p[1]));
    expect(ys.size).toBeGreaterThan(2);
  });
  it('inclinado 45° sobre X en una esquina: quita un prisma triangular', () => {
    // Plano por (400, 0, 0) con normal (1, 1, 0)/√2 … la esquina de arriba a la izquierda.
    const p = planoPorEje(caja(), 'x', 400, 45);
    const m = valida(cortarPorPlano(caja(), p));
    expect(volumenM3(m)).toBeLessThan(V);
    expect(volumenM3(m)).toBeGreaterThan(V * 0.8);
  });
});

describe('corte por una cara', () => {
  it('la cara de arriba a 100 mm: quita una tajada de 100 mm', () => {
    const m0 = caja();
    const arriba = m0.caras.find((c) => c.v.every((id) => m0.vertices.find((v) => v.id === id)!.p[1] === 250))!;
    const m = valida(cortarPorPlano(m0, planoPorCara(m0, arriba.id, 100, 0)!));
    expect(volumenM3(m)).toBeCloseTo(V * 0.8, 4);
    expect(Math.max(...m.vertices.map((v) => v.p[1]))).toBe(150);
    // Invertir: queda solo la tajada.
    const t = valida(cortarPorPlano(m0, planoPorCara(m0, arriba.id, 100, 0, true)!));
    expect(volumenM3(t)).toBeCloseTo(V * 0.2, 4);
  });
  it('una cara que no existe da null', () => {
    expect(planoPorCara(caja(), 999, 100, 0)).toBeNull();
  });
});

describe('corte con una línea (regla de cortarConLinea)', () => {
  it('línea vertical vista de frente: el plano contiene la línea y la vista; se quita el lado chico', () => {
    // Vista de frente (+Z hacia la cámara), línea de (300, −400) a (300, 400) en X, Y.
    const pl = planoPorLinea([300, -400, 0], [300, 400, 0], [0, 0, 1])!;
    expect(Math.abs(pl.normal[0])).toBeCloseTo(1, 6);
    const r = cortarConLineaMalla(caja(), pl, false, (m, p) => cortarPorPlano(m, p));
    expect(volumenM3(valida(r.resultado))).toBeCloseTo(V * 0.8, 4);
    expect(r.pedido.normal[0]).toBeGreaterThan(0); // la flecha apunta al lado chico (+X)
    const inv = cortarConLineaMalla(caja(), pl, true, (m, p) => cortarPorPlano(m, p));
    expect(volumenM3(valida(inv.resultado))).toBeCloseTo(V * 0.2, 4);
  });
  it('línea en diagonal vista desde arriba', () => {
    const pl = planoPorLinea([-600, 0, -300], [600, 0, 300], [0, 1, 0])!;
    const r = cortarConLineaMalla(caja(), pl, false, (m, p) => cortarPorPlano(m, p));
    const m = valida(r.resultado);
    expect(volumenM3(m)).toBeGreaterThan(V / 2 - 1e-6);
    expect(volumenM3(m)).toBeLessThan(V);
  });
  it('solo cuenta lo que avanza de través a la vista: una línea a lo largo de la vista no da plano', () => {
    expect(planoPorLinea([0, 0, -400], [0, 5, 400], [0, 0, 1])).toBeNull();
  });
  it('una línea que no pasa por la pieza: «el plano no corta la pieza»', () => {
    const pl = planoPorLinea([900, -400, 0], [900, 400, 0], [0, 0, 1])!;
    const r = cortarConLineaMalla(caja(), pl, false, (m, p) => cortarPorPlano(m, p));
    expect(r.resultado.ok).toBe(false);
    expect(!r.resultado.ok && r.resultado.motivo).toBe(MOTIVOS_CORTE_PLANO.noCorta);
  });
});

describe('casos límite', () => {
  it('un plano que no toca la pieza', () => {
    const r = cortarPorPlano(caja(), planoPorEje(caja(), 'x', 800, 0));
    expect(r).toEqual({ ok: false, motivo: MOTIVOS_CORTE_PLANO.noCorta });
  });
  it('un plano que se la lleva toda', () => {
    const r = cortarPorPlano(caja(), planoPorEje(caja(), 'x', -800, 0));
    expect(r).toEqual({ ok: false, motivo: MOTIVOS_CORTE_PLANO.todo });
  });
  it('tangente a una cara: no corta (y con Invertir se lo llevaría todo)', () => {
    expect(cortarPorPlano(caja(), planoPorEje(caja(), 'y', 250, 0))).toEqual({ ok: false, motivo: MOTIVOS_CORTE_PLANO.noCorta });
    expect(cortarPorPlano(caja(), planoPorEje(caja(), 'y', 250, 0, true))).toEqual({ ok: false, motivo: MOTIVOS_CORTE_PLANO.todo });
  });
  it('por un vértice: un plano que solo roza la esquina no corta; uno que la mete 100 mm la recorta en tetraedro', () => {
    const esquina: [number, number, number] = [500, 250, 250];
    const n: [number, number, number] = [1, 1, 1];
    expect(cortarPorPlano(caja(), { puntoMm: esquina, normal: n })).toEqual({ ok: false, motivo: MOTIVOS_CORTE_PLANO.noCorta });
    const r = valida(cortarPorPlano(caja(), { puntoMm: [400, 250, 250], normal: n }));
    // Se quita un tetraedro de catetos 100 mm: 100³/6 mm³.
    expect(volumenM3(r)).toBeCloseTo(V - 1e6 / 6 / 1e9, 5);
    // Y un plano que pasa justo por vértices de la caja y corta (x − z = 250): la tapa los usa sin crear otros al lado.
    const d = valida(cortarPorPlano(caja(), { puntoMm: [500, 250, 250], normal: [1, 0, -1] }));
    expect(d.vertices.some((v) => v.p[0] === 500 && v.p[1] === 250 && v.p[2] === 250)).toBe(true);
    // Se quita un prisma triangular de catetos 500 mm (en X y Z) por 500 mm de alto.
    expect(volumenM3(d)).toBeCloseTo(V - ((500 * 500) / 2) * 500 / 1e9, 5);
  });
  it('sin dirección: motivo en palabras', () => {
    expect(cortarPorPlano(caja(), { puntoMm: [0, 0, 0], normal: [0, 0, 0] })).toEqual({ ok: false, motivo: MOTIVOS_CORTE_PLANO.sinDireccion });
  });
  it('pasaría el tope de triángulos', () => {
    const r = cortarPorPlano(esfera(), planoPorEje(esfera(), 'x', 13, 17), { topeTriangulos: 100 });
    expect(r.ok).toBe(false);
    expect(!r.ok && r.motivo).toBe(MOTIVOS_CORTE_PLANO.tope);
  });
  it('la malla de entrada no cambia', () => {
    const m = caja();
    const copia = structuredClone(m);
    cortarPorPlano(m, planoPorEje(m, 'x', 0, 0));
    expect(m).toEqual(copia);
  });
  it('conserva los ids de lo que no cambió de lugar (D-101)', () => {
    const m0 = caja();
    const m = valida(cortarPorPlano(m0, planoPorEje(m0, 'x', 0, 0)));
    const quedan = m0.vertices.filter((v) => v.p[0] < 0);
    for (const v of quedan) expect(m.vertices.find((x) => x.id === v.id)?.p).toEqual(v.p);
    expect(m.siguienteId).toBeGreaterThan(m0.siguienteId);
  });
});

describe('espejo sobre sí misma (X = 0)', () => {
  it('un corte de un lado se repite reflejado del otro', () => {
    const p = planoPorEje(caja(), 'x', 300, 0);
    const m = valida(cortarPorPlanoConEspejo(caja(), p));
    expect(volumenM3(m)).toBeCloseTo(V * 0.6, 4);
    const xs = m.vertices.map((v) => v.p[0]);
    expect(Math.max(...xs)).toBe(300);
    expect(Math.min(...xs)).toBe(-300);
  });
  it('un corte simétrico (eje Y) no se repite', () => {
    const p = planoPorEje(caja(), 'y', 100, 0);
    expect(volumenM3(valida(cortarPorPlanoConEspejo(caja(), p)))).toBeCloseTo(V * 0.7, 4);
  });
  it('el plano X = 0 mismo no se refleja (si no, se llevaría todo)', () => {
    const p = planoPorEje(caja(), 'x', 0, 0);
    expect(esPlanoCentral(p)).toBe(true);
    expect(volumenM3(valida(cortarPorPlanoConEspejo(caja(), p)))).toBeCloseTo(V / 2, 4);
    expect(reflejarPlanoX(p).normal[0]).toBe(-1);
  });
});

describe('tiempo con 3 072 triángulos (el tope de la malla)', () => {
  it('cortar una esfera de 3 072 triángulos por un plano inclinado, medido', () => {
    const m = esfera();
    expect(triangulosDeMalla(m)).toBe(3072);
    const p = planoPorEje(m, 'x', 37, 20);
    const r = cortarPorPlano(m, p, { topeTriangulos: 10_000 });
    const out = valida(r, 10_000);
    const corte = medirMs(() => cortarPorPlano(m, p, { topeTriangulos: 10_000 }));
    const validar = medirMs(() => validarMalla(out, { topeTriangulos: 10_000 }));
    console.log('BL-VR-9 tiempo (ms, 3 072 triángulos):', JSON.stringify({ corte: Math.round(corte), validarMalla: Math.round(validar), triangulosDespues: triangulosDeMalla(out) }));
    expect(volumenM3(out, 10_000)).toBeLessThan(volumenM3(m, 10_000));
    expect(corte).toBeLessThan(5000);
  });
});
