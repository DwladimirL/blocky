// F9 · BL-T9-EDITOR: la lógica del gizmo (`src/editor/gizmo.ts`): EstadoGizmo por selección (G1–G4), arrastres en los pasos de D-49 con su lectura,
// un paso de deshacer al soltar, choque que vuelve todo atrás, estirar por una cara, teclado (flechas, Tab, R) y cancelar.
import { describe, expect, it, vi } from 'vitest';
import type { EjeEnPantalla, EjeGizmo } from '../../../src/contratos/seleccion';
import { asaPorId } from '../../../src/contratos/seleccion';
import { cantidadDePuntero, estirarPieza, LECTURA_TECLADO, pivoteDe } from '../../../src/editor/gizmo';
import { EditorGizmo } from '../../../src/editor/gizmo';
import { seleccionDePiezas } from '../../../src/editor/seleccion';
import { def, fila, pieza, poner, taller } from './ayuda';

/** La vista de ¾: +Z a la derecha, +Y arriba, +X hacia el fondo (100 px por m). */
const TRES_CUARTOS: Record<EjeGizmo, EjeEnPantalla> = { x: { pantalla: [30, 40], profundidad: 0.8 }, y: { pantalla: [0, 100], profundidad: 0 }, z: { pantalla: [100, -10], profundidad: -0.2 } };
/** Vista desde la izquierda: +X a la derecha, +Y arriba, +Z hacia el fondo. */
const LADO: Record<EjeGizmo, EjeEnPantalla> = { x: { pantalla: [100, 0], profundidad: 0 }, y: { pantalla: [0, 100], profundidad: 0 }, z: { pantalla: [0, 0], profundidad: 1 } };

describe('taller F9 · gizmo', () => {
  it('las asas y el estado según lo elegido (G1–G4) y el pivote en el centro', () => {
    const f = fila();
    expect(f.gizmo.estado()).toBeNull();
    f.sel.elegir({ tipo: 'pieza', pieza: f.b1 });
    const e = f.gizmo.estado()!;
    expect(e).toMatchObject({ objetivo: 'pieza', activa: null, modo: null, foco: null, pasoM: 0.5, pasoGrados: 15, arrastre: null, lectura: null });
    expect(e.asas).toHaveLength(10);
    expect(e.pivote.posicion).toEqual([0.25, 0.25, 0.25]);
    f.sel.elegir({ tipo: 'pieza', pieza: f.r });
    expect(f.gizmo.estado()!.asas).not.toContain('cuboX');
    f.sel.elegir(seleccionDePiezas([f.b2, f.b3]));
    const g = f.gizmo.estado()!;
    expect(g.objetivo).toBe('grupo');
    expect(g.pivote.posicion).toEqual([0.25, 0.25, 0.25]);
    f.sel.elegirPunto(f.b1, 'v0');
    expect(f.gizmo.estado()!).toMatchObject({ objetivo: 'punto', asas: ['flechaX', 'flechaY', 'flechaZ', 'disco'], pasoM: 0.125 });
    expect(pivoteDe(f.modelo.grafo, def, f.sel.seleccion)).toEqual([0, 0, 0]);
  });

  it('arrastrar la flecha Z: pasos de 0,5 m, lectura con unidad, fantasma, y un solo paso de deshacer al soltar', () => {
    const f = fila();
    const previa = vi.fn();
    f.gizmo.ponerOpciones({ alPrevia: previa });
    f.sel.elegir({ tipo: 'pieza', pieza: f.b2 });
    expect(f.gizmo.empezarArrastre('flechaZ')).toBe(true);
    f.gizmo.arrastrar(0.3);
    let e = f.gizmo.estado()!;
    expect(e.activa).toBe('flechaZ');
    expect(e.modo).toBe('mover');
    expect(e.arrastre).toEqual({ cantidad: 0.5, choca: false });
    expect(e.lectura).toBe('Adelante (Z) +0,5 m · 1 celda');
    expect(e.pivote.posicion[2]).toBeCloseTo(1.25, 6);
    expect(previa).toHaveBeenLastCalledWith(expect.objectContaining({ valida: true, piezas: [f.b2] }));
    f.gizmo.arrastrar(1.1);
    e = f.gizmo.estado()!;
    expect(e.lectura).toBe('Adelante (Z) +1 m · 2 celdas');
    // Durante el arrastre el grafo no cambia.
    expect(pieza(f.modelo, f.b2).posicion[2]).toBe(0.75);
    const r = f.gizmo.soltar();
    expect(r.ok).toBe(true);
    expect(pieza(f.modelo, f.b2).posicion[2]).toBeCloseTo(1.75, 6);
    expect(previa).toHaveBeenLastCalledWith(null);
    expect(f.gizmo.estado()!.arrastre).toBeNull();
    f.modelo.deshacer();
    expect(pieza(f.modelo, f.b2).posicion[2]).toBe(0.75);
  });

  it('si choca (E6) dice con qué y al soltar vuelve a donde estaba', () => {
    const f = fila();
    f.sel.elegir({ tipo: 'pieza', pieza: f.b2 });
    f.gizmo.empezarArrastre('flechaZ');
    f.gizmo.arrastrar(-0.5);
    const e = f.gizmo.estado()!;
    expect(e.arrastre).toEqual({ cantidad: -0.5, choca: true, motivo: 'Choca con «Bloque 1»' });
    expect(e.lectura).toBe('Atrás (Z) −0,5 m · 1 celda');
    const antes = f.modelo.vista;
    const r = f.gizmo.soltar();
    expect(r).toEqual({ ok: false, motivo: 'Choca con «Bloque 1»: vuelve a donde estaba.' });
    expect(f.modelo.vista).toBe(antes);
  });

  it('cancelar (dedo fuera del marco, foco perdido o Esc) no cambia nada', () => {
    const f = fila();
    f.sel.elegir({ tipo: 'pieza', pieza: f.b2 });
    f.gizmo.empezarArrastre('disco');
    f.gizmo.arrastrar([1.2, 0]);
    expect(f.gizmo.estado()!.lectura).toBe('Sobre el suelo: X +1 · Z +0 m');
    const antes = f.modelo.vista;
    expect(f.gizmo.pulsar('subirNivel')).toEqual({ ok: true });
    expect(f.gizmo.arrastrando).toBe(false);
    expect(f.modelo.vista).toBe(antes);
    expect(f.gizmo.cancelar()).toBe(false);
  });

  it('estirar por el cubo −Z: la cara de adelante queda quieta y la de atrás se aleja 0,5 m', () => {
    const t = taller();
    const b = poner(t.modelo, 'bloque');
    t.sel.elegir({ tipo: 'pieza', pieza: b });
    const adelante = pieza(t.modelo, b).posicion[2] + 0.25;
    t.gizmo.empezarArrastre('cuboZ');
    t.gizmo.arrastrar(0.5);
    expect(t.gizmo.estado()!.lectura).toBe('Largo en Z: 0,5 → 1 m');
    expect(t.gizmo.soltar().ok).toBe(true);
    const p = pieza(t.modelo, b);
    expect(p.parametros!.escala).toEqual([1, 1, 2]);
    expect(p.posicion[2] + 0.5).toBeCloseTo(adelante, 6);
    // Estirar no se ofrece en una rueda ni en un grupo.
    expect(estirarPieza(t.modelo.grafo, def, b, 'x', -1, -10).ok).toBe(false);
  });

  it('girar con el anillo: pasos de 15° en una pieza y el paso del grupo en un grupo', () => {
    const t = taller();
    const b = poner(t.modelo, 'bloque');
    t.sel.elegir({ tipo: 'pieza', pieza: b });
    t.gizmo.empezarArrastre('anilloY');
    t.gizmo.arrastrar(22);
    expect(t.gizmo.estado()!.lectura).toBe('Giro alrededor de Y: +15°');
    t.gizmo.soltar();
    expect(pieza(t.modelo, b).rotacion).toEqual([0, 15, 0]);
    const g = new EditorGizmo(t.modelo, def, t.sel, { pasoGiroGrupoGrados: () => 5 });
    const b2 = poner(t.modelo, 'bloque', { pieza: b, punto: 'y+' });
    t.sel.elegir(seleccionDePiezas([b, b2]));
    expect(g.estado()!.pasoGrados).toBe(5);
    g.empezarArrastre('anilloY');
    g.arrastrar(7);
    expect(g.estado()!.lectura).toBe('Giro alrededor de Y: +5°');
  });

  it('teclado: las flechas mueven por el eje que se ve, Alt estira, R gira, Tab recorre las asas', () => {
    const t = taller();
    const b = poner(t.modelo, 'bloque');
    t.sel.elegir({ tipo: 'pieza', pieza: b });
    const z0 = pieza(t.modelo, b).posicion[2];
    expect(t.gizmo.pulsar('gizmoDerecha', TRES_CUARTOS)!.ok).toBe(true);
    expect(pieza(t.modelo, b).posicion[2]).toBeCloseTo(z0 + 0.5, 6);
    t.gizmo.pulsar('gizmoDerecha', LADO);
    expect(pieza(t.modelo, b).posicion[0]).toBeCloseTo(0.75, 6);
    t.gizmo.pulsar('gizmoArriba');
    expect(pieza(t.modelo, b).posicion[1]).toBeCloseTo(0.75, 6);
    // Alt + ↑: estira hacia arriba (la cara de arriba se mueve, la de abajo queda).
    const abajo = pieza(t.modelo, b).posicion[1] - 0.25;
    expect(t.gizmo.pulsar('gizmoEstirarAlto')).toEqual({ ok: true, aviso: 'Alto en Y: 0,5 → 1 m' });
    expect(pieza(t.modelo, b).parametros!.escala[1]).toBe(2);
    expect(pieza(t.modelo, b).posicion[1] - 0.5).toBeCloseTo(abajo, 6);
    t.gizmo.pulsar('rotarX');
    expect(pieza(t.modelo, b).rotacion[0]).toBe(15);
    t.gizmo.pulsar('rotarInverso');
    expect(pieza(t.modelo, b).rotacion[0]).toBe(0);
    // Tab: el foco recorre las asas en orden y la placa E7 lo dice; con foco en un anillo, la flecha gira.
    expect(t.gizmo.pulsar('asaSiguiente')).toEqual({ ok: true });
    expect(t.gizmo.estado()!).toMatchObject({ foco: 'flechaX', lectura: LECTURA_TECLADO });
    t.gizmo.pulsar('asaAnterior');
    t.gizmo.pulsar('asaAnterior');
    expect(t.gizmo.estado()!.foco).toBe('anilloZ');
    t.gizmo.pulsar('gizmoDerecha');
    expect(pieza(t.modelo, b).rotacion[2]).toBe(15);
    expect(t.gizmo.pulsar('subirNivel')).toEqual({ ok: true });
    expect(t.gizmo.estado()!.foco).toBeNull();
    // Sin nada elegido el gizmo no toma las flechas (siguen siendo de la cámara).
    t.sel.elegir({ tipo: 'nada' });
    expect(t.gizmo.pulsar('gizmoDerecha')).toBeNull();
  });

  it('un punto se mueve 0,125 m (Grilla) con su lectura; una rueda no se estira con Alt', () => {
    const f = fila();
    f.sel.elegirPunto(f.b2, 'v7');
    f.gizmo.empezarArrastre('flechaY');
    f.gizmo.arrastrar(0.1);
    expect(f.gizmo.estado()!.lectura).toBe('Punto v7 · Y +0,125 m');
    expect(f.gizmo.soltar().ok).toBe(true);
    const v7 = pieza(f.modelo, f.b2).esculpido!.puntos.find((p) => p.id === 'v7')!;
    expect(v7.posicion[1]).toBeCloseTo(0.375, 6);
    f.sel.elegir({ tipo: 'pieza', pieza: f.r });
    const r = f.gizmo.pulsar('gizmoEstirarAncho')!;
    expect(r.ok).toBe(false);
    expect(!r.ok && r.motivo).toMatch(/no se estira/);
  });

  it('colocar (G3): solo los anillos, que giran el fantasma en vivo y vuelven al cancelar', () => {
    const t = taller();
    const giros: [EjeGizmo, number][] = [];
    t.gizmo.ponerOpciones({ colocando: () => ({ pivote: [0, 0.25, 0] }), girarColocar: (e, g) => giros.push([e, g]) });
    const e = t.gizmo.estado()!;
    expect(e.objetivo).toBe('colocar');
    expect(e.asas).toEqual(['anilloX', 'anilloY', 'anilloZ']);
    t.gizmo.empezarArrastre('anilloY');
    t.gizmo.arrastrar(31);
    t.gizmo.cancelar();
    expect(giros).toEqual([['y', 30], ['y', -30]]);
    t.gizmo.pulsar('rotarY');
    expect(giros.at(-1)).toEqual(['y', 15]);
  });

  it('del puntero a metros y grados con la proyección de los ejes', () => {
    expect(cantidadDePuntero(asaPorId('flechaY'), TRES_CUARTOS, 0, -50)).toBeCloseTo(0.5, 6);
    expect(cantidadDePuntero(asaPorId('cuboX'), LADO, -100, 0)).toBeCloseTo(1, 6);
    const [x, z] = cantidadDePuntero(asaPorId('disco'), TRES_CUARTOS, 100, 10) as [number, number];
    expect(x).toBeCloseTo(0, 6);
    expect(z).toBeCloseTo(1, 6);
    // Un cuarto de vuelta antihorario alrededor de Z, que mira a la cámara: +90°.
    expect(cantidadDePuntero(asaPorId('anilloZ'), TRES_CUARTOS, -100, -100, { desde: [200, 100], pivote: [100, 100] })).toBeCloseTo(90, 6);
  });
});
