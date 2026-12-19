// BL-VR-15: el ✕ de la placa (`ctx-soltar`) suelta como Esc, un nivel por pulsación (subelemento → pieza → nada; grupo → nada), por el mismo botón
// abstracto `subirNivel` que la tecla. Se manejan dos talleres sin pantalla iguales: uno con Esc por el teclado, otro con el ✕; dan la misma secuencia.
import { describe, expect, it } from 'vitest';
import { soltarUnNivel } from '../../../src/arranque/interfaz';
import type { EditorSeleccion } from '../../../src/editor/seleccion';
import { EstadoEntrada } from '../../../src/entrada/entrada';
import { bloqueConMalla } from '../subsel-f11/ayuda';
import { fila } from '../taller-f9/ayuda';
import { readFileSync } from 'node:fs';

type Disparo = (e: EstadoEntrada) => void;
const esc: Disparo = (e) => {
  e.procesarTecla('Escape', true);
  e.procesarTecla('Escape', false);
};
const cruz: Disparo = (e) => soltarUnNivel(e, 'raton');

/** Pulsa hasta que no queda nada que soltar; cada cuadro el taller hace lo que hace el de verdad: `a.pulsados.subirNivel` → `subirNivel()`. */
function secuencia(sel: EditorSeleccion, disparo: Disparo): string[] {
  const e = new EstadoEntrada();
  e.alPulsarBoton = null;
  const pasos: string[] = [];
  let cuadro = 0;
  for (let i = 0; i < 8; i++) {
    e.fijarHaySeleccion(sel.seleccion.tipo !== 'nada');
    disparo(e);
    const a = e.leer(++cuadro);
    e.leer(++cuadro);
    expect(a.pulsados.subirNivel).toBe(true);
    const r = sel.subirNivel();
    pasos.push(`${r}:${sel.seleccionTaller.tipo}`);
    if (r === null) break;
  }
  return pasos;
}

describe('BL-VR-15 · ✕ suelta por niveles, como Esc', () => {
  it('subelemento → pieza → nada: la misma secuencia con Esc y con ✕', () => {
    const preparar = () => {
      const t = bloqueConMalla();
      expect(t.sel.elegirSubelemento(t.uid, 'cara', [10]).ok).toBe(true);
      return t.sel;
    };
    const conEsc = secuencia(preparar(), esc);
    const conCruz = secuencia(preparar(), cruz);
    expect(conEsc).toEqual(['subelemento:pieza', 'herramienta:pieza', 'seleccion:nada', 'null:nada']);
    expect(conCruz).toEqual(conEsc);
  });

  it('grupo → nada: la misma secuencia con Esc y con ✕ (no suelta todo de una vez cuando hay niveles)', () => {
    const preparar = () => {
      const f = fila();
      f.sel.elegir({ tipo: 'pieza', pieza: f.b2 });
      expect(f.sel.aplicarAccion('elegirLoUnido').ok).toBe(true);
      return f.sel;
    };
    const conEsc = secuencia(preparar(), esc);
    expect(conEsc).toEqual(['seleccion:nada', 'null:nada']);
    expect(secuencia(preparar(), cruz)).toEqual(conEsc);
  });

  it('el ✕ de la interfaz pasa por `soltarUnNivel` y ya no elige «nada» directo', () => {
    const fuente = readFileSync('src/arranque/interfaz.ts', 'utf8');
    expect(fuente).toMatch(/soltarSeleccion: \(\) => soltarUnNivel\(entrada,/);
    expect(fuente).not.toMatch(/soltarSeleccion: \(\) => void ctx\.taller\.sel\.elegir\(\{ tipo: 'nada' \}\)/);
  });
});
