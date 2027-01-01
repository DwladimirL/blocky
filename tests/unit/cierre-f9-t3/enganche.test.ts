// F9 · BL-T9-T3-CIERRE: lo que el cierre de la tanda 3 cambió fuera de `main.ts` y que se puede probar sin pantalla.
import { readFileSync } from 'node:fs';
import { fuenteDe } from '../partir/fuente';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { bielaManivela } from '../../../src/editor/ejemplos-mecanismos';
import { HerramientaUnir } from '../../../src/editor/herramienta-unir';
import * as taller from '../../../src/editor/taller';
import { BOTONES } from '../../../src/contratos/entrada';
import { def } from '../taller-f9/ayuda';

describe('cierre de la tanda 3 de F9', () => {
  it('Unir sabe si ya tiene base: Conectar abierto desde una pieza une con la siguiente pieza tocada (D en 4 pasos)', () => {
    const g = bielaManivela(def);
    const u = new HerramientaUnir();
    expect(u.tieneBase).toBe(false);
    u.tocar(g, def, { pieza: 'b1', punto: new Vector3(0, 0.5, 0), normal: new Vector3(0, 1, 0) });
    expect(u.tieneBase).toBe(true);
    u.reiniciar();
    expect(u.tieneBase).toBe(false);
  });

  it('el `type Herramienta` viejo ya no sale del taller: fuera se ve la pieza en la mano y el taller unificado', () => {
    const fuente = fuenteDe('src/editor/taller.ts');
    expect(fuente).not.toMatch(/export type Herramienta\b/);
    expect(fuente).toMatch(/export type PiezaEnMano\b/);
    // Mover y Quitar dejaron de ser hojas: el gizmo mueve y Quitar es una acción de la barra.
    expect(fuente).not.toMatch(/tipo: 'mover'|tipo: 'quitar'/);
    expect(typeof taller.herramientaViejaDe).toBe('function');
  });

  it('main.ts engancha la barra, el gizmo, su gesto y `subirNivel`', () => {
    const main = fuenteDe('src/main.ts') + readFileSync('src/perezoso/via.ts', 'utf8');
    for (const f of ['taller.aplicarAccion(id)', 'taller.renombrarElegida(nombre)', 'ui.mostrarSeleccion(', 'ui.colocarBarra(', 'escena.mostrarGizmo(', 'entrada.fijarHaySeleccion(', 'conectarGestoGizmo(', 'taller.ponerProyeccionEjes(', 'a.pulsados.subirNivel', 'ui.mostrarSubirNivel(true)', 'EVENTO_PESTANA_HOJA', 'EVENTO_CERRAR_HOJA']) {
      expect(main, f).toContain(f);
    }
  });

  it('`subirNivel` existe como botón abstracto (Esc y «◀ Taller» pasan por la entrada)', () => {
    expect(BOTONES).toContain('subirNivel');
  });
});
