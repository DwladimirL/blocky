// Nodo `render-escena` (F11 · BL-T11-HOJAS, `Pinceles.md` 3): el pincel sobre la superficie. Un anillo `accent` con contorno `world-outline` del radio del
// pincel, un disco `accent` al 35 % en el centro y una línea corta por la normal; con el espejo encendido, el gemelo punteado del otro lado de X = 0.
// Los colores salen de los tokens (variables CSS de `src/estilo/tokens.css`).
import { BufferGeometry, CircleGeometry, Color, DoubleSide, Float32BufferAttribute, Group, Line, LineBasicMaterial, LineDashedMaterial, LineLoop, Mesh, MeshBasicMaterial, Quaternion, Vector3 } from 'three';
import type { Vec3 } from '../contratos/comunes';

function token(nombre: string, respaldo: string): Color {
  try {
    const v = typeof document !== 'undefined' ? getComputedStyle(document.documentElement).getPropertyValue(nombre).trim() : '';
    return new Color(v || respaldo);
  } catch {
    return new Color(respaldo);
  }
}

/** Lo que dibuja el cursor: el punto de la superficie y su normal (marco del vehículo, m) y el radio del pincel (m). */
export interface CursorPincel {
  punto: Vec3;
  normal: Vec3;
  radioM: number;
  /** Con el espejo: el reflejo en X = 0 (se dibuja punteado). */
  gemelo?: { punto: Vec3; normal: Vec3 } | null;
}

/** El reflejo de un punto y una normal en el plano X = 0 del vehículo. Pura. */
export function reflejoEnX(p: { punto: Vec3; normal: Vec3 }): { punto: Vec3; normal: Vec3 } {
  return { punto: [-p.punto[0], p.punto[1], p.punto[2]], normal: [-p.normal[0], p.normal[1], p.normal[2]] };
}

/** Los puntos de una circunferencia de radio 1 en el plano XY (`n` lados). Pura. */
export function circunferencia(n = 48): number[] {
  const r: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    r.push(Math.cos(a), Math.sin(a), 0);
  }
  return r;
}

export class DibujoPincel {
  private readonly grupo = new Group();
  private readonly principal: Group;
  private readonly gemelo: Group;

  constructor(escena: { readonly scene: { add(o: Group): unknown } }) {
    this.grupo.name = 'bl-pincel';
    this.principal = this.anillo(false);
    this.gemelo = this.anillo(true);
    this.grupo.add(this.principal, this.gemelo);
    this.grupo.visible = false;
    escena.scene.add(this.grupo);
  }

  private anillo(punteado: boolean): Group {
    const g = new Group();
    const acento = token('--accent', '#1f6feb');
    const geo = new BufferGeometry();
    geo.setAttribute('position', new Float32BufferAttribute(circunferencia(), 3));
    const contorno = new LineLoop(geo, new LineBasicMaterial({ color: token('--world-outline', '#1b1b1b'), depthTest: false, transparent: true }));
    const aro = new LineLoop(
      geo,
      punteado ? new LineDashedMaterial({ color: acento, dashSize: 0.08, gapSize: 0.06, depthTest: false, transparent: true }) : new LineBasicMaterial({ color: acento, depthTest: false, transparent: true }),
    );
    if (punteado) aro.computeLineDistances();
    aro.scale.setScalar(0.98);
    const disco = new Mesh(new CircleGeometry(0.25, 24), new MeshBasicMaterial({ color: acento, transparent: true, opacity: 0.35, depthTest: false, side: DoubleSide }));
    const nGeo = new BufferGeometry();
    nGeo.setAttribute('position', new Float32BufferAttribute([0, 0, 0, 0, 0, 0.5], 3));
    const normal = new Line(nGeo, new LineBasicMaterial({ color: acento, depthTest: false, transparent: true }));
    for (const o of [contorno, aro, disco, normal]) o.renderOrder = 12;
    g.add(contorno, aro, disco, normal);
    return g;
  }

  private colocar(g: Group, punto: Vec3, normal: Vec3, radioM: number): void {
    g.position.set(...punto);
    const n = new Vector3(...normal);
    if (n.lengthSq() < 1e-12) n.set(0, 1, 0);
    g.quaternion.copy(new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), n.normalize()));
    g.scale.setScalar(Math.max(radioM, 0.001));
  }

  /** Pone el pincel sobre la superficie (o lo quita con null). */
  mostrar(c: CursorPincel | null): void {
    this.grupo.visible = !!c;
    if (!c) return;
    this.colocar(this.principal, c.punto, c.normal, c.radioM);
    this.gemelo.visible = !!c.gemelo;
    if (c.gemelo) this.colocar(this.gemelo, c.gemelo.punto, c.gemelo.normal, c.radioM);
  }

  get visible(): boolean {
    return this.grupo.visible;
  }
}
