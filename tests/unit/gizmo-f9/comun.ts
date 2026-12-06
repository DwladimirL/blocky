// Ayudas de las pruebas del gizmo de F9: estados G1–G4 y ejes de una cámara de ¾.
import { PerspectiveCamera, Vector3 } from 'three';
import type { EstadoGizmo, IdAsa, ObjetivoGizmo } from '../../../src/contratos/seleccion';
import { PASO_GIZMO_M, PASO_GIRO_GRADOS } from '../../../src/contratos/seleccion';
import { ejesDeCamara, type Visor } from '../../../src/render/gizmo';

export const FLECHAS: IdAsa[] = ['flechaX', 'flechaY', 'flechaZ'];
export const CUBOS: IdAsa[] = ['cuboX', 'cuboY', 'cuboZ'];
export const ANILLOS: IdAsa[] = ['anilloX', 'anilloY', 'anilloZ'];
export const ASAS_G: Record<'G1' | 'G2' | 'G3' | 'G4', { objetivo: ObjetivoGizmo; asas: IdAsa[] }> = {
  G1: { objetivo: 'pieza', asas: [...FLECHAS, ...CUBOS, ...ANILLOS, 'disco'] },
  G2: { objetivo: 'grupo', asas: [...FLECHAS, ...ANILLOS, 'disco'] },
  G3: { objetivo: 'colocar', asas: [...ANILLOS] },
  G4: { objetivo: 'punto', asas: [...FLECHAS, 'disco'] },
};

export function estado(g: keyof typeof ASAS_G, mas: Partial<EstadoGizmo> = {}): EstadoGizmo {
  return {
    ...ASAS_G[g],
    activa: null,
    modo: null,
    foco: null,
    pivote: { posicion: [0, 0.5, 0], orientacionGrados: [0, 0, 0] },
    pasoM: PASO_GIZMO_M,
    pasoGrados: PASO_GIRO_GRADOS,
    arrastre: null,
    lectura: null,
    ...mas,
  };
}

export const VISOR_IPAD: Visor = { izquierda: 0, arriba: 0, ancho: 1024, alto: 1366 };
export const VISOR_LAPTOP: Visor = { izquierda: 0, arriba: 0, ancho: 1280, alto: 800 };

/** Una cámara del taller que mira al pivote desde un rumbo y una altura (grados), a 5 m. */
export function camara(visor: Visor, rumboGrados: number, alturaGrados: number, pivote: [number, number, number] = [0, 0.5, 0]): PerspectiveCamera {
  const c = new PerspectiveCamera(50, visor.ancho / visor.alto, 0.02, 500);
  const r = (rumboGrados * Math.PI) / 180;
  const h = (alturaGrados * Math.PI) / 180;
  const p = new Vector3(...pivote);
  c.position.set(p.x + Math.sin(r) * Math.cos(h) * 5, p.y + Math.sin(h) * 5, p.z + Math.cos(r) * Math.cos(h) * 5);
  c.lookAt(p);
  c.updateMatrixWorld();
  return c;
}

export function ejes(visor: Visor, rumbo: number, altura: number) {
  return ejesDeCamara(camara(visor, rumbo, altura), visor, [0, 0.5, 0]);
}
