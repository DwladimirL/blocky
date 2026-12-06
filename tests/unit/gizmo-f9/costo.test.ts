// BL-T9-GIZMO: disponer el gizmo cada cuadro no baja el paso de dibujo de forma visible (medido en Node; sin medir en el aparato).
import { describe, expect, it } from 'vitest';
import { disponerGizmo, firmaDibujo } from '../../../src/render/gizmo';
import { ejes, estado, VISOR_IPAD } from './comun';

describe('costo por cuadro', () => {
  it('proyectar los ejes, disponer las asas y firmar cuesta menos de 0,2 ms por cuadro (un cuadro a 120 Hz son 8,3 ms)', () => {
    const e = estado('G1');
    const marco = { izquierda: 0, arriba: 0, derecha: 1024, abajo: 1366 };
    for (let i = 0; i < 200; i++) firmaDibujo(disponerGizmo(e, ejes(VISOR_IPAD, i, 30), { x: 512, y: 683 }, 128, marco));
    const N = 2000;
    const t0 = performance.now();
    for (let i = 0; i < N; i++) firmaDibujo(disponerGizmo(e, ejes(VISOR_IPAD, i % 360, 30), { x: 512, y: 683 }, 128, marco));
    const msPorCuadro = (performance.now() - t0) / N;
    console.log(`[BL-T9-GIZMO] gizmo por cuadro en Node: ${msPorCuadro.toFixed(4)} ms (sin medir en el aparato)`);
    expect(msPorCuadro).toBeLessThan(0.2);
  });
});
