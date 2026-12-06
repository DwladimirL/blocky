// F9 · BL-T9-EDITOR: lo que ya existe no cambia. Un plano de F8 (la locomotora) carga, se elige, se mueve con el gizmo y Deshacer lo deja idéntico; la selección
// no va al plano (D-11) y elegir no cambia el grafo.
import { describe, expect, it } from 'vitest';
import { LOCOMOTORA_EJEMPLO } from '../../../src/contratos/ejemplos/rieles';
import { leerGrafo, serializarGrafo } from '../../../src/vehiculo/serializacion';
import { def, taller } from './ayuda';

describe('taller F9 · planos de antes', () => {
  it('la locomotora de F8 se carga y se edita igual; Deshacer la deja idéntica', () => {
    const t = taller();
    const l = leerGrafo(serializarGrafo(LOCOMOTORA_EJEMPLO), (x) => !!def(x));
    expect(l.ok).toBe(true);
    if (!l.ok) return;
    t.modelo.reemplazar(l.grafo);
    const texto = JSON.stringify(serializarGrafo(t.modelo.grafo));
    const uid = t.modelo.vista.piezas[0]!.uid;
    t.sel.tocarPieza(uid);
    t.sel.aplicarAccion('elegirLoUnido');
    t.sel.aplicarAccion('elegirMas');
    t.sel.subirNivel();
    // Elegir y abrir menús no toca el grafo.
    expect(JSON.stringify(serializarGrafo(t.modelo.grafo))).toBe(texto);
    t.gizmo.empezarArrastre('flechaY');
    t.gizmo.arrastrar(0.5);
    expect(t.gizmo.soltar().ok).toBe(true);
    expect(JSON.stringify(serializarGrafo(t.modelo.grafo))).not.toBe(texto);
    t.modelo.deshacer();
    expect(JSON.stringify(serializarGrafo(t.modelo.grafo))).toBe(texto);
    expect(texto).not.toMatch(/seleccion/);
  });
});
