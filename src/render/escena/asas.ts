// `src/render/escena/` · el gizmo del taller (F9): lo dispone y lo pinta en cada cuadro.
import { Vector3 } from 'three';
import type { Vec3 } from '../../contratos/comunes';
import type { EjeEnPantalla, EjeGizmo, EstadoGizmo, IdAsa } from '../../contratos/seleccion';
import { asaEnPunto, disponerGizmo, ejesDeCamara, radioGizmoPx, type DibujoGizmo, type Marco } from '../gizmo';
import { EscenaCamaraTaller } from './camara-taller';

export abstract class EscenaAsas extends EscenaCamaraTaller {
  // ——— Gizmo (F9) ———

  /** Lo que el editor quiere ver del gizmo (null: sin selección, no hay gizmo). Se dibuja en el próximo `dibujar()`, solo en el taller. */
  mostrarGizmo(estado: EstadoGizmo | null): void {
    this.estadoGizmo = estado;
    if (!estado) {
      this.dibujoGizmo = null;
      this.capaGizmo?.pintar(null);
    }
  }

  /** Radio con el dedo (`--gizmo-r-tactil`) o con ratón (`--gizmo-r`). */
  fijarPunteroGizmo(tactil: boolean): void {
    this.punteroTactil = tactil;
  }

  /** El asa del gizmo bajo el puntero (coordenadas del cliente), o null: la entrada lo usa para decidir entre transformar y orbitar. */
  asaBajo(x: number, y: number): IdAsa | null {
    return this.modo === 'taller' ? asaEnPunto(this.dibujoGizmo, x, y) : null;
  }

  /** El último dibujo del gizmo (centro, radio y dónde quedó cada asa), para las pruebas y la revisión en vivo; null sin gizmo. */
  get gizmoDibujado(): DibujoGizmo | null {
    return this.dibujoGizmo;
  }

  /**
   * Cómo se ven en pantalla los tres ejes del gizmo con la cámara del taller de ahora (`EjeEnPantalla`: px por m con y hacia arriba, y la profundidad,
   * + hacia el fondo). Es lo que el editor pasa a `ejesDeTeclado` para las flechas, y a `avanceEnEje` / `giroEnAnillo` al arrastrar.
   * `pivote` en m en el marco del vehículo; `orientacionGrados`, Euler XYZ de los ejes del gizmo (hoy [0, 0, 0]).
   */
  ejesEnPantalla(pivote: Vec3, orientacionGrados: Vec3 = [0, 0, 0]): Record<EjeGizmo, EjeEnPantalla> {
    const r = this.lienzo.getBoundingClientRect();
    return ejesDeCamara(this.camaraTaller, { izquierda: r.left, arriba: r.top, ancho: r.width, alto: r.height }, pivote, orientacionGrados);
  }

  /** La zona libre del lienzo (sin lo que tapan los paneles), en coordenadas del cliente. */
  protected marcoLibre(): Marco {
    const r = this.lienzo.getBoundingClientRect();
    const { arriba, abajo, izquierda, derecha } = this.reserva;
    return { izquierda: r.left + izquierda, arriba: r.top + arriba, derecha: r.right - derecha, abajo: r.bottom - abajo };
  }

  /** Dispone y pinta el gizmo para este cuadro (solo en el taller y con algo elegido). */
  protected dibujarGizmo(): void {
    const t0 = performance.now();
    const e = this.estadoGizmo;
    if (!e || this.modo !== 'taller') {
      this.dibujoGizmo = null;
      this.capaGizmo?.pintar(null);
      this.tiempoGizmoMs = performance.now() - t0;
      return;
    }
    // Detrás de la cámara no se dibuja.
    const ndc = new Vector3(...e.pivote.posicion).project(this.camaraTaller);
    if (ndc.z > 1 || ndc.z < -1) {
      this.dibujoGizmo = null;
      this.capaGizmo?.pintar(null);
      this.tiempoGizmoMs = performance.now() - t0;
      return;
    }
    const centro = this.aPantalla(e.pivote.posicion);
    const libre = this.marcoLibre();
    const radio = radioGizmoPx(this.punteroTactil, centro, libre, this.radiosGizmo);
    this.dibujoGizmo = disponerGizmo(e, this.ejesEnPantalla(e.pivote.posicion, e.pivote.orientacionGrados), centro, radio, libre);
    this.capaGizmo?.pintar(this.dibujoGizmo);
    this.tiempoGizmoMs = performance.now() - t0;
  }
}
