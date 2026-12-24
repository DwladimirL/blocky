// Nodo `render-escena` (F17, D-148): cómo se ve la mesa de detalle. Con la mesa abierta el mundo se esconde y queda un fondo liso y un tablero cuadrado con rayas cada 25 mm y
// cada 100 mm, a la medida de lo que se arma. Las piezas de afuera las esconde `Escena.aislarPiezas`. Los colores salen de los tokens.
import { Color, DoubleSide, GridHelper, Group, LineBasicMaterial, LineLoop, LineSegments, Mesh, MeshStandardMaterial, PlaneGeometry, BufferGeometry, Float32BufferAttribute, type Box3, type Object3D, type Scene } from 'three';
import type { Vec3 } from '../contratos/comunes';
import type { Escena } from './escena';

const FINO_M = 0.025;
const GRUESO_M = 0.1;
/** El lado más chico del tablero, en m. */
const LADO_MIN_M = 0.8;
const DE_APOYO: ReadonlySet<string> = new Set(['bl-fantasma__disco', 'bl-fantasma__anillo-normal']);
const ESCALA_APOYO = 0.25;
/** Hasta dónde se puede acercar la cámara, en m: una pieza de 25 mm llena la pantalla. */
const ACERCAR_M = 0.12;

/** El lado del tablero para lo que ocupa `caja` alrededor de `lugar`: tres veces su medida, en pasos de 200 mm. Pura. */
export function ladoDeMesa(caja: Box3, lugar: Vec3): number {
  if (caja.isEmpty()) return LADO_MIN_M;
  const lejos = Math.max(caja.max.x - lugar[0], lugar[0] - caja.min.x, caja.max.z - lugar[2], lugar[2] - caja.min.z);
  return Math.max(LADO_MIN_M, Math.ceil((lejos * 3) / GRUESO_M) * 2 * GRUESO_M);
}

/** Las rayas del tablero, de lado a lado, en pares de puntos (x, z) desde su centro: `finas` cada 25 mm sin las que caen en una gruesa. Pura. */
export function rayasDeMesa(lado: number): { finas: number[]; gruesas: number[] } {
  const r: { finas: number[]; gruesas: number[] } = { finas: [], gruesas: [] };
  const n = Math.round(lado / 2 / FINO_M);
  const cada = Math.round(GRUESO_M / FINO_M);
  for (let i = -n + 1; i < n; i++) {
    const t = i * FINO_M;
    (i % cada === 0 ? r.gruesas : r.finas).push(t, -lado / 2, t, lado / 2, -lado / 2, t, lado / 2, t);
  }
  return r;
}

const token = (nombre: string, respaldo: string): Color => new Color((typeof document === 'undefined' ? '' : getComputedStyle(document.documentElement).getPropertyValue(nombre).trim()) || respaldo);

const lineas = (xz: readonly number[], y: number): BufferGeometry => {
  const p: number[] = [];
  for (let i = 0; i < xz.length; i += 2) p.push(xz[i]!, y, xz[i + 1]!);
  return new BufferGeometry().setAttribute('position', new Float32BufferAttribute(p, 3));
};

/** Lo que es del mundo y no del taller: su grupo (el primero de la escena), las rejillas y la flecha del frente, que va justo detrás de ellas. */
function delMundo(scene: Scene): Object3D[] {
  const mundo = scene.children.find((o) => o instanceof Group);
  const rejillas = scene.children.filter((o) => o instanceof GridHelper);
  const ultima = scene.children.indexOf(rejillas.at(-1)!);
  const flecha = ultima >= 0 ? scene.children[ultima + 1] : undefined;
  return [mundo, ...rejillas, flecha].filter((o): o is Object3D => !!o);
}

export class TableroMesa {
  private tablero: Group | null = null;
  private antes: { fondo: Scene['background']; acercar: number; mundo: [Object3D, boolean][] } | null = null;
  private lado = 0;

  constructor(private readonly escena: Escena) {}

  get abierta(): boolean {
    return this.antes !== null;
  }

  /** Pone el tablero bajo `lugar`, a la medida de `caja`; la primera vez esconde el mundo. */
  poner(lugar: Vec3, caja: Box3): void {
    const { scene, orbita } = this.escena;
    this.antes ??= { fondo: scene.background, acercar: orbita.minDistance, mundo: delMundo(scene).map((o) => [o, o.visible]) };
    scene.background = token('--surface-sunken', '#d7dbde');
    orbita.minDistance = ACERCAR_M;
    this.mantener();
    // Crece con lo que se arma y no se encoge mientras está abierta: el tablero no salta al quitar una pieza.
    const lado = Math.max(this.lado, ladoDeMesa(caja, lugar));
    if (!this.tablero || lado !== this.lado) {
      this.soltarTablero();
      this.lado = lado;
      this.tablero = this.dibujar(lado);
      scene.add(this.tablero);
    }
    // Medio milímetro abajo: la cara de la pieza que se apoya no parpadea con la del tablero.
    this.tablero.position.set(lugar[0], lugar[1] - 0.0005, lugar[2]);
  }

  /** En cada cuadro: el mundo sigue escondido aunque una vista exacta o el clima lo vuelvan a mostrar, y las marcas de apoyo van a la medida de lo chico. */
  mantener(): void {
    if (!this.antes) return;
    for (const [o] of this.antes.mundo) o.visible = false;
    // El disco y el anillo de la cara donde se apoya la pieza en la mano están hechos para bloques de 500 mm.
    for (const g of this.escena.scene.children) for (const o of g.children) if (DE_APOYO.has(o.name)) o.scale.setScalar(ESCALA_APOYO);
  }

  /** El tema cambió: los mismos colores, otra vez. */
  repintar(lugar: Vec3, caja: Box3): void {
    if (!this.abierta) return;
    this.soltarTablero();
    this.poner(lugar, caja);
  }

  quitar(): void {
    const a = this.antes;
    if (!a) return;
    this.antes = null;
    this.escena.scene.background = a.fondo;
    this.escena.orbita.minDistance = a.acercar;
    for (const [o, visible] of a.mundo) o.visible = visible;
    this.soltarTablero();
    this.lado = 0;
  }

  private dibujar(lado: number): Group {
    const g = new Group();
    g.name = 'bl-tablero-mesa';
    const piso = new Mesh(new PlaneGeometry(lado, lado), new MeshStandardMaterial({ color: token('--world-floor', '#cdd2cf'), roughness: 1, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }));
    piso.rotation.x = -Math.PI / 2;
    piso.receiveShadow = true;
    const { finas, gruesas } = rayasDeMesa(lado);
    const m = lado / 2;
    g.add(
      piso,
      new LineSegments(lineas(finas, 0.0001), new LineBasicMaterial({ color: token('--world-grid-minor', '#b4bcb7'), transparent: true, opacity: 0.7 })),
      new LineSegments(lineas(gruesas, 0.0002), new LineBasicMaterial({ color: token('--world-grid-major', '#8d9792') })),
      new LineLoop(lineas([-m, -m, m, -m, m, m, -m, m], 0.0003), new LineBasicMaterial({ color: token('--world-outline', '#1a2026') })),
    );
    return g;
  }

  private soltarTablero(): void {
    if (!this.tablero) return;
    this.tablero.removeFromParent();
    for (const o of this.tablero.children) {
      const malla = o as Mesh;
      malla.geometry.dispose();
      (malla.material as LineBasicMaterial).dispose();
    }
    this.tablero = null;
  }
}
