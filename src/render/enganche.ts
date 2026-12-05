// Nodo `render-escena` (F8, BL-T8-ENGANCHE): el dibujo de los enganches entre creaciones de la prueba (opción 4b). Cada enganche es una barra corta entre los extremos
// de las dos creaciones, en `--piece-mechanism`; desde el 80 % de lo que aguanta en `--diag-cerca`, y suelto en `--diag-pasado` (BL-P6 `TrenEnVia.md`). La pose sale de
// `SimulacionVehiculo.puntosEnganches()`; el armado de cada barra (`barraEnganche`) es puro y se prueba en Node. Colores de `src/estilo/tokens.css`.
import { BoxGeometry, Color, Group, Mesh, MeshLambertMaterial, Quaternion, Vector3, type Scene } from 'three';
import type { Vec3 } from '../contratos/comunes';
import type { EstadoEnganche } from '../contratos/rieles';
import { FRACCION_CERCA_ENGANCHE, usoEnganche } from '../rieles/enganche';

/** Grosor de la barra del enganche, en m. No es física: el enganche de la física es un punto en cada extremo. */
export const GROSOR_BARRA_ENGANCHE_M = 0.08;

/** Cómo se pinta un enganche: normal, cerca de lo que aguanta (≥ 80 %) o suelto. */
export type TonoEnganche = 'normal' | 'cerca' | 'suelto';

export function tonoEnganche(e: Pick<EstadoEnganche, 'estado' | 'fuerzaN' | 'fuerzaMaxN'>): TonoEnganche {
  if (e.estado === 'suelto') return 'suelto';
  return usoEnganche(e) >= FRACCION_CERCA_ENGANCHE ? 'cerca' : 'normal';
}

/** La barra entre dos extremos: su centro, su largo (al menos el grosor, para que se vea con los extremos juntos) y su giro (su eje Z va de `a` a `b`). Null si no se dibuja (esperando). */
export function barraEnganche(a: Vec3, b: Vec3, estado: EstadoEnganche['estado']): { centro: Vec3; largoM: number; giro: [number, number, number, number] } | null {
  if (estado === 'esperando') return null;
  const va = new Vector3(...a);
  const vb = new Vector3(...b);
  const d = vb.clone().sub(va);
  const largo = d.length();
  const q = largo > 1e-6 ? new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), d.clone().divideScalar(largo)) : new Quaternion();
  const c = va.add(vb).multiplyScalar(0.5);
  return { centro: [c.x, c.y, c.z], largoM: Math.max(largo, GROSOR_BARRA_ENGANCHE_M), giro: [q.x, q.y, q.z, q.w] };
}

/** Dónde poner el chip de la fuerza de un enganche, en m: bajo la vía no se ve en la cámara de seguir; va sobre la barra, un poco arriba. */
export function puntoChipEnganche(a: Vec3, b: Vec3): Vec3 {
  return [(a[0] + b[0]) / 2, Math.max(a[1], b[1]) + 0.45, (a[2] + b[2]) / 2];
}

function token(nombre: string, porDefecto: string): string {
  if (typeof document === 'undefined') return porDefecto;
  const v = getComputedStyle(document.documentElement).getPropertyValue(nombre).trim();
  return v || porDefecto;
}

/** Los enganches en la escena. Se cuelga de `escena.scene` al empezar una prueba con convoy y se quita al salir; no toca nada más de la escena. */
export class DibujoEnganches {
  readonly grupo = new Group();
  private barras = new Map<string, Mesh>();
  private readonly materiales: Record<TonoEnganche, MeshLambertMaterial>;

  constructor(private readonly scene: Scene) {
    this.materiales = {
      normal: new MeshLambertMaterial({ color: new Color(token('--piece-mechanism', '#5b4fc4')) }),
      cerca: new MeshLambertMaterial({ color: new Color(token('--diag-cerca', '#f2b705')) }),
      suelto: new MeshLambertMaterial({ color: new Color(token('--diag-pasado', '#e0412f')) }),
    };
    this.grupo.name = 'enganches';
    scene.add(this.grupo);
  }

  /** Pone cada barra donde están sus extremos en este cuadro, con el color de su estado. */
  actualizar(puntos: readonly { id: string; a: Vec3; b: Vec3; estado: EstadoEnganche }[]): void {
    const vistos = new Set<string>();
    for (const p of puntos) {
      const barra = barraEnganche(p.a, p.b, p.estado.estado);
      let malla = this.barras.get(p.id);
      if (!barra) {
        if (malla) malla.visible = false;
        continue;
      }
      if (!malla) {
        malla = new Mesh(new BoxGeometry(GROSOR_BARRA_ENGANCHE_M, GROSOR_BARRA_ENGANCHE_M, 1), this.materiales.normal);
        malla.name = `enganche-${p.id}`;
        this.barras.set(p.id, malla);
        this.grupo.add(malla);
      }
      vistos.add(p.id);
      malla.visible = true;
      malla.material = this.materiales[tonoEnganche(p.estado)];
      malla.position.set(...barra.centro);
      malla.quaternion.set(...barra.giro);
      malla.scale.set(1, 1, barra.largoM);
    }
    for (const [id, m] of this.barras) if (!vistos.has(id) && !puntos.some((p) => p.id === id)) m.visible = false;
  }

  /** Quita los enganches de la escena (al salir de la prueba). */
  quitar(): void {
    this.scene.remove(this.grupo);
    for (const m of this.barras.values()) m.geometry.dispose();
    for (const m of Object.values(this.materiales)) m.dispose();
    this.barras.clear();
  }
}
