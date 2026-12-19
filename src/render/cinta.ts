// Nodo `render-escena` (F12, BL-T12-CINTA): el dibujo de la cinta transportadora según `diseno/contratos/Cinta.md`: bastidor `--piece-structure`, lona
// `--piece-wheel` arriba y chevrones `--accent` cada ≈ 1 celda que apuntan hacia donde corre (+Z = «Adelante») y se desplazan con la velocidad de la lona
// mientras se prueba. Quieta (sin `?f12`, D-108, estados C7/C8): lona oscurecida y chevrones `--world-grid-minor`, sin moverse. Sirve para la pieza del taller
// (medidas de su collider) y para el elemento `cinta` del mundo (sus `medidas`). Las cuentas del desplazamiento son puras y se prueban en Node.
import { BoxGeometry, BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Group, Mesh, MeshLambertMaterial } from 'three';
import type { Vec3 } from '../contratos/comunes';

/** Medidas del dibujo, en m. No son física. */
export const DIBUJO_CINTA = {
  /** Distancia entre chevrones a lo largo de la lona (≈ 1 celda de 0,5 m). */
  pasoChevronM: 0.5,
  /** Espesor de la lona sobre el bastidor. */
  espesorLonaM: 0.02,
  /** Margen del bastidor a cada costado de la lona. */
  margenBastidorM: 0.04,
  /** Largo (a lo largo de Z) y ancho de un chevrón, como fracción del ancho de la lona. */
  largoChevronM: 0.16,
  anchoChevron: 0.6,
  /** Grueso del trazo del chevrón. */
  trazoChevronM: 0.05,
  /** Cuánto se oscurece la lona quieta (0 = igual, 1 = negra). */
  oscurecerQuieta: 0.35,
} as const;

/**
 * Dónde va cada chevrón a lo largo de la lona (Z local, centrada en 0), desplazados `desplazamientoM` en el sentido de la lona y vueltos a entrar por el otro
 * extremo. Siempre `floor(largo / paso)` chevrones, todos dentro de la lona. Pura.
 */
export function posicionesChevrones(largoM: number, desplazamientoM: number, pasoM: number = DIBUJO_CINTA.pasoChevronM): number[] {
  if (!(largoM > 0) || !(pasoM > 0)) return [];
  const n = Math.max(1, Math.floor(largoM / pasoM));
  const paso = largoM / n;
  const d = ((desplazamientoM % paso) + paso) % paso;
  const r: number[] = [];
  for (let i = 0; i < n; i++) r.push(-largoM / 2 + ((i * paso + d + paso / 2) % largoM));
  return r.sort((a, b) => a - b);
}

/** Sentido de la lona para el dibujo y la interfaz. */
export type SentidoCinta = 'adelante' | 'atras';

/**
 * Los atributos de `.bl-cinta` (`Cinta.md`, clase → componente): `data-corre` si se prueba con `?f12` y la lona no está parada, `data-quieta` sin `?f12`, y
 * `data-sentido`. Pura: la interfaz los pone en su elemento.
 */
export function atributosCinta(velocidadMs: number, opciones: { quieta: boolean; probando: boolean }): Record<string, string> {
  const a: Record<string, string> = { 'data-sentido': velocidadMs < 0 ? 'atras' : 'adelante' };
  if (opciones.quieta) a['data-quieta'] = '';
  else if (opciones.probando && Math.abs(velocidadMs) > 0) a['data-corre'] = '';
  return a;
}

/** Un chevrón plano en el plano XZ, apuntando a +Z, centrado en el origen: dos trazos en «^» visto desde arriba. */
function geometriaChevron(anchoM: number): BufferGeometry {
  const l = DIBUJO_CINTA.largoChevronM;
  const t = DIBUJO_CINTA.trazoChevronM;
  const w = (anchoM * DIBUJO_CINTA.anchoChevron) / 2;
  const pos: number[] = [];
  // Cada brazo: un cuadrilátero de la punta (0, l/2) a la esquina (±w, −l/2), con grueso t a lo largo de Z.
  for (const lado of [1, -1]) {
    const a: Vec3 = [0, 0, l / 2];
    const b: Vec3 = [lado * w, 0, -l / 2];
    const c: Vec3 = [lado * w, 0, -l / 2 - t];
    const d: Vec3 = [0, 0, l / 2 - t];
    pos.push(...a, ...b, ...c, ...a, ...c, ...d);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

function token(nombre: string, porDefecto: string): string {
  if (typeof document === 'undefined') return porDefecto;
  const v = getComputedStyle(document.documentElement).getPropertyValue(nombre).trim();
  return v || porDefecto;
}

/**
 * El dibujo de una cinta: `grupo` va en la escena con la pose de la pieza o del elemento. `avanzar(dtS)` desplaza los chevrones con la velocidad de la lona
 * mientras corre; `ponerVelocidad` y `ponerQuieta` cambian el sentido y el aspecto. `liberar()` suelta geometrías y materiales.
 */
export class DibujoCinta {
  readonly grupo = new Group();
  private readonly chevrones: Mesh[] = [];
  private readonly matLona: MeshLambertMaterial;
  private readonly matBastidor: MeshLambertMaterial;
  private readonly matChevron: MeshLambertMaterial;
  private readonly geos: BufferGeometry[] = [];
  private readonly colorLona: Color;
  private desplazamientoM = 0;
  private velocidadMs: number;
  private quieta = false;
  private readonly largoM: number;
  private readonly yLonaM: number;

  /**
   * `sinBastidor` (BL-T12-ARREGLOS, pieza del vehículo): la caja de la pieza ya es el bastidor (con su color, selección y contorno del taller); el dibujo pone solo
   * la lona y los chevrones, apenas encima de su cara de arriba.
   */
  constructor(medidas: Vec3, velocidadMs: number, opciones: { sinBastidor?: boolean } = {}) {
    const [ancho, alto, largo] = medidas;
    this.largoM = largo;
    this.velocidadMs = Number.isFinite(velocidadMs) ? velocidadMs : 0;
    this.colorLona = new Color(token('--piece-wheel', '#3a4046'));
    this.matBastidor = new MeshLambertMaterial({ color: new Color(token('--piece-structure', '#d8cfc0')) });
    this.matLona = new MeshLambertMaterial({ color: this.colorLona.clone() });
    this.matChevron = new MeshLambertMaterial({ color: new Color(token('--accent', '#f2b705')), side: DoubleSide });
    const e = DIBUJO_CINTA.espesorLonaM;
    const anchoLona = Math.max(0.01, ancho - 2 * DIBUJO_CINTA.margenBastidorM);
    const gBastidor = new BoxGeometry(ancho, alto - e, largo);
    const gLona = new BoxGeometry(anchoLona, e, largo);
    const gChevron = geometriaChevron(anchoLona);
    this.geos.push(gBastidor, gLona, gChevron);
    const bastidor = new Mesh(gBastidor, this.matBastidor);
    bastidor.position.y = -e / 2;
    const lona = new Mesh(gLona, this.matLona);
    const sobre = opciones.sinBastidor ? e + 0.001 : 0;
    this.yLonaM = alto / 2 - e / 2 + sobre;
    lona.position.y = this.yLonaM;
    if (opciones.sinBastidor) this.grupo.add(lona);
    else this.grupo.add(bastidor, lona);
    for (let i = 0; i < posicionesChevrones(largo, 0).length; i++) {
      const c = new Mesh(gChevron, this.matChevron);
      c.position.y = alto / 2 + 0.002 + sobre;
      this.chevrones.push(c);
      this.grupo.add(c);
    }
    this.grupo.name = 'cinta';
    this.colocarChevrones();
  }

  get sentido(): SentidoCinta {
    return this.velocidadMs < 0 ? 'atras' : 'adelante';
  }

  /** Cambia la velocidad de la lona (m/s, + hacia +Z). Un valor no numérico deja la cinta parada. */
  ponerVelocidad(velocidadMs: number): void {
    this.velocidadMs = Number.isFinite(velocidadMs) ? velocidadMs : 0;
    this.colocarChevrones();
  }

  /** Quieta (sin `?f12`): lona oscurecida, chevrones `--world-grid-minor`, no avanzan. */
  ponerQuieta(quieta: boolean): void {
    this.quieta = quieta;
    this.matLona.color.copy(this.colorLona).multiplyScalar(quieta ? 1 - DIBUJO_CINTA.oscurecerQuieta : 1);
    this.matChevron.color.set(quieta ? token('--world-grid-minor', '#b4bcb7') : token('--accent', '#f2b705'));
  }

  /** Avanza el dibujo `dtS` segundos: los chevrones corren con la lona. Sin efecto si está quieta. */
  avanzar(dtS: number): void {
    if (this.quieta || !Number.isFinite(dtS)) return;
    this.desplazamientoM = (this.desplazamientoM + this.velocidadMs * dtS) % this.largoM;
    this.colocarChevrones();
  }

  /** Vuelve los chevrones a su sitio de salida (al volver al taller). */
  reiniciar(): void {
    this.desplazamientoM = 0;
    this.colocarChevrones();
  }

  private colocarChevrones(): void {
    const zs = posicionesChevrones(this.largoM, this.desplazamientoM);
    const giro = this.velocidadMs < 0 ? Math.PI : 0;
    this.chevrones.forEach((c, i) => {
      c.position.z = zs[i] ?? 0;
      c.rotation.y = giro;
    });
  }

  liberar(): void {
    for (const g of this.geos) g.dispose();
    this.matBastidor.dispose();
    this.matLona.dispose();
    this.matChevron.dispose();
    this.grupo.removeFromParent();
  }

  /** Para las pruebas: la Z de cada chevrón y el giro. */
  get estado(): { zs: number[]; giroY: number; quieta: boolean; yLonaM: number } {
    return { zs: this.chevrones.map((c) => c.position.z), giroY: this.chevrones[0]?.rotation.y ?? 0, quieta: this.quieta, yLonaM: this.yLonaM };
  }
}
