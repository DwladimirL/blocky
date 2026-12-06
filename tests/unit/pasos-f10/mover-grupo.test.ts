// F10 · BL-T10-PASOS: lo unido y varias se mueven el paso elegido en «Más» · Mover de a, con las flechas del teclado y con el asa del gizmo; deshacer vuelve.
// Y la fila «Mover de a» de la barra (botones, campo libre, `aria-pressed`), sin sumar filas sueltas al menú.
import { describe, expect, it } from 'vitest';
import type { EjeEnPantalla, EjeGizmo } from '../../../src/contratos/seleccion';
import { accionesPara, acotarPasoMoverM } from '../../../src/contratos/seleccion';
import { SELECCION_BIELA_VARIAS_UNIR } from '../../../src/contratos/ejemplos';
import { EditorGizmo } from '../../../src/editor/gizmo';
import { seleccionDePiezas } from '../../../src/editor/seleccion';
import { bielaManivela } from '../../../src/editor/ejemplos-mecanismos';
import { htmlMenuGrupo, htmlMenuMas } from '../../../src/ui/barra-contextual';
import { def, pieza, poner, taller } from '../taller-f9/ayuda';

/** Vista desde la izquierda: +X a la derecha, +Y arriba, +Z hacia el fondo (100 px por m). */
const LADO: Record<EjeGizmo, EjeEnPantalla> = { x: { pantalla: [100, 0], profundidad: 0 }, y: { pantalla: [0, 100], profundidad: 0 }, z: { pantalla: [0, 0], profundidad: 1 } };

/** Dos bloques apilados elegidos como varias, con un gizmo que lee el paso de mover de `paso.m` (como el taller lo lee de su sesión). */
function apilados() {
  const t = taller();
  const b1 = poner(t.modelo, 'bloque');
  const b2 = poner(t.modelo, 'bloque', { pieza: b1, punto: 'y+' });
  const paso = { m: 0.5 };
  const gizmo = new EditorGizmo(t.modelo, def, t.sel, { pasoGrupoM: () => paso.m });
  t.sel.elegir(seleccionDePiezas([b1, b2]));
  return { ...t, b1, b2, paso, gizmo };
}

describe('pasos F10 · mover lo unido el paso elegido', () => {
  it('sin elegir nada, el paso es 0,5 m (la celda)', () => {
    const t = apilados();
    const x0 = pieza(t.modelo, t.b1).posicion[0];
    expect(t.gizmo.estado()!.pasoM).toBe(0.5);
    expect(t.gizmo.pulsar('gizmoDerecha', LADO)!.ok).toBe(true);
    expect(pieza(t.modelo, t.b1).posicion[0]).toBeCloseTo(x0 + 0.5, 6);
  });

  it('flechas: con 0,25 m y con 1,3 m libre, las dos piezas se mueven eso; deshacer vuelve un paso por movimiento', () => {
    const t = apilados();
    const [x1, x2] = [pieza(t.modelo, t.b1).posicion[0], pieza(t.modelo, t.b2).posicion[0]];
    t.paso.m = acotarPasoMoverM('0,25')!;
    expect(t.gizmo.estado()!.pasoM).toBe(0.25);
    t.gizmo.pulsar('gizmoDerecha', LADO);
    expect(pieza(t.modelo, t.b1).posicion[0]).toBeCloseTo(x1 + 0.25, 6);
    expect(pieza(t.modelo, t.b2).posicion[0]).toBeCloseTo(x2 + 0.25, 6);
    t.paso.m = acotarPasoMoverM('1,3')!;
    t.gizmo.pulsar('gizmoIzquierda', LADO);
    expect(pieza(t.modelo, t.b1).posicion[0]).toBeCloseTo(x1 + 0.25 - 1.3, 6);
    t.modelo.deshacer();
    expect(pieza(t.modelo, t.b1).posicion[0]).toBeCloseTo(x1 + 0.25, 6);
    t.modelo.deshacer();
    expect(pieza(t.modelo, t.b1).posicion[0]).toBeCloseTo(x1, 6);
    expect(pieza(t.modelo, t.b2).posicion[0]).toBeCloseTo(x2, 6);
  });

  it('asa: el arrastre va en pasos del paso elegido y dice la cantidad con unidad; soltar es un paso de deshacer', () => {
    const t = apilados();
    const z0 = pieza(t.modelo, t.b1).posicion[2];
    t.paso.m = 0.25;
    expect(t.gizmo.empezarArrastre('flechaZ')).toBe(true);
    t.gizmo.arrastrar(0.6);
    expect(t.gizmo.estado()!.arrastre!.cantidad).toBeCloseTo(0.5, 6);
    expect(t.gizmo.estado()!.lectura).toMatch(/\+0,5 m/);
    expect(t.gizmo.soltar().ok).toBe(true);
    expect(pieza(t.modelo, t.b1).posicion[2]).toBeCloseTo(z0 + 0.5, 6);
    t.paso.m = 1.3;
    t.gizmo.empezarArrastre('flechaZ');
    t.gizmo.arrastrar(1.0);
    expect(t.gizmo.estado()!.lectura).toMatch(/\+1,3 m/);
    t.gizmo.soltar();
    expect(pieza(t.modelo, t.b1).posicion[2]).toBeCloseTo(z0 + 1.8, 6);
    t.modelo.deshacer();
    expect(pieza(t.modelo, t.b1).posicion[2]).toBeCloseTo(z0 + 0.5, 6);
  });

  it('una pieza sola sigue en la grilla de 0,5 m aunque el paso del grupo sea otro', () => {
    const t = apilados();
    t.paso.m = 0.1;
    t.sel.elegir({ tipo: 'pieza', pieza: t.b1 });
    expect(t.gizmo.estado()!.pasoM).toBe(0.5);
  });
});

describe('pasos F10 · fila «Mover de a» de la barra', () => {
  const BIELA = bielaManivela(def);
  const acciones = accionesPara(SELECCION_BIELA_VARIAS_UNIR, BIELA, def);

  it('cuatro botones en m, el elegido con aria-pressed, y un campo libre decimal; sin valor libre el campo queda vacío', () => {
    const h = htmlMenuGrupo(15, 0.25, acciones);
    for (const m of [0.1, 0.25, 0.5, 1]) expect(h).toContain(`data-prueba="ctx-paso-mover-${m}"`);
    expect(h).toMatch(/data-prueba="ctx-paso-mover-0.25" aria-pressed="true"/);
    expect(h).toMatch(/data-prueba="ctx-paso-mover-0.5" aria-pressed="false"/);
    expect(h).toContain('>0,25 m<');
    expect(h).toMatch(/data-prueba="ctx-paso-mover-libre" value=""/);
    expect(h).toContain('inputmode="decimal"');
    expect(h).toContain('Mover de a');
  });

  it('con un valor libre, ningún botón marcado y el campo lo muestra con coma', () => {
    const h = htmlMenuGrupo(15, 1.3, acciones);
    expect(h).not.toContain('aria-pressed="true" aria-label="Mover');
    expect(h).toMatch(/data-prueba="ctx-paso-mover-libre" value="1,3"/);
  });

  it('por defecto marca 0,5 m', () => {
    expect(htmlMenuGrupo(15)).toMatch(/data-prueba="ctx-paso-mover-0.5" aria-pressed="true"/);
  });

  it('las filas de pasos no salen como filas de menú sueltas: el menú sigue con sus filas de antes', () => {
    const m = htmlMenuMas(acciones);
    for (const id of ['tamano', 'pasoGiro', 'pasoMover']) expect(m).not.toContain(`data-accion="${id}"`);
    expect(m).toContain('data-accion="encuadrar"');
  });

  it('Tamaño apagado (pieza faltante) deja sus botones con aria-disabled y el motivo', () => {
    const apagada = acciones.map((a) => (a.id === 'tamano' ? { ...a, disponible: false, motivo: 'Hay una pieza cuyo tipo ya no está en el catálogo.' } : a));
    const h = htmlMenuGrupo(15, 0.5, apagada);
    expect(h).toMatch(/data-prueba="ctx-tamano-2"[^>]*aria-disabled="true"/);
    expect(h).toContain('data-motivo="Hay una pieza');
  });
});
