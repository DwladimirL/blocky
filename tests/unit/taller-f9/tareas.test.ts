// F9 · BL-T9-EDITOR: las tareas clave del inventario (A–E de `entregas/BL-P7.md`) recorridas con la API del editor, con el resultado comprobado en el grafo.
// F (regla con una pieza) usa el editor de lógica, que F9 no cambia; G (probar y volver) es de `src/main.ts`: aquí solo que Esc sin nada elegido no toma la tecla.
import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../../../src/contratos/comunes';
import { candidataEnPunto, puntosLibres } from '../../../src/editor/candidata';
import { def, fila, pieza, poner, taller } from './ayuda';

describe('taller F9 · tareas clave por la API del editor', () => {
  it('A · colocar una pieza girada con los anillos del gizmo (G3)', () => {
    const t = taller();
    const b1 = poner(t.modelo, 'bloque');
    // La pieza en la mano: el taller da el fantasma y sabe girarlo; el gizmo solo ofrece los anillos.
    const giro: Vec3 = [0, 0, 0];
    const objetivo = puntosLibres(t.modelo.grafo, def).find((p) => p.pieza === b1 && p.id === 'y+')!;
    t.gizmo.ponerOpciones({
      colocando: () => ({ pivote: [0.25, 0.75, 0.25] }),
      girarColocar: (eje, grados) => void (giro[eje === 'x' ? 0 : eje === 'y' ? 1 : 2] += grados),
    });
    t.gizmo.empezarArrastre('anilloY');
    t.gizmo.arrastrar(44);
    t.gizmo.soltar();
    expect(giro).toEqual([0, 45, 0]);
    const c = candidataEnPunto(t.modelo.grafo, def, 'bloque', objetivo, giro)!;
    t.modelo.colocar(c.pieza, c.uniones, c.controles);
    const nueva = pieza(t.modelo, c.pieza.uid);
    expect(nueva.rotacion[1]).toBe(45);
    expect(t.modelo.vista.uniones.some((u) => u.a.pieza === c.pieza.uid || u.b.pieza === c.pieza.uid)).toBe(true);
  });

  it('B · mover y girar: tocar la pieza, arrastrar la flecha Z y R', () => {
    const t = taller();
    const b = poner(t.modelo, 'bloque');
    t.sel.tocarPieza(b);
    t.gizmo.empezarArrastre('flechaZ');
    t.gizmo.arrastrar(1);
    expect(t.gizmo.soltar().ok).toBe(true);
    t.gizmo.pulsar('rotar');
    const p = pieza(t.modelo, b);
    expect(p.posicion).toEqual([0.25, 0.25, 1.25]);
    expect(p.rotacion).toEqual([0, 15, 0]);
    // Dos pasos de deshacer: uno por gesto.
    t.modelo.deshacer();
    t.modelo.deshacer();
    expect(pieza(t.modelo, b).posicion).toEqual([0.25, 0.25, 0.25]);
  });

  it('C · esculpir un punto: Modelar · Puntos, elegir v6 y subirlo con la flecha Y', () => {
    const f = fila();
    f.sel.tocarPieza(f.b2);
    expect(f.sel.aplicarAccion('modelar').ok).toBe(true);
    expect(f.sel.elegirPestana('puntos').ok).toBe(true);
    f.sel.elegirPunto(f.b2, 'v6');
    f.gizmo.empezarArrastre('flechaY');
    f.gizmo.arrastrar(0.25);
    expect(f.gizmo.soltar().ok).toBe(true);
    const v6 = pieza(f.modelo, f.b2).esculpido!.puntos.find((p) => p.id === 'v6')!;
    expect(v6.posicion[1]).toBeCloseTo(0.5, 6);
    expect(f.sel.seleccion).toEqual({ tipo: 'punto', pieza: f.b2, punto: 'v6' });
  });

  it('D · unir con bisagra: elegir dos piezas que no se tocan, Unir, Bisagra y confirmar', () => {
    const f = fila();
    const brazo = poner(f.modelo, 'bloque', { pieza: f.b2, punto: 'y+' });
    // Se separa el brazo (sin unión) para que no se toque con b3 ni con b2: dos piezas sueltas que Unir junta.
    f.sel.tocarPieza(brazo);
    f.gizmo.pulsar('gizmoArriba');
    f.sel.tocarPieza(f.b2);
    expect(f.sel.aplicarAccion('elegirMas').ok).toBe(true);
    f.sel.tocarPieza(brazo);
    expect(f.sel.nombre()).toBe('2 piezas · no se tocan');
    const r = f.sel.aplicarAccion('unir');
    expect(r.ok, !r.ok ? r.motivo : '').toBe(true);
    expect([f.sel.herramienta, f.sel.pestana]).toEqual(['conectar', 'unir']);
    f.sel.unir.fijarTipo('bisagra');
    const c = f.sel.confirmarUnir();
    expect(c.ok, !c.ok ? c.motivo : '').toBe(true);
    expect(f.modelo.vista.uniones.some((u) => u.tipo === 'bisagra' && [u.a.pieza, u.b.pieza].sort().join() === [f.b2, brazo].sort().join())).toBe(true);
  });

  it('E · hacer un grupo: Elegir más con dos bloques que se tocan y Soldar; el gizmo los mueve juntos', () => {
    const f = fila();
    f.sel.tocarPieza(f.b1);
    f.sel.tocarPieza(f.b2, { sumar: true });
    expect(f.sel.acciones()[0]).toMatchObject({ id: 'soldar', disponible: true });
    expect(f.sel.aplicarAccion('soldar').ok).toBe(true);
    expect(pieza(f.modelo, f.b1).soldadura).toBe(pieza(f.modelo, f.b2).soldadura);
    // Lo unido ahora: el grupo soldado más lo que cuelga.
    f.sel.tocarPieza(f.b2);
    expect(f.sel.aplicarAccion('elegirLoUnido').ok).toBe(true);
    expect(f.sel.seleccion.tipo).toBe('grupo');
    f.gizmo.empezarArrastre('flechaY');
    f.gizmo.arrastrar(1);
    expect(f.gizmo.soltar().ok).toBe(true);
    for (const u of [f.b1, f.b2, f.b3, f.r]) expect(pieza(f.modelo, u).posicion[1]).toBeCloseTo(1.25, 6);
  });

  it('G · Esc sin nada elegido no toma la tecla (la prueba y el modo Vía la usan para volver)', () => {
    const f = fila();
    f.sel.tocarPieza(f.b1);
    expect(f.sel.subirNivel()).toBe('seleccion');
    expect(f.sel.subirNivel()).toBeNull();
    expect(f.gizmo.pulsar('subirNivel')).toBeNull();
  });
});
