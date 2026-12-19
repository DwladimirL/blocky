// BL-T11-ASAS: lo común de las pruebas de las asas N y B y del Pincel con teclado: un Bloque, el controlador con una escena de mentira (una escena three
// para los dibujos y un raycast que da el punto que se pide), cómo se ven los ejes y el gesto del gizmo enganchado como en `src/arranque/gizmo.ts`.
import { Scene, Vector3 } from 'three';
import type { Vec3 } from '../../../src/contratos/comunes';
import type { EjeEnPantalla, EjeGizmo, IdAsa } from '../../../src/contratos/seleccion';
import { esAsaOperacion } from '../../../src/contratos/seleccion';
import type { MallaPieza } from '../../../src/contratos/malla';
import type { PestanaHerramienta } from '../../../src/contratos/seleccion';
import { EditorSeleccion } from '../../../src/editor/seleccion';
import { GestoGizmo, type EventoGestoGizmo } from '../../../src/entrada/entrada';
import type { Escena } from '../../../src/render/escena';
import { asaEnPunto, disponerGizmo } from '../../../src/render/gizmo';
import { ModelarF11 } from '../../../src/ui/modelar/controlador';
import type { ModeloVehiculo } from '../../../src/vehiculo/modelo';
import { conBloques, def, pieza } from '../hojas-f11/comun';

export { conBloques, def, pieza };

/** Cómo se ven los ejes del vehículo con la vista de ¾ del taller (px por m, y hacia arriba; profundidad + hacia el fondo). */
export const EJES: Record<EjeGizmo, EjeEnPantalla> = {
  x: { pantalla: [-70, -25], profundidad: 0.5 },
  y: { pantalla: [0, 90], profundidad: 0 },
  z: { pantalla: [60, -30], profundidad: -0.6 },
};
export const CENTRO = { x: 600, y: 400 };
export const RADIO_PX = 112;

/** El controlador con una escena de mentira: `toque` es el punto (m, marco del vehículo) y la normal que devuelve el raycast de la escena. */
export function controladorConEscena(modelo: ModeloVehiculo, espejo = false) {
  const sel = new EditorSeleccion(modelo, def);
  const avisos: string[] = [];
  const toque: { uid: string; punto: Vec3; normal: Vec3 } = { uid: '', punto: [0, 0, 0], normal: [0, 1, 0] };
  const escena = {
    scene: new Scene(),
    raycastPiezas: () => ({ pieza: toque.uid, punto: new Vector3(...toque.punto), normal: new Vector3(...toque.normal) }),
    rayoPantalla: () => ({ origen: [0, 10, 0] as Vec3, dir: [0, -1, 0] as Vec3 }),
    aPantalla: () => ({ x: 0, y: 0 }),
  } as unknown as Escena;
  const c = new ModelarF11({
    sel,
    def,
    modelo,
    escena,
    espejo,
    sincronizarPanel: () => undefined,
    avisarNo: (motivo) => (avisos.push(motivo), { ok: false, motivo }),
    aviso: (t) => void avisos.push(t),
    elegirPestana: (p: PestanaHerramienta) => sel.elegirPestana(p),
    abrirHerramienta: (h) => sel.abrirHerramienta(h),
  });
  return { c, sel, avisos, toque };
}

/** Un Bloque elegido con Modelar abierto. */
export function abierto(espejo = false) {
  const { modelo, uids } = conBloques();
  const h = controladorConEscena(modelo, espejo);
  h.sel.elegir({ tipo: 'pieza', pieza: uids[0]! });
  h.sel.abrirHerramienta('modelar');
  return { modelo, uid: uids[0]!, ...h };
}

/**
 * El gesto del gizmo enganchado como en `src/arranque/gizmo.ts` (empezar → asa; mover/soltar → arrastrar; toque/cancelar → cancelar), con el asa bajo el
 * puntero que da el dibujo del gizmo (`disponerGizmo` + `asaEnPunto`) de lo que pide el controlador.
 */
export function gestoSobre(c: ModelarF11) {
  const dibujo = () => {
    const e = c.estadoGizmoAsaF11();
    return e ? disponerGizmo(e, EJES, CENTRO, RADIO_PX) : null;
  };
  const gesto = new GestoGizmo(
    (x, y) => asaEnPunto(dibujo(), x, y),
    (ev: EventoGestoGizmo) => {
      switch (ev.tipo) {
        case 'empezar':
          if (!esAsaOperacion(ev.asa) || !c.empezarAsaF11(ev.asa)) queueMicrotask(() => gesto.cancelar('puntero'));
          return;
        case 'mover':
        case 'soltar':
          c.arrastrarAsaF11(ev.dx, ev.dy, EJES);
          if (ev.tipo === 'soltar') c.soltarAsaF11();
          return;
        case 'toque':
        case 'cancelar':
          c.cancelarAsaF11();
          return;
      }
    },
  );
  /** Dónde está el asa en la pantalla. */
  const asa = (id: IdAsa) => dibujo()!.asas.find((a) => a.id === id)!;
  return { gesto, asa, dibujo };
}

/** La malla sin los convexos (que dependen de Rapier): para comparar dos caminos. */
export function forma(m: MallaPieza | undefined): Pick<MallaPieza, 'vertices' | 'caras'> | null {
  return m ? { vertices: m.vertices, caras: m.caras } : null;
}
